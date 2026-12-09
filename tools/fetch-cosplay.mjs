#!/usr/bin/env node
// tools/fetch-cosplay.mjs: finds free-licensed cosplay photos (Wikimedia Commons) for fictional characters in
// public/data/icons.json that have no image. Official art of these characters is copyrighted; cosplay photos on
// Commons are freely licensed and show the same hairstyle.
//
// Usage (from the project root):
//   node tools/fetch-cosplay.mjs            search, write candidates to tools/out/cosplay.json (changes nothing)
//   node tools/fetch-cosplay.mjs --apply    copy tools/out/cosplay.json (minus ids in tools/seeds/cosplay-reject.json)
//                                           into icons.json as image + imageCredit
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = resolve(ROOT, 'public/data/icons.json');
const OUT = resolve(ROOT, 'tools/out/cosplay.json');
const REJECT = resolve(ROOT, 'tools/seeds/cosplay-reject.json');
const UA = 'CutsceneStudentProject/1.0 (educational, non-commercial)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const strip = (s) => String(s || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

const icons = JSON.parse(readFileSync(FILE, 'utf8'));

if (process.argv.includes('--apply')) {
  const picks = JSON.parse(readFileSync(OUT, 'utf8'));
  const reject = existsSync(REJECT) ? new Set(JSON.parse(readFileSync(REJECT, 'utf8'))) : new Set();
  let n = 0;
  for (const c of icons) {
    const f = picks[c.id];
    if (!c.image && f && !reject.has(c.id)) {
      c.image = f.thumb;
      c.imageCredit = { author: f.author, license: f.license, source: f.source, note: 'Cosplay photo' };
      n++;
    }
  }
  writeFileSync(FILE, JSON.stringify(icons, null, 2) + '\n');
  console.log(`icons.json: added ${n} cosplay photos`);
  process.exit(0);
}

async function api(params) {
  const url = 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  for (let i = 0; i < 10; i++) {
    await sleep(1100);
    let res;
    try { res = await fetch(url, { headers: { 'User-Agent': UA } }); } catch { await sleep(15000 * (i + 1)); continue; } // network drop: wait and retry
    if (res.ok) return res.json();
    if (res.status !== 429 && res.status < 500) throw new Error(`${res.status} ${url}`);
    await sleep(5000 * (i + 1));
  }
  throw new Error('gave up: ' + url);
}

const picks = {};
for (const c of icons.filter((x) => !x.image)) {
  const name = c.name.replace(/\s*\(.*?\)\s*/g, ' ').trim();
  const key = name.split(/\s+/).filter((w) => w.length > 2)[0] || name; // e.g. "Lara" must appear in the file name
  const j = await api({ action: 'query', generator: 'search', gsrsearch: `${name} cosplay filetype:bitmap`, gsrnamespace: '6', gsrlimit: '20',
    prop: 'imageinfo', iiprop: 'url|size|extmetadata', iiurlwidth: '500' });
  const list = (j.query?.pages || []).sort((a, b) => (a.index || 0) - (b.index || 0)).map((p) => {
    const ii = p.imageinfo?.[0] || {}, m = ii.extmetadata || {};
    return { title: p.title, thumb: ii.thumburl, w: ii.width, h: ii.height, source: ii.descriptionurl,
      author: strip(m.Artist?.value).slice(0, 120) || 'Unknown', license: strip(m.LicenseShortName?.value) || 'See source' };
  }).filter((f) => f.thumb?.startsWith('https://upload.wikimedia.org/wikipedia/commons/') && /\.(jpe?g|png)$/i.test(f.title)
    && f.h >= f.w * 0.6 && f.w >= 400 && new RegExp(key, 'i').test(f.title) && !/non-free|fair use/i.test(f.license));
  if (list[0]) picks[c.id] = list[0];
  console.log(`${c.id.padEnd(26)} ${list[0] ? list[0].title + '  [' + list[0].license + ']' : '-'}`);
}
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(picks, null, 1));
console.log(`\n${Object.keys(picks).length} candidates (review, then --apply)`);
