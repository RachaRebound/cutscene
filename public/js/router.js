// Hash router: #/path?query. Each route renders into <main> and may return a cleanup function.

const routes = [];
let cleanup = null;
let main = null;
let onChange = () => {};

export function route(pattern, render) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/\/:(\w+)/g, (_, k) => { keys.push(k); return '/([^/]+)'; }) + '/?$');
  routes.push({ re, keys, render, pattern });
}

export function current() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  return { path: path || '/', query: Object.fromEntries(new URLSearchParams(qs)) };
}

export function go(path, { replace = false } = {}) {
  const hash = '#' + path;
  if (location.hash === hash) { resolve(); return; }
  if (replace) history.replaceState(null, '', hash);
  else location.hash = hash;
  if (replace) resolve();
}

export function start(mainEl, { notFound, changed } = {}) {
  main = mainEl;
  onChange = changed || onChange;
  window.addEventListener('hashchange', resolve);
  resolve.notFound = notFound;
  resolve();
}

async function resolve() {
  const { path, query } = current();
  if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { console.error(e); } }
  cleanup = null;
  let match = null;
  for (const r of routes) {
    const m = r.re.exec(path);
    if (m) { match = { r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) }; break; }
  }
  const prevPath = resolve.lastPath;
  resolve.lastPath = path;
  onChange(path);
  try {
    cleanup = match ? await match.r.render(main, match.params, query) : resolve.notFound?.(main, path);
  } catch (e) {
    console.error(e);
    main.textContent = 'Something went wrong while opening this page. Reload to try again.';
  }
  // new page: start at the top and move focus for screen readers; same page (query change): stay put
  if (prevPath !== path) {
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
    main.focus({ preventScroll: true });
  }
}
