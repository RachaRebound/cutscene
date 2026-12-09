/**
 * CUTSCENE engine: hairstyle families and hairstyle-to-hairstyle similarity.
 *
 * Vanilla ES module with no DOM, no fetch and no dependencies, so it runs unchanged in the browser and in Node.
 *
 *   FAMILIES                      array of { id, name, description, members }, in display order. Each family is also
 *                                 reachable by id (FAMILIES['mullet-shag']) through a non-enumerable property.
 *   familyOf(idOrStyle)           family id of a hairstyle ('other' when it cannot be placed)
 *   hairstyleSimilarity(a, b, lookup?)
 *                                 0..1. a and b are hairstyle ids or hairstyle objects. lookup (a Map, an array of
 *                                 hairstyles or an object keyed by id) turns bare ids into objects. Returns 1 for the
 *                                 same id, 0.70 to 0.95 inside one family and at most 0.62 across families.
 */

const VIBES = ['cute', 'cool', 'edgy', 'elegant', 'sporty', 'street', 'natural', 'romantic', 'bold', 'retro', 'gothic',
  'cyber', 'preppy', 'idol', 'artsy', 'fantasy'];
const VIBE_INDEX = new Map(VIBES.map((v, i) => [v, i]));
const LENGTHS = ['buzz', 'short', 'medium', 'long', 'extra-long'];
const TEXTURES = ['straight', 'wavy', 'curly', 'coily'];

// [id, name, description, members]. Each of the 130 canonical ids (docs/DATA_SCHEMA.md, section 2) appears exactly once.
const TABLE = [
  ['fade', 'Fades & undercuts', 'Clipper-short sides that blend or cut sharply into the top.',
    ['blowout-taper', 'drop-fade', 'butch-cut', 'bald', 'buzz-cut', 'high-and-tight', 'buzz-design', 'taper-fade', 'skin-fade', 'burst-fade', 'undercut',
      'disconnected-undercut']],
  ['crop', 'Crops & short classics', 'Short, low-fuss cuts with a little texture or fringe on top.',
    ['flat-top', 'crew-cut', 'french-crop', 'textured-crop', 'caesar-cut', 'ivy-league', 'edgar-cut']],
  ['k-style', 'K-style cuts', 'Soft Korean-style fringes, parts and perms with a rounded, airy shape.',
    ['two-block', 'comma-hair', 'curtain-hair', 'korean-perm', 'messy-fringe', 'mushroom-cut', 'bowl-cut']],
  ['flow', 'Flow & longer cuts', 'Medium-to-long hair that sweeps back or falls naturally with movement.',
    ['middle-part-flow', 'bro-flow', 'surfer-hair', 'long-layers-masc', 'tousled-medium', 'rocker-long']],
  ['mullet-shag', 'Mullets, shags & wolf cuts', 'Choppy, lived-in layers with weight at the crown or the back.',
    ['mullet', 'wolf-cut', 'shag', 'hush-cut', 'octopus-cut', 'jellyfish-cut']],
  ['bob', 'Bobs & lobs', 'Cuts that end between the jaw and the collarbone.',
    ['cleopatra-bob', 'bob-cut', 'french-bob', 'blunt-bob', 'a-line-bob', 'asymmetric-bob', 'choppy-bob', 'lob']],
  ['pixie', 'Pixies', 'Short cropped cuts with a soft shape around the face.',
    ['pixie-cut', 'long-pixie', 'bixie']],
  ['layers', 'Layers & long hair', 'Shoulder-length and longer hair shaped with layers, waves or sleek ends.',
    ['y2k-flip', 'butterfly-cut', 'shoulder-layers', 'long-layers', 'v-cut', 'sleek-straight', 'waist-length',
      'beach-waves']],
  ['bangs', 'Bangs', 'Cuts built around a fringe: curtain, blunt, wispy or side-swept.',
    ['baby-bangs', 'curtain-bangs', 'blunt-bangs', 'see-through-bangs', 'side-swept-bangs', 'bettie-bangs']],
  ['ponytail', 'Ponytails & tails', 'Hair gathered into one or two tails.',
    ['samurai-ponytail', 'high-ponytail', 'low-ponytail', 'side-ponytail', 'twin-tails', 'low-pigtails', 'bubble-ponytail', 'half-up']],
  ['bun', 'Buns & updos', 'Hair twisted or knotted up and off the neck.',
    ['man-bun', 'top-knot', 'space-buns', 'messy-bun', 'ballerina-bun', 'half-up-bun', 'chignon', 'french-twist',
      'elegant-updo']],
  ['braid', 'Braids', 'Braided styles, from one plait to crowns and boxer braids.',
    ['back-braid', 'twin-braids', 'braided-ponytail', 'french-braid', 'dutch-braids', 'fishtail-braid', 'crown-braid', 'side-braid']],
  ['curl', 'Curly cuts', 'Cuts shaped to show off natural curls.',
    ['curly-fringe', 'curly-top-fade', 'curly-shag', 'curly-bob', 'spiral-curls']],
  ['textured-protective', 'Coily & protective styles', 'Styles made for coily, afro-textured hair, including braids, twists and locs.',
    ['afro', 'tapered-afro', 'high-top-fade', 'frohawk', 'waves-360', 'twists', 'locs', 'cornrows', 'box-braids',
      'fulani-braids', 'bantu-knots', 'silk-press']],
  ['retro', 'Classic & retro', 'Polished classics and vintage shapes, from side parts to victory rolls.',
    ['long-slick-back', 'side-part', 'hard-part-comb-over', 'pompadour', 'quiff', 'slick-back', 'feathered-70s', 'hollywood-waves',
      'finger-waves', 'victory-rolls', 'beehive']],
  ['punk', 'Punk, emo & alt', 'Spikes, shaved sections and dramatic fringes.',
    ['faux-hawk', 'mohawk', 'liberty-spikes', 'visual-kei', 'emo-fringe', 'scene-hair', 'hair-over-eye', 'side-shave']],
  ['anime-special', 'Anime signatures', 'Iconic anime silhouettes you rarely see on the street.',
    ['odango-twintails', 'ahoge', 'spiky-hair', 'hime-cut', 'drill-curls', 'wild-mane']],
];

