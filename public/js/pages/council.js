// Conseil stratégique : vue d'ensemble, ordres de mission, réunions, votes, membres.
// Les pages « Ordres de mission » (#/ordres) servent aussi aux instructeurs et chefs de bataillon qui reçoivent les ordres.
import {
  api,
  state,
  html,
  raw,
  mount,
  fmtDateTime,
  fmtFull,
  ago,
  status,
  pill,
  empty,
  nl2br,
  avatar,
  userLink,
  batTag,
  batChip,
  toast,
  fail,
  modal,
  confirmBox,
  onSubmit,
  options,
  userPicker,
  on,
  subnav,
  toLocalInput,
  orderKinds,
  orderKindLabel,
  PRIORITY,
  priorityPill,
} from '../lib.js';
import { refreshMe } from '../app.js';
import { eventForm } from './courses.js';

const RANKS = { president: 'Présidence', conseiller: 'Conseiller', observateur: 'Observateur' };
const ORDER_STATUS = {
  brouillon: ['Brouillon', ''],
  emis: ['Émis, en attente de réception', 'warn'],
  accuse: ['Reçu', 'info'],
  en_cours: ['En cours', 'warn'],
  accompli: ['Accompli', 'ok'],
  echec: ['Échec', 'bad'],
  annule: ['Annulé', 'bad'],
};
const orderStatus = (s) => pill(...(ORDER_STATUS[s] || [s, '']));

/** En-tête commun aux pages du Conseil. */
function head(title, sub, active, access, actions = '') {
  return html`<header class="page-head council-head"><div><p class="eyebrow">Conseil stratégique</p><h1>${title}</h1>${sub ? html`<p class="muted">${sub}</p>` : ''}</div>
      <div class="row wrap">${actions}</div></header>
    ${subnav(
      [
        {
          items: [
            { key: 'conseil', label: "Vue d'ensemble", href: '#/conseil' },
            { key: 'ordres', label: 'Ordres de mission', href: '#/conseil/ordres' },
            { key: 'reunions', label: 'Réunions', href: '#/conseil/reunions' },
            { key: 'votes', label: 'Votes', href: '#/conseil/votes' },
            { key: 'membres', label: 'Membres', href: '#/conseil/membres' },
          ],
        },
      ],
      active,
    )}
    ${access && !access.member ? html`<p class="hint">Tu consultes le Conseil sans en être membre${access.order ? ' (tu peux émettre des ordres)' : ''}.</p>` : ''}`;
}

/** Carte résumée d'un ordre. */
function orderCard(o) {
  const targets = [
    ...(o.battalions || []).map((b) => batChip(b)),
    ...(o.people || []).map((p) => pill(p.char_name || p.display_name)),
    o.to_instructors ? pill('Corps des instructeurs', 'accent') : '',
  ];
  return html`<a class="order-card prio-${o.priority}" href="#/ordres/${o.id}">
    <div class="order-top"><span class="order-ref">${o.ref || 'Brouillon'}</span>${orderStatus(o.status)}${priorityPill(o.priority)}${o.overdue ? pill('En retard', 'bad') : ''}</div>
    <h3>${o.title}</h3>
    <p class="small muted">${orderKindLabel(o.kind)}${o.rank ? ` · rang ${o.rank}` : ''}${o.deadline ? ` · échéance ${fmtDateTime(o.deadline)}` : ''}${o.location ? ` · ${o.location}` : ''}</p>
    ${targets.length ? html`<div class="row wrap small order-targets">${targets}</div>` : ''}
    ${o.last ? html`<p class="small order-last"><b>${o.last.author || 'Système'}</b> · ${o.last.text.length > 110 ? o.last.text.slice(0, 108) + '…' : o.last.text} <span class="muted">${ago(o.last.at)}</span></p>` : ''}
  </a>`;
}

