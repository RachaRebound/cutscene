import { svg } from './dom.js';

// Face outlines in a 100 x 130 box. The dashed guides mark forehead, cheekbones and jaw,
// the three widths people compare to tell their shape.
export const FACE_PATHS = {
  oval: 'M50 8 C74 8 86 32 86 60 C86 94 70 122 50 122 C30 122 14 94 14 60 C14 32 26 8 50 8 Z',
  round: 'M50 14 C76 14 90 36 90 66 C90 98 72 118 50 118 C28 118 10 98 10 66 C10 36 24 14 50 14 Z',
  square: 'M20 16 C30 11 70 11 80 16 C88 20 89 30 89 42 L89 88 C89 104 80 114 66 118 C58 121 42 121 34 118 C20 114 11 104 11 88 L11 42 C11 30 12 20 20 16 Z',
  heart: 'M50 15 C58 9 72 8 81 13 C89 18 90 30 89 44 C87 70 70 100 56 116 C53 120 47 120 44 116 C30 100 13 70 11 44 C10 30 11 18 19 13 C28 8 42 9 50 15 Z',
  diamond: 'M50 8 C62 8 70 20 76 34 C84 50 90 58 87 72 C84 90 68 112 50 122 C32 112 16 90 13 72 C10 58 16 50 24 34 C30 20 38 8 50 8 Z',
  oblong: 'M50 4 C70 4 79 20 79 42 L79 90 C79 112 66 126 50 126 C34 126 21 112 21 90 L21 42 C21 20 30 4 50 4 Z',
  triangle: 'M50 12 C64 12 72 20 75 34 C79 52 86 70 89 86 C91 104 78 118 60 120 C54 121 46 121 40 120 C22 118 9 104 11 86 C14 70 21 52 25 34 C28 20 36 12 50 12 Z',
};

export const FACE_ORDER = ['oval', 'round', 'square', 'heart', 'diamond', 'oblong', 'triangle'];

// Fallback copy if the engine's face-shape guide is not available.
export const FACE_FALLBACK = {
  oval: 'Longer than wide, with a gently rounded jaw and forehead.',
  round: 'About as wide as long, with full cheeks and a soft jaw.',
  square: 'Forehead, cheekbones and jaw about the same width, with a strong jaw.',
  heart: 'Wider forehead and cheekbones, narrowing to a slim chin.',
  diamond: 'Cheekbones are the widest point; forehead and chin are narrow.',
  oblong: 'Clearly longer than wide, with fairly straight sides.',
  triangle: 'Jaw is wider than the forehead.',
};

export function faceSvg(shape, { guides = true } = {}) {
  const s = svg('svg', { viewBox: '0 0 100 130', 'aria-hidden': 'true', focusable: 'false' });
  if (guides) {
    for (const y of [32, 60, 96]) s.append(svg('line', { class: 'face__guide', x1: 4, x2: 96, y1: y, y2: y }));
  }
  s.append(svg('path', { class: 'face__shape', d: FACE_PATHS[shape] || FACE_PATHS.oval }));
  return s;
}
