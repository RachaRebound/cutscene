import { store } from './state.js';
import { loadData } from './data.js';
import { route, start } from './router.js';
import { runLoader } from './ui/loader.js';
import { health, auth } from './api.js';
import * as audio from './audio.js';
import { h, mount } from './ui/dom.js';
import { renderHome } from './ui/home.js';
import { renderScan } from './ui/scan.js';
import { renderResult } from './ui/result.js';
import { renderHairstyles, renderCharacters } from './ui/browse.js';
import { renderFilms } from './ui/films.js';
import { renderWigs } from './ui/wigs.js';
import { renderMe, renderCredits } from './ui/profile.js';
import { openAuth } from './ui/auth.js';
import { closeAllModals } from './ui/modal.js';

window.__csBooted = true; // every import above loaded; js/boot-check.js stops waiting

const ICONS = 'assets/brand/icons.svg';
const $ = (id) => document.getElementById(id);
const main = $('main');

// ---------------------------------------------------------------- theme (light by default)
const themeBtn = $('theme-toggle');
function applyTheme(theme) {
  const dark = theme === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  try { localStorage.setItem('cs.theme', dark ? 'dark' : 'light'); } catch { /* private mode */ }
  themeBtn.setAttribute('aria-pressed', String(dark));
  themeBtn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  themeBtn.querySelector('use')?.setAttribute('href', `${ICONS}#${dark ? 'i-sun' : 'i-moon'}`);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#151114' : '#F2EAEC'));
}
applyTheme(document.documentElement.dataset.theme);
themeBtn.addEventListener('click', () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));

// ---------------------------------------------------------------- sound (off by default)
const soundBtn = $('sound-toggle');
function drawSound(on) {
  soundBtn.setAttribute('aria-pressed', String(on));
  soundBtn.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on');
  soundBtn.querySelector('use')?.setAttribute('href', `${ICONS}#${on ? 'i-sound-on' : 'i-sound-off'}`);
}
async function setSound(on) {
  store.setPrefs({ sound: on });
  drawSound(on);
  await audio.enable(on);
}
drawSound(store.prefs.sound);
soundBtn.addEventListener('click', async () => {
  const on = !store.prefs.sound;
  await setSound(on);
  if (on) audio.play('click');
});

// ---------------------------------------------------------------- mobile menu
const nav = $('nav');
const navToggle = $('nav-toggle');
function setMenu(open) {
  nav.classList.toggle('is-open', open);
  navToggle.setAttribute('aria-expanded', String(open));
  navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
}
navToggle.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('is-open')) { setMenu(false); navToggle.focus(); } });

// ---------------------------------------------------------------- account button
const accountBtn = $('account-btn');
function drawAccount() {
  const u = store.user;
  accountBtn.hidden = store.server === null; // no server: no accounts on this copy
  accountBtn.textContent = u ? (u.displayName || 'My account') : 'Sign in';
  accountBtn.setAttribute('aria-label', u ? `Account: ${u.displayName || u.email}` : 'Sign in');
}
accountBtn.addEventListener('click', () => {
  if (store.user) location.hash = '#/me';
  else openAuth({ mode: 'login', onDone: () => { if (location.hash === '#/me') location.reload(); } });
});

// ---------------------------------------------------------------- report link in the nav
const reportLink = $('nav-result');
const drawReportLink = () => { reportLink.hidden = !store.report; };

store.subscribe((what) => {
  if (what === 'user' || what === 'server') drawAccount();
  if (what === 'report') drawReportLink();
});
drawReportLink();

// ---------------------------------------------------------------- routes
route('/', renderHome);
route('/scan', renderScan);
route('/scan/:step', renderScan);
route('/result', renderResult);
route('/hairstyles', renderHairstyles);
route('/characters', renderCharacters);
route('/films', renderFilms);
route('/wigs', renderWigs);
route('/me', renderMe);
route('/credits', renderCredits);

function notFound(el) {
  mount(el, h('section.wrap.page-head',
    h('span.page-head__kana', { 'aria-hidden': 'true' }, 'ナイ'),
    h('h1', 'This page is not here'),
    h('p.lead', 'The link may be old. Head back to the start, or run a style scan.'),
    h('div.btn-row', { style: { marginTop: '24px' } }, h('a.btn.btn--primary', { href: '#/' }, 'Go home'), h('a.btn.btn--ghost', { href: '#/scan' }, 'Start style scan'))));
}

function onRoute(path) {
  setMenu(false);
  closeAllModals();
  const section = path.split('/')[1] || '';
  document.querySelectorAll('[data-nav]').forEach((a) => {
    if (a.dataset.nav === section) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const titles = { '': 'Find the haircut that fits you', scan: 'Style scan', result: 'Your report', hairstyles: 'Hairstyles', characters: 'Characters', films: 'Anime, movies & games', wigs: 'Wigs', me: 'Saved reports', credits: 'Credits' };
  document.title = `${titles[section] ?? 'Not found'} | CUTSCENE`;
}

// ---------------------------------------------------------------- boot
const preload = (src) => new Promise((resolve) => {
  const img = new Image();
  img.onload = img.onerror = () => resolve();
  img.src = src;
});

const dataReady = loadData();
const serverReady = health().then(async (info) => {
  store.setServer(info);
  if (!info) { store.setUser(null); return; }
  try { store.setUser(await auth.me()); } catch { store.setUser(null); }
});
drawAccount();

const firstVisit = !store.prefs.entered;
runLoader({
  tasks: [
    dataReady,
    serverReady,
    document.fonts ? document.fonts.ready : Promise.resolve(),
    preload('assets/art/mascot.webp'),
    preload('assets/art/hero-girl.webp'),
    preload('assets/art/hero-boy.webp'),
  ],
  minMs: firstVisit ? 1900 : 800,
  firstVisit,
  onEnter: async ({ sound }) => {
    if (sound !== null) {
      store.setPrefs({ entered: true });
      await setSound(sound);
      if (sound) audio.play('snip');
    } else if (store.prefs.sound) {
      // browsers only allow audio after a click or key press
      const arm = () => { audio.enable(true); };
      addEventListener('pointerdown', arm, { once: true });
      addEventListener('keydown', arm, { once: true });
    }
    await dataReady;
    start(main, { notFound, changed: onRoute });
  },
});
