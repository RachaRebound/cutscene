// Tests for the Films page title search (public/js/engine/series-search.js). Run: node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSeries, searchSeries, norm, acronyms, textHit, SERIES_TYPES } from '../public/js/engine/series-search.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8'));
const anime = load('anime.json').map((c) => ({ ...c, kind: 'anime' }));
const icons = load('icons.json').map((c) => ({ ...c, kind: c.kind === 'fictional' ? 'fictional' : 'irl' }));
const list = buildSeries(anime, icons);
const top = (q) => searchSeries(list, q)[0]?.title;

test('norm drops case, spaces and punctuation', () => {
  assert.equal(norm('Re:Zero'), 'rezero');
  assert.equal(norm('K-On!'), 'kon');
  assert.equal(norm('  Pokémon  '), 'pokemon');
});

test('acronyms', () => {
  assert.ok(acronyms('Attack on Titan').includes('aot'));
  assert.ok(acronyms('Sword Art Online').includes('sao'));
  assert.ok(acronyms('Mob Psycho 100').includes('mp100'));
});

test('easy spellings, acronyms, nicknames and typos find the right title', () => {
  const cases = {
    rezero: 'Re:Zero', kon: 'K-On!', aot: 'Attack on Titan', AOT: 'Attack on Titan', sao: 'Sword Art Online',
    jjk: 'Jujutsu Kaisen', hxh: 'Hunter x Hunter', opm: 'One-Punch Man', jojo: "JoJo's Bizarre Adventure",
    'gta sa': 'Grand Theft Auto: San Andreas', naurto: 'Naruto', bleech: 'Bleach', '7ds': 'The Seven Deadly Sins',
  };
  for (const [q, want] of Object.entries(cases)) assert.equal(top(q), want, `"${q}"`);
});

test('every anime series is listed, and actors are listed under their films', () => {
  for (const s of new Set(anime.map((c) => c.series))) assert.ok(list.some((x) => x.title === s), s);
  const fc = list.find((s) => s.title === 'Fight Club');
  assert.ok(fc && fc.chars.some((c) => c.id === 'brad-pitt'));
});

test('an empty query lists everything, biggest cast first', () => {
  const all = searchSeries(list, '');
  assert.equal(all.length, list.length);
  assert.ok(all[0].chars.length >= all[all.length - 1].chars.length);
});

test('nonsense finds nothing', () => {
  assert.equal(searchSeries(list, 'zzqqxx').length, 0);
});

test('game short forms', () => {
  assert.equal(top('genshin'), 'Genshin Impact');
  assert.equal(top('hsr'), 'Honkai: Star Rail');
  assert.equal(top('rov'), 'Arena of Valor');
  assert.equal(top('zzz'), 'Zenless Zone Zero');
  assert.equal(top('yakuza'), 'Like a Dragon');
});

test('every title has a known type', () => {
  for (const s of list) assert.ok(['Anime', ...SERIES_TYPES].includes(s.type), `${s.title}: ${s.type}`);
  assert.equal(list.find((s) => s.title === 'Arcane')?.type, 'Series');
  assert.equal(list.find((s) => s.title === 'Fight Club')?.type, 'Movie');
  assert.equal(list.find((s) => s.title === 'Arena of Valor')?.type, 'Game');
});

test('textHit ignores case, spaces and punctuation', () => {
  assert.ok(textHit('Satoru Gojo', 'gojo'));
  assert.ok(textHit('Long Pixie', 'longpixie'));
  assert.ok(!textHit('Satoru Gojo', ''));
});
