// Integration tests for server.js (run with `node --test` or `npm test`).
// Every suite starts the real server (`node server.js`) on a random port with a temporary STORAGE_DIR.
// AI providers are replaced by a local mock upstream via GEMINI_BASE_URL / OPENAI_BASE_URL.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { loadEnvFile, parseEnv } from '../server/env.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER_ENTRY = path.join(ROOT, 'server.js');

const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const PNG_DATA_URL = `data:image/png;base64,${PNG_BASE64}`;
const HAIRSTYLES = [
  { id: 'wolf-cut', name: 'Wolf Cut' },
  { id: 'shag', name: 'Shag Cut' },
  { id: 'mullet', name: 'Modern Mullet' },
];
const COLORS = [
  { id: 'silver', name: 'Silver' },
  { id: 'ash-blonde', name: 'Ash Blonde' },
];

// ---- helpers -----------------------------------------------------------------------------------------

const tempDirs = [];
function makeTempDir(label) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `cutscene-${label}-`));
  tempDirs.push(dir);
  return dir;
}
after(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

// Each Client gets its own X-Forwarded-For address (the test servers run with TRUST_PROXY=1), so the
// per-IP rate limits of one test never affect another.
let ipCounter = 0;
const nextIp = () => `198.51.100.${++ipCounter}`;

/** A site in a temp dir, plus a secret file next to (outside of) its public dir. */
function createFixtureSite() {
  const base = makeTempDir('site');
  const publicDir = path.join(base, 'public');
  fs.mkdirSync(path.join(publicDir, 'data'), { recursive: true });
  fs.mkdirSync(path.join(publicDir, 'nested'), { recursive: true });
  fs.writeFileSync(path.join(publicDir, 'index.html'), '<!doctype html><html><head><title>Fixture</title></head><body>FIXTURE-INDEX</body></html>\n');
  fs.writeFileSync(path.join(publicDir, 'styles.css'), 'body { color: hotpink; }\n'.repeat(100));
  fs.writeFileSync(path.join(publicDir, 'app.js'), 'export const fixture = true;\n');
  fs.writeFileSync(path.join(publicDir, 'data', 'items.json'), JSON.stringify([{ id: 'wolf-cut' }]));
  fs.writeFileSync(path.join(publicDir, 'nested', 'index.html'), '<!doctype html><p>NESTED-INDEX</p>\n');
  fs.writeFileSync(path.join(publicDir, 'song.mp3'), Buffer.alloc(4096, 7));
  fs.writeFileSync(path.join(publicDir, '.env'), 'SECRET=dotfile-secret\n');
  fs.writeFileSync(path.join(base, 'secret.txt'), 'TOP-SECRET-OUTSIDE-PUBLIC\n');
  return { base, publicDir };
}

// Neutralize anything from the developer's shell or .env file.
const BASE_ENV = {
  PORT: '0',
  HOST: '127.0.0.1',
  NODE_ENV: 'test',
  TRUST_PROXY: '1',
  PUBLIC_DIR: '',
  GEMINI_API_KEY: '',
  GEMINI_MODEL: '',
  GEMINI_BASE_URL: '',
  OPENAI_API_KEY: '',
  OPENAI_MODEL: '',
  OPENAI_BASE_URL: '',
  AI_PROVIDER: '',
  AI_TIMEOUT_MS: '',
  ALLOWED_ORIGINS: '',
};

async function startServer({ env = {}, storageDir = makeTempDir('storage'), args = [SERVER_ENTRY], stdin = false } = {}) {
  const child = spawn(process.execPath, args, {
    cwd: ROOT,
    env: { ...process.env, ...BASE_ENV, STORAGE_DIR: storageDir, ENV_FILE: path.join(storageDir, 'no-such.env'), ...env },
    stdio: [stdin ? 'pipe' : 'ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));

  const base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => fail(new Error(`server did not start in time:\n${output}`)), 15_000);
    function cleanup() {
      clearTimeout(timer);
      child.stdout.off('data', onData);
      child.off('exit', onExit);
    }
    function fail(err) {
      cleanup();
      child.kill();
      reject(err);
    }
    function onData() {
      const match = /http:\/\/(?:localhost|127\.0\.0\.1):(\d+)/.exec(output);
      if (match) {
        cleanup();
        resolve(`http://127.0.0.1:${match[1]}`);
      }
    }
    function onExit(code) {
      fail(new Error(`server exited early (code ${code}):\n${output}`));
    }
    child.stdout.on('data', onData);
    child.once('exit', onExit);
  });

  return {
    base,
    child,
    storageDir,
    output: () => output,
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    },
  };
}

/** fetch() wrapper with a cookie jar for the `sid` cookie. */
class Client {
  constructor(base, ip = nextIp()) {
    this.base = base;
    this.ip = ip;
    this.cookie = null;
  }

  async request(method, pathname, { body, headers = {} } = {}) {
    const init = { method, headers: { 'x-forwarded-for': this.ip, ...headers } };
    if (this.cookie) init.headers.cookie = this.cookie;
    if (body !== undefined) {
      init.body = typeof body === 'string' ? body : JSON.stringify(body);
      init.headers['content-type'] ??= 'application/json';
    }
    const res = await fetch(this.base + pathname, init);
    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = undefined;
    }
    const setCookie = res.headers.getSetCookie().find((cookie) => cookie.startsWith('sid='));
    if (setCookie) {
      const pair = setCookie.split(';')[0];
      this.cookie = pair === 'sid=' ? null : pair;
    }
    return { status: res.status, headers: res.headers, text, json, setCookie };
  }

  get(pathname, options) {
    return this.request('GET', pathname, options);
  }

  post(pathname, body, options = {}) {
    return this.request('POST', pathname, { ...options, body });
  }

  delete(pathname, options) {
    return this.request('DELETE', pathname, options);
  }
}

