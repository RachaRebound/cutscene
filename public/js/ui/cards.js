import { h, picture } from './dom.js';
import { label, hairImage } from '../data.js';

/** Button card for a hairstyle (catalog, picker, home). */
export function hairCard(hs, { onClick, pressed, fit } = {}) {
  const img = picture({ src: hairImage(hs.id), alt: '', cls: 'hcard__img', phText: hs.name, phColor: hairPh(hs) });
  if (img.classList.contains('ph')) img.classList.add('ph--hair');
  const meta = [label('lengths', hs.length), label('presentation', hs.presentation)].filter(Boolean).join(', ');
  return h('button.hcard', {
    type: 'button',
    'aria-pressed': pressed == null ? null : String(!!pressed),
    'aria-label': pressed == null ? `${hs.name}: open details` : hs.name,
    onClick,
  },
    img,
    fit ? h('span.sticker.sticker--red.hcard__fit', { style: { '--tilt': '-4deg' } }, fit) : null,
    h('span.hcard__body', h('span.hcard__name', hs.name), h('span.hcard__meta', meta)),
  );
}

/** Pastel placeholder color for hairstyles without art, varied by length. */
export function hairPh(hs) {
  return { buzz: '#FFD9E2', short: '#FFC2D1', medium: '#FFB3C2', long: '#FFA7B6', 'extra-long': '#FF98A8' }[hs?.length] || '#FFC2D1';
}

/** Portrait card for an anime character or a real/fictional icon. */
export function characterCard(c, { onClick, pressed } = {}) {
  const sub = c.kind === 'anime' ? c.series : c.knownFor;
  const img = picture({ src: c.image, alt: '', cls: 'pcard__img', phText: undefined, phColor: c.hairHex || '#FFC2D1' });
  if (img.classList.contains('ph')) img.textContent = initialsOf(c.name);
  return h('button.pcard', {
    type: 'button',
    'aria-pressed': pressed == null ? null : String(!!pressed),
    'aria-label': pressed == null ? `${c.name}: open details` : `${c.name}${sub ? ', ' + sub : ''}`,
    onClick,
  },
    img,
    c.hairHex ? h('span.pcard__swatch', { style: { '--dot': c.hairHex }, 'aria-hidden': 'true' }) : null,
    h('span.pcard__body', h('span.pcard__name', c.name), sub ? h('span.pcard__meta', sub) : null),
  );
}

function initialsOf(name = '') {
  const p = name.trim().split(/\s+/);
  return (p.length > 1 ? p[0][0] + p[p.length - 1][0] : name.slice(0, 2)).toUpperCase();
}
