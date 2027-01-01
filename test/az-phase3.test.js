import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Readable, Writable } from 'node:stream';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main } from '../src/cli.js';
import { renderDoc } from '../src/render.js';
import { writePngSlices } from '../src/export.js';
import { runStaticChecks, evaluateBrowserChecks, formatVerifyReport } from '../src/az/verify.js';

let dir;
let home;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'am-az-p3-'));
  home = join(dir, 'home');
  mkdirSync(home, { recursive: true });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function run(args, { stdin = '', cwd = dir, env = {} } = {}) {
  let out = '';
  let err = '';
  const stdout = new Writable({ write(c, _e, cb) { out += c; cb(); } });
  const stderr = new Writable({ write(c, _e, cb) { err += c; cb(); } });
  const code = await main(args, {
    stdout, stderr, stdin: Readable.from([stdin]), cwd,
    env: { AM_NO_OPEN: '1', AM_NO_UPDATE_CHECK: '1', AM_HOME: home, ...env },
  });
  return { code, out, err };
}

test('az phase3: runStaticChecks detects every static rule without false positives', () => {
  // Valid rendered page passes cleanly.
  const okHtml = renderDoc('---\ntitle: Good Page\n---\n## A Summary\nHello world.\n\n<details>\n<summary>More</summary>\nInside.\n</details>\n').html;
  assert.deepEqual(runStaticChecks(okHtml), []);

  // Multi-SVG pages reusing internal defs IDs must not trigger duplicate_ids.
  const multiSvg = '<html><body><svg><defs><marker id="arrow"></marker></defs></svg><svg><defs><marker id="arrow"></marker></defs></svg><p>ok</p></body></html>';
  assert.deepEqual(runStaticChecks(multiSvg), []);

  // empty_page
  assert.ok(runStaticChecks('<html><body><script>var x=1;</script></body></html>').some((i) => i.rule === 'empty_page' && i.severity === 'P0'));

  // duplicate_ids
  assert.ok(runStaticChecks('<html><body><div id="dup">1</div><div id="dup">2</div></body></html>').some((i) => i.rule === 'duplicate_ids' && i.severity === 'P0'));

  // broken_anchors
  assert.ok(runStaticChecks('<html><body><a href="#missing-section">Jump</a></body></html>').some((i) => i.rule === 'broken_anchors' && i.severity === 'P0'));

  // details_summary
  assert.ok(runStaticChecks('<html><body><details><p>No summary</p></details></body></html>').some((i) => i.rule === 'details_summary' && i.severity === 'P0'));
  assert.ok(runStaticChecks('<html><body><details><summary>   </summary><p>Blank</p></details></body></html>').some((i) => i.rule === 'details_summary' && i.severity === 'P0'));

  // external_assets: img, script, link, css @import, base64 SVG, UTF-8 SVG
  const svgRemote = '<svg xmlns="http://www.w3.org/2000/svg"><style>@import url("https://fonts.googleapis.com/css2?family=Inter");</style></svg>';
  const b64Svg = Buffer.from(svgRemote).toString('base64');
  const utf8Svg = encodeURIComponent(svgRemote);
  for (const snippet of [
    '<html><body><img src="https://example.com/a.png"></body></html>',
    '<html><body><script src="https://example.com/app.js"></script><p>x</p></body></html>',
    '<html><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter"></head><body><p>x</p></body></html>',
    '<html><head><style>@import url("https://example.com/a.css");</style></head><body><p>x</p></body></html>',
    `<html><body><img src="data:image/svg+xml;base64,${b64Svg}"></body></html>`,
    `<html><body><img src="data:image/svg+xml;utf8,${utf8Svg}"></body></html>`,
  ]) {
    assert.ok(runStaticChecks(snippet).some((i) => i.rule === 'external_assets' && i.severity === 'P0'), snippet);
  }

  // stray_bold: detects literal **...** in prose, ignores code/math
  assert.ok(runStaticChecks('<html><body><p>Broken **bold** text</p></body></html>').some((i) => i.rule === 'stray_bold' && i.severity === 'P1'));
  assert.equal(runStaticChecks('<html><body><p><code>**ok**</code> and $x**y$</p></body></html>').some((i) => i.rule === 'stray_bold'), false);

  // clean_leak: fails on normal render, passes on clean render
  assert.ok(runStaticChecks(okHtml, { expectClean: true }).some((i) => i.rule === 'clean_leak' && i.severity === 'P0'));
  const cleanHtml = renderDoc('---\ntitle: External Brief\nshare: external\n---\n## A Summary\nHello.\n', {}, {}, { clean: true }).html;
  assert.deepEqual(runStaticChecks(cleanHtml, { expectClean: true }), []);
});

