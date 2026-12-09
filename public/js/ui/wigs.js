// Wigs page: find a cosplay wig for any character, or an everyday wig for any hairstyle and colour.
// The site has no server, so it cannot search shops itself: each result opens a ready-made search on the
// shop's own site (Shopee, Lazada, Temu, TikTok, Facebook, ...), plus a "rent" search. Hand-picked listings
// from data/wigs.json are shown first when they match. "Picked for you" uses the last scan report.
import { h, icon, mount, debounce, picture } from './dom.js';
import { getData, label, hairImage } from '../data.js';
import { store } from '../state.js';
import { openCharacter, openHairstyle, wheelSideways } from './details.js';
import { charactersFor } from './browse.js';
import { textHit } from '../engine/series-search.js';

const PAGE = 18;
const REGION_KEY = 'cs.wigRegion';
const enc = encodeURIComponent;

// Shop searches by region. `q` is already the full search text.
const REGIONS = {
  th: {
    name: 'Thailand',
    shops: [
      ['Shopee', (q) => `https://shopee.co.th/search?keyword=${enc(q)}`],
      ['Lazada', (q) => `https://www.lazada.co.th/catalog/?q=${enc(q)}`],
      ['Temu', (q) => `https://www.temu.com/th/search_result.html?search_key=${enc(q)}`],
      ['TikTok', (q) => `https://www.tiktok.com/search?q=${enc(q)}`],
      ['Facebook', (q) => `https://www.facebook.com/marketplace/search/?query=${enc(q)}`],
    ],
    cosplay: (name) => `วิก ${name} cosplay`,
    daily: (style, color) => `วิกผม ${style} ${color}`,
    rent: (name) => `https://www.facebook.com/search/posts/?q=${enc(`เช่าวิก ${name}`)}`,
  },
  global: {
    name: 'Global',
    shops: [
      ['Amazon', (q) => `https://www.amazon.com/s?k=${enc(q)}`],
      ['AliExpress', (q) => `https://www.aliexpress.com/wholesale?SearchText=${enc(q)}`],
      ['Temu', (q) => `https://www.temu.com/search_result.html?search_key=${enc(q)}`],
      ['Etsy', (q) => `https://www.etsy.com/search?q=${enc(q)}`],
      ['TikTok', (q) => `https://www.tiktok.com/search?q=${enc(q)}`],
      ['Facebook', (q) => `https://www.facebook.com/marketplace/search/?query=${enc(q)}`],
    ],
    cosplay: (name) => `${name} cosplay wig`,
    daily: (style, color) => `${color} ${style} wig`,
    rent: (name) => `https://www.google.com/search?q=${enc(`rent ${name} cosplay wig`)}`,
  },
};

const region = () => REGIONS[localStorage.getItem(REGION_KEY)] || REGIONS.th;
const colorName = (d, id) => d.colorById.get(id)?.name || label('hairColors', id) || '';

function shopRow(query, rentName) {
  const r = region();
  return h('div.wig__shops',
    r.shops.map(([name, url]) => h('a.chip.wig__shop', { href: url(query), target: '_blank', rel: 'noopener nofollow' }, name, icon('i-external'))),
    rentName ? h('a.chip.wig__shop.wig__shop--rent', { href: r.rent(rentName), target: '_blank', rel: 'noopener nofollow', title: 'Look for someone renting this wig out' }, 'Rent', icon('i-external')) : null);
}

/** Other characters with the same main hairstyle and hair colour (or the same hairstyle when no colour match). */
function similar(d, c) {
  const main = c.hairstyles?.[0];
  if (!main) return [];
  const all = [...d.anime, ...d.icons].filter((o) => o !== c && o.kind !== 'irl' && o.hairstyles?.includes(main));
  const same = all.filter((o) => o.hairColor === c.hairColor);
  return [...same, ...all.filter((o) => o.hairColor !== c.hairColor)].slice(0, 8);
}

function pickedListings(d, c) {
  return d.wigs.filter((w) => w.for?.includes(c.id));
}

function listing(w) {
  return h('a.wig__pick', { href: w.url, target: '_blank', rel: 'noopener nofollow' },
    w.image ? picture({ src: w.image, alt: '' }) : null,
    h('span.wig__pick-title', w.title),
    h('small', [w.shop, w.price].filter(Boolean).join(' · ')));
}

