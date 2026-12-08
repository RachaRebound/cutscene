import { h, svg, icon, mount } from './dom.js';
import { getData, hairImage } from '../data.js';
import { store } from '../state.js';
import { hairCard } from './cards.js';
import { openHairstyle, characterRail } from './details.js';

/** Deterministic daily pick so the home page changes a little each day. */
function dailyPick(list, n, salt = 0) {
  const day = Math.floor(Date.now() / 864e5) + salt;
  const scored = list.map((x, i) => ({ x, k: Math.sin((i + 1) * 12.9898 + day * 78.233) * 43758.5453 % 1 }));
  return scored.sort((a, b) => a.k - b.k).slice(0, n).map((s) => s.x);
}

export function renderHome(main) {
  const d = getData();
  const nChars = d.anime.length + d.icons.length;
  const hasReport = !!store.report;

  const hero = h('section.hero', { 'aria-labelledby': 'hero-title' },
    h('div.wrap.hero__grid',
      h('div.hero__copy',
        h('span.hero__kana', { 'aria-hidden': 'true' }, 'カットシーン'),
        h('h1.cutword#hero-title',
          h('span.cutword__a', { 'aria-hidden': 'true' }, 'CUTSCENE'),
          h('span.cutword__b', { 'aria-hidden': 'true' }, 'CUTSCENE'),
          // drawn in the same 0–100 space as the clip-paths, so the dashes sit exactly on the cut at any size
          svg('svg', { class: 'cutword__line', viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' },
            svg('line', { x1: -3, y1: 66.84, x2: 105, y2: 36.6 })),
          icon('i-scissors', 'cutword__snip'),
          h('span.visually-hidden', 'CUTSCENE, the haircut, hair color and outfit finder')),
        h('p.hero__lead', 'Find the haircut that suits your face, your taste and the characters you love.'),
        h('p.hero__sub', 'Pick your face shape, tell us what you like, and point at hair you love from anime or real life. You get a cut, a hair color and an outfit, each with the reasons.'),
        h('div.btn-row.hero__ctas',
          h('a.btn.btn--primary.btn--lg', { href: '#/scan' }, icon('i-scissors'), store.profile.faceShape ? 'Continue style scan' : 'Start style scan'),
          hasReport
            ? h('a.btn.btn--ghost.btn--lg', { href: '#/result' }, 'Open my report')
            : h('a.btn.btn--ghost.btn--lg', { href: '#/hairstyles' }, 'Browse hairstyles')),
        h('div.hero__facts',
          d.hairstyles.length ? h('span.sticker', `${d.hairstyles.length} haircuts`) : null,
          d.colors.length ? h('span.sticker.sticker--paper', `${d.colors.length} hair colors`) : null,
          nChars ? h('span.sticker.sticker--red', `${nChars} characters`) : null),
      ),
      h('div.hero__stage', { 'aria-hidden': 'true' },
        h('div.hero__panel'),
        h('img.hero__art.hero__art--boy', { src: 'assets/art/hero-boy.webp', alt: '', width: 719, height: 1097, decoding: 'async', fetchpriority: 'high' }),
        h('img.hero__art.hero__art--girl', { src: 'assets/art/hero-girl.webp', alt: '', width: 756, height: 1100, decoding: 'async', fetchpriority: 'high' }),
        h('span.sticker.hero__label.hero__label--girl', 'Wolf cut, red underlayer'),
        h('span.sticker.sticker--ink.hero__label.hero__label--boy', 'Two-block, silver top'),
      ),
    ),
  );

  const story = h('section.section.wrap', { 'aria-labelledby': 'story-title' },
    h('div.section__head', h('div', h('h2.h-section#story-title', 'How a scan works'), h('p', 'Four short scenes. Nothing to sign up for, and your answers stay in this browser.'))),
    h('ol.story__strip',
      scene('Scene 1', 'i-face', 'Your face', 'Pick one of seven face shapes, or let your camera measure it right on your device.'),
      scene('Scene 2', 'i-palette', 'Your taste', 'The colors, clothes, music and anime you like become your vibe.'),
      scene('Scene 3', 'i-heart', 'Hair you love', 'Choose anime characters, real people or cuts from the catalog, or upload a picture.'),
      scene('Final scene', 'i-sparkle', 'Your cut', 'A haircut, hair color and outfit, your character matches, and notes for your barber.'),
    ),
  );

  const withImg = (list) => list.filter((c) => c.image);
  const chars = [...dailyPick(withImg(d.anime), 10), ...dailyPick(withImg(d.icons), 6, 7)];
  const charSection = chars.length ? h('section.section.wrap', { 'aria-labelledby': 'chars-title' },
    h('div.section__head',
      h('div', h('h2.h-section#chars-title', 'Start from hair you already love'), h('p', 'Open a character to see their cut, then add it to your picks. Your results lean toward what you pick.')),
      h('a.btn.btn--ghost', { href: '#/characters' }, 'All characters')),
    characterRail(chars),
  ) : null;

  const withArt = d.hairstyles.filter((x) => hairImage(x.id));
  const pool = withArt.length >= 8 ? withArt : d.hairstyles;
  const cuts = dailyPick(pool, 12, 3);
  const catalog = cuts.length ? h('section.section.wrap', { 'aria-labelledby': 'cat-title' },
    h('div.section__head',
      h('div', h('h2.h-section#cat-title', 'From the catalog'), h('p', 'Every cut comes with face-shape ratings, styling steps and words to tell your barber.')),
      h('a.btn.btn--ghost', { href: '#/hairstyles' }, `All ${d.hairstyles.length} hairstyles`)),
    h('div.rail.rail--cuts', cuts.map((hs) => hairCard(hs, { onClick: () => openHairstyle(hs.id) }))),
  ) : null;

  const band = h('section.band', { 'aria-labelledby': 'band-title' },
    h('div.wrap.band__inner',
      h('div', h('h2#band-title', 'Four short scenes to your next haircut.'), h('p', 'Free, no account needed. Save your report afterwards if you want it on your phone at the barber.')),
      h('a.btn.btn--pink.btn--lg', { href: '#/scan' }, icon('i-scissors'), 'Start style scan')),
  );

  mount(main, hero, story, charSection, catalog, band);
  document.body.classList.add('has-band');
  return () => document.body.classList.remove('has-band');
}

function scene(num, ic, title, text) {
  return h('li.story__panel',
    h('span.story__scene', num),
    h('span.story__icon', { 'aria-hidden': 'true' }, icon(ic)),
    h('h3', title),
    h('p', text));
}
