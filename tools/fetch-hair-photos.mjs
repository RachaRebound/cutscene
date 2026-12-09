#!/usr/bin/env node
// tools/fetch-hair-photos.mjs: adds free-licensed example photos to public/data/hairstyles.json.
//
// Source: Wikimedia Commons, which only hosts freely licensed files. For each hairstyle it looks in the Commons
// category for the style's name or aka names (e.g. "Category:Buzz cut"), then falls back to a Commons file search
// "<name> hairstyle". Author and license come from Commons metadata and go into `imageCredit`, like icons.json.
// Styles listed in tools/seeds/hair-photo-reject.json (ids reviewed and found wrong) are skipped.
//
// Usage (from the project root):
//   node tools/fetch-hair-photos.mjs --dry      print picks and write tools/out/hair-photos.json, change nothing
//   node tools/fetch-hair-photos.mjs --apply    write tools/out/hair-photos.json (minus rejects) into hairstyles.json
// Zero dependencies (Node 18+). Polite: one request per ~1.1 s, descriptive User-Agent, back-off on 429/5xx.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = resolve(ROOT, 'public/data/hairstyles.json');
const REJECT_FILE = resolve(ROOT, 'tools/seeds/hair-photo-reject.json');
const OUT = resolve(ROOT, 'tools/out/hair-photos.json');
const UA = 'CutsceneStudentProject/1.0 (educational, non-commercial)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const styles = JSON.parse(readFileSync(FILE, 'utf8'));
const reject = existsSync(REJECT_FILE) ? new Set(JSON.parse(readFileSync(REJECT_FILE, 'utf8'))) : new Set();

if (process.argv.includes('--apply')) {
  const picks = JSON.parse(readFileSync(OUT, 'utf8'));
  let n = 0;
  for (const s of styles) {
    const f = !reject.has(s.id) && picks[s.id];
    if (f) { s.image = f.thumb; s.imageCredit = { author: f.author, license: f.license, source: f.source }; n++; }
    else { delete s.image; delete s.imageCredit; }
  }
  writeFileSync(FILE, JSON.stringify(styles, null, 2) + '\n');
  console.log(`hairstyles.json: ${n} photos`);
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

const strip = (html) => String(html || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const IMG = /\.(jpe?g|png|webp)$/i;
const BAD_NAME = /logo|icon|diagram|drawing|illustration|map|chart|statue|sculpture|painting|coin|stamp|poster|doll|mannequin|cartoon|sketch/i;

async function files(params) {
  const j = await api({ ...params, prop: 'imageinfo', iiprop: 'url|size|extmetadata', iiurlwidth: '500' });
  return (j.query?.pages || [])
    .filter((p) => IMG.test(p.title) && !BAD_NAME.test(p.title) && p.imageinfo?.[0])
    .map((p) => {
      const ii = p.imageinfo[0], m = ii.extmetadata || {};
      return {
        title: p.title, thumb: ii.thumburl, w: ii.width, h: ii.height, source: ii.descriptionurl,
        author: strip(m.Artist?.value).slice(0, 120) || 'Unknown',
        license: strip(m.LicenseShortName?.value) || 'See source',
      };
    })
    // photos of people: at least 400px wide, not panoramas
    .filter((f) => f.w >= 400 && f.h >= f.w * 0.8 && f.thumb?.startsWith('https://upload.wikimedia.org/wikipedia/commons/') && !/non-free|fair use/i.test(f.license));
}

const used = new Set();
const picks = {};
for (const s of styles) {
  if (reject.has(s.id)) continue;
  const names = [...new Set([s.name, ...(s.aka || [])].map((t) => t.replace(/\s*\(.*?\)\s*/g, ' ').trim()))]
    .map((t) => t[0].toUpperCase() + t.slice(1).toLowerCase());
  let found = null;
  for (const n of names.slice(0, 3)) {
    for (const cat of [n, n + 's', n + ' (hairstyle)']) {
      const list = await files({ action: 'query', generator: 'categorymembers', gcmtitle: 'Category:' + cat, gcmtype: 'file', gcmlimit: '15' });
      found = list.find((f) => !used.has(f.title));
      if (found) break;
    }
    if (found) break;
  }
  if (!found) {
    const list = await files({ action: 'query', generator: 'search', gsrsearch: `${s.name} hairstyle filetype:bitmap`, gsrnamespace: '6', gsrlimit: '8' });
    found = list.find((f) => !used.has(f.title) && new RegExp(s.name.split(/\s+/)[0], 'i').test(f.title));
  }
  if (found) { used.add(found.title); picks[s.id] = found; }
  console.log(`${s.id.padEnd(26)} ${found ? found.title + '  [' + found.license + ']' : '-'}`);
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(picks, null, 1));
console.log(`\n${Object.keys(picks).length} of ${styles.length} hairstyles have a candidate photo (review, then --apply)`);