// ── Vue d'ensemble ───────────────────────────────────────────────────────
export async function overview(main) {
  const d = await api('/council');
  const a = d.access;
  const cats = state.meta.settings.battalionCategories || [];
  const byCat = [...cats, null]
    .map((c) => ({
      title: c || 'Autres',
      rows: d.battalions.filter((b) => (c ? b.category === c : !cats.includes(b.category))),
    }))
    .filter((g) => g.rows.length);
  mount(
    main,
    html`<section class="page">
    ${head(
      'Le Conseil',
      'Lieu de réunion du Conseil : on y décide, on y vote et on y donne les ordres aux bataillons et aux instructeurs.',
      'conseil',
      a,
      html`${d.salon ? html`<a class="btn ghost" href="#/messages/${d.salon}">Salon du Conseil</a>` : ''}${a.order ? html`<button class="btn primary" id="new-order">Rédiger un ordre</button>` : ''}`,
    )}
    <div class="stats-row">
      <div class="stat ${d.stats.waiting ? 'warn' : ''}"><b>${d.stats.waiting}</b><small>ordres en attente de réception</small></div>
      <div class="stat"><b>${d.stats.running}</b><small>ordres en cours</small></div>
      <div class="stat ${d.stats.overdue ? 'bad' : ''}"><b>${d.stats.overdue}</b><small>en retard</small></div>
      <div class="stat"><b>${d.stats.done}</b><small>accomplis</small></div>
      <div class="stat"><b>${d.stats.draft}</b><small>brouillons</small></div>
    </div>
    <div class="grid-2 top-aligned">
      <section class="card"><header class="card-head"><h2>Ordres ouverts</h2><a class="small" href="#/conseil/ordres">Tous les ordres</a></header>
        ${d.orders.length ? html`<div class="order-list">${d.orders.map(orderCard)}</div>` : empty("Aucun ordre en cours. Le Conseil n'a encore rien demandé.", '令')}</section>
      <div class="stack">
        <section class="card"><header class="card-head"><h2>Prochaines réunions</h2><a class="small" href="#/conseil/reunions">Toutes</a></header>
          ${
            d.meetings.length
              ? html`<ul class="list">${d.meetings.map((m) => html`<li><a href="#/conseil/reunions"><b>${m.title}</b><small>${fmtDateTime(m.starts_at)}${m.location ? ` · ${m.location}` : ''} · ${m.present} présent(s) annoncé(s)</small></a></li>`)}</ul>`
              : html`<p class="muted small">Aucune réunion prévue.</p>`
          }</section>
        <section class="card"><header class="card-head"><h2>Votes ouverts</h2><a class="small" href="#/conseil/votes">Tous</a></header>
          ${
            d.proposals.length
              ? html`<ul class="list">${d.proposals.map((p) => html`<li><a href="#/conseil/votes"><b>${p.title}</b><small>${p.tally.pour} pour · ${p.tally.contre} contre · ${p.tally.abstention} abstention(s)${p.my_vote ? ` · ton vote : ${p.my_vote}` : a.vote ? " · tu n'as pas voté" : ''}</small></a></li>`)}</ul>`
              : html`<p class="muted small">Aucun vote en cours.</p>`
          }</section>
        <section class="card"><header class="card-head"><h2>Membres (${d.members.length})</h2><a class="small" href="#/conseil/membres">Gérer</a></header>
          ${
            d.members.length
              ? html`<div class="council-members">${d.members.map((m) => html`<a class="council-member" href="#/ninjas/${m.id}">${avatar(m, 32)}<span><b>${m.char_name || m.display_name}</b><small>${m.title || RANKS[m.rank]}${m.grade ? ` · ${m.grade}` : ''}</small></span></a>`)}</div>`
              : html`<p class="muted small">Personne n'est encore nommé au Conseil.</p>`
          }</section>
      </div>
    </div>
    <section class="card mt-l council-board"><header class="card-head"><h2>Les bataillons vus du Conseil</h2><span class="muted small">Effectifs, ordres en cours et dernier entraînement</span></header>
      ${byCat.map(
        (
          g,
        ) => html`<h3 class="cat-title">${g.title}</h3><div class="table-wrap"><table class="table"><thead><tr><th>Bataillon</th><th>Chef</th><th>Membres</th><th>Ordres en cours</th><th>Dernier entraînement</th><th></th></tr></thead>
        <tbody>${g.rows.map(
          (
            b,
          ) => html`<tr><td>${batTag(b)}</td><td class="small">${b.chief || html`<span class="muted">—</span>`}</td><td>${b.members}</td>
          <td>${b.open_orders ? pill(String(b.open_orders), 'warn') : html`<span class="muted">0</span>`}</td><td class="small">${b.last_training ? ago(b.last_training) : html`<span class="muted">jamais</span>`}</td>
          <td>${a.order ? html`<button class="btn small ghost" data-order-bat="${b.id}">Donner un ordre</button>` : ''}</td></tr>`,
        )}</tbody></table></div>`,
      )}
    </section>
  </section>`,
  );
  const n = main.querySelector('#new-order');
  if (n) n.onclick = () => orderForm(null);
  on(main, 'click', '[data-order-bat]', (e, b) => orderForm(null, { battalion_ids: [Number(b.dataset.orderBat)] }));
}

// ── Liste des ordres (Conseil) ───────────────────────────────────────────
export async function orders(main, { query }) {
  const filter = query.statut || 'ouverts';
  const [d, list] = await Promise.all([
    api('/council'),
    api(`/council/orders?scope=all${filter === 'tous' ? '' : `&status=${filter}`}`),
  ]);
  const F = { ouverts: 'Ouverts', brouillon: 'Brouillons', clos: 'Clos', tous: 'Tous' };
  mount(
    main,
    html`<section class="page">
    ${head(
      'Ordres de mission',
      'Chaque ordre part vers des bataillons, des ninjas nommés ou tout le corps des instructeurs. Les destinataires accusent réception et rendent compte.',
      'ordres',
      d.access,
      d.access.order ? html`<button class="btn primary" id="new-order">Rédiger un ordre</button>` : '',
    )}
    <div class="seg">${Object.entries(F).map(([k, l]) => html`<a class="${k === filter ? 'on' : ''}" href="#/conseil/ordres?statut=${k}">${l}</a>`)}</div>
    ${list.length ? html`<div class="order-list mt">${list.map(orderCard)}</div>` : empty('Aucun ordre dans cette liste.', '令')}
  </section>`,
  );
  const n = main.querySelector('#new-order');
  if (n) n.onclick = () => orderForm(null);
}

// ── Mes ordres (destinataires : instructeurs, chefs, ninjas nommés) ─────
export async function myOrders(main) {
  if (!state.me) {
    const e = new Error('Connexion requise');
    e.status = 401;
    throw e;
  }
  const list = await api('/council/orders');
  const open = list.filter((o) => ['emis', 'accuse', 'en_cours'].includes(o.status));
  const closed = list.filter((o) => !open.includes(o));
  mount(
    main,
    html`<section class="page">
    <header class="page-head"><div><p class="eyebrow">Encadrement</p><h1>Ordres de mission</h1>
      <p class="muted">Les ordres du Conseil stratégique dont tu réponds (comme chef de bataillon, instructeur ou nommément) ou qui concernent ton bataillon.
      Accuse réception, passe l'ordre en cours, programme une séance si besoin, puis rends compte.</p></div>
      ${state.me.council ? html`<a class="btn ghost" href="#/conseil/ordres">Tous les ordres du Conseil</a>` : ''}</header>
    <h2 class="section-title">À traiter (${open.length})</h2>
    ${open.length ? html`<div class="order-list">${open.map(orderCard)}</div>` : empty("Aucun ordre en attente. Le Conseil ne t'a rien demandé pour le moment.", '令')}
    ${closed.length ? html`<details class="mt-l"><summary>Ordres clos (${closed.length})</summary><div class="order-list mt">${closed.map(orderCard)}</div></details>` : ''}
  </section>`,
  );
}

// ── Détail d'un ordre ────────────────────────────────────────────────────
export async function order(main, { id }) {
  const o = await api(`/council/orders/${id}`);
  const c = o.can;
  const back =
    o.relation === 'council'
      ? html`<a class="back" href="#/conseil/ordres">← Ordres du Conseil</a>`
      : html`<a class="back" href="#/ordres">← Mes ordres</a>`;
  const LOG = { statut: 'Suivi', rapport: 'Rapport', commentaire: 'Message' };
  mount(
    main,
    html`<section class="page">
    ${back}
    <header class="order-hero prio-${o.priority}">
      <div class="row wrap"><span class="order-ref big">${o.ref || 'Brouillon'}</span>${orderStatus(o.status)}${priorityPill(o.priority)}${o.overdue ? pill('En retard', 'bad') : ''}${o.confidential ? pill('Confidentiel') : ''}</div>
      <h1>${o.title}</h1>
      <p class="muted">${orderKindLabel(o.kind)}${o.rank ? ` · mission de rang ${o.rank}` : ''}${o.location ? ` · ${o.location}` : ''}${o.issuer ? ` · émis par ${o.issuer} ${ago(o.issued_at)}` : ''}</p>
      ${o.deadline ? html`<p><b>Échéance :</b> ${fmtFull(o.deadline)}</p>` : ''}
    </header>
    <div class="toolbar">
      ${c.issue ? html`<button class="btn primary small" data-act="issue">Émettre l'ordre</button>` : ''}
      ${c.respond && o.status === 'emis' ? html`<button class="btn primary small" data-st="accuse">Accuser réception</button>` : ''}
      ${c.respond && ['emis', 'accuse'].includes(o.status) ? html`<button class="btn small ghost" data-st="en_cours">Passer en cours</button>` : ''}
      ${c.respond ? html`<button class="btn small ghost" data-st="accompli">Ordre accompli</button><button class="btn small ghost" data-st="echec">Signaler un échec</button>` : ''}
      ${c.event ? html`<button class="btn small ghost" data-act="event">Programmer une séance</button>` : ''}
      ${c.operation ? html`<button class="btn small ghost" data-act="operation">En faire une opération</button>` : ''}
      ${c.edit ? html`<button class="btn small ghost" data-act="edit">Modifier</button>` : ''}
      ${c.cancel ? html`<button class="btn small danger" data-st="annule">Annuler l'ordre</button>` : ''}
    </div>
    <div class="grid-2 top-aligned">
      <section class="card"><h2>Ordre</h2>
        ${o.objective ? html`<h3>Objectif</h3><p>${nl2br(o.objective)}</p>` : ''}
        ${o.details ? html`<h3>Consignes</h3><p>${nl2br(o.details)}</p>` : ''}
        ${!o.objective && !o.details ? html`<p class="muted">Pas de consigne détaillée.</p>` : ''}
        ${o.report ? html`<h3>Dernier rapport</h3><blockquote class="report">${nl2br(o.report)}</blockquote>` : ''}
      </section>
      <section class="card"><h2>Destinataires</h2>
        ${o.battalions.length ? html`<h3>Bataillons</h3><ul class="list">${o.battalions.map((b) => html`<li>${batTag(b)}<small class="muted">${b.chief ? `Chef : ${b.chief}` : 'Pas de chef nommé'}</small></li>`)}</ul>` : ''}
        ${o.people.length ? html`<h3>Ninjas nommés</h3><div class="stack">${o.people.map((p) => userLink(p))}</div>` : ''}
        ${o.to_instructors ? html`<p>${pill('Tout le corps des instructeurs', 'accent')}</p>` : ''}
        ${o.operation_id ? html`<h3>Opération liée</h3><p><a href="#/operations/${o.operation_id}">${o.operation_name}</a> ${status(o.operation_status)}</p>` : ''}
        ${o.event_id ? html`<h3>Séance liée</h3><p><a href="#/evenements/${o.event_id}">${o.event_title}</a> <small class="muted">${fmtDateTime(o.event_starts_at)}</small></p>` : ''}
        ${o.responsible ? html`<p class="ok-text small mt">Tu réponds de cet ordre.</p>` : o.relation === 'informed' ? html`<p class="muted small mt">Ton bataillon est concerné par cet ordre.</p>` : ''}
      </section>
    </div>
    <section class="card mt-l"><h2>Suivi de l'ordre</h2>
      <ol class="timeline order-log">${o.log.map((l) => html`<li class="log-${l.kind}"><span class="tl-dot"></span><div><b>${l.char_name || l.display_name || 'Système'}</b> <span class="pill small">${LOG[l.kind] || l.kind}</span> <small class="muted">${fmtFull(l.at)}</small><p>${nl2br(l.text)}</p></div></li>`)}</ol>
      ${
        c.report
          ? html`<form class="form mt" id="lf"><label class="field"><span>Écrire au Conseil et aux responsables</span><textarea name="text" rows="3" maxlength="6000" required placeholder="Point d'étape, question, compte rendu…"></textarea></label>
        <div class="actions"><label class="check"><input type="checkbox" name="rapport"><span>C'est un rapport (remplace le dernier rapport de l'ordre)</span></label><button class="btn primary" type="submit">Envoyer</button></div></form>`
          : ''
      }
    </section>
  </section>`,
  );
  const reload = async () => {
    await refreshMe();
    order(main, { id });
  };
  on(main, 'click', '[data-st]', async (e, b) => {
    const st = b.dataset.st;
    const needText = st === 'echec' || st === 'annule';
    const text = await confirmBox(
      {
        accuse: 'Accuser réception de cet ordre ?',
        en_cours: "Passer l'ordre en cours ?",
        accompli: "Déclarer l'ordre accompli ?",
        echec: "Signaler que l'ordre n'a pas pu aboutir ?",
        annule: 'Annuler cet ordre ? Les responsables seront prévenus.',
      }[st],
      {
        danger: st === 'annule' || st === 'echec',
        input: needText ? 'Explication (obligatoire)' : 'Commentaire (facultatif)',
      },
    );
    if (text === false || (needText && !text)) {
      if (needText && text === '') toast('Une explication est demandée', 'bad');
      return;
    }
    try {
      await api(`/council/orders/${id}/status`, { method: 'POST', body: { status: st, text: text || null } });
      toast('Ordre mis à jour');
      reload();
    } catch (err) {
      fail(err);
    }
  });
  on(main, 'click', '[data-act]', async (e, b) => {
    const act = b.dataset.act;
    if (act === 'issue') {
      if (!(await confirmBox('Émettre cet ordre ? Ses destinataires seront prévenus aussitôt.', { ok: 'Émettre' })))
        return;
      try {
        const r = await api(`/council/orders/${id}/issue`, { method: 'POST' });
        toast(`Ordre ${r.ref} émis`);
        reload();
      } catch (err) {
        fail(err);
      }
    }
    if (act === 'edit') orderForm(o, null, reload);
    if (act === 'event') eventForm({ order: o, done: reload });
    if (act === 'operation') {
      const m = modal(
        'En faire une opération',
        html`<form class="form" id="opf">
        <p class="muted">Une opération est créée à partir de l'ordre (nom, objectifs, rang, lieu).${o.battalions.length ? ` Les bataillons visés peuvent être mobilisés tout de suite : ${o.battalions.map((x) => x.name).join(', ')}.` : ''}</p>
        <label class="field"><span>Date de départ</span><input type="datetime-local" name="starts_at" value="${toLocalInput(o.deadline || Date.now() + 864e5)}"></label>
        ${o.battalions.length ? html`<label class="check"><input type="checkbox" name="mobilize" checked><span>Mobiliser les bataillons visés (chaque membre est prévenu)</span></label>` : ''}
        <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn primary" type="submit">Créer l'opération</button></div></form>`,
      );
      onSubmit(m.el.querySelector('#opf'), async (d) => {
        const r = await api(`/council/orders/${id}/operation`, {
          method: 'POST',
          body: { starts_at: d.starts_at, mobilize: d.mobilize !== false },
        });
        m.close();
        toast(r.mobilized ? `Opération créée, ${r.mobilized} ninja(s) mobilisé(s)` : 'Opération créée');
        location.hash = `#/operations/${r.id}`;
      });
    }
  });
  const lf = main.querySelector('#lf');
  if (lf)
    onSubmit(lf, async (d) => {
      await api(`/council/orders/${id}/log`, {
        method: 'POST',
        body: { text: d.text, kind: d.rapport ? 'rapport' : 'commentaire' },
      });
      toast('Envoyé');
      reload();
    });
}

