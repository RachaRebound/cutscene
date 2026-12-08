/**
 * CUTSCENE engine: main entry.
 *
 * Vanilla ES module with no DOM, no fetch, no randomness and no dependencies. The caller passes the parsed data files:
 *   data = { hairstyles: [], anime: [], icons: [], colors: [], fashion: [], taste: {} }
 *
 *   recommend(profile, data, { limit })   full report (see README in the brief / test/engine.test.mjs)
 *   scoreHairstyles(profile, data, opts)  ranked hairstyle results (MMR-diversified head, then by score)
 *   scoreColors(profile, data, opts)      ranked hair colors with technique
 *   scoreFashion(profile, data, opts)     ranked fashion styles
 *   scoreCharacters(profile, data, opts)  { anime: [], icons: [] }
 *   buildVibeVector(profile, data)        { vector: { vibe: 0..1 }, top: [vibe, ...] }
 *
 * Every field of profile may be missing; neutral defaults are used. Results are deterministic: ties break by id.
 * Per-item work (vibe vectors, id indexes) is cached in WeakMaps keyed by the data arrays and items, so the data
 * arrays should be treated as read-only once loaded.
 */
import { familyOf, hairstyleSimilarity, prepareHairstyle, similarityOfPrepared } from './families.js';
import { faceShapeGuide } from './faceshapes.js';
import {
  REASONS, TECHNIQUES, labelOf, vibeWords, joinList, buildSummary, stylistNotes,
} from './text.js';

export const VIBES = Object.freeze(['cute', 'cool', 'edgy', 'elegant', 'sporty', 'street', 'natural', 'romantic',
  'bold', 'retro', 'gothic', 'cyber', 'preppy', 'idol', 'artsy', 'fantasy']);
const NV = VIBES.length;
const VIBE_INDEX = new Map(VIBES.map((v, i) => [v, i]));

const FACE_SHAPE_IDS = ['oval', 'round', 'square', 'heart', 'diamond', 'oblong', 'triangle'];
const SKIN_DEPTHS = ['very-fair', 'fair', 'medium', 'tan', 'brown', 'deep'];
const UNDERTONES = ['cool', 'neutral', 'warm', 'olive'];
const TEXTURES = ['straight', 'wavy', 'curly', 'coily'];
const THICKNESSES = ['fine', 'medium', 'thick'];
const LENGTHS = ['buzz', 'short', 'medium', 'long', 'extra-long'];
const PRESENTATIONS = ['masc', 'fem', 'unisex'];
const TARGET_KINDS = ['hairstyle', 'anime', 'icon', 'upload'];

export const DEFAULT_LIMITS = Object.freeze({ hairstyles: 8, colors: 6, fashion: 4, anime: 12, icons: 12 });

// ------------------------------------------------------------------------------------------------------------------
// Tuning (see the calibration notes in the report)

// Vibe vector: weight of each taste source. Each picked item's vibe map is scaled so its strongest vibe = 1, and a
// source with n picks is damped by sqrt(n) so ticking many boxes in one group cannot drown the others.
const VIBE_SOURCES = { colors: 1, fashion: 1.5, music: 1, anime: 1, vibes: 2, targets: 1.5 };
const TARGET_CHARACTER_SHARE = 0.35; // anime/icon target: share of the character's own vibes vs its hairstyles'
const TOP_VIBE_MIN = 0.3; // a vibe needs at least 30% of the strongest one to be listed in vibes.top

const HAIR_W_TARGETS = { face: 0.28, vibe: 0.2, target: 0.32, practical: 0.12, presentation: 0.08 };
const HAIR_W_PLAIN = { face: 0.38, vibe: 0.34, target: 0, practical: 0.18, presentation: 0.1 };
const MAINT_OVER_FIT = [1, 0.72, 0.42, 0.18, 0.05]; // by how many levels a style exceeds the accepted effort
const TEXTURE_FIT = [1, 0.45, 0.2, 0.05]; // by distance straight-wavy-curly-coily to the nearest supported texture
const TEXTURE_GATE = [1, 0.9, 0.82, 0.75];
const GROW_FIT = [1, 0.85, 0.6, 0.4, 0.3]; // by how many length steps the hair must grow first
const GROW_GATE = [1, 1, 0.93, 0.87, 0.82];
const DARING_GATE_OVER = 0.08; // per level beyond 1 that a style is bolder than wanted
const DARING_GATE_UNDER = 0.05; // per level beyond 1 that a style is tamer than wanted
// Opposite presentation: part value 0.35 (spec) plus a 0.72 gate. The part alone moves a score by only 0.06, which let
// fem cuts fill 3-5 of a masc user's top 8 (oval rates nearly everything 5/5, so face fit cannot separate them).
const OPPOSITE_PRESENTATION = { value: 0.35, gate: 0.72 };
const MMR_LAMBDA = 0.1; // diversity: penalty per unit of similarity to an already chosen cut
const MMR_CROWD = 0.05; // extra penalty for a third, fourth... cut of the same family
const MMR_POOL = 40;
const PIN_RATIO = 0.8; // an exact target style is pinned first if it scores at least 80% of the best

const COLOR_W_TARGETS = { tone: 0.26, vibe: 0.16, fav: 0.08, target: 0.24, daring: 0.12, upkeep: 0.07, style: 0.07 };
const COLOR_W_PLAIN = { tone: 0.34, vibe: 0.22, fav: 0.12, target: 0, daring: 0.16, upkeep: 0.08, style: 0.08 };
const BLEACH_TOLERANCE = [3, 1, 2, 3, 3, 3]; // by daring 1..5: bleach level (0-3) accepted before a 10%/level nudge
const COLOR_DUP_DE = 12; // CIE76 deltaE under which two shades read as the same color
const COLOR_GROUP_DUP_DE = 20; // looser bar inside a named group (black, brown, blonde)
const COLOR_DUP_PENALTY = 0.3; // per shown duplicate: an unrequested near-identical shade effectively loses its slot
const COLOR_GROUP_PENALTY = 0.05; // per shown distinct shade of the same named group, for variety

const CHAR_W_TARGETS = { hair: 0.36, target: 0.22, color: 0.14, vibe: 0.22, fashion: 0.06 };
const CHAR_W_PLAIN = { hair: 0.46, target: 0, color: 0.18, vibe: 0.28, fashion: 0.08 };
const CHAR_ORDER_WEIGHT = [1, 0.85, 0.7]; // a character's 1st, 2nd and 3rd hairstyle
const GENDER_NUDGE = 0.92;

// score -> match % (60..99), piecewise linear and monotonic. Knots were placed from the score distributions of the
// real data so the best realistic result lands around 92-97 and a poor one near 60.
const MATCH_KNOTS = {
  hairstyles: [[0, 60], [0.35, 60], [0.5, 70], [0.62, 80], [0.74, 90], [0.84, 95], [1, 99]],
  colors: [[0, 60], [0.35, 60], [0.5, 70], [0.62, 80], [0.74, 90], [0.84, 95], [1, 99]],
  fashion: [[0, 60], [0.3, 60], [0.45, 70], [0.6, 80], [0.75, 90], [0.88, 95], [1, 99]],
  characters: [[0, 60], [0.3, 60], [0.42, 70], [0.55, 80], [0.68, 90], [0.8, 95], [1, 99]],
};

