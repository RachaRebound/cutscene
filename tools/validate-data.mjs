#!/usr/bin/env node
/*
 * tools/validate-data.mjs - checks CUTSCENE's public/data/*.json against docs/DATA_SCHEMA.md
 *
 *   node tools/validate-data.mjs            compact report (first 25 messages per file and level)
 *   node tools/validate-data.mjs --all      print every message
 *   node tools/validate-data.mjs --strict   warnings fail the run too
 *
 * Zero dependencies (node: built-ins only).
 * Vocabularies, enum values and the canonical hairstyle table are parsed from docs/DATA_SCHEMA.md, the single source
 * of truth. Each parsed list is verified (ids found, no duplicates, count equals the "(N)" in its heading); if the doc
 * is missing or a list fails that check, the embedded FALLBACK copy below is used and a warning says so.
 * A missing data file is a WARNING, never a crash (teammates may still be writing it).
 * Exit code: 1 if there is any error (or any warning with --strict), otherwise 0.
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = join(ROOT, 'public', 'data');
const SCHEMA_PATH = join(ROOT, 'docs', 'DATA_SCHEMA.md');
const SCHEMA_LABEL = 'docs/DATA_SCHEMA.md';
const DATA_FILES = ['hairstyles.json', 'anime.json', 'icons.json', 'colors.json', 'fashion.json', 'taste.json'];
const rel = (p) => relative(ROOT, p).split('\\').join('/');

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: node tools/validate-data.mjs [--all] [--strict]\n' +
    '  --all     print every message (default: first 25 per file and level)\n' +
    '  --strict  treat warnings as errors');
  process.exit(0);
}
const SHOW_ALL = args.includes('--all');
const STRICT = args.includes('--strict');
const MAX_SHOWN = 25;

// Rules that DATA_SCHEMA.md states in prose rather than as lists (ranges are written next to each check below).
const MIN_COUNT = { 'hairstyles.json': 100, 'anime.json': 100, 'icons.json': 100 };
const ANILIST_IMAGE_PREFIX = 'https://s4.anilist.co/';
const COMMONS_IMAGE_PREFIX = 'https://upload.wikimedia.org/wikipedia/commons/';
const COMMONS_PAGE_PREFIX = 'https://commons.wikimedia.org/wiki/File:';
const HAIR_HEX_MAX_DISTANCE = 250; // "redmean" RGB distance (0-765); beyond this hairHex clearly is not its hairColor
const TASTE_GROUPS = ['favoriteColors', 'music', 'animeGenres', 'fashion'];
const LABEL_GROUPS = [...TASTE_GROUPS, 'faceShapes', 'skinDepths', 'undertones', 'textures', 'lengths', 'vibes'];

// Embedded copy of the schema vocabularies - used ONLY when docs/DATA_SCHEMA.md is missing or cannot be parsed.
const FALLBACK = {
  faceShapes: ['oval', 'round', 'square', 'heart', 'diamond', 'oblong', 'triangle'],
  vibes: ['cute', 'cool', 'edgy', 'elegant', 'sporty', 'street', 'natural', 'romantic', 'bold', 'retro', 'gothic',
    'cyber', 'preppy', 'idol', 'artsy', 'fantasy'],
  lengths: ['buzz', 'short', 'medium', 'long', 'extra-long'],
  textures: ['straight', 'wavy', 'curly', 'coily'],
  presentation: ['masc', 'fem', 'unisex'],
  skinDepths: ['very-fair', 'fair', 'medium', 'tan', 'brown', 'deep'],
  undertones: ['cool', 'neutral', 'warm', 'olive'],
  favoriteColors: ['red', 'pink', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'black', 'white', 'gray',
    'brown', 'beige', 'pastel', 'neon', 'metallic'],
  music: ['pop', 'k-pop', 'j-pop', 'rock', 'metal', 'punk', 'hip-hop', 'r-and-b', 'edm', 'lo-fi', 'jazz', 'classical',
    'indie', 'city-pop', 'vocaloid', 'anime-ost', 'folk', 'latin'],
  animeGenres: ['shonen', 'shojo', 'slice-of-life', 'isekai', 'sci-fi', 'dark-fantasy', 'horror', 'sports', 'idol',
    'comedy', 'psychological', 'magical-girl', 'romance', 'seinen'],
  fashion: ['streetwear', 'techwear', 'y2k', 'harajuku', 'k-fashion', 'minimalist', 'old-money', 'preppy',
    'smart-casual', 'gothic', 'punk', 'grunge', 'e-style', 'vintage', 'bohemian', 'cottagecore', 'athleisure',
    'dark-academia', 'city-boy', 'coquette', 'visual-kei', 'workwear', 'avant-garde', 'soft-aesthetic'],
  hairColors: ['jet-black', 'blue-black', 'soft-black', 'dark-brown', 'chestnut', 'mocha', 'ash-brown', 'caramel',
    'honey-blonde', 'golden-blonde', 'ash-blonde', 'platinum-blonde', 'strawberry-blonde', 'auburn', 'copper', 'ginger',
    'silver', 'snow-white', 'pastel-pink', 'hot-pink', 'rose-gold', 'peach', 'coral', 'cherry-red', 'fire-red',
    'burgundy', 'lavender', 'purple', 'mint', 'teal', 'emerald', 'electric-blue', 'navy', 'ice-blue', 'tangerine',
    'pastel-yellow', 'sunset-ombre', 'galaxy-ombre', 'split-dye'],
  // enums written inline in section 3
  family: ['natural', 'warm', 'cool', 'pastel', 'vivid', 'multi'],
  gender: ['male', 'female', 'nonbinary'],
  kind: ['irl', 'fictional'],
  thickness: ['fine', 'medium', 'thick'],
};

// ------------------------------------------------------------------------------------------------------------------
// Issue collection
const issues = new Map(); // file -> { error: string[], warn: string[] }
const summary = new Map(); // file -> { state: 'checked' | 'missing' | 'unreadable', count?, unit?, extra? }
const bucket = (file) => issues.get(file) ?? issues.set(file, { error: [], warn: [] }).get(file);
const error = (file, msg) => bucket(file).error.push(msg);
const warn = (file, msg) => bucket(file).warn.push(msg);

function itemCtx(file, index, item) {
  const id = isObj(item) && typeof item.id === 'string' ? ` ${item.id}` : '';
  return labelCtx(file, `[${index}]${id}`, index);
}
function labelCtx(file, label, index = label) {
  return { index, error: (m) => error(file, `${label}: ${m}`), warn: (m) => warn(file, `${label}: ${m}`) };
}

// ------------------------------------------------------------------------------------------------------------------
// Small helpers
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const EMOJI_RE = /\p{Extended_Pictographic}/u;
const NSFW_RE = /\b(nsfw|nude|nudity|naked|nipples?|areolae?|cleavage|panties|pantsu|pantyshot|upskirt|underwear|lingerie|topless|bottomless|erotic|sexy|sex|sexual|genitals?|loli|shota)\b/i;
const NON_FREE_RE = /\bNC\b|\bND\b|non-?commercial|no-?deriv|fair use|all rights reserved|non-free/i;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isHex = (v) => typeof v === 'string' && HEX_RE.test(v);
const span = (a, b) => (b === Infinity ? `at least ${a}` : a === b ? `${a}` : `${a}-${b}`);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const preview = (list, n) => list.slice(0, n).join(', ') + (list.length > n ? ` (+${list.length - n} more)` : '');
function show(v) {
  const s = JSON.stringify(v);
  if (s === undefined) return String(v);
  return s.length > 60 ? `${s.slice(0, 57)}...` : s;
}
function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function colorDistance(a, b) { // "redmean" approximation of perceived RGB distance, 0-765
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  const rm = (r1 + r2) / 2;
  return Math.sqrt((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2);
}
function luminance(hex) { // WCAG relative luminance
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function commonsFileName(url, kind) { // file name from an upload.wikimedia.org URL or a Commons "File:" page URL
  const m = kind === 'upload'
    ? url.match(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/i)
    : url.match(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:([^?#]+)/i);
  if (!m) return null;
  let name = m[1];
  try { name = decodeURIComponent(name); } catch { /* keep it raw */ }
  return name.replace(/_/g, ' ').trim().toLowerCase();
}