/** Rédaction ou modification d'un ordre. preset : valeurs de départ (ex. un bataillon choisi depuis le tableau). */
export async function orderForm(o, preset = null, done = null) {
  const bats = await api('/battalions');
  const s = state.meta.settings;
  const cats = s.battalionCategories || [];
  const chosen = new Set((o ? o.battalions.map((b) => b.id) : (preset && preset.battalion_ids) || []).map(String));
  const people = new Map((o ? o.people : []).map((p) => [p.id, p.char_name || p.display_name]));
  const groups = [...cats, null]
    .map((c) => ({
      title: c || 'Autres',
      rows: bats.filter((b) => (c ? b.category === c : !cats.includes(b.category))),
    }))
    .filter((g) => g.rows.length);
  const m = modal(
    o ? `Modifier l'ordre ${o.ref || ''}` : 'Rédiger un ordre de mission',
    html`<form class="form" id="of">
    <label class="field"><span>Titre de l'ordre</span><input name="title" required maxlength="140" value="${o ? o.title : ''}" placeholder="Ex. : Patrouille renforcée à la frontière nord"></label>
    <div class="grid-3">
      <label class="field"><span>Type</span><select name="kind">${options(orderKinds(), o ? o.kind : '', { value: (k) => k.key, label: (k) => k.label })}</select></label>
      <label class="field"><span>Priorité</span><select name="priority">${options(Object.keys(PRIORITY), o ? o.priority : 'normale', { label: (k) => PRIORITY[k] })}</select></label>
      <label class="field"><span>Rang de mission</span><select name="rank">${options(s.missionRanks || [], o ? o.rank : '', { empty: '—' })}</select></label>
      <label class="field"><span>Échéance</span><input type="datetime-local" name="deadline" value="${o && o.deadline ? toLocalInput(o.deadline) : ''}"></label>
      <label class="field"><span>Lieu</span><input name="location" maxlength="120" value="${o ? o.location || '' : ''}"></label>
    </div>
    <label class="field"><span>Objectif (une ou deux phrases)</span><textarea name="objective" rows="2" maxlength="2000">${o ? o.objective || '' : ''}</textarea></label>
    <label class="field"><span>Consignes détaillées</span><textarea name="details" rows="4" maxlength="8000">${o ? o.details || '' : ''}</textarea></label>
    <fieldset class="field"><legend>Bataillons visés <small class="muted">(leur chef répond de l'ordre, leurs membres sont informés)</small></legend>
      <div class="bat-pick">${groups.map((g) => html`<div><p class="cat-title small">${g.title}</p>${g.rows.map((b) => html`<label class="check"><input type="checkbox" name="battalion_ids[]" value="${b.id}" ${chosen.has(String(b.id)) ? raw('checked') : ''}><span>${b.sigle ? html`<b class="sigle">${b.sigle}</b> ` : ''}${b.name}</span></label>`)}</div>`)}</div>
    </fieldset>
    <div class="field"><span>Ninjas nommés <small class="muted">(répondent de l'ordre)</small></span>
      <div class="row wrap" id="people">${[...people].map(([pid, n]) => html`<span class="pill" data-pid="${pid}">${n} <button type="button" class="icon-btn" data-rm-p="${pid}" aria-label="Retirer">✕</button></span>`)}</div>
      ${userPicker('pick_id', { placeholder: 'Ajouter un ninja…' })}</div>
    <label class="check"><input type="checkbox" name="to_instructors" ${o && o.to_instructors ? raw('checked') : ''}><span>Adresser aussi l'ordre à tout le corps des instructeurs</span></label>
    <label class="check"><input type="checkbox" name="confidential" ${o && o.confidential ? raw('checked') : ''}><span>Confidentiel : seuls le Conseil et les responsables le voient (pas les simples membres des bataillons)</span></label>
    <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button>
      ${!o ? html`<button class="btn ghost" type="submit" data-mode="draft">Garder en brouillon</button>` : ''}
      <button class="btn primary" type="submit" data-mode="${o ? 'save' : 'issue'}">${o ? 'Enregistrer' : "Émettre l'ordre"}</button></div></form>`,
    { wide: true },
  );
  const form = m.el.querySelector('#of');
  const peopleBox = m.el.querySelector('#people');
  const hidden = m.el.querySelector('[name=pick_id]');
  // Le sélecteur remplit un champ caché : on l'observe pour ajouter le ninja à la liste
  const watch = setInterval(() => {
    if (!document.body.contains(form)) {
      clearInterval(watch);
      return;
    }
    if (hidden && hidden.value) {
      const pid = Number(hidden.value);
      const nm = m.el.querySelector('.picker input[type=search]').value;
      if (!people.has(pid)) {
        people.set(pid, nm);
        peopleBox.insertAdjacentHTML(
          'beforeend',
          String(
            html`<span class="pill" data-pid="${pid}">${nm} <button type="button" class="icon-btn" data-rm-p="${pid}" aria-label="Retirer">✕</button></span>`,
          ),
        );
      }
      hidden.value = '';
      m.el.querySelector('.picker input[type=search]').value = '';
    }
  }, 250);
  on(peopleBox, 'click', '[data-rm-p]', (e, b) => {
    people.delete(Number(b.dataset.rmP));
    b.closest('[data-pid]').remove();
  });
  let mode = o ? 'save' : 'issue';
  form.querySelectorAll('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      mode = b.dataset.mode;
    }),
  );
  onSubmit(form, async (d) => {
    const body = {
      title: d.title,
      kind: d.kind,
      priority: d.priority,
      rank: d.rank || null,
      deadline: d.deadline || null,
      location: d.location,
      objective: d.objective,
      details: d.details,
      battalion_ids: (d.battalion_ids || []).map(Number),
      user_ids: [...people.keys()],
      to_instructors: d.to_instructors,
      confidential: d.confidential,
    };
    if (o) {
      await api(`/council/orders/${o.id}`, { method: 'PATCH', body });
      m.close();
      toast('Ordre modifié');
      done && done();
      return;
    }
    const r = await api('/council/orders', { method: 'POST', body: { ...body, issue: mode === 'issue' } });
    m.close();
    toast(r.ref ? `Ordre ${r.ref} émis` : 'Brouillon enregistré');
    location.hash = `#/ordres/${r.id}`;
  });
}