// Families that share real structure (a lob and shoulder layers, cornrows and Dutch braids...). A related pair earns a
// little extra cross-family similarity; it can never reach the same-family level.
const RELATED_PAIRS = [
  ['fade', 'crop'], ['fade', 'punk'], ['fade', 'textured-protective'], ['crop', 'k-style'], ['crop', 'retro'],
  ['k-style', 'flow'], ['k-style', 'mullet-shag'], ['flow', 'layers'], ['flow', 'mullet-shag'],
  ['mullet-shag', 'layers'], ['mullet-shag', 'punk'], ['bob', 'pixie'], ['bob', 'bangs'], ['bob', 'layers'],
  ['layers', 'bangs'], ['ponytail', 'bun'], ['ponytail', 'braid'], ['bun', 'braid'], ['curl', 'textured-protective'],
  ['braid', 'textured-protective'], ['punk', 'anime-special'], ['ponytail', 'anime-special'], ['retro', 'curl'],
];

// Minimum length of each canonical style (docs/DATA_SCHEMA.md, section 2). Only used when similarity is asked for bare
// ids that have no hairstyle object behind them.
const CANON_LENGTH_TEXT = {
  buzz: 'butch-cut bald buzz-cut high-and-tight buzz-design waves-360',
  short: 'ahoge cleopatra-bob flat-top blowout-taper drop-fade crew-cut french-crop textured-crop caesar-cut ivy-league edgar-cut taper-fade skin-fade burst-fade undercut ' +
    'side-part hard-part-comb-over pompadour quiff slick-back faux-hawk mohawk spiky-hair two-block comma-hair ' +
    'korean-perm messy-fringe mushroom-cut bowl-cut curly-fringe curly-top-fade tapered-afro high-top-fade frohawk ' +
    'twists cornrows bantu-knots curly-bob pixie-cut long-pixie bixie bob-cut french-bob blunt-bob a-line-bob ' +
    'asymmetric-bob choppy-bob finger-waves',
  medium: 'baby-bangs disconnected-undercut liberty-spikes curtain-hair middle-part-flow visual-kei emo-fringe scene-hair ' +
    'hair-over-eye mullet wolf-cut shag bro-flow surfer-hair tousled-medium afro curly-shag side-shave lob y2k-flip ' +
    'jellyfish-cut hush-cut octopus-cut shoulder-layers feathered-70s curtain-bangs blunt-bangs see-through-bangs ' +
    'side-swept-bangs bettie-bangs half-up-bun victory-rolls',
  long: 'odango-twintails back-braid twin-braids samurai-ponytail long-slick-back rocker-long wild-mane man-bun top-knot long-layers-masc locs box-braids fulani-braids silk-press spiral-curls hime-cut butterfly-cut ' +
    'long-layers v-cut sleek-straight beach-waves hollywood-waves high-ponytail low-ponytail side-ponytail twin-tails ' +
    'low-pigtails bubble-ponytail braided-ponytail space-buns messy-bun ballerina-bun half-up chignon french-twist ' +
    'elegant-updo drill-curls french-braid dutch-braids fishtail-braid crown-braid side-braid beehive',
  'extra-long': 'waist-length',
};

