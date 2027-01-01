import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderDoc } from '../src/render.js';
import { md } from '../src/markdown.js';
import { normalizeDetailsMarkdown, fixCjkBold, addExternalLinkTargets } from '../src/az/markdown.js';
import { sanitizeSvg } from '../src/az/svg.js';

test('az phase1: external http(s) links open in a new tab with noopener noreferrer', () => {
  const src = [
    '---',
    'title: Links',
    '---',
    '## A',
    '[Docs](https://example.com/guide) [Plain](http://example.org) [Anchor](#panel-A) [Rel](notes/a.md) [Mail](mailto:a@b.com)',
    '<a href="https://existing.example" target="_self" rel="author">Keep</a>',
    '<a href="https://rel.example" rel="nofollow">MergeRel</a>',
    '[Obsidian](obsidian://open?vault=demo&file=a.md) [Doxent](doxent://note/123)',
  ].join('\n');
  const { html } = renderDoc(src);
  assert.match(html, /<a href="https:\/\/example\.com\/guide" target="_blank" rel="noopener noreferrer">Docs<\/a>/);
  assert.match(html, /<a href="http:\/\/example\.org" target="_blank" rel="noopener noreferrer">Plain<\/a>/);
  assert.match(html, /<a href="#panel-A">Anchor<\/a>/);
  assert.match(html, /<a href="notes\/a\.md">Rel<\/a>/);
  assert.match(html, /<a href="mailto:a@b\.com">Mail<\/a>/);
  assert.match(html, /<a href="https:\/\/existing\.example" target="_self" rel="author">Keep<\/a>/);
  assert.match(html, /<a href="https:\/\/rel\.example" rel="nofollow noopener noreferrer" target="_blank">MergeRel<\/a>/);
  assert.match(html, /<a href="obsidian:\/\/open\?vault=demo&amp;file=a\.md">Obsidian<\/a>/);
  assert.match(html, /<a href="doxent:\/\/note\/123">Doxent<\/a>/);

  const off = renderDoc(`---\ntitle: Links\nexternal_links: off\n---\n## A\n[Docs](https://example.com/guide)\n`).html;
  const offNoSource = off.replace(/<textarea id="am-source"[\s\S]*?<\/textarea>/, '');
  assert.match(offNoSource, /<a href="https:\/\/example\.com\/guide">Docs<\/a>/);
  assert.doesNotMatch(offNoSource, /external_links/);
});

test('az phase1: addExternalLinkTargets skips textarea, script, style, and comments', () => {
  const input = '<!-- <a href="https://a.com">c</a> --><textarea><a href="https://b.com">t</a></textarea><p><a href="https://c.com">ok</a></p>';
  const out = addExternalLinkTargets(input);
  assert.match(out, /<!-- <a href="https:\/\/a\.com">c<\/a> -->/);
  assert.match(out, /<textarea><a href="https:\/\/b\.com">t<\/a><\/textarea>/);
  assert.match(out, /<p><a href="https:\/\/c\.com" target="_blank" rel="noopener noreferrer">ok<\/a><\/p>/);
});

