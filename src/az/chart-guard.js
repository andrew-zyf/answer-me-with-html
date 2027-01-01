// Browser-safe chart and limits guardrails (no Node built-ins so site/build.mjs bundles cleanly).

export const GROUPED_NUMBER = /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;

export function normalizeGroupedNumber(cell) {
  const s = String(cell ?? '').trim();
  return GROUPED_NUMBER.test(s) ? s.replaceAll(',', '') : s;
}

export function checkPiePercentTotal(rows, unit) {
  if (unit !== '%') return null;
  const total = rows.reduce((sum, r) => sum + r.values[0], 0);
  if (Math.abs(total - 100) <= 0.5) return null;
  return `chart pie with unit=% sums to ${Number(total.toFixed(2))}%, not 100%; adjust slices or use chart bar horizontal`;
}

export function checkLimitsMixedUnits(rows) {
  const units = new Set(rows.map((r) => String(r.unit ?? '').trim()).filter(Boolean));
  if (units.size <= 1) return null;
  return `limits block mixes multiple units (${[...units].join(', ')}); split by unit or use chart bar`;
}
