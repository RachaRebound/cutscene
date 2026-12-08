import { h } from './dom.js';
import { openModal } from './modal.js';
import { auth, errorText } from '../api.js';
import { store } from '../state.js';
import { toast } from './toast.js';

/**
 * Sign up / sign in dialog. `reason: 'save'` explains why we are asking.
 * onDone(user) runs after a successful sign-in.
 */
export function openAuth({ mode = 'signup', reason, onDone } = {}) {
  let current = mode;
  const err = h('p.auth__error', { role: 'alert' });
  const email = h('input.input#auth-email', { type: 'email', autocomplete: 'email', required: true, inputMode: 'email' });
  const pass = h('input.input#auth-pass', { type: 'password', required: true, minLength: 8 });
  const name = h('input.input#auth-name', { type: 'text', autocomplete: 'nickname', maxLength: 40 });
  const submit = h('button.btn.btn--primary.btn--lg.btn--block', { type: 'submit' });
  const title = h('h2');
  const lead = h('p');
  const switchLine = h('p.auth__switch');
  const nameField = h('div.field', h('label.label', { for: 'auth-name' }, 'Display name ', h('span.hint', '(optional)')), name);
  const perks = h('ul.auth__perks', h('li', 'Save reports and open them at the barber'), h('li', 'Compare looks from different scans'), h('li', 'Free. We only use your email to sign you in.'));

  const sync = () => {
    const up = current === 'signup';
    title.textContent = up ? (reason === 'save' ? 'Save your report' : 'Create your account') : 'Welcome back';
    lead.textContent = up ? 'An account is free and optional. It lets you keep your reports.' : 'Sign in to see your saved reports.';
    submit.textContent = up ? 'Create account' : 'Sign in';
    pass.autocomplete = up ? 'new-password' : 'current-password';
    nameField.hidden = !up;
    perks.hidden = !up;
    switchLine.textContent = '';
    switchLine.append(up ? 'Already have an account? ' : 'New here? ',
      h('button.link-btn', { type: 'button', onClick: () => { current = up ? 'login' : 'signup'; err.textContent = ''; sync(); email.focus(); } }, up ? 'Sign in' : 'Create an account'));
  };

  const form = h('form.auth', { noValidate: true },
    h('div.auth__head', title, lead),
    perks,
    nameField,
    h('div.field', h('label.label', { for: 'auth-email' }, 'Email'), email),
    h('div.field', h('label.label', { for: 'auth-pass' }, 'Password'), pass, h('p.hint', 'At least 8 characters.')),
    err,
    submit,
    switchLine);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    if (!email.value.trim() || !/^\S+@\S+\.\S+$/.test(email.value.trim())) { err.textContent = 'Enter your email address.'; email.focus(); return; }
    if (pass.value.length < 8) { err.textContent = 'Use at least 8 characters for your password.'; pass.focus(); return; }
    submit.disabled = true;
    try {
      const user = current === 'signup'
        ? await auth.signup(email.value.trim(), pass.value, name.value.trim() || undefined)
        : await auth.login(email.value.trim(), pass.value);
      store.setUser(user);
      modal.close();
      toast(current === 'signup' ? `Welcome, ${user.displayName || 'friend'}. Your account is ready.` : `Signed in as ${user.displayName || user.email}`);
      onDone?.(user);
    } catch (e2) {
      err.textContent = errorText(e2);
      if (e2.code === 'email-taken') { current = 'login'; sync(); }
    } finally {
      submit.disabled = false;
    }
  });

  sync();
  const modal = openModal(form, { label: current === 'signup' ? 'Create account' : 'Sign in', narrow: true });
  email.focus();
  return modal;
}

export async function signOut() {
  try { await auth.logout(); } catch { /* the cookie may already be gone */ }
  store.setUser(null);
  toast('Signed out');
}