// ------------------------------------------------------------------------------------------------------------------
// Schema parsing (docs/DATA_SCHEMA.md)
function parseSchema(md) {
  const lines = md.split(/\r?\n/);
  const lists = {};
  const problems = [];
  const sectionAt = (n) => lines.findIndex((l) => new RegExp(`^##\\s+${n}\\.`).test(l));
  const [s1, s2, s3] = [sectionAt(1), sectionAt(2), sectionAt(3)];

  // Section 1: "### name (N) ..." followed by a backtick list or a "| id | meaning |" table.
  if (s1 < 0) problems.push('section "## 1." (controlled vocabularies) not found');
  else {
    const blocks = [];
    for (let i = s1 + 1; i < (s2 > s1 ? s2 : lines.length); i++) {
      const h = lines[i].match(/^###\s+([A-Za-z][A-Za-z0-9]*)(.*)$/);
      if (h) blocks.push({ name: h[1], declared: h[2].match(/\((\d+)\)/)?.[1], body: [] });
      else blocks.at(-1)?.body.push(lines[i]);
    }
    for (const b of blocks) {
      const rows = b.body.map((l) => l.match(/^\|\s*([a-z0-9]+(?:-[a-z0-9]+)*)\s*\|/)?.[1]).filter((id) => id && id !== 'id');
      const ids = rows.length ? rows : [...b.body.join('\n').matchAll(/`([^`]+)`/g)]
        .flatMap((m) => m[1].split(/[\s,]+/)).filter((t) => ID_RE.test(t));
      const declared = b.declared === undefined ? null : Number(b.declared);
      if (!ids.length) problems.push(`"${b.name}": no ids found under its heading`);
      else if (new Set(ids).size !== ids.length) problems.push(`"${b.name}": the list contains duplicates`);
      else if (declared !== null && ids.length !== declared) problems.push(`"${b.name}": heading says ${declared} ids but ${ids.length} were found`);
      else lists[b.name] = ids;
    }
  }

  // Section 2: canonical hairstyles, one "id | name | length | presentation" row per line.
  let canonical = null;
  if (s2 < 0) problems.push('section "## 2." (canonical hairstyles) not found');
  else {
    const declared = Number(lines[s2].match(/\((\d+)\)/)?.[1]) || null;
    const rows = new Map();
    for (let i = s2 + 1; i < (s3 > s2 ? s3 : lines.length); i++) {
      const m = lines[i].match(/^([a-z0-9]+(?:-[a-z0-9]+)*)\s*\|\s*([^|]+?)\s*\|\s*([a-z-]+)\s*\|\s*([a-z]+)\s*$/);
      if (!m) continue;
      if (rows.has(m[1])) problems.push(`canonical hairstyle "${m[1]}" is listed twice`);
      rows.set(m[1], { name: m[2], length: m[3], presentation: m[4] });
    }
    // Rows are matched strictly (4 columns; length/presentation are checked against the vocab in loadSchema), so a
    // stale "(N)" in the heading only warns; the rows themselves are still used.
    if (!rows.size) problems.push('no canonical hairstyle rows found in section 2');
    else {
      if (declared !== null && rows.size !== declared) {
        problems.push(`section 2 heading says ${declared} hairstyles but lists ${rows.size}; using the ${rows.size} rows`);
      }
      canonical = rows;
    }
  }

  // Section 3: inline enums.
  const inlineEnum = (name, re, sep) => {
    const m = md.match(re);
    const ids = m ? m[1].split(sep).map((s) => s.trim()).filter((t) => ID_RE.test(t)) : [];
    if (ids.length) lists[name] = ids;
    else problems.push(`enum "${name}" not found in section 3`);
  };
  inlineEnum('family', /`family`:\s*`([^`]+)`/, '|');
  inlineEnum('gender', /`gender`:\s*`([^`]+)`/, '|');
  inlineEnum('kind', /`kind`:\s*`([^`]+)`/, '|');
  inlineEnum('thickness', /`thickness`:\s*subset of\s*`([^`]+)`/, ',');
  return { lists, canonical, problems };
}

function loadSchema() {
  let md = null;
  try {
    md = readFileSync(SCHEMA_PATH, 'utf8');
  } catch {
    warn(SCHEMA_LABEL, `cannot read ${rel(SCHEMA_PATH)}; using the vocabularies embedded in this script, canonical-list checks skipped`);
  }
  const parsed = md ? parseSchema(md) : { lists: {}, canonical: null, problems: [] };
  for (const p of parsed.problems) warn(SCHEMA_LABEL, p);
  const vocab = {};
  const fallbacks = [];
  for (const name of new Set([...Object.keys(FALLBACK), ...Object.keys(parsed.lists)])) {
    const ids = parsed.lists[name];
    const embedded = FALLBACK[name];
    if (ids) {
      vocab[name] = new Set(ids);
      if (embedded && (ids.length !== embedded.length || ids.some((id) => !embedded.includes(id)))) {
        warn(SCHEMA_LABEL, `"${name}" differs from the copy embedded in tools/validate-data.mjs (the doc wins; update FALLBACK)`);
      }
    } else {
      vocab[name] = new Set(embedded);
      if (md) fallbacks.push(name);
    }
  }
  if (fallbacks.length) warn(SCHEMA_LABEL, `using the embedded copy for: ${fallbacks.join(', ')}`);
  if (parsed.canonical) {
    for (const [id, row] of parsed.canonical) {
      if (!vocab.lengths.has(row.length)) warn(SCHEMA_LABEL, `canonical "${id}" has unknown length "${row.length}"`);
      if (!vocab.presentation.has(row.presentation)) warn(SCHEMA_LABEL, `canonical "${id}" has unknown presentation "${row.presentation}"`);
    }
  }
  const nLists = Object.keys(parsed.lists).length;
  const source = !md ? 'embedded copy (schema doc missing)'
    : `${rel(SCHEMA_PATH)} (${nLists} lists${parsed.canonical ? `, ${parsed.canonical.size} canonical hairstyles` : ''}${fallbacks.length ? ', some embedded fallbacks' : ''})`;
  return { vocab, canonical: parsed.canonical, source };
}

// ------------------------------------------------------------------------------------------------------------------
// Field checks. Each takes a context (c), the object (o) and the key; problems are reported, never thrown.
function text(c, o, key) {
  const v = o[key];
  if (v === undefined) return void c.error(`missing "${key}"`);
  if (!isText(v)) return void c.error(`"${key}" must be a non-empty string (got ${show(v)})`);
  return v;
}
function oneOf(c, o, key, set, what) {
  const v = o[key];
  if (v === undefined) return void c.error(`missing "${key}"`);
  if (!set.has(v)) return void c.error(`"${key}" ${show(v)} is not a valid ${what}`);
  return v;
}
function int(c, o, key, min, max) {
  const v = o[key];
  if (v === undefined) return void c.error(`missing "${key}"`);
  if (!Number.isInteger(v) || v < min || v > max) return void c.error(`"${key}" must be an integer ${min}-${max} (got ${show(v)})`);
  return v;
}
function hex(c, o, key) {
  const v = o[key];
  if (v === undefined) return void c.error(`missing "${key}"`);
  if (!isHex(v)) return void c.error(`"${key}" must be a "#RRGGBB" color (got ${show(v)})`);
  return v;
}
function textList(c, o, key, { min = 1, max = Infinity, soft } = {}) {
  const v = o[key];
  if (v === undefined) return void c.error(`missing "${key}"`);
  if (!Array.isArray(v)) return void c.error(`"${key}" must be an array of strings (got ${show(v)})`);
  if (!v.every(isText)) c.error(`"${key}" must contain only non-empty strings`);
  if (v.length < min || v.length > max) c.error(`"${key}" needs ${span(min, max)} entries (has ${v.length})`);
  else if (soft && (v.length < soft[0] || v.length > soft[1])) c.warn(`"${key}" should have ${span(...soft)} entries (has ${v.length})`);
  return v;
}
// Array of ids. `set` = closed vocabulary (null: any kebab-case id); `ref` = ids that must exist in another file.
function idList(c, o, key, set, what, { min = 1, max = Infinity, soft, ref = null, refName = '', refSoft = false } = {}) {
  const v = o[key];
  if (v === undefined) return void c.error(`missing "${key}"`);
  if (!Array.isArray(v)) return void c.error(`"${key}" must be an array of ${what} ids (got ${show(v)})`);
  if (v.length < min || v.length > max) c.error(`"${key}" needs ${span(min, max)} ${what} ids (has ${v.length})`);
  else if (soft && (v.length < soft[0] || v.length > soft[1])) c.warn(`"${key}" should list ${span(...soft)} ids (has ${v.length})`);
  const seen = new Set();
  for (const x of v) {
    if (typeof x !== 'string') { c.error(`"${key}" contains a non-string ${show(x)}`); continue; }
    if (seen.has(x)) c.error(`"${key}" lists "${x}" twice`);
    seen.add(x);
    if (set ? !set.has(x) : !ID_RE.test(x)) { c.error(`"${key}": ${show(x)} is not a valid ${what} id`); continue; }
    if (ref && !ref.has(x)) (refSoft ? c.warn : c.error)(`"${key}": "${x}" not found in ${refName}`);
  }
  return v;
}
// Object that must contain exactly `keys`, each an integer min..max (faceShapes, undertones, skinDepths).
function scoreMap(c, o, key, keys, min, max) {
  const v = o[key];
  if (v === undefined) return void c.error(`missing "${key}"`);
  if (!isObj(v)) return void c.error(`"${key}" must be an object (got ${show(v)})`);
  const missing = keys.filter((k) => !(k in v));
  if (missing.length) c.error(`"${key}" is missing ${missing.join(', ')}`);
  for (const [k, n] of Object.entries(v)) {
    if (!keys.includes(k)) c.error(`"${key}" has unknown key "${k}"`);
    else if (!Number.isInteger(n) || n < min || n > max) c.error(`"${key}.${k}" must be an integer ${min}-${max} (got ${show(n)})`);
  }
  return v;
}
// Object of vocabulary id -> integer weight (vibes).
function weightMap(c, o, key, set, what, { minKeys = 1, maxKeys = 5, min = 1, max = 3 } = {}) {
  const v = o[key];
  if (v === undefined) return void c.error(`missing "${key}"`);
  if (!isObj(v)) return void c.error(`"${key}" must be an object of ${what} id -> weight (got ${show(v)})`);
  const n = Object.keys(v).length;
  if (n < minKeys || n > maxKeys) c.error(`"${key}" needs ${span(minKeys, maxKeys)} entries (has ${n})`);
  for (const [k, w] of Object.entries(v)) {
    if (!set.has(k)) c.error(`"${key}": "${k}" is not a valid ${what} id`);
    else if (!Number.isInteger(w) || w < min || w > max) c.error(`"${key}.${k}" must be an integer ${min}-${max} (got ${show(w)})`);
  }
  return v;
}
function uniqueId(c, o, seen, set = null, what = '') {
  const id = o.id;
  if (id === undefined) return void c.error('missing "id"');
  if (typeof id !== 'string' || !ID_RE.test(id)) return void c.error(`"id" ${show(id)} must be a lowercase kebab-case string`);
  if (seen.has(id)) c.error(`duplicate id (also at [${seen.get(id)}])`);
  else seen.set(id, c.index);
  if (set && !set.has(id)) c.error(`"${id}" is not a ${what} id from the schema`);
  return id;
}
function knownKeys(c, o, keys) {
  const extra = Object.keys(o).filter((k) => !keys.includes(k));
  if (extra.length) c.warn(`unexpected field(s): ${extra.join(', ')}`);
}
function checkPrompt(c, prompt, style) { // section 4 house style; `style` is 'portrait' (hairstyles) or 'outfit' (fashion)
  const tags = prompt.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  const has = (t) => tags.includes(t);
  if (['1girl', '1boy'].filter(has).length !== 1) c.warn('"pixaiPrompt" should contain exactly one of 1girl / 1boy');
  if (!has('solo')) c.warn('"pixaiPrompt" should contain "solo"');
  if (style === 'portrait' && !has('upper body') && !has('portrait')) c.warn('"pixaiPrompt" should contain "upper body" or "portrait"');
  if (style === 'outfit' && !has('full body')) c.warn('"pixaiPrompt" should contain "full body"');
  if (!has('simple background') || !has('light pink background')) c.warn('"pixaiPrompt" should contain "simple background, light pink background"');
  if (tags.length > 45) c.warn(`"pixaiPrompt" has ${tags.length} tags (keep it under ~40)`);
  const bad = prompt.match(NSFW_RE);
  if (bad) c.error(`"pixaiPrompt" contains a disallowed tag ("${bad[0]}")`);
}

// ------------------------------------------------------------------------------------------------------------------
// File loading
const MISSING_NOTE = {
  'hairstyles.json': () => (SCHEMA.canonical
    ? 'character hairstyle ids are checked against the canonical list instead (unknown ones are warnings)'
    : 'character hairstyle ids only get a format check'),
  'colors.json': () => 'hairColor ids elsewhere are checked against the schema vocabulary only',
  'fashion.json': () => 'fashion ids elsewhere are checked against the schema vocabulary only',
};
function loadJson(file) {
  const path = join(DATA_DIR, file);
  if (!existsSync(path)) {
    warn(file, `not found (${rel(path)}), skipped${MISSING_NOTE[file] ? `; ${MISSING_NOTE[file]()}` : ''}`);
    summary.set(file, { state: 'missing' });
    return undefined;
  }
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (e) {
    error(file, `cannot read: ${e.message}`);
    summary.set(file, { state: 'unreadable' });
    return undefined;
  }
  if (raw.charCodeAt(0) === 0xfeff) {
    warn(file, 'starts with a byte-order mark; save as UTF-8 without BOM');
    raw = raw.slice(1);
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    error(file, `invalid JSON: ${e.message}`);
    summary.set(file, { state: 'unreadable' });
    return undefined;
  }
  const indent = raw.match(/\n([ \t]+)\S/)?.[1];
  if (indent === undefined) { if (raw.length > 200) warn(file, 'not pretty-printed (schema: 2-space indent)'); }
  else if (indent !== '  ') warn(file, `indented with ${show(indent)}; schema asks for 2 spaces`);
  summary.set(file, { state: 'checked' });
  return data;
}

// ------------------------------------------------------------------------------------------------------------------
// Validators, one per file
const SCHEMA = loadSchema();
const V = SCHEMA.vocab;
const data = Object.fromEntries(DATA_FILES.map((f) => [f, loadJson(f)]));
const idsOf = (list) => (Array.isArray(list)
  ? new Set(list.filter((x) => isObj(x) && typeof x.id === 'string').map((x) => x.id)) : null);
const colorById = new Map((Array.isArray(data['colors.json']) ? data['colors.json'] : [])
  .filter((x) => isObj(x) && typeof x.id === 'string').map((x) => [x.id, x]));
const hairstyleIds = idsOf(data['hairstyles.json']);
const refs = {
  colors: idsOf(data['colors.json']),
  fashion: idsOf(data['fashion.json']),
  hairstyles: hairstyleIds ?? (SCHEMA.canonical ? new Set(SCHEMA.canonical.keys()) : null),
  hairstylesName: hairstyleIds ? 'hairstyles.json' : 'the canonical hairstyle list',
  hairstylesSoft: !hairstyleIds,
};

function validateHairstyles(list, file) {
  if (!Array.isArray(list)) return void error(file, 'top level must be a JSON array');
  const KEYS = ['id', 'name', 'aka', 'length', 'presentation', 'textures', 'faceShapes', 'vibes', 'maintenance', 'daring',
    'thickness', 'bestColors', 'fashion', 'description', 'whyItWorks', 'barberTalk', 'styling', 'products', 'pixaiPrompt'];
  const seen = new Map();
  list.forEach((item, i) => {
    const c = itemCtx(file, i, item);
    if (!isObj(item)) return c.error('entry must be an object');
    const id = uniqueId(c, item, seen);
    text(c, item, 'name');
    if (item.aka !== undefined && (!Array.isArray(item.aka) || !item.aka.every(isText))) c.error('"aka" must be an array of strings');
    const length = oneOf(c, item, 'length', V.lengths, 'length');
    const presentation = oneOf(c, item, 'presentation', V.presentation, 'presentation');
    idList(c, item, 'textures', V.textures, 'texture', { max: V.textures.size });
    scoreMap(c, item, 'faceShapes', [...V.faceShapes], 1, 5);
    weightMap(c, item, 'vibes', V.vibes, 'vibe', { minKeys: 2, maxKeys: 5 });
    int(c, item, 'maintenance', 1, 5);
    int(c, item, 'daring', 1, 5);
    idList(c, item, 'thickness', V.thickness, 'thickness', { max: V.thickness.size });
    idList(c, item, 'bestColors', V.hairColors, 'hairColor', { min: 3, max: 6, ref: refs.colors, refName: 'colors.json' });
    idList(c, item, 'fashion', V.fashion, 'fashion', { min: 2, max: 4, ref: refs.fashion, refName: 'fashion.json' });
    for (const key of ['description', 'whyItWorks', 'barberTalk']) text(c, item, key);
    textList(c, item, 'styling', { soft: [3, 4] });
    textList(c, item, 'products', { soft: [2, 4] });
    const prompt = text(c, item, 'pixaiPrompt');
    if (prompt) checkPrompt(c, prompt, 'portrait');
    knownKeys(c, item, KEYS);
    const canon = id && SCHEMA.canonical?.get(id);
    if (canon) {
      if (length && length !== canon.length) c.error(`"length" is "${length}" but the canonical table says "${canon.length}"`);
      if (presentation && presentation !== canon.presentation) c.error(`"presentation" is "${presentation}" but the canonical table says "${canon.presentation}"`);
      if (isText(item.name) && item.name.trim() !== canon.name) c.warn(`"name" ${show(item.name)} differs from the canonical "${canon.name}"`);
    }
  });
  if (list.length < MIN_COUNT[file]) error(file, `has ${list.length} hairstyles; at least ${MIN_COUNT[file]} are required`);
  let extra = '';
  if (SCHEMA.canonical) {
    const missing = [...SCHEMA.canonical.keys()].filter((id) => !seen.has(id));
    const added = [...seen.keys()].filter((id) => !SCHEMA.canonical.has(id)).length;
    if (missing.length) warn(file, `${missing.length} canonical hairstyle(s) missing: ${preview(missing, 12)}`);
    extra = `${SCHEMA.canonical.size - missing.length}/${SCHEMA.canonical.size} canonical + ${added} added`;
  }
  summary.set(file, { state: 'checked', count: list.length, unit: 'styles', extra });
}

function validateCharacters(list, file, kind) {
  if (!Array.isArray(list)) return void error(file, 'top level must be a JSON array');
  const isAnime = kind === 'anime';
  const KEYS = ['id', 'name', 'gender', 'hairstyles', 'hairColor', 'hairHex', 'hairNote', 'vibes', 'fashion', 'image', 'url',
    ...(isAnime ? ['series', 'anilistId'] : ['kind', 'knownFor', 'country', 'imageCredit'])];
  const seen = new Map();
  const names = new Map();
  const anilistIds = new Map();
  let withImage = 0;
  list.forEach((item, i) => {
    const c = itemCtx(file, i, item);
    if (!isObj(item)) return c.error('entry must be an object');
    uniqueId(c, item, seen);
    const name = text(c, item, 'name');
    const work = isAnime ? text(c, item, 'series') : (oneOf(c, item, 'kind', V.kind, 'kind'), text(c, item, 'knownFor'));
    if (!isAnime) {
      if (!('country' in item)) c.error('missing "country" (use null when it does not apply)');
      else if (item.country !== null && !isText(item.country)) c.error('"country" must be a string or null');
    }
    if (name) {
      const key = `${name}|${work ?? ''}`.toLowerCase();
      if (names.has(key)) c.warn(`same name as [${names.get(key)}]`);
      else names.set(key, i);
    }
    oneOf(c, item, 'gender', V.gender, 'gender');
    idList(c, item, 'hairstyles', null, 'hairstyle', {
      min: 1, max: 5, ref: refs.hairstyles, refName: refs.hairstylesName, refSoft: refs.hairstylesSoft,
    });
    const hairColor = oneOf(c, item, 'hairColor', V.hairColors, 'hairColor');
    if (hairColor && refs.colors && !refs.colors.has(hairColor)) c.error(`"hairColor" "${hairColor}" not found in colors.json`);
    const hairHex = hex(c, item, 'hairHex');
    const color = hairColor && colorById.get(hairColor);
    if (hairHex && color) {
      const stops = [color.hex, ...(Array.isArray(color.gradient) ? color.gradient : [])].filter(isHex);
      if (stops.length && Math.min(...stops.map((h) => colorDistance(h, hairHex))) > HAIR_HEX_MAX_DISTANCE) {
        c.warn(`hairHex ${hairHex} looks nothing like hairColor "${hairColor}" (${color.hex}); check the color id`);
      }
    }
    text(c, item, 'hairNote');
    idList(c, item, 'vibes', V.vibes, 'vibe', { min: 1, max: 3 });
    idList(c, item, 'fashion', V.fashion, 'fashion', { soft: [1, 4], ref: refs.fashion, refName: 'fashion.json' });
    const url = text(c, item, 'url');
    if (url && !url.startsWith('https://')) c.error(`"url" must be an https URL (got ${show(url)})`);
    if (isAnime) {
      const aid = item.anilistId;
      if (aid === undefined) c.error('missing "anilistId"');
      else if (!Number.isInteger(aid) || aid <= 0) c.error(`"anilistId" must be a positive integer (got ${show(aid)})`);
      else {
        if (anilistIds.has(aid)) c.error(`duplicate anilistId ${aid} (also at [${anilistIds.get(aid)}])`);
        else anilistIds.set(aid, i);
        if (url && !new RegExp(`^https://anilist\\.co/character/${aid}(?:/|$)`).test(url)) {
          c.error(`"url" should be https://anilist.co/character/${aid} (got ${show(url)})`);
        }
      }
      const image = text(c, item, 'image');
      if (image && !image.startsWith(ANILIST_IMAGE_PREFIX)) c.error(`"image" must start with ${ANILIST_IMAGE_PREFIX} (got ${show(image)})`);
      else if (image) {
        withImage++;
        if (/\/default\.(?:jpe?g|png)$/i.test(image)) c.warn('"image" is the AniList placeholder (default.jpg)');
        const fileId = image.match(/\/character\/(?:large|medium)\/b?(\d+)-[^/]+$/)?.[1];
        if (fileId && Number.isInteger(aid) && Number(fileId) !== aid) c.warn(`"image" belongs to AniList character ${fileId}, not ${aid}`);
      }
    } else if (!('image' in item)) {
      c.error('missing "image" (use null when no freely licensed image exists)');
    } else if (item.image === null) {
      if (item.imageCredit != null) c.warn('"imageCredit" is set but "image" is null');
    } else if (typeof item.image !== 'string' || !item.image.startsWith(COMMONS_IMAGE_PREFIX)) {
      c.error(`"image" must be null or start with ${COMMONS_IMAGE_PREFIX} (got ${show(item.image)})`);
    } else {
      withImage++;
      checkImageCredit(c, item);
    }
    knownKeys(c, item, KEYS);
  });
  if (list.length < MIN_COUNT[file]) error(file, `has ${list.length} entries; at least ${MIN_COUNT[file]} are required`);
  summary.set(file, { state: 'checked', count: list.length, unit: 'entries', extra: `${withImage} with image` });
  return seen;
}