// ------------------------------------------------------------------------------------------------------------------
// Small helpers

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const r3 = (x) => Math.round(x * 1000) / 1000;
const own = (obj, key) => (isObj(obj) && Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined);
const byScore = (a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const titleCase = (id) => String(id).split('-').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');

function enumValue(list, v) {
  if (typeof v !== 'string') return null;
  const k = v.trim().toLowerCase();
  return list.includes(k) ? k : null;
}

/** Integer 1..5, or `fallback` for anything that is not a number. */
function level(v, fallback = 3) {
  if (v === null || v === undefined || (typeof v === 'string' && !v.trim())) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(5, Math.max(1, Math.round(n))) : fallback;
}

function idList(v) {
  const src = Array.isArray(v) ? v : typeof v === 'string' ? [v] : [];
  const out = [];
  for (const x of src) {
    const id = typeof x === 'string' ? x : isObj(x) && typeof x.id === 'string' ? x.id : '';
    const k = id.trim().toLowerCase();
    if (k && !out.includes(k)) out.push(k);
  }
  return out;
}

/** Piecewise-linear map of a 0..1 score to a 60..99 display percentage. */
export function matchPercent(score, kind = 'hairstyles') {
  const knots = MATCH_KNOTS[kind] ?? MATCH_KNOTS.hairstyles;
  const s = clamp01(Number(score) || 0);
  for (let i = 1; i < knots.length; i++) {
    const [x1, y1] = knots[i];
    if (s <= x1) {
      const [x0, y0] = knots[i - 1];
      return Math.round(x1 === x0 ? y1 : y0 + ((s - x0) / (x1 - x0)) * (y1 - y0));
    }
  }
  return 99;
}

// --- vibe vectors ---

function rawVec(v) {
  const vec = new Float64Array(NV);
  if (Array.isArray(v)) {
    for (const k of v) { const i = VIBE_INDEX.get(k); if (i !== undefined) vec[i] = 1; }
  } else if (isObj(v)) {
    for (const k of Object.keys(v)) {
      const i = VIBE_INDEX.get(k);
      const w = Number(v[k]);
      if (i !== undefined && Number.isFinite(w) && w > 0) vec[i] = w;
    }
  }
  return vec;
}

function maxNorm(vec) {
  if (!vec) return null;
  let m = 0;
  for (let i = 0; i < NV; i++) if (vec[i] > m) m = vec[i];
  if (!m) return null;
  const out = new Float64Array(NV);
  for (let i = 0; i < NV; i++) out[i] = vec[i] / m;
  return out;
}

function unitOf(vec) {
  if (!vec) return null;
  let n = 0;
  for (let i = 0; i < NV; i++) n += vec[i] * vec[i];
  if (!n) return null;
  n = Math.sqrt(n);
  const out = new Float64Array(NV);
  for (let i = 0; i < NV; i++) out[i] = vec[i] / n;
  return out;
}

const unitCache = new WeakMap();
/** Unit vector of an item's `vibes` (map or array), cached per item object. */
function itemUnit(item) {
  if (!item || typeof item !== 'object') return null;
  if (unitCache.has(item)) return unitCache.get(item);
  const u = unitOf(rawVec(item.vibes));
  unitCache.set(item, u);
  return u;
}

function cosUnit(a, b) {
  if (!a || !b) return 0;
  let s = 0;
  for (let i = 0; i < NV; i++) s += a[i] * b[i];
  return clamp01(s);
}

/** Vibes of a taste.json entry: { vibes: {id: w} }, { vibes: [ids] }, a bare {id: w} map or a bare [ids] list. */
function tasteEntryVibes(entry) {
  if (Array.isArray(entry)) return rawVec(entry);
  if (!isObj(entry)) return null;
  return rawVec('vibes' in entry ? entry.vibes : entry);
}

/** Vibes of the item that contribute most to its match with the user, strongest first. */
function sharedVibes(userVec, itemVibes, { minUser = 0.3, max = 2 } = {}) {
  const w = rawVec(itemVibes);
  const out = [];
  for (let i = 0; i < NV; i++) if (w[i] > 0 && userVec[i] >= minUser) out.push([i, userVec[i] * w[i]]);
  out.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  return out.slice(0, max).map(([i]) => VIBES[i]);
}

// --- colors ---

const rgbCache = new Map();
function rgb(hex) {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return null;
  let v = rgbCache.get(hex);
  if (!v) {
    const n = parseInt(hex.slice(1), 16);
    v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache.set(hex, v);
  }
  return v;
}

const labCache = new Map();
/** CIELAB (D65) of a #rrggbb color, or null. */
function hexLab(hex) {
  const c = rgb(hex);
  if (!c) return null;
  let v = labCache.get(hex);
  if (!v) {
    const lin = (u) => { const s = u / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    const [r, g, b] = c.map(lin);
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
    const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    v = [116 * y - 16, 500 * (x - y), 200 * (y - z)];
    labCache.set(hex, v);
  }
  return v;
}

/** 0..1 closeness of two hex colors ("redmean" perceptual distance; 300+ apart = 0). */
function hexSimilarity(a, b) {
  const x = rgb(a);
  const y = rgb(b);
  if (!x || !y) return 0;
  const rm = (x[0] + y[0]) / 2;
  const d = Math.sqrt((2 + rm / 256) * (x[0] - y[0]) ** 2 + 4 * (x[1] - y[1]) ** 2 + (2 + (255 - rm) / 256) * (x[2] - y[2]) ** 2);
  return clamp01(1 - d / 300);
}

// ------------------------------------------------------------------------------------------------------------------
// Data and profile normalization

const listCache = new WeakMap();
const EMPTY_LIST = Object.freeze({ items: Object.freeze([]), index: new Map() });

function cleanList(v) {
  if (!Array.isArray(v)) return EMPTY_LIST;
  let c = listCache.get(v);
  if (!c) {
    const index = new Map(); // first entry wins when an id repeats
    for (const x of v) if (isObj(x) && typeof x.id === 'string' && x.id && !index.has(x.id)) index.set(x.id, x);
    c = { items: [...index.values()], index };
    listCache.set(v, c);
  }
  return c;
}

function prepareData(data) {
  const d = isObj(data) ? data : {};
  return {
    hairstyles: cleanList(d.hairstyles),
    anime: cleanList(d.anime),
    icons: cleanList(d.icons),
    colors: cleanList(d.colors),
    fashion: cleanList(d.fashion),
    taste: isObj(d.taste) ? d.taste : {},
  };
}

function normHairList(v, kind) {
  const src = Array.isArray(v) ? v : typeof v === 'string' ? [v] : [];
  const byId = new Map();
  src.forEach((x, i) => {
    let id = '';
    let conf = 1;
    if (typeof x === 'string') {
      id = x;
      if (kind === 'anime' || kind === 'icon') conf = CHAR_ORDER_CONFIDENCE[i] ?? 0.6;
    } else if (isObj(x) && typeof x.id === 'string') {
      id = x.id;
      conf = x.confidence === undefined || x.confidence === null ? 1 : Number(x.confidence);
    }
    id = id.trim().toLowerCase();
    if (!id || !Number.isFinite(conf) || conf <= 0) return;
    conf = clamp01(conf);
    if (!byId.has(id) || byId.get(id) < conf) byId.set(id, conf);
  });
  return [...byId].map(([id, confidence]) => ({ id, confidence }));
}
const CHAR_ORDER_CONFIDENCE = [1, 0.9, 0.7];

function normalizeTargets(list, D) {
  const out = [];
  if (!Array.isArray(list)) return out;
  for (const t of list) {
    if (!isObj(t)) continue;
    const id = typeof t.id === 'string' ? t.id.trim() : typeof t.id === 'number' ? String(t.id) : null;
    let kind = enumValue(TARGET_KINDS, t.kind);
    if (!kind) kind = id && D.hairstyles.index.has(id) ? 'hairstyle' : 'upload';
    const character = kind === 'anime' ? D.anime.index.get(id) ?? null
      : kind === 'icon' ? D.icons.index.get(id) ?? null : null;
    let hairstyles = normHairList(t.hairstyles, kind);
    if (!hairstyles.length) {
      if (kind === 'hairstyle' && id) hairstyles = [{ id: id.toLowerCase(), confidence: 1 }];
      else if (character) hairstyles = normHairList(character.hairstyles, kind);
    }
    let hairColors = normHairList(t.hairColors, 'upload');
    if (!hairColors.length && character && typeof character.hairColor === 'string') {
      hairColors = [{ id: character.hairColor, confidence: 1 }];
    }
    if (!hairstyles.length && !hairColors.length) continue;
    const style = kind === 'hairstyle' && id ? D.hairstyles.index.get(id) : null;
    const name = (typeof t.name === 'string' && t.name.trim()) || character?.name || style?.name || null;
    out.push({ kind, id, name, hairstyles, hairColors, character });
  }
  return out;
}

/**
 * Profile with every field validated and defaulted. Unknown enum values become null; maintenance and daring default
 * to 3; taste lists become arrays of lower-case ids; targets are completed from the data when the UI left gaps.
 */
export function normalizeProfile(profile, data) {
  const D = data && data.hairstyles && !Array.isArray(data.hairstyles) && data.hairstyles.index ? data : prepareData(data);
  const p = isObj(profile) ? profile : {};
  const hair = isObj(p.hair) ? p.hair : {};
  const taste = isObj(p.taste) ? p.taste : {};
  return {
    faceShape: enumValue(FACE_SHAPE_IDS, p.faceShape),
    skinDepth: enumValue(SKIN_DEPTHS, p.skinDepth),
    undertone: enumValue(UNDERTONES, p.undertone),
    hair: {
      texture: enumValue(TEXTURES, hair.texture),
      thickness: enumValue(THICKNESSES, hair.thickness),
      length: enumValue(LENGTHS, hair.length),
    },
    presentation: enumValue(PRESENTATIONS, p.presentation),
    maintenance: level(p.maintenance),
    daring: level(p.daring),
    maintenanceSet: level(p.maintenance, null) !== null,
    daringSet: level(p.daring, null) !== null,
    taste: {
      colors: idList(taste.colors ?? taste.favoriteColors),
      fashion: idList(taste.fashion),
      music: idList(taste.music),
      anime: idList(taste.anime ?? taste.animeGenres),
      vibes: idList(taste.vibes).filter((v) => VIBE_INDEX.has(v)),
    },
    targets: normalizeTargets(p.targets, D),
  };
}

// ------------------------------------------------------------------------------------------------------------------
// Vibe vector

function targetVibes(t, D) {
  const acc = new Float64Array(NV);
  let wsum = 0;
  let maxConf = 0;
  for (const h of t.hairstyles) {
    maxConf = Math.max(maxConf, h.confidence);
    const m = maxNorm(rawVec(D.hairstyles.index.get(h.id)?.vibes));
    if (!m) continue;
    for (let i = 0; i < NV; i++) acc[i] += m[i] * h.confidence;
    wsum += h.confidence;
  }
  const hair = wsum ? maxNorm(acc) : null;
  const char = t.character ? maxNorm(rawVec(t.character.vibes)) : null;
  let v = hair && char ? hair.map((x, i) => (1 - TARGET_CHARACTER_SHARE) * x + TARGET_CHARACTER_SHARE * char[i]) : hair ?? char;
  if (!v) return null;
  v = maxNorm(v);
  const scale = t.hairstyles.length ? maxConf : 1;
  return v.map((x) => x * scale);
}

function computeVibes(P, D) {
  const raw = new Float64Array(NV);
  const add = (vecs, weight) => {
    const list = vecs.filter(Boolean);
    if (!list.length) return;
    const k = weight / Math.sqrt(list.length);
    for (const v of list) for (let i = 0; i < NV; i++) raw[i] += v[i] * k;
  };
  const taste = D.taste;
  const fromTaste = (group, id) => maxNorm(tasteEntryVibes(own(taste[group], id)));
  add(P.taste.colors.map((id) => fromTaste('favoriteColors', id)), VIBE_SOURCES.colors);
  add(P.taste.fashion.map((id) => {
    const f = D.fashion.index.get(id);
    return (f && maxNorm(rawVec(f.vibes))) || fromTaste('fashion', id);
  }), VIBE_SOURCES.fashion);
  add(P.taste.music.map((id) => fromTaste('music', id)), VIBE_SOURCES.music);
  add(P.taste.anime.map((id) => fromTaste('animeGenres', id)), VIBE_SOURCES.anime);
  add(P.taste.vibes.map((v) => { const x = new Float64Array(NV); x[VIBE_INDEX.get(v)] = 1; return x; }), VIBE_SOURCES.vibes);
  add(P.targets.map((t) => targetVibes(t, D)), VIBE_SOURCES.targets);

  const vec = maxNorm(raw) ?? new Float64Array(NV);
  const unit = unitOf(vec);
  const order = VIBES.map((_, i) => i).filter((i) => vec[i] >= TOP_VIBE_MIN).sort((a, b) => vec[b] - vec[a] || a - b);
  return { vec, unit, top: order.slice(0, 3).map((i) => VIBES[i]) };
}

function publicVibes(U) {
  const vector = {};
  VIBES.forEach((v, i) => { vector[v] = r3(U.vec[i]); });
  return { vector, top: [...U.top] };
}

// ------------------------------------------------------------------------------------------------------------------
// Shared context for one call

// Hairstyle similarity depends only on the hairstyle data, never on the profile, so it is memoized across calls in
// an n x n matrix per hairstyles array (filled lazily). Ids missing from the data fall back to a string-keyed map.
const simTables = new WeakMap();

function similarityTable(D) {
  const cached = simTables.get(D.hairstyles);
  if (cached) return cached;
  const items = D.hairstyles.items;
  const lookup = D.hairstyles.index;
  const n = items.length;
  const idx = new Map(items.map((s, i) => [s.id, i]));
  const recs = items.map(prepareHairstyle);
  const mat = new Float64Array(n * n).fill(-1);
  const extra = new Map();
  const simI = (i, j) => {
    if (i === j) return 1;
    const k = i * n + j;
    let v = mat[k];
    if (v < 0) {
      v = similarityOfPrepared(recs[i], recs[j]);
      mat[k] = v;
      mat[j * n + i] = v;
    }
    return v;
  };
  const sim = (a, b) => {
    if (a === b) return 1;
    const i = idx.get(a);
    const j = idx.get(b);
    if (i !== undefined && j !== undefined) return simI(i, j);
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    let v = extra.get(key);
    if (v === undefined) {
      v = hairstyleSimilarity(a, b, lookup);
      extra.set(key, v);
    }
    return v;
  };
  const table = { sim, simI, indexOf: (id) => idx.get(id) ?? -1 };
  simTables.set(D.hairstyles, table);
  return table;
}

function makeContext(profile, data) {
  const D = prepareData(data);
  const P = normalizeProfile(profile, D);
  const U = computeVibes(P, D);
  const { sim, simI, indexOf } = similarityTable(D);
  const targetHair = [];
  const targetColors = [];
  for (const t of P.targets) {
    t.hairstyles.forEach((h, i) => targetHair.push({
      target: t, id: h.id, idx: indexOf(h.id), confidence: h.confidence, primary: i === 0,
    }));
    for (const c of t.hairColors) targetColors.push({ target: t, id: c.id, confidence: c.confidence });
  }
  return { D, P, U, sim, simI, indexOf, targetHair, targetColors, hasTargetHair: targetHair.length > 0 };
}

/** sim between a hairstyle (index i, id a) and a target hairstyle entry, using the matrix when both are known. */
function simTo(ctx, i, a, th) {
  return i >= 0 && th.idx >= 0 ? ctx.simI(i, th.idx) : ctx.sim(a, th.id);
}

function hairName(ctx, id) {
  return ctx.D.hairstyles.index.get(id)?.name ?? titleCase(id);
}

function colorName(ctx, id) {
  return ctx.D.colors.index.get(id)?.name ?? titleCase(id);
}

function fashionName(ctx, id) {
  return ctx.D.fashion.index.get(id)?.name ?? labelOf(ctx.D.taste, 'fashion', id);
}

// ------------------------------------------------------------------------------------------------------------------
// Hairstyles

function practicalFit(s, P) {
  const ms = level(s.maintenance);
  const gap = ms - P.maintenance;
  const mFit = gap <= 0 ? 1 : MAINT_OVER_FIT[Math.min(gap, 4)];

  const texs = Array.isArray(s.textures) ? TEXTURES.filter((t) => s.textures.includes(t)) : [];
  let texDist = 0;
  let tFit;
  if (P.hair.texture) {
    const ui = TEXTURES.indexOf(P.hair.texture);
    if (texs.length) texDist = Math.min(...texs.map((t) => Math.abs(TEXTURES.indexOf(t) - ui)));
    tFit = TEXTURE_FIT[texDist];
  } else {
    tFit = texs.length ? 0.6 + 0.1 * texs.length : 0.8; // unknown texture: versatile styles are the safer bet
  }

  const ls = LENGTHS.indexOf(s.length);
  const lu = P.hair.length ? LENGTHS.indexOf(P.hair.length) : -1;
  const grow = ls >= 0 && lu >= 0 ? Math.max(0, ls - lu) : 0;
  const lFit = lu < 0 ? 0.9 : GROW_FIT[Math.min(grow, 4)];

  const ths = Array.isArray(s.thickness) ? THICKNESSES.filter((t) => s.thickness.includes(t)) : [];
  let thFit;
  let thMiss = false;
  if (P.hair.thickness && ths.length) {
    if (ths.includes(P.hair.thickness)) thFit = 1;
    else {
      thMiss = true;
      const ui = THICKNESSES.indexOf(P.hair.thickness);
      thFit = Math.min(...ths.map((t) => Math.abs(THICKNESSES.indexOf(t) - ui))) === 1 ? 0.6 : 0.4;
    }
  } else {
    thFit = ths.length ? 0.65 + 0.1 * ths.length : 0.85;
  }

  const ds = level(s.daring);
  const dd = ds - P.daring;
  const dFit = dd > 0 ? Math.max(0, 1 - 0.28 * dd) : Math.max(0, 1 + 0.15 * dd);

  const value = 0.34 * mFit + 0.22 * tFit + 0.18 * lFit + 0.08 * thFit + 0.18 * dFit;
  // Soft gates: a big mismatch on something the user cannot easily change (routine, texture, length, nerve) scales
  // the whole score, so a great face/vibe fit alone cannot carry an impractical cut to the top.
  const gate = (gap >= 2 ? 1 - 0.1 * (gap - 1) : 1)
    * (P.hair.texture ? TEXTURE_GATE[texDist] : 1)
    * GROW_GATE[Math.min(grow, 4)]
    * (P.daringSet && Math.abs(dd) >= 2 ? 1 - (dd > 0 ? DARING_GATE_OVER : DARING_GATE_UNDER) * (Math.abs(dd) - 1) : 1);
  return { value, gate, ms, gap, texs, texDist, grow, ths, thMiss, ds, dd };
}

function presentationFit(s, P, tHit) {
  const up = P.presentation;
  const opposite = up === 'masc' ? 'fem' : up === 'fem' ? 'masc' : null;
  if (!opposite || s.presentation !== opposite) return { value: 1, gate: 1, off: false };
  if (tHit && tHit.sim >= 0.999 && tHit.th.confidence >= 0.5) return { value: 1, gate: 1, off: true };
  const soften = tHit && tHit.v >= 0.6 ? 0.5 : 0; // a close sibling of something they picked: halve the nudge
  return {
    value: OPPOSITE_PRESENTATION.value + (1 - OPPOSITE_PRESENTATION.value) * soften,
    gate: 1 - (1 - OPPOSITE_PRESENTATION.gate) * (1 - soften),
    off: true,
  };
}

function rateHairstyles(ctx) {
  const { D, P, U } = ctx;
  const W = ctx.hasTargetHair ? HAIR_W_TARGETS : HAIR_W_PLAIN;
  const rows = [];
  const items = D.hairstyles.items;
  for (let idx = 0; idx < items.length; idx++) {
    const s = items[idx];
    const id = s.id;
    let rating = null;
    let face;
    const versatility = averageFaceRating(s);
    if (P.faceShape) {
      const v = Number(own(s.faceShapes, P.faceShape));
      rating = Number.isFinite(v) && v >= 1 ? Math.min(5, Math.round(v)) : null;
      face = rating ? (rating - 1) / 4 : 0.5;
    } else {
      // Unknown shape: the expected fit over all 7 shapes, so versatile cuts lead (0.6 when the data has no ratings).
      face = versatility ? (versatility - 1) / 4 : 0.6;
    }
    const vibe = U.unit ? cosUnit(U.unit, itemUnit(s)) : 0.5;

    let target = 0;
    let tHit = null;
    if (ctx.hasTargetHair) {
      const perTarget = new Map();
      for (const th of ctx.targetHair) {
        const sim = simTo(ctx, idx, id, th);
        const v = sim * th.confidence;
        const cur = perTarget.get(th.target);
        if (!cur || v > cur.v) perTarget.set(th.target, { v, sim, th });
      }
      const best = [...perTarget.values()].sort((a, b) => b.v - a.v);
      if (best.length) {
        tHit = best[0];
        target = best[0].v + (best[1] ? 0.2 * (1 - best[0].v) * best[1].v : 0);
      }
    }

    const pr = practicalFit(s, P);
    const pres = presentationFit(s, P, tHit);
    const sum = W.face * face + W.vibe * vibe + W.target * target + W.practical * pr.value
      + W.presentation * pres.value;
    const score = clamp01(sum * pr.gate * pres.gate);
    rows.push({ id, idx, s, family: familyOf(s), rating, versatility, face, vibe, target, tHit, pr, pres, score });
  }
  rows.sort(byScore);
  return rows;
}

const faceAvgCache = new WeakMap();
/** Mean 1-5 face-shape rating of a style over the shapes it rates, or null. */
function averageFaceRating(s) {
  if (faceAvgCache.has(s)) return faceAvgCache.get(s);
  let sum = 0;
  let n = 0;
  for (const k of FACE_SHAPE_IDS) {
    const v = Number(own(s.faceShapes, k));
    if (Number.isFinite(v) && v >= 1) { sum += Math.min(5, v); n++; }
  }
  const avg = n ? sum / n : null;
  faceAvgCache.set(s, avg);
  return avg;
}

const ratingShareCache = new WeakMap();
/** Share of all styles rated at least `rating` for `shape` (how common such a rating is), from the data. */
function ratingShare(items, shape, rating) {
  let byShape = ratingShareCache.get(items);
  if (!byShape) { byShape = new Map(); ratingShareCache.set(items, byShape); }
  let counts = byShape.get(shape);
  if (!counts) {
    counts = [0, 0, 0, 0, 0, 0];
    for (const s of items) {
      const v = Math.round(Number(own(s.faceShapes, shape)));
      if (v >= 1 && v <= 5) for (let r = 1; r <= v; r++) counts[r]++;
    }
    counts[0] = items.length || 1;
    byShape.set(shape, counts);
  }
  return counts[rating] / counts[0];
}

/**
 * Order rows for display: exact target styles that score well go first, then a light MMR re-rank over the best
 * MMR_POOL candidates fills `window` slots, then everything else by score.
 */
function rankHairstyles(rows, ctx, window) {
  const n = Math.min(window, rows.length);
  if (!n) return rows.slice();
  const best = rows[0].score;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const used = new Set();
  const picked = [];
  const pins = [];
  for (const th of ctx.targetHair) {
    if (!th.primary || th.confidence < 0.5) continue;
    const row = byId.get(th.id);
    if (row && !used.has(row.id) && row.score >= PIN_RATIO * best) { pins.push(row); used.add(row.id); }
  }
  pins.sort(byScore);
  picked.push(...pins.slice(0, n));
  for (const row of pins.slice(n)) used.delete(row.id);

  const pool = rows.filter((r) => !used.has(r.id)).slice(0, MMR_POOL);
  while (picked.length < n && pool.length) {
    let bi = 0;
    let bv = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const c = pool[i];
      let maxSim = 0;
      let same = 0;
      for (const p of picked) {
        const s = ctx.simI(c.idx, p.idx);
        if (s > maxSim) maxSim = s;
        if (p.family === c.family && c.family !== 'other') same++;
      }
      const v = c.score - MMR_LAMBDA * maxSim - (same >= 2 ? MMR_CROWD * (same - 1) : 0);
      if (v > bv + 1e-12) { bv = v; bi = i; }
    }
    picked.push(pool[bi]);
    used.add(pool[bi].id);
    pool.splice(bi, 1);
  }
  return [...picked, ...rows.filter((r) => !used.has(r.id))];
}

function firstSentence(text, max = 120) {
  const s = typeof text === 'string' ? text.trim() : '';
  if (!s) return '';
  const m = s.match(/^[^.!?]+[.!?]/);
  const out = (m ? m[0] : s).trim().replace(/[.!]+$/, '');
  return out.length <= max ? out : '';
}

const CLAUSE_BREAKS = [/[;:]/, /\s[—–]\s/, /,\s(?:while|whereas|so|but|which|making)\s/];

/** First sentence, or failing that its first clause (up to ; : a dash or ", while"), if short enough for a reason. */
function firstClause(text, max = 130) {
  const sentence = firstSentence(text, 400);
  if (!sentence) return '';
  if (sentence.length <= max) return sentence;
  for (const brk of CLAUSE_BREAKS) {
    const clause = sentence.split(brk)[0].trim().replace(/,$/, '');
    if (clause.length <= max && clause.length >= 20) return clause;
  }
  return '';
}

function pickReasons(cands, { max = 3, min = 2 } = {}) {
  const seen = new Set();
  const sorted = cands.filter((c) => c && c.text).sort((a, b) => b.p - a.p);
  const out = [];
  for (const c of sorted) {
    if (seen.has(c.text)) continue;
    if (out.length >= max && !(out.length < 4 && c.p >= 2.4)) break;
    seen.add(c.text);
    out.push(c.text);
  }
  return out.length >= min ? out : out.concat(sorted.filter((c) => !seen.has(c.text)).slice(0, min - out.length).map((c) => c.text));
}

function hairstyleResult(row, ctx, extra) {
  const { D, P, U } = ctx;
  const taste = D.taste;
  const s = row.s;
  const pr = row.pr;
  const cands = [];

  if (row.tHit && row.tHit.v >= 0.45) {
    const { th, sim } = row.tHit;
    const t = th.target;
    const owner = t.kind === 'anime' || t.kind === 'icon' ? t.name : null;
    const tName = hairName(ctx, th.id);
    let text;
    if (sim >= 0.999) {
      text = t.kind === 'upload' ? REASONS.targetExactUpload()
        : owner ? REASONS.targetExactCharacter(owner, th.primary) : REASONS.targetExactPick();
    } else if (sim >= 0.7) {
      text = t.kind === 'upload' ? REASONS.targetCloseUpload(tName) : REASONS.targetClose(tName, owner);
    } else {
      text = REASONS.targetSimilar(tName, owner);
    }
    cands.push({ p: 3 + row.tHit.v, text });
  }
  if (row.rating >= 4) {
    // A rating most styles share (nearly everything is 5/5 for oval) says little, so it yields to sharper reasons.
    const common = ratingShare(D.hairstyles.items, P.faceShape, row.rating) > 0.5;
    cands.push({ p: common ? 1.25 : 2 + (row.rating - 3) * 0.5, text: REASONS.faceRating(row.rating, P.faceShape) });
  } else if (!P.faceShape && row.versatility >= 4.2) {
    cands.push({ p: 1.3, text: REASONS.versatileFace() });
  } else if (!P.faceShape) {
    const best = FACE_SHAPE_IDS.filter((k) => Number(own(s.faceShapes, k)) >= 5).slice(0, 3);
    if (best.length) cands.push({ p: 1.15, text: REASONS.bestFaces(best) });
  }
  if (U.unit && row.vibe >= 0.35) {
    const words = sharedVibes(U.vec, s.vibes);
    if (words.length) cands.push({ p: 1.5 + row.vibe, text: REASONS.vibeMatch(vibeWords(taste, words)) });
  }
  const fashionHits = P.taste.fashion.filter((f) => Array.isArray(s.fashion) && s.fashion.includes(f));
  if (fashionHits.length) {
    cands.push({ p: 1.7, text: REASONS.fashionPair(joinList(fashionHits.slice(0, 2).map((f) => fashionName(ctx, f)))) });
  }
  if (P.maintenance <= 2 && pr.ms <= P.maintenance) {
    cands.push({ p: 1.9, text: pr.ms <= 1 ? REASONS.washAndGo() : REASONS.lowUpkeep() });
  } else if (P.maintenance >= 4 && pr.ms >= 4) {
    cands.push({ p: 1.0, text: REASONS.rewardsStyling() });
  } else if (P.maintenanceSet && pr.gap <= 0) {
    cands.push({ p: 0.9, text: REASONS.withinRoutine(pr.ms) });
  } else if (!P.maintenanceSet && pr.ms <= 2) {
    cands.push({ p: 1.0, text: REASONS.lowEffort(pr.ms) });
  }
  if (P.hair.texture && pr.texDist === 0 && pr.texs.length) {
    // Most styles take straight or wavy hair, so the reason matters most for curly/coily hair and specific styles.
    const specific = pr.texs.length <= 2;
    const textured = P.hair.texture === 'curly' || P.hair.texture === 'coily';
    const p = textured ? (specific ? 1.7 : 1.1) : specific ? 1.0 : P.hair.texture === 'wavy' ? 0.7 : 0;
    if (p) cands.push({ p, text: REASONS.textureMatch(labelOf(taste, 'textures', P.hair.texture).toLowerCase()) });
  } else if (!P.hair.texture && pr.texs.length === TEXTURES.length) {
    cands.push({ p: 0.8, text: REASONS.anyTexture() });
  }
  if (P.hair.length && pr.grow === 0) cands.push({ p: 0.6, text: REASONS.noGrowOut() });
  if (P.daring >= 4 && pr.ds >= 4) cands.push({ p: 1.1, text: REASONS.boldEnough() });
  else if (P.daring <= 2 && pr.ds <= 2) cands.push({ p: 0.95, text: REASONS.safeClassic() });
  if (extra.topColor && Array.isArray(s.bestColors) && s.bestColors.includes(extra.topColor.id)) {
    cands.push({ p: 1.2, text: REASONS.bestColorLink(extra.topColor.name) });
  }
  const why = firstClause(s.whyItWorks);
  if (why) cands.push({ p: 0.4, text: why });
  if (row.rating === 3) cands.push({ p: 0.3, text: REASONS.faceRating(3, P.faceShape) });

  const warnings = [];
  if (pr.gap >= 1 && P.maintenanceSet) warnings.push(REASONS.upkeepOver(pr.ms, P.maintenance));
  else if (pr.gap >= 1 && pr.ms >= 4) warnings.push(REASONS.upkeepHigh(pr.ms));
  if (pr.grow >= 2) warnings.push(REASONS.growOut(labelOf(taste, 'lengths', s.length).toLowerCase(), pr.grow >= 3));
  if (P.hair.texture && pr.texDist >= 1) {
    const list = joinList(pr.texs.map((t) => labelOf(taste, 'textures', t).toLowerCase()), 'or');
    warnings.push(REASONS.textureMismatch(list, pr.texDist >= 2));
  }
  if (pr.thMiss) warnings.push(REASONS.thicknessMismatch(joinList(pr.ths.map((t) => labelOf(taste, 'thickness', t).toLowerCase()), 'or')));
  if (row.rating !== null && row.rating <= 2) warnings.push(REASONS.faceLow(row.rating, P.faceShape));

  return {
    id: row.id,
    name: typeof s.name === 'string' ? s.name : titleCase(row.id),
    score: r3(row.score),
    match: matchPercent(row.score, 'hairstyles'),
    parts: {
      face: r3(row.face),
      vibe: r3(row.vibe),
      target: ctx.hasTargetHair ? r3(row.target) : null,
      practical: r3(row.pr.value),
      presentation: r3(row.pres.value),
    },
    family: row.family,
    reasons: pickReasons(cands),
    warnings,
  };
}

// ------------------------------------------------------------------------------------------------------------------
// Colors

const score3 = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 1 ? Math.min(3, n) : null; };
const intIn = (v, lo, hi, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fb; };

