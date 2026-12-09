#!/usr/bin/env node
// tools/fetch-anilist.mjs: builds public/data/anime.json from tools/seeds/anime-seed.json.
//
// Every seed entry is resolved against the real AniList GraphQL API (https://graphql.anilist.co) and only entries that
// verify are written out. A character counts as verified when:
//   - one of the media AniList links it to matches the seed's `series` (or one of its `match` aliases),
//   - its AniList name matches the seed's `name` / `search` / `aka` (ignored only for ids pinned by hand),
//   - it has a real portrait on s4.anilist.co (not the default placeholder).
// `anilistId`, `image` (image.large, exactly as returned) and `url` (siteUrl) are copied from the API response.
//
// Zero dependencies: Node 18+ (global fetch). Polite: AniList allows 30 requests/minute and counts EVERY aliased
// root field as one request, so the client keeps a rolling budget of 24 aliases/minute, honours Retry-After on 429,
// backs off on 5xx/network errors and pauses when X-RateLimit-Remaining shows the quota is shared and nearly spent.
// Searches use `Page { characters(search:) }` (an unknown name gives an empty list instead of a 404 that would null
// the whole batch) and fetch a few candidates, so a namesake from another show can never slip through.
//
// Usage (from the project root):
//   node tools/fetch-anilist.mjs                 resolve every seed, verify, write public/data/anime.json
//   node tools/fetch-anilist.mjs --write-pins    also store each resolved anilistId back into the seed file,
//                                                so later runs are deterministic and need only a few requests
//   node tools/fetch-anilist.mjs --check         no network: validate the existing public/data/anime.json
//   options: --seed <file>  --out <file>  --report <file.json>  --dry-run (do not write the output)
//
// Seed format: a JSON array of anime.json entries WITHOUT anilistId/image/url, plus optional helpers:
//   "search":    search string when AniList spells the name differently, e.g. "Satoru Gojou"
//   "anilistId": pin a known AniList character id (written automatically by --write-pins)
//   "match":     extra substrings accepted for the series check, e.g. ["kusuriya"]
//   "aka":       extra names accepted for the name check

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://graphql.anilist.co';
const UA = 'CutsceneStudentProject/1.0';
const ALIAS_BUDGET = 24; // aliases per rolling minute (AniList limit: 30, each aliased root field counts)
const SEARCH_BATCH = 8; // search aliases per HTTP request
const SEARCH_CANDIDATES = 5; // candidates looked at per search
const ID_CHUNK = 50; // ids per Page(id_in:) alias (AniList perPage maximum)
const MAX_PER_SERIES = 40; // main + side characters per series
const IMAGE_PREFIX = 'https://s4.anilist.co/';
const GENDERS = ['male', 'female', 'nonbinary'];

// ---------------------------------------------------------------------------------------------------------------
// CLI
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const SEED = resolve(ROOT, opt('--seed', 'tools/seeds/anime-seed.json'));
const OUT = resolve(ROOT, opt('--out', 'public/data/anime.json'));
const REPORT = opt('--report', null);
const WRITE_PINS = args.includes('--write-pins');
const DRY_RUN = args.includes('--dry-run');
const CHECK_ONLY = args.includes('--check');

