/**
 * CUTSCENE engine: face-shape guide.
 *
 * Vanilla ES module with no DOM, no fetch and no dependencies.
 *
 *   FACE_SHAPES        array of the 7 shapes in picker order. Each is also reachable by id (FACE_SHAPES.oval)
 *                      through a non-enumerable property, so map/forEach/JSON see a plain array.
 *   faceShapeGuide(id) the shape object, or null for an unknown or empty id.
 *   outlinePath(o)     SVG path data ("M ... Z") for an outline object; every shape already carries outline.path.
 *
 * Shape object:
 *   { id, name, description, goal, tips: [4], avoid: [2], outline }
 *   description  how to recognize the shape (for the picker)
 *   goal         what a cut should do for this shape (one sentence, imperative)
 *   outline      { forehead, cheekbones, jaw, length, chin, viewBox, path }
 *                forehead/cheekbones/jaw: widths relative to the widest part (1 = widest)
 *                length: face length divided by its widest width
 *                chin: 'rounded' | 'pointed' | 'square' | 'flat'
 *                path: closed SVG path of the outline inside viewBox "0 0 100 140"
 */

const SHAPES = [
  {
    id: 'oval',
    name: 'Oval',
    description: 'Longer than it is wide (about 1.5 to 1), with a forehead slightly wider than a softly rounded jaw and no sharp angles.',
    goal: 'Keep the natural balance: almost any length works, so choose for your hair type and routine rather than to correct anything.',
    tips: [
      'Face-revealing cuts like crops, slick-backs, pixies and sleek ponytails show off the balanced proportions.',
      'Any fringe works, whether curtain, side-swept or blunt, as long as it suits your hair texture.',
      'Shags, asymmetry and bold lengths are all fair game, so let your taste lead.',
      'Keep extreme height in check so the face does not start to look long.',
    ],
    avoid: [
      'Very tall volume on top, which stretches the face.',
      'Heavy curtains of hair hanging over the cheeks, which hide the shape you have.',
    ],
    outline: { forehead: 0.86, cheekbones: 1, jaw: 0.72, length: 1.48, chin: 'rounded' },
  },
  {
    id: 'round',
    name: 'Round',
    description: 'About as wide as it is long, with full cheeks, a rounded chin and a soft jawline without sharp corners.',
    goal: 'Add height and angles so the face looks longer and more defined.',
    tips: [
      'Build height on top: quiffs, pompadours, textured crops, high ponytails or a lifted crown.',
      'Keep the sides close or sleek with fades, undercuts or hair tucked behind the ears.',
      'Side parts, side-swept or long curtain bangs and asymmetric lines break up the roundness.',
      'Long layers or a lob that falls past the chin add vertical lines.',
    ],
    avoid: [
      'Chin-length rounded bobs and blunt bangs that end at the fullest part of the cheeks.',
      'Width at ear level, such as puffy sides or volume at the cheekbones.',
    ],
    outline: { forehead: 0.9, cheekbones: 1, jaw: 0.86, length: 1.12, chin: 'rounded' },
  },
  {
    id: 'square',
    name: 'Square',
    description: 'Forehead, cheekbones and jaw are about the same width, with a strong, angular jawline and a fairly flat chin.',
    goal: 'Soften the strong corners with texture and movement, or lean into them with a sharp, structured cut.',
    tips: [
      'Soft layers, waves and side-swept or curtain bangs take the edge off the jaw.',
      'Lengths that fall past the jaw, like a lob or shoulder layers, draw the eye down and away from the corners.',
      'Short cuts suit the strong jaw: crew cuts, side parts and fades with some texture on top.',
      'An off-center part breaks up the symmetry.',
    ],
    avoid: [
      'Blunt bobs that end exactly at the jawline and box it in.',
      'Heavy straight-across bangs with flat sides, which make the face look boxy.',
    ],
    outline: { forehead: 0.95, cheekbones: 1, jaw: 0.95, length: 1.22, chin: 'square' },
  },
  {
    id: 'heart',
    name: 'Heart',
    description: 'Forehead and cheekbones are the widest part, tapering to a narrow, often pointed chin, sometimes with a widow\'s peak.',
    goal: 'Balance the wider forehead by adding fullness around the jaw and chin.',
    tips: [
      'Side-swept, curtain or wispy bangs narrow the forehead.',
      'Chin- to shoulder-length cuts with volume at the ends, like a lob, a layered bob or flipped ends.',
      'Keep the crown fairly flat and let width build from the cheekbones down.',
      'On short cuts, keep some length and a soft fringe on top rather than height.',
    ],
    avoid: [
      'Big volume at the crown or temples.',
      'Tight slick-backs that expose the whole forehead with nothing at the jaw.',
    ],
    outline: { forehead: 1, cheekbones: 0.96, jaw: 0.64, length: 1.36, chin: 'pointed' },
  },
  {
    id: 'diamond',
    name: 'Diamond',
    description: 'Cheekbones are the widest point, with a narrower forehead and a narrow chin, giving high, angular cheekbones.',
    goal: 'Add width at the forehead and chin so the cheekbones look balanced rather than sharp.',
    tips: [
      'Fringes and bangs, whether side-swept, curtain or textured, add width at the forehead.',
      'Chin-length bobs and volume at the jaw fill out the lower face.',
      'Tucking hair behind the ears shows off the cheekbones without adding width there.',
      'Short cuts work best with a textured fringe and a little length kept at the sides.',
    ],
    avoid: [
      'Volume right at the cheekbones.',
      'Slicked-back styles and very short sides, which make the forehead look even narrower.',
    ],
    outline: { forehead: 0.72, cheekbones: 1, jaw: 0.62, length: 1.4, chin: 'pointed' },
  },
  {
    id: 'oblong',
    name: 'Oblong',
    description: 'Clearly longer than it is wide, with forehead, cheeks and jaw of similar width, often with a long chin or a high forehead.',
    goal: 'Add width at the sides and shorten the face visually, without extra height on top.',
    tips: [
      'Bangs, whether blunt, curtain or side-swept, shorten the face.',
      'Volume at the sides from waves, curls, layered bobs and chin- to shoulder-length cuts.',
      'Keep the top fairly low, and on short cuts leave some length at the sides instead of a high skin fade.',
      'A bob or lob at chin level adds width right where it helps.',
    ],
    avoid: [
      'Tall styles like pompadours, high top knots and spiky height.',
      'Very long, straight, one-length hair that drags the face down.',
    ],
    outline: { forehead: 0.92, cheekbones: 1, jaw: 0.88, length: 1.7, chin: 'rounded' },
  },
  {
    id: 'triangle',
    name: 'Triangle',
    description: 'The jaw is the widest part and the forehead is narrower, giving a fuller lower face (also called pear-shaped).',
    goal: 'Add volume at the forehead and temples to balance a wider jaw.',
    tips: [
      'Put volume and texture on top and at the crown: quiffs, textured crops and layered tops.',
      'A fringe or side-swept bangs widen the forehead.',
      'Layers that start around the cheekbones with lighter ends keep the weight up high.',
      'Let length fall past the jaw rather than ending exactly at it.',
    ],
    avoid: [
      'Chin-length blunt cuts that end at the jaw and add width there.',
      'Flat, slicked tops with all the fullness low around the jaw.',
    ],
    outline: { forehead: 0.74, cheekbones: 0.9, jaw: 1, length: 1.3, chin: 'flat' },
  },
];