test('az phase3: evaluateBrowserChecks covers all browser rules via mock CDP page adapter', async () => {
  const calls = [];
  const viewports = [];
  const evalExprs = [];
  const mockPage = {
    async page(method, params) {
      calls.push(method);
      if (method === 'Emulation.setDeviceMetricsOverride') viewports.push({ width: params.width, mobile: params.mobile });
      return {};
    },
    async evaluate(expr) {
      evalExprs.push(String(expr));
      if (expr.includes('brokenImages')) {
        return {
          viewport: 1440,
          scrollWidth: 1520,
          overflow: true,
          brokenImages: ['broken.png'],
          tinyImages: [{ src: 'tiny.png', width: 24, height: 24 }],
          emptyPanels: ['A'],
          svgOverflows: ['VeryLongLabel'],
          svgOverlaps: ['Alpha <> Beta'],
          detailsTotal: 2,
          detailsFailed: 1,
          squeezedCells: [{ text: 'LongValue', width: 32 }],
        };
      }
      return { targetWidth: 430, viewport: 430, scrollWidth: 500, overflow: true };
    },
  };

  const res = await evaluateBrowserChecks(mockPage, {
    width: 1440,
    narrowWidth: 430,
    events: { errors: ['TypeError: boom'], requests: ['https://fonts.googleapis.com/css'] },
  });
  const byRule = new Map(res.issues.map((i) => [i.rule, i.severity]));
  assert.equal(byRule.get('console_errors'), 'P0');
  assert.equal(byRule.get('external_network_request'), 'P0');
  assert.equal(byRule.get('desktop_overflow'), 'P0');
  assert.equal(byRule.get('broken_images'), 'P0');
  assert.equal(byRule.get('tiny_image'), 'P0');
  assert.equal(byRule.get('empty_panel'), 'P0');
  assert.equal(byRule.get('svg_overflow'), 'P0');
  assert.equal(byRule.get('svg_overlap'), 'P0');
  assert.equal(byRule.get('details_toggle'), 'P0');
  assert.equal(byRule.get('squeezed_cell'), 'P2');
  assert.equal(byRule.get('narrow_overflow'), 'P1');
  assert.deepEqual(viewports, [
    { width: 1440, mobile: false },
    { width: 430, mobile: false },
    { width: 1440, mobile: false },
  ]);
  const narrowExpr = evalExprs.find((e) => !e.includes('brokenImages')) ?? '';
  assert.match(narrowExpr, /setTimeout/);
  assert.match(narrowExpr, /requestAnimationFrame/);

  // A zoomed-out viewport (e.g., 813px when narrowWidth=430) must still trigger narrow_overflow.
  const zoomedPage = {
    async page() { return {}; },
    async evaluate(expr) {
      if (expr.includes('brokenImages')) return { viewport: 1440, scrollWidth: 1440, overflow: false };
      return { targetWidth: 430, viewport: 813, scrollWidth: 813, overflow: false };
    },
  };
  const zoomedRes = await evaluateBrowserChecks(zoomedPage, { narrowWidth: 430 });
  assert.equal(zoomedRes.issues.find((i) => i.rule === 'narrow_overflow')?.severity, 'P1');
  const zoomedStrict = await evaluateBrowserChecks(zoomedPage, { narrowWidth: 430, strictNarrow: true });
  assert.equal(zoomedStrict.issues.find((i) => i.rule === 'narrow_overflow')?.severity, 'P0');

  // strictNarrow escalates narrow_overflow to P0; skipNarrow omits narrow audit.
  const strictRes = await evaluateBrowserChecks(mockPage, { strictNarrow: true });
  assert.equal(strictRes.issues.find((i) => i.rule === 'narrow_overflow')?.severity, 'P0');
  const skipRes = await evaluateBrowserChecks(mockPage, { skipNarrow: true });
  assert.equal(skipRes.issues.some((i) => i.rule === 'narrow_overflow'), false);
});

