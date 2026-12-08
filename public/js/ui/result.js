import { h, icon, mount, picture, wait, reducedMotion } from './dom.js';
import { getData, label, hairImage, fashionImage } from '../data.js';
import { store } from '../state.js';
import { go } from '../router.js';
import { hairPh, characterCard } from './cards.js';
import { openHairstyle, openCharacter, copyText } from './details.js';
import { openAuth } from './auth.js';
import { results as resultsApi, errorText } from '../api.js';
import { stylistText, providerName, aiStatus } from '../ai/client.js';
import { toast } from './toast.js';
import { UPKEEP, DARING, BLEACH } from './words.js';
import * as audio from '../audio.js';

export function renderResult(main) {
  const rep = store.report;
  const d = getData();
  const top = rep?.hairstyles?.[0];
  const hs = top && d.hairById.get(top.id);
  if (!hs) {
    mount(main, h('section.wrap.page-head',
      h('span.page-head__kana', { 'aria-hidden': 'true' }, 'ケッカ'),
      h('h1', 'No report yet'),
      h('p.lead', 'Run a style scan to get your haircut, hair color and outfit matches. It takes about three minutes.'),
      h('div.btn-row', { style: { marginTop: '24px' } }, h('a.btn.btn--primary.btn--lg', { href: '#/scan' }, icon('i-scissors'), 'Start style scan'))));
    return;
  }

  const firstView = !rep.revealed;
  const card = characterCardEl(rep, hs, top, firstView);
  const hero = h('section.wrap.result__hero', { 'aria-label': 'Your best haircut' }, card, intro(rep, hs, top));

  const sections = [
    hero,
    picksSection(rep, d),
    colorsSection(rep, d),
    outfitsSection(rep, d),
    twinsSection(rep, d),
    stylistSection(rep, d, hs),
    saveSection(rep, hs),
  ];
  mount(main, h('div.result', sections));

  let timer = null;
  let bar = null;
  if (firstView) {
    store.setReport({ ...rep, revealed: true });
    audio.play('reveal');
  }
  if (store.server && !store.user && !rep.savedId && !sessionStorage.getItem('cs.savebar')) {
    timer = setTimeout(() => {
      bar = h('div.savebar', { role: 'region', 'aria-label': 'Save your report' },
        h('p', 'Like this look? Save it with a free account.'),
        h('button.btn.btn--pink.btn--sm', { type: 'button', onClick: () => openAuth({ mode: 'signup', reason: 'save', onDone: () => saveReport(hs) }) }, 'Sign up'),
        h('button.icon-btn', { type: 'button', 'aria-label': 'Dismiss', onClick: () => { sessionStorage.setItem('cs.savebar', '1'); bar.remove(); } }, icon('i-close')));
      document.body.append(bar);
    }, firstView ? 3200 : 1200);
  }
  return () => { clearTimeout(timer); bar?.remove(); };
}

// ---------------------------------------------------------------- the character card
function teeth(n10, animate, pink) {
  const t = h('span.stat__teeth', { class: pink ? 'stat__teeth--pink' : null, 'aria-hidden': 'true' });
  const els = [];
  for (let i = 0; i < 10; i++) {
    const el = h('i', { style: { '--i': String(i) } });
    els.push(el);
    t.append(el);
  }
  const fillTeeth = () => els.forEach((el, i) => el.classList.toggle('on', i < n10));
  if (animate && !reducedMotion()) requestAnimationFrame(() => requestAnimationFrame(fillTeeth));
  else fillTeeth();
  return t;
}

