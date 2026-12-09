// Tests for the CUTSCENE recommendation engine (public/js/engine/*). Run: node --test test/engine.test.mjs
// Unit tests use small inline fixtures and always run. The integration block loads public/data/*.json and skips
// (with a note) any check whose data file is missing.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  recommend, scoreHairstyles, scoreColors, scoreFashion, scoreCharacters, buildVibeVector, matchPercent,
  normalizeProfile, isNaturalColor, techniqueFor, DEFAULT_LIMITS, VIBES,
} from '../public/js/engine/recommend.js';
import {
  FAMILIES, familyOf, hairstyleSimilarity, CANONICAL_IDS, canonicalLength, familyName, areRelatedFamilies,
} from '../public/js/engine/families.js';
import { FACE_SHAPES, faceShapeGuide, outlinePath } from '../public/js/engine/faceshapes.js';
import { stylistNotes, buildSummary, joinList, withArticle, TECHNIQUES } from '../public/js/engine/text.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FACE_SHAPE_IDS = ['oval', 'round', 'square', 'heart', 'diamond', 'oblong', 'triangle'];
const FAMILY_IDS = ['fade', 'crop', 'k-style', 'flow', 'mullet-shag', 'bob', 'pixie', 'layers', 'bangs', 'ponytail',
  'bun', 'braid', 'curl', 'textured-protective', 'retro', 'punk', 'anime-special'];

// ------------------------------------------------------------------------------------------------------------------
// Fixtures

const ALL_SHAPES = (o) => ({ oval: 4, round: 3, square: 3, heart: 3, diamond: 3, oblong: 3, triangle: 3, ...o });
const hs = (id, name, length, presentation, textures, faceShapes, vibes, maintenance, daring, extra = {}) => ({
  id, name, length, presentation, textures, faceShapes: ALL_SHAPES(faceShapes), vibes, maintenance, daring,
  thickness: ['medium', 'thick'], bestColors: ['jet-black', 'chestnut'], fashion: ['streetwear'],
  description: `${name} fixture.`, whyItWorks: `${name} suits balanced faces.`,
  barberTalk: `Ask for the ${name.toLowerCase()}. Keep the rest tidy.`, ...extra,
});
const col = (id, name, family, undertones, bleach, maintenance, daring, vibes, hex) => ({
  id, name, hex, family, undertones, skinDepths: { 'very-fair': 2, fair: 3, medium: 3, tan: 3, brown: 2, deep: 2 },
  vibes, bleach, maintenance, daring, description: `${name} fixture shade.`, tip: 'Fixture tip.',
});
const U = (cool, neutral, warm, olive) => ({ cool, neutral, warm, olive });