/** Raw HTTP request: the path is sent exactly as given (fetch would normalize "..", "\" etc.). */
function rawRequest(base, rawPath, { method = 'GET', headers = {} } = {}) {
  const { hostname, port } = new URL(base);
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname, port, path: rawPath, method, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const raw = Buffer.concat(chunks);
        resolve({ status: res.statusCode, headers: res.headers, raw, body: raw.toString('utf8') });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

// ---- mock AI upstream (speaks just enough Gemini generateContent and OpenAI Responses) -------------------

const ANALYZE_REPLY = {
  subject: 'anime character',
  isAnime: true,
  description: 'A **layered** silver wolf cut with a soft curtain fringe.',
  length: 'medium',
  texture: 'wavy',
  presentation: 'unisex',
  hairstyles: [
    { id: 'wolf-cut', confidence: 0.9 },
    { id: 'made-up-style', confidence: 0.99 }, // not in the request: must be dropped
    { id: 'Shag Cut', confidence: 1.7 }, // a name instead of an id + out of range: mapped to "shag", clamped
    { id: 'wolf-cut', confidence: 0.2 }, // duplicate: dropped
    { id: 'mullet', confidence: 0.4 },
  ],
  hairColors: [
    { id: 'silver', confidence: 0.8 },
    { id: 'galaxy-unicorn', confidence: 0.6 },
    { id: 'ash-blonde', confidence: -3 },
  ],
};

const STYLIST_REPLY = {
  paragraphs: [
    '**Hey you!** The Wolf Cut frames your face beautifully.',
    '# Silver suits your cool undertone.',
    '- Streetwear keeps it relaxed.',
    'A fourth paragraph that should be dropped.',
  ],
};

async function startMockAi() {
  const state = { mode: 'ok', delayMs: 0, requests: [] };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    let body = null;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      body = null;
    }
    state.requests.push({ method: req.method, url: req.url, headers: req.headers, body });
    const send = (status, payload) => {
      if (res.destroyed || res.writableEnded) return;
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(payload));
    };
    const isGemini = req.url.includes(':generateContent');

    if (state.mode === 'slow') {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, state.delayMs);
        res.once('close', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    if (state.mode === 'error') return send(500, { error: { message: 'mock upstream exploded' } });
    if (state.mode === 'legacy-only' && isGemini && body?.generationConfig?.responseFormat) {
      return send(400, {
        error: {
          code: 400,
          status: 'INVALID_ARGUMENT',
          message: 'Invalid JSON payload received. Unknown name "responseFormat" at \'generation_config\': Cannot find field.',
        },
      });
    }
    if (state.mode === 'no-reasoning' && !isGemini && body?.reasoning) {
      return send(400, {
        error: {
          message: "Unsupported parameter: 'reasoning.effort' is not supported with this model.",
          type: 'invalid_request_error',
          param: 'reasoning.effort',
          code: 'unsupported_parameter',
        },
      });
    }

    const wantsStylist = JSON.stringify(body ?? {}).includes('"paragraphs"');
    const text =
      state.mode === 'garbage' ? 'Sorry, no JSON today.' : JSON.stringify(wantsStylist ? STYLIST_REPLY : ANALYZE_REPLY);
    if (isGemini) {
      return send(200, { candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }] });
    }
    return send(200, {
      id: 'resp_mock',
      object: 'response',
      status: 'completed',
      output: [
        { type: 'reasoning', id: 'rs_mock', summary: [] },
        {
          type: 'message',
          id: 'msg_mock',
          role: 'assistant',
          status: 'completed',
          content: [{ type: 'output_text', text, annotations: [] }],
        },
      ],
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    state,
    url: `http://127.0.0.1:${server.address().port}`,
    reset() {
      state.mode = 'ok';
      state.delayMs = 0;
      state.requests.length = 0;
    },
    close() {
      return new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      });
    },
  };
}

// ---- tests -------------------------------------------------------------------------------------------

describe('.env parser', () => {
  it('ignores comments and blank lines, understands quotes and inline comments', () => {
    const source = [
      '# a comment',
      '',
      'PORT=3000',
      'GEMINI_MODEL=            # optional override',
      'export NAME="Cut \\"Scene\\"\\nline2"',
      "SINGLE='a # not a comment'",
      'HASH=abc#def',
      'SPACED =  value with spaces   ',
      '  INDENTED=yes',
      'not a valid line',
    ].join('\r\n');
    assert.deepEqual(parseEnv(source), {
      PORT: '3000',
      GEMINI_MODEL: '',
      NAME: 'Cut "Scene"\nline2',
      SINGLE: 'a # not a comment',
      HASH: 'abc#def',
      SPACED: 'value with spaces',
      INDENTED: 'yes',
    });
  });

  it('never overrides variables that already exist', () => {
    const file = path.join(makeTempDir('env'), '.env');
    fs.writeFileSync(file, 'A=from-file\nB=from-file\nC=from-file\n');
    const env = { A: 'from-env', B: '' };
    const result = loadEnvFile(file, env);
    assert.deepEqual(env, { A: 'from-env', B: '', C: 'from-file' });
    assert.deepEqual(result, { loaded: true, keys: ['C'] });
    assert.equal(loadEnvFile(`${file}.missing`, {}).loaded, false);
  });
});

