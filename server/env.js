// Minimal .env support without the dotenv package.
//
// Rules:
// - one KEY=VALUE per line, an optional leading `export ` is ignored
// - blank lines and lines starting with # are ignored
// - unquoted values: a ` #` (whitespace + hash) starts an inline comment; surrounding whitespace is trimmed
// - values may be wrapped in "double", 'single' or `back` quotes; double quotes understand \n \r \t \" \\
// - variables that already exist in process.env are never overridden (not even with an empty value)
import { readFileSync } from 'node:fs';

const LINE_RE = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;

/** Parse the text of a .env file into a plain object. */
export function parseEnv(source) {
  const result = {};
  const lines = String(source).replace(/^﻿/, '').split(/\r\n|\n|\r/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = LINE_RE.exec(trimmed);
    if (!match) continue;
    result[match[1]] = parseValue(match[2]);
  }
  return result;
}

function parseValue(raw) {
  const quote = raw[0];
  if (quote === '"' || quote === "'" || quote === '`') {
    let out = '';
    for (let i = 1; i < raw.length; i++) {
      const ch = raw[i];
      if (ch === '\\' && quote === '"' && i + 1 < raw.length) {
        const next = raw[++i];
        out += next === 'n' ? '\n' : next === 'r' ? '\r' : next === 't' ? '\t' : next;
      } else if (ch === quote) {
        return out; // anything after the closing quote (e.g. a comment) is ignored
      } else {
        out += ch;
      }
    }
    // Unterminated quote: fall back to the plain-value rules below.
  }
  return raw.replace(/(^|\s)#.*$/, '').trim();
}

/**
 * Load a .env file into `env` (process.env by default) without overriding existing variables.
 * A missing file is not an error.
 * @returns {{ loaded: boolean, keys: string[] }} keys = variables that were actually set
 */
export function loadEnvFile(filePath, env = process.env) {
  let source;
  try {
    source = readFileSync(filePath, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'EISDIR' || err.code === 'ENOTDIR') return { loaded: false, keys: [] };
    throw err;
  }
  const keys = [];
  for (const [key, value] of Object.entries(parseEnv(source))) {
    // `=== undefined` (not `in`) so this also works with the case-insensitive process.env on Windows.
    if (env[key] === undefined) {
      env[key] = value;
      keys.push(key);
    }
  }
  return { loaded: true, keys };
}
