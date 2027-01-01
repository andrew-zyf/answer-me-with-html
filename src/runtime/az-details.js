// Loaded only when a page has user <details> drawers: adds a toolbar Expand/Collapse All button
// and opens closed drawers automatically while printing or exporting to PDF.
(() => {
  const drawers = [...document.querySelectorAll('.am-md details:not(.am-ch-data):not(.am-outline):not(.am-reply-raw)')];
  if (!drawers.length) return;

  const toolbar = document.querySelector('.am-toolbar');
  if (toolbar) {
    const expandLabel = toolbar.getAttribute('data-am-details-expand') || 'Expand all';
    const collapseLabel = toolbar.getAttribute('data-am-details-collapse') || 'Collapse all';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'am-btn am-btn--details-toggle';
    btn.setAttribute('data-am', 'details-toggle');

    const sync = () => {
      const allOpen = drawers.every((d) => d.open);
      btn.textContent = allOpen ? collapseLabel : expandLabel;
      btn.setAttribute('aria-pressed', String(allOpen));
    };

    btn.addEventListener('click', () => {
      const shouldOpen = !drawers.every((d) => d.open);
      for (const d of drawers) d.open = shouldOpen;
      sync();
    });
    for (const d of drawers) d.addEventListener('toggle', sync);
    sync();

    const anchor = toolbar.querySelector('.am-btn--reply');
    if (anchor) toolbar.insertBefore(btn, anchor);
    else toolbar.append(btn);
  }

  let printSnapshot = null;
  window.addEventListener('beforeprint', () => {
    printSnapshot = drawers.map((d) => d.open);
    for (const d of drawers) d.open = true;
  });
  window.addEventListener('afterprint', () => {
    if (!printSnapshot) return;
    drawers.forEach((d, idx) => {
      if (printSnapshot[idx] === false) d.open = false;
    });
    printSnapshot = null;
  });
})();
