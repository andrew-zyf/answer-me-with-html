// Non-overwriting versioned output paths for --no-overwrite (P3 / G3).

import { existsSync, readdirSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Return filePath when it does not exist; otherwise return <base>_v<N><ext>
// where N is one higher than the largest existing version in the same directory.
export function nextVersionedPath(filePath) {
  if (!existsSync(filePath)) return filePath;
  const dir = dirname(filePath);
  const ext = extname(filePath);
  const stem = basename(filePath, ext);
  const baseStem = stem.replace(/_v[1-9]\d*$/, '');
  const re = new RegExp(`^${escapeRegExp(baseStem)}(?:_v([1-9]\\d*))?${escapeRegExp(ext)}$`);
  let maxVer = 1;
  try {
    for (const entry of readdirSync(dir)) {
      const m = re.exec(entry);
      if (m) maxVer = Math.max(maxVer, Number(m[1] ?? 1));
    }
  } catch {
    // Fall back to _v2 when the directory cannot be listed.
  }
  return join(dir, `${baseStem}_v${maxVer + 1}${ext}`);
}
