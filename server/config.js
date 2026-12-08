// Turns environment variables into one frozen config object.
import path from 'node:path';

// Default AI models (overridable with GEMINI_MODEL / OPENAI_MODEL).
// Looked up in December 2026 in the official docs via Context7:
// - Gemini: https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite
//   "gemini-3.5-flash-lite" is GA since July 2026 and documented as "the fastest, lowest-cost 3.5 model";
//   inputs: text, image, video, audio, PDF; structured outputs supported. Google's deprecations page
//   recommends "3.5 Flash-Lite or 3.8 Flash" for new projects (3.8 Flash = smarter but pricier).
// - OpenAI: https://developers.openai.com/api/docs/models/gpt-6.1-terra
//   "gpt-6.1-terra" (released Oct 26 2026) is "a fast, efficient model for visual reasoning ... and clear,
//   natural writing" (e.g. "match product photos to catalog entries"). The reasoning guide suggests it for
//   lower cost than gpt-6.2-astra, and gpt-6-luna for the very lowest cost/latency (text + image input too).
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_OPENAI_MODEL = 'gpt-6.1-terra';

export function loadConfig(env, rootDir) {
  const get = (key) => (typeof env[key] === 'string' ? env[key].trim() : '');
  const int = (key, fallback, min, max) => {
    const raw = get(key);
    if (!/^\d+$/.test(raw)) return fallback;
    const n = Number(raw);
    return n >= min && n <= max ? n : fallback;
  };
  const bool = (key) => /^(1|true|yes|on)$/i.test(get(key));
  const dir = (key, fallback) => path.resolve(rootDir, get(key) || fallback);
  const baseUrl = (key, fallback) => (get(key) || fallback).replace(/\/+$/, '');

  const provider = get('AI_PROVIDER').toLowerCase();

  return Object.freeze({
    rootDir,
    port: int('PORT', 3000, 0, 65535),
    // Loopback only by default (no firewall prompt, not reachable from the network).
    // HOST=0.0.0.0 makes the site reachable from other devices on the LAN.
    host: get('HOST') || '127.0.0.1',
    publicDir: dir('PUBLIC_DIR', 'public'),
    storageDir: dir('STORAGE_DIR', 'storage'),
    isProduction: get('NODE_ENV').toLowerCase() === 'production',
    trustProxy: bool('TRUST_PROXY'),
    allowedOrigins: Object.freeze(
      get('ALLOWED_ORIGINS')
        .split(',')
        .map((origin) => origin.trim().replace(/\/+$/, ''))
        .filter(Boolean),
    ),
    ai: Object.freeze({
      requestedProvider: provider || null,
      preferred: provider === 'gemini' || provider === 'openai' ? provider : null,
      timeoutMs: int('AI_TIMEOUT_MS', 30_000, 100, 600_000),
      gemini: Object.freeze({
        apiKey: get('GEMINI_API_KEY'),
        model: get('GEMINI_MODEL').replace(/^models\//, '') || DEFAULT_GEMINI_MODEL,
        baseUrl: baseUrl('GEMINI_BASE_URL', 'https://generativelanguage.googleapis.com/v1beta'),
      }),
      openai: Object.freeze({
        apiKey: get('OPENAI_API_KEY'),
        model: get('OPENAI_MODEL') || DEFAULT_OPENAI_MODEL,
        baseUrl: baseUrl('OPENAI_BASE_URL', 'https://api.openai.com/v1'),
      }),
    }),
  });
}
