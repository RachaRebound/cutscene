#!/usr/bin/env node
// tools/fetch-wiki.mjs: builds public/data/icons.json from tools/seeds/icons-seed.json.
//
// For every seed entry it asks the Wikipedia REST summary API about the entry's article (`wiki` title),
// keeps the article URL and keeps the lead image only if it is a free file on Wikimedia Commons. Local
// en.wikipedia files (non-free and fair-use posters, game art and the like) are rejected, so `image` becomes null.
// Attribution (author / license / source page) comes from the Commons API.
//
// Zero dependencies: Node 18+ (global fetch). Polite: at most 2 requests per second across all hosts,
// retries 429/5xx with back-off (honours Retry-After), and sends a descriptive User-Agent.
//
// Usage (from the project root):
//   node tools/fetch-wiki.mjs                  fetch everything (about 3 requests per entry)
//   node tools/fetch-wiki.mjs --reuse          reuse image/url of ids already in the output, fetch only new ids
//   node tools/fetch-wiki.mjs --only a,b       refetch only these ids, reuse the rest from the existing output
//   options: --seed <file>  --out <file>  --report <file.json>  (report lists resolved titles + descriptions)
//
// Seed format: a JSON array of icons.json entries WITHOUT image / imageCredit / url, plus:
//   "wiki":    English Wikipedia article title (spaces or underscores), e.g. "Lisa (rapper)"
//   "noImage": true   (optional) never use the article's lead image (e.g. it does not show the character)
//   "url":     (optional) the character's page when there is no Wikipedia article (e.g. a game wiki); skips Wikipedia
//
// Image size: Wikimedia now only renders thumbnails at standard widths (…, 330, 500, 960, …); a 480px request
// returns HTTP 400. So the target is the nearest standard step, 500px. Images narrower than that use the original.
// All image URLs point at upload.wikimedia.org (the host the site's CSP allows), never thumb.wikimedia.org.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const UA = 'CutsceneStudentProject/1.0 (educational, non-commercial)';
const MIN_GAP_MS = 550; // ≤ 2 requests / second
const THUMB_WIDTH = 500; // nearest standard Wikimedia thumbnail step to ~480px
const COMMONS_PREFIX = 'https://upload.wikimedia.org/wikipedia/commons/';

// ---------------------------------------------------------------------------------------------------------------
// CLI
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const SEED = resolve(ROOT, opt('--seed', 'tools/seeds/icons-seed.json'));
const OUT = resolve(ROOT, opt('--out', 'public/data/icons.json'));
const REPORT = opt('--report', null);
const ONLY = new Set((opt('--only', '') || '').split(',').map((s) => s.trim()).filter(Boolean));
const REUSE = args.includes('--reuse') || ONLY.size > 0;

// ---------------------------------------------------------------------------------------------------------------
// Polite HTTP
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastRequestAt = 0;
let requestCount = 0;

async function politeFetch(url, { method = 'GET', accept = 'application/json', redirect = 'follow' } = {}) {
  const MAX_ATTEMPTS = 6;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const wait = lastRequestAt + MIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();
    requestCount++;
    let res;
    try {
      res = await fetch(url, {
        method,
        redirect,
        headers: { 'User-Agent': UA, Accept: accept },
        signal: AbortSignal.timeout(30_000),
      });
    } catch (err) {
      if (attempt === MAX_ATTEMPTS) throw err;
      const backoff = 1500 * 2 ** (attempt - 1);
      console.warn(`  ! network error (${err.message}); retrying in ${backoff} ms`);
      await sleep(backoff);
      continue;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < MAX_ATTEMPTS) {
      const retryAfter = Number(res.headers.get('retry-after'));
      const backoff = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000 * 2 ** (attempt - 1);
      console.warn(`  ! HTTP ${res.status} for ${url.slice(0, 90)}…; retrying in ${backoff} ms`);
      await res.body?.cancel().catch(() => {});
      await sleep(Math.min(backoff, 60_000));
      continue;
    }
    return res;
  }
  throw new Error('unreachable');
}

