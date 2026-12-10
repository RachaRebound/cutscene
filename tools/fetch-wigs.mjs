#!/usr/bin/env node
// Collect real cosplay-wig listings for each fictional character from shop search pages (Amazon, AliExpress),
// so the Wigs page can show photo previews from more than one shop. Nothing is made up: every listing is a
// search result whose title names the character, with the shop's own link and photo.
//
//   node tools/fetch-wigs.mjs                 all anime + fictional icons (resumes from the cache)
//   node tools/fetch-wigs.mjs --only gojo,makima
//   node tools/fetch-wigs.mjs --limit 50 --fresh
//
// Output: public/data/wig-listings.json  { "<character id>": [{ t, shop, url, img }] }
// Cache:  tools/cache/wigs/<id>.json (one per character, so a stopped run picks up where it left off; a shop that
//         refused is listed in "missing" and asked again on the next run)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'tools/cache/wigs');
const OUT = path.join(ROOT, 'public/data/wig-listings.json');
const PER_SHOP = 4;
const DELAY = 12000; // the shops refuse quick runs (AliExpress after ~15 searches, Amazon after ~60)
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const only = opt('--only')?.split(',');
const limit = Number(opt('--limit')) || Infinity;
const fresh = args.includes('--fresh');

const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = (s) => norm(s).split(/[^a-z0-9]+/).filter(Boolean);
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

const STOP = new Set(['the', 'of', 'von', 'van', 'de', 'la', 'le', 'and', 'from', 'man', 'girl', 'boy', 'kun', 'chan', 'san']);
// names that are also everyday words: these also need the title in the listing
const COMMON = new Set(['power', 'ban', 'ten', 'king', 'queen', 'rose', 'star', 'red', 'blue', 'gray', 'grey', 'black', 'white', 'king', 'lucky', 'angel', 'bell', 'gold', 'silver', 'nana', 'ash', 'may', 'joy', 'faith', 'hope', 'summer', 'max', 'jack', 'rock', 'storm', 'raven', 'mercy', 'tracer', 'ruby', 'echo', 'kiss', 'luna', 'lily', 'iris', 'jade', 'amber', 'zero', 'one', 'two', 'three', 'bang', 'bangs', 'long', 'short', 'wig', 'hair', 'boss', 'doctor', 'nurse', 'mister', 'miss', 'lady', 'lord', 'prince', 'princess', 'captain', 'young', 'little', 'big']);

/** Does a listing title name this character? Needs a name word; short or common single names also need the title. */
function matches(c, title) {
  const t = new Set(words(title));
  const name = words(c.name).filter((w) => w.length >= 3 && !STOP.has(w));
  const hit = name.filter((w) => t.has(w));
  if (!hit.length) return false;
  // a surname several characters share (Ackerman, Uchiha) does not count on its own
  const strong = hit.some((w) => w.length >= 4 && !COMMON.has(w) && (SHARED.get(w) || 0) < 2) || hit.length >= 2;
  if (hit.length === name.length && name.length > 1) return true; // the full name
  if (strong && name.length > 1) return true;
  const where = c.series || String(c.knownFor || '').replace(/\([^)]*\)/g, '');
  const series = words(where).filter((w) => w.length >= 4 && !STOP.has(w));
  // a one-word name: needs the title too, unless it is long and not an everyday word ("Makima", "Denji")
  return series.some((w) => t.has(w)) || (strong && name[0].length >= 5);
}

async function get(url, cookie) {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Accept: 'text/html', ...(cookie ? { Cookie: cookie } : {}) } });
      if (res.ok) return await res.text();
      console.log(`  ! HTTP ${res.status} ${url.slice(0, 80)}`);
    } catch (e) { console.log(`  ! ${e.message}`); }
    await sleep(8000 * (i + 1));
  }
  return '';
}

