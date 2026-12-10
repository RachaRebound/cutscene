// Game characters (playable casts plus notable NPCs) for tools/seeds/icons-seed.json, with their official art listed in
// tools/seeds/fandom-seed.json (fetched by tools/fetch-fandom.mjs). Skips ids already present.
// Row: [game, name, gender, hairstyles, hairColor, hairHex, hairNote, vibes, fashion, wikiTitle?]
// Rows for more games live in games-rows-*.mjs and are imported below.
import fs from 'node:fs';
import { ROWS as R1 } from './games-rows-1.mjs';
import { ROWS as R2 } from './games-rows-2.mjs';

export const GAMES = {
  genshin: { title: 'Genshin Impact (game)', wiki: 'genshin-impact', wikiName: 'Genshin Impact Wiki' },
  hsr: { title: 'Honkai: Star Rail (game)', wiki: 'honkai-star-rail', wikiName: 'Honkai: Star Rail Wiki' },
  zzz: { title: 'Zenless Zone Zero (game)', wiki: 'zenless-zone-zero', wikiName: 'Zenless Zone Zero Wiki' },
  ba: { title: 'Blue Archive (game)', wiki: 'bluearchive', wikiName: 'Blue Archive Wiki' },
  nikke: { title: 'Goddess of Victory: NIKKE (game)', wiki: 'nikke-goddess-of-victory-international', wikiName: 'NIKKE Wiki' },
  rov: { title: 'Arena of Valor (RoV) (game)', wiki: 'arenaofvalor', wikiName: 'Arena of Valor Wiki' },
  ff: { title: 'Free Fire (game)', wiki: 'freefire', wikiName: 'Free Fire Wiki' },
  fortnite: { title: 'Fortnite (game)', wiki: 'fortnite', wikiName: 'Fortnite Wiki' },
  uma: { title: 'Umamusume: Pretty Derby (game)', wiki: 'umamusume', wikiName: 'Umamusume Wiki' },
};

const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/['".]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const ICONS = 'tools/seeds/icons-seed.json';
const FANDOM = 'tools/seeds/fandom-seed.json';

export function addGames(rows, games = GAMES) {
  const icons = JSON.parse(fs.readFileSync(ICONS, 'utf8'));
  const fandom = JSON.parse(fs.readFileSync(FANDOM, 'utf8'));
  const have = new Set(icons.map((e) => e.id));
  const haveRef = new Set(fandom.map((e) => e.id));
  let n = 0;
  for (const [game, name, gender, hairstyles, hairColor, hairHex, hairNote, vibes, fashion, wikiTitle] of rows) {
    const g = games[game];
    if (!g) throw new Error(`unknown game ${game} for ${name}`);
    const id = `${slug(name)}-${game}`;
    const title = wikiTitle || name;
    const url = `https://${g.wiki}.fandom.com/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
    if (!have.has(id)) {
      icons.push({ id, name, kind: 'fictional', knownFor: g.title, country: null, gender, hairstyles, hairColor, hairHex, hairNote, vibes, fashion, url });
      have.add(id);
      n++;
    }
    if (!haveRef.has(id)) { fandom.push({ id, wiki: g.wiki, wikiName: g.wikiName, title }); haveRef.add(id); }
  }
  fs.writeFileSync(ICONS, JSON.stringify(icons, null, 2) + '\n');
  fs.writeFileSync(FANDOM, '[\n' + fandom.map((e) => '  ' + JSON.stringify(e).replace(/":/g, '": ').replace(/,"/g, ', "').replace(/^\{/, '{ ').replace(/\}$/, ' }')).join(',\n') + '\n]\n');
  return n;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1].endsWith('games-add.mjs')) {
  const n = addGames([...R1, ...R2]);
  const m = await addFranchises();
  console.log(`added ${n} game characters and ${m} more for short games, films and series`);
}

// Older games, films and series that were short of characters (games-rows-3.mjs keeps their exact titles).
export async function addFranchises() {
  const { ROWS, FRANCHISES } = await import('./games-rows-3.mjs');
  return addGames(ROWS, FRANCHISES);
}

// Batch 4 (2026-12-10): the rest of each game's current cast, read from the official wiki portraits.
export async function addBatch4() {
  const m = await import('./games-rows-4.mjs');
  return addGames([...m.ROWS, ...m.BA, ...m.ROV, ...m.FF, ...m.NIKKE, ...m.UMA]);
}
