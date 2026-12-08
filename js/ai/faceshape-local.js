/**
 * CUTSCENE — "Not sure about your face shape? Use a selfie."
 *
 * On-device face-shape estimate with MediaPipe Tasks Vision Face Landmarker (478 3-D landmarks). The photo is
 * processed in the browser and never leaves the device. Everything heavy is lazy-loaded on first use:
 * ~45 KB JS + ~3.4 MB WASM (jsDelivr, brotli) + 3.8 MB model (storage.googleapis.com, kept in Cache Storage).
 *
 *   import { detectFaceShape } from './ai/faceshape-local.js';
 *   const r = await detectFaceShape(file, { onProgress });
 *   // → { shape: 'oval', scores: { oval, round, square, heart, diamond, oblong, triangle } (sum 1),
 *   //     measurements: { faceLength, foreheadWidth, cheekboneWidth, jawWidth, jawAngle, chinAngle, ratios: {...} },
 *   //     confidence: 0–1, note }
 *
 * Throws an Error with a friendly `message` when no face is found.
 */

const MP_VERSION = '1.3.0';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const MODEL_CACHE = 'cutscene-ai-models';
const MAX_SIDE = 1024; // downscale big photos before detection (speed; landmarks are normalized anyway)

export const FACE_SHAPES = Object.freeze(['oval', 'round', 'square', 'heart', 'diamond', 'oblong', 'triangle']);

/**
 * MediaPipe Face Mesh landmark indices used here (subject's right side appears on the image's left).
 * The face-oval contour runs 10 → 338 → 297 → 332 → 284 → 251 → 389 → 356 → 454 → 323 → 361 → 288 → 397 → 365 →
 * 379 → 378 → 400 → 377 → 152 → 148 → 176 → 149 → 150 → 136 → 172 → 58 → 132 → 93 → 234 → 127 → 162 → 21 → 54 →
 * 103 → 67 → 109 → 10.
 */
const LM = {
  top: 10,            // top of the face mesh (upper forehead, below the hairline)
  glabella: 9,        // between the eyebrows (brow line)
  subnasale: 2,       // base of the nose
  chin: 152,          // menton (bottom of the chin)
  foreheadR: 54, foreheadL: 284,     // upper-forehead corners of the mesh
  templeR: 21, templeL: 251,         // temples, just above the brow tails
  cheekR: 234, cheekL: 454,          // widest points at cheekbone / ear level (≈ zygion)
  jawR: 172, jawL: 397,              // jaw angles (≈ gonion)
  chinSideR: 149, chinSideL: 378,    // halfway from the jaw angle to the chin
  eyeOuterR: 33, eyeOuterL: 263,     // outer eye corners (head roll)
  noseTip: 1,
};

// ─── Helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────
function friendlyError(message, cause) {
  const e = new Error(message);
  e.cause = cause;
  e.code = 'face-shape-failed';
  return e;
}

function makeReporter(onProgress) {
  return (stage, progress, message) => {
    if (typeof onProgress !== 'function') return;
    try { onProgress({ stage, progress: Math.max(0, Math.min(1, progress)), message }); } catch { /* ignore UI errors */ }
  };
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));
/** 0 below a, 1 above b, linear in between (a < b). */
const rise = (x, a, b) => clamp01((x - a) / (b - a));
/** 1 below a, 0 above b. */
const fall = (x, a, b) => 1 - rise(x, a, b);
const round = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

function createCanvas(w, h) {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas'); // MediaPipe's detect() is happiest with DOM canvases
    c.width = w; c.height = h;
    return c;
  }
  return new OffscreenCanvas(w, h);
}

async function loadImageElement(src) {
  const img = new Image();
  img.decoding = 'async';
  if (!/^(data|blob):/i.test(src)) img.crossOrigin = 'anonymous';
  img.src = src;
  try { await img.decode(); } catch (err) { throw friendlyError('That picture could not be opened. Try a JPG, PNG or WebP selfie.', err); }
  return img;
}