describe('server without AI keys', () => {
  // Use the real public/ once the front-end exists, a temporary fixture site until then.
  const usesRealPublic = fs.existsSync(path.join(ROOT, 'public', 'index.html'));
  let srv;

  before(async () => {
    srv = await startServer({ env: usesRealPublic ? {} : { PUBLIC_DIR: createFixtureSite().publicDir } });
  });
  after(async () => {
    await srv?.stop();
  });

  it('GET /api/health', async () => {
    const res = await new Client(srv.base).get('/api/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { ok: true, version: '1.0.0', ai: { gemini: false, openai: false } });
    assert.equal(res.headers.get('cache-control'), 'no-store');
  });

  it('serves index.html at / with the security headers and CSP', async () => {
    const res = await fetch(`${srv.base}/`);
    const body = await res.text();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.equal(res.headers.get('cache-control'), 'no-cache');
    assert.match(body, /<!doctype html|<html/i);
    if (!usesRealPublic) assert.match(body, /FIXTURE-INDEX/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
    const csp = res.headers.get('content-security-policy');
    for (const part of [
      "default-src 'self'",
      "img-src 'self' data: blob: https://s4.anilist.co https://upload.wikimedia.org https://images-ng.pixai.art https://m.media-amazon.com https://*.aliexpress-media.com",
      "script-src 'self' https://cdn.jsdelivr.net 'wasm-unsafe-eval'",
      "connect-src 'self' https://cdn.jsdelivr.net https://huggingface.co https://*.huggingface.co https://*.hf.co https://storage.googleapis.com",
      "font-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://fonts.gstatic.com",
      "worker-src 'self' blob:",
      "media-src 'self'",
    ]) {
      assert.ok(csp.includes(part), `CSP is missing: ${part}`);
    }
  });

  it('falls back to index.html for unknown paths without an extension (SPA)', async () => {
    for (const route of ['/__spa-test-route', '/__spa-test/deep/route/', '/__spa-test/v1.2/page']) {
      // Compare with "/" fetched right after; retried because teammates may be editing public/index.html.
      let res;
      let body;
      let index;
      for (let attempt = 0; attempt < 3; attempt++) {
        res = await fetch(srv.base + route);
        body = await res.text();
        index = await (await fetch(`${srv.base}/`)).text();
        if (body === index) break;
      }
      assert.equal(res.status, 200, route);
      assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8', route);
      assert.equal(body, index, route);
    }
    const missingFile = await fetch(`${srv.base}/__definitely-missing.png`);
    assert.equal(missingFile.status, 404);
    await missingFile.arrayBuffer();
    const missingApi = await new Client(srv.base).get('/api/definitely-missing');
    assert.equal(missingApi.status, 404);
    assert.equal(missingApi.json.error, 'not-found');
  });

  it('blocks path traversal', async () => {
    const attempts = [
      '/../package.json',
      '/..%2fpackage.json',
      '/..%2f..%2fpackage.json',
      '/%2e%2e%2fpackage.json',
      '/%2e%2e/%2e%2e/package.json',
      '/..%5cpackage.json',
      '/..%5c..%5cserver.js',
      '/css/..%2f..%2fpackage.json',
      '/..\\package.json',
      '/.%2e/server.js',
      '/%252e%252e%252fpackage.json',
      '/....//package.json',
      '/%c0%ae%c0%ae/package.json',
      '/index.html%00.png',
    ];
    for (const attempt of attempts) {
      const res = await rawRequest(srv.base, attempt);
      assert.ok([400, 404].includes(res.status), `${attempt} -> ${res.status}`);
      assert.ok(!res.body.includes('"cutscene-hair"'), `${attempt} leaked package.json`);
      assert.ok(!res.body.includes('loadEnvFile'), `${attempt} leaked server.js`);
    }
  });

  it('signup, me, logout and login', async () => {
    const client = new Client(srv.base);
    const signup = await client.post('/api/auth/signup', {
      email: '  Alice@Example.COM ',
      password: 'correct horse battery',
      displayName: 'Alice',
    });
    assert.equal(signup.status, 201);
    assert.deepEqual(Object.keys(signup.json.user).sort(), ['createdAt', 'displayName', 'email', 'id']);
    assert.equal(signup.json.user.email, 'alice@example.com');
    assert.equal(signup.json.user.displayName, 'Alice');
    assert.ok(!Number.isNaN(Date.parse(signup.json.user.createdAt)));
    assert.match(signup.setCookie, /^sid=[A-Za-z0-9_-]{43}; HttpOnly; SameSite=Lax; Path=\/; Max-Age=2592000$/);
    assert.ok(!/scrypt|passwordhash|salt/i.test(signup.text), 'no password material in responses');

    const me = await client.get('/api/auth/me');
    assert.equal(me.status, 200);
    assert.deepEqual(me.json, { user: signup.json.user });
    assert.deepEqual((await new Client(srv.base).get('/api/auth/me')).json, { user: null });

    const oldCookie = client.cookie;
    const logout = await client.post('/api/auth/logout');
    assert.equal(logout.status, 204);
    assert.equal(logout.text, '');
    assert.match(logout.setCookie, /^sid=; HttpOnly; SameSite=Lax; Path=\/; Max-Age=0/);
    assert.equal(client.cookie, null);

    const stale = await new Client(srv.base).get('/api/auth/me', { headers: { cookie: oldCookie } });
    assert.deepEqual(stale.json, { user: null }, 'the old session is gone');
    assert.match(stale.setCookie, /Max-Age=0/, 'a stale cookie gets cleared');

    const wrong = await client.post('/api/auth/login', { email: 'alice@example.com', password: 'wrong password!' });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.json.error, 'invalid-credentials');
    assert.equal(wrong.setCookie, undefined);
    const unknown = await client.post('/api/auth/login', { email: 'nobody@example.com', password: 'whatever-123' });
    assert.equal(unknown.status, 401);
    assert.equal(unknown.json.error, 'invalid-credentials');

    const login = await client.post('/api/auth/login', { email: ' ALICE@example.com', password: 'correct horse battery' });
    assert.equal(login.status, 200);
    assert.deepEqual(login.json.user, signup.json.user);
    assert.ok(client.cookie && client.cookie !== oldCookie);
    assert.equal((await client.get('/api/auth/me')).json.user.email, 'alice@example.com');
  });

  it('rejects a duplicate email with 409 email-taken', async () => {
    const first = await new Client(srv.base).post('/api/auth/signup', { email: 'dup@example.com', password: 'password-123' });
    assert.equal(first.status, 201);
    const again = await new Client(srv.base).post('/api/auth/signup', { email: ' DUP@Example.com', password: 'other-password' });
    assert.equal(again.status, 409);
    assert.equal(again.json.error, 'email-taken');
    assert.equal(typeof again.json.message, 'string');
    assert.equal(again.setCookie, undefined);
  });

  it('rejects weak passwords, invalid emails and invalid names with 400', async () => {
    const client = new Client(srv.base);
    const cases = [
      [{ email: 'weak@example.com', password: 'short' }, 'weak-password'],
      [{ email: 'weak@example.com', password: 'seven77' }, 'weak-password'],
      [{ email: 'weak@example.com' }, 'weak-password'],
      [{ email: 'weak@example.com', password: 12345678 }, 'weak-password'],
      [{ email: 'not-an-email', password: 'long enough password' }, 'invalid-email'],
      [{ password: 'long enough password' }, 'invalid-email'],
      [{ email: 'name@example.com', password: 'long enough password', displayName: '<script>' }, 'invalid-name'],
      [{ email: 'name@example.com', password: 'long enough password', displayName: 'x'.repeat(41) }, 'invalid-name'],
      [{ email: 'name@example.com', password: 'long enough password', displayName: 42 }, 'invalid-name'],
    ];
    for (const [body, error] of cases) {
      const res = await client.post('/api/auth/signup', body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal(res.json.error, error, JSON.stringify(body));
      assert.equal(typeof res.json.message, 'string');
    }
    const badJson = await client.post('/api/auth/signup', '{not json');
    assert.equal(badJson.status, 400);
    assert.equal(badJson.json.error, 'invalid-json');

    const ok = await client.post('/api/auth/signup', { email: 'jane.doe@example.com', password: 'eight888' });
    assert.equal(ok.status, 201);
    assert.equal(ok.json.user.displayName, 'jane.doe', 'display name defaults to the email name');
  });

  it('saved results: CRUD scoped to the owner', async () => {
    const anon = new Client(srv.base);
    for (const [method, pathname] of [
      ['GET', '/api/results'],
      ['POST', '/api/results'],
      ['GET', '/api/results/abc'],
      ['DELETE', '/api/results/abc'],
    ]) {
      const res = await anon.request(method, pathname, method === 'POST' ? { body: { profile: {}, result: {} } } : {});
      assert.equal(res.status, 401, `${method} ${pathname}`);
      assert.equal(res.json.error, 'auth-required');
    }

    const alice = new Client(srv.base);
    assert.equal((await alice.post('/api/auth/signup', { email: 'results-alice@example.com', password: 'alice-password' })).status, 201);
    const bob = new Client(srv.base);
    assert.equal((await bob.post('/api/auth/signup', { email: 'results-bob@example.com', password: 'bob-password' })).status, 201);

    const first = await alice.post('/api/results', {
      title: '  Wolf cut era  ',
      profile: { faceShape: 'oval' },
      result: { hairstyles: ['wolf-cut'] },
    });
    assert.equal(first.status, 201);
    assert.deepEqual(Object.keys(first.json).sort(), ['createdAt', 'id']);
    assert.ok(!Number.isNaN(Date.parse(first.json.createdAt)));
    const second = await alice.post('/api/results', { profile: { faceShape: 'heart' }, result: { hairstyles: ['shag'] } });
    assert.equal(second.status, 201);

    const list = await alice.get('/api/results');
    assert.equal(list.status, 200);
    assert.deepEqual(list.json.results.map((r) => r.id), [second.json.id, first.json.id], 'newest first');
    const [newest, oldest] = list.json.results;
    assert.deepEqual(oldest, {
      id: first.json.id,
      title: 'Wolf cut era',
      createdAt: first.json.createdAt,
      profile: { faceShape: 'oval' },
      result: { hairstyles: ['wolf-cut'] },
    });
    assert.ok(typeof newest.title === 'string' && newest.title.length > 0, 'a default title is set');

    const one = await alice.get(`/api/results/${first.json.id}`);
    assert.equal(one.status, 200);
    assert.deepEqual(one.json, { result: oldest });

    // Bob can neither list, read nor delete Alice's results.
    assert.deepEqual((await bob.get('/api/results')).json, { results: [] });
    const peek = await bob.get(`/api/results/${first.json.id}`);
    assert.equal(peek.status, 404);
    assert.equal(peek.json.error, 'not-found');
    assert.equal((await bob.delete(`/api/results/${first.json.id}`)).status, 404);
    assert.equal((await alice.get(`/api/results/${first.json.id}`)).status, 200);

    const removed = await alice.delete(`/api/results/${first.json.id}`);
    assert.equal(removed.status, 204);
    assert.equal(removed.text, '');
    assert.equal((await alice.get(`/api/results/${first.json.id}`)).status, 404);
    assert.equal((await alice.delete(`/api/results/${first.json.id}`)).status, 404);
    assert.deepEqual((await alice.get('/api/results')).json.results.map((r) => r.id), [second.json.id]);

    const invalid = await alice.post('/api/results', { title: 'no result object' });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.json.error, 'invalid-body');
    const tooBig = await alice.post('/api/results', { profile: {}, result: { blob: 'x'.repeat(300 * 1024) } });
    assert.equal(tooBig.status, 413);
    assert.equal(tooBig.json.error, 'payload-too-large');
    assert.equal((await alice.get('/api/results/not%20an%20id')).status, 404);
  });

  it('AI: status reports no provider and the AI endpoints answer 503', async () => {
    const client = new Client(srv.base);
    const status = await client.get('/api/ai/status');
    assert.equal(status.status, 200);
    assert.deepEqual(status.json, { providers: { gemini: false, openai: false }, active: null });
    const analyze = await client.post('/api/ai/analyze-image', { image: PNG_DATA_URL, hairstyles: HAIRSTYLES, colors: COLORS });
    assert.equal(analyze.status, 503);
    assert.equal(analyze.json.error, 'no-provider');
    const stylist = await client.post('/api/ai/stylist', { profile: {}, picks: { hairstyles: ['Wolf Cut'] } });
    assert.equal(stylist.status, 503);
    assert.equal(stylist.json.error, 'no-provider');
  });

  it('rejects cross-site API writes and unsupported methods', async () => {
    const client = new Client(srv.base);
    const evil = await client.post('/api/auth/login', { email: 'a@example.com', password: 'x' }, { headers: { origin: 'https://evil.example' } });
    assert.equal(evil.status, 403);
    assert.equal(evil.json.error, 'forbidden-origin');
    assert.equal((await client.post('/api/auth/logout', undefined, { headers: { origin: 'null' } })).status, 403);
    const sameOrigin = await client.post(
      '/api/auth/login',
      { email: 'nobody@example.com', password: 'whatever-123' },
      { headers: { origin: srv.base } },
    );
    assert.equal(sameOrigin.status, 401);

    const put = await client.request('PUT', '/api/results');
    assert.equal(put.status, 405);
    assert.equal(put.json.error, 'method-not-allowed');
    assert.match(put.headers.get('allow'), /GET/);
    assert.match(put.headers.get('allow'), /POST/);
    const postToPage = await fetch(`${srv.base}/`, { method: 'POST' });
    assert.equal(postToPage.status, 405);
    await postToPage.arrayBuffer();
  });
});

describe('server with Gemini (mock upstream) and a fixture site', () => {
  let mock;
  let srv;
  let site;

  before(async () => {
    mock = await startMockAi();
    site = createFixtureSite();
    srv = await startServer({
      env: {
        PUBLIC_DIR: site.publicDir,
        GEMINI_API_KEY: 'test-gemini-key',
        GEMINI_BASE_URL: `${mock.url}/v1beta`,
        AI_TIMEOUT_MS: '1000',
      },
    });
  });
  after(async () => {
    await srv?.stop();
    await mock?.close();
  });

  it('reports Gemini as the active provider', async () => {
    const client = new Client(srv.base);
    assert.deepEqual((await client.get('/api/ai/status')).json, { providers: { gemini: true, openai: false }, active: 'gemini' });
    assert.deepEqual((await client.get('/api/health')).json.ai, { gemini: true, openai: false });
  });

  it('analyze-image: documented Gemini request shape, only requested ids come back', async () => {
    mock.reset();
    const res = await new Client(srv.base).post('/api/ai/analyze-image', { image: PNG_DATA_URL, hairstyles: HAIRSTYLES, colors: COLORS });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json, {
      provider: 'gemini',
      isAnime: true,
      subject: 'anime character',
      description: 'A layered silver wolf cut with a soft curtain fringe.',
      hairstyles: [
        { id: 'shag', confidence: 1 },
        { id: 'wolf-cut', confidence: 0.9 },
        { id: 'mullet', confidence: 0.4 },
      ],
      hairColors: [
        { id: 'silver', confidence: 0.8 },
        { id: 'ash-blonde', confidence: 0 },
      ],
      length: 'medium',
      texture: 'wavy',
      presentation: 'unisex',
    });

    assert.equal(mock.state.requests.length, 1);
    const { url, headers, body } = mock.state.requests[0];
    assert.equal(url, '/v1beta/models/gemini-3.5-flash-lite:generateContent');
    assert.equal(headers['x-goog-api-key'], 'test-gemini-key');
    const [imagePart, textPart] = body.contents[0].parts;
    assert.deepEqual(imagePart, { inlineData: { mimeType: 'image/png', data: PNG_BASE64 } });
    assert.match(textPart.text, /wolf-cut: Wolf Cut/);
    assert.match(textPart.text, /ash-blonde: Ash Blonde/);
    assert.match(body.systemInstruction.parts[0].text, /Never identify anyone/);
    const format = body.generationConfig.responseFormat.text;
    assert.equal(format.mimeType, 'APPLICATION_JSON');
    assert.equal(format.schema.type, 'object');
    assert.ok(format.schema.properties.hairstyles && format.schema.properties.hairColors);
    assert.equal(body.generationConfig.temperature, undefined, 'no deprecated sampling parameters');
  });

  it('stylist: 2-3 plain-text paragraphs, no images forwarded', async () => {
    mock.reset();
    const res = await new Client(srv.base).post('/api/ai/stylist', {
      profile: { faceShape: 'oval', vibes: ['cool'], selfie: 'data:image/png;base64,AAAA' },
      picks: { hairstyles: ['Wolf Cut'], colors: ['Silver'], fashion: ['Streetwear'], characters: ['Some Character'] },
    });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json, {
      provider: 'gemini',
      text: 'Hey you! The Wolf Cut frames your face beautifully.\n\nSilver suits your cool undertone.\n\nStreetwear keeps it relaxed.',
    });
    const { body } = mock.state.requests[0];
    const prompt = body.contents[0].parts.map((part) => part.text ?? '').join('\n');
    assert.match(prompt, /Hairstyles: Wolf Cut/);
    assert.match(prompt, /Fashion styles: Streetwear/);
    assert.match(prompt, /"faceShape":"oval"/);
    assert.ok(!prompt.includes('base64,AAAA'));
    assert.ok(!body.contents[0].parts.some((part) => part.inlineData));
    assert.ok(body.generationConfig.responseFormat.text.schema.properties.paragraphs);
  });

  it('retries in legacy JSON mode when responseFormat is rejected', async () => {
    mock.reset();
    mock.state.mode = 'legacy-only';
    const res = await new Client(srv.base).post('/api/ai/analyze-image', { image: PNG_DATA_URL, hairstyles: HAIRSTYLES, colors: COLORS });
    assert.equal(res.status, 200, res.text);
    assert.equal(mock.state.requests.length, 2);
    const retry = mock.state.requests[1].body.generationConfig;
    assert.equal(retry.responseFormat, undefined);
    assert.equal(retry.responseMimeType, 'application/json');
    assert.equal(retry.responseJsonSchema.type, 'object');
  });

  it('maps upstream failures to 502 ai-failed and slow answers to 504 ai-timeout', async () => {
    const client = new Client(srv.base);
    mock.reset();
    mock.state.mode = 'error';
    const failed = await client.post('/api/ai/analyze-image', { image: PNG_DATA_URL, hairstyles: HAIRSTYLES, colors: COLORS });
    assert.equal(failed.status, 502);
    assert.equal(failed.json.error, 'ai-failed');
    assert.ok(!failed.text.includes('exploded'), 'upstream details stay in the server log');

    mock.reset();
    mock.state.mode = 'garbage';
    const garbage = await client.post('/api/ai/stylist', { picks: { hairstyles: ['Wolf Cut'] } });
    assert.equal(garbage.status, 502);
    assert.equal(garbage.json.error, 'ai-failed');

    mock.reset();
    mock.state.mode = 'slow';
    mock.state.delayMs = 5000;
    const started = Date.now();
    const slow = await client.post('/api/ai/stylist', { picks: { hairstyles: ['Wolf Cut'] } });
    assert.equal(slow.status, 504);
    assert.equal(slow.json.error, 'ai-timeout');
    assert.ok(Date.now() - started < 4000, 'the upstream call is aborted after AI_TIMEOUT_MS');
    mock.reset();
  });

  it('validates the image and enforces the 8 MB body limit', async () => {
    mock.reset();
    const client = new Client(srv.base);
    const notAnImage = Buffer.from('just some text, definitely not an image').toString('base64');
    const gif = Buffer.from('GIF89a-gif-is-not-supported-by-gemini').toString('base64');
    for (const image of [
      undefined,
      'hello',
      `data:text/plain;base64,${notAnImage}`,
      'data:image/png;base64,***not base64***',
      `data:image/png;base64,${notAnImage}`,
      `data:image/gif;base64,${gif}`,
    ]) {
      const res = await client.post('/api/ai/analyze-image', { image, hairstyles: HAIRSTYLES, colors: COLORS });
      assert.equal(res.status, 400, String(image).slice(0, 40));
      assert.equal(res.json.error, 'invalid-image');
    }
    const huge = await client.post('/api/ai/analyze-image', {
      image: `data:image/png;base64,${'A'.repeat(8 * 1024 * 1024)}`,
      hairstyles: HAIRSTYLES,
    });
    assert.equal(huge.status, 413);
    assert.equal(huge.json.error, 'payload-too-large');
    assert.equal(mock.state.requests.length, 0, 'nothing invalid reaches the provider');
  });

  it('rate limits the AI endpoints to 20 requests per 10 minutes per IP', async () => {
    mock.reset();
    const client = new Client(srv.base);
    for (let i = 1; i <= 20; i++) {
      const res = await client.post('/api/ai/stylist', { picks: { hairstyles: ['Wolf Cut'] } });
      assert.equal(res.status, 200, `request ${i}: ${res.text}`);
    }
    const limited = await client.post('/api/ai/analyze-image', { image: PNG_DATA_URL, hairstyles: HAIRSTYLES });
    assert.equal(limited.status, 429);
    assert.equal(limited.json.error, 'rate-limited');
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.equal(mock.state.requests.length, 20);
    const otherIp = await new Client(srv.base).post('/api/ai/stylist', { picks: { hairstyles: ['Wolf Cut'] } });
    assert.equal(otherIp.status, 200);
  });

  it('static: MIME types, cache headers, conditional, range and HEAD requests', async () => {
    const css = await fetch(`${srv.base}/styles.css`, { headers: { 'accept-encoding': 'identity' } });
    assert.equal(css.status, 200);
    assert.equal(css.headers.get('content-type'), 'text/css; charset=utf-8');
    assert.equal(css.headers.get('cache-control'), 'no-cache'); // code revalidates: its URLs carry no version
    assert.equal(css.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(await css.text(), fs.readFileSync(path.join(site.publicDir, 'styles.css'), 'utf8'));
    const js = await fetch(`${srv.base}/app.js`);
    assert.equal(js.headers.get('content-type'), 'text/javascript; charset=utf-8');
    assert.equal(js.headers.get('cache-control'), 'no-cache');
    await js.arrayBuffer();
    const json = await fetch(`${srv.base}/data/items.json`);
    assert.equal(json.headers.get('content-type'), 'application/json; charset=utf-8');
    assert.equal(json.headers.get('cache-control'), 'no-cache');
    assert.deepEqual(await json.json(), [{ id: 'wolf-cut' }]);
    const mp3 = await fetch(`${srv.base}/song.mp3`);
    assert.equal(mp3.headers.get('content-type'), 'audio/mpeg');
    assert.equal(mp3.headers.get('cache-control'), 'public, max-age=604800'); // media is cached for a week
    await mp3.arrayBuffer();

    const first = await rawRequest(srv.base, '/index.html');
    assert.ok(first.headers.etag);
    const notModified = await rawRequest(srv.base, '/index.html', { headers: { 'if-none-match': first.headers.etag } });
    assert.equal(notModified.status, 304);
    assert.equal(notModified.body, '');

    const range = await rawRequest(srv.base, '/song.mp3', { headers: { range: 'bytes=0-99' } });
    assert.equal(range.status, 206);
    assert.equal(range.headers['content-range'], 'bytes 0-99/4096');
    assert.equal(range.raw.length, 100);
    assert.equal((await rawRequest(srv.base, '/song.mp3', { headers: { range: 'bytes=5000-' } })).status, 416);

    const head = await rawRequest(srv.base, '/', { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.body, '');
    assert.equal(head.headers['content-type'], 'text/html; charset=utf-8');
  });

  it('static: compresses text assets when the client accepts it', async () => {
    const original = fs.readFileSync(path.join(site.publicDir, 'styles.css'));
    for (const [encoding, decode] of [
      ['gzip', zlib.gunzipSync],
      ['br', zlib.brotliDecompressSync],
    ]) {
      const res = await rawRequest(srv.base, '/styles.css', { headers: { 'accept-encoding': encoding } });
      assert.equal(res.headers['content-encoding'], encoding);
      assert.equal(res.headers.vary, 'Accept-Encoding');
      assert.deepEqual(decode(res.raw), original);
    }
  });

  it('static: hidden files, directory index and traversal outside PUBLIC_DIR', async () => {
    const hidden = await rawRequest(srv.base, '/.env');
    assert.equal(hidden.status, 404);
    assert.ok(!hidden.body.includes('dotfile-secret'));
    assert.match(await (await fetch(`${srv.base}/nested/`)).text(), /NESTED-INDEX/);

    const attempts = [
      '/../secret.txt',
      '/..%2fsecret.txt',
      '/%2e%2e%2fsecret.txt',
      '/%2e%2e/secret.txt',
      '/..%5csecret.txt',
      '/..\\secret.txt',
      '/nested/..%2f..%2fsecret.txt',
      '/nested/%2e%2e%2f%2e%2e%2fsecret.txt',
      '/%2e%2e%5c%2e%2e%5csecret.txt',
      '/secret.txt%00.html',
      '/%c0%ae%c0%ae/secret.txt',
      '/index.html::$DATA',
      '/C:/Windows/win.ini',
    ];
    for (const attempt of attempts) {
      const res = await rawRequest(srv.base, attempt);
      assert.ok([400, 404].includes(res.status), `${attempt} -> ${res.status}`);
      assert.ok(!res.body.includes('TOP-SECRET'), `${attempt} leaked a file outside PUBLIC_DIR`);
    }
    if (process.platform === 'win32') {
      for (const device of ['/nul', '/con.txt', '/aux.json', '/com1']) {
        assert.equal((await rawRequest(srv.base, device)).status, 404, device);
      }
    }
  });
});

describe('server with OpenAI chosen via AI_PROVIDER (mock upstream)', () => {
  let mock;
  let srv;

  before(async () => {
    mock = await startMockAi();
    srv = await startServer({
      env: {
        GEMINI_API_KEY: 'test-gemini-key',
        OPENAI_API_KEY: 'test-openai-key',
        AI_PROVIDER: 'openai',
        GEMINI_BASE_URL: `${mock.url}/v1beta`,
        OPENAI_BASE_URL: `${mock.url}/v1`,
      },
    });
  });
  after(async () => {
    await srv?.stop();
    await mock?.close();
  });

  it('reports both providers with OpenAI active', async () => {
    const client = new Client(srv.base);
    assert.deepEqual((await client.get('/api/ai/status')).json, { providers: { gemini: true, openai: true }, active: 'openai' });
    assert.match(srv.output(), /OpenAI \(gpt-6\.1-terra\) \[active\]/);
  });

  it('analyze-image: Responses API with json_schema (strict) and input_image', async () => {
    mock.reset();
    // Declared as JPEG but the bytes are PNG: the real type is detected from the magic bytes.
    const res = await new Client(srv.base).post('/api/ai/analyze-image', {
      image: `data:image/jpeg;base64,${PNG_BASE64}`,
      hairstyles: HAIRSTYLES,
      colors: COLORS,
    });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.provider, 'openai');
    assert.deepEqual(res.json.hairstyles.map((h) => h.id), ['shag', 'wolf-cut', 'mullet']);
    assert.deepEqual(res.json.hairColors.map((c) => c.id), ['silver', 'ash-blonde']);

    assert.equal(mock.state.requests.length, 1);
    const { url, headers, body } = mock.state.requests[0];
    assert.equal(url, '/v1/responses');
    assert.equal(headers.authorization, 'Bearer test-openai-key');
    assert.equal(body.model, 'gpt-6.1-terra');
    assert.equal(body.store, false);
    assert.deepEqual(body.reasoning, { effort: 'low' });
    assert.match(body.instructions, /Never identify anyone/);
    const { format } = body.text;
    assert.equal(format.type, 'json_schema');
    assert.equal(format.name, 'hair_analysis');
    assert.equal(format.strict, true);
    assert.equal(format.schema.additionalProperties, false);
    assert.deepEqual([...format.schema.required].sort(), Object.keys(format.schema.properties).sort());
    assert.equal(format.schema.properties.hairstyles.items.additionalProperties, false);
    const [textPart, imagePart] = body.input[0].content;
    assert.equal(textPart.type, 'input_text');
    assert.match(textPart.text, /shag: Shag Cut/);
    assert.deepEqual(imagePart, { type: 'input_image', image_url: PNG_DATA_URL, detail: 'auto' });
  });

  it('retries without reasoning settings for models that reject them', async () => {
    mock.reset();
    mock.state.mode = 'no-reasoning';
    const res = await new Client(srv.base).post('/api/ai/stylist', { picks: { hairstyles: ['Wolf Cut'] } });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.provider, 'openai');
    assert.equal(mock.state.requests.length, 2);
    assert.equal(mock.state.requests[1].body.reasoning, undefined);
    assert.equal(mock.state.requests[1].body.text.format.name, 'stylist_note');
  });
});

