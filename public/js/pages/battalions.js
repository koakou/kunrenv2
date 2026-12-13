// Annuaire et pages des bataillons : membres, annonces, entraînements, candidature, gestion.
import {
  api,
  state,
  html,
  raw,
  mount,
  can,
  isNinja,
  fmtDate,
  fmtDateTime,
  fmtFull,
  ago,
  status,
  pill,
  empty,
  nl2br,
  natures,
  userLink,
  toast,
  fail,
  modal,
  confirmBox,
  onSubmit,
  options,
  userPicker,
  on,
  orderKindLabel,
  priorityPill,
  batEmblem,
} from '../lib.js';
import { eventForm, eventCard } from './courses.js';
import { refreshMe } from '../app.js';

const VIS = {
  public: 'Publique',
  members: 'Membres visibles des membres seulement',
  staff: 'Confidentiel (masqué aux simples ninjas)',
};

function card(b) {
  const el = b.eligibility;
  return html`<article class="bat-card big" style="--c:${b.color}">${batEmblem(b)}
    <a href="#/bataillons/${b.id}" class="bat-link"><span class="bat-kind">${b.sigle ? html`<b class="sigle">${b.sigle}</b>` : ''}${b.kind === 'base' ? 'Bataillon de base' : b.category || 'Bataillon spécialisé'}${b.visibility === 'staff' ? ' · confidentiel' : ''}</span>
      <h3>${b.name}${b.nickname ? html` <small class="nick">${b.nickname}</small>` : ''}</h3><p class="muted small clamp">${b.description || ''}</p></a>
    <div class="row between wrap">
      <span class="small">${b.members != null ? html`<b>${b.members}</b>${b.max_members ? `/${b.max_members}` : ''} membre(s)` : ''}${b.chief ? ` · Chef : ${b.chief}` : ''}</span>
      <span class="row">${
        b.is_member
          ? pill('Membre', 'ok')
          : b.pending_application
            ? pill('Dossier en cours', 'warn')
            : b.kind === 'special' && el
              ? el.eligible
                ? html`<button class="btn small primary" data-apply="${b.id}">Candidater</button>`
                : html`<span class="pill" title="${el.reasons.join(' · ')}">Conditions non remplies</span>`
              : ''
      }</span>
    </div>
    <div class="row wrap small">${b.req_chakra ? natures([b.req_chakra]) : ''}${b.req_grade ? pill('Grade ' + b.req_grade + '+') : ''}${b.req_course ? pill('Cours : ' + b.req_course) : ''}</div>
  </article>`;
}

export async function list(main, { query = {} } = {}) {
  const bats = await api('/battalions' + (can('battalion.admin') ? '?all=1' : ''));
  const cats = state.meta.settings.battalionCategories || [];
  const active = bats.filter((b) => b.status === 'actif');
  const closed = bats.filter((b) => b.status !== 'actif');
  // Bataillons de base d'abord, puis les spécialisés rangés par catégorie (dans l'ordre de la liste « Catégories de bataillons »)
  const base = active.filter((b) => b.kind === 'base');
  const spec = active.filter((b) => b.kind !== 'base');
  const groups = [...cats, null]
    .map((c) => ({
      title: c || 'Autres bataillons',
      rows: spec.filter((b) => (c ? b.category === c : !cats.includes(b.category))),
    }))
    .filter((g) => g.rows.length);
  const filter = query.categorie || '';
  mount(
    main,
    html`<section class="page">
    <header class="page-head"><div><h1>Les bataillons</h1><p class="muted">Chaque ninja appartient à un bataillon de base. Les meilleurs rejoignent un bataillon spécialisé après repérage ou candidature, puis un examen écrit.</p></div>
      ${can('battalion.admin') ? html`<button class="btn primary" id="new">Créer un bataillon</button>` : ''}</header>
    <nav class="chips cat-chips" aria-label="Catégories"><a class="chip ${!filter ? 'on' : ''}" href="#/bataillons">Tous (${active.length})</a>
      ${base.length ? html`<a class="chip ${filter === 'base' ? 'on' : ''}" href="#/bataillons?categorie=base">Bataillons de base</a>` : ''}
      ${groups.map((g) => html`<a class="chip ${filter === g.title ? 'on' : ''}" href="#/bataillons?categorie=${encodeURIComponent(g.title)}">${g.title} (${g.rows.length})</a>`)}</nav>
    ${!filter || filter === 'base' ? html`<h2 class="section-title">Bataillons de base</h2><div class="bat-grid">${base.map(card)}</div>` : ''}
    ${groups.filter((g) => !filter || filter === g.title).map((g) => html`<h2 class="section-title">${g.title}</h2><div class="bat-grid">${g.rows.map(card)}</div>`)}
    ${closed.length && !filter ? html`<details class="mt-l"><summary>Bataillons fermés ou fusionnés (${closed.length})</summary><div class="bat-grid">${closed.map(card)}</div></details>` : ''}
  </section>`,
  );
  on(main, 'click', '[data-apply]', (e, b) =>
    applyForm(
      bats.find((x) => String(x.id) === b.dataset.apply),
      () => list(main, { query }),
    ),
  );
  const n = main.querySelector('#new');
  if (n) n.onclick = () => battalionForm(null, () => list(main, { query }));
}

