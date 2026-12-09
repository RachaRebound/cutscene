// Step 4 of the scan: pick up to 3 looks from anime, real/fictional people, the catalog, or a picture.
import { h, icon, mount, picture, debounce } from './dom.js';
import { getData, label, colorName, characterTarget, hairstyleTarget } from '../data.js';
import { store, LIMITS } from '../state.js';
import { characterCard, hairCard } from './cards.js';
import { openCharacter, openHairstyle } from './details.js';
import { toast } from './toast.js';
import { analyzeImage, fileToDataUrl, providerName, aiStatus } from '../ai/client.js';
import * as audio from '../audio.js';

const PAGE = 36;
const TAB_KEY = 'cs.pickerTab';

function toggleTarget(target) {
  if (store.hasTarget(target.kind, target.id)) {
    store.removeTarget(target.kind, target.id);
    return;
  }
  if (!store.addTarget(target)) {
    toast(`You can pick up to ${LIMITS.targets}. Remove one from your picks first.`);
    return;
  }
  audio.play('snip');
}

function thumb(t) {
  if (t.image) return h('img.tray__thumb', { src: t.image, alt: '', referrerPolicy: 'no-referrer' });
  return h('span.tray__thumb', { style: { '--ph': t.hairHex || 'var(--c-pink)' }, 'aria-hidden': 'true' });
}

