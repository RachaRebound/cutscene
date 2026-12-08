// Small HTTP helpers shared by all routes.
import { STATUS_CODES } from 'node:http';

/** An error that maps directly to an API response `{ error: code, message }`. */
export class HttpError extends Error {
  constructor(status, code, message, { headers, closeConnection = false } = {}) {
    super(message || STATUS_CODES[status] || 'Error');
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.headers = headers;
    this.closeConnection = closeConnection;
  }
}

export function sendJson(res, status, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

export function sendError(res, status, code, message, headers = {}) {
  sendJson(res, status, { error: code, message: message || STATUS_CODES[status] || 'Error' }, headers);
}

export function sendNoContent(res, headers = {}) {
  res.writeHead(204, { 'Cache-Control': 'no-store', ...headers });
  res.end();
}

export function sendText(res, status, text = STATUS_CODES[status] || '', headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(text);
}

export function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} bytes`;
}

// Bodies above the limit are discarded (so the client can read the 413 on a kept-alive connection)
// unless they are absurdly large, in which case the connection is closed instead.
const DISCARD_LIMIT = 32 * 1024 * 1024;

/** Read the raw request body, enforcing a byte limit (413 payload-too-large). */
export function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const tooLarge = (closeConnection) =>
      new HttpError(413, 'payload-too-large', `The request body is too large (max ${formatBytes(limit)}).`, {
        closeConnection,
      });

    const declared = Number.parseInt(req.headers['content-length'] ?? '', 10);
    if (Number.isFinite(declared) && declared > limit) {
      reject(tooLarge(declared > DISCARD_LIMIT));
      return;
    }

    const chunks = [];
    let size = 0;
    let settled = false;
    const settle = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };

    req.on('data', (chunk) => {
      size += chunk.length;
      if (settled) {
        if (size > DISCARD_LIMIT) req.destroy();
        return;
      }
      if (size > limit) {
        chunks.length = 0;
        settle(reject, tooLarge(false));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => settle(resolve, Buffer.concat(chunks)));
    req.on('error', (err) => settle(reject, err));
    req.on('close', () => settle(reject, new HttpError(400, 'aborted', 'The request was aborted.')));
  });
}

/** Read and parse a JSON object body. An empty body counts as `{}`. */
export async function readJson(req, limit) {
  const buffer = await readBody(req, limit);
  if (buffer.length === 0) return {};
  let data;
  try {
    data = JSON.parse(buffer.toString('utf8'));
  } catch {
    throw new HttpError(400, 'invalid-json', 'The request body must be valid JSON.');
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpError(400, 'invalid-body', 'The request body must be a JSON object.');
  }
  return data;
}

export function parseCookies(header) {
  const cookies = new Map();
  if (typeof header !== 'string' || !header) return cookies;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    let value = part.slice(eq + 1).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    if (name && !cookies.has(name)) cookies.set(name, value);
  }
  return cookies;
}

export function serializeCookie(name, value, { maxAge, secure = false, httpOnly = true, sameSite = 'Lax', path = '/' } = {}) {
  const parts = [`${name}=${value}`];
  if (httpOnly) parts.push('HttpOnly');
  if (sameSite) parts.push(`SameSite=${sameSite}`);
  parts.push(`Path=${path}`);
  if (maxAge !== undefined) {
    parts.push(`Max-Age=${maxAge}`);
    if (maxAge <= 0) parts.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  }
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function firstHeaderValue(value) {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' ? raw.split(',')[0].trim() : '';
}

/** Value of a proxy header, only when TRUST_PROXY is on. */
export function forwardedHeader(req, name, trustProxy) {
  return trustProxy ? firstHeaderValue(req.headers[name]) : '';
}

function normalizeIp(ip) {
  let value = String(ip || '').trim();
  if (value.startsWith('[')) value = value.slice(1, value.indexOf(']') > 0 ? value.indexOf(']') : undefined);
  else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(value)) value = value.slice(0, value.lastIndexOf(':'));
  if (value.toLowerCase().startsWith('::ffff:') && value.includes('.')) value = value.slice(7);
  return value || 'unknown';
}

/**
 * Client IP. With TRUST_PROXY the right-most X-Forwarded-For entry is used: that is the address our own
 * proxy saw, so a client cannot spoof it by sending its own X-Forwarded-For header.
 */
export function clientIp(req, trustProxy) {
  if (trustProxy) {
    const xff = req.headers['x-forwarded-for'];
    const list = (Array.isArray(xff) ? xff.join(',') : xff || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (list.length > 0) return normalizeIp(list[list.length - 1]);
  }
  return normalizeIp(req.socket?.remoteAddress);
}

/** Rate-limit key for an IP: IPv4 as-is, IPv6 by /64 prefix (one subscriber usually owns a whole /64). */
export function ipKey(ip) {
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const address = ip.split('%')[0].toLowerCase();
  const [head, tail] = address.includes('::') ? address.split('::') : [address, null];
  const headParts = head ? head.split(':') : [];
  const tailParts = tail ? tail.split(':') : [];
  const missing = tail === null ? 0 : Math.max(0, 8 - headParts.length - tailParts.length);
  const groups = [...headParts, ...Array(missing).fill('0'), ...tailParts];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '') || '0').join(':')}::/64`;
}