/** Natural, low-commitment shade: believable on anyone and little or no bleach (daring <= 2, bleach <= 1). */
export function isNaturalColor(c) {
  return isObj(c) && intIn(c.daring, 1, 5, 3) <= 2 && intIn(c.bleach, 0, 3, 2) <= 1;
}

function meanScore3(map, keys) {
  const vals = keys.map((k) => score3(own(map, k))).filter(Boolean);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

/**
 * Undertone (60%) and skin-depth (40%) fit, 0..1. A side the user did not answer uses the shade's average score over
 * all undertones or depths, so shades that flatter most people lead until we know more.
 */
function toneFit(c, P) {
  const uAvg = meanScore3(c.undertones, UNDERTONES);
  const sAvg = meanScore3(c.skinDepths, SKIN_DEPTHS);
  const u = P.undertone ? score3(own(c.undertones, P.undertone)) : null;
  const sd = P.skinDepth ? score3(own(c.skinDepths, P.skinDepth)) : null;
  let under = null;
  if (u) under = 0.8 * ((u - 1) / 2) + 0.2 * clamp01(0.5 + (u - uAvg) / 2); // 20%: how specifically it favors theirs
  else if (uAvg) under = (uAvg - 1) / 2;
  let depth = null;
  if (sd) depth = (sd - 1) / 2;
  else if (sAvg) depth = (sAvg - 1) / 2;
  const value = under !== null && depth !== null ? 0.6 * under + 0.4 * depth : under ?? depth ?? 0.6;
  return { value, u, sd };
}

export function techniqueFor(c, daring) {
  const d = level(daring);
  if (c.family === 'multi') return /split/.test(c.id) ? 'split-dye' : 'ombre';
  const bleach = intIn(c.bleach, 0, 3, 2);
  const fashionShade = c.family === 'pastel' || c.family === 'vivid' || intIn(c.daring, 1, 5, 3) >= 4;
  if (!fashionShade) {
    if (d <= 2) return bleach === 0 ? 'gloss' : 'shade-shift';
    if (bleach === 0) return 'gloss';
    return d >= 5 ? 'all-over' : 'balayage';
  }
  if (d <= 3) return 'face-framing';
  if (d === 4) return 'peekaboo';
  return 'all-over';
}

function rateColors(ctx, topStyles) {
  const { D, P, U } = ctx;
  const W = ctx.targetColors.length ? COLOR_W_TARGETS : COLOR_W_PLAIN;

  const favLinks = new Map();
  for (const f of P.taste.colors) {
    const entry = own(D.taste.favoriteColors, f);
    const list = isObj(entry) && Array.isArray(entry.hairColors) ? entry.hairColors : [];
    list.forEach((cid, i) => {
      const v = Math.max(0.6, 1 - 0.12 * i);
      const cur = favLinks.get(cid);
      if (!cur) favLinks.set(cid, { v, fav: f, n: 1 });
      else { cur.n++; if (v > cur.v) { cur.v = v; cur.fav = f; } }
    });
  }
  const styleLinks = new Map();
  topStyles.slice(0, 5).forEach((row, k) => {
    const list = Array.isArray(row.s.bestColors) ? row.s.bestColors : [];
    for (const cid of list) {
      const cur = styleLinks.get(cid) ?? { v: 0, n: 0, first: k };
      cur.v = Math.max(cur.v, 1 - 0.15 * k);
      cur.n++;
      styleLinks.set(cid, cur);
    }
  });

  const rows = [];
  for (const c of D.colors.items) {
    const tone = toneFit(c, P);
    const vibe = U.unit ? cosUnit(U.unit, itemUnit(c)) : 0.5;
    const fl = favLinks.get(c.id);
    const fav = fl ? Math.min(1, fl.v + 0.1 * (fl.n - 1)) : 0;

    let target = 0;
    let tHit = null;
    for (const tc of ctx.targetColors) {
      let v = 0;
      let exact = false;
      if (tc.id === c.id) { v = tc.confidence; exact = true; } else {
        const other = D.colors.index.get(tc.id);
        const hs = other ? hexSimilarity(c.hex, other.hex) : 0;
        if (hs >= 0.5) v = 0.6 * hs * tc.confidence;
      }
      if (v > target) { target = v; tHit = { tc, exact }; }
    }

    const cd = intIn(c.daring, 1, 5, 3);
    const dd = cd - P.daring;
    const dFit = dd > 0 ? Math.max(0, 1 - 0.28 * dd) : Math.max(0, 1 + 0.12 * dd);
    const cm = intIn(c.maintenance, 1, 5, 3);
    const gap = cm - P.maintenance;
    const uFit = gap <= 0 ? 1 : MAINT_OVER_FIT[Math.min(gap, 4)];
    const bleach = intIn(c.bleach, 0, 3, 2);
    const heavyBleach = bleach >= 3 && P.maintenance <= 2;
    // A cautious user (daring 1-2) wants a subtle change: shades that need more bleach than that are nudged down,
    // unless the user pointed at this very shade.
    const bleachOver = tHit?.exact ? 0 : Math.max(0, bleach - BLEACH_TOLERANCE[P.daring]);

    const sl = styleLinks.get(c.id);
    const style = sl ? Math.min(1, sl.v + 0.1 * (sl.n - 1)) : 0;

    const sum = W.tone * tone.value + W.vibe * vibe + W.fav * fav + W.target * target + W.daring * dFit
      + W.upkeep * uFit + W.style * style;
    const gate = (dd >= 2 ? 1 - 0.1 * (dd - 1) : 1) * (gap >= 2 ? 1 - 0.08 * (gap - 1) : 1) * (heavyBleach ? 0.85 : 1)
      * (1 - 0.1 * bleachOver);
    rows.push({
      id: c.id, c, tone, vibe, fav, fl, target, tHit, dd, cm, gap, bleach, heavyBleach, bleachOver, sl, style,
      score: clamp01(sum * gate), natural: isNaturalColor(c),
    });
  }
  rows.sort(byScore);
  return rows;
}

const colorInfoCache = new WeakMap();
function colorInfo(c) {
  let info = colorInfoCache.get(c);
  if (!info) {
    const multi = c.family === 'multi';
    const text = `${c.id} ${typeof c.name === 'string' ? c.name : ''}`.toLowerCase();
    const group = multi ? null : /black/.test(text) ? 'black' : /blonde|platinum/.test(text) ? 'blonde'
      : /brown|brunette|mocha|chestnut|chocolate|espresso/.test(text) ? 'brown' : null;
    info = { lab: hexLab(c.hex), multi, group };
    colorInfoCache.set(c, info);
  }
  return info;
}

/**
 * 'dup' when two shades read as the same color (CIE76 deltaE under 12, or under 20 inside the black, brown or blonde
 * group), 'group' for distinct shades of one named group, else null. A multi-tone look never duplicates a single shade.
 */
function colorRelation(a, b) {
  const A = colorInfo(a);
  const B = colorInfo(b);
  if (A.multi !== B.multi) return null;
  const sameGroup = A.group !== null && A.group === B.group;
  if (!A.lab || !B.lab) return sameGroup ? 'group' : null;
  const de = Math.hypot(A.lab[0] - B.lab[0], A.lab[1] - B.lab[1], A.lab[2] - B.lab[2]);
  if (de < COLOR_DUP_DE) return 'dup';
  if (sameGroup) return de < COLOR_GROUP_DUP_DE ? 'dup' : 'group';
  return null;
}

/** The user asked for this shade: a favorite color links to it, or it is the exact hair color of a target. */
const colorRequested = (row) => Boolean(row.fl) || Boolean(row.tHit && row.tHit.exact);

/**
 * Diversity pass over the first `window` slots: a shade that duplicates one already shown (e.g. Soft Black after
 * Jet Black) effectively loses its slot, and each shown shade of the same named group costs a little, unless the
 * user asked for the shade. Then keep at least one natural, low-commitment shade unless the user is very daring.
 */
function rankColors(rows, ctx, window) {
  const n = Math.min(window, rows.length);
  if (!n) return rows.slice();
  const pool = rows.slice();
  const picked = [];
  while (picked.length < n && pool.length) {
    let bi = 0;
    let bv = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const row = pool[i];
      let penalty = 0;
      if (!colorRequested(row)) {
        for (const p of picked) {
          const rel = colorRelation(row.c, p.c);
          if (rel === 'dup') penalty += COLOR_DUP_PENALTY;
          else if (rel === 'group') penalty += COLOR_GROUP_PENALTY;
        }
      }
      const v = row.score - penalty;
      if (v > bv + 1e-12) { bv = v; bi = i; }
    }
    picked.push(pool.splice(bi, 1)[0]);
  }
  const out = picked.concat(pool);
  if (ctx.P.daring >= 5 || picked.some((r) => r.natural)) return out;
  const fits = (r) => r.natural && !picked.some((p) => colorRelation(r.c, p.c) === 'dup');
  const nat = pool.find(fits) ?? pool.find((r) => r.natural);
  if (!nat) return out;
  out.splice(out.indexOf(nat), 1);
  out.splice(n - 1, 0, nat);
  return out;
}

