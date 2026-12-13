// Espaces à pôles : Diplomatie et Militaire, deux sous-sites séparés de Kunren, avec leurs propres accès.
// Les pages (vue d'ensemble, pôles, membres, fil, documents) sont communes ; l'espace en cours se lit
// dans l'adresse (#/diplomatie… ou #/militaire…). Relations, trésorerie et pouvoirs : Diplomatie seulement.
import {
  api,
  state,
  html,
  mount,
  avatar,
  toast,
  fail,
  modal,
  confirmBox,
  onSubmit,
  options,
  userPicker,
  on,
  pill,
  empty,
  ago,
  nl2br,
  glyph,
  ico,
  iconInput,
  iconDatalist,
  fmtDateTime,
} from '../lib.js';
import { lockerSummary } from './locker.js';

const LIVE_MS = 15000;

/** Réglages de chaque espace. */
const SPACES = {
  diplomatie: {
    space: 'diplomatie',
    base: '#/diplomatie',
    api: '',
    title: 'Diplomatie',
    of: 'la diplomatie',
    icon: '外',
    intro:
      'Relations avec les autres villages, pôles et trésorerie du corps diplomatique. Ce qui se dit ici reste entre ses membres.',
  },
  militaire: {
    space: 'militaire',
    base: '#/militaire',
    api: '/militaire',
    title: 'Espace militaire',
    of: "l'espace militaire",
    icon: 'crossed-swords',
    intro:
      'Instruction militaire, reconnaissance et opérations : préparer les manœuvres, les captures de drapeau et les cours avec les bataillons et les escouades.',
  },
};
/** Espace affiché (d'après l'adresse). */
export const sp = () => (location.hash.startsWith('#/militaire') ? SPACES.militaire : SPACES.diplomatie);
const RANK_LABEL = { responsable: 'Responsable', adjoint: 'Adjoint', membre: 'Membre' };
const RANK_TONE = { responsable: 'accent', adjoint: 'ok', membre: '' };
export const STATUS_LABEL = {
  allie: 'Allié',
  neutre: 'Neutre',
  tendu: 'Tendu',
  hostile: 'Hostile',
  guerre: 'En guerre',
};
const STATUS_TONE = { allie: 'ok', neutre: '', tendu: 'warn', hostile: 'bad', guerre: 'bad' };
const ryo = (n) => `${Number(n || 0).toLocaleString('fr-FR')} ryô`;
const who = (u) => u.char_name || u.display_name || 'Système';
const rankPill = (r) => pill(RANK_LABEL[r] || r, RANK_TONE[r]);
const presence = (m) =>
  html`<span class="presence ${m.online ? 'on' : ''}" title="${m.online ? 'En ligne' : m.last_seen_at ? 'Vu ' + ago(m.last_seen_at) : 'Jamais connecté'}"></span>`;
const seen = (m) => (m.online ? 'En ligne' : m.last_seen_at ? `Vu ${ago(m.last_seen_at)}` : 'Jamais connecté');

/** Données de l'espace, gardées 20 s pour le menu latéral et les pages. */
export async function loadSpace(force = false) {
  const S = sp();
  if (!force && state.dip && state.dip.space === S.space && Date.now() - state.dip.at < 20000) return state.dip;
  state.dip = { ...(await api(`/spaces/${S.space}`)), space: S.space, at: Date.now() };
  return state.dip;
}

/** Rafraîchit une page tant qu'elle est affichée. */
function live(isCurrent, fn) {
  const t = setInterval(() => {
    if (!isCurrent() || !document.getElementById('main').contains(document.querySelector('[data-live]'))) {
      clearInterval(t);
      return;
    }
    if (!document.hidden) fn();
  }, LIVE_MS);
}

function feedItems(items) {
  return items.length
    ? html`${items.map(
        (a) => html`<li class="${a.kind}" data-id="${a.id}">
    ${a.user_id ? avatar(a, 28) : html`<span class="feed-sys">◆</span>`}
    <div><p>${a.kind === 'rapport' ? html`<b>${who(a)}</b> · ` : ''}${a.text}</p>
    <small>${a.pole ? html`${a.pole_icon || ''} ${a.pole} · ` : ''}${ago(a.at)}</small></div></li>`,
      )}`
    : html`<li class="muted">Aucune activité pour l'instant.</li>`;
}
function reportForm(poles) {
  return html`<form class="report" id="report"><textarea name="text" rows="2" maxlength="1000" placeholder="Rapport d'activité : ce qui a été fait, décidé, prévu…" required></textarea>
    <div class="row between">${poles.length ? html`<select name="pole">${options(poles, '', { empty: 'Fil général', value: (p) => p.key, label: (p) => `${p.icon || ''} ${p.name}` })}</select>` : html`<span></span>`}
    <button class="btn primary small" type="submit">Publier</button></div></form>`;
}