test('az phase1: details blocks tolerate missing blank lines and load toggle script only when used', () => {
  const raw = [
    '<details>',
    '<summary>Expand table</summary>',
    '| Item | Status |',
    '|---|---|',
    '| Alpha | ok ready |',
    '</details>',
  ].join('\n');
  const norm = normalizeDetailsMarkdown(raw);
  assert.equal(norm, '<details>\n<summary>Expand table</summary>\n\n| Item | Status |\n|---|---|\n| Alpha | ok ready |\n\n</details>');

  // Already-valid blocks stay byte-identical.
  const valid = '<details>\n<summary>more</summary>\n\nhidden **body**\n</details>';
  assert.equal(normalizeDetailsMarkdown(valid), valid);

  // Code fences are never modified.
  const fenced = '```html\n<details>\n<summary>s</summary>\n| a | b |\n</details>\n```';
  assert.equal(normalizeDetailsMarkdown(fenced), fenced);

  const { html } = renderDoc(`---\nlang: zh\n---\n## A\n${raw}\n`);
  assert.match(html, /<table>/);
  assert.match(html, /am-status--ok/);
  assert.match(html, /data-am-details-expand="/);
  assert.match(html, /am-btn--details-toggle/);

  // Pages without user <details> pay zero toggle JS bytes.
  const plain = renderDoc('---\nlang: zh\n---\n## A\nPlain text.\n').html;
  assert.doesNotMatch(plain, /data-am-details-expand=/);
  assert.doesNotMatch(plain, /am-btn--details-toggle/);
});

test('az phase1: CJK bold delimiter edge cases render strong with no stray asterisks', () => {
  const fixture = [
    '**AMD原厂：**确认涨价10%。', // lang-ok: CJK bold regression fixture
    '前文**「关键」**后文。', // lang-ok: CJK bold regression fixture
    '前文**`XC7Z020`型号**说明。', // lang-ok: CJK bold regression fixture
    '正常**`XC7Z020`**结束。', // lang-ok: CJK bold regression fixture
    'Skip `**code**` and $x**y$ and **English** bold.',
  ].join('\n\n');
  const rendered = md(fixture);
  assert.match(rendered, /<strong>AMD原厂：<\/strong>确认涨价10%。/); // lang-ok: CJK bold regression fixture
  assert.match(rendered, /前文<strong>「关键」<\/strong>后文。/); // lang-ok: CJK bold regression fixture
  assert.match(rendered, /前文<strong><code>XC7Z020<\/code>型号<\/strong>说明。/); // lang-ok: CJK bold regression fixture
  assert.match(rendered, /正常<strong><code>XC7Z020<\/code><\/strong>结束。/); // lang-ok: CJK bold regression fixture
  assert.match(rendered, /<code>\*\*code\*\*<\/code>/);
  assert.match(rendered, /<strong>English<\/strong>/);

  const visible = rendered.replace(/<code[\s\S]*?<\/code>/g, '').replace(/\$x\*\*y\$/g, '').replace(/<[^>]+>/g, '');
  assert.equal(visible.includes('**'), false, `stray ** left in: ${visible}`);
  assert.equal(fixCjkBold('```md\n**A：**B\n```'), '```md\n**A：**B\n```'); // lang-ok: CJK bold regression fixture
});

test('az phase1: table err status maps to red no badge and status text keeps words unbroken', () => {
  const html = renderDoc('## A\n| Check | State |\n|---|---|\n| Risk | err high |\n| Bare | err |\n').html;
  assert.match(html, /am-status--no"><span class="am-status-icon" aria-hidden="true">✗<\/span><span class="am-status-text">high<\/span><\/span>/);
  assert.match(html, /am-status--no"><span class="am-status-icon" aria-hidden="true">✗<\/span><\/span>/);
  assert.match(html, /word-break:\s*keep-all/);
});

test('az phase1: remote font imports are stripped from embedded svg files and raw svg fences', () => {
  const dirty = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40">',
    '<defs><style>@import url("https://fonts.googleapis.com/css2?family=Inter");\n.t { font-size: 12px; }</style></defs>',
    '<link rel="stylesheet" href="https://example.com/font.css" />',
    '<text x="10" y="20" class="t">OK</text>',
    '</svg>',
  ].join('\n');

  const cleaned = sanitizeSvg(dirty);
  assert.equal(cleaned.removed, 2);
  assert.equal(cleaned.remaining.length, 0);
  assert.doesNotMatch(cleaned.svg, /fonts\.googleapis\.com|example\.com/);
  assert.match(cleaned.svg, /\.t \{ font-size: 12px; \}/);

  const clean = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>';
  assert.equal(sanitizeSvg(clean).svg, clean);
  assert.equal(sanitizeSvg(clean).removed, 0);

  // Raw svg fence path
  const fenceRes = renderDoc(`## A\n\`\`\`svg\n${dirty}\n\`\`\`\n`);
  assert.doesNotMatch(fenceRes.html.replace(/<textarea id="am-source"[\s\S]*?<\/textarea>/, ''), /fonts\.googleapis\.com|example\.com\/font\.css/);

  // Embedded local .svg file path + dark-mode CSS canvas protection
  const dir = mkdtempSync(join(tmpdir(), 'am-az-svg-'));
  try {
    writeFileSync(join(dir, 'diagram.svg'), dirty);
    const { html } = renderDoc('## A\n![Diagram](diagram.svg)\n', {}, {}, { baseDir: dir });
    const m = html.match(/src="data:image\/svg\+xml;base64,([^"]+)"/);
    assert.ok(m, 'expected embedded base64 svg');
    const decoded = Buffer.from(m[1], 'base64').toString('utf8');
    assert.doesNotMatch(decoded, /fonts\.googleapis\.com|example\.com\/font\.css/);
    assert.match(html, /img\[src\^="data:image\/svg\+xml"\]/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
