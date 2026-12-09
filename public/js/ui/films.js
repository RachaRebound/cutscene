// Films page: search an anime, film, game or show by name and see everyone from it on the site.
import { h, icon, mount, debounce, picture } from './dom.js';
import { getData } from '../data.js';
import { openCharacter, wheelSideways } from './details.js';
import { buildSeries, searchSeries, textHit, SERIES_TYPES } from '../engine/series-search.js';

const PAGE = 24;
let cache = null;

function seriesList() {
  const d = getData();
  if (!cache || cache.d !== d) cache = { d, list: buildSeries(d.anime, d.icons) };
  return cache.list;
}

function seriesCard(s) {
  const n = s.chars.length;
  const word = s.chars.some((c) => c.kind === 'irl') ? (n === 1 ? 'person' : 'people') : (n === 1 ? 'character' : 'characters');
  return h('article.film',
    h('header.film__head',
      h('h2.film__title', s.title),
      h('span.tag', s.type),
      h('span.film__count', `${n} ${word}`)),
    h('div.who-wears', { onWheel: wheelSideways }, s.chars.map((c) => h('button', { type: 'button', title: c.name, onClick: () => openCharacter(c.kind, c.id) },
      picture({ src: c.image, alt: '', phColor: c.hairHex, phText: c.name.slice(0, 2) }), h('span', c.name)))));
}

export function renderFilms(main, params, query) {
  const list = seriesList();
  const state = { q: query.q || '', type: SERIES_TYPES.includes(query.type) ? query.type : 'All', shown: PAGE };
  const search = h('input.input', { type: 'search', value: state.q, placeholder: 'Try "aot", "rezero" or "gta sa"', 'aria-label': 'Search anime, movies, series and games', autocomplete: 'off' });
  const count = h('p.result-count', { 'aria-live': 'polite' });
  const results = h('div.films');
  const more = h('div.more');

  const draw = () => {
    const q = state.q.trim();
    let found = searchSeries(list, q);
    if (q) {
      // a character name or a hairstyle also finds the titles it appears in
      const d = getData();
      const hair = new Set(d.hairstyles.filter((hs) => textHit([hs.name, ...(hs.aka || [])].join(' '), q)).map((hs) => hs.id));
      const seen = new Set(found);
      for (const t of list) if (!seen.has(t) && t.chars.some((c) => textHit(c.name, q) || (c.hairstyles || []).some((id) => hair.has(id)))) found.push(t);
    }
    if (state.type !== 'All') found = found.filter((t) => t.type === state.type);
    results.textContent = '';
    more.textContent = '';
    found.slice(0, state.shown).forEach((s) => results.append(seriesCard(s)));
    count.textContent = `${found.length} ${found.length === 1 ? 'title' : 'titles'}`;
    if (!found.length) {
      results.append(h('div.empty', h('p', q ? `Nothing called "${q}" yet.` : 'Nothing here yet.'),
        h('p', 'Try a shorter name or an abbreviation, or look the character up on the ', h('a', { href: '#/characters' }, 'Characters page'), '.')));
    }
    if (found.length > state.shown) more.append(h('button.btn.btn--ghost', { type: 'button', onClick: () => { state.shown += PAGE; draw(); } }, `Show more (${found.length - state.shown} left)`));
  };
  const setQuery = (q) => {
    state.q = q; state.shown = PAGE;
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    if (state.type !== 'All') p.set('type', state.type);
    history.replaceState(null, '', `#/films${p.size ? '?' + p : ''}`);
    draw();
  };
  search.addEventListener('input', debounce(() => setQuery(search.value), 140));
  const types = h('div.chips.films__examples', { role: 'group', 'aria-label': 'Type of title' }, h('span.fgroup__label', 'Show:'),
    ['All', ...SERIES_TYPES].map((t) => h('button.chip', { type: 'button', 'aria-pressed': String(state.type === t), onClick: (e) => {
      state.type = t;
      types.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
      setQuery(state.q);
    } }, { Movie: 'Movies', Game: 'Games' }[t] || t)));

  mount(main,
    h('section.wrap.page-head', h('span.page-head__kana', { 'aria-hidden': 'true' }, 'さくひん'), h('h1', 'Anime, movies & games'),
      h('p.lead', 'Type an anime, movie, series or game, a character, or a hairstyle. Short forms work too: AOT, SAO, rezero, kon, gta sa.')),
    h('section.wrap',
      h('div.browse__bar', h('div.browse__row', h('label.search', icon('i-search'), search), count), types),
      results, more));
  draw();
  if (!state.q) search.focus({ preventScroll: true });
}