export function applyForm(b, done) {
  const m = modal(
    `Candidater : ${b.name}`,
    html`<form class="form" id="af">
    <p class="muted">${b.conditions || "Ta candidature sera étudiée. Un test écrit peut t'être envoyé."}</p>
    <label class="field"><span>Ta motivation (RP)</span><textarea name="motivation" rows="5" maxlength="3000" placeholder="Pourquoi ce bataillon ? Qu'apportes-tu ?"></textarea></label>
    <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn primary" type="submit">Envoyer ma candidature</button></div></form>`,
  );
  onSubmit(m.el.querySelector('#af'), async (d) => {
    const r = await api('/applications', { method: 'POST', body: { battalion_id: b.id, motivation: d.motivation } });
    m.close();
    toast('Candidature envoyée');
    location.hash = `#/candidatures/${r.id}`;
    done && done();
  });
}

/** Suppression définitive d'un bataillon, avec saisie du nom pour confirmer. */
export function deleteBattalion(b, done) {
  const m = modal(
    `Supprimer ${b.name}`,
    html`<form class="form" id="df">
    <p>La suppression est <b>définitive</b> : l'historique des affectations, les candidatures, les tests et les annonces de ce bataillon sont effacés.
    ${b.kind === 'base' ? 'Les membres actuels sont réaffectés automatiquement à un autre bataillon de base.' : 'Les membres actuels perdent simplement cette affectation.'}</p>
    <p class="muted small">Pour garder l'historique, utilise plutôt « Fermer » (le bataillon reste consultable et peut être rouvert).</p>
    <label class="field"><span>Écris <b>${b.name}</b> pour confirmer</span><input name="confirm" autocomplete="off" required></label>
    <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn danger" type="submit" disabled>Supprimer définitivement</button></div></form>`,
  );
  const input = m.el.querySelector('[name=confirm]');
  const btn = m.el.querySelector('[type=submit]');
  input.addEventListener('input', () => {
    btn.disabled = input.value.trim() !== b.name;
  });
  onSubmit(m.el.querySelector('#df'), async (d) => {
    const r = await api(`/battalions/${b.id}`, { method: 'DELETE', body: { confirm: d.confirm } });
    m.close();
    toast(`${b.name} supprimé${r.members ? ` · ${r.members} membre(s) concerné(s)` : ''}`);
    await refreshMe();
    done && done();
  });
}

