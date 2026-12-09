import { h, icon, mount, radioGroup, svg } from './dom.js';
import { getData, label, hint } from '../data.js';
import { store, LIMITS, profileProgress } from '../state.js';
import { go } from '../router.js';
import { faceSvg, FACE_ORDER, FACE_FALLBACK } from './faces.js';
import { FACE_SHAPES } from '../engine/faceshapes.js';
import { renderPicker } from './picker.js';
import { toast } from './toast.js';
import * as audio from '../audio.js';
import { detectFace } from '../ai/client.js';
import { runProcessing } from './processing.js';
import { UPKEEP, DARING } from './words.js';

export const STEPS = [
  { id: 'face', label: 'Face shape', kana: 'カオ', title: 'What shape is your face?', lead: 'Pull your hair back, look straight into a mirror and compare the widths of your forehead, cheekbones and jaw.' },
  { id: 'you', label: 'Hair and skin', kana: 'アナタ', title: 'Your hair and skin', lead: 'This tells us which cuts will work with your hair and which colors flatter your skin.' },
  { id: 'taste', label: 'Your taste', kana: 'コノミ', title: 'What do you like?', lead: 'Pick a few in each group. Your picks become a vibe, and cuts, colors and outfits are matched to it.' },
  { id: 'hair', label: 'Hair you love', kana: 'カミガタ', title: 'Show us hair you love', lead: `Pick up to ${LIMITS.targets} from anime, real people or the catalog, or upload a picture. You can also skip this and let your taste decide.` },
];

const SKIN = { 'very-fair': '#F7DFCF', fair: '#EEC6A8', medium: '#D6A27C', tan: '#BC845D', brown: '#8D5B3C', deep: '#563726' };
const FAV_HEX = {
  red: '#E8384F', pink: '#FF8FB1', orange: '#FF9A3D', yellow: '#FFD43B', green: '#4CAF6A', teal: '#1FB5A8',
  blue: '#3D7BFF', purple: '#8E5CF7', black: '#111111', white: '#FAFAFA', gray: '#9A9A9A', brown: '#8B5A3C',
  beige: '#E6D2B5', pastel: 'conic-gradient(#FFC2D1 0 25%, #C9F0E4 0 50%, #D9CCFF 0 75%, #FFF1B8 0)',
  neon: 'conic-gradient(#39FF14 0 33%, #FF2BD6 0 66%, #00E5FF 0)', metallic: 'linear-gradient(135deg, #F4F4F4, #9EA3AA 45%, #F2F2F2 60%, #7D828A)',
};
const TEXTURE_ICON = {
  straight: 'M11 5v30M20 5v30M29 5v30',
  wavy: 'M11 5c5 4-5 8 0 12s-5 8 0 12M20 5c5 4-5 8 0 12s-5 8 0 12M29 5c5 4-5 8 0 12s-5 8 0 12',
  curly: 'M13 5c6 0 6 5 0 5s-6 5 0 5 6 5 0 5-6 5 0 5 6 5 0 5M27 5c6 0 6 5 0 5s-6 5 0 5 6 5 0 5-6 5 0 5 6 5 0 5',
  coily: 'M12 5l6 2.5-6 2.5 6 2.5-6 2.5 6 2.5-6 2.5 6 2.5-6 2.5 6 2.5M24 5l6 2.5-6 2.5 6 2.5-6 2.5 6 2.5-6 2.5 6 2.5-6 2.5 6 2.5',
};

const complete = {
  face: (p) => !!p.faceShape,
  you: (p) => !!(p.skinDepth && p.undertone && p.hair.texture && p.hair.length && p.presentation),
  taste: (p) => Object.values(p.taste).some((a) => a.length),
  hair: (p) => p.targets.length > 0 || !!p.skipTargets,
};

// "Prefer not to say": stored as this value, which the engine treats as unanswered.
export const NONE = 'none';
const NONE_LABEL = 'Prefer not to say';
const real = (v) => (v && v !== NONE ? v : null);

