// Loading screen. A pair of scissors travels along the dashed cut line as assets load; at 100%
// the screen splits along that line and the two halves fly apart to reveal the site.
import { reducedMotion, wait } from './dom.js';

const TIPS = [
  'Oval faces can wear almost any cut, so let your taste decide.',
  'Round face? Height at the crown and a side part add length.',
  'Square jaw? Soft layers and texture around the chin take the edge off.',
  'Heart face? Volume near the jaw balances a wider forehead.',
  'Long face? A fringe and some width at the sides shorten it.',
  'Bring your barber a picture and say the guard number out loud.',
  'Bleached colors fade fastest. A purple or pink conditioner keeps them fresh.',
  'Curly hair is cut dry and curl by curl, so ask for that.',
  'A trim every 6 to 8 weeks keeps a fade sharp. Layers can wait 10 to 12.',
  'Warm undertones glow in copper and honey. Cool undertones suit ash and silver.',
];

export function runLoader({ tasks, minMs = 1500, firstVisit = false, onEnter }) {
  const root = document.getElementById('loader');
  if (!root) { onEnter?.({ sound: false }); return; }
  const pct = document.getElementById('loader-pct');
  const done = document.getElementById('loader-done');
  const scissors = document.getElementById('loader-scissors');
  const enterBox = document.getElementById('loader-enter');
  const tip = document.getElementById('loader-tip');
  if (tip) tip.textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
  document.body.classList.add('is-locked');

  const L = 0.64, R = 0.40; // cut line: 64% down on the left, 40% down on the right
  let W = innerWidth, H = innerHeight, angle = 0;
  const geom = () => {
    W = innerWidth; H = innerHeight;
    angle = Math.atan2((R - L) * H, W) * 180 / Math.PI;
    root.style.setProperty('--cut-deg', angle.toFixed(2) + 'deg');
  };
  geom();
  addEventListener('resize', geom);

  // progress = completed task weight; tasks are promises
  let target = 0;
  const total = tasks.length || 1;
  // count whole tasks: summing 1/total floats can land on 0.999… and never reach 1
  let completed = 0;
  tasks.forEach((t) => Promise.resolve(t).catch(() => {}).finally(() => { completed += 1; target = completed / total; }));

  const start = performance.now();
  let shown = 0, finished = false;
  const still = reducedMotion();

  return new Promise((resolve) => {
    const frame = (now) => {
      const cap = Math.min(1, (now - start) / minMs);
      const goal = Math.min(target, cap);
      shown += (goal - shown) * (still ? 1 : 0.14);
      if (goal >= 1 && shown > 0.995) shown = 1;
      draw(shown);
      // never hang on a slow network: after 12 s, continue with what we have
      if ((shown >= 1 || now - start > 12000) && !finished) { finished = true; draw(1); ready(); return; }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);

    function draw(p) {
      const v = Math.round(p * 100);
      pct.textContent = v + '%';
      pct.setAttribute('aria-valuenow', String(v));
      const x = p * 100, y = L * 100 + (R - L) * 100 * p;
      done.setAttribute('x2', x.toFixed(2));
      done.setAttribute('y2', y.toFixed(2));
      scissors.style.transform = `translate(${(p * W).toFixed(1)}px, ${(y / 100 * H).toFixed(1)}px) rotate(${angle.toFixed(1)}deg)`;
    }

    async function ready() {
      document.getElementById('loader-now').textContent = 'Ready';
      if (firstVisit) {
        enterBox.hidden = false;
        const choose = (sound) => () => enter(sound);
        document.getElementById('enter-sound').addEventListener('click', choose(true), { once: true });
        document.getElementById('enter-quiet').addEventListener('click', choose(false), { once: true });
        document.getElementById('enter-quiet').focus({ preventScroll: true });
      } else {
        await wait(220);
        enter(null);
      }
    }

    async function enter(sound) {
      await onEnter?.({ sound });
      root.classList.add('is-cutting');
      await wait(still ? 0 : 200);
      root.classList.add('is-cut');
      await wait(still ? 300 : 820);
      root.remove();
      removeEventListener('resize', geom);
      document.body.classList.remove('is-locked');
      resolve();
    }
  });
}