function cosplayCard(c, setQuery) {
  const d = getData();
  const hs = d.hairById.get(c.hairstyles?.[0]);
  const where = c.kind === 'anime' ? c.series : c.knownFor;
  const sims = similar(d, c);
  const picks = pickedListings(d, c);
  return h('article.wig',
    h('button.wig__img', { type: 'button', title: `About ${c.name}`, onClick: () => openCharacter(c.kind, c.id) },
      picture({ src: c.image, alt: '', phColor: c.hairHex, phText: c.name.slice(0, 2) })),
    h('div.wig__body',
      h('span.tag', 'Cosplay'),
      h('h2.wig__title', c.name),
      where ? h('p.wig__sub', where) : null,
      h('p.wig__hair', h('i.wig__swatch', { style: { '--c': c.hairHex } }), [colorName(d, c.hairColor), hs?.name, hs ? label('lengths', hs.length) : ''].filter(Boolean).join(' · ')),
      picks.length ? h('div.wig__picks', picks.map(listing)) : null,
      shopRow(region().cosplay(c.name), c.name),
      sims.length ? h('div.wig__similar', h('span.fgroup__label', 'Similar wigs:'),
        h('div.who-wears.who-wears--small', { onWheel: wheelSideways }, sims.map((o) => h('button', { type: 'button', title: `${o.name}: find this wig`, onClick: () => setQuery(o.name) },
          picture({ src: o.image, alt: '', phColor: o.hairHex, phText: o.name.slice(0, 2) }), h('span', o.name))))) : null));
}

function dailyCard(hs, colorId, onColor) {
  const d = getData();
  const colors = [...new Set([colorId, ...(hs.bestColors || [])])].filter((id) => d.colorById.has(id)).slice(0, 6);
  const cName = colorName(d, colorId);
  return h('article.wig',
    h('button.wig__img', { type: 'button', title: `About the ${hs.name}`, onClick: () => openHairstyle(hs.id) },
      picture({ src: hairImage(hs.id), alt: '', phText: hs.name.slice(0, 2) })),
    h('div.wig__body',
      h('span.tag', 'Everyday'),
      h('h2.wig__title', `${hs.name} wig`),
      h('p.wig__sub', `${label('lengths', hs.length)} · ${cName}`),
      h('div.wig__colors', { role: 'group', 'aria-label': 'Wig colour' }, colors.map((id) => h('button.wig__color', {
        type: 'button', title: colorName(d, id), 'aria-pressed': String(id === colorId), style: { '--c': d.colorById.get(id).hex }, onClick: () => onColor(id),
      }))),
      shopRow(region().daily(hs.name, cName))));
}

function dailyBlock(hs, colorId) {
  const wrap = h('div.wig-slot');
  const draw = (id) => { wrap.textContent = ''; wrap.append(dailyCard(hs, id, draw)); };
  draw(colorId || hs.bestColors?.[0] || 'dark-brown');
  return wrap;
}

function forYou(d) {
  const rep = store.report;
  if (!rep) {
    return h('section.wig-foryou',
      h('h2', 'Picked for you'),
      h('p', 'Take the ', h('a', { href: '#/scan' }, 'style scan'), ' and the wigs that suit you show up here.'));
  }
  const topColor = rep.colors?.[0]?.id;
  const styles = (rep.hairstyles || []).slice(0, 3).map((r) => d.hairById.get(r.id)).filter(Boolean);
  const chars = [...(rep.characters?.anime || []).slice(0, 3), ...(rep.characters?.icons || []).slice(0, 3)]
    .map((r) => d.animeById.get(r.id) || d.iconById.get(r.id)).filter((c) => c && c.kind !== 'irl');
  return h('section.wig-foryou',
    h('h2', 'Picked for you'),
    h('p.lead', 'From your last scan: everyday wigs in the cuts and colour that suit you, and cosplay wigs of your closest characters.'),
    h('div.wigs', styles.map((hs) => dailyBlock(hs, topColor))),
    chars.length ? h('div.wigs', chars.map((c) => cosplayCard(c, () => {}))) : null);
}

