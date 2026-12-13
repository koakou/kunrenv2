// Classement, notifications, annonces.
import { api, state, html, mount, can, avatar, empty, ago, nl2br, toast, fail, on, tabs, icon } from '../lib.js';
import { announceForm } from './battalions.js';
import { capturesView } from './activity.js';

export async function leaderboard(main, { query }) {
  const d = await api('/leaderboard');
  const v = query.vue || 'ninjas';
  const ninjas = d.ninjas || [];
  const battalions = d.battalions || [];
  const squads = d.squads || [];
  const hidden = d.hidden || [];
  const medal = (i) => html`<span class="medal m${i + 1}">${i + 1}</span>`;
  const hideBtn = (n) =>
    d.can_hide
      ? html`<button class="icon-btn hide-btn" data-hide="${n.id}" title="Retirer du tableau d'honneur (compte admin, de test…)" aria-label="Retirer du tableau d'honneur">${icon('x')}</button>`
      : '';
  mount(
    main,
    html`<section class="page">
    <header class="page-head"><div><h1>Tableau d'honneur</h1><p class="muted">Le mérite se gagne en suivant les cours (davantage selon la note), en servant lors des opérations et par les distinctions.</p></div></header>
    ${tabs(
      [
        { key: 'ninjas', label: 'Ninjas', href: '#/classement' },
        { key: 'bataillons', label: 'Bataillons', href: '#/classement?vue=bataillons' },
        { key: 'escouades', label: 'Escouades', href: '#/classement?vue=escouades' },
        { key: 'captures', label: 'Captures', href: '#/classement?vue=captures' },
      ],
      v,
    )}
    ${
      v === 'ninjas'
        ? ninjas.length
          ? html`<ol class="leader">${ninjas.map(
              (n, i) => html`<li class="${i < 3 ? 'top' : ''}"><span class="rank-n">${medal(i)}</span>${avatar(n, 36)}
      <a href="#/ninjas/${n.id}"><b>${n.char_name || n.display_name || 'Sans nom'}</b><small>${n.grade || ''}</small></a><span class="muted small">${n.presences || 0} présences · ${n.badges || 0} distinction${n.badges > 1 ? 's' : ''}</span><b class="xp">${n.xp || 0} pts</b>${hideBtn(n)}</li>`,
            )}</ol>`
          : empty('Personne au tableau pour le moment.', '番')
        : ''
    }
    ${v === 'bataillons' ? html`<ol class="leader">${battalions.map((b, i) => html`<li><span class="rank-n">${medal(i)}</span><span class="dot-c" style="--c:${b.color}"></span><a href="#/bataillons/${b.id}"><b>${b.name}</b><small>${b.members} membres</small></a><span class="muted small">${b.members ? Math.round(b.xp / b.members) : 0} pts/membre</span><b class="xp">${b.xp} pts</b></li>`)}</ol>` : ''}
    ${v === 'escouades' ? (squads.length ? html`<ol class="leader">${squads.map((s, i) => html`<li><span class="rank-n">${medal(i)}</span><a href="#/escouades/${s.id}"><b>${s.name}</b><small>${s.members} membres</small></a><b class="xp">${s.xp} pts</b></li>`)}</ol>` : empty('Aucune escouade.')) : ''}
    ${v === 'captures' ? html`<div id="captures-box"><div class="loading"><span class="spinner"></span>Chargement…</div></div>` : ''}
    ${
      d.can_hide && hidden.length
        ? html`<details class="card hidden-list"><summary><b>Comptes retirés du tableau (${hidden.length})</b> <small class="muted">invisibles ici et dans les nouvelles du village</small></summary>
        <ul class="list">${hidden.map((n) => html`<li><span class="row">${avatar(n, 26)}<a href="#/ninjas/${n.id}">${n.char_name || n.display_name}</a></span><button class="btn small ghost" data-show="${n.id}">Remettre</button></li>`)}</ul></details>`
        : ''
    }
  </section>`,
  );
  if (v === 'captures') await capturesView(main.querySelector('#captures-box'), query);
  on(main, 'click', '[data-hide]', async (e, b) => {
    await api(`/users/${b.dataset.hide}/ranking`, { method: 'PUT', body: { hidden: true } }).catch(fail);
    b.closest('li').remove();
    toast('Compte retiré du tableau d’honneur. Recharge la page pour le voir dans la liste des comptes retirés.');
  });
  on(main, 'click', '[data-show]', async (e, b) => {
    await api(`/users/${b.dataset.show}/ranking`, { method: 'PUT', body: { hidden: false } }).catch(fail);
    b.closest('li').remove();
    toast('Compte remis au tableau d’honneur');
  });
}

export async function notifications(main) {
  if (!state.me) {
    const e = new Error('Connexion requise');
    e.status = 401;
    throw e;
  }
  const list = await api('/notifications');
  mount(
    main,
    html`<section class="page narrow">
    <header class="page-head"><h1>Notifications</h1>${list.some((n) => !n.read_at) ? html`<button class="btn ghost small" id="all">Tout marquer comme lu</button>` : ''}</header>
    ${list.length ? html`<ul class="notif-list">${list.map((n) => html`<li class="${n.read_at ? '' : 'unread'}"><a href="${n.link || '#/'}" data-id="${n.id}"><b>${n.title}</b>${n.body ? html`<span>${n.body}</span>` : ''}<small>${ago(n.created_at)}</small></a></li>`)}</ul>` : empty('Aucune notification.', '知')}
  </section>`,
  );
  const all = main.querySelector('#all');
  if (all)
    all.onclick = async () => {
      await api('/notifications/read', { method: 'POST', body: {} }).catch(fail);
      state.me.unread = 0;
      document.querySelector('.bell .dot')?.remove();
      notifications(main);
    };
  on(main, 'click', 'a[data-id]', (e, a) => {
    api('/notifications/read', { method: 'POST', body: { id: Number(a.dataset.id) } }).catch(() => {});
  });
}

export async function announcements(main) {
  const list = await api('/announcements');
  mount(
    main,
    html`<section class="page narrow">
    <header class="page-head"><h1>Annonces</h1>${can('announcement.general') ? html`<button class="btn primary" id="new">Annonce générale</button>` : ''}</header>
    ${
      list.length
        ? list.map(
            (
              a,
            ) => html`<article class="card announce ${a.pinned ? 'pinned' : ''}"><h2>${a.pinned ? html`<span class="pill small accent">Épinglée</span> ` : ''}${a.title}</h2>
      <p class="muted small">${a.flash_until && a.flash_until > new Date().toISOString() ? html`<span class="pill accent">Bandeau actif</span> ` : ''}${a.battalion || 'Annonce générale'} · ${a.author || ''} · ${ago(a.created_at)}${!a.battalion_id && can('announcement.general') ? html` · <button class="link" data-del="${a.id}">supprimer</button>` : ''}</p>${a.body ? html`<p>${nl2br(a.body)}</p>` : ''}${a.link ? html`<p><a class="btn small" href="${a.link}">${a.link.startsWith('#/appels/') ? "Voir l'appel et candidater" : 'Ouvrir'}</a></p>` : ''}</article>`,
          )
        : empty('Aucune annonce.')
    }
  </section>`,
  );
  const n = main.querySelector('#new');
  if (n) n.onclick = () => announceForm(null, () => announcements(main));
  on(main, 'click', '[data-del]', async (e, b) => {
    await api(`/announcements/${b.dataset.del}`, { method: 'DELETE' }).catch(fail);
    toast('Annonce supprimée');
    announcements(main);
  });
}