function characterCardEl(rep, hs, top, animate) {
  const s = rep.stats || {};
  const face = Math.round(s.faceFit ?? 0);
  const vibe = Math.round(s.vibeMatch ?? 0);
  const upkeep = Math.min(5, Math.max(1, Math.round(s.upkeep ?? hs.maintenance ?? 3)));
  const bold = Math.min(5, Math.max(1, Math.round(s.boldness ?? hs.daring ?? 3)));
  const stat = (name, n10, val, note, pink, aria) => h('div.stat', { role: 'listitem', 'aria-label': aria },
    h('span', { 'aria-hidden': 'true' }, name), teeth(n10, animate, pink), h('span.stat__val', { 'aria-hidden': 'true' }, val), note ? h('span.stat__note', { 'aria-hidden': 'true' }, note) : null);

  const img = picture({ src: hairImage(hs.id), alt: `Illustration of a ${hs.name}`, phText: hs.name, phColor: hairPh(hs), loading: 'eager' });
  if (img.classList.contains('ph')) img.classList.add('ph--hair');
  const card = h('article.ccard', { class: animate ? 'is-revealing' : null, 'aria-label': `Your best cut: ${hs.name}, ${top.match}% match` },
    h('div.ccard__frame', img,
      h('span.ccard__rank', { 'aria-hidden': 'true' }, 'No.1'),
      h('span.match.ccard__match', { 'aria-hidden': 'true' }, String(top.match), h('small', '%'))),
    h('div.ccard__plate', h('p.ccard__name', hs.name), h('p.ccard__aka', hs.aka?.[0] ? `Also called ${hs.aka[0]}` : `${label('lengths', hs.length)} length`)),
    h('div.ccard__stats', { role: 'list', 'aria-label': 'Stats' },
      stat('Face fit', Math.round(face / 10), String(face), null, false, `Face fit ${face} out of 100`),
      stat('Vibe match', Math.round(vibe / 10), String(vibe), null, false, `Vibe match ${vibe} out of 100`),
      stat('Upkeep', upkeep * 2, `${upkeep}/5`, UPKEEP[upkeep - 1], true, `Upkeep ${upkeep} out of 5: ${UPKEEP[upkeep - 1]}`),
      stat('Boldness', bold * 2, `${bold}/5`, DARING[bold - 1], true, `Boldness ${bold} out of 5: ${DARING[bold - 1]}`)),
    rep.vibes?.top?.length ? h('div.ccard__vibes', { 'aria-label': 'Your vibe' }, rep.vibes.top.map((v) => h('span.tag', label('vibes', v)))) : null,
  );
  return card;
}

function intro(rep, hs, top) {
  const p = rep.profile || {};
  const picked = (p.targets || []).map((t) => t.name);
  return h('div.result__intro',
    h('div.result__title', h('h1', hs.name), h('span.match', { 'aria-label': `${top.match}% match` }, String(top.match), h('small', '%'))),
    rep.summary ? h('p.result__summary', rep.summary) : null,
    top.reasons?.length ? h('ul.reasons', top.reasons.map((r) => h('li', icon('i-check'), h('span', r)))) : null,
    top.warnings?.length ? h('ul.warnings', top.warnings.map((w) => h('li', icon('i-info'), h('span', w)))) : null,
    picked.length ? h('p.hint', `Based on your picks: ${picked.join(', ')}.`) : null,
    hs.barberTalk ? h('div.barber',
      h('p.barber__label', 'What to tell your barber'),
      h('p.barber__text', hs.barberTalk),
      h('button.btn.btn--sm.btn--ghost', { type: 'button', onClick: () => copyText(hs.barberTalk, 'Barber notes') }, icon('i-copy'), 'Copy')) : null,
    h('div.result__more',
      hs.styling?.length ? h('details', h('summary', 'How to style it at home'), h('div', h('ol.numlist', hs.styling.map((s) => h('li', s))))) : null,
      hs.products?.length ? h('details', h('summary', 'Products that help'), h('div', h('div.tags', hs.products.map((x) => h('span.tag', x))))) : null),
    h('div.btn-row',
      h('button.btn.btn--dark', { type: 'button', onClick: () => openHairstyle(hs.id, { match: top.match }) }, 'All about this cut'),
      h('a.btn.btn--ghost', { href: '#/scan/face' }, icon('i-edit'), 'Change my answers'),
      h('button.btn.btn--ghost', { type: 'button', onClick: () => window.print() }, icon('i-print'), 'Print')),
  );
}

// ---------------------------------------------------------------- sections
function section(id, title, note, ...content) {
  return h('section.section.wrap', { 'aria-labelledby': id },
    h('div.section__head', h('div', h('h2.h-section', { id }, title), note ? h('p', note) : null)),
    ...content);
}

function picksSection(rep, d) {
  const rest = rep.hairstyles.slice(1).map((p, i) => {
    const hs = d.hairById.get(p.id);
    if (!hs) return null;
    const img = picture({ src: hairImage(hs.id), alt: '', cls: 'pick__img', phText: hs.name.split(' ')[0], phColor: hairPh(hs) });
    return h('button.pick', { type: 'button', 'aria-label': `Number ${i + 2}: ${hs.name}, ${p.match}% match. Open details`, onClick: () => openHairstyle(hs.id, { match: p.match }) },
      img,
      h('span.pick__body',
        h('span.pick__rank', `No. ${i + 2}`),
        h('span.pick__name', hs.name),
        h('span.match', String(p.match), h('small', '%')),
        p.reasons?.length ? h('ul.pick__reasons', p.reasons.slice(0, 2).map((r) => h('li', r))) : null));
  });
  return section('picks-title', 'More cuts that suit you', 'Ranked by how well they fit your face, taste and routine.', h('div.picks', rest));
}