/** File/Blob, HTMLImageElement, data/blob/http URL, canvas, ImageBitmap, ImageData or video → canvas (≤ MAX_SIDE). */
async function toCanvas(image) {
  if (!image) throw friendlyError('No photo was provided.');
  let src = image;
  if (typeof Blob !== 'undefined' && image instanceof Blob) {
    if (image.type && !/^image\//i.test(image.type)) throw friendlyError('That file is not an image. Try a JPG, PNG or WebP selfie.');
    try { src = await createImageBitmap(image); } catch {
      const url = URL.createObjectURL(image);
      try { src = await loadImageElement(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
    }
  } else if (typeof image === 'string' || (typeof URL !== 'undefined' && image instanceof URL)) {
    src = await loadImageElement(String(image));
  } else if (typeof HTMLImageElement !== 'undefined' && image instanceof HTMLImageElement && (!image.complete || !image.naturalWidth)) {
    try { await image.decode(); } catch (err) { throw friendlyError('That picture could not be opened.', err); }
  } else if (typeof ImageData !== 'undefined' && image instanceof ImageData) {
    const c = createCanvas(image.width, image.height);
    c.getContext('2d').putImageData(image, 0, 0);
    src = c;
  }
  const w = src.naturalWidth || src.videoWidth || src.displayWidth || src.width;
  const h = src.naturalHeight || src.videoHeight || src.displayHeight || src.height;
  if (!w || !h) throw friendlyError('That picture looks empty.');
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = createCanvas(Math.round(w * k), Math.round(h * k));
  const g = canvas.getContext('2d');
  g.imageSmoothingQuality = 'high';
  try {
    g.drawImage(src, 0, 0, canvas.width, canvas.height);
    g.getImageData(0, 0, 1, 1); // throws early if the picture is cross-origin without CORS
  } catch (err) {
    if (err && err.name === 'SecurityError') throw friendlyError('That picture is hosted on another site that blocks reading it. Save it and upload the file instead.', err);
    throw err;
  }
  if (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap && src !== image) src.close();
  return canvas;
}

// ─── Loading (lazy, memoized) ────────────────────────────────────────────────────────────────────────────────────
let landmarkerPromise = null;

/** Fetches the .task model with byte progress; keeps a copy in Cache Storage (Google only allows 1 h HTTP caching). */
async function fetchModel(report) {
  let cache = null;
  try { cache = typeof caches !== 'undefined' ? await caches.open(MODEL_CACHE) : null; } catch { cache = null; }
  const hit = cache && (await cache.match(MODEL_URL).catch(() => null));
  if (hit) {
    report('download-model', 1, 'Face model loaded from this device.');
    return new Uint8Array(await hit.arrayBuffer());
  }
  const res = await fetch(MODEL_URL, { mode: 'cors' });
  if (!res.ok) throw new Error(`model HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 3_758_596;
  const chunks = [];
  let loaded = 0;
  if (res.body && res.body.getReader) {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.length;
      report('download-model', loaded / total, `Downloading the face model… ${(loaded / 1e6).toFixed(1)} / ${(total / 1e6).toFixed(1)} MB`);
    }
  } else {
    chunks.push(new Uint8Array(await res.arrayBuffer()));
  }
  const bytes = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let off = 0;
  for (const c of chunks) { bytes.set(c, off); off += c.length; }
  if (cache) cache.put(MODEL_URL, new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } })).catch(() => {});
  report('download-model', 1, 'Face model ready.');
  return bytes;
}

function loadLandmarker(report) {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      report('load-library', 0, 'Loading the face-landmark library…');
      const vision = await import(/* webpackIgnore: true */ `${MP_BASE}/vision_bundle.mjs`);
      const [fileset, modelBytes] = await Promise.all([
        vision.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`),
        fetchModel(report),
      ]);
      report('load-library', 1, 'Starting the face model…');
      const make = (delegate) => vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetBuffer: modelBytes, delegate },
        runningMode: 'IMAGE',
        numFaces: 3, // so we can pick the biggest face and mention extra people
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
      });
      try {
        return await make('GPU');
      } catch (err) {
        console.warn('[faceshape-local] GPU delegate unavailable, using CPU:', err);
        return make('CPU');
      }
    })().catch((err) => {
      landmarkerPromise = null;
      throw friendlyError('The face model could not be loaded. Check your connection (about 7 MB is downloaded once) and try again.', err);
    });
  }
  return landmarkerPromise;
}

