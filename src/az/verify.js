// Native page verification (`am verify`): static HTML checks plus optional headless Chrome checks
// reusing src/chrome.js without any npm dependency (P1 / G3).
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { openPage, findChrome, ExportError } from '../chrome.js';
import { readPage } from '../page.js';

export const VERIFY_HELP = `Verify a rendered HTML page for offline safety, layout, and integrity

Usage:
  am verify <page.html> [--json] [--static-only] [--expect-clean]
            [--width 1440] [--narrow-width 430] [--skip-narrow]
            [--strict-narrow] [--strict-p1] [--chrome <path>]

Static checks (always run, no Chrome needed):
  P0  empty_page, duplicate_ids, broken_anchors, details_summary, external_assets, clean_leak (with --expect-clean)
  P1  stray_bold (literal **...** markers in visible prose)

Browser checks (run when Chrome / Chromium / Edge is available unless --static-only):
  P0  console_errors, external_network_request, desktop_overflow, broken_images,
      tiny_image, empty_panel, svg_overflow, svg_overlap, details_toggle
  P1  narrow_overflow (becomes P0 with --strict-narrow)
  P2  squeezed_cell (table cells narrower than 46 px with 6+ characters)

Exit codes:
  0  Pass (no P0 issues; and no P1 issues when --strict-p1 is set)
  1  Verification failed (one or more blocking issues)
  2  Invalid arguments or unreadable input file`;

const REMOTE_SVG_RE = /(?:fonts\.googleapis\.com|@import\b[^\n;]*https?:\/\/|<link\b[^>]*https?:\/\/)/i;
const CLEAN_SOURCE_RE = [
  { label: 'Answer me with HTML branding', re: /Answer me with HTML/i },
  { label: 'generator meta tag', re: /<meta\s+name="generator"/i },
  { label: 'colophon footer', re: /\bclass="[^"]*\bam-colophon\b/i },
];
const CLEAN_BODY_RE = [
  { label: 'review control (reply/remark/copy/export/update)', re: /\bam-btn--reply\b|\bam-btn--remark\b|data-am="copy"|\bam-btn--export\b|\bid="am-update"\b/i },
];

function stripTagBlocks(html, tag) {
  return html.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi'), '');
}

function stripNonVisibleHtml(html) {
  let s = String(html ?? '');
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = stripTagBlocks(s, 'script');
  s = stripTagBlocks(s, 'style');
  s = stripTagBlocks(s, 'textarea');
  return s;
}

function extractBody(html) {
  const m = String(html ?? '').match(/<body\b[^>]*>([\s\S]*)<\/body>/i);
  return m ? m[1] : String(html ?? '');
}

function decodeSvgDataUri(uri) {
  const base64Match = uri.match(/^data:image\/svg\+xml;base64,([A-Za-z0-9+/=_-]+)$/i);
  if (base64Match) {
    try {
      return Buffer.from(base64Match[1], 'base64').toString('utf8');
    } catch {
      return '';
    }
  }
  const commaIdx = uri.indexOf(',');
  if (commaIdx === -1) return '';
  const payload = uri.slice(commaIdx + 1);
  try {
    return decodeURIComponent(payload);
  } catch {
    return payload;
  }
}

function pushIssue(issues, severity, rule, message, detail) {
  const item = { severity, rule, message };
  if (detail !== undefined) item.detail = detail;
  issues.push(item);
}