describe('storage', () => {
  it('survives concurrent writes and persists users, sessions and results across restarts', async () => {
    const storageDir = makeTempDir('persist');
    let srv = await startServer({ storageDir });
    try {
      const client = new Client(srv.base);
      const signup = await client.post('/api/auth/signup', { email: 'carol@example.com', password: 'carol-secret-pw', displayName: 'Carol' });
      assert.equal(signup.status, 201);

      const saved = await Promise.all(
        Array.from({ length: 25 }, (_, i) => client.post('/api/results', { title: `Look ${i}`, profile: { i }, result: { n: i } })),
      );
      assert.deepEqual(saved.map((r) => r.status), Array(25).fill(201));
      assert.equal(new Set(saved.map((r) => r.json.id)).size, 25);

      const raw = fs.readFileSync(path.join(storageDir, 'db.json'), 'utf8');
      const db = JSON.parse(raw);
      assert.equal(db.users.length, 1);
      assert.equal(db.results.length, 25);
      assert.match(db.users[0].passwordHash, /^scrypt\$16384\$8\$1\$/);
      assert.ok(!raw.includes('carol-secret-pw'), 'no plaintext password on disk');
      assert.ok(!raw.includes(client.cookie.slice('sid='.length)), 'no raw session token on disk');
      assert.deepEqual(fs.readdirSync(storageDir).filter((name) => name.endsWith('.tmp')), []);
      const listBefore = (await client.get('/api/results')).json.results;
      assert.equal(listBefore.length, 25);

      const cookie = client.cookie;
      await srv.stop();
      srv = await startServer({ storageDir });

      const returning = new Client(srv.base);
      returning.cookie = cookie;
      assert.equal((await returning.get('/api/auth/me')).json.user?.email, 'carol@example.com');
      const listAfter = (await returning.get('/api/results')).json.results;
      assert.deepEqual(listAfter, listBefore, 'same results in the same (newest first) order after a restart');
      const login = await new Client(srv.base).post('/api/auth/login', { email: 'carol@example.com', password: 'carol-secret-pw' });
      assert.equal(login.status, 200);
    } finally {
      await srv.stop();
    }
  });

  it('shuts down gracefully on SIGINT, even with an idle keep-alive connection open', async () => {
    // Windows cannot deliver a real SIGINT to a child process, so there a tiny wrapper raises the very same
    // 'SIGINT' event inside the server process when something arrives on stdin.
    const wrapper = [
      "const { pathToFileURL } = await import('node:url');",
      "process.stdin.once('data', () => process.emit('SIGINT', 'SIGINT'));",
      'await import(pathToFileURL(process.argv[1]).href);',
    ].join('\n');
    const srv = await startServer({ args: ['--input-type=module', '-e', wrapper, SERVER_ENTRY], stdin: true });
    const agent = new http.Agent({ keepAlive: true });
    try {
      await new Promise((resolve, reject) => {
        http
          .get(`${srv.base}/api/health`, { agent }, (res) => {
            res.resume();
            res.on('end', resolve);
          })
          .on('error', reject);
      });
      const exited = once(srv.child, 'exit');
      if (process.platform === 'win32') srv.child.stdin.write('stop\n');
      else srv.child.kill('SIGINT');
      const [code] = await exited;
      assert.equal(code, 0, srv.output());
      assert.match(srv.output(), /SIGINT received/);
      assert.match(srv.output(), /Bye!/);
    } finally {
      agent.destroy();
      await srv.stop();
    }
  });
});
