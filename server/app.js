// Wires everything together: security headers, API router (docs/API.md) and the static site.
import http from 'node:http';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { HttpError, clientIp, forwardedHeader, readJson, sendError, sendJson, sendText } from './http.js';
import { applySecurityHeaders } from './security.js';
import { createStaticHandler } from './static.js';
import { Store } from './store.js';
import { RateLimiter } from './rate-limit.js';
import { createAuth } from './auth.js';
import { createResultsRoutes } from './results.js';
import { createAiRoutes } from './ai/index.js';

const TEN_MINUTES = 10 * 60 * 1000;
const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function readVersion(rootDir) {
  try {
    return JSON.parse(readFileSync(path.join(rootDir, 'package.json'), 'utf8')).version || '1.0.0';
  } catch {
    return '1.0.0';
  }
}

/**
 * CSRF guard for state-changing API calls: browsers send Origin on cross-origin (and same-origin) POSTs.
 * Requests without Origin (curl, server-to-server) are allowed; the SameSite=Lax cookie still applies.
 */
function originAllowed(req, config) {
  const { origin } = req.headers;
  if (origin === undefined) return true;
  if (config.allowedOrigins.includes(origin)) return true;
  let originHost;
  try {
    originHost = new URL(origin).host; // throws for "null" (sandboxed iframes, file://)
  } catch {
    return false;
  }
  const host = forwardedHeader(req, 'x-forwarded-host', config.trustProxy) || req.headers.host || '';
  return originHost.toLowerCase() === host.toLowerCase();
}

export async function createApp(config, { log = console } = {}) {
  const version = readVersion(config.rootDir);
  const store = new Store(config.storageDir, { log });
  await store.init();

  const limiters = {
    auth: new RateLimiter({ limit: 30, windowMs: TEN_MINUTES }), // signup + login attempts per IP
    ai: new RateLimiter({ limit: 20, windowMs: TEN_MINUTES }), // analyze-image + stylist per IP
  };
  const auth = createAuth({ store, config, limiter: limiters.auth });
  const results = createResultsRoutes({ store, auth });
  const ai = createAiRoutes({ config: config.ai, limiter: limiters.ai, log });
  const serveStatic = createStaticHandler({ publicDir: config.publicDir, log });

  const health = (ctx) => sendJson(ctx.res, 200, { ok: true, version, ai: ai.providers });

  const routes = [
    { method: 'GET', path: '/api/health', handler: health },
    { method: 'POST', path: '/api/auth/signup', handler: auth.signup },
    { method: 'POST', path: '/api/auth/login', handler: auth.login },
    { method: 'POST', path: '/api/auth/logout', handler: auth.logout },
    { method: 'GET', path: '/api/auth/me', handler: auth.me },
    { method: 'GET', path: '/api/results', handler: results.list },
    { method: 'POST', path: '/api/results', handler: results.create },
    { method: 'GET', pattern: /^\/api\/results\/([^/]+)$/, handler: results.get },
    { method: 'DELETE', pattern: /^\/api\/results\/([^/]+)$/, handler: results.remove },
    { method: 'GET', path: '/api/ai/status', handler: ai.status },
    { method: 'POST', path: '/api/ai/analyze-image', handler: ai.analyzeImage },
    { method: 'POST', path: '/api/ai/stylist', handler: ai.stylist },
  ];

  async function handleApi(req, res, url) {
    const pathname = url.pathname.length > 1 && url.pathname.endsWith('/') ? url.pathname.slice(0, -1) : url.pathname;
    const method = req.method === 'HEAD' ? 'GET' : req.method;
    const matches = [];
    for (const route of routes) {
      if (route.path !== undefined) {
        if (route.path === pathname) matches.push({ route, params: [] });
      } else {
        const match = route.pattern.exec(pathname);
        if (match) matches.push({ route, params: match.slice(1) });
      }
    }
    if (matches.length === 0) throw new HttpError(404, 'not-found', 'Unknown API endpoint.');

    const match = matches.find((candidate) => candidate.route.method === method);
    if (!match) {
      const allowed = [...new Set(matches.flatMap((m) => (m.route.method === 'GET' ? ['GET', 'HEAD'] : [m.route.method])))];
      throw new HttpError(405, 'method-not-allowed', `This endpoint supports ${allowed.join(', ')}.`, {
        headers: { Allow: allowed.join(', ') },
      });
    }
    if (UNSAFE_METHODS.has(method) && !originAllowed(req, config)) {
      throw new HttpError(403, 'forbidden-origin', 'Cross-site requests are not allowed.');
    }

    await match.route.handler({
      req,
      res,
      url,
      params: match.params,
      ip: clientIp(req, config.trustProxy),
      json: (limit) => readJson(req, limit),
    });
  }

  async function handler(req, res) {
    applySecurityHeaders(res);
    let url;
    try {
      url = new URL(req.url || '/', 'http://localhost');
    } catch {
      sendText(res, 400, 'Bad Request');
      return;
    }
    const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
    try {
      if (isApi) await handleApi(req, res, url);
      else await serveStatic(req, res, url);
    } catch (err) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      if (err instanceof HttpError) {
        const headers = { ...err.headers };
        if (err.closeConnection) headers.Connection = 'close';
        if (isApi) sendError(res, err.status, err.code, err.message, headers);
        else sendText(res, err.status, err.message, headers);
        return;
      }
      log.error(`[server] ${req.method} ${url.pathname} failed:`, err);
      if (isApi) sendError(res, 500, 'internal-error', 'Something went wrong on our side. Please try again.');
      else sendText(res, 500, 'Internal Server Error');
    }
  }

  const sessionCleanup = setInterval(() => {
    if (store.pruneSessions() > 0) store.save().catch(() => {}); // failures are logged by the store
  }, 60 * 60 * 1000);
  sessionCleanup.unref();

  async function close() {
    clearInterval(sessionCleanup);
    limiters.auth.stop();
    limiters.ai.stop();
    await store.flush();
  }

  return { handler, close, store, ai, version };
}

export async function startServer(config, options = {}) {
  const app = await createApp(config, options);
  const server = http.createServer(app.handler);
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(config.port, config.host, () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (err) {
    await app.close();
    throw err;
  }
  return { server, app };
}