function fixture() {
  return {
    hairstyles: [
      hs('wolf-cut', 'Wolf Cut', 'medium', 'unisex', ['straight', 'wavy', 'curly'], { oval: 5, diamond: 5, round: 4 },
        { edgy: 3, street: 2, artsy: 2, cool: 1 }, 3, 3, { fashion: ['streetwear', 'grunge'] }),
      hs('mullet', 'Modern Mullet', 'medium', 'unisex', ['straight', 'wavy', 'curly'], { oval: 5 },
        { edgy: 3, retro: 2, street: 1 }, 3, 4, { fashion: ['grunge'] }),
      hs('shag', 'Shag Cut', 'medium', 'unisex', ['straight', 'wavy', 'curly'], { oval: 5 }, { retro: 2, artsy: 2, edgy: 1 }, 3, 3),
      hs('taper-fade', 'Taper Fade', 'short', 'masc', ['straight', 'wavy', 'curly', 'coily'], { round: 4, square: 5 },
        { cool: 2, sporty: 2, street: 1 }, 2, 1),
      hs('two-block', 'Two-Block Cut', 'short', 'masc', ['straight', 'wavy'], { round: 5 }, { idol: 3, cool: 2 }, 2, 2),
      hs('crew-cut', 'Crew Cut', 'short', 'masc', ['straight', 'wavy', 'curly', 'coily'], { square: 5 }, { sporty: 3, natural: 2 }, 1, 1),
      hs('bob-cut', 'Classic Bob', 'short', 'fem', ['straight', 'wavy'], { oval: 5, heart: 5 }, { elegant: 2, cute: 2 }, 2, 2),
      hs('hollywood-waves', 'Hollywood Waves', 'long', 'fem', ['straight', 'wavy'], { oval: 5, round: 5, heart: 5 },
        { elegant: 3, retro: 3, romantic: 2 }, 5, 3),
      hs('afro', 'Afro', 'medium', 'unisex', ['curly', 'coily'], { oval: 5, oblong: 5 }, { bold: 3, natural: 2, retro: 2 }, 3, 3),
      hs('waist-length', 'Waist-Length Straight', 'extra-long', 'fem', ['straight'], { oval: 5 }, { elegant: 2, natural: 2 }, 3, 2),
    ],
    colors: [
      col('jet-black', 'Jet Black', 'natural', U(3, 3, 2, 3), 0, 2, 1, { cool: 3, gothic: 2 }, '#141416'),
      col('chestnut', 'Chestnut', 'natural', U(1, 3, 3, 2), 0, 2, 1, { natural: 3, romantic: 1 }, '#6E3F25'),
      col('caramel', 'Caramel', 'warm', U(1, 3, 3, 3), 1, 2, 1, { natural: 3 }, '#A46B3C'),
      col('copper', 'Copper', 'warm', U(1, 2, 3, 2), 2, 4, 3, { bold: 2, artsy: 2 }, '#B6582C'),
      col('silver', 'Silver', 'cool', U(3, 2, 1, 1), 3, 5, 4, { cool: 3, cyber: 2 }, '#BFC1C6'),
      col('snow-white', 'Snow White', 'cool', U(3, 2, 1, 1), 3, 5, 5, { fantasy: 3, cool: 2 }, '#EFEFF2'),
      col('pastel-pink', 'Pastel Pink', 'pastel', U(3, 3, 2, 2), 3, 4, 3, { cute: 3, idol: 2 }, '#F6B9CB'),
      col('electric-blue', 'Electric Blue', 'vivid', U(3, 3, 1, 2), 3, 4, 5, { cyber: 3, bold: 2 }, '#2358D5'),
      col('split-dye', 'Split Dye', 'multi', U(3, 3, 2, 3), 2, 4, 5, { edgy: 3, bold: 2 }, '#9E1B30'),
      col('sunset-ombre', 'Sunset Ombre', 'multi', U(1, 3, 3, 2), 2, 4, 4, { bold: 2, artsy: 2 }, '#EF6D4C'),
    ],
    fashion: [
      { id: 'streetwear', name: 'Streetwear', vibes: { street: 3, cool: 2, bold: 1 }, pieces: ['oversized hoodie', 'cargo pants', 'chunky sneakers'], music: ['hip-hop'] },
      { id: 'grunge', name: 'Grunge', vibes: { edgy: 3, cool: 1, retro: 1 }, pieces: ['plaid flannel shirt', 'band tee'], music: ['rock'] },
      { id: 'old-money', name: 'Old Money', vibes: { elegant: 3, preppy: 2 }, pieces: ['cashmere sweater', 'pleated trousers'], music: ['jazz'] },
    ],
    anime: [
      { id: 'kazutora', name: 'Kazutora', gender: 'male', hairstyles: ['wolf-cut'], hairColor: 'jet-black', hairHex: '#151515', hairNote: 'Shaggy black wolf cut.', vibes: ['edgy', 'cool'], fashion: ['streetwear'] },
      { id: 'gojo', name: 'Satoru Gojo', gender: 'male', hairstyles: ['two-block', 'crew-cut'], hairColor: 'snow-white', hairHex: '#F1F1F4', hairNote: 'Short white hair.', vibes: ['cool', 'bold'], fashion: ['streetwear'] },
      { id: 'bob-girl', name: 'Bob Girl', gender: 'female', hairstyles: ['bob-cut'], hairColor: 'chestnut', hairHex: '#6E3F25', hairNote: 'A neat chestnut bob.', vibes: ['cute'], fashion: ['old-money'] },
      { id: 'shag-kid', name: 'Shag Kid', gender: 'nonbinary', hairstyles: ['shag', 'mullet'], hairColor: 'copper', hairHex: '#B6582C', hairNote: 'Copper shag.', vibes: ['artsy'], fashion: ['grunge'] },
    ],
    icons: [
      { id: 'rocker', name: 'Rocker', gender: 'male', hairstyles: ['mullet', 'shag'], hairColor: 'jet-black', hairHex: '#141416', hairNote: 'Classic rocker mullet.', vibes: ['edgy', 'retro'], fashion: ['grunge'] },
      { id: 'starlet', name: 'Starlet', gender: 'female', hairstyles: ['hollywood-waves'], hairColor: 'chestnut', hairHex: '#6E3F25', hairNote: 'Glossy old-Hollywood waves.', vibes: ['elegant', 'retro'], fashion: ['old-money'] },
      { id: 'athlete', name: 'Athlete', gender: 'male', hairstyles: ['crew-cut', 'taper-fade'], hairColor: 'jet-black', hairHex: '#141416', hairNote: 'Tight crew cut.', vibes: ['sporty'], fashion: ['streetwear'] },
    ],
    taste: {
      favoriteColors: {
        black: { vibes: { cool: 2, gothic: 2, edgy: 1 }, hairColors: ['jet-black'] },
        pink: { vibes: ['cute', 'romantic'], hairColors: ['pastel-pink'] }, // array form
        orange: { vibes: { bold: 2, artsy: 1 }, hairColors: ['copper', 'sunset-ombre'] },
      },
      music: { rock: { vibes: { edgy: 3, cool: 1 } }, 'hip-hop': ['street', 'bold'], jazz: { elegant: 3, retro: 2 } }, // bare forms
      animeGenres: { shonen: { vibes: { bold: 2, sporty: 2 } }, shojo: { vibes: { romantic: 3, cute: 2 } } },
      fashion: { streetwear: { vibes: { street: 3 } }, grunge: { vibes: { edgy: 3 } }, 'old-money': { vibes: { elegant: 3 } } },
      labels: { vibes: { edgy: 'Edgy', street: 'Street', cool: 'Cool' }, undertones: { warm: 'Warm' }, music: { 'hip-hop': 'Hip-Hop' } },
    },
  };
}

