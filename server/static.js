// Static file server for public/ with SPA fallback, conditional requests, ranges and compression.
//
// Path safety, in layers:
// 1. the WHATWG URL parser already resolves "." / ".." (also %2e%2e) in the raw request path;
// 2. after percent-decoding, NUL bytes, backslashes and ".." segments (e.g. from %2f / %5c) are rejected (400);
// 3. hidden segments (".env", ".git"), Windows device names (NUL, CON, COM1...) and colons (NTFS streams,
//    drive letters) are never looked up on disk;
// 4. the joined path and its realpath() (symlinks) must stay inside the real public directory.
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream';
import { sendText } from './http.js';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
};

// Revalidate every time; everything else may be cached for a week.
// Code and data have no version in their URLs, so they revalidate on every load (cheap with the ETag);
// only media (images, fonts, audio, which change rarely) are cached for a week.
const NO_CACHE_EXTENSIONS = new Set(['.html', '.htm', '.js', '.mjs', '.css', '.json', '.webmanifest', '.map', '.svg']);
const ASSET_CACHE = 'public, max-age=604800';
const COMPRESSIBLE_TYPE = /^(text\/|application\/(json|manifest\+json|xml|wasm)|image\/svg\+xml)/;
const MIN_COMPRESS_SIZE = 1024;

