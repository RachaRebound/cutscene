// One entry point for the "AI" features. Online AI (Gemini or ChatGPT through our server) is used
// when the server has a key; otherwise everything runs on this device. Pictures are never stored.
import { ai, health } from '../api.js';

let statusPromise = null;
/** { online: 'gemini' | 'openai' | null } */
export function aiStatus() {
  if (!statusPromise) {
    statusPromise = health().then(async (info) => {
      if (!info) return { online: null };
      const s = await ai.status();
      return { online: s?.active || null };
    }).catch(() => ({ online: null }));
  }
  return statusPromise;
}

export const providerName = (p) => ({ gemini: 'Gemini', openai: 'ChatGPT', device: 'the on-device model' }[p] || 'AI');

/** File → small JPEG data URL (keeps uploads fast and well under the 8 MB limit). */
export async function fileToDataUrl(file, maxSide = 1024, quality = 0.88) {
  const bmp = await createImageBitmap(file).catch(async () => {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  });
  const w = bmp.width, h = bmp.height;
  const s = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * s);
  c.height = Math.round(h * s);
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return c.toDataURL('image/jpeg', quality);
}

function normalize(r, via) {
  const ids = (list) => (Array.isArray(list) ? list : []).map((x) => (typeof x === 'string' ? { id: x, confidence: 0.6 } : x)).filter((x) => x && x.id);
  return {
    via, // 'gemini' | 'openai' | 'device'
    isAnime: !!r?.isAnime,
    subject: r?.subject || null,
    description: r?.description || '',
    hairstyles: ids(r?.hairstyles).slice(0, 5),
    hairColors: ids(r?.hairColors).slice(0, 3),
    length: r?.length || null,
    texture: r?.texture || null,
    presentation: r?.presentation || null,
  };
}

/**
 * Identify the hairstyle in a picture.
 * @param {string} dataUrl  JPEG data URL from fileToDataUrl
 * @param {{hairstyles:Array, colors:Array, onProgress?:Function, preferDevice?:boolean}} opts
 */
export async function analyzeImage(dataUrl, { hairstyles, colors, onProgress = () => {}, preferDevice = false }) {
  const { online } = await aiStatus();
  if (online && !preferDevice) {
    onProgress({ stage: 'online', progress: 0.3, message: `Asking ${providerName(online)}` });
    try {
      const r = await ai.analyzeImage(
        dataUrl,
        hairstyles.map(({ id, name }) => ({ id, name })),
        colors.map(({ id, name }) => ({ id, name })),
      );
      return normalize(r, r?.provider || online);
    } catch (e) {
      console.warn('Online analysis failed, using the on-device model instead', e);
      onProgress({ stage: 'fallback', progress: 0, message: 'Online AI unavailable, switching to on-device' });
    }
  }
  const mod = await import('./vision-local.js');
  if (mod.isVisionSupported && !(await mod.isVisionSupported())) {
    throw new Error('This browser cannot run the on-device model. Try a recent Chrome, Edge or Safari.');
  }
  const r = await mod.analyzeImageLocal(dataUrl, { hairstyles, colors, onProgress });
  return normalize(r, 'device');
}

/** Estimate face shape from a selfie, on device. Resolves { shape, scores, confidence, note }. */
export async function detectFace(fileOrImage, { onProgress } = {}) {
  const mod = await import('./faceshape-local.js');
  if (mod.isFaceShapeSupported && !(await mod.isFaceShapeSupported())) {
    throw new Error('This browser cannot run the face check. Pick your shape by eye instead.');
  }
  return mod.detectFaceShape(fileOrImage, { onProgress });
}

/** Online stylist notes, or null when no online AI is available. */
export async function stylistText(profile, picks) {
  const { online } = await aiStatus();
  if (!online) return null;
  try {
    const r = await ai.stylist(profile, picks);
    return r?.text ? { text: r.text, provider: r.provider || online } : null;
  } catch (e) {
    console.warn('Stylist notes unavailable', e);
    return null;
  }
}
