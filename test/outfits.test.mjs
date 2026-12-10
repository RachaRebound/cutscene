import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const chars = [...read('public/data/anime.json'), ...read('public/data/icons.json').filter((c) => c.kind === 'fictional')];
const ids = new Set(chars.map((c) => c.id));

test('every outfit line belongs to a character and says something', () => {
  for (const [id, text] of Object.entries(read('public/data/outfits.json'))) {
    assert.ok(ids.has(id), `outfits.json: unknown character ${id}`);
    assert.ok(typeof text === 'string' && text.length > 8, `outfits.json: empty line for ${id}`);
  }
});

test('every outfit picture is a real file of a known character, credited to its wiki page', () => {
  for (const [id, e] of Object.entries(read('public/assets/outfit/manifest.json'))) {
    assert.ok(ids.has(id), `outfit manifest: unknown character ${id}`);
    assert.ok(existsSync(new URL(`../public/assets/outfit/${e.file}`, import.meta.url)), `outfit manifest: missing file ${e.file}`);
    assert.match(e.page, /^https:\/\/[a-z0-9-]+\.fandom\.com\/wiki\//);
  }
});
