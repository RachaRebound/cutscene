#!/usr/bin/env node
// tools/fetch-fandom.mjs: official reference art from Fandom wikis for fictional characters that have no free photo.
// For each entry in tools/seeds/fandom-seed.json ({ id, wiki, title }) it asks that wiki's MediaWiki API for the page's
// lead image at 500 px, saves it to public/assets/ref/<id>.<ext>, and writes public/assets/ref/manifest.json:
//   { "<id>": { "file": "<id>.png", "wiki": "GTA Wiki", "page": "https://gta.fandom.com/wiki/Carl_Johnson" } }
// The site shows these with a credit link back to the wiki page. Images belong to their publishers.
//   node tools/fetch-fandom.mjs [--only a,b]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'public/assets/ref');
const MANIFEST = resolve(OUT, 'manifest.json');
const UA = 'cutscene-data-tool/1.0 (fan site data script)';
const args = process.argv.slice(2);
const only = new Set((args[args.indexOf('--only') + 1] || '').split(',').filter((s) => args.includes('--only') && s));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, json = true) {
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (res.status === 429) { await sleep(3000 * (i + 1)); continue; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return json ? res.json() : Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (i === 3) throw e;
      await sleep(1500);
    }
  }
  throw new Error('rate limited');
}

const seed = JSON.parse(readFileSync(resolve(ROOT, 'tools/seeds/fandom-seed.json'), 'utf8'));
mkdirSync(OUT, { recursive: true });
const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {};
for (const { id, wiki, title, wikiName, file: pinned } of seed) {
  if (only.size && !only.has(id)) continue;
  const api = `https://${wiki}.fandom.com/api.php?` + new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', prop: 'pageimages', piprop: 'thumbnail|name', pithumbsize: '500', redirects: '1', titles: title,
  });
  try {
    const page = (await get(api)).query?.pages?.[0];
    let src = page?.thumbnail?.source;
    if (pinned) {
      // a seed may pin one picture from the page (e.g. a particular outfit) instead of the lead image
      const info = await get(`https://${wiki}.fandom.com/api.php?` + new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', prop: 'imageinfo', iiprop: 'url', iiurlwidth: '500', titles: `File:${pinned}` }));
      src = info.query?.pages?.[0]?.imageinfo?.[0]?.thumburl || src;
    }
    if (!src) { console.log(`· ${id}: no lead image on ${wiki} "${title}"${page?.missing ? ' (page missing)' : ''}`); continue; }
    const buf = await get(src, false);
    const ext = (src.match(/\.(png|jpe?g|webp|gif)/i)?.[1] || 'png').toLowerCase().replace('jpeg', 'jpg');
    const file = `${id}.${ext}`;
    writeFileSync(resolve(OUT, file), buf);
    manifest[id] = { file, wiki: wikiName || `${wiki} wiki`, page: `https://${wiki}.fandom.com/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}` };
    console.log(`✓ ${id}: ${page.title} (${Math.round(buf.length / 1024)} KB)`);
  } catch (e) {
    console.log(`✗ ${id}: ${e.message}`);
  }
  await sleep(800);
}
writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
console.log(`manifest: ${Object.keys(manifest).length} images`);
