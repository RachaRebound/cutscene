// Loads the JSON catalogs once and indexes them. Missing files degrade to empty lists so the
// rest of the site keeps working (the scan just has fewer options).

const FILES = ['hairstyles', 'anime', 'icons', 'colors', 'fashion', 'taste'];
const OPTIONAL = ['assets/hair/manifest.json', 'assets/fashion/manifest.json', 'assets/chars/manifest.json', 'assets/ref/manifest.json', 'data/wigs.json', 'assets/outfit/manifest.json', 'data/outfits.json'];

let data = null;
let loading = null;

export function loadData(onProgress = () => {}) {
  if (data) return Promise.resolve(data);
  if (loading) return loading;
  let done = 0;
  const total = FILES.length + OPTIONAL.length;
  const tick = () => onProgress(++done / total);

  const getJson = (url, fallback) =>
    fetch(url, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : fallback))
      .catch(() => fallback)
      .finally(tick);

  loading = Promise.all([
    ...FILES.map((f) => getJson(`data/${f}.json`, f === 'taste' ? {} : [])),
    ...OPTIONAL.map((u) => getJson(u, [])),
  ]).then((all) => {
    const [hairstyles, anime, icons, colors, fashion, taste, hairArt, fashionArt, charArt, refArt, wigs, outfitArt, outfits] = all;
    data = index({ hairstyles, anime, icons, colors, fashion, taste, hairArt, fashionArt, charArt, refArt, wigs, outfitArt, outfits });
    return data;
  });
  return loading;
}

export function getData() {
  if (!data) throw new Error('data not loaded yet');
  return data;
}

function index(d) {
  const arr = (x) => (Array.isArray(x) ? x : []);
  d.hairstyles = arr(d.hairstyles);
  d.anime = arr(d.anime).map((c) => ({ ...c, kind: 'anime' }));
  d.icons = arr(d.icons).map((c) => ({ ...c, kind: c.kind === 'fictional' ? 'fictional' : 'irl' }));
  d.colors = arr(d.colors);
  d.fashion = arr(d.fashion);
  d.wigs = arr(d.wigs); // hand-picked wig listings (data/wigs.json, optional)
  d.taste = d.taste && typeof d.taste === 'object' ? d.taste : {};
  const byId = (list) => new Map(list.map((x) => [x.id, x]));
  d.hairById = byId(d.hairstyles);
  d.animeById = byId(d.anime);
  d.iconById = byId(d.icons);
  d.colorById = byId(d.colors);
  d.fashionById = byId(d.fashion);
  d.hairArt = new Set(arr(d.hairArt));
  d.fashionArt = new Set(arr(d.fashionArt));
  // Picture priority (user rule): official art > other copyrighted art > free photos > unofficial > PixAI.
  // Official art from Fandom wikis (tools/fetch-fandom.mjs) therefore replaces any other picture of that character.
  const refArt = d.refArt && !Array.isArray(d.refArt) ? d.refArt : {};
  for (const c of [...d.icons, ...d.anime]) {
    const r = refArt[c.id];
    if (r) { c.image = `assets/ref/${r.file}`; c.imageRef = true; c.imageCredit = { author: r.wiki, license: 'official art, shown for reference', source: r.page }; }
  }
  // outfits: full-body official art (tools/fetch-outfits.mjs) and a line on what they wear (data/outfits.json)
  const outfitArt = d.outfitArt && !Array.isArray(d.outfitArt) ? d.outfitArt : {};
  const outfits = d.outfits && !Array.isArray(d.outfits) ? d.outfits : {};
  for (const c of [...d.icons, ...d.anime]) {
    const o = outfitArt[c.id];
    if (o) c.outfitImage = { src: `assets/outfit/${o.file}`, wiki: o.wiki, page: o.page };
    if (typeof outfits[c.id] === 'string') c.outfit = outfits[c.id];
  }
  // characters still without a picture get our PixAI fan art (marked so credits can say so)
  const charArt = new Set(arr(d.charArt));
  for (const c of d.icons) if (!c.image && charArt.has(c.id)) { c.image = `assets/chars/${c.id}.webp`; c.imageAi = true; }
  // anime characters whose official AniList portrait hides the face or hair get our clearer fan art instead
  for (const c of d.anime) if (charArt.has(c.id) && !c.imageRef) { c.image = `assets/chars/${c.id}.webp`; c.imageAi = true; }
  // who wears each hairstyle (characters), for detail pages
  d.wearers = new Map();
  for (const c of [...d.anime, ...d.icons]) {
    for (const hid of c.hairstyles || []) {
      if (!d.wearers.has(hid)) d.wearers.set(hid, []);
      d.wearers.get(hid).push(c);
    }
  }
  return d;
}

/** Display label for any taste/profile vocabulary id, from taste.json labels. */
export function label(group, id) {
  const l = data?.taste?.labels?.[group]?.[id];
  if (l) return l;
  return String(id ?? '').replace(/-/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
}
export function hint(group, id) { return data?.taste?.hints?.[group]?.[id] || ''; }

export function hairName(id) { return data?.hairById.get(id)?.name || label('hair', id); }
export function colorName(id) { return data?.colorById.get(id)?.name || label('color', id); }

/**
 * Picture for a hairstyle, best first: a free real photo (Wikimedia Commons), then a character who wears the cut
 * (their main hairstyle first), then our PixAI illustration. null means the styled text placeholder.
 */
export function hairImage(id) {
  const hs = data?.hairById.get(id);
  if (hs?.image) return hs.image;
  const wearers = (data?.wearers.get(id) || []).filter((c) => c.image);
  const w = wearers.find((c) => c.hairstyles?.[0] === id) || wearers[0];
  if (w) return w.image;
  return data?.hairArt.has(id) ? `assets/hair/${id}.webp` : null;
}
export function fashionImage(id) { return data?.fashionArt.has(id) ? `assets/fashion/${id}.webp` : null; }

export function characterById(kind, id) {
  if (kind === 'anime') return data?.animeById.get(id) || null;
  return data?.iconById.get(id) || null;
}

/** Normalise a character into a scan target. */
export function characterTarget(c) {
  const conf = [1, 0.9, 0.7];
  return {
    kind: c.kind === 'anime' ? 'anime' : 'icon',
    id: c.id,
    name: c.name,
    image: c.image || null,
    hairHex: c.hairHex || null,
    hairstyles: (c.hairstyles || []).slice(0, 3).map((id, i) => ({ id, confidence: conf[i] ?? 0.6 })),
    hairColors: c.hairColor ? [c.hairColor] : [],
  };
}

export function hairstyleTarget(hs) {
  return {
    kind: 'hairstyle',
    id: hs.id,
    name: hs.name,
    image: hairImage(hs.id),
    hairstyles: [{ id: hs.id, confidence: 1 }],
    hairColors: [],
  };
}