// ---------------------------------------------------------------------------------------------------------------
// Vocabularies, parsed from docs/DATA_SCHEMA.md so this script can never drift from the shared schema.
function loadVocab() {
  const md = readFileSync(resolve(ROOT, 'docs/DATA_SCHEMA.md'), 'utf8').replace(/\r\n/g, '\n');
  const section = (start, endRe = /\n#{2,3} /) => {
    const i = md.indexOf(start);
    if (i < 0) throw new Error(`DATA_SCHEMA.md: section "${start}" not found`);
    const rest = md.slice(i + start.length);
    const end = rest.search(endRe);
    return end < 0 ? rest : rest.slice(0, end);
  };
  const backtickIds = (text) =>
    [...text.matchAll(/`([^`]+)`/g)].flatMap((m) => m[1].split(',')).map((s) => s.trim()).filter((s) => /^[a-z0-9-]+$/.test(s));
  const vibes = [...section('### vibes').matchAll(/^\|\s*([a-z][a-z-]*)\s*\|/gm)].map((m) => m[1]).filter((v) => v !== 'id');
  const fashion = backtickIds(section('### fashion'));
  const hairColors = backtickIds(section('### hairColors'));
  const hairstyles = [...section('## 2. Canonical hairstyle IDs', /\n-{5,}|\n## /).matchAll(/^([a-z0-9-]+) \| /gm)].map((m) => m[1]);
  const vocab = { vibes, fashion, hairColors, hairstyles };
  for (const [k, list] of Object.entries(vocab)) {
    if (!list.length) throw new Error(`DATA_SCHEMA.md: could not parse the ${k} vocabulary`);
  }
  const expected = { vibes: 16, fashion: 24, hairColors: 39, hairstyles: 115 };
  for (const [k, n] of Object.entries(expected)) {
    if (vocab[k].length < n) console.warn(`  ! parsed only ${vocab[k].length} ${k} ids from DATA_SCHEMA.md (expected ${n})`);
  }
  return Object.fromEntries(Object.entries(vocab).map(([k, v]) => [k, new Set(v)]));
}

// ---------------------------------------------------------------------------------------------------------------
// Text helpers
const fold = (s) => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\u00d7/g, 'x');
const compact = (s) => fold(s).replace(/[^a-z0-9]+/g, '');
const tokens = (s) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
// Romanisation differences: Gojou/Gojo, Ryuuji/Ryuji, Hyuuga/Hyuga, Tooru/Toru.
const roman = (s) => s.replace(/ou/g, 'o').replace(/uu/g, 'u').replace(/oo/g, 'o').replace(/aa/g, 'a').replace(/ii/g, 'i');
const kebab = (s) => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const STOP = new Set(['the', 'no', 'of', 'and', 'a', 'an', 'in', 'to', 'wa', 'ga', 'x', 'season', 'part', 'movie', 'tv']);

function seriesMatch(seed, char) {
  const wanted = [seed.series, ...(seed.match || [])].map((s) => roman(compact(s))).filter(Boolean);
  const titles = (char.media?.nodes || []).flatMap((m) => [m.title?.romaji, m.title?.english, ...(m.synonyms || [])]).filter(Boolean);
  for (const t of titles) {
    const tc = roman(compact(t));
    for (const w of wanted) {
      if (tc.includes(w) || (tc.length >= 5 && w.includes(tc))) return { ok: true, title: t };
    }
  }
  // Token overlap: at least 60% of the series' meaningful words appear in one title.
  const sTok = tokens(seed.series).filter((t) => t.length > 1 && !STOP.has(t)).map(roman);
  for (const t of titles) {
    const tt = new Set(tokens(t).map(roman));
    const hit = sTok.filter((x) => tt.has(x)).length;
    if (sTok.length && hit / sTok.length >= 0.6) return { ok: true, title: t };
  }
  return { ok: false, title: null };
}

function nameMatch(seed, char) {
  const mine = [seed.name, seed.search, ...(seed.aka || [])].filter(Boolean);
  const theirs = [char.name?.full, char.name?.native, ...(char.name?.alternative || [])].filter(Boolean);
  const theirFull = new Set(theirs.map((s) => roman(compact(s))));
  if (mine.some((m) => theirFull.has(roman(compact(m))))) return true; // whole-name match (handles "C.C.", "Rem")
  const theirTok = new Set(theirs.flatMap(tokens).filter((t) => t.length >= 3).map(roman));
  return mine.flatMap(tokens).filter((t) => t.length >= 3).map(roman).some((t) => theirTok.has(t));
}

const realImage = (char) => {
  const url = char.image?.large || '';
  return url.startsWith(IMAGE_PREFIX) && !/\/default\.(jpe?g|png)$/i.test(url);
};

// ---------------------------------------------------------------------------------------------------------------
// Validation (used for the seed before fetching and for the output before writing)
function validateEntries(entries, vocab, { output }) {
  const problems = [];
  const ids = new Map();
  const anilistIds = new Map();
  const perSeries = new Map();
  entries.forEach((e, i) => {
    const where = `#${i} ${e?.name ?? '?'}`;
    const bad = (msg) => problems.push(`${where}: ${msg}`);
    if (!e || typeof e !== 'object') return bad('not an object');
    for (const k of ['name', 'series', 'hairNote']) if (typeof e[k] !== 'string' || !e[k].trim()) bad(`missing ${k}`);
    const id = output ? e.id : kebab(e.name);
    if (output && id !== kebab(e.name)) bad(`id "${id}" is not the kebab-case of the name ("${kebab(e.name)}")`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id || '')) bad(`bad id "${id}"`);
    if (ids.has(id)) bad(`duplicate id "${id}" (also ${ids.get(id)})`);
    ids.set(id, where);
    if (!GENDERS.includes(e.gender)) bad(`gender "${e.gender}" not in ${GENDERS.join('/')}`);
    const list = (k, set, min, max) => {
      const v = e[k];
      if (!Array.isArray(v) || v.length < min || v.length > max) return bad(`${k} must have ${min}-${max} ids`);
      if (new Set(v).size !== v.length) bad(`${k} has duplicates`);
      for (const x of v) if (!set.has(x)) bad(`${k}: unknown id "${x}"`);
    };
    list('hairstyles', vocab.hairstyles, 1, 5);
    list('vibes', vocab.vibes, 1, 3);
    list('fashion', vocab.fashion, 1, 3);
    if (!vocab.hairColors.has(e.hairColor)) bad(`hairColor: unknown id "${e.hairColor}"`);
    if (!/^#[0-9A-Fa-f]{6}$/.test(e.hairHex || '')) bad(`hairHex "${e.hairHex}" is not #RRGGBB`);
    const s = compact(e.series);
    perSeries.set(s, (perSeries.get(s) || 0) + 1);
    if (perSeries.get(s) > MAX_PER_SERIES) bad(`more than ${MAX_PER_SERIES} characters from "${e.series}"`);
    if (e.anilistId !== undefined || output) {
      if (!Number.isInteger(e.anilistId) || e.anilistId <= 0) bad(`anilistId "${e.anilistId}" is not a positive integer`);
      else if (anilistIds.has(e.anilistId)) bad(`anilistId ${e.anilistId} used twice (also ${anilistIds.get(e.anilistId)})`);
      else anilistIds.set(e.anilistId, where);
    }
    if (output) {
      if (typeof e.image !== 'string' || !e.image.startsWith(IMAGE_PREFIX)) bad(`image must start with ${IMAGE_PREFIX}`);
      if (typeof e.url !== 'string' || !/^https:\/\/anilist\.co\/character\/\d+/.test(e.url)) bad(`bad url "${e.url}"`);
      const order = ['id', 'name', 'series', 'gender', 'hairstyles', 'hairColor', 'hairHex', 'hairNote', 'vibes', 'fashion', 'anilistId', 'image', 'url'];
      const extra = Object.keys(e).filter((k) => !order.includes(k));
      if (extra.length) bad(`unexpected fields: ${extra.join(', ')}`);
    }
  });
  return problems;
}