function colorResult(row, ctx, topStyles) {
  const { D, P, U } = ctx;
  const taste = D.taste;
  const c = row.c;
  const name = typeof c.name === 'string' ? c.name : titleCase(c.id);
  const cands = [];
  if (row.tHit && row.target >= 0.3) {
    const t = row.tHit.tc.target;
    const owner = t.kind === 'anime' || t.kind === 'icon' ? t.name : null;
    let text;
    if (row.tHit.exact) text = t.kind === 'upload' ? REASONS.targetColorUpload() : REASONS.targetColorExact(owner);
    else text = REASONS.targetColorClose(owner, colorName(ctx, row.tHit.tc.id));
    cands.push({ p: 3 + row.target, text });
  }
  if (row.tone.u === 3) {
    cands.push({ p: 2.4, text: REASONS.undertoneFit(name, labelOf(taste, 'undertones', P.undertone).toLowerCase()) });
  }
  if (row.tone.sd === 3) cands.push({ p: 1.8, text: REASONS.skinFit(labelOf(taste, 'skinDepths', P.skinDepth).toLowerCase()) });
  if (row.fl) cands.push({ p: 2 + row.fav * 0.3, text: REASONS.favoriteColor(labelOf(taste, 'favoriteColors', row.fl.fav).toLowerCase()) });
  if (U.unit && row.vibe >= 0.4) {
    const words = sharedVibes(U.vec, c.vibes);
    if (words.length) cands.push({ p: 1.4 + row.vibe, text: REASONS.colorVibe(vibeWords(taste, words)) });
  }
  if (row.sl) {
    if (row.sl.first === 0 && topStyles[0]) cands.push({ p: 1.7, text: REASONS.styleColorLink(topStyles[0].s.name ?? titleCase(topStyles[0].id)) });
    else if (row.sl.n >= 2) cands.push({ p: 1.3, text: REASONS.styleColorLinkMany(row.sl.n) });
  }
  if (P.daring <= 3 && row.bleach === 0) cands.push({ p: 1.2, text: REASONS.noBleach() });
  else if (P.daring <= 3 && row.bleach === 1) cands.push({ p: 1.0, text: REASONS.lightLift() });
  const desc = firstSentence(c.description, 110);
  if (desc) cands.push({ p: 0.3, text: desc });

  const warnings = [];
  if (row.heavyBleach) warnings.push(REASONS.heavyBleach());
  else if (row.bleachOver) warnings.push(REASONS.bleachStep());
  if (!row.heavyBleach && row.gap >= 2) warnings.push(REASONS.colorUpkeep(row.cm, P.maintenance));

  const tech = TECHNIQUES[techniqueFor(c, P.daring)];
  return {
    id: c.id,
    name,
    score: r3(row.score),
    match: matchPercent(row.score, 'colors'),
    technique: { id: tech.id, name: tech.name, description: tech.description },
    reasons: pickReasons(cands),
    warnings,
  };
}