// ── Vue d'ensemble ───────────────────────────────────────────────────────
export async function overview(main, { isCurrent }) {
  const S = sp();
  const mil = S.space === 'militaire';
  const [s, locker, army] = await Promise.all([
    loadSpace(true),
    mil ? null : api('/locker/diplomatie').catch(() => null),
    mil ? api('/militaire/overview') : null,
  ]);
  const online = s.members.filter((m) => m.online).length;
  const myPoles = s.poles.filter((p) => p.access.rank);
  const allies = s.relations.filter((r) => r.status === 'allie').length;
  mount(
    main,
    html`<section class="page" data-live>
    <header class="page-head"><div><p class="eyebrow">Espace réservé</p><h1>${S.title}</h1>
      <p class="muted">${S.intro}</p></div>
      ${s.salon_id ? html`<a class="btn" href="#/messages/${s.salon_id}">Salon général</a>` : ''}</header>
    <div class="stats-row">
      <div class="stat"><b>${s.members.length}</b><small>membres</small></div>
      <div class="stat"><b class="ok-text" id="online-n">${online}</b><small>en ligne</small></div>
      <div class="stat"><b>${s.poles.length}</b><small>pôles</small></div>
      ${mil ? html`<div class="stat"><b>${army.operations.length}</b><small>opération(s) en cours</small></div>` : html`<div class="stat"><b>${allies}</b><small>village(s) allié(s)</small></div>`}
    </div>
    <div class="dip-grid">
      <div class="stack">
        <section class="card"><div class="card-head"><h2>Pôles</h2>${s.access.manage ? html`<button class="btn small" id="new-pole">Nouveau pôle</button>` : ''}</div>
          <div class="pole-grid">${s.poles.map(
            (
              p,
            ) => html`<a class="pole-card" href="${sp().base}/poles/${p.key}" style="--c:${p.color || 'var(--accent)'}">
            <span class="pole-ico">${glyph(p.icon || sp().icon)}</span><div class="grow"><h3>${p.name}</h3><p class="muted small clamp">${p.description || ''}</p>
            <small>${p.members} membre(s) · <span class="ok-text">${p.online} en ligne</span> · ${p.week} action(s) cette semaine</small></div>
            ${p.access.rank ? rankPill(p.access.rank) : p.visibility === 'prive' ? pill('Privé') : ''}</a>`,
          )}</div></section>
        <section class="card"><div class="card-head"><h2>Activité en direct</h2><small class="muted">mise à jour toutes les 15 s</small></div>
          ${reportForm(myPoles)}
          <ul class="feed" id="feed">${feedItems(s.activity)}</ul></section>
      </div>
      <div class="stack">
        ${locker ? lockerSummary(locker, 'diplomatie') : ''}
        ${
          mil
            ? armyCards(army)
            : html`<section class="card"><div class="card-head"><h2>Villages</h2><a class="small" href="#/diplomatie/relations">Tout voir →</a></div>
          <ul class="rel-mini">${s.relations.map((r) => html`<li><b>${r.name}</b><span class="muted small grow">${r.leader || ''}</span>${pill(STATUS_LABEL[r.status] || r.status, STATUS_TONE[r.status])}</li>`)}</ul></section>`
        }
        <section class="card"><h2>Membres</h2><ul class="presence-list" id="members">${membersMini(s.members)}</ul></section>
      </div>
    </div></section>`,
  );
  const feed = main.querySelector('#feed');
  onSubmit(main.querySelector('#report'), async (d, form) => {
    await api(`/spaces/${sp().space}/activity`, { method: 'POST', body: { text: d.text, pole: d.pole || null } });
    form.reset();
    await refresh();
  });
  const np = main.querySelector('#new-pole');
  if (np) np.onclick = () => poleForm();
  async function refresh() {
    const after = Number((feed.querySelector('[data-id]') || {}).dataset?.id || 0);
    const r = await api(`/spaces/${sp().space}/live?after=${after}`);
    if (r.activity.length) {
      feed.querySelector('.muted')?.remove();
      feed.insertAdjacentHTML('afterbegin', String(feedItems(r.activity)));
    }
    mount(main.querySelector('#members'), membersMini(r.members));
    main.querySelector('#online-n').textContent = r.members.filter((m) => m.online).length;
  }
  live(isCurrent, () => refresh().catch(() => {}));
}
/** Espace militaire : opérations, prochains cours militaires, escouades et bataillons liés. */
const CAT_LABEL = {
  instruction_militaire: 'Instruction militaire',
  reconnaissance: 'Reconnaissance',
  capture_drapeau: 'Capture de drapeau',
  tactique: 'Tactique',
};
function armyCards(a) {
  return html`
  <section class="card"><div class="card-head"><h2>${ico('crossed-swords')} Opérations</h2><a class="small" href="#/operations">Tout voir →</a></div>
    ${a.operations.length ? html`<ul class="army-list">${a.operations.map((o) => html`<li><a href="#/operations/${o.id}"><b>${o.name}</b><small>${fmtDateTime(o.starts_at)}${o.location ? ` · ${o.location}` : ''} · ${o.mobilized} mobilisé(s)</small></a>${o.rank ? pill('Rang ' + o.rank) : ''}</li>`)}</ul>` : html`<p class="muted small">Aucune opération en cours.</p>`}</section>
  <section class="card"><div class="card-head"><h2>${ico('scroll-unfurled')} Prochains cours militaires</h2><a class="small" href="#/cours">Programmer →</a></div>
    ${a.events.length ? html`<ul class="army-list">${a.events.map((e) => html`<li><a href="#/evenements/${e.id}"><b>${e.title}</b><small>${fmtDateTime(e.starts_at)}${e.instructor ? ` · ${e.instructor}` : ''} · ${e.registered}${e.capacity ? `/${e.capacity}` : ''} inscrit(s)</small></a>${pill(CAT_LABEL[e.category] || e.category, 'info')}</li>`)}</ul>` : html`<p class="muted small">Aucune séance prévue. Les cours de capture de drapeau, de reconnaissance et d'instruction militaire apparaissent ici dès qu'ils sont programmés.</p>`}
    <details class="mt"><summary class="small">Catalogue militaire (${a.courses.length} cours)</summary><ul class="army-list">${a.courses.map((c) => html`<li><a href="#/cours/${c.id}"><b>${c.title}</b><small>${CAT_LABEL[c.category] || c.category}${c.level ? ` · ${c.level}` : ''}</small></a></li>`)}</ul></details></section>
  <section class="card"><div class="card-head"><h2>${ico('flag-objective')} Escouades et captures de drapeau</h2><a class="small" href="#/escouades">Tout voir →</a></div>
    ${a.squads.length ? html`<ol class="army-list">${a.squads.map((q) => html`<li><a href="#/escouades/${q.id}"><b>${q.name}</b><small>${q.members} membre(s)${q.leader ? ` · Chef : ${q.leader}` : ''}</small></a><b class="xp">${q.xp} pts</b></li>`)}</ol>` : html`<p class="muted small">Aucune escouade.</p>`}</section>
  <section class="card"><div class="card-head"><h2>${ico('vertical-banner')} Bataillons de terrain</h2><a class="small" href="#/bataillons">Tout voir →</a></div>
    <div class="tags">${a.battalions.map((b) => html`<a class="bat-tag" href="#/bataillons/${b.id}" style="--c:${b.color}">${b.sigle ? html`<b class="sigle">${b.sigle}</b>` : ''}${b.name} <small>${b.members}</small></a>`)}</div></section>`;
}
const membersMini = (list) =>
  list.length
    ? html`${list.map((m) => html`<li><a href="#/ninjas/${m.id}" class="row">${avatar(m, 30)}${presence(m)}<span class="grow"><b>${who(m)}</b><br><small class="muted">${m.poles.map((p) => `${p.name} (${RANK_LABEL[p.rank]})`).join(' · ')}</small></span></a><small class="muted nowrap">${seen(m)}</small></li>`)}`
    : html`<li class="muted">Personne pour l'instant. La direction ajoute les membres depuis chaque pôle.</li>`;

