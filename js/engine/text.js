/**
 * CUTSCENE engine: user-facing text (labels, reasons, techniques, summary, local stylist notes).
 *
 * Vanilla ES module with no DOM, no fetch and no dependencies. All copy lives here so tone stays consistent:
 * short, concrete, plain English, no exclamation marks.
 *
 *   stylistNotes(report, data?, profile?)   3-5 sentence local "AI stylist" paragraph built from a recommend() report
 *   buildSummary(report, data?, profile?)   1-2 sentence summary
 *   TECHNIQUES, REASONS, labelOf, joinList  helpers used by recommend.js
 */

// ------------------------------------------------------------------------------------------------------------------
// Generic helpers

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** "a", "a and b", "a, b and c" */
export function joinList(items, conj = 'and') {
  const list = items.filter((x) => typeof x === 'string' && x);
  if (list.length <= 1) return list[0] ?? '';
  return `${list.slice(0, -1).join(', ')} ${conj} ${list[list.length - 1]}`;
}

export function ucFirst(s) {
  return typeof s === 'string' && s ? s[0].toUpperCase() + s.slice(1) : '';
}

export function lcFirst(s) {
  return typeof s === 'string' && s ? s[0].toLowerCase() + s.slice(1) : '';
}

function titleCase(id) {
  return String(id).split('-').map(ucFirst).join(' ');
}

function stripEnd(s) {
  return String(s ?? '').trim().replace(/[.!\s]+$/, '');
}

/** Display label of a vocabulary id from taste.json `labels`, with a readable fallback. */
export function labelOf(taste, group, id) {
  const label = isObj(taste) && isObj(taste.labels) && isObj(taste.labels[group]) ? taste.labels[group][id] : null;
  return typeof label === 'string' && label.trim() ? label.trim() : titleCase(id);
}

/** Vibe labels in lower case for use mid-sentence: "edgy and street". */
export function vibeWords(taste, ids, conj = 'and') {
  return joinList(ids.map((v) => labelOf(taste, 'vibes', v).toLowerCase()), conj);
}

/** "an oversized hoodie", "baggy cargo pants" (plural pieces take no article). */
export function withArticle(phrase) {
  const p = String(phrase ?? '').trim();
  if (!p) return '';
  const last = p.split(/\s+/).pop().toLowerCase();
  if (/s$/.test(last) && !/(ss|us|is)$/.test(last)) return p;
  return /^[aeiou]/i.test(p) ? `an ${p}` : `a ${p}`;
}

const FACE_NOUN = {
  oval: 'oval', round: 'round', square: 'square', heart: 'heart-shaped', diamond: 'diamond-shaped',
  oblong: 'oblong', triangle: 'triangle-shaped',
};

/** "oval faces", "heart-shaped faces" */
export function facesPhrase(shapeId) {
  return `${FACE_NOUN[shapeId] ?? shapeId} faces`;
}

/** "an oval face", "a heart-shaped face" */
export function faceSingular(shapeId) {
  const noun = FACE_NOUN[shapeId] ?? shapeId;
  return `${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun} face`;
}

// ------------------------------------------------------------------------------------------------------------------
// Color techniques

export const TECHNIQUES = Object.freeze({
  gloss: {
    id: 'gloss', name: 'Gloss',
    description: 'A demi-permanent gloss in this shade: richer tone and shine with no bleach, fading softly over 6 to 8 weeks.',
  },
  'shade-shift': {
    id: 'shade-shift', name: '1-2 shade change',
    description: 'Lift or deepen your base by one or two shades for a believable change that grows out gently.',
  },
  balayage: {
    id: 'balayage', name: 'Balayage',
    description: 'Hand-painted ribbons of color from mid-length to ends, so your roots stay natural and grow-out is soft.',
  },
  'face-framing': {
    id: 'face-framing', name: 'Face-framing pieces',
    description: 'Color only the front strands around your face: a low-risk way to wear a bolder shade.',
  },
  peekaboo: {
    id: 'peekaboo', name: 'Peekaboo under-layer',
    description: 'Color hidden under the top layer (inner color) that flashes when you move or tie your hair up.',
  },
  'all-over': {
    id: 'all-over', name: 'All-over color',
    description: 'The whole head in this shade from root to tip: the biggest statement and the most upkeep.',
  },
  ombre: {
    id: 'ombre', name: 'Ombre melt',
    description: 'Shades blended from root to tip so they melt into each other with no hard lines.',
  },
  'split-dye': {
    id: 'split-dye', name: 'Split dye',
    description: 'A different shade on each side of a sharp center part.',
  },
});