function summary(id, p) {
  if (id === 'face') return p.faceShape ? label('faceShapes', p.faceShape) : 'Not picked yet';
  if (id === 'you') {
    const parts = [real(p.skinDepth) && label('skinDepths', p.skinDepth), real(p.undertone) && `${label('undertones', p.undertone).toLowerCase()} undertone`, real(p.hair.texture) && `${label('textures', p.hair.texture).toLowerCase()} hair`].filter(Boolean);
    if (parts.length) return parts.join(', ');
    return complete.you(p) ? NONE_LABEL : 'Not answered yet';
  }
  if (id === 'taste') {
    const n = Object.values(p.taste).reduce((s, a) => s + a.filter((x) => x !== NONE).length, 0);
    if (n) return `${n} picks`;
    return Object.values(p.taste).some((a) => a.includes(NONE)) ? NONE_LABEL : 'Nothing picked yet';
  }
  if (p.targets.length) return p.targets.map((t) => t.name).join(', ');
  return p.skipTargets ? 'Prefer not to pick' : 'Optional';
}

export function firstIncomplete(p = store.profile) {
  return (STEPS.find((s) => !complete[s.id](p)) || STEPS[STEPS.length - 1]).id;
}

export function renderScan(main, params) {
  const stepId = STEPS.some((s) => s.id === params.step) ? params.step : firstIncomplete();
  const idx = STEPS.findIndex((s) => s.id === stepId);
  const step = STEPS[idx];
  const isLast = idx === STEPS.length - 1;

  const railList = h('ol.steps', { 'aria-label': 'Scan steps' });
  const nextBtn = h('button.btn.btn--primary', { type: 'button' });
  const fill = h('span.combbar__fill');
  const pctLabel = h('span.combbar__label');

  const updateChrome = () => {
    const p = store.profile;
    railList.textContent = '';
    STEPS.forEach((s, i) => {
      const done = complete[s.id](p);
      railList.append(h('li', h('button.step', {
        type: 'button',
        class: done ? 'is-done' : null,
        'aria-current': s.id === stepId ? 'step' : null,
        onClick: () => go(`/scan/${s.id}`),
      },
        h('span.step__num', { 'aria-hidden': 'true' }, done && s.id !== stepId ? icon('i-check') : String(i + 1)),
        h('span.step__label', s.label),
        h('span.step__value', summary(s.id, p)))));
    });
    const pr = profileProgress(p);
    fill.style.setProperty('--p', `${Math.round(pr * 100)}%`);
    pctLabel.textContent = `${Math.round(pr * 100)}% answered`;
    const isDone = complete[stepId](p);
    nextBtn.textContent = '';
    if (isLast) nextBtn.append(icon('i-sparkle'), 'See my results');
    else nextBtn.append(isDone ? `Next: ${STEPS[idx + 1].label}` : 'Skip for now', icon('i-arrow-right'));
  };

  nextBtn.addEventListener('click', async () => {
    audio.play('click');
    if (!isLast) { go(`/scan/${STEPS[idx + 1].id}`); return; }
    const report = await runProcessing(store.profile);
    if (report) go('/result');
  });

  const body = h('div.scan__step');
  const head = h('header.scan__head',
    h('span.scan__kana', { 'aria-hidden': 'true' }, step.kana),
    h('h1', step.title),
    h('p.lead', step.lead));

  const page = h('section.scan', { 'aria-labelledby': 'scan-title' },
    h('div.wrap.scan__layout',
      h('div.scan__main', head, body),
      h('aside.scan__rail', { 'aria-label': 'Progress' }, railList,
        h('p.rail-note', h('strong', 'Private by default. '), 'Your answers stay in this browser until you choose to save a report.'))),
    h('div.actionbar', h('div.wrap.actionbar__inner',
      idx > 0 ? h('a.btn.btn--ghost', { href: `#/scan/${STEPS[idx - 1].id}` }, icon('i-arrow-left'), 'Back') : h('a.btn.btn--ghost', { href: '#/' }, 'Home'),
      h('div.combbar', { 'aria-hidden': 'true' }, fill, pctLabel),
      nextBtn)),
  );
  head.querySelector('h1').id = 'scan-title';

  ({ face: renderFace, you: renderYou, taste: renderTaste, hair: renderHair })[stepId](body, updateChrome);
  mount(main, page);
  updateChrome();
  const unsub = store.subscribe((what) => { if (what === 'profile') updateChrome(); });
  return () => unsub();
}

