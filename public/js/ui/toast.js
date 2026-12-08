import { h } from './dom.js';

/** Short status message at the bottom of the screen, optionally with one action. */
export function toast(message, { action, onAction, timeout = 4200 } = {}) {
  const root = document.getElementById('toasts');
  if (!root) return;
  const el = h('div.toast', { role: 'status' }, h('span', message));
  const dismiss = () => {
    el.classList.add('toast--out');
    setTimeout(() => el.remove(), 220);
  };
  if (action) {
    el.append(h('button.link-btn', { type: 'button', onClick: () => { dismiss(); onAction?.(); } }, action));
  }
  root.append(el);
  while (root.children.length > 3) root.firstElementChild.remove();
  setTimeout(dismiss, timeout);
  return dismiss;
}