function poleForm(p = null) {
  const m = modal(
    p ? 'Modifier le pôle' : 'Nouveau pôle',
    html`<form class="form" id="pf">
    <div class="grid-3"><label class="field"><span>Nom</span><input name="name" required maxlength="80" value="${p ? p.name : ''}"></label>
    <label class="field"><span>Icône</span>${iconInput('name="icon"', p ? p.icon || '' : '')}</label>${iconDatalist()}
    <label class="field"><span>Couleur</span><input type="color" name="color" value="${(p && p.color) || '#2e86c1'}"></label></div>
    <label class="field"><span>Description</span><textarea name="description" rows="3" maxlength="1000">${p ? p.description || '' : ''}</textarea></label>
    <label class="field"><span>Visibilité dans l'espace</span><select name="visibility">${options(['public', 'prive'], p ? p.visibility : 'public', { label: (v) => (v === 'public' ? `Visible de tous les membres de ${sp().of}` : 'Visible de ses seuls membres') })}</select></label>
    <div class="actions"><button class="btn primary" type="submit">${p ? 'Enregistrer' : 'Créer'}</button></div></form>`,
  );
  onSubmit(m.el.querySelector('#pf'), async (d) => {
    if (p) {
      await api(`${sp().api}/poles/${p.key}`, { method: 'PATCH', body: d });
      m.close();
      toast('Pôle modifié');
      location.reload();
      return;
    }
    const r = await api(`${sp().api}/poles`, { method: 'POST', body: d });
    m.close();
    state.dip = null;
    location.hash = `${sp().base}/poles/${r.key}`;
  });
}

