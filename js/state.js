// App state: the scan answers (profile), the last report, and small preferences.
// Everything persists in localStorage so nothing needs an account.

const KEYS = { profile: 'cs.profile.v1', report: 'cs.report.v1', prefs: 'cs.prefs.v1' };

export const LIMITS = { colors: 4, fashion: 4, music: 5, anime: 4, vibes: 4, targets: 3 };

export function emptyProfile() {
  return {
    faceShape: null,
    skinDepth: null,
    undertone: null,
    hair: { texture: null, thickness: null, length: null },
    presentation: null,
    maintenance: 3,
    daring: 3,
    taste: { colors: [], fashion: [], music: [], anime: [], vibes: [] },
    targets: [],
    skipTargets: false, // "prefer not to pick" on the hair-you-love step
  };
}

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
function write(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the app still works for this visit */
  }
}

function merge(base, saved) {
  const out = { ...base, ...(saved || {}) };
  out.hair = { ...base.hair, ...(saved?.hair || {}) };
  out.taste = { ...base.taste, ...(saved?.taste || {}) };
  out.targets = Array.isArray(saved?.targets) ? saved.targets : [];
  return out;
}

const listeners = new Set();
const state = {
  profile: merge(emptyProfile(), read(KEYS.profile, null)),
  report: read(KEYS.report, null),
  prefs: { sound: false, entered: false, ...read(KEYS.prefs, {}) },
  user: undefined, // undefined = unknown yet, null = signed out
  server: undefined, // health payload, or null when there is no server
};

export const store = {
  get profile() { return state.profile; },
  get report() { return state.report; },
  get prefs() { return state.prefs; },
  get user() { return state.user; },
  get server() { return state.server; },

  /** Patch the profile. Nested objects (hair, taste) merge one level deep. */
  updateProfile(patch) {
    const p = state.profile;
    const next = { ...p, ...patch };
    if (patch.hair) next.hair = { ...p.hair, ...patch.hair };
    if (patch.taste) next.taste = { ...p.taste, ...patch.taste };
    state.profile = next;
    write(KEYS.profile, next);
    emit('profile');
  },
  resetProfile() {
    state.profile = emptyProfile();
    write(KEYS.profile, state.profile);
    emit('profile');
  },
  addTarget(target) {
    const t = state.profile.targets.filter((x) => !(x.kind === target.kind && x.id === target.id));
    if (t.length >= LIMITS.targets) return false;
    this.updateProfile({ targets: [...t, target], skipTargets: false });
    return true;
  },
  removeTarget(kind, id) {
    this.updateProfile({ targets: state.profile.targets.filter((x) => !(x.kind === kind && x.id === id)) });
  },
  hasTarget(kind, id) { return state.profile.targets.some((x) => x.kind === kind && x.id === id); },

  setReport(report) {
    state.report = report;
    write(KEYS.report, report);
    emit('report');
  },
  setPrefs(patch) {
    state.prefs = { ...state.prefs, ...patch };
    write(KEYS.prefs, state.prefs);
    emit('prefs');
  },
  setUser(user) { state.user = user; emit('user'); },
  setServer(info) { state.server = info; emit('server'); },

  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};

function emit(what) { for (const fn of listeners) { try { fn(what, state); } catch (e) { console.error(e); } } }

/** How complete the scan is, for the progress comb and the "continue" prompt. */
export function profileProgress(p = state.profile) {
  const checks = [
    !!p.faceShape,
    !!p.skinDepth, !!p.undertone, !!p.hair.texture, !!p.hair.length, !!p.presentation,
    Object.values(p.taste).some((a) => a.length),
    p.targets.length > 0 || !!p.skipTargets,
  ];
  return checks.filter(Boolean).length / checks.length;
}