export async function battalionForm(b, done) {
  const s = state.meta.settings;
  const courses = await api('/courses');
  const m = modal(
    b ? `Modifier : ${b.name}` : 'Nouveau bataillon',
    html`<form class="form" id="bf">
    <div class="grid-3">
      <label class="field"><span>Nom</span><input name="name" required maxlength="80" value="${b ? b.name : ''}" placeholder="Bataillon de reconnaissance"></label>
      <label class="field"><span>Sigle (court)</span><input name="sigle" maxlength="8" value="${b ? b.sigle || '' : ''}" placeholder="REC"></label>
      <label class="field"><span>Surnom (facultatif)</span><input name="nickname" maxlength="40" value="${b ? b.nickname || '' : ''}"></label>
      <label class="field"><span>Type</span><select name="kind">${options(['base', 'special'], b ? b.kind : 'special', { label: (k) => (k === 'base' ? 'Bataillon de base' : 'Bataillon spécialisé') })}</select></label>
      <label class="field"><span>Catégorie</span><select name="category">${options(s.battalionCategories || [], b ? b.category : '', { empty: '—' })}</select></label>
    </div>
    <label class="field"><span>Description et rôle</span><textarea name="description" rows="3">${b ? b.description || '' : ''}</textarea></label>
    <label class="field"><span>Conditions d'entrée (texte affiché)</span><textarea name="conditions" rows="2">${b ? b.conditions || '' : ''}</textarea></label>
    <div class="grid-3">
      <label class="field"><span>Couleur</span><input type="color" name="color" value="${b ? b.color : '#0a3f30'}"></label>
      <label class="field"><span>Effectif maximum</span><input type="number" name="max_members" data-num min="1" value="${b ? (b.max_members ?? '') : ''}" placeholder="Illimité"></label>
      <label class="field"><span>Visibilité des membres</span><select name="visibility">${options(Object.keys(VIS), b ? b.visibility : 'public', { label: (k) => VIS[k] })}</select></label>
      <label class="field"><span>Grade minimum</span><select name="req_grade">${options(s.grades, b && b.req_grade, { empty: '—' })}</select></label>
      <label class="field"><span>Nature requise</span><select name="req_chakra">${options(s.chakraNatures, b && b.req_chakra, { empty: '—' })}</select></label>
      <label class="field"><span>Cours à valider</span><select name="req_course_id" data-num>${options(courses, b && b.req_course_id, { empty: '—', value: (c) => c.id, label: (c) => c.title })}</select></label>
      <label class="field"><span>Rôle Discord lié (identifiant)</span><input name="discord_role_id" maxlength="30" value="${b ? b.discord_role_id || '' : ''}" placeholder="Synchronisé à la connexion"></label>
    </div>
    <div class="field"><span>Chef du bataillon</span>${b && b.chief ? html`<p class="small">Actuel : <b>${b.chief}</b> (cherche un autre ninja pour le remplacer)</p>` : ''}${userPicker('chief_id')}</div>
    <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn primary" type="submit">Enregistrer</button></div></form>`,
    { wide: true },
  );
  onSubmit(m.el.querySelector('#bf'), async (d) => {
    d.chief_id = d.chief_id ? Number(d.chief_id) : b ? b.chief_id : null;
    if (b) await api(`/battalions/${b.id}`, { method: 'PATCH', body: d });
    else await api('/battalions', { method: 'POST', body: d });
    m.close();
    toast('Bataillon enregistré');
    await refreshMe();
    done && done();
  });
}

