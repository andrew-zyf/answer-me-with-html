// Fork Markdown helpers: <details> blank-line tolerance, CJK bold delimiter fix, and external link target="_blank".
// Kept in a dedicated module under src/az/ so upstream merge conflicts stay minimal (P1 / G4).

const FENCE_OPEN = /^[ \t]*(`{3,}|~{3,})/;
const SUMMARY_CLOSE = /<\/summary>\s*$/i;
const DETAILS_CLOSE = /^\s*<\/details>\s*$/i;
const TABLE_ROW = /^\s*\|.+\|\s*$/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/;

// Unicode escapes keep this source file ASCII/English for test/language.test.js.
const CJK_OR_WORD = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{L}\p{N}]/u;
const CJK_CLOSE_PUNCT = /[\uFF1A\uFF1B\uFF0C\u3002\uFF01\uFF1F\u3001\uFF09\u3011\u300B\u300D\u300F\u201D\u2019]/;
const CJK_OPEN_PUNCT = /[\uFF08\u3010\u300A\u300C\u300E\u201C\u2018]/;

// Insert blank lines around Markdown content inside <details> only when missing after </summary>
// or right before </details> following a table/list line. Valid blocks remain byte-identical.
export function normalizeDetailsMarkdown(text) {
  const src = String(text ?? '');
  if (!/<details\b/i.test(src) || !/<\/summary>/i.test(src)) return src;
  const lines = src.split('\n');
  const out = [];
  let fence = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const mFence = line.match(FENCE_OPEN);
    if (fence) {
      out.push(line);
      if (mFence && mFence[1][0] === fence[0] && mFence[1].length >= fence.length && !trimmed.slice(mFence[1].length)) {
        fence = null;
      }
      continue;
    }
    if (mFence) {
      fence = mFence[1];
      out.push(line);
      continue;
    }

    if (DETAILS_CLOSE.test(line) && i > 0) {
      const prev = out[out.length - 1] ?? '';
      if (prev.trim() !== '' && (TABLE_ROW.test(prev) || LIST_ITEM.test(prev))) {
        out.push('');
      }
      out.push(line);
      continue;
    }

    out.push(line);
    if (SUMMARY_CLOSE.test(line) && i + 1 < lines.length) {
      const next = lines[i + 1];
      if (next.trim() !== '' && !DETAILS_CLOSE.test(next)) {
        out.push('');
      }
    }
  }
  return out.join('\n');
}

function fixCjkBoldLine(line) {
  if (!line.includes('**')) return line;
  let out = '';
  let i = 0;
  const n = line.length;

  while (i < n) {
    // Skip inline HTML tags and comments so attributes are never rewritten.
    if (line[i] === '<') {
      if (line.startsWith('<!--', i)) {
        const end = line.indexOf('-->', i + 4);
        if (end !== -1) {
          out += line.slice(i, end + 3);
          i = end + 3;
          continue;
        }
      } else {
        const end = line.indexOf('>', i + 1);
        if (end !== -1 && /^<\/?[A-Za-z!]/.test(line.slice(i, end + 1))) {
          out += line.slice(i, end + 1);
          i = end + 1;
          continue;
        }
      }
    }

    // Skip inline code spans outside bold markers.
    if (line[i] === '`') {
      let tickLen = 1;
      while (i + tickLen < n && line[i + tickLen] === '`') tickLen++;
      const marker = '`'.repeat(tickLen);
      const end = line.indexOf(marker, i + tickLen);
      if (end !== -1) {
        out += line.slice(i, end + tickLen);
        i = end + tickLen;
        continue;
      }
    }

    // Skip inline math spans ($...$ or $$...$$) outside bold markers.
    if (line[i] === '$' && (i === 0 || line[i - 1] !== '\\')) {
      const mathLen = line[i + 1] === '$' ? 2 : 1;
      const marker = '$'.repeat(mathLen);
      const end = line.indexOf(marker, i + mathLen);
      if (end !== -1) {
        out += line.slice(i, end + mathLen);
        i = end + mathLen;
        continue;
      }
    }

    // Skip escaped asterisks.
    if (line[i] === '\\' && line[i + 1] === '*') {
      out += '\\*';
      i += 2;
      continue;
    }

    // Handle **inner** only when it is strictly double asterisk (not ***triple***).
    if (line[i] === '*' && line[i + 1] === '*' && line[i + 2] !== '*') {
      let j = i + 2;
      let close = -1;
      while (j < n) {
        if (line[j] === '\\' && j + 1 < n) {
          j += 2;
          continue;
        }
        if (line[j] === '`') {
          let tickLen = 1;
          while (j + tickLen < n && line[j + tickLen] === '`') tickLen++;
          const marker = '`'.repeat(tickLen);
          const endTick = line.indexOf(marker, j + tickLen);
          if (endTick !== -1) {
            j = endTick + tickLen;
            continue;
          }
        }
        if (line[j] === '*' && line[j + 1] === '*' && line[j + 2] !== '*' && (j === 0 || line[j - 1] !== '*')) {
          close = j;
          break;
        }
        j++;
      }

      if (close !== -1) {
        const inner = line.slice(i + 2, close);
        const validInner = inner.length > 0 && !/^\s|\s$/.test(inner) && !inner.includes('**');
        if (validInner) {
          const prev = i > 0 ? line[i - 1] : '';
          const next = close + 2 < n ? line[close + 2] : '';
          const firstChar = inner[0];
          const lastChar = inner[inner.length - 1];
          const brokenLeft = Boolean(prev) && CJK_OR_WORD.test(prev) && (CJK_OPEN_PUNCT.test(firstChar) || firstChar === '`');
          const brokenRight = Boolean(next) && CJK_OR_WORD.test(next) && (CJK_CLOSE_PUNCT.test(lastChar) || lastChar === '`');
          if (brokenLeft || brokenRight) {
            out += `<strong>${inner}</strong>`;
            i = close + 2;
            continue;
          }
        }
      }
      out += '**';
      i += 2;
      continue;
    }

    out += line[i];
    i++;
  }

  return out;
}