function colorsSection(rep, d) {
  const cards = (rep.colors || []).map((c) => {
    const col = d.colorById.get(c.id);
    if (!col) return null;
    const g = col.gradient || [col.hex, col.hex, col.hex];
    const dots = (n, max) => { const m = h('span.meter'); for (let i = 1; i <= max; i++) m.append(h('i', { class: i <= n ? 'on' : null })); return m; };
    return h('article.hcolor',
      h('div.hcolor__swatch', { style: { '--g1': g[0], '--g2': g[1] || g[0], '--g3': g[2] || g[1] || g[0] } }, h('span.match', String(c.match), h('small', '%'))),
      h('div.hcolor__body',
        h('h3.hcolor__name', col.name),
        c.technique ? h('p.hcolor__tech', `${c.technique.name}. `, h('span', c.technique.description || '')) : null,
        c.reasons?.length ? h('ul.hcolor__reasons', c.reasons.slice(0, 3).map((r) => h('li', r))) : null,
        h('div', { style: { display: 'flex', gap: '14px', flexWrap: 'wrap' } },
          h('span.meter', { 'aria-label': `Upkeep ${col.maintenance} of 5` }, dots(col.maintenance, 5), ' Upkeep'),
          h('span.meter', BLEACH[col.bleach] || '')),
        col.tip ? h('p.hcolor__tip', col.tip) : null));
  });
  return section('colors-title', 'Hair colors for you', 'Picked for your skin tone, undertone and taste. Bolder shades only show up if you asked for a bigger change.', h('div.colors', cards));
}

function outfitsSection(rep, d) {
  const cards = (rep.fashion || []).map((f) => {
    const fa = d.fashionById.get(f.id);
    if (!fa) return null;
    const palette = h('div.outfit__palette', { 'aria-hidden': 'true' }, (fa.palette || []).map((c) => h('i', { style: { '--c': c } })));
    const src = fashionImage(fa.id);
    const media = src
      ? h('div.outfit__media', h('img', { src, alt: `${fa.name} outfit illustration`, loading: 'lazy' }), palette, h('span.match', String(f.match), h('small', '%')))
      : h('div.outfit__media.outfit__media--flat', palette, h('span.match', String(f.match), h('small', '%')));
    return h('article.outfit', media,
      h('div.outfit__body',
        h('h3.outfit__name', fa.name),
        h('p.outfit__desc', fa.description),
        h('div.outfit__pieces', (fa.pieces || []).slice(0, 5).map((x) => h('span.tag', x))),
        f.reasons?.length ? h('p.hint', f.reasons[0]) : null));
  });
  return section('outfit-title', 'Outfit direction', 'Clothes that go with your cut and your vibe.', h('div.outfits', cards));
}

function twinsSection(rep, d) {
  const rail = (list, kind) => h('div.rail', (list || []).map((x) => {
    const c = kind === 'anime' ? d.animeById.get(x.id) : d.iconById.get(x.id);
    if (!c) return null;
    const el = characterCard(c, { onClick: () => openCharacter(c.kind, c.id) });
    const meta = el.querySelector('.pcard__meta');
    if (x.reasons?.[0]) {
      if (meta) meta.textContent = x.reasons[0];
      else el.querySelector('.pcard__body')?.append(h('span.pcard__meta', x.reasons[0]));
    }
    return el;
  }));
  const anime = rep.characters?.anime || [];
  const icons = rep.characters?.icons || [];
  if (!anime.length && !icons.length) return null;
  return section('twins-title', 'Your character matches', 'Characters and people whose hair is closest to your best cuts and colors.',
    anime.length ? h('h3.h-card', { style: { margin: '0 0 12px' } }, 'Anime') : null,
    anime.length ? rail(anime, 'anime') : null,
    icons.length ? h('h3.h-card', { style: { margin: '22px 0 12px' } }, 'Real and fictional') : null,
    icons.length ? rail(icons, 'icons') : null);
}