// ── Réunions ─────────────────────────────────────────────────────────────
export async function meetings(main) {
  const [d, list] = await Promise.all([api('/council'), api('/council/meetings')]);
  const a = d.access;
  const R = { present: 'Présent', absent: 'Absent', excuse: 'Excusé' };
  mount(
    main,
    html`<section class="page">
    ${head('Réunions', 'Ordre du jour, présences et compte rendu de chaque séance du Conseil.', 'reunions', a, a.order ? html`<button class="btn primary" id="new">Prévoir une réunion</button>` : '')}
    ${
      list.length
        ? html`<div class="stack">${list.map(
            (m) => html`<article class="card" data-id="${m.id}">
      <header class="card-head"><div><h2>${m.title}</h2><p class="muted small">${fmtFull(m.starts_at)}${m.location ? ` · ${m.location}` : ''}${m.author ? ` · prévue par ${m.author}` : ''}</p></div>${status(m.status)}</header>
      ${m.agenda ? html`<h3>Ordre du jour</h3><p>${nl2br(m.agenda)}</p>` : ''}
      ${m.minutes ? html`<details open><summary><b>Compte rendu</b></summary><p>${nl2br(m.minutes)}</p></details>` : ''}
      <p class="small">${m.presence.length ? m.presence.map((p) => `${p.char_name || p.display_name} (${R[p.response].toLowerCase()})`).join(', ') : html`<span class="muted">Personne n'a encore répondu.</span>`}</p>
      <div class="row wrap">
        ${m.status === 'prevue' ? Object.entries(R).map(([k, l]) => html`<button class="btn small ${m.mine === k ? 'primary' : 'ghost'}" data-pres="${k}">${l}</button>`) : ''}
        ${a.order ? html`<button class="btn small ghost" data-minutes>${m.minutes ? 'Modifier le compte rendu' : 'Écrire le compte rendu'}</button>` : ''}
        ${a.order && m.status === 'prevue' ? html`<button class="btn small ghost" data-cancel>Annuler la réunion</button>` : ''}
      </div></article>`,
          )}</div>`
        : empty('Aucune réunion pour le moment.', '会')
    }
  </section>`,
  );
  const reload = () => meetings(main);
  const n = main.querySelector('#new');
  if (n)
    n.onclick = () => {
      const m = modal(
        'Prévoir une réunion du Conseil',
        html`<form class="form" id="mf">
      <label class="field"><span>Titre</span><input name="title" required maxlength="140" placeholder="Réunion mensuelle"></label>
      <div class="grid-2"><label class="field"><span>Date et heure</span><input type="datetime-local" name="starts_at" required value="${toLocalInput(Date.now() + 864e5)}"></label>
        <label class="field"><span>Lieu</span><input name="location" maxlength="120" placeholder="Salle du Conseil"></label></div>
      <label class="field"><span>Ordre du jour</span><textarea name="agenda" rows="5" maxlength="6000" placeholder="1. Bilan des ordres en cours&#10;2. …"></textarea></label>
      <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn primary" type="submit">Prévoir et prévenir le Conseil</button></div></form>`,
      );
      onSubmit(m.el.querySelector('#mf'), async (dd) => {
        await api('/council/meetings', { method: 'POST', body: dd });
        m.close();
        toast('Réunion prévue');
        reload();
      });
    };
  const idOf = (el) => Number(el.closest('[data-id]').dataset.id);
  on(main, 'click', '[data-pres]', async (e, b) => {
    try {
      await api(`/council/meetings/${idOf(b)}/presence`, { method: 'POST', body: { response: b.dataset.pres } });
      reload();
    } catch (err) {
      fail(err);
    }
  });
  on(main, 'click', '[data-cancel]', async (e, b) => {
    if (await confirmBox('Annuler cette réunion ?', { danger: true })) {
      await api(`/council/meetings/${idOf(b)}`, { method: 'PATCH', body: { status: 'annulee' } }).catch(fail);
      reload();
    }
  });
  on(main, 'click', '[data-minutes]', (e, b) => {
    const mt = list.find((x) => x.id === idOf(b));
    const m = modal(
      `Compte rendu : ${mt.title}`,
      html`<form class="form" id="cr"><label class="field"><span>Compte rendu</span><textarea name="minutes" rows="12" maxlength="20000">${mt.minutes || ''}</textarea></label>
      <label class="check"><input type="checkbox" name="held" ${mt.status === 'tenue' ? raw('checked') : ''}><span>La réunion a eu lieu</span></label>
      <div class="actions"><button class="btn primary" type="submit">Enregistrer</button></div></form>`,
      { wide: true },
    );
    onSubmit(m.el.querySelector('#cr'), async (dd) => {
      await api(`/council/meetings/${mt.id}`, {
        method: 'PATCH',
        body: { minutes: dd.minutes, ...(dd.held ? { status: 'tenue' } : {}) },
      });
      m.close();
      toast('Compte rendu enregistré');
      reload();
    });
  });
}