// Keyword guesses for ids outside the canonical list (data agents may add styles). First match wins.
const GUESSES = [
  [/(^|-)(locs?|twists?|afro|bantu|cornrows?|knotless|box-braids?|goddess|fulani|coils?|silk-press|waves-360)($|-)/, 'textured-protective'],
  [/braid|plait/, 'braid'],
  [/(^|-)(hawk|mohawk|spikes?|punk|emo|scene|side-shave|shaved-side)($|-)/, 'punk'],
  [/fade|undercut|buzz|clipper|high-and-tight|shaved/, 'fade'],
  [/(^|-)(bob|lob|bobs)($|-)/, 'bob'],
  [/pixie|bixie/, 'pixie'],
  [/pony|tails?($|-)|pigtail/, 'ponytail'],
  [/(^|-)(bun|buns|updo|chignon|knot|twist)($|-)/, 'bun'],
  [/curl|ringlet/, 'curl'],
  [/mullet|shag|wolf|hush|octopus|jellyfish/, 'mullet-shag'],
  [/perm|two-block|comma|korean|mushroom|bowl/, 'k-style'],
  [/crop|crew|caesar|ivy|edgar/, 'crop'],
  [/flow|surfer|tousled/, 'flow'],
  [/bang|fringe/, 'bangs'],
  [/layer|butterfly|v-cut|straight|waves|flip|waist/, 'layers'],
  [/pompadour|quiff|slick|part|retro|vintage|victory|beehive|finger|hollywood|feather|comb-over/, 'retro'],
  [/hime|drill|anime|odango/, 'anime-special'],
];

// ------------------------------------------------------------------------------------------------------------------
// Tables built once at import

const MEMBER = new Map();
for (const [id, , , members] of TABLE) for (const m of members) MEMBER.set(m, id);

const FAMILY_INDEX = new Map(TABLE.map(([id], i) => [id, i]));
const NF = TABLE.length;
const RELATED = new Uint8Array(NF * NF); // RELATED[a * NF + b] = 1 for related family pairs (symmetric)
for (const [a, b] of RELATED_PAIRS) {
  const i = FAMILY_INDEX.get(a);
  const j = FAMILY_INDEX.get(b);
  RELATED[i * NF + j] = 1;
  RELATED[j * NF + i] = 1;
}

const CANON_LENGTH = new Map();
for (const [len, ids] of Object.entries(CANON_LENGTH_TEXT)) {
  for (const id of ids.split(/\s+/)) if (id) CANON_LENGTH.set(id, LENGTHS.indexOf(len));
}

/** Families in display order; also addressable by id (FAMILIES.bob) without changing iteration or JSON output. */
export const FAMILIES = TABLE.map(([id, name, description, members]) => Object.freeze({
  id, name, description, members: Object.freeze([...members]),
}));
for (const f of FAMILIES) Object.defineProperty(FAMILIES, f.id, { value: f, enumerable: false });
Object.freeze(FAMILIES);

/** Every canonical hairstyle id this module knows, in family order. */
export const CANONICAL_IDS = Object.freeze([...MEMBER.keys()]);

/** Minimum length of a canonical id from the schema ('buzz' ... 'extra-long'), or null. */
export function canonicalLength(id) {
  const i = CANON_LENGTH.get(id);
  return i === undefined ? null : LENGTHS[i];
}

/** Display name of a family id ('Mullets, shags & wolf cuts'), or null. */
export function familyName(familyId) {
  const f = FAMILIES.find((x) => x.id === familyId);
  return f ? f.name : null;
}

/** True when two different families share real structure (see RELATED_PAIRS). */
export function areRelatedFamilies(a, b) {
  const i = FAMILY_INDEX.get(a);
  const j = FAMILY_INDEX.get(b);
  return i !== undefined && j !== undefined && RELATED[i * NF + j] === 1;
}

/**
 * Family id of a hairstyle. Accepts an id or a hairstyle object. Canonical ids use the table above; other ids are
 * placed by keywords in their id (and name); anything else returns 'other', which never counts as a shared family.
 */