export function renderPicker(root) {
  const d = getData();
  const tray = h('div.tray');
  const trayLive = h('p.visually-hidden', { 'aria-live': 'polite' });
  const drawTray = () => {
    const t = store.profile.targets;
    tray.textContent = '';
    tray.append(h('span.tray__title', `Your picks: ${t.length} of ${LIMITS.targets}`));
    const items = h('div.tray__items');
    t.forEach((x) => items.append(h('span.tray__item', thumb(x), h('span', x.name),
      h('button.tray__remove', { type: 'button', 'aria-label': `Remove ${x.name}`, onClick: () => store.removeTarget(x.kind, x.id) }, icon('i-close')))));
    for (let i = t.length; i < LIMITS.targets; i++) items.append(h('span.tray__slot', { 'aria-hidden': 'true' }));
    tray.append(items);
    if (!t.length) {
      const skip = !!store.profile.skipTargets;
      tray.append(
        h('span.hint', skip ? 'Skipped. Your taste leads instead.' : 'Nothing picked yet. That is fine: your taste leads instead.'),
        h('button.chip.chip--none', { type: 'button', 'aria-pressed': String(skip),
          onClick: () => { store.updateProfile({ skipTargets: !skip }); drawTray(); } }, 'Prefer not to pick'));
    }
    trayLive.textContent = t.length ? `Picked: ${t.map((x) => x.name).join(', ')}` : 'No picks';
  };

  const TABS = [
    { id: 'anime', text: 'Anime', ic: 'i-star', n: d.anime.length },
    { id: 'people', text: 'Real and fictional', ic: 'i-user', n: d.icons.length },
    { id: 'cuts', text: 'Hairstyles', ic: 'i-scissors', n: d.hairstyles.length },
    { id: 'upload', text: 'Upload a picture', ic: 'i-upload' },
  ].filter((t) => t.id === 'upload' || t.n > 0);
  let current = sessionStorage.getItem(TAB_KEY);
  if (!TABS.some((t) => t.id === current)) current = TABS[0].id;

  const panel = h('div', { role: 'tabpanel', id: 'picker-panel', tabIndex: -1 });
  const tabButtons = TABS.map((t) => h('button.tab', {
    type: 'button', role: 'tab', id: `tab-${t.id}`, 'aria-controls': 'picker-panel',
    onClick: () => select(t.id, true),
    onKeydown: (e) => {
      const i = TABS.findIndex((x) => x.id === t.id);
      const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      const n = TABS[(i + dir + TABS.length) % TABS.length];
      select(n.id, true);
      document.getElementById(`tab-${n.id}`)?.focus();
    },
  }, icon(t.ic), t.text, t.n ? h('span.chip__count', ` ${t.n}`) : null));
  const tabs = h('div.tabs', { role: 'tablist', 'aria-label': 'Pick from' }, tabButtons);

  let panelCleanup = null;
  function select(id) {
    current = id;
    sessionStorage.setItem(TAB_KEY, id);
    tabButtons.forEach((b, i) => {
      const on = TABS[i].id === id;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    panel.setAttribute('aria-labelledby', `tab-${id}`);
    panelCleanup?.();
    panelCleanup = ({ anime: animePanel, people: peoplePanel, cuts: cutsPanel, upload: uploadPanel })[id](panel);
  }

  mount(root, tray, trayLive, tabs, panel);
  drawTray();
  select(current);
  const unsub = store.subscribe((what) => {
    if (what !== 'profile') return;
    drawTray();
    panel.querySelectorAll('[data-target-kind]').forEach((el) => {
      el.setAttribute('aria-pressed', String(store.hasTarget(el.dataset.targetKind, el.dataset.targetId)));
    });
  });
  // the scan page re-renders on navigation; drop the subscription when the panel leaves the DOM
  const obs = new MutationObserver(() => { if (!root.isConnected) { unsub(); panelCleanup?.(); obs.disconnect(); } });
  obs.observe(document.getElementById('main') || document.body, { childList: true });
}

// ---------------------------------------------------------------- shared grid with search + filters
export function filterChips(name, options, value, onChange) {
  const chips = options.map(([v, text]) => {
    const c = h('button.chip', { type: 'button', 'aria-pressed': String(v === value) }, text);
    c.addEventListener('click', () => {
      chips.forEach((x) => x.setAttribute('aria-pressed', String(x === c)));
      onChange(v);
    });
    return c;
  });
  return h('div.chips', { role: 'group', 'aria-label': name }, chips);
}

function gridPanel(root, { items, searchText, filters, renderItem, placeholder, emptyText }) {
  const state = { q: '', shown: PAGE, f: Object.fromEntries(filters.map((f) => [f.key, f.options[0][0]])) };
  const search = h('input.input', { type: 'search', placeholder, 'aria-label': placeholder });
  const count = h('p.result-count', { 'aria-live': 'polite' });
  const grid = h('div.grid');
  const more = h('div.more');
  const draw = () => {
    const q = state.q.trim().toLowerCase();
    const list = items.filter((it) => (!q || searchText(it).includes(q)) && filters.every((f) => state.f[f.key] === 'all' || f.test(it, state.f[f.key])));
    grid.textContent = '';
    list.slice(0, state.shown).forEach((it) => grid.append(renderItem(it)));
    count.textContent = list.length ? `${list.length} found` : '';
    more.textContent = '';
    if (!list.length) grid.append(h('div.empty', { style: { gridColumn: '1 / -1' } }, h('p', emptyText), h('button.btn.btn--sm.btn--ghost', { type: 'button', onClick: () => { search.value = ''; state.q = ''; draw(); } }, 'Clear search')));
    if (list.length > state.shown) more.append(h('button.btn.btn--ghost', { type: 'button', onClick: () => { state.shown += PAGE; draw(); } }, `Show more (${list.length - state.shown} left)`));
  };
  search.addEventListener('input', debounce(() => { state.q = search.value; state.shown = PAGE; draw(); }, 160));
  mount(root,
    h('div.filterbar', h('label.search', icon('i-search'), search), ...filters.map((f) => filterChips(f.name, f.options, state.f[f.key], (v) => { state.f[f.key] = v; state.shown = PAGE; draw(); })), count),
    grid, more);
  draw();
}

function selectableCharacter(c) {
  const target = characterTarget(c);
  const card = characterCard(c, { pressed: store.hasTarget(target.kind, c.id), onClick: () => toggleTarget(characterTarget(c)) });
  card.dataset.targetKind = target.kind;
  card.dataset.targetId = c.id;
  return h('div.gcard', card, h('span.gcard__check', { 'aria-hidden': 'true' }, icon('i-check')),
    h('button.icon-btn.gcard__info', { type: 'button', 'aria-label': `About ${c.name}`, onClick: () => openCharacter(c.kind, c.id) }, icon('i-info')));
}

function charSearchText(c) {
  if (!c._q) {
    const d = getData();
    c._q = [c.name, c.series, c.knownFor, ...(c.hairstyles || []).map((id) => d.hairById.get(id)?.name), c.hairColor && colorName(c.hairColor)].filter(Boolean).join(' ').toLowerCase();
  }
  return c._q;
}

const GENDER = { key: 'gender', name: 'Gender', options: [['all', 'Everyone'], ['male', 'Male'], ['female', 'Female']], test: (c, v) => c.gender === v };

function animePanel(root) {
  gridPanel(root, {
    items: getData().anime,
    searchText: charSearchText,
    filters: [GENDER],
    renderItem: selectableCharacter,
    placeholder: 'Search by name, series or haircut',
    emptyText: 'No anime characters match that search.',
  });
}

function peoplePanel(root) {
  gridPanel(root, {
    items: getData().icons,
    searchText: charSearchText,
    filters: [{ key: 'kind', name: 'Type', options: [['all', 'All'], ['irl', 'Real people'], ['fictional', 'Fictional']], test: (c, v) => c.kind === v }, GENDER],
    renderItem: selectableCharacter,
    placeholder: 'Search by name or haircut',
    emptyText: 'Nobody matches that search.',
  });
}

function cutsPanel(root) {
  const lengths = Object.entries(getData().taste?.labels?.lengths || {});
  gridPanel(root, {
    items: getData().hairstyles,
    searchText: (hs) => (hs._q ||= [hs.name, ...(hs.aka || []), hs.description].join(' ').toLowerCase()),
    filters: [
      { key: 'length', name: 'Length', options: [['all', 'Any length'], ...lengths], test: (hs, v) => hs.length === v },
      { key: 'pres', name: 'Style', options: [['all', 'Any style'], ['masc', 'Masculine'], ['fem', 'Feminine'], ['unisex', 'Unisex']], test: (hs, v) => hs.presentation === v },
    ],
    renderItem: (hs) => {
      const target = hairstyleTarget(hs);
      const card = hairCard(hs, { pressed: store.hasTarget('hairstyle', hs.id), onClick: () => toggleTarget(hairstyleTarget(hs)) });
      card.dataset.targetKind = target.kind;
      card.dataset.targetId = hs.id;
      return h('div.gcard', card, h('span.gcard__check', { 'aria-hidden': 'true' }, icon('i-check')),
        h('button.icon-btn.gcard__info', { type: 'button', 'aria-label': `About the ${hs.name}`, onClick: () => openHairstyle(hs.id) }, icon('i-info')));
    },
    placeholder: 'Search haircuts',
    emptyText: 'No haircuts match that search.',
  });
}

// ---------------------------------------------------------------- upload
function uploadPanel(root) {
  const d = getData();
  const fileInput = h('input', { type: 'file', accept: 'image/*', class: 'visually-hidden', tabIndex: -1, 'aria-hidden': 'true' });
  const note = h('p.privacy-note');
  aiStatus().then(({ online }) => {
    note.textContent = online
      ? `Your picture is sent through this site to ${providerName(online)} to identify the haircut. It is not stored. Pictures of other people: only use ones you are allowed to share.`
      : 'Your picture is analyzed on this device and never uploaded. The first time, your browser downloads the image model once.';
  });

  const drop = h('div.drop', { role: 'button', tabIndex: 0, 'aria-label': 'Choose a picture of the hair you want' },
    h('span.drop__icon', { 'aria-hidden': 'true' }, icon('i-image')),
    h('strong', 'Drop a picture here, or choose one'),
    h('p', 'Anime art or a real photo both work. Pick one where the hair is clearly visible. You can also paste an image.'));
  const open = () => fileInput.click();
  drop.addEventListener('click', open);
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('is-over');
    const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f) handle(f);
  });
  fileInput.addEventListener('change', () => { const f = fileInput.files?.[0]; fileInput.value = ''; if (f) handle(f); });
  const onPaste = (e) => {
    const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f) handle(f);
  };
  window.addEventListener('paste', onPaste);

  const idle = () => mount(root, drop, fileInput, h('div', { style: { marginTop: '12px' } }, note));

  async function handle(file) {
    if (file.size > 25 * 1024 * 1024) { toast('That file is very large. Use a picture under 25 MB.'); return; }
    const previewUrl = URL.createObjectURL(file);
    const status = h('p', { role: 'status', style: { fontWeight: '700' } }, 'Preparing the picture…');
    const bar = h('i');
    const progress = h('div.progress-line', { 'aria-hidden': 'true' }, bar);
    const body = h('div.upload__body', status, progress);
    mount(root, h('div.upload',
      h('div.upload__preview', h('img', { src: previewUrl, alt: 'Your picture' })),
      body), fileInput);

    let dataUrl, thumbUrl;
    try {
      [dataUrl, thumbUrl] = await Promise.all([fileToDataUrl(file, 1024, 0.88), fileToDataUrl(file, 160, 0.72)]);
    } catch {
      status.textContent = 'That file could not be opened as a picture.';
      body.append(h('button.btn.btn--ghost', { type: 'button', onClick: idle }, 'Choose another picture'));
      return;
    }
    let r;
    try {
      r = await analyzeImage(dataUrl, {
        hairstyles: d.hairstyles, colors: d.colors,
        onProgress: (e) => {
          status.textContent = e.message ? `${e.message}…` : 'Analyzing…';
          if (typeof e.progress === 'number') bar.style.setProperty('--w', `${Math.round(e.progress * 100)}%`);
        },
      });
    } catch (e) {
      status.textContent = e?.message || 'The picture could not be analyzed.';
      body.append(h('div.btn-row', h('button.btn.btn--ghost', { type: 'button', onClick: idle }, 'Try another picture')));
      return;
    }
    progress.remove();
    showResult(r, thumbUrl, body, status);
  }

  function showResult(r, thumbUrl, body, status) {
    status.textContent = r.hairstyles.length ? 'Here is what we see' : 'We could not find a clear hairstyle in this picture.';
    const picked = new Set(r.hairstyles.filter((x, i) => i === 0 || x.confidence >= 0.25).slice(0, 3).map((x) => x.id));
    const rows = r.hairstyles.map((x) => {
      const hs = d.hairById.get(x.id);
      if (!hs) return null;
      const pct = Math.round(x.confidence * 100);
      const row = h('button.conf', { type: 'button', 'aria-pressed': String(picked.has(x.id)) },
        h('span.conf__box', { 'aria-hidden': 'true' }, icon('i-check')),
        h('span.conf__name', hs.name),
        h('span.conf__pct', `${pct}%`),
        h('span.conf__bar', { 'aria-hidden': 'true' }, h('i', { style: { '--w': `${pct}%` } })));
      row.addEventListener('click', () => {
        if (picked.has(x.id)) picked.delete(x.id); else picked.add(x.id);
        row.setAttribute('aria-pressed', String(picked.has(x.id)));
      });
      return row;
    });
    const colors = r.hairColors.map((x) => d.colorById.get(x.id)).filter(Boolean);
    const meta = [r.subject && `Looks like ${r.subject.startsWith('a') ? 'an' : 'a'} ${r.subject}`, r.length && `${label('lengths', r.length).toLowerCase()} length`, r.texture && `${label('textures', r.texture).toLowerCase()} texture`].filter(Boolean).join(', ');
    const add = h('button.btn.btn--primary', { type: 'button', onClick: () => {
      if (!picked.size) { toast('Tick at least one haircut to use.'); return; }
      const top = r.hairstyles.find((x) => picked.has(x.id));
      const target = {
        kind: 'upload',
        id: `upload-${Date.now().toString(36)}`,
        name: `Your picture (${d.hairById.get(top.id)?.name || 'haircut'})`,
        image: thumbUrl,
        hairstyles: r.hairstyles.filter((x) => picked.has(x.id)).map((x) => ({ id: x.id, confidence: Math.max(0.5, x.confidence) })),
        hairColors: colors.slice(0, 2).map((c) => c.id),
      };
      if (store.addTarget(target)) { toast('Added your picture to your picks'); audio.play('snip'); idle(); }
      else toast(`You can pick up to ${LIMITS.targets}. Remove one from your picks first.`);
    } }, icon('i-plus'), 'Add to my picks');

    body.append(
      h('div.analysis',
        r.description ? h('p.analysis__desc', r.description) : null,
        meta ? h('p.hint', meta) : null,
        rows.length ? h('div', h('p.label', { style: { marginBottom: '8px' } }, 'Tick the cuts you want'), h('div.conf-list', rows)) : null,
        colors.length ? h('div', h('p.label', { style: { marginBottom: '6px' } }, 'Hair color'), h('div', { style: { display: 'grid', gap: '6px' } }, colors.map((c) => h('span.swatch-line', h('i', { style: { '--c': c.hex } }), c.name)))) : null,
        h('p.privacy-note', `Identified by ${providerName(r.via)}. AI can be wrong, so untick anything that does not match.`),
        h('div.btn-row', rows.length ? add : null, h('button.btn.btn--ghost', { type: 'button', onClick: idle }, 'Try another picture'))));
  }

  idle();
  return () => window.removeEventListener('paste', onPaste);
}