test('az phase3: cli verify supports --static-only, --json, --expect-clean, --strict-p1, and exit codes', async () => {
  const normalPath = join(dir, 'normal.html');
  const cleanPath = join(dir, 'clean.html');
  const strayPath = join(dir, 'stray.html');
  writeFileSync(normalPath, renderDoc('---\ntitle: Normal\n---\n## A\nBody text.\n').html);
  writeFileSync(cleanPath, renderDoc('---\ntitle: Clean\nshare: external\n---\n## A\nBody text.\n', {}, {}, { clean: true }).html);
  writeFileSync(strayPath, '<html><body><p>Bad **stars** here</p></body></html>');

  // Exit 0 on normal static check.
  const ok = await run(['verify', normalPath, '--static-only', '--json']);
  assert.equal(ok.code, 0, ok.err);
  const okJson = JSON.parse(ok.out);
  assert.equal(okJson.pass, true);
  assert.equal(okJson.staticOnly, true);
  assert.equal(okJson.summary.total, 0);

  // Exit 1 when --expect-clean runs against normal page.
  const leak = await run(['verify', normalPath, '--static-only', '--expect-clean', '--json']);
  assert.equal(leak.code, 1);
  assert.ok(JSON.parse(leak.out).issues.some((i) => i.rule === 'clean_leak'));

  // Exit 0 when --expect-clean runs against clean page.
  const cleanOk = await run(['verify', cleanPath, '--static-only', '--expect-clean']);
  assert.equal(cleanOk.code, 0, cleanOk.err);
  assert.match(cleanOk.out, /✓ verify .*static-only: P0=0 P1=0 P2=0/);

  // P1 passes by default, fails with --strict-p1.
  assert.equal((await run(['verify', strayPath, '--static-only'])).code, 0);
  const strict = await run(['verify', strayPath, '--static-only', '--strict-p1', '--json']);
  assert.equal(strict.code, 1);
  assert.equal(JSON.parse(strict.out).summary.p1, 1);

  // Exit 2 on invalid args.
  assert.equal((await run(['verify'])).code, 2);
  assert.equal((await run(['verify', join(dir, 'missing.html'), '--static-only'])).code, 2);
  assert.equal((await run(['verify', normalPath, '--static-only', '--width', '200'])).code, 2);
  assert.equal((await run(['verify', normalPath, '--static-only', '--narrow-width', '2000'])).code, 2);

  // Help output is available and ASCII/English only.
  const help = await run(['help', 'verify']);
  assert.equal(help.code, 0);
  assert.match(help.out, /am verify <page\.html>/);
  assert.doesNotMatch(help.out, /[\u4e00-\u9fff]/);

  // formatVerifyReport renders failure lines clearly.
  const formatted = formatVerifyReport(JSON.parse(leak.out));
  assert.match(formatted, /^✗ verify /);
  assert.match(formatted, /\[P0\] clean_leak:/);
});

test('az phase3: export supports --width validation, fullPage single slice, expandDetails, and hides details toggle', async () => {
  const html = join(dir, 'exp.html');
  const outDir = join(dir, 'png');
  writeFileSync(html, '<html><body><details><summary>S</summary><p>D</p></details></body></html>');

  // Invalid widths exit 2 before launching Chrome.
  for (const bad of ['200', '5000', 'abc', '']) {
    const r = await run(['export', html, '--png', outDir, '--width', bad]);
    assert.equal(r.code, 2, `width=${bad}`);
    assert.match(r.err, /--width needs an integer from 320 to 3840/);
  }

  // CHROME_CSS hides the injected details toggle button.
  const exportSrc = readFileSync(new URL('../src/export.js', import.meta.url), 'utf8');
  assert.match(exportSrc, /\.am-btn--details-toggle/);

  // Mock CDP page confirms fullPage produces 1 slice at custom width and expands details before measuring.
  const capturedClips = [];
  const evalExprs = [];
  const mockPage = {
    async page(method, params) {
      if (method === 'Page.captureScreenshot') {
        capturedClips.push(params.clip);
        return { data: Buffer.from('fake-png').toString('base64') };
      }
      return {};
    },
    async evaluate(expr) {
      evalExprs.push(String(expr));
      return String(expr).includes('scrollHeight') ? { empty: false, height: 4200, boxes: [] } : true;
    },
  };
  const written = await writePngSlices(mockPage, html, outDir, () => {}, undefined, {
    width: 430,
    expandDetails: true,
    fullPage: true,
  });
  assert.equal(written.length, 1);
  assert.deepEqual(capturedClips, [{ x: 0, y: 0, width: 430, height: 4200, scale: 1 }]);
  assert.ok(evalExprs.some((e) => e.includes('el.open = true')));
});