// Run deterministic HTML-only checks that require no browser.
export function runStaticChecks(rawHtml, { expectClean = false } = {}) {
  const html = String(rawHtml ?? '');
  const issues = [];
  const bodyHtml = extractBody(html);
  const visibleBody = stripNonVisibleHtml(bodyHtml);
  const bodyText = visibleBody
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // 1. empty_page (P0)
  const hasVisual = /<(?:img|svg|canvas|table|details|section)\b/i.test(visibleBody);
  if (!bodyText && !hasVisual) {
    pushIssue(issues, 'P0', 'empty_page', 'Page body has no visible text or visual elements');
  }

  // 2. duplicate_ids (P0) - ignore inline SVG internals since multi-diagram pages can reuse defs IDs
  const idScanHtml = stripTagBlocks(visibleBody, 'svg');
  const idCounts = new Map();
  for (const m of idScanHtml.matchAll(/\bid\s*=\s*(?:"([^"]+)"|'([^']+)')/gi)) {
    const id = (m[1] ?? m[2] ?? '').trim();
    if (!id) continue;
    idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
  }
  const dupIds = [...idCounts.entries()].filter(([, n]) => n > 1).map(([id, n]) => `${id} (${n})`);
  if (dupIds.length) {
    pushIssue(issues, 'P0', 'duplicate_ids', `Duplicate DOM ids found: ${dupIds.slice(0, 8).join(', ')}`, dupIds);
  }

  // 3. broken_anchors (P0)
  const allIds = new Set(idCounts.keys());
  for (const m of visibleBody.matchAll(/\b(?:id|name)\s*=\s*(?:"([^"]+)"|'([^']+)')/gi)) {
    const id = (m[1] ?? m[2] ?? '').trim();
    if (id) allIds.add(id);
  }
  const brokenAnchors = [];
  for (const m of visibleBody.matchAll(/<a\b[^>]*\bhref\s*=\s*(?:"#([^"]+)"|'#([^']+)')/gi)) {
    const rawTarget = (m[1] ?? m[2] ?? '').trim();
    if (!rawTarget || rawTarget === 'top') continue;
    let target = rawTarget;
    try {
      target = decodeURIComponent(rawTarget);
    } catch {
      // Keep raw fragment if not valid percent encoding.
    }
    if (!allIds.has(target) && !allIds.has(rawTarget)) {
      brokenAnchors.push(`#${rawTarget}`);
    }
  }
  if (brokenAnchors.length) {
    const unique = [...new Set(brokenAnchors)];
    pushIssue(issues, 'P0', 'broken_anchors', `Broken in-page anchor links: ${unique.slice(0, 8).join(', ')}`, unique);
  }

  // 4. details_summary (P0)
  const drawerRe = /<details\b([^>]*)>([\s\S]*?)<\/details>/gi;
  let badDetails = 0;
  for (const m of visibleBody.matchAll(drawerRe)) {
    const attrs = m[1] ?? '';
    if (/\bam-ch-data\b|\bam-outline\b|\bam-reply-raw\b/i.test(attrs)) continue;
    const inner = m[2] ?? '';
    const sum = inner.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
    const sumText = sum ? sum[1].replace(/<[^>]+>/g, '').trim() : '';
    if (!sum || !sumText) badDetails++;
  }
  if (badDetails > 0) {
    pushIssue(issues, 'P0', 'details_summary', `${badDetails} user <details> block(s) missing a non-empty <summary>`, badDetails);
  }

  // 5. external_assets (P0)
  const externalFindings = [];
  const headAndBodyNoSource = stripTagBlocks(stripTagBlocks(html.replace(/<!--[\s\S]*?-->/g, ''), 'script'), 'textarea');
  for (const m of headAndBodyNoSource.matchAll(/<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/gi)) {
    const src = (m[1] ?? m[2] ?? '').trim();
    if (/^(?:https?:)?\/\//i.test(src)) {
      externalFindings.push(`img:${src}`);
    } else if (/^data:image\/svg\+xml/i.test(src)) {
      const svg = decodeSvgDataUri(src);
      if (REMOTE_SVG_RE.test(svg)) externalFindings.push('svg-data-uri:remote-import');
    }
  }
  for (const m of html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/gi)) {
    const src = (m[1] ?? m[2] ?? '').trim();
    if (/^(?:https?:)?\/\//i.test(src)) externalFindings.push(`script:${src}`);
  }
  for (const m of headAndBodyNoSource.matchAll(/<link\b[^>]*\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*>/gi)) {
    const tag = m[0];
    const href = (m[1] ?? m[2] ?? '').trim();
    if (/^(?:https?:)?\/\//i.test(href) && /\brel\s*=\s*["']?(?:stylesheet|preload|preconnect|icon|font)/i.test(tag)) {
      externalFindings.push(`link:${href}`);
    }
  }
  for (const m of headAndBodyNoSource.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    const css = m[1].replace(/\/\*[\s\S]*?\*\//g, '');
    if (/@import\s+(?:url\s*\(\s*["']?(?:https?:)?\/\/|["'](?:https?:)?\/\/)/i.test(css)) {
      externalFindings.push('css:@import-remote');
    }
    if (/url\s*\(\s*["']?(?:https?:)?\/\//i.test(css)) {
      externalFindings.push('css:url-remote');
    }
  }
  for (const m of visibleBody.matchAll(/<svg\b[^>]*>([\s\S]*?)<\/svg>/gi)) {
    if (REMOTE_SVG_RE.test(m[1])) externalFindings.push('inline-svg:remote-import');
  }
  if (externalFindings.length) {
    const unique = [...new Set(externalFindings)];
    pushIssue(issues, 'P0', 'external_assets', `External asset or remote font import detected: ${unique.slice(0, 6).join(', ')}`, unique);
  }

  // 6. stray_bold (P1)
  let prose = visibleBody;
  for (const tag of ['pre', 'code', 'svg', 'math']) prose = stripTagBlocks(prose, tag);
  prose = prose.replace(/<[^>]+>/g, ' ');
  // Ignore inline math spans like $x**y$
  prose = prose.replace(/\$\$[\s\S]*?\$\$/g, ' ').replace(/\$(?!\s)[^$\n]+?(?<!\s)\$/g, ' ');
  const strayMatches = prose.match(/\*\*[^\s*][^*\n]{0,120}?[^\s*]\*\*|\*\*[^\s*]\*\*/g) ?? [];
  if (strayMatches.length) {
    pushIssue(issues, 'P1', 'stray_bold', `${strayMatches.length} literal **...** bold marker(s) found in visible prose`, strayMatches.slice(0, 5));
  }

  // 7. clean_leak (P0 when expectClean is true)
  if (expectClean) {
    const leaks = [];
    if (readPage(html).source != null) leaks.push('embedded #am-source textarea');
    for (const check of CLEAN_SOURCE_RE) {
      if (check.re.test(html)) leaks.push(check.label);
    }
    const cleanBody = stripTagBlocks(stripTagBlocks(html, 'script'), 'style');
    for (const check of CLEAN_BODY_RE) {
      if (check.re.test(cleanBody)) leaks.push(check.label);
    }
    if (leaks.length) {
      pushIssue(issues, 'P0', 'clean_leak', `Clean-share leak detected: ${leaks.join(', ')}`, leaks);
    }
  }

  return issues;
}

const DESKTOP_AUDIT_EXPR = `(() => {
  const vw = window.innerWidth;
  const scrollWidth = document.documentElement.scrollWidth;
  const overflow = scrollWidth > vw + 1;

  const brokenImages = [];
  const tinyImages = [];
  for (const img of document.querySelectorAll('img')) {
    const r = img.getBoundingClientRect();
    const src = (img.getAttribute('src') || '').slice(0, 60);
    if (!img.complete || img.naturalWidth === 0) {
      brokenImages.push(src || '(no src)');
    } else if (img.closest('.am-md, figure') && r.width > 0 && r.height > 0 && r.width < 80 && r.height < 80) {
      tinyImages.push({ src, width: Math.round(r.width), height: Math.round(r.height) });
    }
  }

  const emptyPanels = [];
  for (const panel of document.querySelectorAll('.am-panel')) {
    const r = panel.getBoundingClientRect();
    if (r.width > 0 && r.height < 36) {
      emptyPanels.push(panel.id || panel.getAttribute('data-panel') || '(panel)');
    }
  }

  const svgOverflows = [];
  const svgOverlaps = [];
  for (const svg of document.querySelectorAll('svg')) {
    const sr = svg.getBoundingClientRect();
    if (sr.width === 0 || sr.height === 0) continue;
    const texts = [];
    for (const t of svg.querySelectorAll('text')) {
      if (t.closest('defs, clipPath, mask')) continue;
      if (!t.textContent || !t.textContent.trim()) continue;
      const r = t.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      texts.push({ r, label: t.textContent.trim().slice(0, 24) });
      if (r.left < sr.left - 4 || r.right > sr.right + 4 || r.top < sr.top - 4 || r.bottom > sr.bottom + 4) {
        svgOverflows.push(t.textContent.trim().slice(0, 24));
      }
    }
    for (let i = 0; i < texts.length; i++) {
      for (let j = i + 1; j < texts.length; j++) {
        const a = texts[i].r;
        const b = texts[j].r;
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 4 && oy > 4) {
          svgOverlaps.push(texts[i].label + ' <> ' + texts[j].label);
        }
      }
    }
  }

  const drawers = [...document.querySelectorAll('.am-md details:not(.am-ch-data):not(.am-outline):not(.am-reply-raw)')];
  let detailsFailed = 0;
  for (const d of drawers) {
    const prev = d.open;
    d.open = !prev;
    if (d.open !== !prev) detailsFailed++;
    d.open = prev;
  }

  const squeezedCells = [];
  for (const cell of document.querySelectorAll('td, th')) {
    const txt = (cell.textContent || '').trim();
    if (txt.length < 6) continue;
    const r = cell.getBoundingClientRect();
    if (r.width > 0 && r.width < 46) {
      squeezedCells.push({ text: txt.slice(0, 20), width: Math.round(r.width) });
    }
  }

  return {
    viewport: vw,
    scrollWidth,
    overflow,
    brokenImages,
    tinyImages,
    emptyPanels,
    svgOverflows,
    svgOverlaps,
    detailsTotal: drawers.length,
    detailsFailed,
    squeezedCells,
  };
})()`;

const NARROW_SETTLE_MS = 700; // > layout-dom.js RESIZE_DELAY (150 ms) plus Chrome native resize debounce

const buildNarrowAuditExpr = (targetWidth) => `(async () => {
  const stillPlanned = () => matchMedia('(max-width: 760px)').matches && Boolean(document.querySelector('.am-col, .am-panel[style*="width"]'));
  const deadline = Date.now() + ${NARROW_SETTLE_MS};
  await new Promise((r) => setTimeout(r, 250));
  if (stillPlanned()) window.dispatchEvent(new Event('resize'));
  while (Date.now() < deadline && stillPlanned()) {
    await new Promise((r) => setTimeout(r, 50));
  }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const vw = window.innerWidth;
  const scrollWidth = document.documentElement.scrollWidth;
  const limit = Math.min(vw, ${targetWidth});
  return { targetWidth: ${targetWidth}, viewport: vw, scrollWidth, overflow: scrollWidth > limit + 1 };
})()`;

// Run layout, SVG, image, drawer, and event checks through a CDP page handle.
export async function evaluateBrowserChecks(page, {
  width = 1440,
  height = 900,
  narrowWidth = 430,
  skipNarrow = false,
  strictNarrow = false,
  events = null,
} = {}) {
  const issues = [];

  if (events?.errors?.length) {
    pushIssue(issues, 'P0', 'console_errors', `${events.errors.length} JS/console error(s) recorded`, events.errors.slice(0, 8));
  }
  if (events?.requests?.length) {
    pushIssue(issues, 'P0', 'external_network_request', `${events.requests.length} external network request(s) blocked/observed`, events.requests.slice(0, 8));
  }

  if (page.page) {
    await page.page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  }
  const desktop = await page.evaluate(DESKTOP_AUDIT_EXPR);
  if (desktop?.overflow) {
    pushIssue(issues, 'P0', 'desktop_overflow', `Desktop horizontal overflow at ${desktop.viewport}px (scrollWidth=${desktop.scrollWidth}px)`, desktop);
  }
  if (desktop?.brokenImages?.length) {
    pushIssue(issues, 'P0', 'broken_images', `${desktop.brokenImages.length} broken image(s)`, desktop.brokenImages);
  }
  if (desktop?.tinyImages?.length) {
    pushIssue(issues, 'P0', 'tiny_image', `${desktop.tinyImages.length} tiny image(s) smaller than 80x80px`, desktop.tinyImages);
  }
  if (desktop?.emptyPanels?.length) {
    pushIssue(issues, 'P0', 'empty_panel', `${desktop.emptyPanels.length} empty/collapsed panel(s) shorter than 36px`, desktop.emptyPanels);
  }
  if (desktop?.svgOverflows?.length) {
    pushIssue(issues, 'P0', 'svg_overflow', `${desktop.svgOverflows.length} SVG text label(s) overflow their SVG bounds`, desktop.svgOverflows.slice(0, 8));
  }
  if (desktop?.svgOverlaps?.length) {
    pushIssue(issues, 'P0', 'svg_overlap', `${desktop.svgOverlaps.length} overlapping SVG text label pair(s)`, desktop.svgOverlaps.slice(0, 8));
  }
  if (desktop?.detailsFailed > 0) {
    pushIssue(issues, 'P0', 'details_toggle', `${desktop.detailsFailed} <details> drawer(s) failed to toggle`, { total: desktop.detailsTotal, failed: desktop.detailsFailed });
  }
  if (desktop?.squeezedCells?.length) {
    pushIssue(issues, 'P2', 'squeezed_cell', `${desktop.squeezedCells.length} table cell(s) narrower than 46px with 6+ characters`, desktop.squeezedCells.slice(0, 8));
  }

  let narrow = null;
  if (!skipNarrow) {
    if (page.page) {
      await page.page('Emulation.setDeviceMetricsOverride', { width: narrowWidth, height, deviceScaleFactor: 1, mobile: false });
    }
    narrow = await page.evaluate(buildNarrowAuditExpr(narrowWidth));
    const narrowOverflow = Boolean(narrow?.overflow) || (Number.isFinite(narrow?.scrollWidth) && narrow.scrollWidth > narrowWidth + 1);
    if (narrowOverflow) {
      pushIssue(
        issues,
        strictNarrow ? 'P0' : 'P1',
        'narrow_overflow',
        `Narrow viewport overflow at ${narrowWidth}px (viewport=${narrow.viewport}px, scrollWidth=${narrow.scrollWidth}px)`,
        narrow,
      );
    }
    if (page.page) {
      await page.page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    }
  }

  return { issues, metrics: { desktop, narrow } };
}

function summarizeReport(file, issues, { staticOnly, strictP1, checksRun, metrics = null }) {
  const p0 = issues.filter((i) => i.severity === 'P0').length;
  const p1 = issues.filter((i) => i.severity === 'P1').length;
  const p2 = issues.filter((i) => i.severity === 'P2').length;
  const pass = p0 === 0 && (!strictP1 || p1 === 0);
  return {
    file,
    pass,
    staticOnly,
    strictP1,
    checksRun,
    summary: { p0, p1, p2, total: issues.length },
    issues,
    ...(metrics ? { metrics } : {}),
  };
}

function isExternalUrl(url) {
  if (!url) return false;
  return !/^(?:file:|data:|blob:|about:)/i.test(url);
}

// Verify an HTML file on disk. Use staticOnly: true to run without Chrome.
export async function verifyPage(file, {
  width = 1440,
  height = 900,
  narrowWidth = 430,
  skipNarrow = false,
  strictNarrow = false,
  strictP1 = false,
  expectClean = false,
  staticOnly = false,
  chromePath,
  env = process.env,
} = {}) {
  const html = readFileSync(file, 'utf8');
  const staticIssues = runStaticChecks(html, { expectClean });
  if (staticOnly) {
    return summarizeReport(file, staticIssues, {
      staticOnly: true,
      strictP1,
      checksRun: ['static'],
    });
  }

  if (typeof WebSocket === 'undefined') {
    throw new ExportError('Browser verification needs Node.js 22 or later (built-in WebSocket). Use --static-only otherwise');
  }
  const resolvedChrome = chromePath || findChrome(env);
  if (!resolvedChrome) {
    throw new ExportError('No Chrome / Chromium / Edge found. Set AM_CHROME or pass --static-only');
  }

  const events = { errors: [], requests: [] };
  const page = await openPage(pathToFileURL(file).href, {
    env,
    chromePath: resolvedChrome,
    width,
    height,
    deviceScaleFactor: 1,
    media: 'screen',
    beforeNavigate: async (send) => {
      await send('Runtime.enable');
      await send('Network.enable');
    },
    onEvent: (method, params) => {
      if (method === 'Runtime.exceptionThrown') {
        const desc = params?.exceptionDetails?.exception?.description ?? params?.exceptionDetails?.text ?? 'Uncaught exception';
        events.errors.push(String(desc));
      } else if (method === 'Runtime.consoleAPICalled' && params?.type === 'error') {
        const msg = (params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').trim();
        events.errors.push(msg || 'Console error');
      } else if (method === 'Network.requestWillBeSent') {
        const url = params?.request?.url ?? '';
        if (isExternalUrl(url)) events.requests.push(url);
      }
    },
  });

  try {
    const browser = await evaluateBrowserChecks(page, { width, height, narrowWidth, skipNarrow, strictNarrow, events });
    return summarizeReport(file, [...staticIssues, ...browser.issues], {
      staticOnly: false,
      strictP1,
      checksRun: ['static', 'browser'],
      metrics: browser.metrics,
    });
  } finally {
    await page.close();
  }
}

export function formatVerifyReport(report) {
  const { p0, p1, p2 } = report.summary;
  const mode = report.staticOnly ? 'static-only' : 'static+browser';
  const head = `${report.pass ? '✓' : '✗'} verify ${report.file} (${mode}: P0=${p0} P1=${p1} P2=${p2})`;
  if (!report.issues.length) return head;
  const lines = [head];
  for (const item of report.issues) {
    lines.push(`  [${item.severity}] ${item.rule}: ${item.message}`);
  }
  return lines.join('\n');
}