// ------------------------------------------------------------------------------------------------------------------
// Fashion

function rateFashion(ctx, topStyles) {
  const { D, P, U } = ctx;
  const rows = [];
  const fashionUnit = (f) => itemUnit(f) ?? unitOf(tasteEntryVibes(own(D.taste.fashion, f.id)));
  for (const f of D.fashion.items) {
    const cos = U.unit ? cosUnit(U.unit, fashionUnit(f)) : 0.5;
    const picked = P.taste.fashion.includes(f.id);
    let link = 0;
    let first = -1;
    let count = 0;
    topStyles.slice(0, 5).forEach((row, k) => {
      if (Array.isArray(row.s.fashion) && row.s.fashion.includes(f.id)) {
        count++;
        if (first < 0) first = k;
        link = Math.max(link, 1 - 0.15 * k);
      }
    });
    if (count >= 2) link = Math.min(1, link + 0.1 * (count - 1));
    const music = P.taste.music.filter((m) => Array.isArray(f.music) && f.music.includes(m));
    // cosine + 0.25 for a pick + a top-cut bonus, rescaled to 0..1 (0.7 x cos + 0.18 pick + 0.08 cuts + 0.04 music)
    const score = 0.7 * cos + (picked ? 0.18 : 0) + 0.08 * link + (music.length ? 0.04 : 0);
    rows.push({ id: f.id, f, cos, picked, link, first, count, music, score: clamp01(score) });
  }
  rows.sort(byScore);
  return rows;
}

