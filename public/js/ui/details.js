// Detail dialogs for a hairstyle and for a character, shared by every page.
import { h, icon, picture, svg } from './dom.js';
import { getData, label, hairImage, characterTarget, hairstyleTarget } from '../data.js';
import { openModal } from './modal.js';
import { FACE_ORDER, FACE_PATHS } from './faces.js';
import { store, LIMITS } from '../state.js';
import { toast } from './toast.js';
import { go } from '../router.js';
import { hairPh, characterCard } from './cards.js';

export async function copyText(text, what = 'Text') {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${what} copied`);
  } catch {
    toast('Copy is blocked in this browser. Select the text and copy it instead.');
  }
}

function teeth(n, max = 5, cls = 'facefit__teeth') {
  const t = h('span.' + cls, { 'aria-hidden': 'true' });
  for (let i = 1; i <= max; i++) t.append(h('i', { class: i <= n ? 'on' : null }));
  return t;
}

function faceFit(hs) {
  const you = store.profile.faceShape;
  const wrap = h('div.facefit', { role: 'list', 'aria-label': 'How well it suits each face shape, out of 5' });
  for (const id of FACE_ORDER) {
    const v = hs.faceShapes?.[id] ?? 3;
    const s = svg('svg', { viewBox: '0 0 100 130', 'aria-hidden': 'true' }, svg('path', { d: FACE_PATHS[id] }));
    wrap.append(h('div.facefit__item', { role: 'listitem', class: id === you ? 'is-you' : null, 'aria-label': `${label('faceShapes', id)}: ${v} out of 5${id === you ? ' (your face shape)' : ''}` },
      s, h('span', label('faceShapes', id).replace(/ \/.*$/, '')), teeth(v)));
  }
  return wrap;
}

function meter(n, text) {
  const m = h('span.meter', { 'aria-label': `${text}: ${n} out of 5` });
  for (let i = 1; i <= 5; i++) m.append(h('i', { class: i <= n ? 'on' : null }));
  m.append(h('span', { 'aria-hidden': 'true' }, ' ' + text));
  return m;
}

function targetButton(target) {
  const btn = h('button.btn.btn--primary', { type: 'button' });
  const sync = () => {
    const on = store.hasTarget(target.kind, target.id);
    btn.textContent = '';
    btn.append(icon(on ? 'i-check' : 'i-heart'), on ? 'In your picks' : 'Add to my picks');
    btn.setAttribute('aria-pressed', String(on));
  };
  btn.addEventListener('click', () => {
    if (store.hasTarget(target.kind, target.id)) {
      store.removeTarget(target.kind, target.id);
      toast(`Removed ${target.name} from your picks`);
    } else if (store.addTarget(target)) {
      toast(`Added ${target.name}. It shapes your results.`, { action: 'Go to scan', onAction: () => go('/scan') });
    } else {
      toast(`You can pick up to ${LIMITS.targets}. Remove one first.`);
    }
    sync();
  });
  sync();
  return btn;
}

// A vertical mouse wheel over a sideways row scrolls the row; at either end the page scrolls as usual.
export function wheelSideways(e) {
  const row = e.currentTarget;
  if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || row.scrollWidth <= row.clientWidth) return;
  const max = row.scrollWidth - row.clientWidth;
  if ((e.deltaY < 0 && row.scrollLeft <= 0) || (e.deltaY > 0 && row.scrollLeft >= max - 1)) return;
  e.preventDefault();
  row.scrollLeft += e.deltaY;
}

export function openHairstyle(id, { match } = {}) {
  const d = getData();
  const hs = d.hairById.get(id);
  if (!hs) return;
  const media = h('div.detail__media',
    picture({ src: hairImage(id), alt: `Example of a ${hs.name}`, phText: hs.name, phColor: hairPh(hs), loading: 'eager' }),
    match ? h('span.match', `${match}`, h('small', '%')) : null);
  const mediaPh = media.querySelector('.ph');
  if (mediaPh) mediaPh.classList.add('ph--hair');

  const colors = (hs.bestColors || []).map((cid) => d.colorById.get(cid)).filter(Boolean);
  const wearers = (d.wearers.get(id) || []).slice(0, 14);

  const body = h('div.detail__body',
    h('div',
      h('h2', hs.name),
      h('p.detail__sub', [hs.aka?.length ? `Also called ${hs.aka.join(', ')}` : null, `${label('lengths', hs.length)} length, ${label('presentation', hs.presentation).toLowerCase()}`].filter(Boolean).join('. '))),
    h('p.detail__desc', hs.description),
    hs.whyItWorks ? h('div', h('h3', 'Why it works'), h('p', hs.whyItWorks)) : null,
    h('div', h('h3', 'Face shapes it suits'), faceFit(hs)),
    h('div.detail__grid',
      h('div', h('h3', 'Effort and boldness'), h('div', { style: { display: 'grid', gap: '6px' } }, meter(hs.maintenance, 'upkeep'), meter(hs.daring, 'boldness')),
        hs.textures?.length ? h('p.hint', { style: { marginTop: '8px' } }, `Works with ${hs.textures.map((t) => label('textures', t).toLowerCase()).join(', ')} hair`) : null),
      colors.length ? h('div', h('h3', 'Colors that work'), h('div', { style: { display: 'grid', gap: '6px' } },
        colors.slice(0, 4).map((c) => h('span.swatch-line', h('i', { style: { '--c': c.hex } }), c.name)))) : null),
    hs.barberTalk ? h('div.barber',
      h('p.barber__label', 'What to tell your barber'),
      h('p.barber__text', hs.barberTalk),
      h('button.btn.btn--sm.btn--ghost', { type: 'button', onClick: () => copyText(hs.barberTalk, 'Barber notes') }, icon('i-copy'), 'Copy')) : null,
    hs.styling?.length ? h('div', h('h3', 'How to style it'), h('ol.numlist', hs.styling.map((s) => h('li', s)))) : null,
    hs.products?.length ? h('div', h('h3', 'Products'), h('div.tags', hs.products.map((p) => h('span.tag', p)))) : null,
    wearers.length ? h('div', h('h3', 'Characters with this cut'),
      h('div.who-wears', { onWheel: wheelSideways }, wearers.map((c) => h('button', { type: 'button', onClick: () => { modal.close(); openCharacter(c.kind, c.id); } },
        picture({ src: c.image, alt: '', phColor: c.hairHex, phText: c.name.slice(0, 2) }), h('span', c.name))))) : null,
    h('div.detail__actions', targetButton(hairstyleTarget(hs)),
      h('a.btn.btn--ghost', { href: `#/wigs?q=${encodeURIComponent(hs.name)}&type=daily`, onClick: () => modal.close() }, icon('i-wig'), 'Find a wig'),
      h('a.btn.btn--ghost', { href: '#/scan', onClick: () => modal.close() }, 'Start style scan')),
  );
  const modal = openModal(h('div.detail', media, body), { label: hs.name });
  return modal;
}

