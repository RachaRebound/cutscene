// Validates `data:image/...;base64,...` uploads. The real format is detected from the file's magic bytes
// (the declared MIME type is only a hint), so providers always receive a correct mimeType.
import { HttpError } from '../http.js';

// Image formats each provider documents for inline image input.
export const PROVIDER_IMAGE_TYPES = {
  gemini: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
  openai: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
};

const SIGNATURES = [
  { mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { mime: 'image/gif', test: (b) => b.toString('latin1', 0, 4) === 'GIF8' },
  { mime: 'image/webp', test: (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' },
  {
    mime: 'image/heic',
    test: (b) => b.toString('latin1', 4, 8) === 'ftyp' && /^(heic|heix|hevc|hevx|heim|heis)$/.test(b.toString('latin1', 8, 12)),
  },
  {
    mime: 'image/heif',
    test: (b) => b.toString('latin1', 4, 8) === 'ftyp' && /^(mif1|msf1|heif)$/.test(b.toString('latin1', 8, 12)),
  },
];

const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

const invalidImage = (message) => new HttpError(400, 'invalid-image', message);

/**
 * @param {unknown} value  data URL from the client
 * @param {string[]} supported  MIME types accepted by the active provider
 * @returns {{ mimeType: string, data: string, dataUrl: string, bytes: number }}
 */
export function parseImageDataUrl(value, supported) {
  const formats = supported.map((type) => type.slice(6).toUpperCase()).join(', ');
  if (typeof value !== 'string' || !value.startsWith('data:')) {
    throw invalidImage('Send the picture as a base64 data URL (data:image/jpeg;base64,...).');
  }
  const comma = value.indexOf(',');
  const header = comma > 0 && comma <= 200 ? value.slice(5, comma).toLowerCase() : '';
  if (!/^image\/[a-z0-9.+-]+(;[a-z0-9_.-]+=[a-z0-9_.-]+)*;base64$/.test(header)) {
    throw invalidImage('Send the picture as a base64 data URL (data:image/jpeg;base64,...).');
  }
  let data = value.slice(comma + 1);
  if (/\s/.test(data)) data = data.replace(/\s+/g, '');
  if (data.length < 16 || !BASE64_RE.test(data)) throw invalidImage('The picture data is not valid base64.');

  const head = Buffer.from(data.slice(0, 64), 'base64');
  const mimeType = SIGNATURES.find((signature) => signature.test(head))?.mime;
  if (!mimeType) throw invalidImage(`Unsupported picture format. Please use ${formats}.`);
  if (!supported.includes(mimeType)) {
    throw invalidImage(`${mimeType.slice(6).toUpperCase()} pictures are not supported here. Please use ${formats}.`);
  }
  return {
    mimeType,
    data,
    dataUrl: `data:${mimeType};base64,${data}`,
    bytes: Buffer.byteLength(data, 'base64'),
  };
}