async function amazon(c) {
  const html = await get(`https://www.amazon.com/s?k=${encodeURIComponent(`${c.name} cosplay wig`)}`);
  const out = [];
  for (const b of html.split('data-component-type="s-search-result"').slice(1)) {
    const asin = b.match(/data-asin="(B[0-9A-Z]{9})"/)?.[1] || html.slice(0, 0);
    const title = decode((b.match(/<h2[^>]*aria-label="([^"]+)"/) || b.match(/<h2[^>]*>[\s\S]*?<span[^>]*>([^<]+)<\/span>/) || [])[1] || '');
    const img = (b.match(/class="s-image"[^>]*src="([^"]+)"/) || b.match(/src="([^"]+)"[^>]*class="s-image"/) || [])[1];
    const id = asin || b.match(/\/dp\/(B[0-9A-Z]{9})/)?.[1];
    if (!id || !title || !img || /^Sponsored/i.test(title)) continue;
    if (!/\bwigs?\b/i.test(title) || !matches(c, title)) continue;
    if (out.some((o) => o.url.endsWith(id) || o.t.slice(0, 40) === title.slice(0, 40))) continue;
    out.push({ t: title.replace(/^Sponsored Ad - /, '').slice(0, 120), shop: 'Amazon', url: `https://www.amazon.com/dp/${id}`, img });
    if (out.length >= PER_SHOP) break;
  }
  return { out, ok: html.includes('s-search-result') || html.includes('s-result-list') };
}

async function aliexpress(c) {
  const slug = words(`${c.name} cosplay wig`).join('-');
  const html = await get(`https://www.aliexpress.com/w/wholesale-${slug}.html`, 'aep_usuc_f=site=glo&c_tp=USD&region=US&b_locale=en_US');
  const out = [];
  const re = /"productId":"(\d+)"[\s\S]{0,400}?"imgUrl":"([^"]+)"[\s\S]{0,300}?"displayTitle":"([^"]+)"/g;
  for (const m of html.matchAll(re)) {
    const [, id, img, raw] = m;
    const title = raw.replace(/\\u0026/g, '&').replace(/\\"/g, '"');
    if (!/\bwigs?\b/i.test(title) || !matches(c, title)) continue;
    if (out.some((o) => o.url.includes(id) || o.t.slice(0, 40) === title.slice(0, 40))) continue;
    out.push({ t: title.slice(0, 120), shop: 'AliExpress', url: `https://www.aliexpress.com/item/${id}.html`, img: `https:${img.replace(/^https?:/, '')}_350x350.jpg` });
    if (out.length >= PER_SHOP) break;
  }
  return { out, ok: html.includes('"itemList"') && !/punish|x5sec/.test(html.slice(0, 5000)) };
}

const anime = read('public/data/anime.json');
const icons = read('public/data/icons.json').filter((c) => c.kind === 'fictional');
let chars = [...anime, ...icons];
const SHARED = new Map();
for (const c of chars) for (const w of new Set(words(c.name))) SHARED.set(w, (SHARED.get(w) || 0) + 1);
if (only) chars = chars.filter((c) => only.some((o) => c.id === o || c.id.startsWith(o)));
fs.mkdirSync(CACHE, { recursive: true });

let done = 0; let blocked = 0;
const SHOPS = { Amazon: amazon, AliExpress: aliexpress };
const skip = new Set(); // a shop that keeps refusing sits out the rest of this run
for (const c of chars) {
  if (done >= limit) break;
  const file = path.join(CACHE, `${c.id}.json`);
  const old = !fresh && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  // a cached character is done, unless a shop refused last time (then only that shop is asked again)
  const want = old ? (old.missing || []).filter((n) => !skip.has(n)) : Object.keys(SHOPS).filter((n) => !skip.has(n));
  if (!want.length) continue;
  const got = {}; const missing = [...(old?.missing || []).filter((n) => !want.includes(n)), ...(old ? [] : [...skip])];
  for (const name of want) {
    const r = await SHOPS[name](c);
    if (r.ok) got[name] = r.out; else missing.push(name);
  }
  const refused = want.filter((n) => !got[n]);
  if (refused.length === want.length) {
    blocked++;
    console.log(`✗ ${c.id}: ${refused.join(' and ')} refused (${blocked} in a row)`);
    if (blocked >= 3) {
      for (const n of refused) skip.add(n);
      console.log(`  ${refused.join(' and ')} sits out the rest of this run`);
      blocked = 0;
      if (skip.size === Object.keys(SHOPS).length) { console.log('Stopping: every shop is refusing. Run again later; it resumes.'); break; }
    }
    await sleep(60000);
    continue;
  }
  blocked = 0;
  const list = [...(old?.list || []).filter((w) => !got[w.shop]), ...Object.values(got).flat()];
  fs.writeFileSync(file, JSON.stringify({ checked: new Date().toISOString().slice(0, 10), list, ...(missing.length ? { missing } : {}) }));
  console.log(`✓ ${c.id}: ${Object.entries(got).map(([n, l]) => `${l.length} ${n}`).join(', ')}${missing.length ? ` (later: ${missing.join(', ')})` : ''}`);
  done++;
  if (done % 20 === 0) writeOut(); // so a long run can be published part-way
  await sleep(DELAY);
}

// Build the output from the whole cache (every character fetched so far).
function writeOut() {
  const ids = new Set([...anime, ...icons].map((c) => c.id));
  const all = {};
  for (const f of fs.readdirSync(CACHE)) {
    const id = f.replace(/\.json$/, '');
    if (!ids.has(id)) continue;
    const { list } = JSON.parse(fs.readFileSync(path.join(CACHE, f), 'utf8'));
    if (list.length) all[id] = list;
  }
  fs.writeFileSync(OUT, JSON.stringify(all));
  console.log(`\nWrote ${Object.keys(all).length} characters, ${Object.values(all).flat().length} listings to ${path.relative(ROOT, OUT)}`);
}
writeOut();