function fashionResult(row, ctx, topStyles) {
  const { D, U } = ctx;
  const taste = D.taste;
  const f = row.f;
  const cands = [];
  if (row.picked) cands.push({ p: 3, text: REASONS.fashionPicked() });
  if (U.unit && row.cos >= 0.35) {
    const words = sharedVibes(U.vec, f.vibes ?? own(taste.fashion, f.id)?.vibes);
    if (words.length) cands.push({ p: 2 + row.cos, text: REASONS.fashionVibe(vibeWords(taste, words)) });
  }
  if (row.first >= 0 && topStyles[row.first]) {
    const st = topStyles[row.first];
    cands.push({ p: row.first === 0 ? 2.2 : 1.6, text: REASONS.fashionCut(st.s.name ?? titleCase(st.id), row.first + 1) });
  }
  if (row.music.length) {
    // a direct link to the user's own music pick outranks the cut pairing
    cands.push({ p: 2.25, text: REASONS.fashionMusic(joinList(row.music.slice(0, 2).map((m) => labelOf(taste, 'music', m)))) });
  }
  const reasons = pickReasons(cands, { max: 2, min: 1 });
  const pieces = Array.isArray(f.pieces) ? f.pieces.filter((x) => typeof x === 'string' && x.trim()) : [];
  if (pieces.length) reasons.push(REASONS.fashionPieces(pieces[0], pieces[1]));
  if (reasons.length < 2) {
    const desc = firstSentence(f.description, 130);
    if (desc) reasons.push(desc);
  }
  return {
    id: f.id,
    name: typeof f.name === 'string' ? f.name : fashionName(ctx, f.id),
    score: r3(row.score),
    match: matchPercent(row.score, 'fashion'),
    reasons,
  };
}

// ------------------------------------------------------------------------------------------------------------------
// Characters

const charCache = new WeakMap(); // character -> { table, hairstyles, idx, fashion }
function prepCharacter(ch, ctx) {
  let pc = charCache.get(ch);
  if (!pc || pc.indexOf !== ctx.indexOf) {
    const hairstyles = idList(ch.hairstyles).slice(0, 3);
    pc = { indexOf: ctx.indexOf, hairstyles, idx: hairstyles.map((h) => ctx.indexOf(h)), fashion: idList(ch.fashion) };
    charCache.set(ch, pc);
  }
  return pc;
}

