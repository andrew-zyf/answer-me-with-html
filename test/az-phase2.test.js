import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Readable, Writable } from 'node:stream';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main } from '../src/cli.js';
import { renderDoc } from '../src/render.js';
import { readConfig } from '../src/config.js';
import { readAzConfig } from '../src/az/config.js';

let dir;
let home;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'am-az-p2-'));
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

test('az phase2: --clean and share: external remove colophon, generator, source, and review chrome', async () => {
  const draft = '---\ntitle: Customer Brief\n---\n## A Summary\nHello.\n\n<details>\n<summary>More</summary>\n\nDetails.\n</details>\n';
  const r = await run(['render', '-', '-o', 'clean.html', '--clean'], { stdin: draft });
  assert.equal(r.code, 0, r.err);
  const html = readFileSync(join(dir, 'clean.html'), 'utf8');
  assert.doesNotMatch(html, /Answer me with HTML|<meta name="generator"|id="am-source"|class="am-colophon"|id="am-update"/i);
  const bodyOnly = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  assert.doesNotMatch(bodyOnly, /am-btn--reply|am-btn--remark|data-am="copy"|am-btn--export|am-update/);
  assert.match(html, /data-am="theme"/);
  assert.match(html, /data-am="mode"/);
  assert.match(html, /data-am="scale-up"/);
  assert.match(html, /data-am-details-expand=/);

  // Frontmatter share: external triggers clean mode without leaking share into header metadata.
  const fm = renderDoc('---\ntitle: Brief\nshare: external\n---\n## A\nBody.\n').html;
  assert.doesNotMatch(fm, /Answer me with HTML|<meta name="generator"|id="am-source"|class="am-colophon"|<b>share<\/b>/i);
  assert.doesNotMatch(fm.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ''), /am-btn--reply|am-btn--remark|data-am="copy"|am-btn--export/);

  // Non-clean render still keeps #am-source for am patch.
  const normal = await run(['render', '-', '-o', 'normal.html'], { stdin: draft });
  assert.equal(normal.code, 0, normal.err);
  assert.match(readFileSync(join(dir, 'normal.html'), 'utf8'), /id="am-source"/);
  const patched = await run(['patch', 'normal.html', '--panel', 'A'], { stdin: '## A Summary\nUpdated.\n' });
  assert.equal(patched.code, 0, patched.err);
  assert.match(readFileSync(join(dir, 'normal.html'), 'utf8'), /Updated\./);
});

test('az phase2: --no-overwrite writes _v2, _v3, _v4 without clobbering existing files', async () => {
  const out = join(dir, 'report.html');
  assert.equal((await run(['render', '-', '-o', out, '--no-overwrite'], { stdin: '## A\nFirst\n' })).code, 0);
  assert.equal((await run(['render', '-', '-o', out, '--no-overwrite'], { stdin: '## A\nSecond\n' })).code, 0);
  assert.equal((await run(['render', '-', '-o', out, '--no-overwrite'], { stdin: '## A\nThird\n' })).code, 0);
  assert.equal((await run(['render', '-', '-o', join(dir, 'report_v2.html'), '--no-overwrite'], { stdin: '## A\nFourth\n' })).code, 0);

  assert.match(readFileSync(join(dir, 'report.html'), 'utf8'), /First/);
  assert.match(readFileSync(join(dir, 'report_v2.html'), 'utf8'), /Second/);
  assert.match(readFileSync(join(dir, 'report_v3.html'), 'utf8'), /Third/);
  assert.match(readFileSync(join(dir, 'report_v4.html'), 'utf8'), /Fourth/);
});

