import { h, icon } from './dom.js';

let openCount = 0;

/**
 * Open content in a native <dialog> (focus trap, Esc to close, inert background).
 * Returns { close, el, body }.
 */
export function openModal(content, { label = 'Dialog', narrow = false, onClose } = {}) {
  const dlg = h('dialog.modal', { 'aria-label': label, class: narrow ? 'modal--narrow' : null });
  const closeBtn = h('button.icon-btn.modal__close', { type: 'button', 'aria-label': 'Close', onClick: () => dlg.close() }, icon('i-close'));
  const body = h('div.modal__body', content);
  dlg.append(h('div.modal__panel', closeBtn, body));
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => {
    dlg.remove();
    openCount = Math.max(0, openCount - 1);
    if (!openCount) document.body.classList.remove('is-locked');
    onClose?.();
  });
  (document.getElementById('modal-root') || document.body).append(dlg);
  dlg.showModal();
  openCount++;
  document.body.classList.add('is-locked');
  // put focus on the first meaningful control rather than the close button
  const first = body.querySelector('[autofocus], input, button.btn, a.btn');
  if (first) first.focus({ preventScroll: true });
  return { close: () => dlg.close(), el: dlg, body };
}

export function closeAllModals() {
  document.querySelectorAll('dialog.modal[open]').forEach((d) => d.close());
}
