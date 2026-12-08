// AI routes: GET /api/ai/status, POST /api/ai/analyze-image, POST /api/ai/stylist.
//
// Order of checks for the POST routes: provider configured (503 no-provider) -> per-IP rate limit
// (429 rate-limited, 20 / 10 min shared by both routes) -> body size + validation -> upstream call with a
// timeout (504 ai-timeout) -> output sanitizing (unknown ids are dropped; failures are 502 ai-failed).
import { HttpError, ipKey, sendJson } from '../http.js';
import { PROVIDER_IMAGE_TYPES, parseImageDataUrl } from './image.js';
import {
  ANALYZE_SCHEMA,
  STYLIST_SCHEMA,
  buildAnalyzePrompt,
  buildStylistPrompt,
  parseModelJson,
  parseOptions,
  parseStylistInput,
  sanitizeAnalysis,
  sanitizeStylist,
} from './prompts.js';
import { geminiGenerate } from './gemini.js';
import { openaiGenerate } from './openai.js';

const ANALYZE_BODY_LIMIT = 8 * 1024 * 1024;
const STYLIST_BODY_LIMIT = 64 * 1024;

/** AI_PROVIDER wins when that provider has a key; otherwise Gemini, then OpenAI. */
export function resolveProviders(aiConfig) {
  const providers = { gemini: Boolean(aiConfig.gemini.apiKey), openai: Boolean(aiConfig.openai.apiKey) };
  let active = null;
  if (aiConfig.preferred && providers[aiConfig.preferred]) active = aiConfig.preferred;
  else if (providers.gemini) active = 'gemini';
  else if (providers.openai) active = 'openai';
  return { providers, active };
}

export function createAiRoutes({ config, limiter, log = console }) {
  const { providers, active } = resolveProviders(config);
  const generate =
    active === 'gemini'
      ? (request, signal) => geminiGenerate(config.gemini, request, signal, log)
      : (request, signal) => openaiGenerate(config.openai, request, signal, log);

  function status(ctx) {
    sendJson(ctx.res, 200, { providers, active });
  }

  function guard(ctx) {
    if (!active) {
      throw new HttpError(503, 'no-provider', 'No AI provider is configured on this server.');
    }
    const verdict = limiter.hit(ipKey(ctx.ip));
    if (!verdict.allowed) {
      const minutes = Math.ceil(verdict.retryAfter / 60);
      throw new HttpError(
        429,
        'rate-limited',
        `Too many AI requests. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
        { headers: { 'Retry-After': String(verdict.retryAfter) } },
      );
    }
  }

  /** Call the provider with a timeout; also aborts when the browser goes away. Returns parsed JSON. */
  async function callModel(ctx, request) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, config.timeoutMs);
    const onClose = () => {
      if (!ctx.res.writableFinished) controller.abort();
    };
    ctx.res.once('close', onClose);
    try {
      return parseModelJson(await generate(request, controller.signal));
    } catch (err) {
      if (timedOut) throw new HttpError(504, 'ai-timeout', 'The AI took too long to answer. Please try again.');
      if (err instanceof HttpError) throw err;
      if (controller.signal.aborted) throw new HttpError(499, 'client-closed', 'The request was cancelled.');
      log.warn(`[ai] ${active} request failed: ${err?.cause?.code ?? err?.message ?? err}`);
      throw new HttpError(502, 'ai-failed', 'Could not reach the AI service. Please try again.');
    } finally {
      clearTimeout(timer);
      ctx.res.off('close', onClose);
    }
  }

  async function analyzeImage(ctx) {
    guard(ctx);
    const body = await ctx.json(ANALYZE_BODY_LIMIT);
    const image = parseImageDataUrl(body.image, PROVIDER_IMAGE_TYPES[active]);
    const options = {
      hairstyles: parseOptions(body.hairstyles, 'hairstyles'),
      colors: parseOptions(body.colors, 'colors'),
    };
    const raw = await callModel(ctx, {
      ...buildAnalyzePrompt(options),
      image,
      schema: ANALYZE_SCHEMA,
      schemaName: 'hair_analysis',
    });
    sendJson(ctx.res, 200, { provider: active, ...sanitizeAnalysis(raw, options) });
  }

  async function stylist(ctx) {
    guard(ctx);
    const body = await ctx.json(STYLIST_BODY_LIMIT);
    const input = parseStylistInput(body);
    const raw = await callModel(ctx, {
      ...buildStylistPrompt(input),
      image: null,
      schema: STYLIST_SCHEMA,
      schemaName: 'stylist_note',
    });
    sendJson(ctx.res, 200, { provider: active, text: sanitizeStylist(raw) });
  }

  return { providers, active, status, analyzeImage, stylist };
}