function stylistSection(rep, d, hs) {
  const text = h('p.stylist__text', rep.aiNotes?.text || rep.notes || '');
  const src = h('p.stylist__src', rep.aiNotes ? `Written by ${providerName(rep.aiNotes.provider)} from your results.` : 'Written on this device from your results.');
  const box = h('div.stylist',
    h('img.stylist__avatar', { src: 'assets/art/mascot.webp', alt: '', width: 454, height: 512 }),
    h('div', h('p.stylist__who', 'Notes from your stylist'), text, src));

  if (!rep.aiNotes) {
    aiStatus().then(async ({ online }) => {
      if (!online) return;
      const skel = [h('div.skeleton', { style: { width: '92%' } }), h('div.skeleton', { style: { width: '80%' } }), h('div.skeleton', { style: { width: '64%' } })];
      const keep = text.textContent;
      text.textContent = '';
      text.append(...skel);
      src.textContent = `Asking ${providerName(online)} for notes…`;
      const name = (list, map) => (list || []).slice(0, 3).map((x) => map.get(x.id)?.name).filter(Boolean);
      const picks = {
        hairstyles: name(rep.hairstyles, d.hairById),
        colors: name(rep.colors, d.colorById),
        fashion: name(rep.fashion, d.fashionById),
        characters: [...name(rep.characters?.anime, d.animeById), ...name(rep.characters?.icons, d.iconById)].slice(0, 4),
      };
      const r = await stylistText(publicProfile(rep.profile), picks);
      if (!text.isConnected) return;
      if (r) {
        text.textContent = r.text;
        src.textContent = `Written by ${providerName(r.provider)} from your results.`;
        if (store.report) store.setReport({ ...store.report, aiNotes: r });
      } else {
        text.textContent = keep;
        src.textContent = 'Written on this device from your results.';
      }
    });
  }
  return section('stylist-title', 'Stylist notes', null, box);
}

/** The profile without picture data, for the online stylist. */
function publicProfile(p = {}) {
  return { ...p, targets: (p.targets || []).map(({ kind, name, hairstyles, hairColors }) => ({ kind, name, hairstyles, hairColors })) };
}

// ---------------------------------------------------------------- save
async function saveReport(hs) {
  const rep = store.report;
  if (!rep) return;
  if (rep.savedId) { toast('This report is already saved', { action: 'Open saved', onAction: () => go('/me') }); return; }
  try {
    const title = `${hs.name}, ${new Date().toLocaleDateString()}`;
    const { profile, ...result } = rep;
    const r = await resultsApi.save(title, publicProfile(profile), { ...result, profile: publicProfile(profile) });
    store.setReport({ ...store.report, savedId: r.id });
    document.querySelector('.savebar')?.remove();
    toast('Saved to your account', { action: 'View saved', onAction: () => go('/me') });
    const btn = document.getElementById('save-report');
    if (btn) { btn.disabled = true; btn.textContent = 'Saved'; }
  } catch (e) {
    toast(errorText(e));
  }
}

function saveSection(rep, hs) {
  const kana = h('span.save__kana', { 'aria-hidden': 'true' }, 'ホゾン');
  if (!store.server) {
    return h('section.section.wrap', h('div.save', kana,
      h('div', h('h2', 'Keep this report'), h('p', 'Accounts are not available on this copy of the site. Print it or save it as a PDF to take to your barber.')),
      h('button.btn.btn--dark.btn--lg', { type: 'button', onClick: () => window.print() }, icon('i-print'), 'Print or save PDF')));
  }
  if (store.user) {
    return h('section.section.wrap', h('div.save', kana,
      h('div', h('h2', 'Save this report'), h('p', 'Saved reports live in your account, so you can open them on your phone at the barber.')),
      h('button.btn.btn--dark.btn--lg#save-report', { type: 'button', disabled: !!rep.savedId, onClick: () => saveReport(hs) }, rep.savedId ? 'Saved' : 'Save to my account')));
  }
  return h('section.section.wrap', h('div.save', kana,
    h('div',
      h('h2', 'Keep this look'),
      h('p', 'Create a free account to save this report. You do not need one to use the site.'),
      h('ul', h('li', 'Open your report at the barber'), h('li', 'Compare looks from different scans'), h('li', 'Keep up to 100 reports'))),
    h('div.btn-row',
      h('button.btn.btn--dark.btn--lg', { type: 'button', onClick: () => openAuth({ mode: 'signup', reason: 'save', onDone: () => saveReport(hs) }) }, 'Create free account'),
      h('button.btn.btn--light.btn--lg', { type: 'button', onClick: () => openAuth({ mode: 'login', reason: 'save', onDone: () => saveReport(hs) }) }, 'Sign in'))));
}
