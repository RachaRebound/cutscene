#!/usr/bin/env node
// tools/fetch-outfits.mjs: full-body official art showing each character's outfit.
// Game and other fictional characters: the lead image of their page in tools/seeds/fandom-seed.json (never the pinned
// headshot). Anime characters: their series' fandom wiki (tools/seeds/outfit-wikis.json), found by searching the name.
// Saves public/assets/outfit/<id>.<ext> and public/assets/outfit/manifest.json:
//   { "<id>": { "file": "<id>.webp", "wiki": "Umamusume Wiki", "page": "https://umamusume.fandom.com/wiki/Believe" } }
// A stopped run resumes (characters already in the manifest are skipped unless --fresh).
//   node tools/fetch-outfits.mjs [--only a,b] [--fresh] [--workers n]   (Fandom throttles more than ~2 at a time)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'public/assets/outfit');
const MANIFEST = resolve(OUT, 'manifest.json');
const UA = 'cutscene-data-tool/1.0 (fan site data script)';
const args = process.argv.slice(2);
const only = new Set((args[args.indexOf('--only') + 1] || '').split(',').filter((s) => args.includes('--only') && s));
const fresh = args.includes('--fresh');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (p) => JSON.parse(readFileSync(resolve(ROOT, p), 'utf8'));

async function get(url, json = true) {
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (res.status === 429) { await sleep(3000 * (i + 1)); continue; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return json ? res.json() : { buf: Buffer.from(await res.arrayBuffer()), type: res.headers.get('content-type') || '' };
    } catch (e) {
      if (i === 3) throw e;
      await sleep(1500);
    }
  }
  throw new Error('rate limited');
}
const api = (wiki, params) => get(`https://${wiki}.fandom.com/api.php?` + new URLSearchParams({ format: 'json', formatversion: '2', ...params }));

const words = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 1);
// a page found by search counts only if its title holds one of the name's words and nothing marks it as not a person page
async function findPage(wiki, name) {
  const tries = [name, name.split(' ').reverse().join(' ')];
  const want = new Set(words(name));
  for (const q of [...new Set(tries)]) {
    const [, titles] = await api(wiki, { action: 'opensearch', search: q, limit: '6', namespace: '0' });
    const hit = (titles || []).find((t) => !/\b(gallery|episode|chapter|volume|relationships|abilities|image|history|quotes|\/)/i.test(t) && words(t).some((w) => want.has(w)));
    if (hit) return hit;
  }
  return null;
}

// Some wikis' lead image is a wide scene; these give a full-body render instead (first file that exists wins).
const WIKI_FILES = {
  'honkai-star-rail': (t) => [`Character ${t} Game.png`, `Character ${t} Portrait.png`],
  bluearchive: (t) => [`${t.split(" ").pop()} Portrait.png`, `${t} Portrait.png`], // files use the given name; the lead image is often a bust or a gag picture
  arenaofvalor: (t) => [`${t} Splash Art.jpg`],
};
const ID_FILES = { 'lumine-genshin': ['Character Lumine Game Unaligned.png'] }; // the Traveler page shows Aether
async function fileUrl(wiki, name) {
  const info = await api(wiki, { action: 'query', prop: 'imageinfo', iiprop: 'url', iiurlwidth: '600', titles: `File:${name}` });
  const i = info.query?.pages?.[0]?.imageinfo?.[0];
  return i ? i.thumburl || i.url : null;
}

const seed = read('tools/seeds/fandom-seed.json');
const wikiOf = read('tools/seeds/outfit-wikis.json');
const anime = read('public/data/anime.json');
const jobs = [
  ...seed.map(({ id, wiki, title, wikiName, file }) => ({ id, wiki, title, wikiName, pinned: file })),
  ...anime.filter((c) => wikiOf[c.series] && !seed.some((s) => s.id === c.id)).map((c) => ({ id: c.id, wiki: wikiOf[c.series], name: c.name })),
];
mkdirSync(OUT, { recursive: true });
const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {};
let n = 0;
async function run(job) {
  try {
    const title = job.title || (await findPage(job.wiki, job.name));
    if (!title) { console.log(`· ${job.id}: no page found on ${job.wiki}`); return; }
    const page = (await api(job.wiki, { action: 'query', prop: 'pageimages', piprop: 'thumbnail', pithumbsize: '600', redirects: '1', titles: title })).query?.pages?.[0];
    let src = null;
    for (const f of ID_FILES[job.id] || WIKI_FILES[job.wiki]?.(title) || []) if ((src = await fileUrl(job.wiki, f))) break;
    src ||= page?.thumbnail?.source;
    if (!src && job.pinned) src = await fileUrl(job.wiki, job.pinned); // no lead image: the picture the card uses
    if (!src) { console.log(`· ${job.id}: no lead image on ${job.wiki} "${title}"`); return; }
    const { buf, type } = await get(src, false);
    const ext = type.includes('webp') ? 'webp' : type.includes('png') ? 'png' : type.includes('gif') ? 'gif' : 'jpg';
    const file = `${job.id}.${ext}`;
    writeFileSync(resolve(OUT, file), buf);
    const site = job.wikiName || (sites[job.wiki] ||= (await api(job.wiki, { action: 'query', meta: 'siteinfo' })).query.general.sitename);
    manifest[job.id] = { file, wiki: site, page: `https://${job.wiki}.fandom.com/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}` };
    console.log(`✓ ${job.id}: ${page.title} (${Math.round(buf.length / 1024)} KB)`);
    if (++n % 25 === 0) writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  } catch (e) {
    console.log(`✗ ${job.id}: ${e.message}`);
    if (/rate limited|429/.test(e.message)) await sleep(60000); // Fandom is throttling: back off
  }
}
const sites = {};
// files already on disk from a stopped run count as done (the manifest is only saved every 25)
for (const job of jobs) {
  if (manifest[job.id] || fresh) continue;
  const f = ['webp', 'png', 'jpg', 'gif'].map((e) => `${job.id}.${e}`).find((x) => existsSync(resolve(OUT, x)));
  const seedJob = job.title && f;
  if (seedJob) manifest[job.id] = { file: f, wiki: job.wikiName || `${job.wiki} wiki`, page: `https://${job.wiki}.fandom.com/wiki/${encodeURIComponent(job.title.replace(/ /g, '_'))}` };
}
const queue = jobs.filter((job) => (only.size ? only.has(job.id) : fresh || !manifest[job.id]));
// a few at a time, each worker pausing between its requests
const workers = Number(args[args.indexOf('--workers') + 1]) || 1;
await Promise.all(Array.from({ length: args.includes('--workers') ? workers : 1 }, async () => {
  for (let job; (job = queue.shift());) { await run(job); await sleep(800); }
}));
writeFileSync(MANIFEST, JSON.stringify(Object.fromEntries(Object.entries(manifest).sort()), null, 2) + '\n');
console.log(`manifest: ${Object.keys(manifest).length} outfits`);