// ---------------------------------------------------------------------------------------------------------------
// Commons helpers

// Accepts upload.wikimedia.org or thumb.wikimedia.org Commons URLs, original or /thumb/ form.
// Returns { hash1, hash2, file } where `file` is the URL-encoded file name segment, or null if not Commons.
function parseCommonsUrl(src) {
  if (!src) return null;
  const clean = src.split(/[?#]/)[0];
  const m = clean.match(
    /^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?([0-9a-f])\/([0-9a-f]{2})\/([^/]+)/,
  );
  return m ? { hash1: m[1], hash2: m[2], file: m[3] } : null;
}

const isLocalEnFile = (src) => /^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/en\//.test(src || '');

// Commons stores File:Some_name.jpg under md5(name) folders: /a/ab/Some_name.jpg
function commonsPath(name) {
  const file = String(name).replace(/^File:/i, '').trim().replace(/ /g, '_');
  const md5 = createHash('md5').update(file).digest('hex');
  return { hash1: md5[0], hash2: md5.slice(0, 2), file: encodeURIComponent(file) };
}

function originalUrl({ hash1, hash2, file }) {
  return `${COMMONS_PREFIX}${hash1}/${hash2}/${file}`;
}

function thumbUrl({ hash1, hash2, file }, width) {
  const ext = file.split('.').pop().toLowerCase();
  let name = `${width}px-${file}`;
  if (ext === 'svg') name += '.png';
  else if (ext === 'tif' || ext === 'tiff') name = `lossy-page1-${width}px-${file}.jpg`;
  else if (!['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) return null; // unclear pattern
  return `${COMMONS_PREFIX}thumb/${hash1}/${hash2}/${file}/${name}`;
}

// The API's own thumbnail, moved to upload.wikimedia.org and stripped of tracking parameters.
function apiThumbOnUploadHost(src) {
  if (!src) return null;
  const clean = src.split(/[?#]/)[0].replace(/^https:\/\/thumb\.wikimedia\.org\//, 'https://upload.wikimedia.org/');
  return clean.startsWith(COMMONS_PREFIX) ? clean : null;
}

async function verifyImage(url) {
  try {
    const res = await politeFetch(url, { method: 'HEAD', accept: 'image/*', redirect: 'manual' });
    const type = res.headers.get('content-type') || '';
    return res.status === 200 && type.startsWith('image/');
  } catch {
    return false;
  }
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
function htmlToText(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+|#39);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

// Artist fields are HTML and sometimes a whole "Creator" infobox; keep just the name.
// `uploader` is the file's original uploader, used when the file is credited only as "Own work".
function cleanAuthor(artistHtml, creditHtml, uploader) {
  // Commons templates repeat their text in hidden spans ("Unknown author<span style="display: none;">Unknown author</span>").
  const html = String(artistHtml || '').replace(/<(span|div)\b[^>]*display:\s*none[^>]*>[\s\S]*?<\/\1>/gi, '');
  let text = htmlToText(html);
  if (text.length > 100) {
    const fn = html.match(/class="[^"]*\bfn\b[^"]*"[^>]*>([\s\S]*?)<\/(?:span|div|td|bdi)>/i);
    const firstLink = html.match(/<a\b[^>]*>([\s\S]*?)<\/a>/i);
    text = htmlToText(fn?.[1] || firstLink?.[1] || text);
    if (text.length > 100) text = `${text.slice(0, 97).trim()}…`;
  }
  text = text
    .replace(/\s*\((?:talk|contribs)\)/gi, '')
    .replace(/^(?:File:)?[^:]+?\.(?:jpe?g|png|gif|tiff?|webp|svg):\s*(.+?)\s+derivative work:\s*(.+)$/i, '$1 (derivative work: $2)')
    .replace(/\s+Reproduction Number:.*$/i, '') // Library of Congress catalogue details
    .replace(/^https?:\/\/(?:www\.)?flickr\.com\/(?:photos|people)\/([^/\s]+)\/?$/i, 'Flickr user $1')
    .trim();
  if (!text) {
    const credit = htmlToText(creditHtml);
    text = /^own work$/i.test(credit) && uploader ? `${uploader} (own work)` : credit;
  }
  if (!text || text.length > 100) text = 'Unknown author (see source)';
  return text;
}

// Original (first) uploader of a Commons file; only needed for "Own work" files without an Artist field.
async function fetchOriginalUploader(title) {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.search = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', prop: 'imageinfo', iiprop: 'user', iilimit: '50', titles: title,
  }).toString();
  const res = await politeFetch(url.toString());
  if (!res.ok) return null;
  const versions = (await res.json()).query?.pages?.[0]?.imageinfo || [];
  return versions.length ? versions[versions.length - 1].user : null; // newest first, so the last is the original
}

async function fetchCommonsCredits(fileSegments) {
  // fileSegments: URL-encoded file names → Map(fileSegment → { author, license, source } | null)
  const result = new Map();
  const titleOf = (seg) => `File:${decodeURIComponent(seg).replace(/_/g, ' ')}`;
  const unique = [...new Set(fileSegments)];
  for (let i = 0; i < unique.length; i += 40) {
    const batch = unique.slice(i, i + 40);
    const url = new URL('https://commons.wikimedia.org/w/api.php');
    url.search = new URLSearchParams({
      action: 'query',
      format: 'json',
      formatversion: '2',
      prop: 'imageinfo',
      iiprop: 'extmetadata',
      iiextmetadatafilter: 'Artist|Credit|LicenseShortName|NonFree',
      titles: batch.map(titleOf).join('|'),
    }).toString();
    const res = await politeFetch(url.toString());
    if (!res.ok) throw new Error(`Commons API HTTP ${res.status}`);
    const data = await res.json();
    const normalized = new Map((data.query?.normalized || []).map((n) => [n.from, n.to]));
    const pages = new Map((data.query?.pages || []).map((p) => [p.title, p]));
    for (const seg of batch) {
      const requested = titleOf(seg);
      const page = pages.get(normalized.get(requested) || requested);
      const meta = page?.imageinfo?.[0]?.extmetadata;
      const license = htmlToText(meta?.LicenseShortName?.value);
      const nonFree = String(meta?.NonFree?.value || '').toLowerCase() === 'true';
      if (!page || page.missing || page.imagerepository !== 'local' || !meta || !license || nonFree) {
        result.set(seg, null);
        continue;
      }
      const ownWorkOnly = !htmlToText(meta.Artist?.value) && /^own work$/i.test(htmlToText(meta.Credit?.value));
      const uploader = ownWorkOnly ? await fetchOriginalUploader(page.title) : null;
      result.set(seg, {
        author: cleanAuthor(meta.Artist?.value, meta.Credit?.value, uploader),
        license,
        source: `https://commons.wikimedia.org/wiki/File:${seg}`,
      });
    }
  }
  return result;
}

// ---------------------------------------------------------------------------------------------------------------
// Optional vocabulary check against docs/DATA_SCHEMA.md (warnings only)
function loadVocab() {
  const file = resolve(ROOT, 'docs/DATA_SCHEMA.md');
  if (!existsSync(file)) return null;
  const md = readFileSync(file, 'utf8');
  const section = (heading) => {
    const start = md.indexOf(heading);
    if (start < 0) return '';
    const next = md.indexOf('\n### ', start + heading.length);
    const next2 = md.indexOf('\n----', start + heading.length);
    const end = Math.min(...[next, next2].filter((n) => n > 0), md.length);
    return md.slice(start + heading.length, end);
  };
  const ticked = (text) => new Set([...text.matchAll(/`([^`]+)`/g)].flatMap((m) => m[1].split(/,\s*/)).map((s) => s.trim()).filter(Boolean));
  const vibes = new Set([...section('### vibes').matchAll(/^\|\s*([a-z][a-z-]*)\s*\|/gm)].map((m) => m[1]).filter((v) => v !== 'id'));
  const hairstyles = new Set([...md.matchAll(/^([a-z0-9-]+) \| [^|]+\| [a-z-]+ \| [a-z]+\s*$/gm)].map((m) => m[1]));
  return { vibes, hairstyles, fashion: ticked(section('### fashion')), hairColors: ticked(section('### hairColors')) };
}

function checkEntry(e, vocab) {
  const problems = [];
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(e.id || '')) problems.push('id is not kebab-case');
  if (!['irl', 'fictional'].includes(e.kind)) problems.push(`bad kind ${e.kind}`);
  if (!['male', 'female', 'nonbinary'].includes(e.gender)) problems.push(`bad gender ${e.gender}`);
  if (!e.wiki && !e.url) problems.push('missing wiki title');
  if (!/^#[0-9A-F]{6}$/i.test(e.hairHex || '')) problems.push('hairHex must be #RRGGBB');
  if (!vocab) return problems;
  const list = (field, set, min, max) => {
    const v = e[field];
    if (!Array.isArray(v) || v.length < min || v.length > max) problems.push(`${field} needs ${min}–${max} items`);
    for (const id of v || []) if (!set.has(id)) problems.push(`unknown ${field} id "${id}"`);
  };
  list('hairstyles', vocab.hairstyles, 1, 5);
  list('vibes', vocab.vibes, 1, 3);
  list('fashion', vocab.fashion, 1, 3);
  if (!vocab.hairColors.has(e.hairColor)) problems.push(`unknown hairColor "${e.hairColor}"`);
  return problems;
}

// ---------------------------------------------------------------------------------------------------------------
async function main() {
  const seed = JSON.parse(readFileSync(SEED, 'utf8'));
  if (!Array.isArray(seed)) throw new Error('seed must be a JSON array');
  const vocab = loadVocab();
  const ids = new Set();
  let seedProblems = 0;
  for (const e of seed) {
    const problems = checkEntry(e, vocab);
    if (ids.has(e.id)) problems.push('duplicate id');
    ids.add(e.id);
    for (const p of problems) console.warn(`  ! seed ${e.id}: ${p}`);
    seedProblems += problems.length;
  }
  if (seedProblems) console.warn(`! ${seedProblems} seed problem(s) found; continuing anyway`);

  const previous = new Map();
  if (REUSE && existsSync(OUT)) {
    for (const e of JSON.parse(readFileSync(OUT, 'utf8'))) previous.set(e.id, e);
  }

  const resolved = []; // { entry, url, image, file, note, title, description }
  for (const [i, entry] of seed.entries()) {
    const tag = `[${String(i + 1).padStart(3)}/${seed.length}] ${entry.id}`;
    const prev = previous.get(entry.id);
    if (prev && !ONLY.has(entry.id) && prev.url) {
      const image = entry.noImage ? null : prev.image;
      resolved.push({ entry, url: prev.url, image, credit: image ? prev.imageCredit : null, reused: true });
      continue;
    }
    if (entry.url) { // no Wikipedia article (e.g. game characters): link the given page; the picture comes from tools/fetch-fandom.mjs
      resolved.push({ entry, url: entry.url, image: null, note: 'page given in seed' });
      continue;
    }
    const title = String(entry.wiki).trim().replace(/ /g, '_');
    const res = await politeFetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`);
    if (!res.ok) {
      console.error(`${tag}: ✗ summary HTTP ${res.status} for "${entry.wiki}"`);
      resolved.push({ entry, url: null, image: null, note: `summary HTTP ${res.status}` });
      continue;
    }
    const s = await res.json();
    const info = { entry, title: s.titles?.canonical, description: s.description || '', url: s.content_urls?.desktop?.page || null };
    if (s.type === 'disambiguation') {
      console.error(`${tag}: ✗ "${entry.wiki}" is a disambiguation page; refine the title`);
      resolved.push({ ...info, image: null, note: 'disambiguation' });
      continue;
    }
    // "commonsFile" in the seed picks a specific Commons file instead of the article's lead image.
    const pinned = entry.commonsFile ? commonsPath(entry.commonsFile) : null;
    const src = pinned ? originalUrl(pinned) : s.originalimage?.source || s.thumbnail?.source || '';
    const commons = parseCommonsUrl(src);
    if (pinned) s.originalimage = { source: src, width: THUMB_WIDTH + 1 };
    let image = null;
    let note;
    if (entry.noImage) note = 'noImage set in seed';
    else if (!src) note = 'article has no lead image';
    else if (isLocalEnFile(src)) note = 'lead image is a local (non-free) en.wikipedia file';
    else if (!commons) note = `lead image not on Commons: ${src.split('?')[0]}`;
    else {
      const width = s.originalimage?.width || 0;
      const candidates = [
        width > THUMB_WIDTH ? thumbUrl(commons, THUMB_WIDTH) : originalUrl(commons),
        apiThumbOnUploadHost(s.thumbnail?.source),
      ].filter((u, k, all) => u && all.indexOf(u) === k);
      for (const candidate of candidates) {
        if (await verifyImage(candidate)) {
          image = candidate;
          break;
        }
      }
      note = image ? 'commons image verified' : 'commons image failed verification';
    }
    console.log(`${tag}: ${image ? '✓' : '·'} ${info.title} | ${info.description} | ${note}`);
    resolved.push({ ...info, image, file: image ? commons.file : null, note });
  }

  // Attribution for every newly accepted Commons file (batched; reused entries keep their credit).
  const fresh = resolved.filter((r) => r.image && !r.reused);
  const credits = await fetchCommonsCredits(fresh.map((r) => r.file));
  for (const r of fresh) {
    r.credit = credits.get(r.file) || null;
    if (!r.credit) {
      console.warn(`  ! ${r.entry.id}: no usable Commons license metadata; dropping image`);
      r.image = null;
      r.note = 'no license metadata';
    }
  }

  const output = resolved.map(({ entry: e, url, image, credit }) => ({
    id: e.id,
    name: e.name,
    kind: e.kind,
    knownFor: e.knownFor,
    country: e.kind === 'irl' ? e.country : null, // the schema keeps the key; null when it does not apply
    gender: e.gender,
    hairstyles: e.hairstyles,
    hairColor: e.hairColor,
    hairHex: e.hairHex.toUpperCase(),
    hairNote: e.hairNote,
    vibes: e.vibes,
    fashion: e.fashion,
    image: image || null,
    imageCredit: image ? credit : null,
    url,
  }));

  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, `${JSON.stringify(output, null, 2)}\n`);

  const irl = output.filter((e) => e.kind === 'irl');
  const fic = output.filter((e) => e.kind === 'fictional');
  console.log(
    `\nWrote ${output.length} entries to ${OUT}\n` +
      `  irl: ${irl.length} (${irl.filter((e) => e.image).length} with image)\n` +
      `  fictional: ${fic.length} (${fic.filter((e) => e.image).length} with image)\n` +
      `  missing url: ${output.filter((e) => !e.url).map((e) => e.id).join(', ') || 'none'}\n` +
      `  HTTP requests made: ${requestCount}`,
  );

  if (REPORT) {
    const report = resolved.map((r) => ({
      id: r.entry.id,
      wiki: r.entry.wiki,
      resolvedTitle: r.title ?? null,
      description: r.description ?? null,
      image: r.image || null,
      note: r.reused ? 'reused from previous output' : r.note,
    }));
    writeFileSync(resolve(REPORT), `${JSON.stringify(report, null, 2)}\n`);
    console.log(`  report: ${resolve(REPORT)}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
