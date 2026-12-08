// Accounts and cookie sessions: signup / login / logout / me.
//
// Passwords: scrypt (N=16384, r=8, p=1, 64-byte key, 16-byte random salt), compared with timingSafeEqual.
// Sessions: random 32-byte token (base64url) in the HttpOnly `sid` cookie. Only its SHA-256 is stored, so a
// leaked db.json does not leak usable session tokens. Sessions expire after 30 days.
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import {
  HttpError,
  forwardedHeader,
  ipKey,
  parseCookies,
  sendJson,
  sendNoContent,
  serializeCookie,
} from './http.js';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

export const SESSION_COOKIE = 'sid';
export const SESSION_MAX_AGE = 30 * 24 * 60 * 60; // seconds (2592000)
const MAX_SESSIONS_PER_USER = 20;
const AUTH_BODY_LIMIT = 16 * 1024;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 1024;
const MAX_NAME_LENGTH = 40;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:".][^\s@<>()[\]\\,;:"]*\.[^\s@<>()[\]\\,;:".]{2,}$/;

function scrypt(password, salt, keyLength, options) {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, options, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export async function hashPassword(password) {
  const salt = randomBytes(SALT_LENGTH);
  const key = await scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  });
  return ['scrypt', SCRYPT_N, SCRYPT_R, SCRYPT_P, salt.toString('base64url'), key.toString('base64url')].join('$');
}

export async function verifyPassword(password, stored) {
  const parts = typeof stored === 'string' ? stored.split('$') : [];
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [N, r, p] = parts.slice(1, 4).map(Number);
  const salt = Buffer.from(parts[4], 'base64url');
  const expected = Buffer.from(parts[5], 'base64url');
  if (!N || !r || !p || salt.length === 0 || expected.length === 0) return false;
  const actual = await scrypt(password.normalize('NFKC'), salt, expected.length, { N, r, p, maxmem: SCRYPT_MAXMEM });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const hashToken = (token) => createHash('sha256').update(token).digest('base64url');

export function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function isValidEmail(email) {
  return email.length >= 6 && email.length <= 254 && EMAIL_RE.test(email);
}

const invalidName = () =>
  new HttpError(400, 'invalid-name', `Display name must be 1-${MAX_NAME_LENGTH} characters and cannot contain < or >.`);

function defaultDisplayName(email) {
  const local = email.split('@')[0].replace(/[^\p{L}\p{N}._-]+/gu, ' ').trim();
  return [...local].slice(0, MAX_NAME_LENGTH).join('').trim() || 'Friend';
}

/** Validate the optional display name; defaults to the email's local part. */
export function cleanDisplayName(value, email) {
  if (value === undefined || value === null) return defaultDisplayName(email);
  if (typeof value !== 'string') throw invalidName();
  const name = value.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!name) return defaultDisplayName(email);
  if ([...name].length > MAX_NAME_LENGTH || /[\u0000-\u001f\u007f-\u009f<>]/.test(name)) throw invalidName();
  return name;
}

export function publicUser(user) {
  return { id: user.id, email: user.email, displayName: user.displayName, createdAt: user.createdAt };
}