function checkImageCredit(c, item) {
  const cr = item.imageCredit;
  if (!isObj(cr)) return void c.error('"imageCredit" must be { author, license, source } when "image" is set');
  for (const k of ['author', 'license', 'source']) if (!isText(cr[k])) c.error(`"imageCredit.${k}" must be a non-empty string`);
  if (isText(cr.license) && NON_FREE_RE.test(cr.license)) c.error(`"imageCredit.license" ${show(cr.license)} is not a free license`);
  if (!isText(cr.source)) return;
  if (!cr.source.startsWith(COMMONS_PAGE_PREFIX)) return void c.error(`"imageCredit.source" must start with ${COMMONS_PAGE_PREFIX}`);
  const fromImage = commonsFileName(item.image, 'upload');
  const fromPage = commonsFileName(cr.source, 'page');
  if (fromImage && fromPage && fromImage !== fromPage) c.warn(`"image" file "${fromImage}" does not match the credited "${fromPage}"`);
}

function validateColors(list, file) {
  if (!Array.isArray(list)) return void error(file, 'top level must be a JSON array');
  const KEYS = ['id', 'name', 'hex', 'gradient', 'family', 'undertones', 'skinDepths', 'vibes', 'bleach', 'maintenance',
    'daring', 'description', 'tip'];
  const seen = new Map();
  list.forEach((item, i) => {
    const c = itemCtx(file, i, item);
    if (!isObj(item)) return c.error('entry must be an object');
    uniqueId(c, item, seen, V.hairColors, 'hairColors');
    text(c, item, 'name');
    const main = hex(c, item, 'hex');
    const family = oneOf(c, item, 'family', V.family, 'family');
    const g = item.gradient;
    if (g === undefined) c.error('missing "gradient"');
    else if (!Array.isArray(g) || g.length !== 3 || !g.every(isHex)) c.error(`"gradient" must be 3 "#RRGGBB" colors (got ${show(g)})`);
    else {
      const lum = g.map(luminance);
      if (family && family !== 'multi' && (lum[0] + 1e-4 < lum[1] || lum[1] + 1e-4 < lum[2])) c.warn('"gradient" should run light -> dark');
      if (main && Math.min(...g.map((h) => colorDistance(h, main))) > 120) c.warn(`"hex" ${main} does not resemble any gradient stop`);
    }
    scoreMap(c, item, 'undertones', [...V.undertones], 1, 3);
    scoreMap(c, item, 'skinDepths', [...V.skinDepths], 1, 3);
    weightMap(c, item, 'vibes', V.vibes, 'vibe', { minKeys: 1, maxKeys: 5 });
    int(c, item, 'bleach', 0, 3);
    int(c, item, 'maintenance', 1, 5);
    int(c, item, 'daring', 1, 5);
    text(c, item, 'description');
    text(c, item, 'tip');
    knownKeys(c, item, KEYS);
  });
  const missing = [...V.hairColors].filter((id) => !seen.has(id));
  if (missing.length) error(file, `missing ${missing.length} hairColor id(s): ${preview(missing, 12)}`);
  summary.set(file, { state: 'checked', count: list.length, unit: 'colors', extra: `${V.hairColors.size - missing.length}/${V.hairColors.size} ids` });
}

