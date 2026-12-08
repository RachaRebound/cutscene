// Tiny JSON "database" kept in memory and persisted to <STORAGE_DIR>/db.json.
//
// - Mutations are synchronous (Node runs one request callback at a time), then the caller awaits save().
// - save() goes through an in-process write queue: writes never overlap, and every mutation made before a
//   write starts is included in that write (later calls are coalesced into one follow-up write).
// - Each write is atomic: data goes to a unique temp file, is fsync'ed, then renamed over db.json, so a
//   crash can never leave a half-written database behind.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const DB_VERSION = 1;
const RENAME_RETRY_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function newId() {
  return randomBytes(12).toString('base64url');
}

async function renameWithRetry(from, to) {
  // Windows: antivirus/indexers can briefly lock db.json; retry with backoff.
  for (let attempt = 0; ; attempt++) {
    try {
      await fsp.rename(from, to);
      return;
    } catch (err) {
      if (attempt >= 6 || !RENAME_RETRY_CODES.has(err.code)) throw err;
      await delay(15 * 2 ** attempt);
    }
  }
}

export async function writeFileAtomic(file, data) {
  const tmp = `${file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    const handle = await fsp.open(tmp, 'w', 0o600);
    try {
      await handle.writeFile(data, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await renameWithRetry(tmp, file);
  } catch (err) {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}

export class Store {
  /** @type {Map<string, object>} id -> user */
  users = new Map();
  /** @type {Map<string, string>} email -> user id */
  usersByEmail = new Map();
  /** @type {Map<string, object>} sha256(token) -> session */
  sessions = new Map();
  /** @type {Map<string, object>} id -> saved result */
  results = new Map();
  /** @type {Map<string, Set<string>>} user id -> result ids (insertion order = creation order) */
  resultsByUser = new Map();

  #dir;
  #file;
  #chain = Promise.resolve();
  #pending = null;

  constructor(dir, { log = console } = {}) {
    this.#dir = dir;
    this.#file = path.join(dir, 'db.json');
    this.log = log;
  }

  get file() {
    return this.#file;
  }

  async init() {
    await fsp.mkdir(this.#dir, { recursive: true, mode: 0o700 });
    await this.#removeStaleTempFiles();
    let raw;
    try {
      raw = await fsp.readFile(this.#file, 'utf8');
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    if (raw === undefined) {
      await this.save(); // first run: create an empty db.json
      return;
    }
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      const backup = path.join(this.#dir, `db.corrupt-${Date.now()}.json`);
      await renameWithRetry(this.#file, backup);
      this.log.warn(`[store] ${this.#file} was not valid JSON. Moved it to ${backup} and started with an empty database.`);
      await this.save();
      return;
    }
    this.#load(data);
    if (this.pruneSessions() > 0) await this.save();
  }

  async #removeStaleTempFiles() {
    let names = [];
    try {
      names = await fsp.readdir(this.#dir);
    } catch {
      return;
    }
    await Promise.all(
      names
        .filter((name) => name.startsWith('db.json.') && name.endsWith('.tmp'))
        .map((name) => fsp.rm(path.join(this.#dir, name), { force: true }).catch(() => {})),
    );
  }

  #load(data) {
    const list = (value) => (Array.isArray(value) ? value : []);
    for (const user of list(data?.users)) {
      if (!user || typeof user.id !== 'string' || typeof user.email !== 'string' || typeof user.passwordHash !== 'string') continue;
      this.users.set(user.id, user);
      this.usersByEmail.set(user.email, user.id);
    }
    for (const session of list(data?.sessions)) {
      if (!session || typeof session.tokenHash !== 'string' || !this.users.has(session.userId)) continue;
      this.sessions.set(session.tokenHash, session);
    }
    for (const result of list(data?.results)) {
      if (!result || typeof result.id !== 'string' || !this.users.has(result.userId)) continue;
      this.#indexResult(result);
    }
  }

  #serialize() {
    return JSON.stringify({
      version: DB_VERSION,
      savedAt: new Date().toISOString(),
      users: [...this.users.values()],
      sessions: [...this.sessions.values()],
      results: [...this.results.values()],
    });
  }

  /** Persist the current state. Resolves once a write that includes every mutation made so far succeeded. */
  save() {
    if (this.#pending) return this.#pending;
    const run = () => {
      this.#pending = null; // mutations from now on need another write
      return writeFileAtomic(this.#file, this.#serialize()); // snapshot is taken synchronously, right here
    };
    const write = this.#chain.then(run);
    this.#pending = write;
    this.#chain = write.catch((err) => {
      this.log.error(`[store] could not write ${this.#file}: ${err.message}`);
    });
    return write;
  }

  /** Wait for queued writes (used on shutdown). */
  async flush() {
    await this.#chain;
  }

  // ---- users -------------------------------------------------------------------------------------------

  addUser({ email, displayName, passwordHash }) {
    const user = { id: newId(), email, displayName, passwordHash, createdAt: new Date().toISOString() };
    this.users.set(user.id, user);
    this.usersByEmail.set(email, user.id);
    return user;
  }

  removeUser(id) {
    const user = this.users.get(id);
    if (!user) return;
    this.users.delete(id);
    this.usersByEmail.delete(user.email);
    for (const [hash, session] of this.sessions) if (session.userId === id) this.sessions.delete(hash);
    for (const resultId of this.resultsByUser.get(id) ?? []) this.results.delete(resultId);
    this.resultsByUser.delete(id);
  }

  getUser(id) {
    return this.users.get(id);
  }

  findUserByEmail(email) {
    const id = this.usersByEmail.get(email);
    return id === undefined ? undefined : this.users.get(id);
  }

  // ---- sessions ----------------------------------------------------------------------------------------

  addSession(session) {
    this.sessions.set(session.tokenHash, session);
  }

  getSession(tokenHash) {
    return this.sessions.get(tokenHash);
  }

  deleteSession(tokenHash) {
    return this.sessions.delete(tokenHash);
  }

  /** Keep only the `max` newest sessions of a user. */
  trimSessions(userId, max) {
    const own = [...this.sessions.values()].filter((s) => s.userId === userId);
    if (own.length <= max) return;
    own.sort((a, b) => a.expiresAt - b.expiresAt);
    for (const session of own.slice(0, own.length - max)) this.sessions.delete(session.tokenHash);
  }

  /** Drop expired sessions. Returns how many were removed. */
  pruneSessions(now = Date.now()) {
    let removed = 0;
    for (const [hash, session] of this.sessions) {
      if (!(session.expiresAt > now)) {
        this.sessions.delete(hash);
        removed++;
      }
    }
    return removed;
  }

  // ---- saved results -----------------------------------------------------------------------------------

  #indexResult(result) {
    this.results.set(result.id, result);
    let ids = this.resultsByUser.get(result.userId);
    if (!ids) {
      ids = new Set();
      this.resultsByUser.set(result.userId, ids);
    }
    ids.add(result.id);
  }

  addResult({ userId, title, profile, result }) {
    const record = { id: newId(), userId, title, createdAt: new Date().toISOString(), profile, result };
    this.#indexResult(record);
    return record;
  }

  getResult(id) {
    return this.results.get(id);
  }

  deleteResult(id) {
    const record = this.results.get(id);
    if (!record) return false;
    this.results.delete(id);
    this.resultsByUser.get(record.userId)?.delete(id);
    return true;
  }

  countResults(userId) {
    return this.resultsByUser.get(userId)?.size ?? 0;
  }

  /** A user's results, newest first. */
  listResults(userId) {
    const ids = [...(this.resultsByUser.get(userId) ?? [])].reverse();
    return ids.map((id) => this.results.get(id)).filter(Boolean);
  }
}
