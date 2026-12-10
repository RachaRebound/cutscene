#!/usr/bin/env node
// tools/build-outfits.mjs: merges the hand-written outfit lines in tools/seeds/outfits/*.json ({ "<character id>": "..." })
// into public/data/outfits.json, which the character details show under "Outfit".
// Reports lines for ids that no longer exist, ids written twice, and characters still without a line.
//   node tools/build-outfits.mjs
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(resolve(ROOT, p), 'utf8'));
const chars = [...read('public/data/anime.json'), ...read('public/data/icons.json').filter((c) => c.kind === 'fictional')];
const ids = new Set(chars.map((c) => c.id));
const out = {};
const problems = [];
for (const f of readdirSync(resolve(ROOT, 'tools/seeds/outfits')).filter((f) => f.endsWith('.json')).sort()) {
  for (const [id, text] of Object.entries(read(`tools/seeds/outfits/${f}`))) {
    if (!ids.has(id)) problems.push(`${f}: no character "${id}"`);
    else if (out[id]) problems.push(`${f}: "${id}" already has a line`);
    else out[id] = text.trim();
  }
}
const missing = chars.filter((c) => !out[c.id]).map((c) => c.id);
writeFileSync(resolve(ROOT, 'public/data/outfits.json'), JSON.stringify(Object.fromEntries(Object.entries(out).sort()), null, 1) + '\n');
console.log(`outfits.json: ${Object.keys(out).length} of ${chars.length} characters`);
for (const p of problems) console.log(`  ! ${p}`);
if (missing.length) console.log(`  still without a line (${missing.length}): ${missing.join(' ')}`);