// Rewrite **...** spans that fail CommonMark flanking delimiter rules next to CJK punctuation or backticks.
export function fixCjkBold(text) {
  const src = String(text ?? '');
  if (!src.includes('**')) return src;
  const lines = src.split('\n');
  let fence = null;
  let inDisplayMath = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const mFence = line.match(FENCE_OPEN);
    if (fence) {
      if (mFence && mFence[1][0] === fence[0] && mFence[1].length >= fence.length && !trimmed.slice(mFence[1].length)) {
        fence = null;
      }
      continue;
    }
    if (mFence) {
      fence = mFence[1];
      continue;
    }
    if (inDisplayMath) {
      if (trimmed.endsWith('$$')) inDisplayMath = false;
      continue;
    }
    if (/^ {0,3}\$\$[ \t]*$/.test(line)) {
      inDisplayMath = true;
      continue;
    }
    if (line.includes('**')) {
      lines[i] = fixCjkBoldLine(line);
    }
  }
  return lines.join('\n');
}

export function preprocessMarkdown(text) {
  return fixCjkBold(normalizeDetailsMarkdown(text));
}

const PROTECTED_CHUNK = /<!--[\s\S]*?-->|<(textarea|script|style)\b[^>]*>[\s\S]*?<\/\1\s*>|<a\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const HREF_HTTP = /\bhref\s*=\s*(?:"https?:\/\/[^"]*"|'https?:\/\/[^']*'|https?:\/\/[^\s>]+)/i;
const HAS_TARGET = /\btarget\s*=/i;
const REL_ATTR = /\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;

// Add target="_blank" rel="noopener noreferrer" to external http(s) links in rendered HTML,
// skipping comments, script/style/textarea elements, and links that already declare target=.
export function addExternalLinkTargets(html) {
  return String(html ?? '').replace(PROTECTED_CHUNK, (match) => {
    if (!match.toLowerCase().startsWith('<a')) return match;
    if (!HREF_HTTP.test(match) || HAS_TARGET.test(match)) return match;
    const relMatch = match.match(REL_ATTR);
    if (relMatch) {
      const existing = (relMatch[1] ?? relMatch[2] ?? relMatch[3] ?? '').split(/\s+/).filter(Boolean);
      for (const token of ['noopener', 'noreferrer']) {
        if (!existing.some((t) => t.toLowerCase() === token)) existing.push(token);
      }
      return match.replace(REL_ATTR, `rel="${existing.join(' ')}"`).replace(/>$/, ' target="_blank">');
    }
    return match.replace(/>$/, ' target="_blank" rel="noopener noreferrer">');
  });
}
