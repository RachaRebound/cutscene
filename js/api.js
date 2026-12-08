// Client for the optional server (docs/API.md). Every call degrades gracefully when the site is
// served statically: health() resolves to null and the UI hides server-only features.

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message || code || `HTTP ${status}`);
    this.status = status;
    this.code = code || 'http-' + status;
  }
}

async function call(path, { method = 'GET', body, timeout = 45000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  let res;
  try {
    res = await fetch('/api' + path, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
  } catch (e) {
    throw new ApiError(0, e.name === 'AbortError' ? 'timeout' : 'offline', e.name === 'AbortError' ? 'The request took too long.' : 'Could not reach the server.');
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 204) return null;
  let json = null;
  try { json = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) throw new ApiError(res.status, json?.error, json?.message);
  return json;
}

let healthPromise = null;
/** Server info, or null if there is no API (static hosting / file://). */
export function health() {
  if (!healthPromise) {
    healthPromise = location.protocol.startsWith('http')
      ? call('/health', { timeout: 6000 }).then((j) => (j && j.ok ? j : null)).catch(() => null)
      : Promise.resolve(null);
  }
  return healthPromise;
}

export const auth = {
  me: () => call('/auth/me').then((j) => j?.user ?? null),
  signup: (email, password, displayName) => call('/auth/signup', { method: 'POST', body: { email, password, ...(displayName ? { displayName } : {}) } }).then((j) => j.user),
  login: (email, password) => call('/auth/login', { method: 'POST', body: { email, password } }).then((j) => j.user),
  logout: () => call('/auth/logout', { method: 'POST' }),
};

export const results = {
  list: () => call('/results').then((j) => j?.results || []),
  get: (id) => call('/results/' + encodeURIComponent(id)).then((j) => j.result),
  save: (title, profile, result) => call('/results', { method: 'POST', body: { title, profile, result } }),
  remove: (id) => call('/results/' + encodeURIComponent(id), { method: 'DELETE' }),
};

export const ai = {
  status: () => call('/ai/status', { timeout: 6000 }).catch(() => ({ providers: {}, active: null })),
  analyzeImage: (image, hairstyles, colors) => call('/ai/analyze-image', { method: 'POST', body: { image, hairstyles, colors }, timeout: 40000 }),
  stylist: (profile, picks) => call('/ai/stylist', { method: 'POST', body: { profile, picks }, timeout: 40000 }),
};

/** Plain-language message for an API error, for toasts and forms. */
export function errorText(e) {
  const map = {
    'invalid-email': 'That email address does not look right.',
    'weak-password': 'Use at least 8 characters for your password.',
    'invalid-name': 'Use a shorter display name.',
    'email-taken': 'An account with this email already exists. Sign in instead.',
    'invalid-credentials': 'Email or password is incorrect.',
    'auth-required': 'Sign in to do that.',
    'limit-reached': 'You have 100 saved reports, the maximum. Delete one to save another.',
    'rate-limited': 'Too many tries in a short time. Wait a few minutes and try again.',
    'no-provider': 'No online AI is set up on this server.',
    'ai-timeout': 'The AI took too long to answer.',
    'ai-failed': 'The AI service returned an error.',
    'payload-too-large': 'That picture is too large. Use one under 8 MB.',
    offline: 'Could not reach the server. Check your connection.',
    timeout: 'The request took too long. Try again.',
  };
  return map[e?.code] || e?.message || 'Something went wrong.';
}
