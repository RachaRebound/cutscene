// Browse pages: the hairstyle catalog and the character gallery.
import { h, icon, mount, debounce } from './dom.js';
import { getData, label } from '../data.js';
import { store } from '../state.js';
import { hairCard, characterCard } from './cards.js';
import { openHairstyle, openCharacter } from './details.js';
import { filterChips } from './picker.js';
import { buildSeries, searchSeries, scoreSeries, norm, textHit } from '../engine/series-search.js';

// One search for every page: a name, a title (or its acronym, e.g. "aot"), or a hairstyle all work everywhere.
let seriesCache = null;
function allSeries() {
  const d = getData();
  if (!seriesCache || seriesCache.d !== d) seriesCache = { d, list: buildSeries(d.anime, d.icons) };
  return seriesCache.list;
}
/** Characters that match q by their own name or by the title they come from. */
export function charactersFor(q) {
  const d = getData();
  const hits = new Set([...d.anime, ...d.icons].filter((c) => textHit(c.name, q)));
  // when a name matches, only add titles that match well (not loose typo matches: "gojo" must not bring in JoJo)
  const min = hits.size ? 45 : 1;
  for (const s of searchSeries(allSeries(), q)) if (scoreSeries(s, norm(q)) >= min) for (const c of s.chars) hits.add(c);
  return hits;
}

const PAGE = 48;

function browsePage(main, { kana, title, lead, items, searchText, prepare, filters, sorts, renderItem, emptyText, extraHead }) {
  const state = { q: '', shown: PAGE, sort: sorts[0][0], f: Object.fromEntries(filters.map((f) => [f.key, 'all'])) };
  const search = h('input.input', { type: 'search', placeholder: 'Search', 'aria-label': `Search ${title.toLowerCase()}` });
  const sortSel = h('select.select.select--sm', { 'aria-label': 'Sort by' }, sorts.map(([v, t]) => h('option', { value: v }, t)));
  const count = h('p.result-count', { 'aria-live': 'polite' });
  const grid = h('div.grid.grid--wide');
  const more = h('div.more');
  const bar = h('div.browse__bar');
  const toggle = h('button.btn.btn--sm.btn--ghost.browse__toggle', { type: 'button', 'aria-expanded': 'false', onClick: () => {
    const open = bar.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
  } }, icon('i-filter'), 'Filters');

  const draw = () => {
    const q = state.q.trim().toLowerCase();
    const extra = q && prepare ? prepare(q) : null;
    let list = items.filter((it) => (!q || searchText(it).includes(q) || textHit(searchText(it), q) || (extra && extra(it))) && filters.every((f) => state.f[f.key] === 'all' || f.test(it, state.f[f.key])));
    const sorter = sorts.find((s) => s[0] === state.sort)?.[2];
    if (sorter) list = [...list].sort(sorter);
    grid.textContent = '';
    list.slice(0, state.shown).forEach((it) => grid.append(renderItem(it)));
    count.textContent = `${list.length} of ${items.length}`;
    more.textContent = '';
    if (!list.length) grid.append(h('div.empty', { style: { gridColumn: '1 / -1' } }, h('p', emptyText), h('button.btn.btn--sm.btn--ghost', { type: 'button', onClick: reset }, 'Clear search and filters')));
    if (list.length > state.shown) more.append(h('button.btn.btn--ghost', { type: 'button', onClick: () => { state.shown += PAGE; draw(); } }, `Show more (${list.length - state.shown} left)`));
  };
  const filterRow = h('div.browse__filters');
  const buildFilters = () => {
    filterRow.textContent = '';
    filters.forEach((f) => filterRow.append(h('div.fgroup', h('span.fgroup__label', f.name), filterChips(f.name, [['all', 'All'], ...f.options], state.f[f.key], (v) => { state.f[f.key] = v; state.shown = PAGE; draw(); }))));
  };
  function reset() {
    state.q = ''; search.value = ''; state.shown = PAGE;
    filters.forEach((f) => { state.f[f.key] = 'all'; });
    buildFilters();
    draw();
  }
  search.addEventListener('input', debounce(() => { state.q = search.value; state.shown = PAGE; draw(); }, 160));
  sortSel.addEventListener('change', () => { state.sort = sortSel.value; draw(); });
  buildFilters();
  bar.append(h('div.browse__row', h('label.search', icon('i-search'), search), sortSel, toggle, count), filterRow);

  mount(main,
    h('section.wrap.page-head', h('span.page-head__kana', { 'aria-hidden': 'true' }, kana), h('h1', title), h('p.lead', lead), extraHead || null),
    h('section.wrap', bar, grid, more));
  draw();
}