// ── Propositions et votes ────────────────────────────────────────────────
export async function votes(main) {
  const [d, list] = await Promise.all([api('/council'), api('/council/proposals')]);
  const a = d.access;
  const V = { pour: 'Pour', contre: 'Contre', abstention: 'Abstention' };
  const bar = (t) => {
    const n = Math.max(1, t.pour + t.contre + t.abstention);
    return html`<div class="vote-bar"><span class="v-pour" style="width:${(t.pour / n) * 100}%"></span><span class="v-contre" style="width:${(t.contre / n) * 100}%"></span><span class="v-abs" style="width:${(t.abstention / n) * 100}%"></span></div>`;
  };
  mount(
    main,
    html`<section class="page">
    ${head('Propositions et votes', "Chaque conseiller vote pour, contre ou s'abstient. La présidence clôt le vote, ou laisse la majorité décider.", 'votes', a, a.vote ? html`<button class="btn primary" id="new">Soumettre une proposition</button>` : '')}
    ${
      list.length
        ? html`<div class="stack">${list.map(
            (p) => html`<article class="card" data-id="${p.id}">
      <header class="card-head"><div><h2>${p.title}</h2><p class="muted small">Proposée par ${p.author || '—'} · ${ago(p.created_at)}${p.closes_at ? ` · vote jusqu'au ${fmtFull(p.closes_at)}` : ''}</p></div>${status(p.status)}</header>
      ${p.body ? html`<p>${nl2br(p.body)}</p>` : ''}
      ${bar(p.tally)}<p class="small">${p.tally.pour} pour · ${p.tally.contre} contre · ${p.tally.abstention} abstention(s) · ${p.tally.voters} votant(s) au Conseil</p>
      ${p.votes ? html`<p class="small muted">${p.votes.map((v) => `${v.char_name || v.display_name} : ${V[v.vote].toLowerCase()}`).join(' · ')}</p>` : ''}
      <div class="row wrap">
        ${p.status === 'ouverte' && a.vote ? Object.entries(V).map(([k, l]) => html`<button class="btn small ${p.my_vote === k ? 'primary' : 'ghost'}" data-vote="${k}">${l}</button>`) : ''}
        ${p.status === 'ouverte' && a.manage ? html`<button class="btn small ghost" data-close="majorite">Clore à la majorité</button><button class="btn small ghost" data-close="adoptee">Adopter</button><button class="btn small ghost" data-close="rejetee">Rejeter</button>` : ''}
      </div></article>`,
          )}</div>`
        : empty('Aucune proposition pour le moment.', '票')
    }
  </section>`,
  );
  const reload = () => votes(main);
  const n = main.querySelector('#new');
  if (n)
    n.onclick = () => {
      const m = modal(
        'Soumettre une proposition au Conseil',
        html`<form class="form" id="pf">
      <label class="field"><span>Titre</span><input name="title" required maxlength="140"></label>
      <label class="field"><span>Exposé</span><textarea name="body" rows="6" maxlength="8000"></textarea></label>
      <label class="field"><span>Fin du vote (facultatif)</span><input type="datetime-local" name="closes_at"></label>
      <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn primary" type="submit">Soumettre au vote</button></div></form>`,
      );
      onSubmit(m.el.querySelector('#pf'), async (dd) => {
        await api('/council/proposals', { method: 'POST', body: { ...dd, closes_at: dd.closes_at || null } });
        m.close();
        toast('Proposition soumise');
        reload();
      });
    };
  const idOf = (el) => Number(el.closest('[data-id]').dataset.id);
  on(main, 'click', '[data-vote]', async (e, b) => {
    try {
      await api(`/council/proposals/${idOf(b)}/vote`, { method: 'POST', body: { vote: b.dataset.vote } });
      toast('Vote enregistré');
      reload();
    } catch (err) {
      fail(err);
    }
  });
  on(main, 'click', '[data-close]', async (e, b) => {
    if (!(await confirmBox('Clore ce vote ? La décision sera annoncée au Conseil.', { ok: 'Clore' }))) return;
    try {
      const r = await api(`/council/proposals/${idOf(b)}/close`, {
        method: 'POST',
        body: { decision: b.dataset.close },
      });
      toast(`Proposition ${r.status === 'adoptee' ? 'adoptée' : 'rejetée'}`);
      reload();
    } catch (err) {
      fail(err);
    }
  });
}