export async function detail(main, { id }) {
  const b = await api(`/battalions/${id}`);
  const el = b.eligibility;
  const members = b.members || null;
  mount(
    main,
    html`<section class="page">
    <a class="back" href="#/bataillons">← Bataillons</a>
    <header class="bat-hero" style="--c:${b.color}">
      <div><p class="eyebrow">${b.sigle ? `${b.sigle} · ` : ''}${b.kind === 'base' ? 'Bataillon de base' : b.category || 'Bataillon spécialisé'}${b.status !== 'actif' ? ' · fermé' : ''}</p><h1>${b.name}${b.nickname ? html` <small class="nick">${b.nickname}</small>` : ''}</h1>
        <p>${b.chief ? html`Chef : <b>${b.chief}</b> · ` : ''}${b.member_count} membre(s)${b.max_members ? ` sur ${b.max_members}` : ''}</p></div>
      <div class="row wrap">
        ${b.is_member ? pill('Tu en fais partie', 'ok') : ''}
        ${!b.is_member && b.kind === 'special' && state.me && isNinja() ? (b.pending_application ? pill('Dossier en cours', 'warn') : el && el.eligible ? html`<button class="btn primary" id="apply">Candidater</button>` : '') : ''}
        ${b.is_member && b.kind === 'special' ? html`<button class="btn ghost small" id="leave">Quitter</button>` : ''}
        ${b.can_manage ? html`<button class="btn ghost small" id="edit">Modifier</button>` : ''}
        ${b.can_admin ? html`<button class="btn ghost small" id="merge">Fusionner</button><button class="btn ${b.status === 'actif' ? 'danger' : ''} small" id="close">${b.status === 'actif' ? 'Fermer' : 'Rouvrir'}</button><button class="btn ghost danger-text small" id="delb">Supprimer</button>` : ''}
      </div>
    </header>
    <div class="grid-2">
      <section class="card"><h2>Rôle</h2><p>${nl2br(b.description || '—')}</p>
        <h3>Conditions d'entrée</h3><p>${nl2br(b.conditions || '—')}</p>
        <div class="row wrap">${b.req_chakra ? natures([b.req_chakra]) : ''}${b.req_grade ? pill('Grade ' + b.req_grade + ' minimum') : ''}${b.req_course ? pill('Cours à valider : ' + b.req_course) : ''}${b.test ? pill('Test écrit : ' + b.test.title, 'accent') : ''}</div>
        ${el && !el.eligible && !b.is_member && isNinja() ? html`<p class="muted small mt">Pour candidater : ${el.reasons.join(' · ')}</p>` : ''}
        ${b.courses.length ? html`<h3>Cours qui y préparent</h3><ul class="list">${b.courses.map((c) => html`<li><a href="#/cours/${c.id}">${c.title}</a></li>`)}</ul>` : ''}
      </section>
      <section class="card"><header class="card-head"><h2>Prochains entraînements</h2>${b.can_manage ? html`<button class="btn small primary" id="train">Programmer</button>` : ''}</header>
        ${b.upcoming.length ? html`<div class="event-list compact">${b.upcoming.map((e) => eventCard({ ...e, battalion_color: b.color, registered: e.registered ?? '' }))}</div>` : empty('Aucun entraînement prévu.')}</section>
    </div>
    ${
      b.orders && b.orders.length
        ? html`<section class="card mt-l"><header class="card-head"><h2>Ordres du Conseil en cours</h2><a class="small" href="#/ordres">Mes ordres</a></header>
      <ul class="list">${b.orders.map((o) => html`<li><a href="#/ordres/${o.id}"><b>${o.ref || ''} ${o.title}</b><small>${orderKindLabel(o.kind)}${o.deadline ? ` · échéance ${fmtDateTime(o.deadline)}` : ''}</small></a><span class="row">${priorityPill(o.priority)}${o.overdue ? pill('En retard', 'bad') : ''}${status(o.status)}</span></li>`)}</ul></section>`
        : ''
    }
    ${
      b.announcements
        ? html`<section class="card mt-l"><header class="card-head"><h2>Annonces du bataillon</h2>${b.can_manage ? html`<button class="btn small ghost" id="announce">Publier</button>` : ''}</header>
      ${
        b.announcements.length
          ? b.announcements.map(
              (
                a,
              ) => html`<article class="announce ${a.pinned ? 'pinned' : ''}"><h3>${a.pinned ? html`<span class="pill small accent">Épinglée</span> ` : ''}${a.title}</h3><p class="muted small">${a.author || ''} · ${ago(a.created_at)}
        ${b.can_manage ? html` · <button class="link" data-del-ann="${a.id}">supprimer</button>` : ''}</p>${a.body ? html`<p>${nl2br(a.body)}</p>` : ''}</article>`,
            )
          : empty('Aucune annonce.')
      }</section>`
        : ''
    }
    ${
      members
        ? html`<section class="card mt-l"><header class="card-head"><h2>Membres (${members.length})</h2>${b.can_assign ? html`<button class="btn small primary" id="add">Affecter un ninja</button>` : ''}</header>
      ${
        members.length
          ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Ninja</th><th>Grade</th><th>Natures</th><th>Présences</th><th>Depuis</th>${b.can_assign ? html`<th></th>` : ''}</tr></thead>
      <tbody>${members.map(
        (
          u,
        ) => html`<tr><td>${userLink(u)}</td><td>${u.grade || ''}</td><td>${natures(u.chakra)}</td><td>${u.presences}</td><td class="small muted">${fmtDate(u.start_at.replace(' ', 'T') + 'Z')}</td>
        ${b.can_assign ? html`<td><button class="icon-btn" title="Retirer" data-remove="${u.id}">✕</button></td>` : ''}</tr>`,
      )}</tbody></table></div>`
          : empty('Aucun membre.')
      }</section>`
        : html`<section class="card mt-l"><p class="muted">${b.visibility === 'public' ? 'Connecte-toi avec un accès ninja pour voir les membres.' : 'La composition de ce bataillon est confidentielle.'}</p></section>`
    }
    ${b.squads && b.squads.length ? html`<section class="card mt-l"><h2>Escouades rattachées</h2><ul class="list">${b.squads.map((s) => html`<li><a href="#/escouades/${s.id}"><b>${s.name}</b><small>${s.purpose || ''}</small></a></li>`)}</ul></section>` : ''}
    ${b.operations && b.operations.length ? html`<section class="card mt-l"><h2>Engagements</h2><ul class="list">${b.operations.map((o) => html`<li><a href="#/operations/${o.id}"><b>${o.name}</b><small>${o.kind} · ${fmtDateTime(o.starts_at)}</small></a>${status(o.status)}</li>`)}</ul></section>` : ''}
    ${b.applications && b.applications.length ? html`<section class="card mt-l"><h2>Dossiers en cours</h2><ul class="list">${b.applications.map((a) => html`<li><a href="#/candidatures/${a.id}"><b>${a.char_name || a.display_name}</b><small>${a.origin} · ${ago(a.created_at)}</small></a>${status(a.status)}</li>`)}</ul></section>` : ''}
    ${b.history ? html`<details class="card mt-l"><summary><b>Historique des affectations</b></summary><ul class="list">${b.history.map((h) => html`<li><span><b>${h.char_name || h.display_name}</b> <small class="muted">${h.end_at ? `sorti le ${fmtFull(h.end_at)} (${h.end_reason || '—'})` : `entré le ${fmtFull(h.start_at)} (${h.reason || '—'})`}${h.author ? ' · par ' + h.author : ''}</small></span></li>`)}</ul></details>` : ''}
  </section>`,
  );

  const reload = () => detail(main, { id });
  const $ = (s) => main.querySelector(s);
  if ($('#apply')) $('#apply').onclick = () => applyForm(b, reload);
  if ($('#leave'))
    $('#leave').onclick = async () => {
      if (await confirmBox(`Quitter le ${b.name} ?`, { danger: true, ok: 'Quitter' })) {
        await api(`/battalions/${id}/members/${state.me.id}`, { method: 'DELETE', body: {} }).catch(fail);
        await refreshMe();
        reload();
      }
    };
  if ($('#edit')) $('#edit').onclick = () => battalionForm(b, reload);
  if ($('#train')) $('#train').onclick = () => eventForm({ battalionId: b.id, done: reload });
  if ($('#announce')) $('#announce').onclick = () => announceForm(b.id, reload);
  if ($('#add'))
    $('#add').onclick = () => {
      const m = modal(
        `Affecter au ${b.name}`,
        html`<form class="form" id="mf">${userPicker()}<label class="field"><span>Motif</span><input name="reason" maxlength="300"></label>
      ${can('battalion.admin') ? html`<label class="check"><input type="checkbox" name="force"><span>Dérogation (effectif max / limite)</span></label>` : ''}
      <div class="actions"><button class="btn primary" type="submit">Affecter</button></div></form>`,
      );
      onSubmit(m.el.querySelector('#mf'), async (d) => {
        if (!d.user_id) throw new Error('Choisis un ninja');
        await api(`/battalions/${id}/members`, { method: 'POST', body: { ...d, user_id: Number(d.user_id) } });
        m.close();
        toast('Ninja affecté');
        reload();
      });
    };
  on(main, 'click', '[data-remove]', async (e, btn) => {
    const reason = await confirmBox('Retirer ce ninja du bataillon ?', { danger: true, ok: 'Retirer', input: 'Motif' });
    if (reason === false) return;
    await api(`/battalions/${id}/members/${btn.dataset.remove}`, {
      method: 'DELETE',
      body: { reason, reassign: b.kind === 'base' },
    }).catch(fail);
    reload();
  });
  on(main, 'click', '[data-del-ann]', async (e, btn) => {
    if (await confirmBox('Supprimer cette annonce ?', { danger: true })) {
      await api(`/announcements/${btn.dataset.delAnn}`, { method: 'DELETE' }).catch(fail);
      reload();
    }
  });
  if ($('#close'))
    $('#close').onclick = async () => {
      const reopen = b.status !== 'actif';
      const reason = await confirmBox(
        reopen
          ? 'Rouvrir ce bataillon ?'
          : `Fermer le ${b.name} ? Toutes les affectations actives seront terminées${b.kind === 'base' ? ' et les membres réaffectés automatiquement' : ''}.`,
        { danger: !reopen, input: reopen ? null : 'Motif' },
      );
      if (reason === false) return;
      await api(`/battalions/${id}/close`, { method: 'POST', body: { reopen, reason } }).catch(fail);
      reload();
    };
  if ($('#delb'))
    $('#delb').onclick = () =>
      deleteBattalion(b, () => {
        location.hash = '#/bataillons';
      });
  if ($('#merge'))
    $('#merge').onclick = async () => {
      const all = (await api('/battalions')).filter((x) => x.id !== b.id);
      const m = modal(
        `Fusionner ${b.name}`,
        html`<form class="form" id="gf"><p>Tous les membres, entraînements à venir et escouades seront transférés, puis ce bataillon sera fermé.</p>
      <label class="field"><span>Fusionner dans</span><select name="into" required>${options(all, '', { empty: 'Choisir…', value: (x) => x.id, label: (x) => x.name })}</select></label>
      <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn danger" type="submit">Fusionner</button></div></form>`,
      );
      onSubmit(m.el.querySelector('#gf'), async (d) => {
        const r = await api(`/battalions/${id}/merge`, { method: 'POST', body: { into: Number(d.into) } });
        m.close();
        toast(`${r.moved} membre(s) transféré(s)`);
        location.hash = `#/bataillons/${d.into}`;
      });
    };
}