function validateFashion(list, file) {
  if (!Array.isArray(list)) return void error(file, 'top level must be a JSON array');
  const KEYS = ['id', 'name', 'vibes', 'description', 'pieces', 'palette', 'accessories', 'music', 'pixaiPrompt'];
  const seen = new Map();
  list.forEach((item, i) => {
    const c = itemCtx(file, i, item);
    if (!isObj(item)) return c.error('entry must be an object');
    uniqueId(c, item, seen, V.fashion, 'fashion');
    text(c, item, 'name');
    weightMap(c, item, 'vibes', V.vibes, 'vibe', { minKeys: 1, maxKeys: 5 });
    text(c, item, 'description');
    textList(c, item, 'pieces', { soft: [5, 7] });
    const p = item.palette;
    if (p === undefined) c.error('missing "palette"');
    else if (!Array.isArray(p) || !p.length || !p.every(isHex)) c.error(`"palette" must be an array of "#RRGGBB" colors (got ${show(p)})`);
    else if (p.length < 4 || p.length > 5) c.warn(`"palette" should have 4-5 colors (has ${p.length})`);
    textList(c, item, 'accessories');
    idList(c, item, 'music', V.music, 'music', { max: 5 });
    const prompt = text(c, item, 'pixaiPrompt');
    if (prompt) checkPrompt(c, prompt, 'outfit');
    knownKeys(c, item, KEYS);
  });
  const missing = [...V.fashion].filter((id) => !seen.has(id));
  if (missing.length) error(file, `missing ${missing.length} fashion id(s): ${preview(missing, 12)}`);
  summary.set(file, { state: 'checked', count: list.length, unit: 'styles', extra: `${V.fashion.size - missing.length}/${V.fashion.size} ids` });
}