test('az phase2: --asset-dir resolves relative images outside the draft directory and sanitizes SVG', async () => {
  const draftDir = join(dir, 'temp');
  const surveyDir = join(dir, 'survey');
  mkdirSync(draftDir, { recursive: true });
  mkdirSync(join(surveyDir, 'images'), { recursive: true });
  writeFileSync(join(draftDir, 'draft.md'), '## A Arch\n![Diagram](images/arch.svg)\n');
  writeFileSync(
    join(surveyDir, 'images', 'arch.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40"><defs><style>@import url("https://fonts.googleapis.com/css2?family=Inter");</style></defs><text x="5" y="20">OK</text></svg>'
  );

  const r = await run(['render', join(draftDir, 'draft.md'), '--asset-dir', surveyDir, '-o', join(surveyDir, 'out.html')]);
  assert.equal(r.code, 0, r.err);
  const html = readFileSync(join(surveyDir, 'out.html'), 'utf8');
  const m = html.match(/src="data:image\/svg\+xml;base64,([^"]+)"/);
  assert.ok(m, 'expected embedded svg');
  const decoded = Buffer.from(m[1], 'base64').toString('utf8');
  assert.doesNotMatch(decoded, /fonts\.googleapis\.com/);
});

test('az phase2: config cols persists cleanly without mutating upstream CONFIG_KEYS shape', async () => {
  assert.equal(readAzConfig({ AM_HOME: home }).values.cols, 3);
  const set = await run(['config', 'set', 'cols', '2']);
  assert.equal(set.code, 0, set.err);
  assert.equal((await run(['config', 'get', 'cols'])).out.trim(), '2');
  assert.match((await run(['config'])).out, /\* cols\s+2\s+/);

  // Upstream readConfig still returns exact 13 keys.
  assert.equal(Object.keys(readConfig({ AM_HOME: home }).values).length, 13);

  // Render without frontmatter cols uses configured default.
  assert.equal((await run(['render', '-', '-o', 'cols2.html'], { stdin: '## A\nx\n## B\ny\n' })).code, 0);
  assert.match(readFileSync(join(dir, 'cols2.html'), 'utf8'), /style="--cols: 2"/);

  // Explicit frontmatter cols wins over config.
  assert.equal((await run(['render', '-', '-o', 'cols4.html'], { stdin: '---\ncols: 4\n---\n## A\nx\n## B\ny\n' })).code, 0);
  assert.match(readFileSync(join(dir, 'cols4.html'), 'utf8'), /style="--cols: 4"/);

  for (const bad of ['0', '13', '2.5', 'abc']) {
    assert.equal((await run(['config', 'set', 'cols', bad])).code, 2, bad);
  }
  assert.equal((await run(['config', 'reset', 'cols'])).code, 0);
  assert.equal(readAzConfig({ AM_HOME: home }).values.cols, 3);
  assert.equal(existsSync(join(home, 'config.json')), false);
});

test('az phase2: chart accepts grouped numbers, warns on non-100 pie and mixed limits units, and ships mobile css', () => {
  const barRes = renderDoc('## A\n```chart bar horizontal unit=USD\nAlpha | 1,200\nBeta | 113,600\n```\n');
  assert.match(barRes.html, /113600USD/);
  assert.match(barRes.html, /1200USD/);
  assert.match(barRes.html, /@media \(max-width: 480px\)/);

  const pieRes = renderDoc('## A\n```chart pie unit=%\nAlpha | 55\nBeta | 30\n```\n');
  assert.ok(pieRes.stats.componentWarnings.some((w) => w.component === 'chart' && /sums to 85%/.test(w.message)));

  const limMix = renderDoc('## A\n```limits\nRevenue | 5 / 10 | M$\nBacklog | 30 / 50 | K PCS\n```\n');
  assert.ok(limMix.stats.componentWarnings.some((w) => w.component === 'limits' && /mixes multiple units/.test(w.message)));

  const limOk = renderDoc('## A\n```limits\nUsed | 5 / 10 | GB\nPeak | 8 / 10 | GB\n```\n');
  assert.equal(limOk.stats.componentWarnings.filter((w) => w.component === 'limits').length, 0);
});
