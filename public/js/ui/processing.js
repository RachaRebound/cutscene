// The "styling" interlude between the scan and the result. The matching itself takes milliseconds;
// the stages show what is being weighed, then the result is revealed.
import { h, icon, wait, reducedMotion } from './dom.js';
import { getData } from '../data.js';
import { store } from '../state.js';
import { toast } from './toast.js';
import * as audio from '../audio.js';

export const LIMIT = { hairstyles: 8, colors: 6, fashion: 4, anime: 12, icons: 12 };

export function computeReport(engine, profile) {
  const d = getData();
  const data = { hairstyles: d.hairstyles, anime: d.anime, icons: d.icons, colors: d.colors, fashion: d.fashion, taste: d.taste };
  return engine.recommend(profile, data, { limit: LIMIT });
}

export async function runProcessing(profile) {
  const d = getData();
  if (!d.hairstyles.length) { toast('The hairstyle catalog did not load. Reload the page and try again.'); return null; }
  let engine;
  try {
    engine = await import('../engine/recommend.js');
  } catch (e) {
    console.error(e);
    toast('The matching engine could not load. Reload the page and try again.');
    return null;
  }

  const stages = [
    profile.faceShape ? 'Reading your face shape' : 'Skipping face shape, using balanced picks',
    'Turning your taste into a vibe',
    `Comparing ${d.hairstyles.length} haircuts`,
    `Mixing ${d.colors.length} hair colors for your skin`,
    'Picking outfits',
    `Finding your matches among ${d.anime.length + d.icons.length} characters`,
  ];
  const rows = stages.map((s) => h('li.pstep', h('span.pstep__dot', { 'aria-hidden': 'true' }, icon('i-check')), h('span', s)));
  const title = h('h2', { tabIndex: -1 }, 'Styling your look');
  const overlay = h('div.processing', { role: 'status', 'aria-live': 'polite' },
    h('div.processing__card',
      h('img.processing__mascot', { src: 'assets/art/mascot.webp', alt: '', width: 454, height: 512 }),
      h('div', title, h('p.processing__sub', 'Matching cuts, colors and outfits to your answers.'), h('ol.processing__steps', rows))));
  document.body.append(overlay);
  document.body.classList.add('is-locked');
  title.focus({ preventScroll: true });
  audio.play('whoosh');

  let report = null;
  try {
    report = computeReport(engine, profile);
  } catch (e) {
    console.error(e);
  }

  const step = reducedMotion() ? 60 : 430;
  for (const r of rows) {
    r.classList.add('is-active');
    await wait(step);
    r.classList.remove('is-active');
    r.classList.add('is-done');
  }
  await wait(reducedMotion() ? 0 : 280);
  overlay.remove();
  document.body.classList.remove('is-locked');

  if (!report || !report.hairstyles?.length) {
    toast('Something went wrong while matching. Change an answer and try again.');
    return null;
  }
  const saved = { ...report, createdAt: new Date().toISOString(), profile: JSON.parse(JSON.stringify(profile)), revealed: false };
  store.setReport(saved);
  return saved;
}
