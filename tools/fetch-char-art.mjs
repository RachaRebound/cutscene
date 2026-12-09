#!/usr/bin/env node
// tools/fetch-char-art.mjs: downloads the lead image (official art) of each fictional character in icons.json that has
// no image yet, from its English Wikipedia article, into private/characters/<id>.<ext>. These images are usually
// non-free (fair use), so private/ is git-ignored: they are for local use only and are NOT published.
// Writes private/characters/sources.json (id -> article + file URL).
// Usage (from the project root): node tools/fetch-char-art.mjs
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'private/characters');
const UA = 'CutsceneStudentProject/1.0 (educational, non-commercial)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, json = true) {
  for (let i = 0; i < 8; i++) {
    await sleep(1100);
    let res;
    try { res = await fetch(url, { headers: { 'User-Agent': UA } }); } catch { await sleep(10000 * (i + 1)); continue; }
    if (res.ok) return json ? res.json() : Buffer.from(await res.arrayBuffer());
    if (res.status === 404) return null;
    await sleep(5000 * (i + 1));
  }
  return null;
}

const icons = JSON.parse(readFileSync(resolve(ROOT, 'public/data/icons.json'), 'utf8'));
const seed = new Map(JSON.parse(readFileSync(resolve(ROOT, 'tools/seeds/icons-seed.json'), 'utf8')).map((s) => [s.id, s.wiki]));
mkdirSync(OUT, { recursive: true });
const srcFile = resolve(OUT, 'sources.json');
const sources = existsSync(srcFile) ? JSON.parse(readFileSync(srcFile, 'utf8')) : {};

for (const c of icons.filter((x) => !x.image && x.kind === 'fictional')) {
  if (sources[c.id]) { console.log(`${c.id.padEnd(26)} (already have)`); continue; }
  const title = seed.get(c.id);
  const s = title && await get('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(title.replace(/ /g, '_')));
  const img = s?.originalimage?.source || s?.thumbnail?.source;
  if (!img) { console.log(`${c.id.padEnd(26)} -`); continue; }
  const buf = await get(img, false);
  if (!buf) { console.log(`${c.id.padEnd(26)} download failed`); continue; }
  const ext = (extname(new URL(img).pathname) || '.jpg').toLowerCase();
  writeFileSync(resolve(OUT, c.id + ext), buf);
  sources[c.id] = { file: c.id + ext, image: img, article: s.content_urls?.desktop?.page };
  writeFileSync(srcFile, JSON.stringify(sources, null, 1));
  console.log(`${c.id.padEnd(26)} ${c.id + ext}  (${Math.round(buf.length / 1024)} KB)`);
}
console.log(`\n${Object.keys(sources).length} images in private/characters`);