const IS_WINDOWS = process.platform === 'win32';
const WINDOWS_DEVICE_NAME = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$|clock\$)(\.|$)/i;
const WINDOWS_BAD_CHARS = /[<>"|?*]/;

function isInside(base, target) {
  const rel = path.relative(base, target);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

/** Decode a URL pathname into path segments, or return an HTTP status for malicious/malformed paths. */
function toSegments(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return 400;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return 400;
  const segments = decoded.split('/').filter((s) => s !== '' && s !== '.');
  if (segments.includes('..')) return 400;
  return segments;
}

function isServableSegment(segment) {
  if (segment.startsWith('.') || segment.includes(':')) return false;
  if (IS_WINDOWS && (WINDOWS_DEVICE_NAME.test(segment) || WINDOWS_BAD_CHARS.test(segment) || /[. ]$/.test(segment))) {
    return false;
  }
  return true;
}

function pickEncoding(header) {
  if (typeof header !== 'string' || !header) return null;
  const accepted = new Map();
  for (const part of header.toLowerCase().split(',')) {
    const [name, ...params] = part.trim().split(';');
    let q = 1;
    for (const param of params) {
      const match = /^\s*q=([0-9.]+)\s*$/.exec(param);
      if (match) q = Number(match[1]);
    }
    accepted.set(name.trim(), q);
  }
  if ((accepted.get('br') ?? 0) > 0) return 'br';
  if ((accepted.get('gzip') ?? 0) > 0) return 'gzip';
  return null;
}

function isNotModified(req, etag, mtimeMs) {
  const ifNoneMatch = req.headers['if-none-match'];
  if (ifNoneMatch) {
    const bare = etag.replace(/^W\//, '');
    return ifNoneMatch.split(',').some((tag) => {
      const t = tag.trim();
      return t === '*' || t.replace(/^W\//, '') === bare;
    });
  }
  const ifModifiedSince = Date.parse(req.headers['if-modified-since'] ?? '');
  if (!Number.isNaN(ifModifiedSince)) return Math.floor(mtimeMs / 1000) <= Math.floor(ifModifiedSince / 1000);
  return false;
}

/** Single byte range only. Returns {start,end}, -1 (unsatisfiable) or null (ignore header). */
function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!match || (match[1] === '' && match[2] === '')) return null;
  let start;
  let end;
  if (match[1] === '') {
    const suffix = Number(match[2]);
    if (suffix === 0) return -1;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (start >= size || start > end) return -1;
  return { start, end };
}

export function createStaticHandler({ publicDir, log = console }) {
  const root = path.resolve(publicDir);
  let realRoot = null;

  async function getRealRoot() {
    if (realRoot) return realRoot;
    try {
      realRoot = await fsp.realpath(root);
    } catch {
      return null; // public/ does not exist (yet)
    }
    return realRoot;
  }

  async function findFile(base, segments) {
    let target = path.join(base, ...segments);
    if (!isInside(base, target)) return null;
    let stat;
    try {
      stat = await fsp.stat(target);
      if (stat.isDirectory()) {
        target = path.join(target, 'index.html');
        stat = await fsp.stat(target);
      }
    } catch {
      return null;
    }
    if (!stat.isFile()) return null;
    let real;
    try {
      real = await fsp.realpath(target);
    } catch {
      return null;
    }
    if (!isInside(base, real)) return null;
    return { path: real, ext: path.extname(target).toLowerCase() };
  }

  async function sendFile(req, res, file) {
    let handle;
    try {
      handle = await fsp.open(file.path, 'r');
    } catch {
      return sendText(res, 404, 'Not Found');
    }
    let streaming = false;
    try {
      const stat = await handle.stat();
      const type = MIME_TYPES[file.ext] ?? 'application/octet-stream';
      const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
      const compressible = COMPRESSIBLE_TYPE.test(type) && stat.size >= MIN_COMPRESS_SIZE;
      const headers = {
        'Cache-Control': NO_CACHE_EXTENSIONS.has(file.ext) ? 'no-cache' : ASSET_CACHE,
        ETag: etag,
        'Last-Modified': stat.mtime.toUTCString(),
      };
      if (compressible) headers.Vary = 'Accept-Encoding';

      if (isNotModified(req, etag, stat.mtimeMs)) {
        res.writeHead(304, headers);
        res.end();
        return;
      }

      headers['Content-Type'] = type;
      headers['Accept-Ranges'] = 'bytes';
      let status = 200;
      let start = 0;
      let end = stat.size - 1;
      const rangeHeader = req.headers.range;
      const ifRange = req.headers['if-range'];
      if (rangeHeader && (!ifRange || ifRange === etag)) {
        const range = parseRange(rangeHeader, stat.size);
        if (range === -1) {
          res.writeHead(416, { ...headers, 'Content-Range': `bytes */${stat.size}` });
          res.end();
          return;
        }
        if (range) {
          ({ start, end } = range);
          status = 206;
          headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
        }
      }

      const encoding = status === 200 && compressible ? pickEncoding(req.headers['accept-encoding']) : null;
      if (encoding) headers['Content-Encoding'] = encoding;
      else headers['Content-Length'] = Math.max(0, end - start + 1);

      res.writeHead(status, headers);
      if (req.method === 'HEAD' || stat.size === 0) {
        res.end();
        return;
      }

      const streams = [handle.createReadStream({ start, end, autoClose: true })];
      streaming = true;
      if (encoding === 'br') {
        streams.push(
          zlib.createBrotliCompress({
            params: {
              [zlib.constants.BROTLI_PARAM_QUALITY]: 5,
              [zlib.constants.BROTLI_PARAM_SIZE_HINT]: stat.size,
            },
          }),
        );
      } else if (encoding === 'gzip') {
        streams.push(zlib.createGzip({ level: 6 }));
      }
      pipeline(...streams, res, (err) => {
        if (err && err.code !== 'ERR_STREAM_PREMATURE_CLOSE') log.warn(`[static] ${file.path}: ${err.message}`);
      });
    } finally {
      if (!streaming) await handle.close().catch(() => {});
    }
  }

  return async function serveStatic(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendText(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
    }
    const segments = toSegments(url.pathname);
    if (typeof segments === 'number') return sendText(res, segments, 'Bad Request');
    if (!segments.every(isServableSegment)) return sendText(res, 404, 'Not Found');

    const base = await getRealRoot();
    if (!base) return sendText(res, 404, 'Not Found');

    let file = await findFile(base, segments);
    // SPA fallback: unknown paths without a file extension get index.html (the client-side router decides).
    if (!file && path.posix.extname(segments.at(-1) ?? '') === '') {
      file = await findFile(base, ['index.html']);
    }
    if (!file) return sendText(res, 404, 'Not Found');
    return sendFile(req, res, file);
  };
}
