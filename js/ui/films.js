// Films page: search an anime, film, game or show by name and see everyone from it on the site.
import { h, icon, mount, debounce, picture } from './dom.js';
import { getData } from '../data.js';
import { openCharacter, wheelSideways } from './details.js';
import { buildSeries, searchSeries } from '../engine/series-search.js';

const PAGE = 24;
const EXAMPLES = ['aot', 'jjk', 'rezero', 'kon', 'sao', 'gta sa', 'jojo', 'fight club'];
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
  const state = { q: query.q || '', shown: PAGE };
  const search = h('input.input', { type: 'search', value: state.q, placeholder: 'Try "aot", "rezero" or "gta sa"', 'aria-label': 'Search anime, films and games', autocomplete: 'off' });
  const count = h('p.result-count', { 'aria-live': 'polite' });
  const results = h('div.films');
  const more = h('div.more');

  const draw = () => {
    const found = searchSeries(list, state.q);
    results.textContent = '';
    more.textContent = '';
    found.slice(0, state.shown).forEach((s) => results.append(seriesCard(s)));
    count.textContent = state.q.trim() ? `${found.length} ${found.length === 1 ? 'title' : 'titles'} found` : `${list.length} titles`;
    if (!found.length) {
      results.append(h('div.empty', h('p', `Nothing called "${state.q.trim()}" yet.`),
        h('p', 'Try a shorter name or an abbreviation, or look the character up on the ', h('a', { href: '#/characters' }, 'Characters page'), '.')));
    }
    if (found.length > state.shown) more.append(h('button.btn.btn--ghost', { type: 'button', onClick: () => { state.shown += PAGE; draw(); } }, `Show more (${found.length - state.shown} left)`));
  };
  const setQuery = (q) => {
    state.q = q; state.shown = PAGE;
    history.replaceState(null, '', q.trim() ? `#/films?q=${encodeURIComponent(q.trim())}` : '#/films');
    draw();
  };
  search.addEventListener('input', debounce(() => setQuery(search.value), 140));
  const examples = h('div.chips.films__examples', h('span.fgroup__label', 'Try:'),
    EXAMPLES.map((ex) => h('button.chip', { type: 'button', onClick: () => { search.value = ex; setQuery(ex); } }, ex)));

  mount(main,
    h('section.wrap.page-head', h('span.page-head__kana', { 'aria-hidden': 'true' }, 'さくひん'), h('h1', 'Anime & films'),
      h('p.lead', 'Type the name of an anime, film, show or game to see everyone from it and their hair. Short forms work too: AOT, SAO, rezero, kon.')),
    h('section.wrap',
      h('div.browse__bar', h('div.browse__row', h('label.search', icon('i-search'), search), count), examples),
      results, more));
  draw();
  if (!state.q) search.focus({ preventScroll: true });
}
