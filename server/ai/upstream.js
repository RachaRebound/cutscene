// HTTP plumbing shared by the AI provider clients (global fetch, no SDKs).
import { HttpError } from '../http.js';

/** POST JSON; resolves for every HTTP status (only network errors / aborts throw). */
export async function postJson(url, headers, body, signal) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify(body),
    signal,
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: response.status, ok: response.ok, json, text };
}

/** The provider's error message (both APIs use `{ error: { message } }`), shortened for logs. */
export function upstreamMessage(res) {
  const error = res.json?.error;
  const message = typeof error === 'string' ? error : error?.message;
  return String(message || res.text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
}

/** Log the upstream details server-side; the client only gets a generic 502 `ai-failed`. */
export function upstreamFailure(provider, res, log) {
  log.warn(`[ai] ${provider} answered HTTP ${res.status}: ${upstreamMessage(res) || '(no details)'}`);
  if (res.status === 429) {
    return new HttpError(502, 'ai-failed', 'The AI service is busy right now. Please try again in a minute.');
  }
  if (res.status === 401 || res.status === 403) {
    return new HttpError(502, 'ai-failed', 'The AI service rejected the server configuration.');
  }
  return new HttpError(502, 'ai-failed', 'The AI service could not answer. Please try again.');
}