function validateTaste(obj, file) {
  if (!isObj(obj)) return void error(file, 'top level must be a JSON object');
  let options = 0;
  for (const group of TASTE_GROUPS) {
    const map = obj[group];
    if (map === undefined) { error(file, `missing "${group}"`); continue; }
    if (!isObj(map)) { error(file, `"${group}" must be an object keyed by ${group} id`); continue; }
    const missing = [...V[group]].filter((id) => !(id in map));
    if (missing.length) error(file, `"${group}" is missing ${missing.length} id(s): ${preview(missing, 12)}`);
    for (const [id, entry] of Object.entries(map)) {
      const c = labelCtx(file, `${group}.${id}`);
      if (!V[group].has(id)) { c.error(`not a valid ${group} id`); continue; }
      options++;
      if (!isObj(entry)) { c.error('must be an object { vibes, hairColors? }'); continue; }
      weightMap(c, entry, 'vibes', V.vibes, 'vibe', { minKeys: 1, maxKeys: 4 });
      if (entry.hairColors !== undefined) {
        idList(c, entry, 'hairColors', V.hairColors, 'hairColor', {
          soft: group === 'favoriteColors' ? [2, 4] : undefined, ref: refs.colors, refName: 'colors.json',
        });
      } else if (group === 'favoriteColors') c.warn('no "hairColors" (2-4 matching hairColor ids expected)');
      knownKeys(c, entry, ['vibes', 'hairColors']);
    }
  }
  for (const section of ['labels', 'hints']) {
    const sec = obj[section];
    if (sec === undefined) { warn(file, `no "${section}" object`); continue; }
    if (!isObj(sec)) { error(file, `"${section}" must be an object`); continue; }
    const absent = LABEL_GROUPS.filter((g) => !(g in sec));
    if (absent.length) warn(file, `"${section}" has no group(s): ${absent.join(', ')}`);
    for (const [group, map] of Object.entries(sec)) {
      if (!V[group]) { warn(file, `"${section}.${group}" is not a schema vocabulary`); continue; }
      if (!isObj(map)) { error(file, `"${section}.${group}" must be an object of id -> text`); continue; }
      const missing = [...V[group]].filter((id) => !(id in map));
      if (missing.length) warn(file, `"${section}.${group}" has no text for ${missing.length} id(s): ${preview(missing, 8)}`);
      for (const [id, value] of Object.entries(map)) {
        const at = `"${section}.${group}.${id}"`;
        if (!V[group].has(id)) error(file, `${at} is not a valid ${group} id`);
        else if (!isText(value)) error(file, `${at} must be a non-empty string`);
        else if (/[\r\n]/.test(value)) warn(file, `${at} should be a single line`);
        else if (EMOJI_RE.test(value)) warn(file, `${at} contains an emoji`);
      }
    }
  }
  const extra = Object.keys(obj).filter((k) => ![...TASTE_GROUPS, 'labels', 'hints'].includes(k));
  if (extra.length) warn(file, `unexpected top-level key(s): ${extra.join(', ')}`);
  summary.set(file, { state: 'checked', count: options, unit: 'options' });
}