// ── Un pôle ──────────────────────────────────────────────────────────────
export async function pole(main, { key, isCurrent }) {
  const p = await api(`${sp().api}/poles/${encodeURIComponent(key)}`);
  const a = p.access;
  const ranks = Object.keys(RANK_LABEL);
  mount(
    main,
    html`<section class="page" data-live style="--c:${p.color || 'var(--accent)'}">
    <a class="back" href="${sp().base}">← ${sp().title}</a>
    <header class="page-head pole-head"><div class="row"><span class="pole-ico big">${glyph(p.icon || sp().icon)}</span><div><p class="eyebrow">Pôle${p.visibility === 'prive' ? ' privé' : ''}</p><h1>${p.name}</h1><p class="muted">${p.description || ''}</p></div></div>
      <div class="row wrap">${a.rank ? rankPill(a.rank) : ''}
        ${p.conversation_id ? html`<a class="btn small" href="#/messages/${p.conversation_id}">Salon du pôle</a>` : ''}
        ${a.addMembers ? html`<button class="btn primary small" id="add">Ajouter un membre</button>` : ''}
        ${a.manage ? html`<button class="btn small" id="edit">Modifier</button>` : ''}
        ${a.rank ? html`<button class="btn ghost small" id="leave">Quitter</button>` : ''}</div></header>
    <section class="card"><div class="card-head"><h2>Membres (${p.members.length})</h2><small class="muted">activité des 7 derniers jours</small></div>
      <div class="table-wrap"><table class="table" id="members-table">${memberRows(p, ranks)}</table></div></section>
    ${
      a.enter
        ? html`<div class="grid-2 mt">
      <section class="card"><div class="card-head"><h2>Activité</h2><small class="muted">en direct</small></div>
        ${a.rank ? html`<form class="report" id="report"><textarea name="text" rows="2" maxlength="1000" placeholder="Rapport d'activité du pôle…" required></textarea><div class="row between"><span></span><button class="btn primary small" type="submit">Publier</button></div></form>` : ''}
        <ul class="feed" id="feed">${feedItems(p.activity)}</ul></section>
      <section class="card"><div class="card-head"><h2>Documents</h2>${a.rank || a.cadre ? html`<button class="btn small" id="new-doc">Nouveau</button>` : ''}</div>
        ${p.docs.length ? html`<ul class="doc-list">${p.docs.map((d) => html`<li><button class="link" data-doc="${d.id}"><b>${d.title}</b></button> ${d.access === 'cadres' ? pill('Cadres', 'warn') : ''}<br><small class="muted">${d.author || '—'} · ${ago(d.updated_at)}</small></li>`)}</ul>` : empty('Aucun document : procédures, comptes rendus, supports de formation…', '書')}
      </section></div>`
        : html`<p class="muted mt">L'activité, les documents et le salon de ce pôle sont réservés à ses membres.</p>`
    }
  </section>`,
  );
  const $ = (q) => main.querySelector(q);
  const reload = () => pole(main, { key, isCurrent });
  if ($('#edit')) $('#edit').onclick = () => poleForm(p);
  if ($('#add'))
    $('#add').onclick = () => {
      const m = modal(
        'Ajouter un membre',
        html`<form class="form" id="af"><div class="field"><span>Ninja</span>${userPicker()}</div>
      <div class="grid-3"><label class="field"><span>Rang</span><select name="rank" ${a.manage ? '' : 'disabled'}>${options(ranks, 'membre', { label: (r) => RANK_LABEL[r] })}</select></label>
      <label class="field"><span>Fonction (facultatif)</span><input name="title" maxlength="60" placeholder="Émissaire, archiviste…"></label></div>
      <div class="actions"><button class="btn primary" type="submit">Ajouter</button></div></form>`,
      );
      onSubmit(m.el.querySelector('#af'), async (d) => {
        if (!d.user_id) throw new Error('Choisis un ninja');
        await api(`${sp().api}/poles/${key}/members`, {
          method: 'POST',
          body: { user_id: Number(d.user_id), rank: d.rank || 'membre', title: d.title },
        });
        m.close();
        toast('Membre ajouté');
        state.dip = null;
        reload();
      });
    };
  if ($('#leave'))
    $('#leave').onclick = async () => {
      if (await confirmBox(`Quitter le pôle ${p.name} ?`)) {
        await api(`${sp().api}/poles/${key}/members/${state.me.id}`, { method: 'DELETE' }).catch(fail);
        state.dip = null;
        location.hash = sp().base;
      }
    };
  on(main, 'change', '[data-rank]', async (e, sel) => {
    await api(`${sp().api}/poles/${key}/members/${sel.dataset.rank}`, { method: 'PATCH', body: { rank: sel.value } })
      .then(() => toast('Rang modifié'))
      .catch(fail);
  });
  on(main, 'click', '[data-rm]', async (e, b) => {
    if (await confirmBox('Retirer ce membre du pôle ?', { danger: true })) {
      await api(`${sp().api}/poles/${key}/members/${b.dataset.rm}`, { method: 'DELETE' }).catch(fail);
      reload();
    }
  });
  on(main, 'click', '[data-doc]', (e, b) =>
    openDoc(
      p,
      p.docs.find((d) => d.id === Number(b.dataset.doc)),
      reload,
    ),
  );
  if ($('#new-doc')) $('#new-doc').onclick = () => openDoc(p, null, reload);
  const feed = $('#feed');
  if ($('#report'))
    onSubmit($('#report'), async (d, form) => {
      await api(`/spaces/${sp().space}/activity`, { method: 'POST', body: { text: d.text, pole: key } });
      form.reset();
      await refresh();
    });
  async function refresh() {
    const after = Number((feed.querySelector('[data-id]') || {}).dataset?.id || 0);
    const r = await api(`${sp().api}/poles/${key}/live?after=${after}`);
    if (r.activity.length) {
      feed.querySelector('.muted')?.remove();
      feed.insertAdjacentHTML('afterbegin', String(feedItems(r.activity)));
    }
    mount($('#members-table'), memberRows({ ...p, members: r.members }, ranks));
  }
  if (feed) live(isCurrent, () => refresh().catch(() => {}));
}
function memberRows(p, ranks) {
  const a = p.access;
  if (!p.members.length) return html`<tr><td class="muted">Aucun membre pour l'instant.</td></tr>`;
  return html`<thead><tr><th>Membre</th><th>Rang</th><th>Fonction</th><th>Présence</th><th>Actions (7 j)</th><th>Dernière action</th><th></th></tr></thead><tbody>
    ${p.members.map(
      (m) => html`<tr><td><a href="#/ninjas/${m.id}" class="row">${avatar(m, 28)}${presence(m)}<b>${who(m)}</b></a></td>
      <td>${a.manage ? html`<select data-rank="${m.id}">${options(ranks, m.rank, { label: (r) => RANK_LABEL[r] })}</select>` : rankPill(m.rank)}</td>
      <td>${m.title || ''}</td><td class="nowrap ${m.online ? 'ok-text' : 'muted'}">${seen(m)}</td>
      <td>${m.week}</td><td class="muted nowrap">${m.last_action ? ago(m.last_action) : '—'}</td>
      <td>${a.manage || (a.addMembers && m.rank === 'membre') ? html`<button class="icon-btn" data-rm="${m.id}" aria-label="Retirer">✕</button>` : ''}</td></tr>`,
    )}</tbody>`;
}
function openDoc(p, d, reload) {
  const editable = !d || d.author === (state.me.char_name || state.me.display_name) || p.access.cadre;
  if (d && !editable) {
    modal(d.title, html`<div class="prose">${nl2br(d.body || '')}</div>`, { wide: true });
    return;
  }
  const m = modal(
    d ? d.title : 'Nouveau document',
    html`<form class="form" id="df">
    <label class="field"><span>Titre</span><input name="title" required maxlength="120" value="${d ? d.title : ''}"></label>
    <label class="field"><span>Contenu</span><textarea name="body" rows="12" maxlength="20000">${d ? d.body || '' : ''}</textarea></label>
    <label class="field"><span>Qui peut le lire</span><select name="access">${options(p.access.cadre ? ['membres', 'cadres'] : ['membres'], d ? d.access : 'membres', { label: (v) => (v === 'cadres' ? 'Cadres du pôle seulement (responsable, adjoints)' : 'Tous les membres du pôle') })}</select></label>
    <div class="actions">${d ? html`<button class="btn danger" type="button" id="del">Supprimer</button>` : ''}<button class="btn primary" type="submit">Enregistrer</button></div></form>`,
    { wide: true },
  );
  onSubmit(m.el.querySelector('#df'), async (x) => {
    await api(d ? `${sp().api}/poles/${p.key}/docs/${d.id}` : `${sp().api}/poles/${p.key}/docs`, {
      method: d ? 'PATCH' : 'POST',
      body: x,
    });
    m.close();
    toast('Document enregistré');
    reload();
  });
  const del = m.el.querySelector('#del');
  if (del)
    del.onclick = async () => {
      await api(`${sp().api}/poles/${p.key}/docs/${d.id}`, { method: 'DELETE' }).catch(fail);
      m.close();
      reload();
    };
}