const TECHNIQUE_PHRASE = {
  gloss: 'as a glossy all-over tone',
  'shade-shift': 'as a gentle one- to two-shade change',
  balayage: 'as soft balayage',
  'face-framing': 'in face-framing front pieces',
  peekaboo: 'as a peekaboo under-layer',
  'all-over': 'all over',
  ombre: 'as an ombre melt',
  'split-dye': 'as a split dye',
};

export function techniquePhrase(id) {
  return TECHNIQUE_PHRASE[id] ?? '';
}

// ------------------------------------------------------------------------------------------------------------------
// Reason templates (2-4 per item are picked by recommend.js)

export const REASONS = Object.freeze({
  // hairstyles
  faceRating: (rating, shapeId) => `Rated ${rating}/5 for ${facesPhrase(shapeId)}`,
  vibeMatch: (words) => `Matches your ${words} taste`,
  fashionPair: (names) => `Pairs with the ${names} you like`,
  targetExactPick: () => 'The cut you picked',
  targetExactCharacter: (who, primary) => (primary ? `${who}'s signature cut` : `Part of ${who}'s look`),
  targetExactUpload: () => 'Matches the hair in your photo',
  targetClose: (styleName, owner) => (owner ? `Close to ${owner}'s ${styleName}` : `Close to the ${styleName} you picked`),
  targetCloseUpload: (styleName) => `Close to the ${styleName} in your photo`,
  targetSimilar: (styleName, owner) => (owner ? `Similar feel to ${owner}'s ${styleName}` : `Similar feel to the ${styleName} you picked`),
  washAndGo: () => 'Wash-and-go: almost no daily styling',
  lowUpkeep: () => 'Low upkeep, fits a wash-and-go routine',
  withinRoutine: (effort) => `Fits your routine at ${effort}/5 effort`,
  lowEffort: (effort) => `Low effort to keep up (${effort}/5)`,
  rewardsStyling: () => 'Rewards the daily styling you are up for',
  textureMatch: (texture) => `Works with ${texture} hair like yours`,
  anyTexture: () => 'Works on every hair texture',
  versatileFace: () => 'Flatters most face shapes',
  bestFaces: (shapeIds) => `Best on ${joinList(shapeIds.map((id) => FACE_NOUN[id] ?? id))} faces`,
  noGrowOut: () => 'Doable from your current length, no growing out',
  boldEnough: () => 'Bold enough for the statement you want',
  safeClassic: () => 'A low-risk classic for a first change',
  bestColorLink: (colorName) => `Suggested in ${colorName}, your top color`,
  // hairstyle warnings
  upkeepOver: (styleEffort, userEffort) => `More styling than you planned: ${styleEffort}/5 effort vs your ${userEffort}/5`,
  upkeepHigh: (styleEffort) => `Needs daily styling (${styleEffort}/5 effort)`,
  growOut: (lengthLabel, far) => `Needs growing out to ${lengthLabel} length first (${far ? 'a year or more' : 'several months'})`,
  textureMismatch: (textures, far) => `Made for ${textures} hair; yours will need ${far ? 'a perm or daily heat styling' : 'some extra styling'}`,
  thicknessMismatch: (thickness) => `Works best on ${thickness} hair`,
  faceLow: (rating, shapeId) => `Less flattering for ${facesPhrase(shapeId)} (${rating}/5)`,
  // colors
  undertoneFit: (colorName, undertone) => `${colorName} flatters ${undertone} undertones`,
  skinFit: (depth) => `A top match for ${depth} skin`,
  favoriteColor: (label) => `Echoes your favorite color, ${label}`,
  targetColorExact: (owner) => (owner ? `The exact shade ${owner} has` : 'The exact shade you picked'),
  targetColorUpload: () => 'Same shade as the hair in your photo',
  targetColorClose: (owner, colorName) => (owner ? `Close to ${owner}'s ${colorName}` : `Close to the ${colorName} you picked`),
  colorVibe: (words) => `Fits your ${words} taste`,
  styleColorLink: (styleName) => `Suggested for the ${styleName}, your #1 cut`,
  styleColorLinkMany: (n) => `Suggested for ${n} of your top cuts`,
  noBleach: () => 'No bleach needed',
  lightLift: () => 'Only a light lift needed',
  // color warnings
  heavyBleach: () => 'Needs heavy bleaching plus a toner refresh every few weeks',
  colorUpkeep: (effort, userEffort) => `High upkeep color: ${effort}/5 effort vs your ${userEffort}/5`,
  bleachStep: () => 'Needs bleach, a bigger step than the subtle change you asked for',
  // fashion
  fashionPicked: () => 'One of your own picks',
  fashionVibe: (words) => `Matches your ${words} vibe`,
  fashionCut: (styleName, rank) => `Pairs with your #${rank} cut, the ${styleName}`,
  fashionMusic: (genres) => `Goes with the ${genres} you listen to`,
  fashionPieces: (a, b) => (b ? `Start with ${withArticle(a)} and ${withArticle(b)}` : `Start with ${withArticle(a)}`),
  // characters
  charSameCut: (styleName, rank) => `Same ${styleName} as your #${rank} cut`,
  charCloseCut: (styleName, rank) => `Hair close to your #${rank} cut, the ${styleName}`,
  charTargetExact: (styleName) => `Wears the ${styleName} you picked`,
  charTargetUpload: () => 'Hair like the photo you uploaded',
  charTargetClose: (styleName) => `Hair close to the ${styleName} you picked`,
  charColor: (colorName, rank) => `${colorName} hair, your #${rank} color match`,
  charTargetColor: (colorName) => `Same ${colorName} hair you picked`,
  charVibe: (words) => `Shares your ${words} vibe`,
  charFashion: (name) => `Dresses in ${name}, like you`,
});