// ---------------------------------------------------------------- step 1: face
function renderFace(root) {
  const p = store.profile;
  const guide = new Map((FACE_SHAPES || []).map((f) => [f.id, f]));
  const detail = h('p.qgroup__hint', { 'aria-live': 'polite' });
  const showDetail = (id) => {
    detail.textContent = '';
    const g = guide.get(id);
    if (!id || !g) { detail.textContent = 'Pick the closest match. Most faces mix two shapes, and that is fine.'; return; }
    detail.append(h('strong', `${label('faceShapes', id)}: `), g.description, ' ', h('strong', 'A good cut: '), g.goal);
  };

  const cards = FACE_ORDER.map((id) => h('button.face', { type: 'button', dataset: { value: id }, 'aria-label': `${label('faceShapes', id)}. ${FACE_FALLBACK[id]}` },
    faceSvg(id),
    h('span.face__name', label('faceShapes', id)),
    h('span.face__desc', FACE_FALLBACK[id]),
    h('span.face__check', icon('i-check'))));
  const grid = h('div.faces', cards);
  const group = radioGroup(grid, cards, {
    selected: p.faceShape,
    label: 'Face shape',
    onSelect: (v) => { store.updateProfile({ faceShape: v }); showDetail(v); audio.play('click'); },
  });
  showDetail(p.faceShape);

  // selfie check, fully on device
  const status = h('p.assist__status', { role: 'status' });
  const file = h('input', { type: 'file', accept: 'image/*', capture: 'user', class: 'visually-hidden', tabIndex: -1, 'aria-hidden': 'true' });
  const pickBtn = h('button.btn.btn--dark', { type: 'button', onClick: () => file.click() }, icon('i-camera'), 'Use a selfie');
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    pickBtn.disabled = true;
    status.textContent = 'Getting the face model ready…';
    try {
      const r = await detectFace(f, {
        onProgress: (e) => { status.textContent = `${e.message || 'Working'}${e.progress ? ` ${Math.round(e.progress * 100)}%` : ''}`; },
      });
      store.updateProfile({ faceShape: r.shape });
      group.set(r.shape);
      showDetail(r.shape);
      cards.forEach((c) => c.querySelector('.face__badge')?.remove());
      const card = cards.find((c) => c.dataset.value === r.shape);
      card?.append(h('span.sticker.sticker--red.face__badge', 'Detected'));
      const sure = Math.round((r.confidence ?? 0) * 100);
      status.textContent = `Your face looks ${label('faceShapes', r.shape).toLowerCase()}${sure ? ` (${sure}% sure)` : ''}. ${r.note || 'If it looks wrong, pick another shape.'}`;
      audio.play('reveal');
    } catch (e) {
      status.textContent = e?.message || 'Could not read a face in that picture. Try a front-facing photo in good light.';
    } finally {
      pickBtn.disabled = false;
    }
  });

  mount(root,
    h('div.qgroup', grid, detail),
    h('div.assist',
      h('span.assist__icon', { 'aria-hidden': 'true' }, icon('i-face')),
      h('div', h('h3', 'Not sure? Check with a selfie'), h('p', 'Look straight at the camera with your hair pulled back. The photo is analyzed on this device and never uploaded.')),
      h('div.btn-row', pickBtn, file),
      status),
    h('details.howto',
      h('summary', 'How to tell your shape by eye'),
      h('ol',
        h('li', 'Pull your hair back and face a mirror straight on.'),
        h('li', 'Compare three widths: forehead, cheekbones and jaw. Which is widest?'),
        h('li', 'Compare length and width. Is your face clearly longer than it is wide?'),
        h('li', 'Look at your jawline. Is it soft and rounded, or angular?'))),
  );
}