// ── Relations avec les villages ─────────────────────────────────────────
export async function relations(main) {
  const r = await api('/relations');
  mount(
    main,
    html`<section class="page">
    <header class="page-head"><div><p class="eyebrow">Diplomatie</p><h1>Relations avec les villages</h1><p class="muted">État des relations, dirigeants connus et notes. Mis à jour par les responsables de pôle et la direction.</p></div>
      ${r.can_edit ? html`<button class="btn primary" id="add">Suivre un village</button>` : ''}</header>
    <div class="rel-grid">${r.relations.map(
      (v) => html`<article class="card rel-card ${v.status}">
      <div class="card-head"><h2>${v.name}</h2>${pill(STATUS_LABEL[v.status] || v.status, STATUS_TONE[v.status])}</div>
      <p class="small"><span class="muted">Dirigeant :</span> ${v.leader || html`<span class="muted">non renseigné</span>`}</p>
      ${v.summary ? html`<p class="small">${nl2br(v.summary)}</p>` : html`<p class="muted small">Aucune note.</p>`}
      <div class="row between"><small class="muted">Mis à jour ${ago(v.updated_at)}</small>${r.can_edit ? html`<button class="btn small" data-edit="${v.id}">Modifier</button>` : ''}</div></article>`,
    )}</div>
  </section>`,
  );
  const form = (v) => {
    const m = modal(
      v ? v.name : 'Suivre un village',
      html`<form class="form" id="rf">
      ${v ? '' : html`<label class="field"><span>Village</span><input name="name" required maxlength="60"></label>`}
      <div class="grid-3"><label class="field"><span>Statut</span><select name="status">${options(r.statuses, v ? v.status : 'neutre', { label: (s) => STATUS_LABEL[s] || s })}</select></label>
      <label class="field"><span>Dirigeant</span><input name="leader" maxlength="120" value="${v ? v.leader || '' : ''}"></label></div>
      <label class="field"><span>Notes</span><textarea name="summary" rows="5" maxlength="4000">${v ? v.summary || '' : ''}</textarea></label>
      <div class="actions">${v ? html`<button class="btn danger" type="button" id="del">Ne plus suivre</button>` : ''}<button class="btn primary" type="submit">Enregistrer</button></div></form>`,
    );
    onSubmit(m.el.querySelector('#rf'), async (d) => {
      await api(v ? `/relations/${v.id}` : '/relations', { method: v ? 'PATCH' : 'POST', body: d });
      m.close();
      relations(main);
    });
    const del = m.el.querySelector('#del');
    if (del)
      del.onclick = async () => {
        if (await confirmBox(`Ne plus suivre ${v.name} ?`, { danger: true })) {
          await api(`/relations/${v.id}`, { method: 'DELETE' }).catch(fail);
          m.close();
          relations(main);
        }
      };
  };
  const add = main.querySelector('#add');
  if (add) add.onclick = () => form(null);
  on(main, 'click', '[data-edit]', (e, b) => form(r.relations.find((v) => v.id === Number(b.dataset.edit))));
}