// ---------------------------------------------------------------------------------------------------------------
// Polite AniList client
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sent = []; // [timestamp, aliasCount]
let pauseUntil = 0;
let httpRequests = 0;

async function waitForBudget(aliases) {
  for (;;) {
    const now = Date.now();
    if (pauseUntil > now) {
      await sleep(pauseUntil - now);
      continue;
    }
    while (sent.length && now - sent[0][0] > 60_000) sent.shift();
    const used = sent.reduce((n, [, a]) => n + a, 0);
    if (used + aliases <= ALIAS_BUDGET || !sent.length) return;
    await sleep(sent[0][0] + 60_000 - now + 250);
  }
}

async function gql(query, aliases) {
  const MAX_ATTEMPTS = 8;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    await waitForBudget(aliases);
    sent.push([Date.now(), aliases]);
    httpRequests++;
    let res;
    try {
      res = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': UA },
        body: JSON.stringify({ query }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (err) {
      const backoff = 2000 * 2 ** (attempt - 1);
      console.warn(`  ! network error (${err.message}); retrying in ${backoff} ms`);
      await sleep(backoff);
      continue;
    }
    const remaining = Number(res.headers.get('x-ratelimit-remaining'));
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('retry-after'));
      const wait = (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 60) * 1000 + 1000;
      console.warn(`  ! HTTP 429 (rate limited); waiting ${Math.round(wait / 1000)} s`);
      pauseUntil = Date.now() + wait;
      continue;
    }
    if (res.status >= 500) {
      const backoff = 3000 * 2 ** (attempt - 1);
      console.warn(`  ! HTTP ${res.status}; retrying in ${backoff} ms`);
      await sleep(backoff);
      continue;
    }
    // The quota is per IP and may be shared with other tools: if it is nearly spent, let it refill.
    if (Number.isFinite(remaining) && remaining <= 2) pauseUntil = Date.now() + 61_000;
    const body = await res.json().catch(() => null);
    if (!body) { // a cut-off or non-JSON reply happens now and then on big batches: retry like a 5xx
      const backoff = 3000 * 2 ** (attempt - 1);
      console.warn(`  ! HTTP ${res.status} without JSON; retrying in ${backoff} ms`);
      await sleep(backoff);
      continue;
    }
    if (body.errors?.length) console.warn(`  ! AniList errors: ${body.errors.map((e) => e.message).join('; ')}`);
    return body.data || {};
  }
  throw new Error('AniList request failed after retries');
}

