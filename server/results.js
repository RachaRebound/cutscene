// Saved results (auth required). Every lookup is scoped to the owner: someone else's result is a 404.
import { HttpError, sendJson, sendNoContent } from './http.js';

const RESULT_BODY_LIMIT = 256 * 1024;
const MAX_RESULTS_PER_USER = 100;
const MAX_NESTING = 40; // deeper JSON could not be serialized safely into db.json
const MAX_TITLE_LENGTH = 120;
const DEFAULT_TITLE = 'My CUTSCENE look';
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Iterative depth check (no recursion, so hostile input cannot blow the stack). */
function nestedTooDeep(root, max) {
  const stack = [[root, 1]];
  while (stack.length > 0) {
    const [value, depth] = stack.pop();
    if (value === null || typeof value !== 'object') continue;
    if (depth > max) return true;
    for (const child of Array.isArray(value) ? value : Object.values(value)) {
      if (child !== null && typeof child === 'object') stack.push([child, depth + 1]);
    }
  }
  return false;
}

function cleanTitle(value) {
  if (typeof value !== 'string') return DEFAULT_TITLE;
  const title = [...value.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s+/g, ' ').trim()]
    .slice(0, MAX_TITLE_LENGTH)
    .join('')
    .trim();
  return title || DEFAULT_TITLE;
}

const publicResult = (record) => ({
  id: record.id,
  title: record.title,
  createdAt: record.createdAt,
  profile: record.profile,
  result: record.result,
});

export function createResultsRoutes({ store, auth }) {
  const notFound = () => new HttpError(404, 'not-found', 'Saved result not found.');

  function findOwned(user, id) {
    if (typeof id !== 'string' || !ID_RE.test(id)) throw notFound();
    const record = store.getResult(id);
    if (!record || record.userId !== user.id) throw notFound();
    return record;
  }

  async function create(ctx) {
    const user = auth.requireUser(ctx.req);
    const body = await ctx.json(RESULT_BODY_LIMIT);
    const profile = body.profile === undefined || body.profile === null ? {} : body.profile;
    const { result } = body;
    if (!isPlainObject(profile) || !isPlainObject(result)) {
      throw new HttpError(400, 'invalid-body', 'Send { title?, profile, result } where profile and result are objects.');
    }
    if (nestedTooDeep(profile, MAX_NESTING) || nestedTooDeep(result, MAX_NESTING)) {
      throw new HttpError(400, 'invalid-body', 'The result data is nested too deeply.');
    }
    if (store.countResults(user.id) >= MAX_RESULTS_PER_USER) {
      throw new HttpError(
        409,
        'limit-reached',
        `You can keep up to ${MAX_RESULTS_PER_USER} saved results. Delete an old one to save a new one.`,
      );
    }
    const record = store.addResult({ userId: user.id, title: cleanTitle(body.title), profile, result });
    try {
      await store.save();
    } catch (err) {
      store.deleteResult(record.id);
      throw err;
    }
    sendJson(ctx.res, 201, { id: record.id, createdAt: record.createdAt });
  }

  function list(ctx) {
    const user = auth.requireUser(ctx.req);
    sendJson(ctx.res, 200, { results: store.listResults(user.id).map(publicResult) });
  }

  function get(ctx) {
    const user = auth.requireUser(ctx.req);
    sendJson(ctx.res, 200, { result: publicResult(findOwned(user, ctx.params[0])) });
  }

  async function remove(ctx) {
    const user = auth.requireUser(ctx.req);
    const record = findOwned(user, ctx.params[0]);
    store.deleteResult(record.id);
    await store.save();
    sendNoContent(ctx.res);
  }

  return { create, list, get, remove };
}