const sentences = (text) => text.split(/(?<=[.?])\s+(?=[A-Z"])/).filter(Boolean);
const ids = (list) => list.map((x) => x.id);

function assertReport(r, label = '') {
  const at = (m) => `${label} ${m}`;
  for (const k of ['vibes', 'hairstyles', 'colors', 'fashion', 'characters', 'stats', 'faceShape', 'summary', 'notes']) {
    assert.ok(k in r, at(`missing ${k}`));
  }
  assert.deepEqual(Object.keys(r.vibes.vector).sort(), [...VIBES].sort(), at('vector keys'));
  for (const v of Object.values(r.vibes.vector)) assert.ok(v >= 0 && v <= 1, at('vector range'));
  assert.ok(Array.isArray(r.vibes.top) && r.vibes.top.length <= 3, at('top'));
  const items = [...r.hairstyles, ...r.colors, ...r.fashion, ...r.characters.anime, ...r.characters.icons];
  for (const it of items) {
    assert.equal(typeof it.id, 'string', at('id'));
    assert.ok(it.score >= 0 && it.score <= 1, at(`score ${it.id}`));
    assert.ok(Number.isInteger(it.match) && it.match >= 60 && it.match <= 99, at(`match ${it.id}`));
    assert.ok(Array.isArray(it.reasons) && it.reasons.length >= 1 && it.reasons.length <= 4, at(`reasons count ${it.id}`));
    for (const s of it.reasons) {
      assert.ok(typeof s === 'string' && s.trim().length > 3, at(`reason text ${it.id}`));
      assert.ok(!s.includes('!'), at(`no exclamation: ${s}`));
      assert.ok(!/undefined|null|NaN|\[object/.test(s), at(`reason leaks a placeholder: ${s}`));
    }
  }
  for (const h of r.hairstyles) {
    assert.ok(h.reasons.length >= 2, at(`hairstyle ${h.id} needs 2+ reasons`));
    assert.deepEqual(Object.keys(h.parts).sort(), ['face', 'practical', 'presentation', 'target', 'vibe']);
    assert.ok(Array.isArray(h.warnings), at('warnings'));
    assert.equal(typeof h.family, 'string');
  }
  for (const c of r.colors) {
    assert.ok(c.technique && typeof c.technique.id === 'string' && c.technique.name && c.technique.description, at('technique'));
  }
  const s = r.stats;
  assert.ok(s.faceFit >= 0 && s.faceFit <= 100 && s.vibeMatch >= 0 && s.vibeMatch <= 100, at('stats 0..100'));
  assert.ok(s.upkeep >= 1 && s.upkeep <= 5 && s.boldness >= 1 && s.boldness <= 5, at('stats 1..5'));
  assert.ok(typeof r.summary === 'string' && r.summary.length > 10, at('summary'));
  assert.ok(sentences(r.summary).length <= 2, at(`summary has 1-2 sentences: ${r.summary}`));
  assert.ok(typeof r.notes === 'string' && !r.notes.includes('!'), at('notes'));
  const n = sentences(r.notes).length;
  assert.ok(n >= 3 && n <= 5, at(`notes has 3-5 sentences (got ${n}): ${r.notes}`));
}

// ------------------------------------------------------------------------------------------------------------------
// families.js

function schemaCanonical() {
  const path = join(ROOT, 'docs', 'DATA_SCHEMA.md');
  if (!existsSync(path)) return null;
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  const s2 = lines.findIndex((l) => /^##\s+2\./.test(l));
  const s3 = lines.findIndex((l) => /^##\s+3\./.test(l));
  if (s2 < 0) return null;
  const rows = new Map();
  for (let i = s2 + 1; i < (s3 > s2 ? s3 : lines.length); i++) {
    const m = lines[i].match(/^([a-z0-9]+(?:-[a-z0-9]+)*)\s*\|\s*([^|]+?)\s*\|\s*([a-z-]+)\s*\|\s*([a-z]+)\s*$/);
    if (m) rows.set(m[1], { name: m[2], length: m[3], presentation: m[4] });
  }
  return rows.size ? rows : null;
}

describe('families.js', () => {
  test('17 families in the agreed order, each addressable by id but not enumerable', () => {
    assert.deepEqual(FAMILIES.map((f) => f.id), FAMILY_IDS);
    assert.equal(FAMILIES['mullet-shag'].name, familyName('mullet-shag'));
    assert.equal(JSON.parse(JSON.stringify(FAMILIES)).length, 17);
    for (const f of FAMILIES) assert.ok(f.name && f.description && f.members.length >= 3, f.id);
  });

  test('every canonical id from docs/DATA_SCHEMA.md is in exactly one family (and nothing else is)', (t) => {
    const schema = schemaCanonical();
    if (!schema) t.diagnostic('docs/DATA_SCHEMA.md not found: checking the embedded canonical list only');
    const canonical = schema ? [...schema.keys()] : [...CANONICAL_IDS];
    assert.equal(canonical.length, 130, 'the schema lists 130 canonical hairstyles');
    const seen = new Map();
    for (const f of FAMILIES) {
      for (const m of f.members) {
        assert.ok(!seen.has(m), `${m} is in both ${seen.get(m)} and ${f.id}`);
        seen.set(m, f.id);
      }
    }
    const missing = canonical.filter((id) => !seen.has(id));
    const extra = [...seen.keys()].filter((id) => !canonical.includes(id));
    assert.deepEqual(missing, [], 'canonical ids without a family');
    assert.deepEqual(extra, [], 'family members that are not canonical ids');
    for (const id of canonical) assert.equal(familyOf(id), seen.get(id));
    assert.deepEqual([...CANONICAL_IDS].sort(), [...canonical].sort());
    if (schema) for (const [id, row] of schema) assert.equal(canonicalLength(id), row.length, `length of ${id}`);
  });

  test('familyOf handles objects, unknown ids and junk', () => {
    assert.equal(familyOf({ id: 'wolf-cut' }), 'mullet-shag');
    assert.equal(familyOf('mid-skin-fade'), 'fade');
    assert.equal(familyOf({ id: 'goddess-braids' }), 'textured-protective');
    assert.equal(familyOf({ id: 'x-1', name: 'Bubble Pigtails' }), 'ponytail');
    assert.equal(familyOf('zzz'), 'other');
    assert.equal(familyOf(null), 'other');
    assert.equal(familyOf(42), 'other');
  });

  test('hairstyleSimilarity: 1 for same id, about 0.7+ inside a family, below 0.7 across families', () => {
    const data = fixture().hairstyles;
    const byId = new Map(data.map((h) => [h.id, h]));
    assert.equal(hairstyleSimilarity('wolf-cut', 'wolf-cut'), 1);
    const sib = hairstyleSimilarity('wolf-cut', 'mullet', byId);
    assert.ok(sib >= 0.7 && sib <= 0.95, `sibling ${sib}`);
    assert.ok(hairstyleSimilarity('wolf-cut', 'mullet') >= 0.7, 'bare ids still share a family');
    for (const a of data) {
      for (const b of data) {
        const s = hairstyleSimilarity(a, b);
        assert.ok(s >= 0 && s <= 1);
        assert.equal(s, hairstyleSimilarity(b, a), 'symmetric');
        if (familyOf(a) !== familyOf(b)) assert.ok(s < 0.7, `${a.id} vs ${b.id} = ${s}`);
      }
    }
    // related families earn more than unrelated ones with the same length
    assert.ok(areRelatedFamilies('bob', 'pixie') && !areRelatedFamilies('bob', 'fade'));
    assert.ok(hairstyleSimilarity('bob-cut', 'pixie-cut') > hairstyleSimilarity('bob-cut', 'taper-fade'));
    // same family, closer length and vibes -> higher
    assert.ok(hairstyleSimilarity('wolf-cut', 'shag', byId) > 0.7);
    assert.equal(hairstyleSimilarity(null, 'wolf-cut'), 0);
    assert.equal(hairstyleSimilarity('zzz', 'yyy'), hairstyleSimilarity('yyy', 'zzz'));
    assert.ok(hairstyleSimilarity('zzz', 'yyy') < 0.7, "'other' never counts as a shared family");
    // lookup as an array or a plain object works the same as a Map
    assert.equal(hairstyleSimilarity('wolf-cut', 'shag', data), hairstyleSimilarity('wolf-cut', 'shag', byId));
    assert.equal(hairstyleSimilarity('wolf-cut', 'shag', Object.fromEntries(byId)), hairstyleSimilarity('wolf-cut', 'shag', byId));
  });
});

// ------------------------------------------------------------------------------------------------------------------
// faceshapes.js

describe('faceshapes.js', () => {
  test('7 shapes with complete guide content and outlines', () => {
    assert.deepEqual(FACE_SHAPES.map((s) => s.id), FACE_SHAPE_IDS);
    assert.equal(JSON.parse(JSON.stringify(FACE_SHAPES)).length, 7);
    for (const s of FACE_SHAPES) {
      assert.ok(s.name && s.description.length > 30 && s.goal.length > 20, s.id);
      assert.ok(s.tips.length >= 3 && s.tips.length <= 4, `${s.id} tips`);
      assert.ok(s.avoid.length >= 2 && s.avoid.length <= 3, `${s.id} avoid`);
      assert.match(s.outline.path, /^M[\d. ]+( C[\d. ]+)+ Z$/, `${s.id} path`);
      assert.equal(s.outline.viewBox, '0 0 100 140');
      assert.equal(FACE_SHAPES[s.id], s);
    }
    // the outline reflects the shape: triangle is widest at the jaw, heart at the forehead
    assert.ok(FACE_SHAPES.triangle.outline.jaw > FACE_SHAPES.triangle.outline.forehead);
    assert.ok(FACE_SHAPES.heart.outline.forehead > FACE_SHAPES.heart.outline.jaw);
    assert.ok(FACE_SHAPES.oblong.outline.length > FACE_SHAPES.round.outline.length);
  });

  test('faceShapeGuide looks shapes up case-insensitively and returns null otherwise', () => {
    assert.equal(faceShapeGuide('Oval').id, 'oval');
    assert.equal(faceShapeGuide(' round ').id, 'round');
    assert.equal(faceShapeGuide('pear'), null);
    assert.equal(faceShapeGuide(null), null);
    assert.equal(outlinePath({ forehead: 1, cheekbones: 1, jaw: 1, length: 1.3, chin: 'square' }), outlinePath({ forehead: 1, cheekbones: 1, jaw: 1, length: 1.3, chin: 'square' }));
  });
});

// ------------------------------------------------------------------------------------------------------------------
// Vibe vector

describe('buildVibeVector', () => {
  test('empty profile gives a zero vector and no top vibes', () => {
    const v = buildVibeVector({}, fixture());
    assert.deepEqual(v.top, []);
    assert.ok(Object.values(v.vector).every((x) => x === 0));
    assert.deepEqual(buildVibeVector(null, null).top, []);
  });

  test('normalized to max 1; chosen vibe words weigh double', () => {
    const v = buildVibeVector({ taste: { vibes: ['fantasy'], music: ['rock'] } }, fixture());
    assert.equal(Math.max(...Object.values(v.vector)), 1);
    assert.equal(v.top[0], 'fantasy', 'a vibe word (x2) beats one music pick (x1)');
    assert.ok(v.vector.edgy > 0 && v.vector.edgy < 1);
  });

  test('reads taste entries given as maps, arrays and bare objects; fashion uses fashion.json', () => {
    const data = fixture();
    assert.equal(buildVibeVector({ taste: { colors: ['pink'] } }, data).top[0], 'cute');
    assert.equal(buildVibeVector({ taste: { music: ['hip-hop'] } }, data).vector.street, 1);
    assert.equal(buildVibeVector({ taste: { music: ['jazz'] } }, data).top[0], 'elegant');
    // fashion.json streetwear has cool: 2 while taste.json's copy only has street, so fashion.json was used
    assert.ok(buildVibeVector({ taste: { fashion: ['streetwear'] } }, data).vector.cool > 0.5);
    // aliases from the UI are accepted
    assert.equal(buildVibeVector({ taste: { animeGenres: ['shojo'] } }, data).top[0], 'romantic');
  });

  test('targets add the vibes of their hairstyles', () => {
    const v = buildVibeVector({ targets: [{ kind: 'hairstyle', id: 'afro', hairstyles: [{ id: 'afro', confidence: 1 }] }] }, fixture());
    assert.equal(v.top[0], 'bold');
  });

  test('many picks in one group are damped (sqrt) so they cannot drown a single vibe word', () => {
    const v = buildVibeVector({ taste: { vibes: ['cute'], music: ['rock', 'hip-hop', 'jazz'] } }, fixture());
    assert.equal(v.top[0], 'cute');
  });
});

// ------------------------------------------------------------------------------------------------------------------
// recommend() on fixtures

describe('recommend (fixtures)', () => {
  const full = {
    faceShape: 'oval', skinDepth: 'medium', undertone: 'warm', presentation: 'unisex', maintenance: 3, daring: 3,
    hair: { texture: 'wavy', thickness: 'thick', length: 'medium' },
    taste: { colors: ['black'], fashion: ['grunge'], music: ['rock'], anime: ['shonen'], vibes: ['edgy', 'street'] },
    targets: [{ kind: 'hairstyle', id: 'wolf-cut', name: 'Wolf Cut', hairstyles: [{ id: 'wolf-cut', confidence: 1 }] }],
  };

  test('returns the documented shape with sane values', () => {
    const r = recommend(full, fixture());
    assertReport(r, 'full');
    assert.equal(r.faceShape.id, 'oval');
    assert.ok(r.faceShape.tips.length >= 3 && r.faceShape.goal);
    assert.equal(r.hairstyles.length, Math.min(DEFAULT_LIMITS.hairstyles, 10));
    assert.equal(r.colors.length, DEFAULT_LIMITS.colors);
    assert.equal(r.fashion.length, 3);
  });

  test('works with null, empty and junk profiles and empty data', () => {
    for (const profile of [null, undefined, {}, { faceShape: 'blob', maintenance: 'lots', daring: 99, taste: 'x', targets: 'y' },
      { hair: null, taste: { colors: [null, 3, 'black'], vibes: ['not-a-vibe'] }, targets: [null, {}, { kind: 'upload' }] }]) {
      const r = recommend(profile, fixture());
      assertReport(r, JSON.stringify(profile));
      assert.equal(r.faceShape, null);
    }
    for (const data of [null, {}, { hairstyles: 'nope', taste: [] }]) {
      const r = recommend(full, data);
      assert.deepEqual(r.hairstyles, []);
      assert.deepEqual(r.colors, []);
      assert.ok(typeof r.summary === 'string' && typeof r.notes === 'string');
      assert.ok(r.stats.upkeep >= 1 && r.stats.boldness <= 5);
    }
  });

  test('is deterministic', () => {
    const data = fixture();
    assert.deepEqual(recommend(full, data), recommend(full, data));
    assert.deepEqual(recommend(full, data), recommend(structuredClone(full), fixture()));
  });

  test('respects limits', () => {
    const r = recommend(full, fixture(), { limit: { hairstyles: 3, colors: 2, fashion: 1, anime: 1, icons: 0 } });
    assert.equal(r.hairstyles.length, 3);
    assert.equal(r.colors.length, 2);
    assert.equal(r.fashion.length, 1);
    assert.equal(r.characters.anime.length, 1);
    assert.equal(r.characters.icons.length, 0);
  });

  test('without a face shape, versatile cuts lead and faceFit stays neutral', () => {
    const r = recommend({}, fixture());
    assert.equal(r.stats.faceFit, 60);
    assert.equal(r.hairstyles[0].parts.target, null, 'no targets -> target part is null');
  });

  test('an exact target is pinned first and explained; its siblings follow', () => {
    const r = recommend({ targets: full.targets }, fixture());
    assert.equal(r.hairstyles[0].id, 'wolf-cut');
    assert.equal(r.hairstyles[0].parts.target, 1);
    assert.ok(r.hairstyles[0].reasons.includes('The cut you picked'));
    const sib = r.hairstyles.find((h) => h.id === 'mullet');
    assert.ok(sib.reasons.includes('Close to the Wolf Cut you picked'), sib.reasons.join(' | '));
  });

  test('character targets use the character name; uploads mention the photo', () => {
    const data = fixture();
    const r = recommend({ targets: [{ kind: 'anime', id: 'gojo', name: 'Satoru Gojo' }] }, data);
    assert.equal(r.hairstyles[0].id, 'two-block', 'hairstyles filled from anime.json when the UI sends none');
    assert.ok(r.hairstyles[0].reasons.includes("Satoru Gojo's signature cut"));
    assert.ok(!ids(r.characters.anime).includes('gojo'), 'a picked character is not recommended back');
    assert.ok(r.colors.some((c) => c.id === 'snow-white' && c.reasons.includes('The exact shade Satoru Gojo has')));
    const up = recommend({ targets: [{ kind: 'upload', hairstyles: [{ id: 'afro', confidence: 0.85 }], hairColors: [{ id: 'copper', confidence: 0.7 }] }] }, data);
    assert.equal(up.hairstyles[0].id, 'afro');
    assert.ok(up.hairstyles[0].reasons.includes('Matches the hair in your photo'));
    assert.equal(up.hairstyles[0].parts.target, 0.85);
    assert.ok(up.colors[0].id === 'copper' && up.colors[0].reasons.includes('Same shade as the hair in your photo'));
  });

  test('presentation nudges but never hides an explicit pick', () => {
    const data = fixture();
    const masc = scoreHairstyles({ presentation: 'masc' }, data);
    const neutral = scoreHairstyles({}, data);
    const score = (list, id) => list.find((h) => h.id === id).score;
    assert.ok(score(masc, 'hollywood-waves') < score(neutral, 'hollywood-waves'));
    assert.equal(score(masc, 'taper-fade'), score(neutral, 'taper-fade'));
    const picked = scoreHairstyles({ presentation: 'masc', targets: [{ kind: 'hairstyle', id: 'bob-cut' }] }, data);
    assert.equal(picked[0].id, 'bob-cut');
    assert.equal(picked[0].parts.presentation, 1);
  });

  test('upkeep, texture and length mismatches are penalized and explained', () => {
    const data = fixture();
    const easy = scoreHairstyles({ maintenance: 1 }, data);
    const fine = scoreHairstyles({ maintenance: 5 }, data);
    const hw = (list) => list.find((h) => h.id === 'hollywood-waves');
    assert.ok(hw(easy).score < hw(fine).score);
    assert.ok(hw(easy).warnings.some((w) => w.startsWith('More styling than you planned')), hw(easy).warnings.join(' | '));
    assert.equal(hw(fine).warnings.length, 0);

    const straightShort = scoreHairstyles({ hair: { texture: 'straight', length: 'short' } }, data);
    const afro = straightShort.find((h) => h.id === 'afro');
    assert.ok(afro.warnings.some((w) => w.startsWith('Made for curly or coily hair')), afro.warnings.join(' | '));
    const waist = straightShort.find((h) => h.id === 'waist-length');
    assert.ok(waist.warnings.some((w) => w.startsWith('Needs growing out')), waist.warnings.join(' | '));
    const coily = scoreHairstyles({ hair: { texture: 'coily' } }, data);
    assert.ok(coily.findIndex((h) => h.id === 'afro') < straightShort.findIndex((h) => h.id === 'afro'));
  });

  test('top 8 is diversified across families', () => {
    const data = fixture();
    const r = recommend({ faceShape: 'oval', taste: { vibes: ['edgy'] } }, data);
    const fams = r.hairstyles.slice(0, 4).map((h) => h.family);
    assert.ok(new Set(fams).size >= 2, fams.join(','));
  });

  test('colors: techniques follow daring, bleach warns, and a natural shade stays in the top 6', () => {
    const data = fixture();
    const byId = new Map(data.colors.map((c) => [c.id, c]));
    assert.equal(techniqueFor(byId.get('chestnut'), 1), 'gloss');
    assert.equal(techniqueFor(byId.get('caramel'), 2), 'shade-shift');
    assert.equal(techniqueFor(byId.get('copper'), 3), 'balayage');
    assert.equal(techniqueFor(byId.get('pastel-pink'), 3), 'face-framing');
    assert.equal(techniqueFor(byId.get('pastel-pink'), 4), 'peekaboo');
    assert.equal(techniqueFor(byId.get('electric-blue'), 5), 'all-over');
    assert.equal(techniqueFor(byId.get('split-dye'), 1), 'split-dye');
    assert.equal(techniqueFor(byId.get('sunset-ombre'), 5), 'ombre');
    for (const t of Object.values(TECHNIQUES)) assert.ok(t.id && t.name && t.description);

    const cautious = scoreColors({ maintenance: 1, daring: 4, taste: { colors: ['pink'] } }, data);
    const pink = cautious.find((c) => c.id === 'pastel-pink');
    assert.ok(pink.warnings.some((w) => w.startsWith('Needs heavy bleaching')));
    assert.ok(cautious.slice(0, 6).some((c) => isNaturalColor(byId.get(c.id))), 'natural shade kept in the top 6');

    const wild = scoreColors({ daring: 5, taste: { colors: ['orange'], vibes: ['bold', 'cyber'] } }, data, { limit: 6 });
    assert.equal(wild.length, 6);
    assert.ok(wild.every((c) => ['all-over', 'ombre', 'split-dye', 'gloss'].includes(TECHNIQUES[c.technique.id].id)));

    const warm = recommend({ undertone: 'warm', daring: 1 }, data);
    assert.ok(['chestnut', 'caramel'].includes(warm.colors[0].id), warm.colors.map((c) => c.id).join(','));
    assert.ok(warm.colors[0].reasons.some((s) => /flatters warm undertones/.test(s)));
  });

  test('fashion: a picked style and a style worn with the top cut rank high', () => {
    const data = fixture();
    const f = scoreFashion({ taste: { fashion: ['old-money'] } }, data);
    assert.equal(f[0].id, 'old-money');
    assert.ok(f[0].reasons.includes('One of your own picks'));
    assert.ok(f[0].reasons.some((s) => s.startsWith('Start with')));
    const music = scoreFashion({ taste: { music: ['rock'] } }, data);
    assert.ok(music.find((x) => x.id === 'grunge').reasons.includes('Goes with the Rock you listen to'));
  });

  test('characters: hairstyle overlap with the top cuts drives the ranking; gender is only a nudge', () => {
    const data = fixture();
    const c = scoreCharacters({ targets: [{ kind: 'hairstyle', id: 'wolf-cut' }] }, data);
    assert.equal(c.anime[0].id, 'kazutora');
    assert.ok(c.anime[0].reasons.includes('Wears the Wolf Cut you picked'), c.anime[0].reasons.join(' | '));
    const fem = scoreCharacters({ presentation: 'fem', targets: [{ kind: 'hairstyle', id: 'wolf-cut' }] }, data);
    assert.equal(fem.anime.length, data.anime.length, 'nobody is filtered out');
    assert.equal(fem.anime[0].id, 'kazutora', 'a strong hair match survives the gender nudge');
    const icon = scoreCharacters({ targets: [{ kind: 'icon', id: 'rocker', name: 'Rocker' }] }, data, { limit: 5 });
    assert.ok(!ids(icon.icons).includes('rocker'));
  });

  test('normalizeProfile fills defaults and validates enums', () => {
    const p = normalizeProfile({ faceShape: 'ROUND', maintenance: '5', daring: null, presentation: 'other', taste: { vibes: ['Cute', 'bogus'] } }, fixture());
    assert.equal(p.faceShape, 'round');
    assert.equal(p.maintenance, 5);
    assert.equal(p.daring, 3);
    assert.equal(p.presentation, null);
    assert.deepEqual(p.taste.vibes, ['cute']);
  });

  test('matchPercent is monotonic within 60..99', () => {
    let prev = 0;
    for (let s = 0; s <= 1.0001; s += 0.01) {
      const m = matchPercent(s);
      assert.ok(m >= 60 && m <= 99 && m >= prev);
      prev = m;
    }
    assert.equal(matchPercent(-1), 60);
    assert.equal(matchPercent(2), 99);
  });

  test('text helpers', () => {
    assert.equal(joinList(['a', 'b', 'c']), 'a, b and c');
    assert.equal(joinList(['a']), 'a');
    assert.equal(withArticle('oversized hoodie'), 'an oversized hoodie');
    assert.equal(withArticle('cargo pants'), 'cargo pants');
    assert.equal(withArticle('slip dress'), 'a slip dress');
    const r = recommend(full, fixture());
    assert.equal(stylistNotes(r, fixture(), normalizeProfile(full)), r.notes);
    assert.ok(r.notes.includes('Ask for the wolf cut'), 'barber talk from the #1 cut');
    assert.ok(stylistNotes(r).length > 50, 'works from the report alone');
    assert.equal(buildSummary(r, fixture()), buildSummary(r, fixture()));
  });
});

// ------------------------------------------------------------------------------------------------------------------
// Integration with the real data files

const DATA_FILES = ['hairstyles', 'anime', 'icons', 'colors', 'fashion', 'taste'];
const real = {};
const missing = [];
for (const f of DATA_FILES) {
  const path = join(ROOT, 'public', 'data', `${f}.json`);
  try {
    real[f] = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    missing.push(f);
    real[f] = f === 'taste' ? {} : [];
  }
}
const need = (...files) => {
  const absent = files.filter((f) => missing.includes(f));
  return absent.length ? `skipped: public/data/${absent.join('.json, ')}.json not available yet` : false;
};

describe('integration: real data', () => {
  const H = new Map(real.hairstyles.map((h) => [h.id, h]));
  const C = new Map(real.colors.map((c) => [c.id, c]));

  test('every report built from the real data is well formed', { skip: need('hairstyles', 'colors', 'fashion', 'taste') }, () => {
    const profiles = [{}, { faceShape: 'square', presentation: 'masc', taste: { vibes: ['cool'] } },
      { faceShape: 'heart', presentation: 'fem', undertone: 'cool', skinDepth: 'fair', daring: 5, taste: { colors: ['pastel'], vibes: ['cute'] } }];
    for (const p of profiles) {
      const r = recommend(p, real);
      assertReport(r, JSON.stringify(p));
      for (const h of r.hairstyles) {
        for (const s of [...h.reasons, ...h.warnings]) {
          assert.ok(!H.has(s.match(/\b[a-z0-9]+(?:-[a-z0-9]+)+\b/)?.[0] ?? ''), `raw id leaked into "${s}"`);
        }
      }
    }
  });

  test('each face shape yields plausible top picks', { skip: need('hairstyles') }, () => {
    for (const shape of FACE_SHAPE_IDS) {
      const r = recommend({ faceShape: shape }, real);
      const ratings = r.hairstyles.slice(0, 5).map((h) => H.get(h.id).faceShapes[shape]);
      const avg = ratings.reduce((a, b) => a + b, 0) / ratings.length;
      assert.ok(avg >= 4, `${shape}: top-5 ratings ${ratings.join(',')}`);
      assert.ok(ratings.slice(0, 3).every((x) => x >= 4), `${shape}: top-3 ratings ${ratings.join(',')}`);
      assert.equal(r.faceShape.id, shape);
      assert.ok(r.stats.faceFit >= 75, `${shape}: faceFit ${r.stats.faceFit}`);
    }
  });

  test('targeting the wolf cut puts it (or a mullet-shag sibling) in the top 3', { skip: need('hairstyles') }, () => {
    const target = [{ kind: 'hairstyle', id: 'wolf-cut', name: 'Wolf Cut', hairstyles: [{ id: 'wolf-cut', confidence: 1 }] }];
    const profiles = [{}, { faceShape: 'round', presentation: 'masc', maintenance: 2 },
      { faceShape: 'oblong', presentation: 'fem', hair: { texture: 'coily', length: 'short' }, daring: 1, taste: { vibes: ['elegant'] } },
      { faceShape: 'triangle', maintenance: 1, taste: { fashion: ['old-money'], music: ['classical'] } }];
    for (const p of profiles) {
      const r = recommend({ ...p, targets: target }, real);
      const top3 = r.hairstyles.slice(0, 3);
      assert.ok(top3.some((h) => h.id === 'wolf-cut' || familyOf(h.id) === 'mullet-shag'), `${JSON.stringify(p)}: ${ids(top3)}`);
    }
    const plain = recommend({ targets: target }, real);
    assert.equal(plain.hairstyles[0].id, 'wolf-cut');
  });

  test('low maintenance demotes high-maintenance styles', { skip: need('hairstyles') }, () => {
    const base = { faceShape: 'oval', presentation: 'fem', taste: { vibes: ['elegant', 'romantic'], fashion: ['old-money'] } };
    const low = recommend({ ...base, maintenance: 1 }, real).hairstyles;
    const high = recommend({ ...base, maintenance: 5 }, real).hairstyles;
    const avg = (list) => list.reduce((a, h) => a + H.get(h.id).maintenance, 0) / list.length;
    assert.ok(avg(low) < avg(high) - 0.5, `avg upkeep low=${avg(low).toFixed(2)} high=${avg(high).toFixed(2)}`);
    assert.ok(low.slice(0, 5).every((h) => H.get(h.id).maintenance <= 3), `low top5: ${low.slice(0, 5).map((h) => `${h.id}:${H.get(h.id).maintenance}`)}`);
    const demanding = real.hairstyles.filter((h) => h.maintenance >= 4).map((h) => h.id);
    const rank = (id, m) => scoreHairstyles({ ...base, maintenance: m }, real).findIndex((h) => h.id === id);
    const moved = demanding.filter((id) => rank(id, 1) > rank(id, 5)).length;
    assert.ok(moved >= demanding.length * 0.8, `${moved}/${demanding.length} demanding styles moved down`);
  });

  test('a masc profile with no targets gets mostly masc or unisex styles', { skip: need('hairstyles') }, () => {
    const tastes = [{}, { vibes: ['elegant', 'romantic'] }, { vibes: ['cute'], music: ['k-pop'], fashion: ['soft-aesthetic'] },
      { vibes: ['edgy'], fashion: ['grunge'] }];
    for (const shape of FACE_SHAPE_IDS) {
      for (const taste of tastes) {
        const r = recommend({ faceShape: shape, presentation: 'masc', taste }, real);
        const ok = r.hairstyles.filter((h) => H.get(h.id).presentation !== 'fem').length;
        assert.ok(ok >= 7, `${shape} ${JSON.stringify(taste)}: ${ok}/8 masc or unisex (${ids(r.hairstyles)})`);
      }
    }
  });

  test('warm undertone plus daring 1 gives natural warm shades at the top', { skip: need('colors', 'hairstyles') }, () => {
    for (const extra of [{}, { skinDepth: 'tan' }, { skinDepth: 'fair', presentation: 'fem' }, { maintenance: 1 }]) {
      const r = recommend({ undertone: 'warm', daring: 1, ...extra }, real);
      const top3 = r.colors.slice(0, 3).map((c) => C.get(c.id));
      for (const c of top3) {
        assert.ok(isNaturalColor(c), `${c.id} is not a natural, low-bleach shade`);
        assert.ok(c.undertones.warm >= 3, `${c.id} warm=${c.undertones.warm}`);
      }
      assert.ok(r.colors.slice(0, 6).every((c) => C.get(c.id).daring <= 2), ids(r.colors).join(','));
      assert.ok(['gloss', 'shade-shift'].includes(r.colors[0].technique.id));
    }
  });

  test('a very daring user can get an all-fashion color list; others keep a natural shade', { skip: need('colors', 'hairstyles') }, () => {
    const taste = { colors: ['neon', 'purple'], vibes: ['cyber', 'bold'] };
    const bold = recommend({ daring: 5, taste }, real).colors;
    const brave = recommend({ daring: 4, taste }, real).colors;
    assert.ok(bold.every((c) => !isNaturalColor(C.get(c.id))), ids(bold).join(','));
    assert.ok(brave.some((c) => isNaturalColor(C.get(c.id))), ids(brave).join(','));
  });

  test('characters exclude picked targets and share hair with the top cuts', { skip: need('hairstyles', 'anime') }, () => {
    const gojo = real.anime.find((a) => a.id === 'satoru-gojo') ?? real.anime[0];
    const r = recommend({ targets: [{ kind: 'anime', id: gojo.id, name: gojo.name }] }, real);
    assert.ok(!ids(r.characters.anime).includes(gojo.id));
    assert.equal(r.hairstyles[0].id, gojo.hairstyles[0]);
    const top = new Set(ids(r.hairstyles));
    const sharing = r.characters.anime.slice(0, 5).filter((a) => real.anime.find((x) => x.id === a.id).hairstyles.some((h) => top.has(h)));
    assert.ok(sharing.length >= 3, `only ${sharing.length} of the top 5 anime share a recommended cut`);
  });

  test('one full recommend() call takes under 30 ms', { skip: need('hairstyles', 'anime', 'icons', 'colors', 'fashion', 'taste') }, (t) => {
    const profile = {
      faceShape: 'square', skinDepth: 'tan', undertone: 'olive', presentation: 'unisex', maintenance: 3, daring: 4,
      hair: { texture: 'wavy', thickness: 'medium', length: 'medium' },
      taste: { colors: ['black', 'purple', 'neon'], fashion: ['techwear', 'e-style'], music: ['metal', 'edm'], anime: ['sci-fi'], vibes: ['edgy', 'cyber'] },
      targets: [
        { kind: 'anime', id: real.anime[0].id, name: real.anime[0].name },
        { kind: 'hairstyle', id: 'wolf-cut', name: 'Wolf Cut', hairstyles: [{ id: 'wolf-cut', confidence: 1 }] },
        { kind: 'upload', id: 'photo', hairstyles: [{ id: 'hime-cut', confidence: 0.8 }, { id: 'blunt-bangs', confidence: 0.5 }], hairColors: [{ id: 'jet-black', confidence: 0.7 }] },
      ],
    };
    const fresh = structuredClone(real); // no caches yet for these arrays
    let start = performance.now();
    recommend(profile, fresh);
    const first = performance.now() - start;
    const times = [];
    for (let i = 0; i < 15; i++) {
      start = performance.now();
      recommend(profile, fresh);
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    const median = times[7];
    t.diagnostic(`${real.hairstyles.length} styles, ${real.anime.length} anime, ${real.icons.length} icons: first call ${first.toFixed(1)} ms, then median ${median.toFixed(1)} ms (max ${times[14].toFixed(1)} ms)`);
    assert.ok(median < 30, `median ${median.toFixed(1)} ms`);
    assert.ok(first < 100, `first call ${first.toFixed(1)} ms`);
  });

  if (missing.length) {
    test(`note: data files not available yet: ${missing.join(', ')}`, { skip: 'their integration checks were skipped' }, () => {});
  }
});
