// Captures et implication.
//  - capturesView : vue « Captures » du tableau d'honneur (classement par période + dernières captures),
//    avec le bouton d'enregistrement pour ceux qui ont le droit « capture.record ».
//  - involvement : page « Implication » (#/implication) pour l'encadrement : présence, opérations, captures,
//    activité et niveau de chacun sur une période.
import {
  api,
  state,
  html,
  mount,
  avatar,
  empty,
  ago,
  toast,
  fail,
  on,
  modal,
  onSubmit,
  options,
  userPicker,
  confirmBox,
  pill,
  icon,
  can,
} from '../lib.js';

const KIND_LABEL = { drapeau: 'Drapeau', cible: 'Cible capturée', autre: 'Autre capture' };
const PERIODS = { 7: '7 jours', 30: '30 jours', 90: '3 mois', tout: 'Depuis le début' };
const who = (u) => u.char_name || u.display_name || '—';
const periodSeg = (base, current) =>
  html`<div class="seg">${Object.entries(PERIODS).map(([k, l]) => html`<a class="${String(current) === k || (current === 0 && k === 'tout') ? 'on' : ''}" href="${base}${base.includes('?') ? '&' : '?'}periode=${k}">${l}</a>`)}</div>`;

// ── Captures ─────────────────────────────────────────────────────────────
/** Contenu de la vue « Captures » du tableau d'honneur, monté dans `box`. */
export async function capturesView(box, query) {
  const [board, recent] = await Promise.all([api(`/captures/board?periode=${query.periode || 30}`), api('/captures')]);
  mount(
    box,
    html`<div class="row between wrap mt">${periodSeg('#/classement?vue=captures', board.days)}
      ${recent.can_record ? html`<button class="btn primary" id="new-capture">${icon('check')} Enregistrer des captures</button>` : ''}</div>
    ${
      board.rows.length
        ? html`<ol class="leader">${board.rows.map(
            (
              r,
              i,
            ) => html`<li class="${i < 3 ? 'top' : ''}"><span class="rank-n"><span class="medal m${i + 1}">${i + 1}</span></span>${avatar(r, 36)}
          <a href="#/ninjas/${r.id}"><b>${who(r)}</b><small>${r.grade || ''}</small></a>
          <span class="muted small">${r.drapeau} drapeau${r.drapeau > 1 ? 'x' : ''} · ${r.cible} cible${r.cible > 1 ? 's' : ''}${r.autre ? ` · ${r.autre} autre(s)` : ''}</span><b class="xp">${r.total}</b></li>`,
          )}</ol>`
        : empty('Aucune capture sur cette période.', 'flag-objective')
    }
    <section class="card mt"><h2>Dernières captures</h2>
      ${
        recent.list.length
          ? html`<ul class="list">${recent.list.slice(0, 25).map(
              (
                c,
              ) => html`<li><span class="row">${avatar(c, 26)}<span><a href="#/ninjas/${c.user_id}"><b>${who(c)}</b></a> · ${KIND_LABEL[c.kind] || c.kind}
              ${c.operation ? html` · <a href="#/operations/${c.operation_id}">${c.operation}</a>` : ''}${c.squad ? ` · ${c.squad}` : ''}
              <br><small class="muted">${ago(c.at)}${c.recorder ? ` · noté par ${c.recorder}` : ''}${c.note ? ` · ${c.note}` : ''}</small></span></span>
              ${recent.can_record ? html`<button class="icon-btn" data-del-cap="${c.id}" title="Retirer (erreur de saisie)" aria-label="Retirer">${icon('x')}</button>` : ''}</li>`,
            )}</ul>`
          : html`<p class="muted">Aucune capture enregistrée pour l'instant.</p>`
      }</section>`,
  );
  const reload = () => capturesView(box, query);
  const nb = box.querySelector('#new-capture');
  if (nb) nb.onclick = () => captureForm({ done: reload });
  on(box, 'click', '[data-del-cap]', async (e, b) => {
    if (
      !(await confirmBox('Retirer cette capture ? Les points de mérite gagnés sont repris.', {
        danger: true,
        ok: 'Retirer',
      }))
    )
      return;
    await api(`/captures/${b.dataset.delCap}`, { method: 'DELETE' }).catch(fail);
    toast('Capture retirée');
    reload();
  });
}

/** Fenêtre d'enregistrement : plusieurs ninjas d'un coup (toute une escouade, par exemple). */
export async function captureForm({ operation = null, done = null } = {}) {
  const [ops, squads] = await Promise.all([api('/operations').catch(() => []), api('/squads').catch(() => [])]);
  const picked = new Map();
  const m = modal(
    'Enregistrer des captures',
    html`<form class="form" id="cf">
      <div class="field"><span>Ninjas</span><div class="row wrap" id="cap-people"></div>${userPicker('pick_id', { placeholder: 'Ajouter un ninja…' })}
        <small class="muted">Ajoute tous ceux qui ont capturé : chacun reçoit la capture et ses points.</small></div>
      <div class="grid-3">
        <label class="field"><span>Type</span><select name="kind">${options(Object.keys(KIND_LABEL), 'drapeau', { label: (k) => KIND_LABEL[k] })}</select></label>
        <label class="field"><span>Nombre (par ninja)</span><input type="number" name="count" data-num min="1" max="20" value="1"></label>
        <label class="field"><span>Escouade</span><select name="squad_id" data-num>${options(Array.isArray(squads) ? squads : [], '', { empty: '—', value: (s) => s.id, label: (s) => s.name })}</select></label>
      </div>
      <label class="field"><span>Opération (facultatif)</span><select name="operation_id" data-num>${options(Array.isArray(ops) ? ops : [], operation || '', { empty: '—', value: (o) => o.id, label: (o) => o.name })}</select></label>
      <label class="field"><span>Note (facultatif)</span><input name="note" maxlength="300" placeholder="Partie du samedi, drapeau nord…"></label>
      <div class="actions"><button class="btn primary" type="submit">Enregistrer</button></div></form>`,
  );
  const form = m.el.querySelector('#cf');
  const box = m.el.querySelector('#cap-people');
  const hidden = m.el.querySelector('[name=pick_id]');
  const search = () => m.el.querySelector('.picker input[type=search]');
  // Le sélecteur remplit un champ caché : on l'observe pour ajouter le ninja à la liste
  const watch = setInterval(() => {
    if (!document.body.contains(form)) return clearInterval(watch);
    if (!hidden.value) return;
    const id = Number(hidden.value);
    if (!picked.has(id)) {
      picked.set(id, search().value);
      box.insertAdjacentHTML(
        'beforeend',
        String(
          html`<span class="pill" data-pid="${id}">${search().value} <button type="button" class="icon-btn" data-rm="${id}" aria-label="Retirer">${icon('x')}</button></span>`,
        ),
      );
    }
    hidden.value = '';
    search().value = '';
  }, 250);
  on(box, 'click', '[data-rm]', (e, b) => {
    picked.delete(Number(b.dataset.rm));
    b.closest('[data-pid]').remove();
  });
  onSubmit(form, async (d) => {
    if (!picked.size) return toast('Ajoute au moins un ninja');
    const r = await api('/captures', {
      method: 'POST',
      body: {
        user_ids: [...picked.keys()],
        kind: d.kind,
        count: d.count,
        squad_id: d.squad_id,
        operation_id: d.operation_id,
        note: d.note,
      },
    });
    m.close();
    toast(`${r.created} capture(s) enregistrée(s)`);
    if (done) done();
  });
}

// ── Implication ──────────────────────────────────────────────────────────
const LEVEL_TONE = { tres_actif: 'ok', actif: 'info', peu_actif: 'warn', inactif: 'bad' };

export async function involvement(main, { query }) {
  const bats = (state.meta.battalions || []).length ? state.meta.battalions : await api('/battalions').catch(() => []);
  const params = new URLSearchParams({
    periode: query.periode || 30,
    ...(query.bataillon ? { bataillon: query.bataillon } : {}),
  });
  const d = await api(`/involvement?${params}`);
  const level = query.niveau || '';
  const rows = level ? d.rows.filter((r) => r.level === level) : d.rows;
  const base = `#/implication${query.bataillon ? `?bataillon=${query.bataillon}` : ''}`;
  mount(
    main,
    html`<section class="page">
    <header class="page-head"><div><h1>Implication</h1>
      <p class="muted">Qui fait vivre le village, et qui décroche. Le score compte 3 points par présence à un cours, 4 par opération, 2 par capture et 1 par rapport d'activité ; une absence en retire 2.</p></div></header>
    <div class="row between wrap">${periodSeg(base, d.days)}
      <label class="field inline"><span>Bataillon</span><select id="bat-filter">${options(Array.isArray(bats) ? bats : [], query.bataillon || '', { empty: 'Tous', value: (b) => b.id, label: (b) => b.name })}</select></label></div>
    <div class="stats-row mt">${d.levels.map(
      (
        l,
      ) => html`<a class="stat ${LEVEL_TONE[l.key]}" href="#/implication?${new URLSearchParams({ ...query, niveau: level === l.key ? '' : l.key })}" style="${level === l.key ? 'outline: 2px solid var(--accent)' : ''}">
        <b>${d.summary[l.key]}</b><small>${l.label}${l.min ? ` (${l.min}+)` : ''}</small></a>`,
    )}</div>
    ${
      rows.length
        ? html`<div class="table-wrap card"><table class="table involvement">
      <thead><tr><th>Ninja</th><th>Niveau</th><th title="Score sur la période">Score</th><th>Présences</th><th>Absences</th><th>Opérations</th><th>Captures</th><th title="Rapports dans les espaces">Rapports</th><th>Messages</th><th>Dernière visite</th></tr></thead>
      <tbody>${rows.map(
        (
          r,
        ) => html`<tr><td><a class="row" href="#/ninjas/${r.id}">${avatar(r, 26)}<span><b>${who(r)}</b><br><small class="muted">${r.grade || ''}${r.battalions ? ` · ${r.battalions}` : ''}</small></span></a></td>
        <td>${pill(r.level_label, LEVEL_TONE[r.level])}</td><td><b>${r.score}</b></td><td>${r.presences}</td><td>${r.absences || ''}</td>
        <td>${r.operations || ''}</td><td>${r.captures || ''}</td><td>${r.reports || ''}</td><td>${r.messages || ''}</td>
        <td class="small muted nowrap">${r.last_seen_at ? ago(r.last_seen_at.includes('T') ? r.last_seen_at : r.last_seen_at.replace(' ', 'T') + 'Z') : 'jamais'}</td></tr>`,
      )}</tbody></table></div>`
        : empty('Personne dans cette sélection.', '名')
    }
    ${can('capture.record') ? html`<p class="mt"><button class="btn" id="cap">Enregistrer des captures</button></p>` : ''}
  </section>`,
  );
  main.querySelector('#bat-filter').onchange = (e) => {
    const q = new URLSearchParams({
      periode: query.periode || 30,
      ...(e.target.value ? { bataillon: e.target.value } : {}),
    });
    location.hash = `#/implication?${q}`;
  };
  const cap = main.querySelector('#cap');
  if (cap) cap.onclick = () => captureForm();
}