function rateCharacters(ctx, list, kind, topStyles, topColors, topFashion) {
  const { D, P, U } = ctx;
  const W = ctx.hasTargetHair ? CHAR_W_TARGETS : CHAR_W_PLAIN;
  const targetKind = kind === 'anime' ? 'anime' : 'icon';
  const excluded = new Set(P.targets.filter((t) => t.kind === targetKind && t.id).map((t) => t.id));
  const tops = topStyles.slice(0, 8);
  const colorRank = new Map(topColors.slice(0, 6).map((r, i) => [r.id, i]));
  const targetColor = new Map();
  for (const tc of ctx.targetColors) targetColor.set(tc.id, Math.max(targetColor.get(tc.id) ?? 0, tc.confidence));
  const userFashion = new Set(P.taste.fashion);
  const topFashionIds = new Set(topFashion.slice(0, 2).map((r) => r.id));
  const rows = [];

  const near = topColors.slice(0, 3);
  const nearMemo = new Map(); // hex -> closeness to the top 3 colors (many characters share a shade)
  const closeness = (hex) => {
    let v = nearMemo.get(hex);
    if (v === undefined) {
      v = 0;
      near.forEach((r, i) => { v = Math.max(v, 0.6 * hexSimilarity(hex, r.c.hex) * (1 - 0.08 * i)); });
      nearMemo.set(hex, v);
    }
    return v;
  };
  // Best and second-best rank-weighted match of one hairstyle against the top cuts, computed once per hairstyle
  // (characters share styles, so this replaces most of the per-character work).
  const topMatch = new Map();
  const matchTops = (h, hi) => {
    const key = hi >= 0 ? hi : h;
    let m = topMatch.get(key);
    if (!m) {
      m = { best: 0, second: 0, k: -1, sim: 0 };
      for (let k = 0; k < tops.length; k++) {
        const row = tops[k];
        const sim = hi >= 0 ? ctx.simI(hi, row.idx) : ctx.sim(h, row.id);
        const v = sim * (1 - 0.06 * k);
        if (v > m.best) { m.second = m.best; m.best = v; m.k = k; m.sim = sim; } else if (v > m.second) m.second = v;
      }
      topMatch.set(key, m);
    }
    return m;
  };

  for (const ch of list.items) {
    if (excluded.has(ch.id)) continue;
    const pc = prepCharacter(ch, ctx);
    const hs = pc.hairstyles;

    let hair = 0;
    let second = 0;
    let hairHit = null;
    for (let j = 0; j < hs.length; j++) {
      const m = matchTops(hs[j], pc.idx[j]);
      if (m.k < 0) continue;
      const ow = CHAR_ORDER_WEIGHT[j];
      const v = m.best * ow;
      if (v > hair) {
        second = Math.max(hair, m.second * ow);
        hair = v;
        hairHit = { h: hs[j], row: tops[m.k], k: m.k, sim: m.sim };
      } else if (v > second) second = v;
    }
    hair = clamp01(hair + 0.15 * second * (1 - hair));

    let tgt = 0;
    let tgtHit = null;
    if (ctx.hasTargetHair) {
      for (let j = 0; j < hs.length; j++) {
        for (const th of ctx.targetHair) {
          const sim = simTo(ctx, pc.idx[j], hs[j], th);
          const v = sim * th.confidence * CHAR_ORDER_WEIGHT[j];
          if (v > tgt) { tgt = v; tgtHit = { h: hs[j], th, sim }; }
        }
      }
    }

    const hc = typeof ch.hairColor === 'string' ? ch.hairColor : '';
    let color = 0;
    let colorHit = null;
    if (colorRank.has(hc)) { color = 1 - 0.08 * colorRank.get(hc); colorHit = { rank: colorRank.get(hc) }; }
    if (targetColor.has(hc) && targetColor.get(hc) > color) { color = targetColor.get(hc); colorHit = { target: true }; }
    if (!colorHit && hc) {
      const hex = D.colors.index.get(hc)?.hex ?? ch.hairHex;
      if (hex) color = closeness(hex);
    }

    const vibe = U.unit ? cosUnit(U.unit, itemUnit(ch)) : 0.5;
    const fashionHits = pc.fashion.filter((f) => userFashion.has(f));
    const fashion = fashionHits.length ? 1 : pc.fashion.some((f) => topFashionIds.has(f)) ? 0.6 : 0;

    const g = (P.presentation === 'masc' && ch.gender === 'female') || (P.presentation === 'fem' && ch.gender === 'male')
      ? GENDER_NUDGE : 1;
    const sum = W.hair * hair + W.target * tgt + W.color * color + W.vibe * vibe + W.fashion * fashion;
    rows.push({ id: ch.id, ch, hair, hairHit, tgt, tgtHit, color, colorHit, vibe, fashionHits, score: clamp01(sum * g) });
  }
  rows.sort(byScore);
  return rows;
}

function characterResult(row, ctx) {
  const { D, U } = ctx;
  const taste = D.taste;
  const ch = row.ch;
  const cands = [];
  let targetRef = null; // the picked style a target reason already talks about
  if (row.tgtHit && row.tgt >= 0.6) {
    const { th, sim } = row.tgtHit;
    let text;
    if (th.target.kind === 'upload') text = sim >= 0.7 ? REASONS.charTargetUpload() : null;
    else if (sim >= 0.999) text = REASONS.charTargetExact(hairName(ctx, th.id));
    else if (sim >= 0.7) text = REASONS.charTargetClose(hairName(ctx, th.id));
    if (text) { cands.push({ p: 2.6 + row.tgt * 0.3, text }); targetRef = th.id; }
  }
  if (row.hairHit && row.hairHit.row.id !== targetRef) {
    const { row: st, k, sim } = row.hairHit;
    const sname = st.s.name ?? titleCase(st.id);
    if (sim >= 0.999) cands.push({ p: 3 - 0.1 * k, text: REASONS.charSameCut(sname, k + 1) });
    else if (sim >= 0.7) cands.push({ p: 2.2 - 0.05 * k, text: REASONS.charCloseCut(sname, k + 1) });
  }
  if (row.colorHit) {
    const cname = colorName(ctx, ch.hairColor);
    if (row.colorHit.target) cands.push({ p: 2.3, text: REASONS.charTargetColor(cname) });
    else cands.push({ p: 2 - 0.05 * row.colorHit.rank, text: REASONS.charColor(cname, row.colorHit.rank + 1) });
  }
  if (U.unit && row.vibe >= 0.45) {
    const words = sharedVibes(U.vec, ch.vibes, { minUser: 0.35 });
    if (words.length) cands.push({ p: 1.5 + row.vibe, text: REASONS.charVibe(vibeWords(taste, words)) });
  }
  if (row.fashionHits.length) cands.push({ p: 1.4, text: REASONS.charFashion(fashionName(ctx, row.fashionHits[0])) });
  const note = firstSentence(ch.hairNote, 110);
  if (note) cands.push({ p: 0.5, text: note });
  return {
    id: ch.id,
    name: typeof ch.name === 'string' ? ch.name : titleCase(ch.id),
    score: r3(row.score),
    match: matchPercent(row.score, 'characters'),
    reasons: pickReasons(cands),
  };
}

// ------------------------------------------------------------------------------------------------------------------
// Pipeline

function resolveLimits(limit) {
  const out = { ...DEFAULT_LIMITS };
  if (isObj(limit)) {
    for (const k of Object.keys(out)) {
      const n = Number(limit[k]);
      if (limit[k] !== undefined && limit[k] !== null && Number.isFinite(n)) out[k] = Math.max(0, Math.floor(n));
    }
  }
  return out;
}

function countLimit(v, fallback) {
  if (v === undefined || v === null) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : fallback;
}

function runHair(ctx, window) {
  const rows = rateHairstyles(ctx);
  return rankHairstyles(rows, ctx, Math.max(window, DEFAULT_LIMITS.hairstyles));
}

function runColors(ctx, ranked, window) {
  return rankColors(rateColors(ctx, ranked), ctx, Math.max(window, 1));
}

function stats(ctx, hairRows, colorRows) {
  const top3 = hairRows.slice(0, 3);
  const avg = (f) => (top3.length ? top3.reduce((a, r) => a + f(r), 0) / top3.length : 0);
  const faceFit = top3.length && ctx.P.faceShape ? Math.round(100 * avg((r) => r.face)) : 60;
  const vibeMatch = ctx.U.unit && top3.length ? Math.round(100 * clamp01(avg((r) => r.vibe) / 0.9)) : 50;
  const h = hairRows[0];
  const c = colorRows[0];
  const hm = h ? h.pr.ms : 3;
  const hd = h ? h.pr.ds : 3;
  const cm = c ? c.cm : hm;
  const cd = c ? intIn(c.c.daring, 1, 5, 3) : hd;
  const clamp15 = (x) => Math.min(5, Math.max(1, Math.round(x)));
  return { faceFit, vibeMatch, upkeep: clamp15(0.7 * hm + 0.3 * cm), boldness: clamp15(0.6 * hd + 0.4 * cd) };
}

/**
 * Full recommendation report. See the module header for the data shape; opts.limit caps each list
 * ({ hairstyles: 8, colors: 6, fashion: 4, anime: 12, icons: 12 } by default).
 */
