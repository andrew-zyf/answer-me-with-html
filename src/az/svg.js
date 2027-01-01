// Offline SVG sanitizer: strips remote stylesheet @import and <link> imports (e.g., Google Fonts)
// so embedded SVGs and raw svg fences stay 100% self-contained offline (P3 / G2 / G3).

const REMOTE_AT_IMPORT = /@import\s+(?:url\s*\(\s*["']?https?:\/\/[^)"']*["']?\s*\)|["']https?:\/\/[^"']*["'])[^;]*;?[ \t]*\r?\n?/gi;
const REMOTE_LINK_TAG = /<link\b(?=[^>]*\brel\s*=\s*["']?stylesheet\b)(?=[^>]*\bhref\s*=\s*["']?https?:\/\/)[^>]*>\s*/gi;
const REMAINING_REMOTE = /(?:@import\b[^\n;]*https?:\/\/|fonts\.googleapis\.com|<link\b[^>]*https?:\/\/)/gi;

export function sanitizeSvg(svgText) {
  const input = String(svgText ?? '');
  let removed = 0;
  let svg = input.replace(REMOTE_AT_IMPORT, () => {
    removed++;
    return '';
  });
  svg = svg.replace(REMOTE_LINK_TAG, () => {
    removed++;
    return '';
  });
  const remaining = svg.match(REMAINING_REMOTE) ?? [];
  return {
    svg: removed > 0 ? svg : input,
    removed,
    remaining,
  };
}
