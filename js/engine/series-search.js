/**
 * CUTSCENE: anime / film / game title search for the Films page.
 *
 *   buildSeries(anime, icons)   one entry per title: { key, title, type, chars, terms }
 *   searchSeries(list, query)   matches, best first
 *
 * Forgiving on purpose: case, spaces and punctuation are ignored ("rezero" finds Re:Zero, "kon" finds K-On!),
 * acronyms work ("aot", "sao", "hxh", "gta sa"), common nicknames are listed in ALIASES ("jjk", "kny", "fma"),
 * and a small typo is forgiven ("naurto", "bleech").
 */

/** Lowercase, no accents, letters and digits only. */
export const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Nicknames and other names people type. Keys are titles as they appear in the data (any case/punctuation).
const ALIASES = {
  'Attack on Titan': ['aot', 'snk', 'shingeki no kyojin'],
  'Genshin Impact': ['genshin', 'gi'],
  'Honkai: Star Rail': ['hsr', 'star rail', 'honkai'],
  'Zenless Zone Zero': ['zzz', 'zenless'],
  'Blue Archive': ['ba', 'bluearchive'],
  'Goddess of Victory: NIKKE': ['nikke'],
  'Arena of Valor': ['rov', 'aov', 'realm of valor', 'liên quân'],
  'Free Fire': ['ff', 'freefire', 'garena free fire'],
  'Umamusume: Pretty Derby': ['uma', 'umamusume', 'uma musume'],
  'Like a Dragon': ['yakuza', 'rgg', 'ryu ga gotoku'],
  'Arcane': ['league of legends', 'lol'],
  'Jujutsu Kaisen': ['jjk'],
  'My Hero Academia': ['mha', 'bnha', 'boku no hero academia'],
  'Demon Slayer': ['kny', 'kimetsu no yaiba'],
  'One-Punch Man': ['opm'],
  'Hunter x Hunter': ['hxh'],
  "JoJo's Bizarre Adventure": ['jojo', 'jjba'],
  'Fullmetal Alchemist': ['fma', 'fmab', 'brotherhood'],
  'Dragon Ball': ['dbz', 'dbs', 'dragon ball z', 'dragon ball super'],
  'Neon Genesis Evangelion': ['eva', 'evangelion'],
  'Chainsaw Man': ['csm'],
  'Sword Art Online': ['sao'],
  'The Seven Deadly Sins': ['7ds', 'sds', 'nanatsu no taizai'],
  'The Quintessential Quintuplets': ['5toubun', 'gotoubun', 'quintuplets', '5 toubun no hanayome'],
  "Kuroko's Basketball": ['knb', 'kuroko no basket'],
  'Cyberpunk: Edgerunners': ['edgerunners', 'cpe'],
  'Tokyo Revengers': ['tokrev'],
  'Blue Lock': ['bllk'],
  'Oshi no Ko': ['onk'],
  'Spy x Family': ['sxf', 'spy family'],
  'Re:Zero': ['re zero', 'rezero kara hajimeru isekai seikatsu'],
  'Bocchi the Rock!': ['btr', 'bocchi'],
  'Kaguya-sama: Love is War': ['kaguya'],
  "Frieren: Beyond Journey's End": ['frieren', 'sousou no frieren'],
  'The Apothecary Diaries': ['kusuriya no hitorigoto', 'apothecary'],
  'Blue Exorcist': ['ao no exorcist'],
  'Fate/stay night': ['fsn', 'ubw', 'unlimited blade works', 'heavens feel'],
  'Fate/Grand Order': ['fgo'],
  'Mob Psycho 100': ['mp100'],
  'Hajime no Ippo': ['ippo', 'fighting spirit'],
  'Naruto': ['naruto shippuden', 'shippuden'],
  'Bleach': ['tybw', 'thousand year blood war'],
  'Grand Theft Auto: San Andreas': ['gta', 'gta sa', 'gtasa'],
  'The Legend of Zelda': ['zelda', 'botw', 'totk'],
  'Final Fantasy VII': ['ff7', 'ffvii', 'final fantasy 7'],
  'Devil May Cry': ['dmc'],
  'Resident Evil': ['biohazard'],
  'Yakuza': ['rgg'],
  'God of War': ['gow'],
  'Street Fighter': ['sf6', 'sf'],
  'Cyberpunk 2077': ['cp2077', '2077'],
  'NieR: Automata': ['nier'],
  'The Last of Us': ['tlou'],
  'Game of Thrones': ['got'],
  'Pirates of the Caribbean': ['potc'],
  'Spider-Man: Into the Spider-Verse': ['spiderverse', 'spider verse', 'itsv'],
  'My Dress-Up Darling': ['sono bisque doll', 'bisque doll'],
  'Darling in the Franxx': ['ditf', 'franxx'],
  'Mo Dao Zu Shi': ['mdzs', 'grandmaster of demonic cultivation'],
  'Kaiju No. 8': ['kaiju 8'],
  'Sailor Moon': ['bishoujo senshi sailor moon'],
  'Food Wars! Shokugeki no Soma': ['shokugeki', 'food wars'],
  'Baki': ['baki hanma', 'grappler baki'],
  'Persona 5': ['p5'], 'Persona 4': ['p4'], 'Persona 3': ['p3'],
  'Marvel comics & films': ['marvel', 'mcu', 'avengers'],
  'X-Men': ['xmen', 'x men'],
  'DC comics & films': ['dc', 'dceu', 'justice league'],
};
const ALIAS_BY_KEY = new Map(Object.entries(ALIASES).map(([t, a]) => [norm(t), a.map(norm)]));
const SMALL = new Set(['the', 'of', 'no', 'a', 'an', 'and', 'in', 'to', 'wa', 'ga']);