// ------------------------------------------------------------------------------------------------------------------
// Summary and stylist notes

function findById(list, id) {
  return Array.isArray(list) ? list.find((x) => x && x.id === id) ?? null : null;
}

function nameOf(item, list) {
  if (item && typeof item.name === 'string' && item.name) return item.name;
  const found = item ? findById(list, item.id) : null;
  return found && typeof found.name === 'string' ? found.name : titleCase(item?.id ?? '');
}

/** 1-2 plain sentences describing the result. */
export function buildSummary(report, data, profile) {
  const r = isObj(report) ? report : {};
  const d = isObj(data) ? data : {};
  const taste = isObj(d.taste) ? d.taste : {};
  const top = Array.isArray(r.hairstyles) ? r.hairstyles[0] : null;
  if (!top) return 'There are no hairstyles to rank yet, so add the style data or a few answers to see your picks.';
  const cut = nameOf(top, d.hairstyles);
  const vibes = Array.isArray(r.vibes?.top) ? r.vibes.top.slice(0, 3) : [];
  const face = r.faceShape && r.faceShape.id ? faceSingular(r.faceShape.id) : '';
  const picked = top.parts && typeof top.parts.target === 'number' && top.parts.target >= 0.7;

  let first;
  if (vibes.length) {
    const taste3 = `Your taste reads ${vibeWords(taste, vibes)}`;
    if (picked) first = `${taste3}, and the closest match to the hair you picked is the ${cut}.`;
    else if (face) first = `${taste3}, and with ${face} your best cut is the ${cut}.`;
    else first = `${taste3}, which points to the ${cut} as your best cut.`;
  } else if (picked) {
    first = `The closest match to the hair you picked is the ${cut}${face ? `, which also suits ${face}` : ''}.`;
  } else if (face) {
    first = `With ${face}, your best cut is the ${cut}.`;
  } else {
    first = `With only the basics to go on, the ${cut} is the most versatile place to start.`;
  }

  const color = Array.isArray(r.colors) ? r.colors[0] : null;
  if (!color) return first;
  const phrase = techniquePhrase(color.technique?.id);
  return `${first} For color, try ${nameOf(color, d.colors)}${phrase ? ` ${phrase}` : ''}.`;
}

function firstSentences(text, max = 190) {
  const s = String(text ?? '').trim();
  if (!s) return '';
  const parts = s.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [s];
  let out = '';
  for (const p of parts) {
    if (out && (out + p).trim().length > max) break;
    out += p;
  }
  out = out.trim();
  if (out.length > max + 60) out = `${out.slice(0, max).replace(/[\s,;:]+\S*$/, '')}...`;
  return out;
}

const SHAPE_IDS = Object.keys(FACE_NOUN);

/** Mean 1-5 face-shape rating of a hairstyle over the shapes it rates, or 0. */
function averageRating(style) {
  const fsr = isObj(style?.faceShapes) ? style.faceShapes : null;
  const vals = fsr ? SHAPE_IDS.map((k) => Number(fsr[k])).filter((v) => v >= 1 && v <= 5) : [];
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
}

const BARBER_FAMILIES = new Set(['fade', 'crop', 'k-style', 'retro', 'flow']);

/**
 * The local "AI stylist": 3-5 warm, specific sentences built from a recommend() report.
 * data (the same object passed to recommend) adds names, barber talk and outfit pieces; profile (optional) lets the
 * color sentence mention undertone or skin depth. Works with the report alone, just with less detail.
 */