/** Optional: warm up (download + initialise) before the user picks a photo. */
export async function preloadFaceModel(onProgress) {
  await loadLandmarker(makeReporter(onProgress));
}

/** True when the browser has what MediaPipe needs (WebAssembly + canvas). */
export function isFaceShapeSupported() {
  try {
    return typeof WebAssembly === 'object' && typeof document !== 'undefined' && typeof fetch === 'function';
  } catch {
    return false;
  }
}

// ─── Geometry ────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Landmarks are normalized (x by width, y by height, z ≈ x scale). Convert to pixel-scaled 3-D points so distances
 * are true proportions even for non-square photos, and nearly independent of head roll/yaw.
 */
function toPoints(landmarks, w, h) {
  return landmarks.map((p) => ({ x: p.x * w, y: p.y * h, z: (p.z || 0) * w }));
}
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot3 = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const len3 = (a) => Math.sqrt(dot3(a, a));
const dist3 = (a, b) => len3(sub(a, b));
/** Angle (degrees) at vertex b in the image plane (x, y). */
function angle2(a, b, c) {
  const u = { x: a.x - b.x, y: a.y - b.y }, v = { x: c.x - b.x, y: c.y - b.y };
  const cos = (u.x * v.x + u.y * v.y) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

function measure(P) {
  // Vertical axis of the face: chin → top of mesh.
  const axisV = sub(P[LM.top], P[LM.chin]);
  const axis = { x: axisV.x / len3(axisV), y: axisV.y / len3(axisV), z: axisV.z / len3(axisV) };
  const along = (a, b) => dot3(sub(a, b), axis); // signed length of a-b along the face axis
  // Face length to the HAIRLINE: the mesh stops on the upper forehead, so estimate the hairline with the classic
  // "rule of thirds" (hairline→brow ≈ brow→nose base ≈ nose base→chin): upper third ≈ mean of the other two.
  const middle = along(P[LM.glabella], P[LM.subnasale]);
  const lower = along(P[LM.subnasale], P[LM.chin]);
  const meshUpper = along(P[LM.top], P[LM.glabella]);
  const upper = Math.max(meshUpper, (middle + lower) / 2);
  const faceLength = upper + middle + lower;

  // Widths (3-D, so a slightly turned head does not shrink them).
  const foreheadWidth = Math.max(dist3(P[LM.templeR], P[LM.templeL]), dist3(P[LM.foreheadR], P[LM.foreheadL]));
  const cheekboneWidth = dist3(P[LM.cheekR], P[LM.cheekL]);
  const jawWidth = dist3(P[LM.jawR], P[LM.jawL]);

  // Angles in the picture plane. Jaw angle: at each gonion between the cheek-side and the chin → small = angular.
  const jawAngle = (angle2(P[LM.cheekR], P[LM.jawR], P[LM.chin]) + angle2(P[LM.cheekL], P[LM.jawL], P[LM.chin])) / 2;
  // Chin angle: at the chin between the two mid-jaw points → small = pointed (V), large = broad (U).
  const chinAngle = angle2(P[LM.chinSideR], P[LM.chin], P[LM.chinSideL]);

  // Pose sanity: roll from the eye line, yaw from depth difference across the cheeks.
  const roll = (Math.atan2(P[LM.eyeOuterL].y - P[LM.eyeOuterR].y, P[LM.eyeOuterL].x - P[LM.eyeOuterR].x) * 180) / Math.PI;
  const yaw = (Math.atan2(P[LM.cheekL].z - P[LM.cheekR].z, P[LM.cheekL].x - P[LM.cheekR].x) * 180) / Math.PI;

  return {
    faceLength, foreheadWidth, cheekboneWidth, jawWidth, jawAngle, chinAngle, roll, yaw,
    ratios: {
      lengthToWidth: faceLength / Math.max(cheekboneWidth, foreheadWidth, jawWidth),
      foreheadToCheekbone: foreheadWidth / cheekboneWidth,
      jawToCheekbone: jawWidth / cheekboneWidth,
      foreheadToJaw: foreheadWidth / jawWidth,
    },
  };
}

// ─── Classification (transparent stylist rules) ──────────────────────────────────────────────────────────────────
/**
 * Each rule is a soft (0–1) version of the usual salon guidelines:
 *  • oblong   – face clearly longer than wide (here: length ≥ ~1.55× the widest width); forehead, cheeks and jaw
 *               similar widths.
 *  • oval     – medium length (~1.4–1.55×); cheekbones widest; forehead a bit wider than a softly rounded jaw.
 *  • round    – short (< ~1.38×); cheekbones widest; soft, rounded jaw angle; broad chin.
 *  • square   – length close to width; forehead ≈ cheekbones ≈ jaw; sharp, angular jaw.
 *  • heart    – forehead/temples as wide as (or wider than) cheekbones; narrow jaw; pointed chin.
 *  • diamond  – cheekbones clearly widest; narrow forehead AND narrow jaw; pointed chin.
 *  • triangle – (pear) jaw wider than the forehead.
 * "Wide", "narrow", "long" and "short" are relative to the middle of the range this landmark set gives on adult
 * portraits (measured on 11 Wikimedia Commons portraits: length/width 1.35–1.57, forehead/cheekbone 0.93–1.00,
 * jaw/cheekbone 0.73–0.82, jaw angle 132–148°, chin angle 107–148°). MediaPipe's jaw points sit inside the true
 * gonion and its temple points are wide, so these ratios differ from tape-measure values. Each rule ramps linearly
 * between the two numbers given. Scores are normalized to sum to 1, with a floor so every shape stays possible.
 */
const T = {
  long: [1.5, 1.6],              // lengthToWidth: above → long face
  short: [1.34, 1.42],           // lengthToWidth: below → short (round/square) face
  wideJaw: [0.79, 0.83],         // jawToCheekbone: above → wide jaw
  narrowJaw: [0.74, 0.77],       //                 below → narrow jaw
  wideForehead: [0.955, 0.985],  // foreheadToCheekbone: above → wide forehead
  narrowForehead: [0.92, 0.945], //                      below → narrow forehead
  jawOverForehead: [0.88, 0.95], // jawWidth / foreheadWidth: above → jaw as wide as the forehead (triangle)
  angularJaw: [131, 136],        // jawAngle (deg): below → angular jaw
  pointedChin: [126, 132],       // chinAngle (deg): below → pointed chin
};
const SCORE_FLOOR = 0.05;

function classify(m) {
  const r = m.ratios;
  const long = rise(r.lengthToWidth, ...T.long);
  const short = fall(r.lengthToWidth, ...T.short);
  const mid = Math.max(0, 1 - long - short);
  const wideJaw = rise(r.jawToCheekbone, ...T.wideJaw);
  const narrowJaw = fall(r.jawToCheekbone, ...T.narrowJaw);
  const wideForehead = rise(r.foreheadToCheekbone, ...T.wideForehead);
  const narrowForehead = fall(r.foreheadToCheekbone, ...T.narrowForehead);
  const jawOverForehead = rise(1 / r.foreheadToJaw, ...T.jawOverForehead);
  const angular = fall(m.jawAngle, ...T.angularJaw);
  const soft = 1 - angular;
  const pointed = fall(m.chinAngle, ...T.pointedChin);
  const broadChin = 1 - pointed;
  const similarWidths = (1 - narrowJaw) * (1 - narrowForehead);

  const raw = {
    oval: (mid + 0.35 * long) * soft * (1 - wideJaw * 0.7) * (1 - narrowForehead * 0.5),
    round: short * soft * (0.5 + 0.5 * broadChin) * (1 - narrowJaw * 0.6),
    square: (short + 0.5 * mid) * angular * (0.3 + 0.7 * wideJaw),
    heart: wideForehead * (0.4 + 0.6 * narrowJaw) * (0.4 + 0.6 * pointed),
    diamond: narrowForehead * narrowJaw * (0.4 + 0.6 * pointed),
    oblong: long * (0.4 + 0.6 * similarWidths),
    triangle: jawOverForehead * (0.5 + 0.5 * wideJaw),
  };
  const z = FACE_SHAPES.reduce((s, k) => s + raw[k] + SCORE_FLOOR, 0);
  return Object.fromEntries(FACE_SHAPES.map((k) => [k, (raw[k] + SCORE_FLOOR) / z]));
}

// ─── Public API ──────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Estimate the face shape from a selfie.
 * @param {File|Blob|HTMLImageElement|string|HTMLCanvasElement|ImageBitmap|ImageData} image
 * @param {{ onProgress?: (p:{stage:string, progress:number, message:string}) => void }} [options]
 */
export async function detectFaceShape(image, { onProgress } = {}) {
  const report = makeReporter(onProgress);
  const canvas = await toCanvas(image); // fail fast on bad files, before downloading anything
  const landmarker = await loadLandmarker(report);
  report('analyze', 0.3, 'Finding your face…');
  let result;
  try {
    result = landmarker.detect(canvas);
  } catch (err) {
    throw friendlyError('The face model failed while reading the photo. Please try another picture.', err);
  }
  const faces = result?.faceLandmarks || [];
  if (!faces.length) {
    throw friendlyError("We couldn't find a face in that photo. Try a well-lit, front-facing selfie with your whole face visible (hair off the forehead helps).");
  }
  // Biggest face wins (group photos).
  const size = (lms) => {
    const xs = lms.map((p) => p.x * canvas.width), ys = lms.map((p) => p.y * canvas.height);
    return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  };
  const face = faces.reduce((best, f) => (size(f) > size(best) ? f : best), faces[0]);
  report('analyze', 0.7, 'Measuring proportions…');

  const P = toPoints(face, canvas.width, canvas.height);
  const m = measure(P);
  const scores = classify(m);
  const ranked = FACE_SHAPES.slice().sort((a, b) => scores[b] - scores[a]);
  const shape = ranked[0];

  // Confidence: margin between the two best shapes (a heuristic never claims more than 85%), reduced for turned or
  // tilted heads and tiny faces.
  const margin = scores[ranked[0]] - scores[ranked[1]];
  const faceFrac = Math.sqrt(size(face) / (canvas.width * canvas.height));
  let confidence = Math.min(0.85, 0.25 + 0.85 * margin);
  const tips = [];
  if (Math.abs(m.yaw) > 18) { confidence *= 0.7; tips.push('face the camera straight on'); }
  if (Math.abs(m.roll) > 15) { confidence *= 0.85; tips.push('keep your head level'); }
  if (faceFrac < 0.15) { confidence *= 0.75; tips.push('move closer to the camera'); }
  confidence = round(Math.max(0.05, confidence), 2);

  // User-facing note (the UI shows it after "Your face looks <shape> (NN% sure).").
  const close = scores[ranked[1]] > 0.6 * scores[ranked[0]] ? ranked[1] : null;
  const parts = [];
  if (close) parts.push(`It is close to ${close} too.`);
  if (faces.length > 1) parts.push(`We found ${faces.length} faces and used the largest.`);
  if (tips.length) parts.push(`For a better reading, ${tips.join(' and ')}.`);
  parts.push('Measured from face landmarks, so treat it as a starting point.');
  const note = parts.join(' ');

  report('done', 1, 'Done.');
  const r = m.ratios;
  // Rounded to 3 decimals; the rounding remainder goes to the top shape so the scores sum to exactly 1.
  const rounded = Object.fromEntries(FACE_SHAPES.map((k) => [k, round(scores[k])]));
  rounded[shape] = round(rounded[shape] + 1 - FACE_SHAPES.reduce((s, k) => s + rounded[k], 0));
  return {
    shape,
    scores: rounded,
    measurements: {
      unit: 'px',
      faceLength: round(m.faceLength, 1),
      foreheadWidth: round(m.foreheadWidth, 1),
      cheekboneWidth: round(m.cheekboneWidth, 1),
      jawWidth: round(m.jawWidth, 1),
      jawAngle: round(m.jawAngle, 1),
      chinAngle: round(m.chinAngle, 1),
      ratios: {
        lengthToWidth: round(r.lengthToWidth),
        foreheadToCheekbone: round(r.foreheadToCheekbone),
        jawToCheekbone: round(r.jawToCheekbone),
        foreheadToJaw: round(r.foreheadToJaw),
      },
      headPose: { rollDeg: round(m.roll, 1), yawDeg: round(m.yaw, 1) },
    },
    confidence,
    note,
    engine: 'on-device',
  };
}
