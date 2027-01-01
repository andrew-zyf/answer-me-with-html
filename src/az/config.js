// Fork-specific config keys stored in the same config.json as src/config.js.
// Kept separate so upstream src/config.js and test/config.test.js stay untouched (P1 / G4).

import { readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { configPath, ConfigError } from '../config.js';
import { ensureHome } from '../home.js';

export const AZ_CONFIG_KEYS = Object.freeze({
  cols: { type: 'int', min: 1, max: 12, default: 3, label: 'Default sheet grid columns' },
});

export const isAzConfigKey = (key) => Object.prototype.hasOwnProperty.call(AZ_CONFIG_KEYS, key);

function coerceInt(key, raw) {
  const spec = AZ_CONFIG_KEYS[key];
  const text = String(raw).trim();
  if (!/^-?\d+$/.test(text)) {
    throw new ConfigError(`${key} must be a whole number from ${spec.min} to ${spec.max}`);
  }
  const n = Number(text);
  if (!Number.isInteger(n) || n < spec.min || n > spec.max) {
    throw new ConfigError(`${key} must be a whole number from ${spec.min} to ${spec.max}`);
  }
  return n;
}

function readStored(env) {
  const file = configPath(env);
  if (!existsSync(file)) return {};
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}

function writeStored(stored, env) {
  const file = configPath(env);
  if (!Object.keys(stored).length) {
    rmSync(file, { force: true });
    return;
  }
  ensureHome(dirname(file));
  writeFileSync(file, `${JSON.stringify(stored, null, 2)}\n`);
}

export function readAzConfig(env = process.env) {
  const stored = readStored(env);
  const values = {};
  for (const [key, spec] of Object.entries(AZ_CONFIG_KEYS)) {
    if (key in stored) {
      try {
        values[key] = coerceInt(key, stored[key]);
      } catch {
        values[key] = spec.default;
      }
    } else {
      values[key] = spec.default;
    }
  }
  return { values, stored };
}

export function setAzConfig(key, raw, env = process.env) {
  if (!isAzConfigKey(key)) {
    throw new ConfigError(`No fork setting named "${key}". Available: ${Object.keys(AZ_CONFIG_KEYS).join(' | ')}`);
  }
  const value = coerceInt(key, raw);
  const stored = readStored(env);
  writeStored({ ...stored, [key]: value }, env);
  return value;
}

export function resetAzConfig(key, env = process.env) {
  if (!isAzConfigKey(key)) {
    throw new ConfigError(`No fork setting named "${key}". Available: ${Object.keys(AZ_CONFIG_KEYS).join(' | ')}`);
  }
  const stored = readStored(env);
  const next = Object.fromEntries(Object.entries(stored).filter(([k]) => k !== key));
  writeStored(next, env);
}

export function formatAzConfigLines(env = process.env) {
  const { values, stored } = readAzConfig(env);
  return Object.entries(AZ_CONFIG_KEYS).map(([k, spec]) => {
    const mark = k in stored ? '*' : ' ';
    const shown = String(values[k]);
    return `${mark} ${k.padEnd(19)}${shown.length >= 10 ? `${shown} ` : shown.padEnd(10)}${spec.label} (${spec.min}-${spec.max})`;
  });
}