/** "Attack on Titan" -> ["aot", "at"]; "Mob Psycho 100" -> ["mp100"]; "Hunter x Hunter" -> ["hxh", "hh"]. */
export function acronyms(title) {
  const words = String(title).replace(/'s\b/gi, '').split(/[\s\-:/.!?&,()]+/).filter(Boolean);
  const initial = (w) => (/^\d+$/.test(w) ? w : norm(w)[0] || '');
  const all = words.map(initial).join('');
  const big = words.filter((w) => !SMALL.has(w.toLowerCase())).map(initial).join('');
  return [...new Set([all, big].filter((a) => a.length >= 2))];
}

const TYPE_WORDS = [
  [/game/i, 'Game'], [/comics?/i, 'Comics'], [/\bTV\b|series|show/i, 'Series'], [/film|movie|pixar|disney/i, 'Movie'], [/books?/i, 'Series'],
];
/** The kinds of title the Films page can filter by, in menu order. */
export const SERIES_TYPES = ['Anime', 'Movie', 'Series', 'Game', 'Comics'];
const typeOf = (text) => TYPE_WORDS.find(([re]) => re.test(text))?.[1] || 'Movie';

/** Loose text match: ignores case, spaces and punctuation ("gojo" in "Satoru Gojo", "pixie" in "Long Pixie"). */
export function textHit(text, q) {
  const nq = norm(q);
  return nq.length > 0 && norm(text).includes(nq);
}

/**
 * Titles from the character data. Anime characters use `series`; fictional icons use the title part of `knownFor`
 * ("Grand Theft Auto: San Andreas (game)", "Arcane / League of Legends" counts for both); actors list their films in
 * brackets ("Actor (Fight Club, Troy)"), so each of those films lists them too.
 */
export function buildSeries(anime = [], icons = []) {
  const map = new Map();
  const add = (title, type, c) => {
    const t = String(title || '').trim();
    if (!t) return;
    const key = norm(t);
    if (!key) return;
    let s = map.get(key);
    if (!s) map.set(key, (s = { key, title: t, type, chars: [] }));
    if (!s.chars.includes(c)) s.chars.push(c);
  };
  for (const c of anime) add(c.series, 'Anime', c);
  for (const c of icons) {
    const kf = String(c.knownFor || '');
    const inBrackets = kf.match(/\(([^)]*)\)/)?.[1] || '';
    // every bracket counts for the type: "Arena of Valor (RoV) (game)" is a game
    const allBrackets = [...kf.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]).join(' ');
    if (c.kind === 'fictional') {
      const title = kf.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
      for (const part of title.split(/\s+\/\s+/)) add(part, typeOf(allBrackets || kf), c);
    } else if (/^[^(]*\bact(or|ress)\b[^(]*\(/i.test(kf) && !/wrestler/i.test(kf)) {
      for (const film of inBrackets.split(/\s*,\s*/)) add(film, 'Movie', c);
    }
  }
  for (const s of map.values()) {
    s.terms = { name: s.key, aliases: ALIAS_BY_KEY.get(s.key) || [], acr: acronyms(s.title) };
  }
  return [...map.values()];
}

// Edit distance where swapping two neighbouring letters counts as one typo ("naurto" -> "naruto").
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

/** How well one title matches a normalized query (0 = no match). */
export function scoreSeries(s, q) {
  if (!q) return 1;
  const { name, aliases, acr } = s.terms;
  if (name === q || aliases.includes(q)) return 100;
  if (acr.includes(q)) return 90;
  if (name.startsWith(q) || aliases.some((a) => a.startsWith(q))) return 80;
  if (name.includes(q) || aliases.some((a) => a.includes(q))) return 60;
  if (q.length >= 2 && acr.some((a) => a.startsWith(q))) return 45;
  if (q.length >= 4) {
    const max = q.length >= 7 ? 2 : 1;
    const near = [name, ...aliases].some((t) => lev(q, t.slice(0, q.length), max) <= max || lev(q, t, max) <= max);
    if (near) return 30;
  }
  return 0;
}

/** Titles matching `query`, best first (bigger casts break ties). An empty query lists everything by cast size. */
export function searchSeries(list, query) {
  const q = norm(query);
  return list
    .map((s) => ({ s, score: scoreSeries(s, q) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || b.s.chars.length - a.s.chars.length || a.s.title.localeCompare(b.s.title))
    .map((r) => r.s);
}