export function openCharacter(kind, id) {
  const d = getData();
  const c = kind === 'anime' ? d.animeById.get(id) : d.iconById.get(id);
  if (!c) return;
  const isAnime = c.kind === 'anime';
  const credit = c.imageCredit;
  // Hair / Outfit switch: the card picture shows the hair; the outfit picture is the full-body official art
  const outfitView = c.outfitImage ? h('div.detail__outfit', { hidden: true },
    picture({ src: c.outfitImage.src, alt: `${c.name}'s outfit`, phColor: c.hairHex, phText: c.name.slice(0, 2).toUpperCase() }),
    h('p.detail__credit', 'Image: ', h('a', { href: c.outfitImage.page, target: '_blank', rel: 'noopener' }, c.outfitImage.wiki))) : null;
  const hairView = h('div.detail__hair');
  const tab = (name, on) => h('button.chip', { type: 'button', role: 'tab', 'aria-selected': String(on), onClick: (e) => {
    const outfit = name === 'Outfit';
    hairView.hidden = outfit; outfitView.hidden = !outfit;
    for (const b of e.currentTarget.parentElement.children) b.setAttribute('aria-selected', String(b === e.currentTarget));
  } }, name);
  const media = h('div.detail__media',
    outfitView ? h('div.detail__tabs', { role: 'tablist', 'aria-label': 'Picture' }, tab('Hair', true), tab('Outfit', false)) : null,
    hairView, outfitView);
  hairView.append(...[
    picture({ src: c.image, alt: c.image ? `${c.name}` : '', phColor: c.hairHex, phText: c.name.slice(0, 2).toUpperCase(), loading: 'eager' }),
    isAnime && c.image && !c.imageRef ? h('p.detail__credit', 'Image: ', h('a', { href: c.url || 'https://anilist.co', target: '_blank', rel: 'noopener' }, 'AniList')) : null,
    credit && c.imageRef ? h('p.detail__credit', 'Image: ', h('a', { href: credit.source, target: '_blank', rel: 'noopener' }, credit.author)) : null,
    !isAnime && credit && !c.imageRef ? h('p.detail__credit', 'Photo: ', credit.author || 'Wikimedia Commons', credit.license ? `, ${credit.license}` : '', credit.source ? [' (', h('a', { href: credit.source, target: '_blank', rel: 'noopener' }, 'source'), ')'] : '') : null,
  ].filter(Boolean));
  const color = d.colorById.get(c.hairColor);
  // hair length: the main look first, then any other lengths their other looks reach
  const lengths = [...new Set((c.hairstyles || []).map((hid) => d.hairById.get(hid)?.length).filter(Boolean))];
  const LEN_ORDER = ['buzz', 'short', 'medium', 'long', 'extra-long'];
  const sub = isAnime ? c.series : [c.knownFor, c.country].filter(Boolean).join(', ');
  const kindLabel = isAnime ? 'Anime' : c.kind === 'fictional' ? 'From' : 'Real person';
  const body = h('div.detail__body',
    h('div', h('h2', c.name), h('p.detail__sub', kindLabel, sub ? ': ' : '', isAnime && sub ? h('a', { href: `#/films?q=${encodeURIComponent(sub)}`, onClick: () => modal.close(), title: `Everyone from ${sub}` }, sub) : sub)),
    c.hairNote ? h('p.detail__desc', c.hairNote) : null,
    c.hairstyles?.length ? h('div', h('h3', c.hairstyles.length > 1 ? 'Their hairstyles' : 'Their hairstyle'),
      h('div.chips', c.hairstyles.map((hid, i) => {
        const hs = d.hairById.get(hid);
        return hs ? h('button.chip', { type: 'button', title: i ? 'Another version of their hair' : 'The look they are known for', onClick: () => { modal.close(); openHairstyle(hid); } }, i ? '' : '★ ', hs.name, h('small.chip__len', label('lengths', hs.length))) : null;
      }))) : null,
    h('div.detail__grid',
      lengths.length ? h('div', h('h3', 'Hair length'),
        h('span.len-line', { title: 'Hair length of the look they are known for' },
          h('span.len-meter', { 'aria-hidden': 'true' }, LEN_ORDER.map((l) => h('i', { class: l === lengths[0] ? 'on' : lengths.includes(l) ? 'alt' : '' }))),
          label('lengths', lengths[0])),
        lengths.length > 1 ? h('p.len-also', 'Other looks: ', lengths.slice(1).map((l) => label('lengths', l)).join(', ')) : null) : null,
      (color || c.hairHex) ? h('div', h('h3', 'Hair color'), h('span.swatch-line', h('i', { style: { '--c': c.hairHex || color?.hex } }), color?.name || label('hairColors', c.hairColor))) : null,
      c.vibes?.length ? h('div', h('h3', 'Vibe'), h('div.tags', (Array.isArray(c.vibes) ? c.vibes : Object.keys(c.vibes)).map((v) => h('span.tag', label('vibes', v))))) : null),
    c.outfit ? h('div', h('h3', 'Outfit'), h('p.detail__desc', c.outfit)) : null,
    c.fashion?.length ? h('div', h('h3', 'Style'), h('div.tags', c.fashion.map((f) => h('span.tag', label('fashion', f))))) : null,
    h('div.detail__actions',
      targetButton(characterTarget(c)),
      h('a.btn.btn--ghost', { href: c.kind === 'irl' ? `#/wigs?q=${encodeURIComponent(d.hairById.get(c.hairstyles?.[0])?.name || '')}&type=daily` : `#/wigs?q=${encodeURIComponent(c.name)}&type=cosplay`, onClick: () => modal.close() }, icon('i-wig'), c.kind === 'irl' ? 'Find a wig like this' : 'Find this wig'),
      c.url ? h('a.btn.btn--ghost', { href: c.url, target: '_blank', rel: 'noopener' }, isAnime ? 'View on AniList' : 'Read more') : null),
  );
  const modal = openModal(h('div.detail', media, body), { label: c.name });
  return modal;
}

/** A compact grid of character cards (used by home and result rails). */
export function characterRail(list, { pickedKinds } = {}) {
  return h('div.rail', list.map((c) => characterCard(c, { onClick: () => openCharacter(c.kind, c.id) })));
}