const VIEW_W = 100;
const VIEW_H = 140;
const CHIN_HALF = { pointed: 0.06, rounded: 0.2, square: 0.36, flat: 0.34 }; // half chin width, relative to full width

/**
 * Simple, symmetric face outline as SVG path data in a 100 x 140 viewBox: a closed Catmull-Rom curve through the
 * forehead, cheekbone, jaw and chin points. Deterministic, so the same outline always gives the same path.
 */
export function outlinePath(o) {
  const ratio = Math.min(1.9, Math.max(1, Number(o?.length) || 1.4));
  let width = 76;
  let height = width * ratio;
  if (height > VIEW_H - 12) { height = VIEW_H - 12; width = height / ratio; }
  const cx = VIEW_W / 2;
  const top = (VIEW_H - height) / 2;
  const half = (k) => (width / 2) * Math.min(1, Math.max(0.3, Number(k) || 0.8));
  const chin = (width / 2) * (CHIN_HALF[o?.chin] ?? 0.2);
  const right = [
    [cx + half(o?.forehead), top + height * 0.2],
    [cx + half(o?.cheekbones), top + height * 0.48],
    [cx + half(o?.jaw), top + height * 0.76],
    [cx + chin, top + height * 0.97],
  ];
  const pts = [[cx, top], ...right, ...right.slice().reverse().map(([x, y]) => [2 * cx - x, y])];
  const at = (i) => pts[(i + pts.length) % pts.length];
  const f = (n) => Number(n.toFixed(1));
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < pts.length; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return `${d} Z`;
}

/** The 7 face shapes in picker order; also addressable by id (FACE_SHAPES.round). */
export const FACE_SHAPES = SHAPES.map((s) => Object.freeze({
  ...s,
  tips: Object.freeze([...s.tips]),
  avoid: Object.freeze([...s.avoid]),
  outline: Object.freeze({ ...s.outline, viewBox: `0 0 ${VIEW_W} ${VIEW_H}`, path: outlinePath(s.outline) }),
}));
for (const s of FACE_SHAPES) Object.defineProperty(FACE_SHAPES, s.id, { value: s, enumerable: false });
Object.freeze(FACE_SHAPES);

/** Face-shape guide for an id ('oval' ... 'triangle', case-insensitive), or null. */
export function faceShapeGuide(id) {
  if (typeof id !== 'string') return null;
  const key = id.trim().toLowerCase();
  return FACE_SHAPES.find((s) => s.id === key) ?? null;
}