export function renderHairstyles(main) {
  const d = getData();
  const you = store.profile.faceShape;
  const lengths = Object.entries(d.taste?.labels?.lengths || {});
  const vibes = Object.entries(d.taste?.labels?.vibes || {});
  const sorts = [
    ...(you ? [['fit', `Best for ${label('faceShapes', you).toLowerCase()} faces`, (a, b) => (b.faceShapes?.[you] ?? 0) - (a.faceShapes?.[you] ?? 0) || a.name.localeCompare(b.name)]] : []),
    ['az', 'A to Z', (a, b) => a.name.localeCompare(b.name)],
    ['easy', 'Lowest upkeep first', (a, b) => a.maintenance - b.maintenance || a.name.localeCompare(b.name)],
    ['bold', 'Boldest first', (a, b) => b.daring - a.daring || a.name.localeCompare(b.name)],
  ];
  browsePage(main, {
    kana: 'スタイル',
    title: 'Hairstyles',
    lead: `All ${d.hairstyles.length} cuts, each with face-shape ratings, styling steps and what to tell your barber.${you ? '' : ' Do a style scan to see which suit your face.'}`,
    items: d.hairstyles,
    searchText: (hs) => (hs._q ||= [hs.name, ...(hs.aka || []), hs.description].join(' ').toLowerCase()),
    prepare: (q) => { const ids = new Set([...charactersFor(q)].flatMap((c) => c.hairstyles || [])); return (hs) => ids.has(hs.id); },
    filters: [
      { key: 'length', name: 'Length', options: lengths, test: (hs, v) => hs.length === v },
      { key: 'pres', name: 'Style', options: [['masc', 'Masculine'], ['fem', 'Feminine'], ['unisex', 'Unisex']], test: (hs, v) => hs.presentation === v },
      { key: 'tex', name: 'Works with', options: Object.entries(d.taste?.labels?.textures || {}), test: (hs, v) => (hs.textures || []).includes(v) },
      { key: 'vibe', name: 'Vibe', options: vibes, test: (hs, v) => (hs.vibes?.[v] ?? 0) >= 2 },
    ],
    sorts,
    renderItem: (hs) => hairCard(hs, {
      onClick: () => openHairstyle(hs.id),
      fit: you && (hs.faceShapes?.[you] ?? 0) >= 5 ? 'Great for your face' : null,
    }),
    emptyText: 'No haircuts match those filters.',
  });
}

export function renderCharacters(main, params, query) {
  const d = getData();
  const tab = query.tab === 'people' ? 'people' : 'anime';
  const isAnime = tab === 'anime';
  const items = isAnime ? d.anime : d.icons;
  const tabs = h('div.tabs', { role: 'tablist', 'aria-label': 'Character type', style: { marginTop: '24px', marginBottom: '0' } },
    h('a.tab', { href: '#/characters', role: 'tab', 'aria-selected': String(isAnime) }, icon('i-star'), `Anime (${d.anime.length})`),
    h('a.tab', { href: '#/characters?tab=people', role: 'tab', 'aria-selected': String(!isAnime) }, icon('i-user'), `Real and fictional (${d.icons.length})`));
  const filters = [
    { key: 'gender', name: 'Gender', options: [['male', 'Male'], ['female', 'Female']], test: (c, v) => c.gender === v },
    ...(isAnime ? [] : [{ key: 'kind', name: 'Type', options: [['irl', 'Real people'], ['fictional', 'Fictional']], test: (c, v) => c.kind === v }]),
  ];
  browsePage(main, {
    kana: 'キャラ',
    title: 'Characters',
    lead: 'Anime characters, real people and fictional icons, each with the haircut they are known for. Open one and add their hair to your picks.',
    extraHead: tabs,
    items,
    searchText: (c) => (c._q ||= [c.name, c.series, c.knownFor, c.country, ...(c.hairstyles || []).map((id) => d.hairById.get(id)?.name)].filter(Boolean).join(' ').toLowerCase()),
    prepare: (q) => { const hits = charactersFor(q); return (c) => hits.has(c) || [...hits].some((h) => h.id === c.id && h.kind === c.kind); },
    filters,
    sorts: [
      ['az', 'A to Z', (a, b) => a.name.localeCompare(b.name)],
      ...(isAnime ? [['series', 'By series', (a, b) => (a.series || '').localeCompare(b.series || '') || a.name.localeCompare(b.name)]] : []),
      ['hair', 'By haircut', (a, b) => (d.hairById.get(a.hairstyles?.[0])?.name || '').localeCompare(d.hairById.get(b.hairstyles?.[0])?.name || '')],
    ],
    renderItem: (c) => characterCard(c, { onClick: () => openCharacter(c.kind, c.id) }),
    emptyText: 'Nobody matches that search.',
  });
}