// ---------------------------------------------------------------- step 2: hair and skin
function optionGroup({ title, note, group, value, onSelect, compact, icons, names, hints }) {
  const keys = Object.keys(getData().taste?.labels?.[group] || {});
  const items = keys.map((k) => h('button.opt', { type: 'button', dataset: { value: k }, class: icons ? null : 'opt--plain' },
    icons ? h('span.opt__icon', { 'aria-hidden': 'true' }, icons[k] ? svg('svg', { viewBox: '0 0 40 40' }, svg('path', { d: icons[k], fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) : null) : null,
    h('span.opt__title', names?.[k] || label(group, k)),
    (hints?.[k] ?? hint(group, k)) ? h('span.opt__hint', hints?.[k] ?? hint(group, k)) : null));
  items.push(h('button.opt.opt--plain.opt--none', { type: 'button', dataset: { value: NONE } }, h('span.opt__title', NONE_LABEL)));
  const wrap = h('div.opts', { class: compact ? 'opts--compact' : null }, items);
  radioGroup(wrap, items, { selected: value, onSelect, label: title, deselect: true });
  return h('div.qgroup', h('div.qgroup__head', h('h2.qgroup__title', title), note ? h('p.qgroup__note', note) : null), wrap);
}

function scale({ title, note, value, labels, ends, onChange }) {
  const out = h('p.scale__value', { 'aria-hidden': 'true' });
  const input = h('input.range', { type: 'range', min: 1, max: 5, step: 1, value: String(value), 'aria-label': title });
  const sync = () => {
    const v = Number(input.value);
    input.style.setProperty('--val', `${((v - 1) / 4) * 100}%`);
    out.textContent = labels[v - 1];
    input.setAttribute('aria-valuetext', labels[v - 1]);
  };
  input.addEventListener('input', () => { sync(); onChange(Number(input.value)); });
  sync();
  return h('div.qgroup', h('div.qgroup__head', h('h2.qgroup__title', title), note ? h('p.qgroup__note', note) : null),
    h('div.scale', out, input, h('div.scale__ends', { 'aria-hidden': 'true' }, h('span', ends[0]), h('span', ends[1]))));
}

function renderYou(root) {
  const p = store.profile;
  const skinKeys = Object.keys(getData().taste?.labels?.skinDepths || SKIN);
  const sw = skinKeys.map((k) => h('button.swatch', { type: 'button', dataset: { value: k } },
    h('span.swatch__dot', { style: { '--dot': SKIN[k] || '#ccc' } }), h('span.swatch__label', label('skinDepths', k))));
  sw.push(h('button.swatch.swatch--none', { type: 'button', dataset: { value: NONE } },
    h('span.swatch__dot', { 'aria-hidden': 'true' }), h('span.swatch__label', NONE_LABEL)));
  const skinWrap = h('div.swatches', sw);
  radioGroup(skinWrap, sw, { selected: p.skinDepth, label: 'Skin tone', deselect: true, onSelect: (v) => store.updateProfile({ skinDepth: v }) });

  mount(root,
    h('div.qgroup', h('div.qgroup__head', h('h2.qgroup__title', 'Skin tone'), h('p.qgroup__note', 'Pick the closest. It helps us choose hair colors that flatter you.')), skinWrap),
    optionGroup({ title: 'Undertone', note: 'Not sure? Look at the veins on your wrist in daylight.', group: 'undertones', value: p.undertone, onSelect: (v) => store.updateProfile({ undertone: v }) }),
    optionGroup({ title: 'Hair texture', note: 'How your hair dries when you leave it alone.', group: 'textures', value: p.hair.texture, icons: TEXTURE_ICON, onSelect: (v) => store.updateProfile({ hair: { texture: v } }) }),
    optionGroup({ title: 'Hair thickness', group: 'thickness', value: p.hair.thickness, compact: true, onSelect: (v) => store.updateProfile({ hair: { thickness: v } }) }),
    optionGroup({ title: 'Current length', note: 'Longer cuts may need time to grow out, and we will say so.', group: 'lengths', value: p.hair.length, compact: true, onSelect: (v) => store.updateProfile({ hair: { length: v } }) }),
    optionGroup({ title: 'Show me cuts that are', group: 'presentation', value: p.presentation, compact: true,
      names: { masc: 'Masculine', fem: 'Feminine', unisex: 'Any style' },
      hints: { unisex: 'Show everything that suits me' },
      onSelect: (v) => store.updateProfile({ presentation: v }) }),
    scale({ title: 'Time you will spend on your hair', value: p.maintenance, labels: UPKEEP, ends: ['None', 'Lots'], onChange: (v) => store.updateProfile({ maintenance: v }) }),
    scale({ title: 'How big a change you want', value: p.daring, labels: DARING, ends: ['Subtle', 'Dramatic'], onChange: (v) => store.updateProfile({ daring: v }) }),
  );
}

// ---------------------------------------------------------------- step 3: taste
const TASTE_GROUPS = [
  { key: 'colors', group: 'favoriteColors', title: 'Colors you love', note: 'The colors you wear or surround yourself with.', dots: true },
  { key: 'fashion', group: 'fashion', title: 'Clothes you wear, or want to', note: 'Your outfit suggestions start here.' },
  { key: 'music', group: 'music', title: 'Music you play most' },
  { key: 'anime', group: 'animeGenres', title: 'Anime you watch' },
  { key: 'vibes', group: 'vibes', title: 'Words that sound like you' },
];

export function quickVibes(profile, taste) {
  const acc = {};
  const add = (vibes, w) => {
    if (!vibes) return;
    if (Array.isArray(vibes)) vibes.forEach((v) => { acc[v] = (acc[v] || 0) + w; });
    else for (const [v, n] of Object.entries(vibes)) acc[v] = (acc[v] || 0) + n * w;
  };
  profile.taste.colors.forEach((id) => add(taste.favoriteColors?.[id]?.vibes, 1));
  profile.taste.fashion.forEach((id) => add(taste.fashion?.[id]?.vibes, 1.5));
  profile.taste.music.forEach((id) => add(taste.music?.[id]?.vibes, 1));
  profile.taste.anime.forEach((id) => add(taste.animeGenres?.[id]?.vibes, 1));
  profile.taste.vibes.filter((id) => id !== NONE).forEach((id) => add({ [id]: 3 }, 2));
  return Object.entries(acc).sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

function renderTaste(root) {
  const taste = getData().taste || {};
  const meter = h('div.vibe-meter', { 'aria-live': 'polite' });
  const drawMeter = () => {
    const top = quickVibes(store.profile, taste).slice(0, 3);
    meter.textContent = '';
    meter.append(h('span.vibe-meter__label', 'Your vibe so far'));
    if (!top.length) meter.append(h('span.vibe-meter__empty', 'Pick a few things below and it shows up here.'));
    top.forEach((v) => meter.append(h('span.sticker', label('vibes', v))));
  };

  const groups = TASTE_GROUPS.map((g) => {
    const limit = LIMITS[g.key];
    const count = h('span.qgroup__count');
    const hintEl = h('p.qgroup__hint', { 'aria-live': 'polite' });
    const keys = Object.keys(taste.labels?.[g.group] || {});
    const chips = keys.map((k) => h('button.chip', { type: 'button', dataset: { value: k }, 'aria-pressed': String(store.profile.taste[g.key].includes(k)) },
      g.dots ? h('span.chip__dot', { style: { background: FAV_HEX[k] || '#ccc' } }) : null,
      label(g.group, k)));
    chips.push(h('button.chip.chip--none', { type: 'button', dataset: { value: NONE }, 'aria-pressed': String(store.profile.taste[g.key].includes(NONE)) }, NONE_LABEL));
    const sync = () => {
      const sel = store.profile.taste[g.key];
      chips.forEach((c) => c.setAttribute('aria-pressed', String(sel.includes(c.dataset.value))));
      count.textContent = sel.includes(NONE) ? NONE_LABEL : `${sel.length} of ${limit}`;
    };
    chips.forEach((c) => c.addEventListener('click', () => {
      const k = c.dataset.value;
      const sel = store.profile.taste[g.key].filter((x) => x !== NONE || k === NONE);
      let next;
      if (sel.includes(k)) next = sel.filter((x) => x !== k);
      else if (k === NONE) next = [NONE]; // "prefer not to say" clears the group
      else if (sel.length >= limit) { toast(`Pick up to ${limit} here. Remove one first.`); return; }
      else next = [...sel, k];
      store.updateProfile({ taste: { [g.key]: next } });
      const hText = hint(g.group, k);
      hintEl.textContent = '';
      if (hText && next.includes(k)) hintEl.append(h('strong', `${label(g.group, k)}: `), hText);
      sync();
      drawMeter();
      audio.play('click');
    }));
    sync();
    return h('div.qgroup',
      h('div.qgroup__head', h('h2.qgroup__title', g.title), count, g.note ? h('p.qgroup__note', g.note) : null),
      h('div.chips', { role: 'group', 'aria-label': g.title }, chips),
      hintEl);
  });
  drawMeter();
  mount(root, meter, groups);
}

// ---------------------------------------------------------------- step 4: hair you love
function renderHair(root) {
  renderPicker(root);
}