// ------------------------------------------------------------------------------------------------------------------
// Run
if (data['colors.json'] !== undefined) validateColors(data['colors.json'], 'colors.json');
if (data['fashion.json'] !== undefined) validateFashion(data['fashion.json'], 'fashion.json');
if (data['hairstyles.json'] !== undefined) validateHairstyles(data['hairstyles.json'], 'hairstyles.json');
const animeIds = data['anime.json'] !== undefined ? validateCharacters(data['anime.json'], 'anime.json', 'anime') : null;
const iconIds = data['icons.json'] !== undefined ? validateCharacters(data['icons.json'], 'icons.json', 'icons') : null;
if (data['taste.json'] !== undefined) validateTaste(data['taste.json'], 'taste.json');
if (animeIds && iconIds) {
  const shared = [...animeIds.keys()].filter((id) => iconIds.has(id));
  if (shared.length) warn('icons.json', `${shared.length} id(s) also used in anime.json: ${preview(shared, 8)}`);
}

// ------------------------------------------------------------------------------------------------------------------
// Report
const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : s);
const [red, yellow, green, dim, bold] = ['31', '33', '32', '2', '1'].map(paint);
const out = [`${bold('CUTSCENE data check')} ${dim(`- vocab: ${SCHEMA.source}`)}`];
for (const file of DATA_FILES) {
  const s = summary.get(file) ?? { state: 'missing' };
  const b = issues.get(file) ?? { error: [], warn: [] };
  const count = s.count === undefined ? '' : `${s.count} ${s.unit}`;
  const warnings = b.warn.length ? `, ${yellow(plural(b.warn.length, 'warning'))}` : '';
  const state = s.state === 'missing' ? yellow('missing')
    : s.state === 'unreadable' ? red('unreadable')
      : b.error.length ? red(plural(b.error.length, 'error')) + warnings
        : green('ok') + warnings;
  out.push(`  ${file.padEnd(17)}${count.padEnd(14)}${state}${s.extra ? dim(`  (${s.extra})`) : ''}`);
}
let errorCount = 0;
let warningCount = 0;
const order = [SCHEMA_LABEL, ...DATA_FILES];
const files = [...issues.keys()].sort((a, b) => order.indexOf(a) - order.indexOf(b));
for (const [level, title, color, mark] of [['warn', 'Warnings', yellow, '!'], ['error', 'Errors', red, 'x']]) {
  const lines = [];
  for (const file of files) {
    const msgs = issues.get(file)[level];
    if (level === 'error') errorCount += msgs.length;
    else warningCount += msgs.length;
    const shown = SHOW_ALL ? msgs : msgs.slice(0, MAX_SHOWN);
    for (const m of shown) lines.push(`  ${color(mark)} ${file}: ${m}`);
    if (shown.length < msgs.length) lines.push(dim(`    ... ${msgs.length - shown.length} more in ${file} (run with --all)`));
  }
  if (lines.length) out.push('', color(`${title}:`), ...lines);
}
const failed = errorCount > 0 || (STRICT && warningCount > 0);
out.push('', `${failed ? red(bold('FAIL')) : green(bold('PASS'))} - ${plural(errorCount, 'error')}, ${plural(warningCount, 'warning')}${STRICT ? ' (strict)' : ''}`);
console.log(out.join('\n'));
process.exitCode = failed ? 1 : 0;
