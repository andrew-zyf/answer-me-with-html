// Localized UI labels for fork-specific controls, kept under src/az/ so upstream language files stay untouched (P1 / G4).

export function detailsToggleLabels(htmlLang = 'en') {
  const lang = String(htmlLang ?? '').toLowerCase();
  if (lang.startsWith('zh-hant') || lang.startsWith('zh-tw') || lang.startsWith('zh-hk')) {
    return { expand: '展開全部', collapse: '收合全部' }; // lang-ok: Traditional Chinese UI label
  }
  if (lang.startsWith('zh')) {
    return { expand: '展开全部', collapse: '收起全部' }; // lang-ok: Simplified Chinese UI label
  }
  return { expand: 'Expand all', collapse: 'Collapse all' };
}