export function createAuth({ store, config, limiter }) {
  // Used to spend the same scrypt time when the email is unknown (no account enumeration via timing).
  const dummyHash = hashPassword(randomBytes(18).toString('base64url'));
  dummyHash.catch(() => {});

  function isSecureRequest(req) {
    if (config.isProduction || req.socket?.encrypted) return true;
    return forwardedHeader(req, 'x-forwarded-proto', config.trustProxy).toLowerCase() === 'https';
  }

  const sessionCookie = (req, token) =>
    serializeCookie(SESSION_COOKIE, token, { maxAge: SESSION_MAX_AGE, secure: isSecureRequest(req) });
  const clearedCookie = (req) => serializeCookie(SESSION_COOKIE, '', { maxAge: 0, secure: isSecureRequest(req) });

  /** Resolve the session cookie. `stale` = a cookie was sent but is not (or no longer) valid. */
  function getSession(req) {
    const raw = parseCookies(req.headers.cookie).get(SESSION_COOKIE);
    if (!raw) return { user: null, tokenHash: null, stale: false };
    if (!TOKEN_RE.test(raw)) return { user: null, tokenHash: null, stale: true };
    const tokenHash = hashToken(raw);
    const session = store.getSession(tokenHash);
    const user = session ? store.getUser(session.userId) : undefined;
    if (!session || !user || !(session.expiresAt > Date.now())) {
      if (session) {
        store.deleteSession(tokenHash);
        store.save().catch(() => {}); // failure is logged by the store
      }
      return { user: null, tokenHash: null, stale: true };
    }
    return { user, tokenHash, stale: false };
  }

  function requireUser(req) {
    const { user } = getSession(req);
    if (!user) throw new HttpError(401, 'auth-required', 'Please log in first.');
    return user;
  }

  function startSession(user) {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    store.addSession({
      tokenHash: hashToken(token),
      userId: user.id,
      createdAt: new Date(now).toISOString(),
      expiresAt: now + SESSION_MAX_AGE * 1000,
    });
    store.trimSessions(user.id, MAX_SESSIONS_PER_USER);
    return token;
  }

  function checkRateLimit(ctx) {
    const verdict = limiter.hit(ipKey(ctx.ip));
    if (!verdict.allowed) {
      throw new HttpError(429, 'rate-limited', 'Too many attempts. Please wait a few minutes and try again.', {
        headers: { 'Retry-After': String(verdict.retryAfter) },
      });
    }
  }

  const emailTaken = () => new HttpError(409, 'email-taken', 'An account with this email already exists.');

  async function signup(ctx) {
    checkRateLimit(ctx);
    const body = await ctx.json(AUTH_BODY_LIMIT);
    const email = normalizeEmail(body.email);
    if (!isValidEmail(email)) throw new HttpError(400, 'invalid-email', 'Please enter a valid email address.');
    const { password } = body;
    if (typeof password !== 'string' || [...password].length < MIN_PASSWORD_LENGTH) {
      throw new HttpError(400, 'weak-password', `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
    }
    if (password.length > MAX_PASSWORD_LENGTH) {
      throw new HttpError(400, 'weak-password', `Password must be at most ${MAX_PASSWORD_LENGTH} characters long.`);
    }
    const displayName = cleanDisplayName(body.displayName, email);
    if (store.findUserByEmail(email)) throw emailTaken();

    const passwordHash = await hashPassword(password);
    if (store.findUserByEmail(email)) throw emailTaken(); // a concurrent signup won the race

    const user = store.addUser({ email, displayName, passwordHash });
    const previous = getSession(ctx.req); // the browser's old session is replaced by the new cookie
    if (previous.tokenHash) store.deleteSession(previous.tokenHash);
    const token = startSession(user);
    try {
      await store.save();
    } catch (err) {
      store.removeUser(user.id);
      throw err;
    }
    sendJson(ctx.res, 201, { user: publicUser(user) }, { 'Set-Cookie': sessionCookie(ctx.req, token) });
  }

  async function login(ctx) {
    checkRateLimit(ctx);
    const body = await ctx.json(AUTH_BODY_LIMIT);
    const email = normalizeEmail(body.email);
    const password =
      typeof body.password === 'string' && body.password.length <= MAX_PASSWORD_LENGTH ? body.password : null;
    const user = email ? store.findUserByEmail(email) : undefined;

    let ok = false;
    if (user && password !== null) ok = await verifyPassword(password, user.passwordHash);
    else await verifyPassword(password ?? '', await dummyHash);
    if (!ok) throw new HttpError(401, 'invalid-credentials', 'Email or password is incorrect.');

    const previous = getSession(ctx.req);
    if (previous.tokenHash) store.deleteSession(previous.tokenHash);
    const token = startSession(user);
    await store.save();
    sendJson(ctx.res, 200, { user: publicUser(user) }, { 'Set-Cookie': sessionCookie(ctx.req, token) });
  }

  async function logout(ctx) {
    const { tokenHash } = getSession(ctx.req);
    if (tokenHash) {
      store.deleteSession(tokenHash);
      await store.save();
    }
    sendNoContent(ctx.res, { 'Set-Cookie': clearedCookie(ctx.req) });
  }

  function me(ctx) {
    const { user, stale } = getSession(ctx.req);
    const headers = stale ? { 'Set-Cookie': clearedCookie(ctx.req) } : {};
    sendJson(ctx.res, 200, { user: user ? publicUser(user) : null }, headers);
  }

  return { signup, login, logout, me, requireUser, getSession };
}
