// Tiny DOM helpers. Everything user-visible goes through textContent, never innerHTML.

const SVG_NS = 'http://www.w3.org/2000/svg';
export const ICONS = 'assets/brand/icons.svg';

/**
 * h('button.btn.btn--primary#save', { onClick, type: 'button', 'aria-pressed': 'true' }, 'Label', childNode)
 * The tag string is `tag.class.class#id` (the #id part may sit anywhere after the tag name).
 * Attribute values of null/undefined/false are skipped; true becomes an empty attribute.
 */
export function h(tag, attrs, ...children) {
  let id = null;
  const spec = tag.replace(/#([\w-]+)/, (_, x) => { id = x; return ''; });
  const [name, ...classes] = spec.split('.');
  const el = document.createElement(name || 'div');
  if (id) el.id = id;
  if (classes.length) el.className = classes.join(' ');
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    children.unshift(attrs);
    attrs = null;
  }
  if (attrs) setAttrs(el, attrs);
  append(el, children);
  return el;
}

export function setAttrs(el, attrs) {
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = [el.className, v].filter(Boolean).join(' ');
    else if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) {
        if (sv == null) continue;
        if (sk.startsWith('--')) el.style.setProperty(sk, sv);
        else el.style[sk] = sv;
      }
    } else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'text') el.textContent = v;
    else if (k in el && typeof v !== 'string' && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false || c === true) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v));
  for (const c of children.flat()) if (c) el.append(c);
  return el;
}

/** An icon from the sprite. */
export function icon(name, cls = '') {
  const s = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false', class: cls || null });
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `${ICONS}#${name}`);
  s.append(use);
  return s;
}

export const qs = (sel, root = document) => root.querySelector(sel);
export const qsa = (sel, root = document) => [...root.querySelectorAll(sel)];
export function clear(el) { while (el.firstChild) el.firstChild.remove(); return el; }
export function mount(el, ...children) { clear(el); return append(el, children); }

export function initials(name = '') {
  const parts = String(name).replace(/[^\p{L}\p{N}\s'-]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const s = parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0];
  return s.toUpperCase();
}

export function debounce(fn, ms = 200) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function plural(n, one, many = one + 's') { return `${n} ${n === 1 ? one : many}`; }

/** "a, b and c" */
export function listText(items, word = 'and') {
  const a = items.filter(Boolean);
  if (a.length <= 1) return a.join('');
  return `${a.slice(0, -1).join(', ')} ${word} ${a[a.length - 1]}`;
}

export function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

/** Is the hex color dark enough to need light text on top? */
export function isDark(hex = '#ffffff') {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L < 0.22;
}

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Image with a graceful placeholder (hair-color field + initials) when the src is missing or fails. */
export function picture({ src, alt = '', cls = '', phText = '', phColor = '', loading = 'lazy', width, height }) {
  const ph = () => {
    const label = phText || initials(alt);
    // longest word drives the font size so a long word ("Asymmetric") never spills past the card
    const longest = Math.max(1, ...String(label).split(/\s+/).map((w) => w.length));
    const style = { '--ph-word': String(longest) };
    if (phColor) style['--ph'] = phColor;
    const d = h('div.ph', { role: alt ? 'img' : null, 'aria-label': alt || null, 'aria-hidden': alt ? null : 'true', class: cls || null, style }, h('span.ph__text', label));
    if (phColor && isDark(phColor)) d.classList.add('ph--dark');
    return d;
  };
  if (!src) return ph();
  const img = h('img', { src, alt, class: cls || null, loading, decoding: 'async', referrerPolicy: 'no-referrer', width, height });
  img.addEventListener('error', () => img.replaceWith(ph()), { once: true });
  return img;
}

/** Make a set of elements behave as an ARIA radio group with roving tabindex and arrow keys. */
export function radioGroup(container, items, { selected, onSelect, label, deselect = false }) {
  container.setAttribute('role', 'radiogroup');
  if (label) container.setAttribute('aria-label', label);
  const set = (value, focus = false) => {
    for (const it of items) {
      const on = it.dataset.value === value;
      it.setAttribute('aria-checked', String(on));
      it.tabIndex = on ? 0 : -1;
      if (on && focus) it.focus();
    }
  };
  items.forEach((it, i) => {
    it.setAttribute('role', 'radio');
    it.addEventListener('click', () => {
      // deselect: clicking the checked option again clears the answer
      if (deselect && it.getAttribute('aria-checked') === 'true') { set(null); it.tabIndex = 0; onSelect(null); return; }
      set(it.dataset.value); onSelect(it.dataset.value);
    });
    it.addEventListener('keydown', (e) => {
      const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
      if (!(e.key in keys)) return;
      e.preventDefault();
      const next = items[(i + keys[e.key] + items.length) % items.length];
      set(next.dataset.value, true);
      onSelect(next.dataset.value);
    });
  });
  set(selected ?? null);
  if (!items.some((it) => it.tabIndex === 0) && items[0]) items[0].tabIndex = 0;
  return { set };
}