export function announceForm(battalionId, done) {
  const m = modal(
    battalionId ? 'Annonce au bataillon' : 'Annonce générale',
    html`<form class="form" id="nf">
    <label class="field"><span>Titre</span><input name="title" required maxlength="140"></label>
    <label class="field"><span>Message</span><textarea name="body" rows="5"></textarea></label>
    <label class="field"><span>Bandeau flash en haut du site</span><select name="flash_hours" data-num>${options([0, 6, 24, 72, 168], 0, { label: (h) => (h ? `Oui, pendant ${h < 48 ? `${h} h` : `${h / 24} jours`}` : 'Non') })}</select></label>
    <label class="check"><input type="checkbox" name="pinned"><span>Épingler</span></label>
    <label class="check"><input type="checkbox" name="notify" checked><span>Notifier ${battalionId ? 'les membres du bataillon' : 'tous les ninjas'} (site, téléphone, Discord selon leurs réglages)</span></label>
    <label class="check"><input type="checkbox" name="discord"><span>Publier aussi sur le salon Discord (webhook)</span></label>
    <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn primary" type="submit">Publier</button></div></form>`,
  );
  onSubmit(m.el.querySelector('#nf'), async (d) => {
    await api('/announcements', { method: 'POST', body: { ...d, battalion_id: battalionId || null } });
    m.close();
    toast(d.flash_hours ? 'Annonce publiée, avec le bandeau flash' : 'Annonce publiée');
    if (d.flash_hours) {
      localStorage.removeItem('kunren-flash-vu');
      await refreshMe();
    }
    done && done();
  });
}
export { raw };
