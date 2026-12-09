// #/me: account and saved reports. #/credits: image credits.
import { h, icon, mount, picture } from './dom.js';
import { getData, hairImage, label } from '../data.js';
import { store } from '../state.js';
import { go } from '../router.js';
import { results as resultsApi, errorText } from '../api.js';
import { openAuth, signOut } from './auth.js';
import { hairPh } from './cards.js';
import { toast } from './toast.js';

export function renderMe(main) {
  const head = h('section.wrap.page-head', h('span.page-head__kana', { 'aria-hidden': 'true' }, 'マイページ'), h('h1', 'Saved reports'));
  const body = h('section.wrap');
  mount(main, head, body);

  const draw = async () => {
    body.textContent = '';
    if (!store.server) {
      body.append(h('div.empty', h('p', 'Accounts are not available on this copy of the site. Your latest report is kept in this browser.'),
        store.report ? h('a.btn.btn--primary', { href: '#/result' }, 'Open my latest report') : h('a.btn.btn--primary', { href: '#/scan' }, 'Start style scan')));
      return;
    }
    if (!store.user) {
      body.append(h('div.empty',
        h('p', 'Sign in to see the reports you saved. No account? Run a scan first, then save the result.'),
        h('div.btn-row',
          h('button.btn.btn--primary', { type: 'button', onClick: () => openAuth({ mode: 'login', onDone: draw }) }, 'Sign in'),
          h('button.btn.btn--ghost', { type: 'button', onClick: () => openAuth({ mode: 'signup', onDone: draw }) }, 'Create free account'))));
      return;
    }
    const u = store.user;
    body.append(h('div.account-card',
      h('div', h('p', { style: { fontWeight: '800', fontSize: 'var(--t-lg)' } }, u.displayName || u.email), h('p.muted', u.email)),
      h('div.btn-row',
        store.report ? h('a.btn.btn--ghost.btn--sm', { href: '#/result' }, 'Latest report') : null,
        h('button.btn.btn--ghost.btn--sm', { type: 'button', onClick: async () => { await signOut(); draw(); } }, icon('i-logout'), 'Sign out'))));
    const list = h('div.reports', h('p.muted', 'Loading your reports…'));
    body.append(list);
    let items = [];
    try {
      items = await resultsApi.list();
    } catch (e) {
      list.textContent = errorText(e);
      return;
    }
    list.textContent = '';
    if (!items.length) {
      list.append(h('div.empty', { style: { gridColumn: '1 / -1' } }, h('p', 'No saved reports yet. Run a scan and press "Save to my account" on the result.'), h('a.btn.btn--primary', { href: '#/scan' }, 'Start style scan')));
      return;
    }
    const d = getData();
    items.forEach((it) => {
      const r = it.result || {};
      const topId = r.hairstyles?.[0]?.id;
      const hs = d.hairById.get(topId);
      const when = new Date(it.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
      const face = it.profile?.faceShape ? `${label('faceShapes', it.profile.faceShape)} face` : null;
      const card = h('article.report',
        picture({ src: hs ? hairImage(hs.id) : null, alt: '', phText: hs?.name?.slice(0, 2) || '?', phColor: hs ? hairPh(hs) : undefined }),
        h('div',
          h('p.report__name', it.title || hs?.name || 'Report'),
          h('p.report__meta', [when, face, r.hairstyles?.[0]?.match ? `${r.hairstyles[0].match}% match` : null].filter(Boolean).join('. ')),
          h('div.report__actions',
            h('button.btn.btn--sm.btn--primary', { type: 'button', onClick: () => {
              store.setReport({ ...r, profile: it.profile, savedId: it.id, revealed: true });
              go('/result');
            } }, 'Open'),
            h('button.btn.btn--sm.btn--ghost', { type: 'button', 'aria-label': `Delete ${it.title || 'report'}`, onClick: async () => {
              if (!confirm('Delete this saved report? This cannot be undone.')) return;
              try {
                await resultsApi.remove(it.id);
                card.remove();
                if (store.report?.savedId === it.id) store.setReport({ ...store.report, savedId: undefined });
                toast('Report deleted');
              } catch (e) { toast(errorText(e)); }
            } }, icon('i-trash'), 'Delete'))));
      list.append(card);
    });
  };
  draw();
  const unsub = store.subscribe((what) => { if (what === 'user' || what === 'server') draw(); });
  return () => unsub();
}

export function renderCredits(main) {
  const d = getData();
  // real people and hairstyle example photos, all from Wikimedia Commons
  const photos = [...d.icons, ...d.hairstyles].filter((c) => c.image && c.imageCredit && !c.imageRef);
  const refs = [...d.icons, ...d.anime].filter((c) => c.imageRef);
  mount(main,
    h('section.wrap.page-head', h('span.page-head__kana', { 'aria-hidden': 'true' }, 'クレジット'), h('h1', 'Credits'),
      h('p.lead', 'Where the pictures and data on this site come from.')),
    h('section.wrap', { style: { display: 'grid', gap: '28px', maxWidth: '900px' } },
      h('div', h('h2.h-card', 'Illustrations'), h('p', { style: { marginTop: '8px' } }, 'The haircut and outfit illustrations, the mascot, and the pictures of game, film and cartoon characters were generated for this site with PixAI. Character pictures are unofficial fan art; the characters belong to their creators.')),
      h('div', h('h2.h-card', 'Anime characters'), h('p', { style: { marginTop: '8px' } }, 'Character names and portraits come from AniList and are shown for reference. They belong to their creators and studios.')),
      h('div', h('h2.h-card', 'Photos of real people and hairstyles'), h('p', { style: { margin: '8px 0 12px' } }, `${photos.length} photos from Wikimedia Commons under free licenses:`),
        h('ul.credits', photos.map((c) => h('li',
          h('strong', c.name), ': ',
          c.imageCredit.author || 'Unknown author', c.imageCredit.license ? `, ${c.imageCredit.license}` : '', ' ',
          c.imageCredit.source ? h('a', { href: c.imageCredit.source, target: '_blank', rel: 'noopener' }, 'source') : null)))),
      refs.length ? h('div', h('h2.h-card', 'Game, film and comic characters'), h('p', { style: { margin: '8px 0 12px' } }, 'Official artwork from fan wikis on Fandom, shown for reference. The characters and images belong to their publishers and studios:'),
        h('ul.credits', refs.map((c) => h('li', h('strong', c.name), ': ', c.imageCredit.author, ' ', h('a', { href: c.imageCredit.source, target: '_blank', rel: 'noopener' }, 'source'))))) : null,
      h('div', h('h2.h-card', 'Sound'), h('p', { style: { marginTop: '8px' } }, 'Sound effects were made with ElevenLabs, or are synthesized in your browser.')),
    ));
}