export function renderWigs(main, params, query) {
  const d = getData();
  const state = { q: query.q || '', type: ['cosplay', 'daily'].includes(query.type) ? query.type : 'all', shown: PAGE };
  const search = h('input.input', { type: 'search', value: state.q, placeholder: 'A character, an anime or game, or a hairstyle', 'aria-label': 'Search wigs', autocomplete: 'off' });
  const count = h('p.result-count', { 'aria-live': 'polite' });
  const results = h('div.wigs');
  const more = h('div.more');
  const mine = h('div');

  const draw = () => {
    const q = state.q.trim();
    mine.hidden = Boolean(q); // the scan picks step aside while searching
    results.textContent = '';
    more.textContent = '';
    let chars = [];
    let styles = [];
    if (q) {
      chars = [...charactersFor(q)].filter((c) => c.kind !== 'irl');
      const fromChars = new Set(chars.flatMap((c) => c.hairstyles || []));
      styles = d.hairstyles.filter((hs) => textHit([hs.name, ...(hs.aka || [])].join(' '), q));
      if (!styles.length && chars.length <= 3) styles = d.hairstyles.filter((hs) => fromChars.has(hs.id));
    } else {
      chars = [...d.anime, ...d.icons].filter((c) => c.kind !== 'irl' && c.image).slice(0, 60);
      styles = d.hairstyles.slice(0, 24);
    }
    if (state.type === 'daily') chars = [];
    if (state.type === 'cosplay') styles = [];
    const items = [...chars.map((c) => ['c', c]), ...styles.map((hs) => ['h', hs])];
    items.slice(0, state.shown).forEach(([k, x]) => results.append(k === 'c' ? cosplayCard(x, setQuery) : dailyBlock(x)));
    count.textContent = q ? `${items.length} ${items.length === 1 ? 'wig' : 'wigs'}` : 'Popular';
    if (!items.length) results.append(h('div.empty', h('p', `No wigs for "${q}" yet.`), h('p', 'Try a character name, an anime or game (short forms work: aot, jjk, hsr), or a hairstyle like "wolf cut".')));
    if (items.length > state.shown) more.append(h('button.btn.btn--ghost', { type: 'button', onClick: () => { state.shown += PAGE; draw(); } }, `Show more (${items.length - state.shown} left)`));
  };
  function setQuery(q) {
    state.q = q; state.shown = PAGE;
    if (search.value !== q) search.value = q;
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    if (state.type !== 'all') p.set('type', state.type);
    history.replaceState(null, '', `#/wigs${p.size ? '?' + p : ''}`);
    draw();
    if (q && document.activeElement !== search) results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  search.addEventListener('input', debounce(() => setQuery(search.value), 160));

  const chipGroup = (labelText, items, current, onPick) => {
    const g = h('div.chips', { role: 'group', 'aria-label': labelText }, h('span.fgroup__label', `${labelText}:`),
      items.map(([v, text]) => h('button.chip', { type: 'button', 'aria-pressed': String(v === current), onClick: (e) => {
        g.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
        onPick(v);
      } }, text)));
    return g;
  };
  const types = chipGroup('Show', [['all', 'All'], ['cosplay', 'Cosplay'], ['daily', 'Everyday']], state.type, (v) => { state.type = v; setQuery(state.q); });
  const regions = chipGroup('Shops in', Object.entries(REGIONS).map(([k, r]) => [k, r.name]), localStorage.getItem(REGION_KEY) || 'th', (v) => {
    localStorage.setItem(REGION_KEY, v);
    draw(); mine.replaceChildren(forYou(d));
  });
  mine.append(forYou(d));

  mount(main,
    h('section.wrap.page-head', h('span.page-head__kana', { 'aria-hidden': 'true' }, 'ウィッグ'), h('h1', 'Wigs'),
      h('p.lead', 'Cosplay wigs for any character, and everyday wigs for any cut and colour. Pick a shop to see its listings, or look for one to rent.')),
    h('section.wrap',
      h('div.browse__bar', h('div.browse__row', h('label.search', icon('i-search'), search), count), h('div.wig-filters', types, regions)),
      mine,
      h('h2.wig-heading', 'Find a wig'),
      results, more,
      h('p.wig-note', 'Links open each shop\'s own search; prices and stock are on their sites. CUTSCENE is not paid for these links.')));
  draw();
  if (!state.q) search.focus({ preventScroll: true });
}