// ── Trésorerie ──────────────────────────────────────────────────────────
export async function treasury(main, { query = {} }) {
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v)).toString();
  const t = await api('/treasury' + (qs ? '?' + qs : ''));
  const max = Math.max(1, ...t.by_category.map((c) => Math.max(c.income, c.spent)));
  mount(
    main,
    html`<section class="page">
    <header class="page-head"><div><p class="eyebrow">Diplomatie · Administration</p><h1>Trésorerie</h1><p class="muted">Tous les fonds qui ont bougé : entrées (+) et sorties (−), en ryô.</p></div></header>
    <div class="stats-row">
      <div class="stat"><b class="${t.balance < 0 ? 'bad-text' : ''}">${ryo(t.balance)}</b><small>solde</small></div>
      <div class="stat"><b class="ok-text">+${ryo(t.month_in)}</b><small>entrées ce mois-ci</small></div>
      <div class="stat"><b class="bad-text">−${ryo(t.month_out)}</b><small>sorties ce mois-ci</small></div>
    </div>
    <div class="grid-2">
      ${
        t.can_manage
          ? html`<section class="card"><h2>Enregistrer un mouvement</h2><form class="form" id="tf">
        <div class="grid-3"><label class="field"><span>Sens</span><select name="dir"><option value="1">Entrée (+)</option><option value="-1">Sortie (−)</option></select></label>
        <label class="field"><span>Montant (ryô)</span><input name="amount" type="number" min="1" step="1" required></label>
        <label class="field"><span>Date</span><input name="at" type="date" value="${new Date().toISOString().slice(0, 10)}"></label></div>
        <label class="field"><span>Libellé</span><input name="label" required maxlength="200" placeholder="Prime de mission, achat de matériel…"></label>
        <div class="grid-3"><label class="field"><span>Catégorie</span><select name="category">${options(t.categories, '', { empty: '—' })}</select></label>
        <label class="field"><span>Pôle concerné</span><select name="pole_id">${options(t.poles, '', { empty: '—', value: (p) => p.id, label: (p) => p.name })}</select></label></div>
        <div class="actions"><button class="btn primary" type="submit">Enregistrer</button></div></form></section>`
          : ''
      }
      <section class="card"><h2>Par catégorie</h2>${
        t.by_category.length
          ? html`<div class="bars">${t.by_category.map(
              (c) => html`<div class="tr-cat"><span>${c.category}</span>
        <div class="bar" title="Entrées"><span style="width:${(c.income / max) * 100}%;--c:var(--ok)"></span></div>
        <div class="bar" title="Sorties"><span style="width:${(c.spent / max) * 100}%;--c:var(--bad)"></span></div>
        <small class="muted">+${ryo(c.income)} · −${ryo(c.spent)}</small></div>`,
            )}</div>`
          : empty('Aucun mouvement enregistré.', '銭')
      }</section>
    </div>
    <section class="card mt"><div class="card-head"><h2>Mouvements</h2>
      <form class="row wrap" id="filters"><select name="category">${options(t.categories, query.category, { empty: 'Toutes catégories' })}</select>
        <select name="pole">${options(t.poles, query.pole, { empty: 'Tous les pôles', value: (p) => p.id, label: (p) => p.name })}</select></form></div>
      ${
        t.moves.length
          ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Libellé</th><th>Catégorie</th><th>Pôle</th><th>Par</th><th class="num">Montant</th>${t.can_manage ? html`<th></th>` : ''}</tr></thead><tbody>
        ${t.moves.map(
          (
            m,
          ) => html`<tr><td class="nowrap">${new Date(m.at).toLocaleDateString('fr-FR')}</td><td>${m.label}</td><td>${m.category || ''}</td><td>${m.pole || ''}</td><td>${m.author || ''}</td>
          <td class="num nowrap ${m.amount < 0 ? 'bad-text' : 'ok-text'}">${m.amount > 0 ? '+' : '−'}${ryo(Math.abs(m.amount))}</td>
          ${t.can_manage ? html`<td><button class="icon-btn" data-del="${m.id}" aria-label="Annuler">✕</button></td>` : ''}</tr>`,
        )}</tbody></table></div>`
          : html`<p class="muted">Aucun mouvement.</p>`
      }
    </section></section>`,
  );
  const tf = main.querySelector('#tf');
  if (tf)
    onSubmit(tf, async (d) => {
      await api('/treasury', {
        method: 'POST',
        body: {
          amount: Number(d.dir) * Number(d.amount),
          label: d.label,
          category: d.category || null,
          pole_id: d.pole_id ? Number(d.pole_id) : null,
          at: d.at,
        },
      });
      toast('Mouvement enregistré');
      treasury(main, { query });
    });
  main.querySelector('#filters').addEventListener('change', (e) => {
    const f = Object.fromEntries(new FormData(e.currentTarget));
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    location.hash = '#/diplomatie/tresorerie' + (q ? '?' + q : '');
  });
  on(main, 'click', '[data-del]', async (e, b) => {
    if (
      await confirmBox("Annuler ce mouvement ? Il sera retiré des comptes (l'annulation reste au journal).", {
        danger: true,
      })
    ) {
      await api(`/treasury/${b.dataset.del}`, { method: 'DELETE' }).catch(fail);
      treasury(main, { query });
    }
  });
}

// ── Pouvoirs : qui peut faire quoi ──────────────────────────────────────
export async function powers(main) {
  const s = await loadSpace();
  const Y = html`<span class="ok-text">✔</span>`;
  const N = html`<span class="muted">—</span>`;
  const rows = [
    ["Entrer dans l'espace, voir les villages et les membres", Y, Y, Y, Y],
    ["Lire l'activité, les documents et le salon de son pôle", Y, Y, Y, Y],
    ["Publier un rapport d'activité, écrire dans le salon", Y, Y, Y, Y],
    ['Lire les documents réservés aux cadres', Y, Y, Y, N],
    ['Ajouter des membres à son pôle', Y, Y, Y, N],
    ['Nommer un responsable ou un adjoint, modifier le pôle', Y, Y, N, N],
    ['Mettre à jour les relations avec les villages', Y, Y, N, N],
    ['Consulter la trésorerie', Y, Y, Y, html`<small>Administration</small>`],
    [
      'Enregistrer un mouvement de fonds',
      Y,
      html`<small>Administration</small>`,
      html`<small>Administration</small>`,
      N,
    ],
    ['Créer ou supprimer un pôle', Y, N, N, N],
  ];
  mount(
    main,
    html`<section class="page">
    <header class="page-head"><div><p class="eyebrow">Diplomatie</p><h1>Pouvoirs</h1><p class="muted">Qui peut faire quoi dans l'espace. Les rôles de Kunren (ninja, instructeur, chef, commandement) ne donnent ici aucun pouvoir : seuls comptent le rang dans un pôle et les droits « Diplomatie » donnés par l'administrateur.</p></div></header>
    <section class="card"><div class="table-wrap"><table class="table matrix-table"><thead><tr><th>Action</th><th>Direction</th><th>Responsable</th><th>Adjoint</th><th>Membre</th></tr></thead>
      <tbody>${rows.map((r) => html`<tr><td>${r[0]}</td>${r.slice(1).map((c) => html`<td class="center">${c}</td>`)}</tr>`)}</tbody></table></div></section>
    <div class="grid-2 mt">
      <section class="card"><h2>Direction de la diplomatie</h2><p class="muted small">Comptes qui ont le droit « Diplomatie : diriger l'espace » (Administration › Droits).</p>
        <ul class="presence-list">${s.directors.map((u) => html`<li><a href="#/ninjas/${u.id}" class="row">${avatar(u, 28)}<b>${who(u)}</b></a></li>`)}</ul></section>
      <section class="card"><h2>Cadres des pôles</h2>
        <ul class="presence-list">${s.members.flatMap((m) => m.poles.filter((p) => p.rank !== 'membre').map((p) => html`<li><a href="#/ninjas/${m.id}" class="row">${avatar(m, 28)}<span class="grow"><b>${who(m)}</b><br><small class="muted">${p.name}</small></span></a>${rankPill(p.rank)}</li>`))}</ul>
        ${s.members.some((m) => m.poles.some((p) => p.rank !== 'membre')) ? '' : html`<p class="muted small">Aucun responsable ni adjoint nommé.</p>`}</section>
    </div></section>`,
  );
}