const FIELDS = `id name { full native alternative } gender image { large } siteUrl
      media(perPage: 5, sort: POPULARITY_DESC) { nodes { title { romaji english } synonyms } }`;

async function fetchByIds(ids) {
  const found = new Map();
  for (let i = 0; i < ids.length; i += ID_CHUNK * 3) {
    const chunks = [];
    for (let j = i; j < Math.min(ids.length, i + ID_CHUNK * 3); j += ID_CHUNK) chunks.push(ids.slice(j, j + ID_CHUNK));
    const query = `query {\n${chunks
      .map((c, k) => `  p${k}: Page(page: 1, perPage: ${c.length}) { characters(id_in: [${c.join(', ')}]) { ${FIELDS} } }`)
      .join('\n')}\n}`;
    const data = await gql(query, chunks.length);
    for (let k = 0; k < chunks.length; k++) for (const c of data[`p${k}`]?.characters || []) found.set(c.id, c);
  }
  return found;
}

async function searchMany(searches) {
  const out = new Map(); // search string -> candidates
  for (let i = 0; i < searches.length; i += SEARCH_BATCH) {
    const batch = searches.slice(i, i + SEARCH_BATCH);
    const query = `query {\n${batch
      .map((s, k) => `  s${k}: Page(page: 1, perPage: ${SEARCH_CANDIDATES}) { characters(search: ${JSON.stringify(s)}) { ${FIELDS} } }`)
      .join('\n')}\n}`;
    const data = await gql(query, batch.length);
    batch.forEach((s, k) => out.set(s, data[`s${k}`]?.characters || []));
    console.log(`  searched ${Math.min(i + SEARCH_BATCH, searches.length)}/${searches.length}`);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Seed file writer: one key per line, arrays of ids kept inline (same layout as the hand-written seed).
function stringifySeed(seeds) {
  const val = (v) => (Array.isArray(v) ? `[${v.map((x) => JSON.stringify(x)).join(', ')}]` : JSON.stringify(v));
  const entry = (e) => `  {\n${Object.entries(e).map(([k, v]) => `    ${JSON.stringify(k)}: ${val(v)}`).join(',\n')}\n  }`;
  return `[\n${seeds.map(entry).join(',\n')}\n]\n`;
}

function genderOf(char) {
  const g = (char.gender || '').toLowerCase();
  if (g === 'male' || g === 'female') return g;
  return g ? 'nonbinary' : null;
}

// ---------------------------------------------------------------------------------------------------------------
async function main() {
  const vocab = loadVocab();

  if (CHECK_ONLY) {
    const data = JSON.parse(readFileSync(OUT, 'utf8'));
    if (!Array.isArray(data)) throw new Error(`${OUT} is not a JSON array`);
    const problems = validateEntries(data, vocab, { output: true });
    const by = (g) => data.filter((e) => e.gender === g).length;
    console.log(`${data.length} entries: ${by('male')} male, ${by('female')} female, ${by('nonbinary')} nonbinary`);
    if (problems.length) {
      console.error(`${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
      process.exit(1);
    }
    console.log('OK: anime.json is valid.');
    return;
  }

  const seeds = JSON.parse(readFileSync(SEED, 'utf8'));
  const seedProblems = validateEntries(seeds, vocab, { output: false });
  if (seedProblems.length) {
    console.error(`Seed file has ${seedProblems.length} problem(s):\n  ${seedProblems.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`Seed: ${seeds.length} characters. Resolving on AniList…`);

  const pinned = seeds.filter((s) => s.anilistId);
  const byId = pinned.length ? await fetchByIds([...new Set(pinned.map((s) => s.anilistId))]) : new Map();
  const toSearch = seeds.filter((s) => !s.anilistId);
  const searchTerms = [...new Set(toSearch.map((s) => s.search || s.name))];
  const bySearch = searchTerms.length ? await searchMany(searchTerms) : new Map();

  const out = [];
  const report = [];
  const dropped = [];
  const warnings = [];
  for (const seed of seeds) {
    const id = kebab(seed.name);
    const rec = { id, name: seed.name, series: seed.series, status: 'dropped', reason: null, anilistId: null, anilistName: null, media: [], warnings: [] };
    let char = null;
    if (seed.anilistId) {
      char = byId.get(seed.anilistId) || null;
      if (!char) rec.reason = `pinned id ${seed.anilistId} not found`;
      else {
        if (!seriesMatch(seed, char).ok) {
          rec.reason = `pinned id ${seed.anilistId} (${char.name?.full}) is not linked to "${seed.series}"`;
          char = null;
        } else if (!nameMatch(seed, char)) rec.warnings.push(`name differs: AniList calls id ${char.id} "${char.name?.full}" (pinned, accepted)`);
      }
    } else {
      const cands = bySearch.get(seed.search || seed.name) || [];
      char = cands.find((c) => seriesMatch(seed, c).ok && nameMatch(seed, c)) || null;
      if (!char) {
        const seen = cands.map((c) => `${c.id} ${c.name?.full} [${c.media?.nodes?.[0]?.title?.english || c.media?.nodes?.[0]?.title?.romaji || '-'}]`);
        rec.reason = cands.length ? `no candidate matches series+name (saw: ${seen.join(' | ')})` : `search "${seed.search || seed.name}" found nothing`;
      }
    }
    if (char) {
      rec.anilistId = char.id;
      rec.anilistName = char.name?.full;
      rec.media = (char.media?.nodes || []).map((m) => m.title?.english || m.title?.romaji);
      const g = genderOf(char);
      if (g && g !== seed.gender) rec.warnings.push(`AniList gender "${char.gender}" vs seed "${seed.gender}"`);
      if (!realImage(char)) {
        rec.reason = `no real AniList image (${char.image?.large})`;
        char = null;
      }
    }
    if (char) {
      rec.status = 'ok';
      if (WRITE_PINS && !seed.anilistId) seed.anilistId = char.id;
      out.push({
        id,
        name: seed.name,
        series: seed.series,
        gender: seed.gender,
        hairstyles: seed.hairstyles,
        hairColor: seed.hairColor,
        hairHex: seed.hairHex.toUpperCase(),
        hairNote: seed.hairNote,
        vibes: seed.vibes,
        fashion: seed.fashion,
        anilistId: char.id,
        image: char.image.large,
        url: char.siteUrl,
      });
    } else dropped.push(`${seed.name} (${seed.series}): ${rec.reason}`);
    for (const w of rec.warnings) warnings.push(`${seed.name}: ${w}`);
    report.push(rec);
  }

  const problems = validateEntries(out, vocab, { output: true });
  const by = (g) => out.filter((e) => e.gender === g).length;
  console.log(`\nVerified ${out.length}/${seeds.length} (${by('male')} male, ${by('female')} female, ${by('nonbinary')} nonbinary) in ${httpRequests} HTTP requests.`);
  if (warnings.length) console.log(`Warnings (${warnings.length}):\n  ${warnings.join('\n  ')}`);
  if (dropped.length) console.log(`Dropped (${dropped.length}):\n  ${dropped.join('\n  ')}`);
  if (REPORT) {
    mkdirSync(dirname(resolve(REPORT)), { recursive: true });
    writeFileSync(resolve(REPORT), JSON.stringify(report, null, 2) + '\n');
    console.log(`Report written to ${resolve(REPORT)}`);
  }
  if (problems.length) {
    console.error(`Output failed validation (${problems.length}):\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  if (DRY_RUN) return console.log('Dry run: nothing written.');
  if (!existsSync(dirname(OUT))) mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
  console.log(`Wrote ${out.length} characters to ${OUT}`);
  if (WRITE_PINS) {
    writeFileSync(SEED, stringifySeed(seeds));
    console.log(`Pinned AniList ids written back to ${SEED}`);
  }
}

main().catch((err) => {
  console.error(err.stack || err.message);
  process.exit(1);
});