export function recommend(profile, data, opts = {}) {
  const limits = resolveLimits(opts && opts.limit);
  const ctx = makeContext(profile, data);
  const hairRanked = runHair(ctx, limits.hairstyles);
  const colorRanked = runColors(ctx, hairRanked, limits.colors);
  const fashionRanked = rateFashion(ctx, hairRanked);
  const topColor = colorRanked[0] ? { id: colorRanked[0].id, name: colorRanked[0].c.name ?? titleCase(colorRanked[0].id) } : null;

  const report = {
    vibes: publicVibes(ctx.U),
    hairstyles: hairRanked.slice(0, limits.hairstyles).map((row) => hairstyleResult(row, ctx, { topColor })),
    colors: colorRanked.slice(0, limits.colors).map((row) => colorResult(row, ctx, hairRanked)),
    fashion: fashionRanked.slice(0, limits.fashion).map((row) => fashionResult(row, ctx, hairRanked)),
    characters: {
      anime: rateCharacters(ctx, ctx.D.anime, 'anime', hairRanked, colorRanked, fashionRanked)
        .slice(0, limits.anime).map((row) => characterResult(row, ctx)),
      icons: rateCharacters(ctx, ctx.D.icons, 'icon', hairRanked, colorRanked, fashionRanked)
        .slice(0, limits.icons).map((row) => characterResult(row, ctx)),
    },
    stats: stats(ctx, hairRanked, colorRanked),
    faceShape: null,
    summary: '',
    notes: '',
  };
  const guide = faceShapeGuide(ctx.P.faceShape);
  if (guide) {
    report.faceShape = {
      id: guide.id, name: guide.name, description: guide.description, goal: guide.goal,
      tips: [...guide.tips], avoid: [...guide.avoid],
    };
  }
  report.summary = buildSummary(report, data, ctx.P);
  report.notes = stylistNotes(report, data, ctx.P);
  return report;
}

/** Ranked hairstyle results. opts.limit (default: all); the first max(limit, 8) slots are diversity-ranked. */
export function scoreHairstyles(profile, data, opts = {}) {
  const ctx = makeContext(profile, data);
  const n = countLimit(opts && opts.limit, Infinity);
  const ranked = runHair(ctx, Number.isFinite(n) ? n : DEFAULT_LIMITS.hairstyles);
  return ranked.slice(0, n).map((row) => hairstyleResult(row, ctx, { topColor: null }));
}

/** Ranked hair colors with technique. opts.limit (default: all). */
export function scoreColors(profile, data, opts = {}) {
  const ctx = makeContext(profile, data);
  const n = countLimit(opts && opts.limit, Infinity);
  const hairRanked = runHair(ctx, DEFAULT_LIMITS.hairstyles);
  const ranked = runColors(ctx, hairRanked, Number.isFinite(n) ? n : DEFAULT_LIMITS.colors);
  return ranked.slice(0, n).map((row) => colorResult(row, ctx, hairRanked));
}

/** Ranked fashion styles. opts.limit (default: all). */
export function scoreFashion(profile, data, opts = {}) {
  const ctx = makeContext(profile, data);
  const n = countLimit(opts && opts.limit, Infinity);
  const hairRanked = runHair(ctx, DEFAULT_LIMITS.hairstyles);
  return rateFashion(ctx, hairRanked).slice(0, n).map((row) => fashionResult(row, ctx, hairRanked));
}

/** { anime, icons } ranked separately. opts.limit: a number for both, or { anime, icons } (default 12 each). */
export function scoreCharacters(profile, data, opts = {}) {
  const ctx = makeContext(profile, data);
  const lim = opts && opts.limit;
  const nA = countLimit(isObj(lim) ? lim.anime : lim, DEFAULT_LIMITS.anime);
  const nI = countLimit(isObj(lim) ? lim.icons : lim, DEFAULT_LIMITS.icons);
  const hairRanked = runHair(ctx, DEFAULT_LIMITS.hairstyles);
  const colorRanked = runColors(ctx, hairRanked, DEFAULT_LIMITS.colors);
  const fashionRanked = rateFashion(ctx, hairRanked);
  return {
    anime: rateCharacters(ctx, ctx.D.anime, 'anime', hairRanked, colorRanked, fashionRanked)
      .slice(0, nA).map((row) => characterResult(row, ctx)),
    icons: rateCharacters(ctx, ctx.D.icons, 'icon', hairRanked, colorRanked, fashionRanked)
      .slice(0, nI).map((row) => characterResult(row, ctx)),
  };
}

/** The user's taste as a 16-vibe vector (strongest = 1) plus the top vibes (weight >= 0.2, at most 3). */
export function buildVibeVector(profile, data) {
  const D = prepareData(data);
  return publicVibes(computeVibes(normalizeProfile(profile, D), D));
}

// ------------------------------------------------------------------------------------------------------------------
// Warm-up. JavaScript engines compile functions lazily, so the very first call would pay ~15 ms of one-time
// compilation on top of its own work. One pass over a tiny inline fixture at import (touching the main branches:
// targets, uploads, gates, techniques, characters) moves that cost to load time. Deterministic, best effort only.
(function warmUp() {
  try {
    const shapes = { oval: 5, round: 4, square: 3, heart: 2, diamond: 4, oblong: 3, triangle: 1 };
    const style = (id, presentation, length, vibes, maintenance, daring, textures) => ({
      id, name: titleCase(id), length, presentation, textures, faceShapes: shapes, vibes, maintenance, daring,
      thickness: ['medium', 'thick'], bestColors: ['dark-brown', 'silver'], fashion: ['streetwear'],
      description: 'Warm-up.', whyItWorks: 'Warm-up fixture; never shown.', barberTalk: 'Warm-up fixture.',
    });
    const color = (id, family, bleach, maintenance, daring, hex) => ({
      id, name: titleCase(id), hex, family, undertones: { cool: 2, neutral: 3, warm: 3, olive: 2 },
      skinDepths: { 'very-fair': 2, fair: 3, medium: 3, tan: 3, brown: 2, deep: 2 }, vibes: { cool: 2, natural: 1 },
      bleach, maintenance, daring,
    });
    const fixture = {
      hairstyles: [
        style('wolf-cut', 'unisex', 'medium', { edgy: 3, street: 2 }, 3, 3, ['straight', 'wavy', 'curly']),
        style('two-block', 'masc', 'short', { cool: 2, idol: 2 }, 2, 2, ['straight', 'wavy']),
        style('lob', 'fem', 'medium', { elegant: 2, natural: 2 }, 2, 1, ['straight', 'wavy', 'curly', 'coily']),
        style('box-braids', 'unisex', 'long', { street: 2, bold: 2 }, 5, 5, ['curly', 'coily']),
      ],
      colors: [
        color('dark-brown', 'natural', 0, 1, 1, '#3D2A1F'), color('copper', 'warm', 2, 4, 3, '#B6582C'),
        color('silver', 'cool', 3, 5, 4, '#BFC1C6'), color('pastel-pink', 'pastel', 3, 4, 3, '#F6B9CB'),
        color('split-dye', 'multi', 2, 4, 5, '#9E1B30'),
      ],
      fashion: [{ id: 'streetwear', name: 'Streetwear', vibes: { street: 3, cool: 2 }, pieces: ['hoodie', 'cargo pants'], music: ['rock'] }],
      anime: [
        { id: 'a', name: 'A', gender: 'male', hairstyles: ['two-block', 'wolf-cut'], hairColor: 'silver', hairHex: '#BFC1C6', hairNote: 'Warm-up.', vibes: ['cool'], fashion: ['streetwear'] },
        { id: 'c', name: 'C', gender: 'female', hairstyles: ['lob', 'unknown-style'], hairColor: 'teal', hairHex: '#1F8B8D', hairNote: 'Warm-up.', vibes: ['cute'], fashion: [] },
      ],
      icons: [{ id: 'b', name: 'B', gender: 'female', hairstyles: ['lob'], hairColor: 'dark-brown', hairHex: '#3D2A1F', hairNote: 'Warm-up.', vibes: ['elegant'], fashion: ['streetwear'] }],
      taste: {
        favoriteColors: { black: { vibes: { cool: 2, gothic: 2 }, hairColors: ['silver', 'dark-brown'] } },
        music: { rock: { vibes: { edgy: 3 } } }, animeGenres: { shonen: { vibes: { bold: 2 } } }, fashion: {},
        labels: { vibes: { cool: 'Cool' } },
      },
    };
    const targets = [
      { kind: 'anime', id: 'a', name: 'A' },
      { kind: 'upload', hairstyles: [{ id: 'lob', confidence: 0.6 }, 'mystery-cut'], hairColors: [{ id: 'silver', confidence: 0.5 }] },
    ];
    for (const [maintenance, daring, presentation, texture] of [[1, 5, 'masc', 'coily'], [4, 2, 'fem', 'straight'], [3, 3, null, null]]) {
      recommend({
        faceShape: 'oval', skinDepth: 'tan', undertone: 'warm', hair: { texture, thickness: 'fine', length: 'buzz' },
        presentation, maintenance, daring,
        taste: { colors: ['black'], fashion: ['streetwear'], music: ['rock'], anime: ['shonen'], vibes: ['cool'] },
        targets: daring === 5 ? targets : [],
      }, fixture);
    }
    recommend({}, fixture);
  } catch { /* best effort: never let the warm-up break the import */ }
})();