export function familyOf(x) {
  const id = typeof x === 'string' ? x : x && typeof x.id === 'string' ? x.id : '';
  const known = MEMBER.get(id);
  if (known) return known;
  const name = x && typeof x === 'object' && typeof x.name === 'string' ? x.name : '';
  const key = `${id} ${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  for (const [re, fam] of GUESSES) if (re.test(key)) return fam;
  return 'other';
}

// ------------------------------------------------------------------------------------------------------------------
// Similarity

const styleCache = new WeakMap(); // hairstyle object -> prepared record
const idCache = new Map(); // bare id -> prepared record
const indexCache = new WeakMap(); // array of hairstyles -> Map(id -> hairstyle)

function arrayIndex(list) {
  let m = indexCache.get(list);
  if (!m) {
    m = new Map();
    for (const s of list) if (s && typeof s.id === 'string' && !m.has(s.id)) m.set(s.id, s);
    indexCache.set(list, m);
  }
  return m;
}

function resolve(x, lookup) {
  if (x && typeof x === 'object') return x;
  if (typeof x !== 'string' || !x) return null;
  if (lookup) {
    let hit;
    if (lookup instanceof Map) hit = lookup.get(x);
    else if (Array.isArray(lookup)) hit = arrayIndex(lookup).get(x);
    else if (typeof lookup === 'object' && Object.prototype.hasOwnProperty.call(lookup, x)) hit = lookup[x];
    if (hit && typeof hit === 'object') return hit;
  }
  return x;
}

function unitVibes(v) {
  const vec = new Float64Array(VIBES.length);
  if (Array.isArray(v)) {
    for (const k of v) { const i = VIBE_INDEX.get(k); if (i !== undefined) vec[i] = 1; }
  } else if (v && typeof v === 'object') {
    for (const [k, w] of Object.entries(v)) {
      const i = VIBE_INDEX.get(k);
      if (i !== undefined && Number.isFinite(+w) && +w > 0) vec[i] = +w;
    }
  }
  let n = 0;
  for (let i = 0; i < vec.length; i++) n += vec[i] * vec[i];
  if (!n) return null;
  n = Math.sqrt(n);
  for (let i = 0; i < vec.length; i++) vec[i] /= n;
  return vec;
}

function textureMask(list) {
  let m = 0;
  if (Array.isArray(list)) for (const t of list) { const i = TEXTURES.indexOf(t); if (i >= 0) m |= 1 << i; }
  return m;
}

function makeRecord(id, fam, len, tex, vec) {
  return { id, fam, fi: FAMILY_INDEX.get(fam) ?? -1, len, tex, vec };
}

/**
 * Prepared, cached form of a hairstyle (object or bare id) for fast repeated similarity checks:
 * { id, fam, fi, len, tex, vec }. Use with similarityOfPrepared(); hairstyleSimilarity() does this for you.
 */
export function prepareHairstyle(x) {
  if (typeof x === 'string') {
    let r = idCache.get(x);
    if (!r) {
      const len = CANON_LENGTH.get(x);
      r = makeRecord(x, familyOf(x), len === undefined ? -1 : len, 0, null);
      idCache.set(x, r);
    }
    return r;
  }
  if (!x || typeof x !== 'object') return null;
  let r = styleCache.get(x);
  if (!r) {
    const id = typeof x.id === 'string' ? x.id : '';
    let len = LENGTHS.indexOf(x.length);
    if (len < 0) len = CANON_LENGTH.get(id) ?? -1;
    r = makeRecord(id, familyOf(x), len, textureMask(x.textures), unitVibes(x.vibes));
    styleCache.set(x, r);
  }
  return r;
}

const POPCOUNT = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4]; // 4-bit texture masks

/** Similarity of two records from prepareHairstyle(); see hairstyleSimilarity for the scale. */
export function similarityOfPrepared(A, B) {
  if (!A || !B || !A.id || !B.id) return 0;
  if (A.id === B.id) return 1;
  const lenGap = A.len >= 0 && B.len >= 0 ? Math.abs(A.len - B.len) : -1;
  const len = lenGap < 0 ? 0.3 : lenGap === 0 ? 1 : lenGap === 1 ? 0.5 : lenGap === 2 ? 0.15 : 0;
  const union = A.tex | B.tex;
  const tex = union ? POPCOUNT[A.tex & B.tex] / POPCOUNT[union] : 0;
  const hasVibes = A.vec !== null && B.vec !== null;
  let vib = 0;
  if (hasVibes) for (let i = 0; i < A.vec.length; i++) vib += A.vec[i] * B.vec[i];

  const alike = hasVibes ? 0.42 * len + 0.16 * tex + 0.42 * vib : 0.72 * len + 0.28 * tex;
  if (A.fi >= 0 && A.fi === B.fi) return Math.min(0.95, 0.7 + 0.25 * alike);
  const bonus = A.fi >= 0 && B.fi >= 0 && RELATED[A.fi * NF + B.fi] === 1 ? 0.14 : 0;
  return Math.min(0.62, bonus + 0.48 * alike);
}

/**
 * Similarity of two hairstyles, 0..1.
 *  - same id: 1
 *  - same family: 0.70 plus up to 0.25 for matching length, textures and vibes (0.70..0.95)
 *  - different families: partial credit for length, textures and vibes, plus 0.14 when the families are related,
 *    capped at 0.62 so a cross-family pair never outranks a sibling.
 * 'other' (unplaceable ids) never counts as a shared family.
 */
export function hairstyleSimilarity(a, b, lookup) {
  const ra = resolve(a, lookup);
  const rb = resolve(b, lookup);
  if (!ra || !rb) return 0;
  return similarityOfPrepared(prepareHairstyle(ra), prepareHairstyle(rb));
}