export function stylistNotes(report, data, profile) {
  const r = isObj(report) ? report : {};
  const d = isObj(data) ? data : {};
  const p = isObj(profile) ? profile : {};
  const taste = isObj(d.taste) ? d.taste : {};
  const out = [];

  // 1. What the cut should do for the face.
  const fs = r.faceShape;
  const hasTaste = Array.isArray(r.vibes?.top) && r.vibes.top.length > 0;
  if (fs && fs.id && fs.goal) out.push(`For ${faceSingular(fs.id)}, the aim is to ${lcFirst(stripEnd(fs.goal))}.`);
  else if (hasTaste) out.push('You skipped the face-shape step, so these picks lean on your taste and routine; add it for sharper cut advice.');
  else out.push('Without a face shape or taste picks yet, these are versatile cuts that flatter most people; add either for sharper advice.');

  // 2. The #1 cut and why.
  const top = Array.isArray(r.hairstyles) ? r.hairstyles[0] : null;
  const style = top ? findById(d.hairstyles, top.id) : null;
  if (top) {
    const why = [];
    const t = top.parts?.target;
    if (typeof t === 'number' && t >= 0.95) why.push('is the exact cut you pointed to');
    else if (typeof t === 'number' && t >= 0.7) why.push('sits close to the hair you pointed to');
    const rating = fs && style?.faceShapes ? Number(style.faceShapes[fs.id]) : NaN;
    if (rating >= 4) why.push(`is rated ${rating}/5 for ${facesPhrase(fs.id)}`);
    const tv = Array.isArray(r.vibes?.top) ? r.vibes.top : [];
    const styleVibes = isObj(style?.vibes) ? style.vibes : {};
    const shared = tv.filter((v) => Number(styleVibes[v]) >= 2).slice(0, 2);
    if (why.length < 2 && shared.length) why.push(`carries the ${vibeWords(taste, shared)} feel you went for`);
    if (!fs && why.length < 2 && averageRating(style) >= 4.2) why.push('flatters most face shapes');
    const effort = Number(style?.maintenance);
    if (why.length < 2 && effort && effort <= 2) why.push('needs very little daily styling');
    const name = nameOf(top, d.hairstyles);
    if (why.length) out.push(`The ${name} leads your list because it ${joinList(why.slice(0, 2))}.`);
    else out.push(`The ${name} leads your list as the best balance of ${hasTaste ? 'fit, taste and upkeep' : 'face fit, versatility and upkeep'}.`);
  }

  // 3. Best color and technique.
  const color = Array.isArray(r.colors) ? r.colors[0] : null;
  if (color) {
    const c = findById(d.colors, color.id);
    const cname = nameOf(color, d.colors);
    let why = '';
    if (c && p.undertone && Number(c.undertones?.[p.undertone]) >= 3) {
      why = `it flatters ${labelOf(taste, 'undertones', p.undertone).toLowerCase()} undertones`;
    } else if (c && p.skinDepth && Number(c.skinDepths?.[p.skinDepth]) >= 3) {
      why = `it suits ${labelOf(taste, 'skinDepths', p.skinDepth).toLowerCase()} skin`;
    } else if (c && Number(c.bleach) === 0) {
      why = 'it needs no bleach';
    }
    const phrase = techniquePhrase(color.technique?.id);
    out.push(`For color, ${cname}${phrase ? ` ${phrase}` : ''} is the strongest pick${why ? `, since ${why}` : ''}.`);
  }

  // 4. Outfit direction.
  const fashion = Array.isArray(r.fashion) ? r.fashion[0] : null;
  if (fashion) {
    const f = findById(d.fashion, fashion.id);
    const fname = nameOf(fashion, d.fashion);
    const pieces = Array.isArray(f?.pieces) ? f.pieces.filter((x) => typeof x === 'string').slice(0, 3) : [];
    if (pieces.length >= 2) out.push(`Style it with ${fname} pieces like ${joinList(pieces.map(withArticle))}.`);
    else out.push(`Style it with ${fname} for an outfit that matches the cut.`);
  }

  // 5. One line of barber talk from the #1 cut.
  const talk = firstSentences(style?.barberTalk);
  if (talk) {
    const who = top && (BARBER_FAMILIES.has(top.family) || style?.presentation === 'masc') ? 'barber' : 'stylist';
    // Fold a multi-sentence quote into one sentence so the notes stay 3-5 sentences.
    const quote = stripEnd(talk).replace(/[.?]\s+([A-Z])/g, (_, c) => `; ${c.toLowerCase()}`);
    out.push(`At the chair, tell your ${who}: "${quote}."`);
  }

  return out.slice(0, 5).join(' ');
}