// ── Membres ──────────────────────────────────────────────────────────────
export async function members(main) {
  const d = await api('/council');
  const a = d.access;
  mount(
    main,
    html`<section class="page">
    ${head('Membres du Conseil', 'La présidence et les conseillers émettent des ordres et votent. Les observateurs suivent les travaux sans voter.', 'membres', a)}
    ${
      a.manage
        ? html`<section class="card"><h2>Nommer au Conseil</h2><form class="form" id="af"><div class="grid-3">
      <div class="field"><span>Ninja</span>${userPicker()}</div>
      <label class="field"><span>Rang</span><select name="rank">${options(Object.keys(RANKS), 'conseiller', { label: (k) => RANKS[k] })}</select></label>
      <label class="field"><span>Titre (facultatif)</span><input name="title" maxlength="60" placeholder="Stratège, Secrétaire…"></label></div>
      <div class="actions"><button class="btn primary" type="submit">Nommer</button></div></form></section>`
        : ''
    }
    <section class="card mt-l"><div class="table-wrap"><table class="table"><thead><tr><th>Membre</th><th>Rang</th><th>Titre</th><th>Depuis</th><th></th></tr></thead>
      <tbody>${
        d.members.length
          ? d.members.map(
              (m) => html`<tr data-uid="${m.id}"><td>${userLink(m)}</td>
        <td>${a.manage ? html`<select data-rank>${options(Object.keys(RANKS), m.rank, { label: (k) => RANKS[k] })}</select>` : RANKS[m.rank]}</td>
        <td>${a.manage ? html`<input data-title value="${m.title || ''}" maxlength="60">` : m.title || ''}</td><td class="small">${fmtFull(m.joined_at)}</td>
        <td class="row nowrap">${a.manage ? html`<button class="btn small ghost" data-save>Enregistrer</button><button class="icon-btn" data-rm aria-label="Retirer du Conseil">✕</button>` : ''}</td></tr>`,
            )
          : html`<tr><td colspan="5" class="muted">Personne n'est encore nommé.</td></tr>`
      }</tbody></table></div></section>
  </section>`,
  );
  const reload = () => members(main);
  const af = main.querySelector('#af');
  if (af)
    onSubmit(af, async (dd) => {
      if (!dd.user_id) throw new Error('Choisis un ninja');
      await api('/council/members', { method: 'PUT', body: { ...dd, user_id: Number(dd.user_id) } });
      toast('Membre nommé');
      reload();
    });
  on(main, 'click', '[data-save]', async (e, b) => {
    const tr = b.closest('tr');
    try {
      await api('/council/members', {
        method: 'PUT',
        body: {
          user_id: Number(tr.dataset.uid),
          rank: tr.querySelector('[data-rank]').value,
          title: tr.querySelector('[data-title]').value,
        },
      });
      toast('Enregistré');
      await refreshMe();
    } catch (err) {
      fail(err);
    }
  });
  on(main, 'click', '[data-rm]', async (e, b) => {
    if (!(await confirmBox('Retirer ce membre du Conseil ?', { danger: true }))) return;
    await api(`/council/members/${b.closest('tr').dataset.uid}`, { method: 'DELETE' }).catch(fail);
    reload();
  });
}
