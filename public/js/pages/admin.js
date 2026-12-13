// Administration et commandement : tableau de bord, fiches, affectations, réglages, droits, clans,
// distinctions, journal, outils.
import {
  api,
  state,
  html,
  raw,
  mount,
  can,
  fmtFull,
  ago,
  status,
  pill,
  empty,
  avatar,
  natures,
  toast,
  fail,
  modal,
  confirmBox,
  onSubmit,
  options,
  on,
  subnav,
  batTag,
  glyph,
  iconInput,
  iconDatalist,
} from '../lib.js';
import { refreshMe } from '../app.js';
import { battalionForm, announceForm, deleteBattalion } from './battalions.js';

// Sections de l'administration, rangées par thème. Chaque section n'apparaît qu'avec le droit indiqué.
const SECTIONS = [
  {
    title: 'Pilotage',
    items: [
      { key: 'tableau', label: 'Tableau de bord', perm: 'stats.view' },
      { key: 'journal', label: 'Journal des actions', perm: 'audit.view' },
    ],
  },
  {
    title: 'Effectifs',
    items: [
      { key: 'fiches', label: 'Livrets à valider', perm: 'user.manage' },
      { key: 'affectations', label: 'Affectations', perm: 'assignment.edit' },
      { key: 'bataillons', label: 'Bataillons', perm: 'battalion.admin' },
      { key: 'distinctions', label: 'Distinctions', perm: 'badge.award' },
      { key: 'pouvoirs', label: 'Pouvoirs supplémentaires', perm: 'admin.site' },
    ],
  },
  {
    title: 'Univers du RP',
    items: [
      { key: 'categories', label: 'Listes (grades, natures…)', perm: 'admin.site' },
      { key: 'clans', label: 'Clans et familles', perm: 'user.manage' },
    ],
  },
  {
    title: 'Site',
    items: [
      { key: 'reglages', label: 'Réglages', perm: 'admin.site' },
      { key: 'droits', label: 'Droits par rôle', perm: 'admin.site' },
      { key: 'discord', label: 'Discord et bot', perm: 'admin.site' },
      { key: 'outils', label: 'Sauvegardes et outils', perm: 'admin.site' },
    ],
  },
];

export async function render(main, { tab }) {
  const groups = SECTIONS.map((g) => ({
    ...g,
    items: g.items.filter((t) => can(t.perm)).map((t) => ({ ...t, href: `#/admin/${t.key}` })),
  }));
  const allowed = groups.flatMap((g) => g.items);
  if (!allowed.length) throw new Error('Accès réservé au commandement et aux administrateurs');
  const cur = allowed.find((t) => t.key === tab) || allowed[0];
  mount(
    main,
    html`<section class="page">
    <header class="page-head"><div><h1>${state.me.roles.includes('admin') ? 'Administration' : 'Commandement'}</h1><p class="muted">${cur.label}</p></div>
      <div class="row">${can('announcement.general') ? html`<button class="btn ghost" id="ann">Annonce générale</button>` : ''}</div></header>
    ${subnav(groups, cur.key)}
    <div id="tab"></div></section>`,
  );
  const a = main.querySelector('#ann');
  if (a) a.onclick = () => announceForm(null);
  const box = main.querySelector('#tab');
  const fns = {
    tableau: dashboard,
    fiches,
    affectations,
    bataillons,
    pouvoirs,
    categories,
    reglages,
    droits,
    discord: discordRoles,
    clans,
    distinctions,
    journal,
    outils,
  };
  await fns[cur.key](box);
}

// Remplace la zone par une copie vide : évite d'empiler les écouteurs `on()` à chaque rafraîchissement.
function fresh(box) {
  const n = box.cloneNode(false);
  box.replaceWith(n);
  return n;
}

async function dashboard(box) {
  const s = await api('/admin/stats');
  const maxAct = Math.max(1, ...s.activity.map((a) => a.presences || 0));
  mount(
    box,
    html`
    <div class="stats-row">
      <div class="stat"><b>${s.ninjas}</b><small>ninjas</small></div>
      <div class="stat"><b>${s.visitors}</b><small>aspirants</small></div>
      <div class="stat ${s.unassigned ? 'warn' : ''}"><b>${s.unassigned}</b><small>sans bataillon de base</small></div>
      <div class="stat"><b>${s.upcoming}</b><small>séances à venir</small></div>
      <div class="stat"><b>${s.presence_rate ?? '—'}${s.presence_rate != null ? ' %' : ''}</b><small>présence (30 j)</small></div>
      <div class="stat ${s.pending_applications ? 'warn' : ''}"><b>${s.pending_applications}</b><small>dossiers à traiter</small></div>
      <div class="stat"><b>${s.open_scouting}</b><small>repérages ouverts</small></div>
      <div class="stat ${s.active_operations ? 'bad' : ''}"><b>${s.active_operations}</b><small>opérations actives</small></div>
    </div>
    <div class="grid-2">
      <section class="card"><h2>Effectifs par bataillon</h2>
        <div class="bars">${s.battalions.map((b) => html`<div class="bar-row"><span class="bar-label">${b.name}</span><span class="bar"><span style="width:${Math.min(100, (b.members / Math.max(1, ...s.battalions.map((x) => x.members))) * 100)}%;--c:${b.color}"></span></span><b>${b.members}${b.max_members ? '/' + b.max_members : ''}</b></div>`)}</div></section>
      <section class="card"><h2>Activité (30 derniers jours)</h2>
        ${s.activity.length ? html`<div class="spark">${s.activity.map((a) => html`<span title="${a.day} : ${a.events} séance(s), ${a.presences || 0} présence(s)" style="height:${Math.max(4, ((a.presences || 0) / maxAct) * 100)}%"></span>`)}</div><p class="muted small">Présences par jour de séance.</p>` : empty("Pas encore d'activité.")}
        <h3>Instructeurs les plus actifs</h3>${s.top_instructors.length ? html`<ol class="list">${s.top_instructors.map((i) => html`<li><a href="#/ninjas/${i.id}">${i.char_name}</a><b>${i.n} séance(s)</b></li>`)}</ol>` : html`<p class="muted small">—</p>`}
      </section>
    </div>
    <div class="row wrap mt">${can('stats.view') ? html`<a class="btn ghost small" href="/api/admin/export/ninjas.csv">Exporter les ninjas (CSV)</a><a class="btn ghost small" href="/api/admin/export/inscriptions.csv">Exporter les inscriptions</a><a class="btn ghost small" href="/api/admin/export/affectations.csv">Exporter les affectations</a>` : ''}</div>`,
  );
}

async function fiches(box) {
  box = fresh(box);
  const list = await api('/fiches');
  const s = state.meta.settings;
  mount(
    box,
    html`<p class="muted">Les aspirants remplissent leur livret (nom, clan, nature, voie). La validation donne l'accès ninja et déclenche l'affectation automatique au bataillon de base le moins rempli.</p>
    ${
      list.length
        ? html`<div class="stack">${list.map(
            (u) => html`<article class="card fiche-row" data-id="${u.id}"><div class="row between wrap">
      <span class="row">${avatar(u, 44)}<span><a href="#/ninjas/${u.id}"><b>${u.char_name || u.display_name}</b></a><br><small class="muted">${u.clan ? 'Clan ' + u.clan + ' · ' : ''}${u.path || ''}${u.gifts ? ' · ' + u.gifts : ''} · ${u.discord ? 'Discord' : 'compte local'} · ${ago(u.created_at)}</small></span></span>
      <span class="row">${natures(u.chakra)}</span></div>${u.bio ? html`<p class="small">${u.bio}</p>` : ''}
      <div class="row wrap"><select data-grade>${options(s.grades, s.grades[1])}</select><button class="btn primary small" data-ok="${u.id}">Valider</button><button class="btn danger small" data-ko="${u.id}">Refuser</button></div></article>`,
          )}</div>`
        : empty('Aucun livret en attente.', '✔')
    }`,
  );
  on(box, 'click', '[data-ok]', async (e, b) => {
    const grade = b.closest('.fiche-row').querySelector('[data-grade]').value;
    const r = await api(`/users/${b.dataset.ok}/fiche`, { method: 'POST', body: { decision: 'valide', grade } }).catch(
      fail,
    );
    if (r) {
      toast(r.battalion ? `Validée · affectation : ${r.battalion}` : 'Livret validé');
      fiches(box);
    }
  });
  on(box, 'click', '[data-ko]', async (e, b) => {
    const reason = await confirmBox('Refuser ce livret ?', {
      danger: true,
      ok: 'Refuser',
      input: 'Motif (envoyé au joueur)',
    });
    if (!reason) return reason === '' && toast('Le motif est obligatoire', 'bad');
    await api(`/users/${b.dataset.ko}/fiche`, { method: 'POST', body: { decision: 'refuse', reason } }).catch(fail);
    fiches(box);
  });
}

async function affectations(box) {
  const [list, unassigned] = await Promise.all([api('/assignments'), api('/users?unassigned=1')]);
  mount(
    box,
    html`
    <section class="card"><header class="card-head"><h2>Ninjas sans bataillon de base (${unassigned.length})</h2>
      ${unassigned.length ? html`<button class="btn primary small" id="auto">Affecter automatiquement</button>` : ''}</header>
      <p class="muted small">Règle actuelle : ${state.meta.settings.autoAssignRule === 'manuel' ? 'affectation manuelle' : 'répartition équilibrée'} (modifiable dans Réglages).</p>
      ${unassigned.length ? html`<div class="tags">${unassigned.map((u) => html`<a class="pill" href="#/ninjas/${u.id}">${u.char_name || u.display_name}</a>`)}</div>` : html`<p class="ok-text">Tout le monde a un bataillon de base.</p>`}
    </section>
    <section class="card mt-l"><h2>Derniers mouvements</h2>
      <div class="table-wrap"><table class="table"><thead><tr><th>Ninja</th><th>Bataillon</th><th>Mouvement</th><th>Motif</th><th>Par</th><th>Date</th></tr></thead>
      <tbody>${list.map(
        (
          a,
        ) => html`<tr><td><a href="#/ninjas/${a.user_id}">${a.char_name || a.display_name}</a></td><td>${a.battalion}</td><td>${a.end_at ? pill('sortie', 'bad') : pill('entrée', 'ok')}</td>
        <td class="small">${a.end_at ? a.end_reason || '' : a.reason || ''}</td><td class="small">${a.author || 'système'}</td><td class="small">${fmtFull(a.end_at || a.start_at)}</td></tr>`,
      )}</tbody></table></div>
    </section>`,
  );
  const auto = box.querySelector('#auto');
  if (auto)
    auto.onclick = async () => {
      const r = await api('/assignments/auto', { method: 'POST' }).catch(fail);
      if (r) {
        toast(`${r.assigned} affectation(s)${r.remaining ? `, ${r.remaining} sans place` : ''}`);
        affectations(box);
      }
    };
}

async function bataillons(box, filters = {}) {
  box = fresh(box);
  const list = await api('/battalions?all=1');
  const cats = state.meta.settings.battalionCategories || [];
  const VIS = { public: 'Publique', members: 'Membres', staff: 'Confidentiel' };
  const f = { q: '', cat: '', st: 'actif', ...filters };
  const shown = list.filter(
    (b) =>
      (!f.q ||
        `${b.name} ${b.sigle || ''} ${b.nickname || ''} ${b.chief || ''}`.toLowerCase().includes(f.q.toLowerCase())) &&
      (!f.cat || (f.cat === '__none' ? !b.category : b.category === f.cat)) &&
      (f.st === 'tous' || (f.st === 'actif' ? b.status === 'actif' : b.status !== 'actif')),
  );
  const groups = [...cats, null]
    .map((c) => ({
      title: c || 'Sans catégorie',
      rows: shown.filter((b) => (c ? b.category === c : !cats.includes(b.category))),
    }))
    .filter((g) => g.rows.length);
  mount(
    box,
    html`<div class="row between wrap"><p class="muted">${list.length} bataillons. Crée, modifie, fusionne, ferme ou supprime sans toucher au code. Les catégories se gèrent dans <a href="#/admin/categories">Listes</a>.</p><button class="btn primary" id="new">Créer un bataillon</button></div>
    <div class="filters"><input type="search" id="bq" placeholder="Nom, sigle, chef…" value="${f.q}">
      <select id="bc"><option value="">Toutes les catégories</option>${options(cats, f.cat)}<option value="__none" ${f.cat === '__none' ? raw('selected') : ''}>Sans catégorie</option></select>
      <select id="bs">${options(['actif', 'ferme', 'tous'], f.st, { label: (k) => ({ actif: 'Actifs', ferme: 'Fermés', tous: 'Tous' })[k] })}</select></div>
    ${
      groups.length
        ? groups.map(
            (g) => html`<h3 class="cat-title">${g.title} <span class="muted small">(${g.rows.length})</span></h3>
    <div class="table-wrap"><table class="table"><thead><tr><th>Bataillon</th><th>Type</th><th>Membres</th><th>Chef</th><th>Visibilité</th><th>Statut</th><th></th></tr></thead>
    <tbody>${g.rows.map(
      (
        b,
      ) => html`<tr><td>${batTag(b)}${b.nickname ? html` <small class="muted">${b.nickname}</small>` : ''}</td><td class="small">${b.kind === 'base' ? 'Base' : 'Spécialisé'}</td>
      <td>${b.members}${b.max_members ? '/' + b.max_members : ''}</td><td class="small">${b.chief || html`<span class="muted">—</span>`}</td><td class="small">${VIS[b.visibility] || b.visibility}</td><td>${b.status === 'actif' ? pill('actif', 'ok') : pill(b.status)}</td>
      <td class="row nowrap"><button class="btn small ghost" data-edit="${b.id}">Modifier</button><button class="icon-btn" title="Supprimer définitivement" aria-label="Supprimer" data-delb="${b.id}">✕</button></td></tr>`,
    )}</tbody></table></div>`,
          )
        : empty('Aucun bataillon ne correspond.')
    }`,
  );
  const again = () => bataillons(box, f);
  box.querySelector('#new').onclick = () => battalionForm(null, again);
  let t;
  box.querySelector('#bq').addEventListener('input', (e) => {
    clearTimeout(t);
    t = setTimeout(() => {
      f.q = e.target.value;
      again().then(() => {
        const q = document.getElementById('bq');
        if (q) {
          q.focus();
          q.setSelectionRange(q.value.length, q.value.length);
        }
      });
    }, 300);
  });
  box.querySelector('#bc').onchange = (e) => {
    f.cat = e.target.value;
    again();
  };
  box.querySelector('#bs').onchange = (e) => {
    f.st = e.target.value;
    again();
  };
  on(box, 'click', '[data-edit]', async (e, b) => battalionForm(await api(`/battalions/${b.dataset.edit}`), again));
  on(box, 'click', '[data-delb]', (e, btn) =>
    deleteBattalion(
      list.find((x) => String(x.id) === btn.dataset.delb),
      again,
    ),
  );
}

// ── Pouvoirs supplémentaires : la liste des capacités rares que le staff accorde ──
async function pouvoirs(box, data) {
  box = fresh(box);
  const list = data || (await api('/powers'));
  const s = state.meta.settings;
  mount(
    box,
    html`<p class="muted">Les pouvoirs supplémentaires s'ajoutent au livret d'un ninja, en plus de sa voie et de ses natures : invocation, technique rare, maîtrise…
    Ils s'accordent depuis le livret (bouton « Maîtrises et pouvoirs ») ou automatiquement par un rôle Discord. Le ninja est prévenu.</p>
    <div class="table-wrap"><table class="table"><thead><tr><th>Pouvoir</th><th>Famille</th><th>Condition</th><th>Détenteurs</th><th>Actif</th><th></th></tr></thead>
    <tbody>${list.map(
      (
        p,
        i,
      ) => html`<tr data-id="${p.id}"><td><span class="power" style="--c:${p.color || 'var(--accent)'}">${p.name}</span><br><small class="muted">${p.description || ''}</small></td>
      <td class="small">${p.kind || '—'}</td><td class="small">${[p.req_chakra && `Nature ${p.req_chakra}`, p.req_grade && `Grade ${p.req_grade}+`].filter(Boolean).join(' · ') || '—'}</td>
      <td>${p.holders ? html`<a href="#/ninjas?pouvoir=${p.id}">${p.holders}</a>` : 0}</td><td>${p.active ? pill('oui', 'ok') : pill('non')}</td>
      <td class="row nowrap"><button class="icon-btn" data-up title="Monter" ${i === 0 ? raw('disabled') : ''}>↑</button><button class="icon-btn" data-down title="Descendre" ${i === list.length - 1 ? raw('disabled') : ''}>↓</button>
        <button class="btn small ghost" data-edit>Modifier</button><button class="icon-btn" data-del aria-label="Supprimer">✕</button></td></tr>`,
    )}</tbody></table></div>
    <div class="actions"><button class="btn primary" id="new">Nouveau pouvoir</button></div>`,
  );
  const again = (l) => pouvoirs(box, l);
  const form = (p) => {
    const m = modal(
      p ? `Modifier : ${p.name}` : 'Nouveau pouvoir supplémentaire',
      html`<form class="form" id="pf"><div class="grid-2">
      <label class="field"><span>Nom</span><input name="name" required maxlength="60" value="${p ? p.name : ''}" placeholder="Invocation du loup"></label>
      <label class="field"><span>Famille</span><input name="kind" maxlength="40" value="${p ? p.kind || '' : ''}" placeholder="Invocation, Technique, Maîtrise…"></label>
      <label class="field"><span>Nature requise</span><select name="req_chakra">${options(s.chakraNatures, p && p.req_chakra, { empty: '—' })}</select></label>
      <label class="field"><span>Grade minimum</span><select name="req_grade">${options(s.grades, p && p.req_grade, { empty: '—' })}</select></label>
      <label class="field"><span>Couleur</span><input type="color" name="color" value="${(p && p.color) || '#c2410c'}"></label></div>
      <label class="field"><span>Ce que le pouvoir permet</span><textarea name="description" rows="3" maxlength="1000">${p ? p.description || '' : ''}</textarea></label>
      ${p ? html`<label class="check"><input type="checkbox" name="active" ${p.active ? raw('checked') : ''}><span>Actif (proposé sur les livrets)</span></label>` : ''}
      <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn primary" type="submit">Enregistrer</button></div></form>`,
    );
    onSubmit(m.el.querySelector('#pf'), async (d) => {
      const r = p
        ? await api(`/admin/powers/${p.id}`, { method: 'PUT', body: d })
        : await api('/admin/powers', { method: 'POST', body: d });
      m.close();
      toast('Pouvoir enregistré');
      again(r.list);
    });
  };
  const rowOf = (el) => list.find((x) => String(x.id) === el.closest('tr').dataset.id);
  box.querySelector('#new').onclick = () => form(null);
  on(box, 'click', '[data-edit]', (e, b) => form(rowOf(b)));
  const move = async (b, dir) => {
    const ids = list.map((x) => x.id);
    const i = ids.indexOf(rowOf(b).id);
    const j = i + dir;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    const r = await api('/admin/powers-order', { method: 'PUT', body: { ids } }).catch(fail);
    if (r) again(r.list);
  };
  on(box, 'click', '[data-up]', (e, b) => move(b, -1));
  on(box, 'click', '[data-down]', (e, b) => move(b, 1));
  on(box, 'click', '[data-del]', async (e, b) => {
    const p = rowOf(b);
    const msg = p.holders
      ? `${p.holders} ninja(s) détiennent « ${p.name} ». Le supprimer le retire de leurs livrets. Pour le garder dans l'historique, désactive-le plutôt.`
      : `Supprimer « ${p.name} » ?`;
    if (!(await confirmBox(msg, { danger: true, ok: 'Supprimer' }))) return;
    const r = await api(`/admin/powers/${p.id}`, { method: 'DELETE', body: { confirm: true } }).catch(fail);
    if (r) {
      toast('Pouvoir supprimé');
      again(r.list);
    }
  });
}

async function categories(box, data) {
  box = fresh(box);
  const lists = data || (await api('/admin/lists'));
  const val = (l, it) => (l.keyed ? it.key : it);
  const lab = (l, it) => (l.keyed ? it.label : it);
  mount(
    box,
    html`<p class="muted">Ajoute, renomme, réordonne ou supprime les éléments de chaque liste. Les changements s'appliquent tout de suite sur tout le site.
    Renommer un grade, une nature ou une voie met aussi à jour les fiches qui l'utilisent.</p>
    ${iconDatalist()}<div class="lists-grid">${lists.map(
      (l) => html`<section class="card list-card" data-list="${l.key}">
      <header class="card-head"><h2>${l.label}</h2><span class="muted small">${l.items.length} élément(s)</span></header>
      <p class="muted small">${l.help}</p>
      <ul class="list-items">${l.items.map(
        (it, i) => html`<li data-value="${val(l, it)}">
        <span class="order"><button type="button" class="icon-btn" data-up title="Monter" ${i === 0 ? raw('disabled') : ''}>↑</button><button type="button" class="icon-btn" data-down title="Descendre" ${i === l.items.length - 1 ? raw('disabled') : ''}>↓</button></span>
        ${l.icons ? iconInput('data-f="icon"', it.icon || '') : ''}
        <input class="grow" data-f="label" value="${lab(l, it)}" maxlength="60" aria-label="Nom">
        ${l.target ? html`<label class="check small" title="Ajoute le suivi d'une cible (en fuite, capturée…)"><input type="checkbox" data-f="target" ${it.target ? raw('checked') : ''}><span>Cible</span></label>` : ''}
        <span class="pill small" title="Fiches, cours ou opérations qui utilisent cet élément">${l.usage[val(l, it)] || 0}</span>
        <button type="button" class="icon-btn ok-btn" data-save title="Enregistrer le nom">✓</button>
        <button type="button" class="icon-btn" data-del title="Supprimer">✕</button></li>`,
      )}</ul>
      <form class="row add-item" data-add>${l.icons ? iconInput('name="icon"') : ''}<input name="label" class="grow" placeholder="Nouvel élément…" maxlength="60" required>
        ${l.target ? html`<label class="check small"><input type="checkbox" name="target"><span>Cible</span></label>` : ''}<button class="btn primary small" type="submit">Ajouter</button></form>
    </section>`,
    )}</div>`,
  );
  const done = async (r, msg) => {
    if (!r) return;
    toast(msg);
    await refreshMe();
    categories(box, r);
  };
  const ctx = (el) => {
    const card = el.closest('[data-list]');
    const l = lists.find((x) => x.key === card.dataset.list);
    const li = el.closest('li');
    return { l, li, value: li && li.dataset.value };
  };
  on(box, 'submit', '[data-add]', async (e, f) => {
    e.preventDefault();
    const { l } = ctx(f);
    const body = {
      label: f.label.value,
      icon: f.icon ? f.icon.value : undefined,
      target: f.target ? f.target.checked : undefined,
    };
    done(await api(`/admin/lists/${l.key}`, { method: 'POST', body }).catch(fail), 'Élément ajouté');
  });
  on(box, 'click', '[data-save]', async (e, b) => {
    const { l, li, value } = ctx(b);
    const q = (k) => li.querySelector(`[data-f=${k}]`);
    const body = { value, label: q('label').value };
    if (q('icon')) body.icon = q('icon').value;
    if (q('target')) body.target = q('target').checked;
    done(await api(`/admin/lists/${l.key}`, { method: 'PATCH', body }).catch(fail), 'Enregistré');
  });
  const move = async (b, dir) => {
    const { l, value } = ctx(b);
    const vals = l.items.map((it) => val(l, it));
    const i = vals.indexOf(value);
    const j = i + dir;
    if (j < 0 || j >= vals.length) return;
    [vals[i], vals[j]] = [vals[j], vals[i]];
    done(
      await api(`/admin/lists/${l.key}/order`, { method: 'PUT', body: { values: vals } }).catch(fail),
      'Ordre enregistré',
    );
  };
  on(box, 'click', '[data-up]', (e, b) => move(b, -1));
  on(box, 'click', '[data-down]', (e, b) => move(b, 1));
  on(box, 'click', '[data-del]', async (e, b) => {
    const { l, value } = ctx(b);
    const it = l.items.find((x) => val(l, x) === value);
    const used = l.usage[value] || 0;
    if (!used) {
      if (
        await confirmBox(`Supprimer « ${lab(l, it)} » de la liste ${l.label} ? Personne ne l'utilise pour l'instant.`, {
          danger: true,
          ok: 'Supprimer',
        })
      )
        done(await api(`/admin/lists/${l.key}/delete`, { method: 'POST', body: { value } }).catch(fail), 'Supprimé');
      return;
    }
    const others = l.items.filter((x) => val(l, x) !== value);
    const m = modal(
      `Supprimer « ${lab(l, it)} »`,
      html`<form class="form" id="rf">
      <p><b>${used}</b> livret(s), cours ou opération(s) utilisent encore cet élément. Choisis par quoi le remplacer partout.</p>
      <label class="field"><span>Remplacer par</span><select name="replace" ${l.keyed ? raw('required') : ''}>${l.keyed ? '' : html`<option value="">(rien, laisser vide)</option>`}${options(
        others.map((x) => val(l, x)),
        '',
        {
          label: (v) =>
            lab(
              l,
              others.find((x) => val(l, x) === v),
            ),
        },
      )}</select></label>
      <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn danger" type="submit">Remplacer et supprimer</button></div></form>`,
    );
    onSubmit(m.el.querySelector('#rf'), async (d) => {
      const r = await api(`/admin/lists/${l.key}/delete`, {
        method: 'POST',
        body: { value, replace: d.replace || null },
      });
      m.close();
      done(r, 'Supprimé et remplacé');
    });
  });
}

async function reglages(box) {
  const s = await api('/admin/settings');
  mount(
    box,
    html`<form class="form" id="sf">
    <section class="card"><h2>Identité</h2><div class="grid-3">
      <label class="field"><span>Nom du site</span><input name="siteName" value="${s.siteName}"></label>
      <label class="field"><span>Village</span><input name="village" value="${s.village}"></label>
      <label class="field"><span>Kanji du nom (le 1er sert de logo)</span><input name="siteKanji" maxlength="8" value="${s.siteKanji || ''}"></label>
      <label class="field"><span>Dirigeant actuel (vide = masqué)</span><input name="kage" maxlength="80" value="${s.kage || ''}" placeholder="Nom ou titre du chef du village"></label></div>
      <label class="field"><span>Texte d'accueil</span><textarea name="welcomeText" rows="2">${s.welcomeText}</textarea></label></section>
    <section class="card mt"><h2>Univers du RP</h2><p class="muted small">Grades, natures, voies, spécialités, notes, catégories de cours et de bataillons, niveaux, types de mission et d'ordre : tout se gère dans <a href="#/admin/categories">Listes</a>. Les pouvoirs ont leur propre page : <a href="#/admin/pouvoirs">Pouvoirs supplémentaires</a>.</p>
      <label class="field"><span>Grade qui autorise une deuxième nature de chakra</span><select name="secondNatureMinGrade">${options(s.grades, s.secondNatureMinGrade)}</select></label></section>
    <section class="card mt"><h2>Bataillons et recrutement</h2><div class="grid-3">
      <label class="field"><span>Placement des nouveaux ninjas en bataillon de base</span><select name="autoAssignRule">${options(['equilibre', 'manuel'], s.autoAssignRule, { label: (k) => (k === 'equilibre' ? 'Automatique : le moins rempli' : 'À la main uniquement') })}</select></label>
      <label class="field"><span>Nombre max. de bataillons spécialisés par ninja</span><input type="number" name="maxSpecialPerNinja" data-num min="0" value="${s.maxSpecialPerNinja}"></label>
      <label class="field"><span>Qui corrige les examens écrits</span><select name="testCorrector">${options(['commandement', 'chef', 'instructeur'], s.testCorrector, { label: (k) => ({ commandement: 'Le commandement', chef: 'Le chef du bataillon visé', instructeur: 'Les instructeurs' })[k] })}</select></label></div>
      <label class="check"><input type="checkbox" name="chefsDecide" ${s.chefsDecide ? raw('checked') : ''}><span>Les chefs de bataillon acceptent ou refusent eux-mêmes les candidatures</span></label>
      <label class="check"><input type="checkbox" name="autoSendTest" ${s.autoSendTest ? raw('checked') : ''}><span>Envoyer l'examen écrit dès qu'un ninja candidate</span></label></section>
    <section class="card mt"><h2>Points de mérite et rappels</h2><div class="grid-3">
      <label class="field"><span>Points gagnés par présence</span><input type="number" name="xpPerPresence" data-num min="0" value="${s.xpPerPresence}"></label>
      <label class="field"><span>Points gagnés par capture</span><input type="number" name="captureXp" data-num min="0" value="${s.captureXp ?? 10}"></label>
      <label class="field"><span>Points en plus selon la note (ex : S=15, SS=25)</span><input id="bonus" value="${Object.entries(
        s.xpBonusByNote || {},
      )
        .map(([k, v]) => `${k}=${v}`)
        .join(', ')}"></label>
      <label class="field"><span>Rappel avant une séance (minutes)</span><input type="number" name="reminderMinutes" data-num min="5" value="${s.reminderMinutes}"></label></div></section>
    <section class="card mt"><h2>Accès au site</h2><p class="muted small">Le bot et les rôles Discord se règlent dans <a href="#/admin/discord">Discord et bot</a>.</p>
      <label class="field"><span>Webhook Discord du salon d'annonces</span><input name="discordWebhook" value="${s.discordWebhook}" placeholder="https://discord.com/api/webhooks/…"></label>
      <label class="check"><input type="checkbox" name="allowSelfRegister" ${s.allowSelfRegister ? raw('checked') : ''}><span>Autoriser la création de compte avec identifiant et mot de passe (sans Discord)</span></label>
      <label class="check"><input type="checkbox" name="maintenance" ${s.maintenance ? raw('checked') : ''}><span>Mode maintenance (seuls les admins accèdent au site)</span></label>
      <label class="field"><span>Message de maintenance</span><input name="maintenanceMessage" value="${s.maintenanceMessage}"></label></section>
    <div class="actions sticky"><button class="btn primary" type="submit">Enregistrer les réglages</button></div></form>`,
  );
  onSubmit(box.querySelector('#sf'), async (d) => {
    d.xpBonusByNote = Object.fromEntries(
      box
        .querySelector('#bonus')
        .value.split(',')
        .map((x) => x.split('=').map((y) => y.trim()))
        .filter((x) => x[0] && x[1])
        .map(([k, v]) => [k, Number(v)]),
    );
    await api('/admin/settings', { method: 'PUT', body: d });
    await refreshMe();
    toast('Réglages enregistrés');
  });
}

async function droits(box) {
  const { roles, perms, groups, matrix } = await api('/admin/permissions');
  const row = (k) => html`<tr><td>${perms[k]}<br><code class="muted small">${k}</code></td>
      ${roles.map((r) => html`<td class="center"><input type="checkbox" data-role="${r.key}" data-perm="${k}" aria-label="${r.label} : ${perms[k]}" ${r.key === 'admin' ? raw('checked disabled') : (matrix[r.key] || []).includes(k) ? raw('checked') : ''}></td>`)}</tr>`;
  mount(
    box,
    html`<p class="muted">Coche ce que chaque rôle peut faire. Les rôles se cumulent : un instructeur qui est aussi chef de bataillon a les deux séries de droits.
    L'administrateur a toujours tout. Les membres du Conseil stratégique et des pôles de la diplomatie ont leurs accès par leur place, sans case à cocher.</p>
    <form id="pf"><div class="table-wrap"><table class="table matrix"><thead><tr><th>Ce que le rôle peut faire</th>${roles.map((r) => html`<th>${r.label}</th>`)}</tr></thead>
    <tbody>${groups.map((g) => html`<tr class="group-row"><th colspan="${roles.length + 1}">${g.title}</th></tr>${g.perms.filter((k) => k !== 'admin.site').map(row)}`)}</tbody></table></div>
    <div class="actions sticky"><button class="btn primary" type="submit">Enregistrer les droits</button></div></form>`,
  );
  box.querySelector('#pf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const m = {};
    for (const r of roles)
      if (r.key !== 'admin')
        m[r.key] = [...box.querySelectorAll(`[data-role="${r.key}"]:checked`)].map((c) => c.dataset.perm);
    try {
      await api('/admin/permissions', { method: 'PUT', body: { matrix: m } });
      await refreshMe();
      toast('Droits enregistrés');
    } catch (err) {
      fail(err);
    }
  });
}

async function clans(box) {
  box = fresh(box);
  const list = state.meta.clans;
  const fams = state.meta.families || [];
  mount(
    box,
    html`<section class="card"><h2>Clans</h2>
    <form class="form row wrap" id="cf"><input name="name" placeholder="Nom du clan" required maxlength="60"><input name="gifts" placeholder="Dons héréditaires" class="grow"><button class="btn primary" type="submit">Ajouter</button></form>
    <div class="table-wrap mt"><table class="table"><thead><tr><th>Clan</th><th>Dons héréditaires</th><th></th></tr></thead>
    <tbody>${list.map(
      (
        c,
      ) => html`<tr data-id="${c.id}"><td><input data-f="name" value="${c.name}"></td><td><input data-f="gifts" value="${c.gifts || ''}" class="grow"></td>
      <td class="row nowrap"><button class="btn small ghost" data-save="${c.id}">Enregistrer</button><button class="icon-btn" data-del="${c.id}" aria-label="Supprimer">✕</button></td></tr>`,
    )}</tbody></table></div></section>
  <section class="card mt-l"><h2>Familles</h2>
    <p class="muted small">La famille s'ajoute sur le livret, à côté du clan. Le type est libre : famille majeure, famille, clan mineur…</p>
    <form class="form row wrap" id="ff"><input name="name" placeholder="Nom de la famille" required maxlength="60"><input name="kind" placeholder="Type" maxlength="40"><input name="description" placeholder="Description courte" class="grow" maxlength="1000"><button class="btn primary" type="submit">Ajouter</button></form>
    <div class="table-wrap mt"><table class="table"><thead><tr><th>Famille</th><th>Type</th><th>Description</th><th></th></tr></thead>
    <tbody>${
      fams.length
        ? fams.map(
            (
              f,
            ) => html`<tr><td><input data-f="name" value="${f.name}"></td><td><input data-f="kind" value="${f.kind || ''}"></td><td><input data-f="description" value="${f.description || ''}" class="grow"></td>
      <td class="row nowrap"><button class="btn small ghost" data-fsave="${f.id}">Enregistrer</button><button class="icon-btn" data-fdel="${f.id}" aria-label="Supprimer">✕</button></td></tr>`,
          )
        : html`<tr><td class="muted" colspan="4">Aucune famille.</td></tr>`
    }</tbody></table></div></section>`,
  );
  const reload = async () => {
    await refreshMe();
    clans(box);
  };
  const val = (tr, f) => tr.querySelector(`[data-f=${f}]`).value;
  onSubmit(box.querySelector('#cf'), async (d) => {
    await api('/admin/clans', { method: 'POST', body: d });
    toast('Clan ajouté');
    reload();
  });
  on(box, 'click', '[data-save]', async (e, b) => {
    const tr = b.closest('tr');
    await api(`/admin/clans/${b.dataset.save}`, {
      method: 'PUT',
      body: { name: val(tr, 'name'), gifts: val(tr, 'gifts') },
    }).catch(fail);
    toast('Enregistré');
  });
  on(box, 'click', '[data-del]', async (e, b) => {
    if (await confirmBox("Supprimer ce clan ? Les fiches liées n'auront plus de clan.", { danger: true })) {
      await api(`/admin/clans/${b.dataset.del}`, { method: 'DELETE' }).catch(fail);
      reload();
    }
  });
  onSubmit(box.querySelector('#ff'), async (d) => {
    await api('/admin/families', { method: 'POST', body: d });
    toast('Famille ajoutée');
    reload();
  });
  on(box, 'click', '[data-fsave]', async (e, b) => {
    const tr = b.closest('tr');
    try {
      await api(`/admin/families/${b.dataset.fsave}`, {
        method: 'PUT',
        body: { name: val(tr, 'name'), kind: val(tr, 'kind'), description: val(tr, 'description') },
      });
      await refreshMe();
      toast('Enregistré');
    } catch (err) {
      fail(err);
    }
  });
  on(box, 'click', '[data-fdel]', async (e, b) => {
    if (await confirmBox("Supprimer cette famille ? Les fiches liées n'auront plus de famille.", { danger: true })) {
      await api(`/admin/families/${b.dataset.fdel}`, { method: 'DELETE' }).catch(fail);
      reload();
    }
  });
}

// ── Rôles Discord : ce que chaque rôle du serveur donne sur le site ───────
const ROLE_TYPES = [
  { key: 'role', label: 'Rôle du site' },
  { key: 'grade', label: 'Grade' },
  { key: 'chakra', label: 'Nature de chakra' },
  { key: 'maitrise', label: "Maîtrise d'une nature" },
  { key: 'pouvoir', label: 'Pouvoir supplémentaire' },
  { key: 'battalion', label: 'Bataillon' },
  { key: 'clan', label: 'Clan' },
  { key: 'famille', label: 'Famille' },
  { key: 'pole', label: 'Pôle de la diplomatie' },
  { key: 'conseil', label: 'Conseil stratégique' },
];
const TYPE_LABEL = Object.fromEntries(ROLE_TYPES.map((t) => [t.key, t.label]));

/** Guide de mise en route du bot : chaque étape se coche toute seule quand le serveur la voit faite. */
function botGuide(d) {
  const e = d.env_vars || {};
  const b = d.bot;
  const steps = [
    {
      ok: e.DISCORD_CLIENT_ID && e.DISCORD_CLIENT_SECRET,
      title: "Créer l'application Discord",
      body: html`Sur <a href="https://discord.com/developers/applications" target="_blank" rel="noopener">le portail des développeurs Discord</a>, « New Application ».
        Onglet <b>OAuth2</b> : copie le <b>Client ID</b> et le <b>Client Secret</b>, et ajoute l'adresse de redirection <code>${d.redirect}</code>.`,
    },
    {
      ok: e.DISCORD_BOT_TOKEN,
      title: 'Créer le bot et copier son jeton',
      body: html`Onglet <b>Bot</b> : « Reset Token », copie le jeton (il ne s'affiche qu'une fois, ne le partage jamais).
        Plus bas, active <b>Server Members Intent</b> : c'est lui qui permet de voir les rôles changer en direct.`,
    },
    {
      ok: e.DISCORD_GUILD_ID,
      title: "Repérer l'identifiant du serveur",
      body: html`Dans Discord : Paramètres utilisateur › Avancés › <b>Mode développeur</b>. Puis clic droit sur le serveur › <b>Copier l'identifiant du serveur</b>.`,
    },
    {
      ok: e.DISCORD_CLIENT_ID && e.DISCORD_BOT_TOKEN && e.DISCORD_GUILD_ID,
      title: "Mettre les clés sur l'hébergeur (Railway)",
      body: html`Railway › le service Kunren › onglet <b>Variables</b>. Ajoute <code>DISCORD_CLIENT_ID</code>, <code>DISCORD_CLIENT_SECRET</code>, <code>DISCORD_BOT_TOKEN</code>
        et <code>DISCORD_GUILD_ID</code>, puis laisse Railway redémarrer le site (une à deux minutes). Les étapes de ce guide se cochent toutes seules.`,
    },
    {
      ok: b.ready,
      title: 'Inviter le bot sur le serveur',
      body: b.invite
        ? html`<a class="btn small primary" href="${b.invite}" target="_blank" rel="noopener">Inviter le bot</a> Choisis ton serveur et valide. Il ne demande que trois permissions : voir les salons, écrire, intégrer des liens.
        Place ensuite son rôle <b>au-dessus</b> des rôles qu'il doit lire.`
        : html`Le lien d'invitation apparaît ici dès que le jeton est en place.`,
    },
    {
      ok: d.map.length > 0,
      title: 'Classer les rôles du serveur',
      body: html`Clique sur <b>Classer automatiquement</b> : le site reconnaît les rôles dont le nom correspond à un grade, une nature, un clan, une famille, un bataillon, un pouvoir ou au Conseil.
        Vérifie, complète à la main ce qui manque, puis <b>Enregistrer</b>.`,
    },
    {
      ok: !!b.lastSync,
      title: 'Tout resynchroniser',
      body: html`Le bouton <b>Tout resynchroniser</b> relit les rôles de tous les membres déjà reliés. Ensuite, chaque rôle donné ou retiré sur Discord met le livret à jour en direct.`,
    },
  ];
  const done = steps.filter((x) => x.ok).length;
  return html`<details class="card guide" ${done < steps.length ? raw('open') : ''}><summary><h2>Mettre en route le bot</h2><span class="pill ${done === steps.length ? 'ok' : 'warn'}">${done}/${steps.length} étapes</span></summary>
    <ol class="guide-steps">${steps.map((x, i) => html`<li class="${x.ok ? 'ok' : ''}"><span class="gs-n">${x.ok ? '✓' : i + 1}</span><div><b>${x.title}</b><p class="small">${x.body}</p></div></li>`)}</ol></details>`;
}
async function discordRoles(box) {
  box = fresh(box);
  const d = await api('/admin/discord-roles');
  const s = state.meta.settings;
  const b = d.bot;
  const guildRoles = d.roles || [];
  const byId = new Map(guildRoles.map((r) => [r.id, r]));
  const values = (type) =>
    ({
      role: state.meta.roles.map((r) => ({ v: r.key, l: r.label })),
      grade: s.grades.map((g) => ({ v: g, l: g })),
      chakra: s.chakraNatures.map((c) => ({ v: c, l: c })),
      battalion: d.battalions.map((x) => ({ v: String(x.id), l: x.name })),
      clan: state.meta.clans.map((c) => ({ v: String(c.id), l: c.name })),
      famille: (state.meta.families || []).map((f) => ({ v: String(f.id), l: f.name })),
      pole: d.poles.map((p) => ({ v: p.key, l: p.name })),
      maitrise: s.chakraNatures.map((c) => ({ v: c, l: `Maître ${c}` })),
      pouvoir: (d.powers || []).map((p) => ({ v: String(p.id), l: p.name })),
      conseil: [
        { v: 'conseiller', l: 'Conseiller' },
        { v: 'president', l: 'Présidence' },
        { v: 'observateur', l: 'Observateur' },
      ],
    })[type] || [];
  const rows = d.map.map((m) => ({ ...m }));
  const botLine = !b.configured
    ? html`<p class="muted small">Bot non configuré : ajoute <code>DISCORD_BOT_TOKEN</code> et <code>DISCORD_GUILD_ID</code> sur Railway (guide, étapes 2 et 3). Sans bot, les rôles sont lus à chaque connexion avec Discord.</p>`
    : b.ready
      ? html`<p class="ok-text small">● Connecté à « ${b.guild} » · ${b.members} membres · ${b.commands} commande(s)${b.lastSync ? html` · resynchronisé ${ago(b.lastSync)}` : ''}</p>`
      : html`<p class="bad-text small">● ${b.error || (b.connecting ? 'Connexion en cours…' : 'Hors ligne')}</p>`;
  mount(
    box,
    html`${botGuide(d)}<section class="card mt-l">
    <div class="card-head"><h2>État du bot</h2>
      <div class="row wrap">${b.invite ? html`<a class="btn small ghost" href="${b.invite}" target="_blank" rel="noopener">Inviter le bot sur le serveur</a>` : ''}
        ${b.ready ? html`<button class="btn small ghost" type="button" id="test-dm">M'envoyer un message test</button><button class="btn small primary" type="button" id="resync">Tout resynchroniser</button>` : ''}</div></div>
    ${botLine}
    ${b.warning ? html`<p class="warn-text small">${b.warning}</p>` : ''}
    ${
      !d.discord
        ? html`<p class="warn-text small">La connexion avec Discord n'est pas encore configurée (variables DISCORD_CLIENT_ID et DISCORD_CLIENT_SECRET).</p>`
        : !d.guild
          ? html`<p class="warn-text small">Il manque l'identifiant du serveur Discord (variable DISCORD_GUILD_ID) pour lire les rôles.</p>`
          : ''
    }
    ${b.lastEvent ? html`<p class="muted small">Dernière détection : ${b.lastEvent.user} · ${b.lastEvent.changes.join(', ')} · ${ago(b.lastEvent.at)}</p>` : ''}
  </section>
  <section class="card mt-l">
    <h2>Correspondances</h2>
    <p class="muted">Pour chaque rôle du serveur, choisis ce qu'il donne sur le site. Les rôles sont lus à chaque connexion avec Discord et, si le bot est connecté, dès qu'ils changent.</p>
    <div class="stack mt">
      <label class="check"><input type="checkbox" id="opt-removals" ${d.options.removals ? raw('checked') : ''}><span>Retirer le clan, la famille et la place de simple membre d'un pôle quand le rôle Discord disparaît <small class="muted">(le grade, les natures, les bataillons et les rôles du site ne sont jamais retirés)</small></span></label>
      <label class="check"><input type="checkbox" id="opt-dm" ${d.options.dm ? raw('checked') : ''}><span>Envoyer aussi les notifications du site en message privé Discord <small class="muted">(bot requis ; chacun peut le refuser depuis son livret)</small></span></label>
    </div>
    ${d.env ? html`<p class="muted small mt">${d.env} correspondance(s) viennent aussi de la variable ROLE_MAP du serveur.</p>` : ''}
    ${
      guildRoles.length
        ? ''
        : html`<details class="mt"><summary class="small">Trouver l'identifiant d'un rôle Discord</summary>
      <p class="small">Dans Discord : Paramètres utilisateur › Avancés › active le <b>Mode développeur</b>. Puis Paramètres du serveur › Rôles, clic droit sur le rôle › <b>Copier l'identifiant du rôle</b>. Avec le bot connecté, les rôles se choisissent directement par leur nom.</p></details>`
    }
    <div class="table-wrap mt"><table class="table"><thead><tr><th>Rôle Discord</th>${guildRoles.length ? '' : html`<th>Nom (repère)</th>`}<th>Donne</th><th>Valeur</th><th></th></tr></thead>
      <tbody id="rows"></tbody></table></div>
    <div id="suggest-box"></div>
    <div class="actions">${guildRoles.length ? html`<button class="btn ghost" type="button" id="auto">Classer automatiquement</button>` : ''}<button class="btn ghost" type="button" id="add">Ajouter une correspondance</button><button class="btn primary" type="button" id="save">Enregistrer</button></div>
  </section>`,
  );
  const body = box.querySelector('#rows');
  const roleCell = (m) =>
    guildRoles.length
      ? html`<select data-f="id"><option value="">Choisir un rôle…</option>${guildRoles.map((r) => html`<option value="${r.id}" ${r.id === m.id ? raw('selected') : ''}>${r.name}</option>`)}
        ${m.id && !byId.has(m.id) ? html`<option value="${m.id}" selected>${m.label || m.id} (introuvable sur le serveur)</option>` : ''}</select>`
      : html`<input data-f="id" value="${m.id}" placeholder="123456789012345678" inputmode="numeric" maxlength="25">`;
  const draw = () =>
    mount(
      body,
      rows.length
        ? html`${rows.map(
            (m, i) => html`<tr data-i="${i}">
      <td>${roleCell(m)}</td>
      ${guildRoles.length ? '' : html`<td><input data-f="label" value="${m.label || ''}" placeholder="Ex. : Famille Amano" maxlength="80"></td>`}
      <td><select data-f="type">${options(ROLE_TYPES, m.type, { value: (t) => t.key, label: (t) => t.label })}</select></td>
      <td><select data-f="value">${options(values(m.type), m.value, { empty: 'Choisir…', value: (o) => o.v, label: (o) => o.l })}</select></td>
      <td><button class="icon-btn" type="button" data-rm="${i}" aria-label="Retirer">✕</button></td></tr>`,
          )}`
        : html`<tr><td colspan="5" class="muted">Aucune correspondance pour l'instant.</td></tr>`,
    );
  draw();
  const rowOf = (el) => rows[Number(el.closest('tr').dataset.i)];
  on(body, 'input', 'input[data-f]', (e, el) => {
    rowOf(el)[el.dataset.f] = el.value.trim();
  });
  on(body, 'change', 'select[data-f]', (e, el) => {
    const r = rowOf(el);
    if (el.dataset.f === 'type') {
      r.type = el.value;
      r.value = '';
      draw();
      return;
    }
    r[el.dataset.f] = el.value;
    if (el.dataset.f === 'id' && byId.has(el.value)) r.label = byId.get(el.value).name;
  });
  on(body, 'click', '[data-rm]', (e, btn) => {
    rows.splice(Number(btn.dataset.rm), 1);
    draw();
  });
  box.querySelector('#add').onclick = () => {
    rows.push({ id: '', label: '', type: 'famille', value: '' });
    draw();
    body.querySelector('tr:last-child [data-f=id]').focus();
  };
  box.querySelector('#save').onclick = async () => {
    const opts = { removals: box.querySelector('#opt-removals').checked, dm: box.querySelector('#opt-dm').checked };
    try {
      const r = await api('/admin/discord-roles', { method: 'PUT', body: { map: rows, options: opts } });
      await refreshMe();
      toast(`${r.count} correspondance(s) enregistrée(s)`);
      discordRoles(box);
    } catch (err) {
      fail(err);
    }
  };
  // Classement automatique : propositions d'après les noms des rôles, ajoutées au tableau après validation
  const au = box.querySelector('#auto');
  if (au)
    au.onclick = async () => {
      let sug;
      try {
        sug = await api('/admin/discord-roles/suggest');
      } catch (err) {
        fail(err);
        return;
      }
      const found = sug.filter((x) => !rows.some((r) => r.id === x.id));
      const sb = box.querySelector('#suggest-box');
      if (!found.length) {
        mount(
          sb,
          html`<p class="muted small mt">Aucun nouveau rôle reconnu. Les rôles restants sont à relier à la main.</p>`,
        );
        return;
      }
      const lab = (x) => (values(x.type).find((o) => o.v === x.value) || {}).l || x.value;
      mount(
        sb,
        html`<section class="card warn-card mt"><h3>${found.length} rôle(s) reconnu(s)</h3><p class="small muted">Décoche ce qui ne convient pas, puis ajoute au tableau. Rien n'est appliqué avant « Enregistrer ».</p>
      <div class="checks">${found.map((x, i) => html`<label class="check"><input type="checkbox" data-sug="${i}" checked><span><b>${x.label}</b> → ${TYPE_LABEL[x.type]} : ${lab(x)}${x.match === 'proche' ? html` <small class="muted">(nom proche)</small>` : ''}</span></label>`)}</div>
      <div class="actions"><button class="btn primary small" type="button" id="sug-ok">Ajouter au tableau</button></div></section>`,
      );
      sb.querySelector('#sug-ok').onclick = () => {
        sb.querySelectorAll('[data-sug]:checked').forEach((c) => {
          const x = found[Number(c.dataset.sug)];
          rows.push({ id: x.id, label: x.label, type: x.type, value: x.value });
        });
        mount(sb, '');
        draw();
        toast('Ajouté au tableau : vérifie puis enregistre');
      };
    };
  const rs = box.querySelector('#resync');
  if (rs)
    rs.onclick = async () => {
      rs.disabled = true;
      rs.textContent = 'Resynchronisation…';
      try {
        const r = await api('/admin/discord/resync', { method: 'POST' });
        toast(`${r.found} compte(s) relié(s) relus, ${r.changed} mis à jour`);
        discordRoles(box);
      } catch (err) {
        fail(err);
        rs.disabled = false;
        rs.textContent = 'Tout resynchroniser';
      }
    };
  const td = box.querySelector('#test-dm');
  if (td)
    td.onclick = async () => {
      try {
        await api('/admin/discord/test-dm', { method: 'POST' });
        toast('Message envoyé : regarde tes messages privés Discord');
      } catch (err) {
        fail(err);
      }
    };
}

async function distinctions(box) {
  box = fresh(box);
  const list = await api('/badges');
  const RULE = {
    '': 'Remise manuelle',
    presences: 'Nombre de présences',
    xp: 'Mérite atteint',
    operations: 'Opérations terminées',
  };
  mount(
    box,
    html`<div class="row between"><p class="muted">Les distinctions automatiques se débloquent seules. Les autres se remettent depuis le livret d'un ninja.</p>
    <div class="row"><button class="btn ghost small" id="recheck">Recalculer pour tous</button><button class="btn primary small" id="new">Nouvelle distinction</button></div></div>
    <div class="table-wrap"><table class="table"><thead><tr><th></th><th>Nom</th><th>Règle</th><th>Détenteurs</th><th></th></tr></thead>
    <tbody>${list.map(
      (
        b,
      ) => html`<tr><td class="big-ico">${glyph(b.icon)}</td><td><b>${b.name}</b><br><small class="muted">${b.description || ''}</small></td><td class="small">${RULE[b.rule_type || '']}${b.rule_value ? ' ≥ ' + b.rule_value : ''}</td><td>${b.holders}</td>
      <td class="row nowrap"><button class="btn small ghost" data-edit="${b.id}">Modifier</button><button class="icon-btn" data-del="${b.id}">✕</button></td></tr>`,
    )}</tbody></table></div>`,
  );
  const form = (b) => {
    const m = modal(
      b ? 'Modifier la distinction' : 'Nouvelle distinction',
      html`<form class="form" id="bf">${iconDatalist()}<div class="grid-3">
      <label class="field"><span>Icône</span>${iconInput('name="icon"', b ? b.icon : 'medal')}</label>
      <label class="field"><span>Nom</span><input name="name" required value="${b ? b.name : ''}"></label>
      <label class="field"><span>Règle</span><select name="rule_type">${options(Object.keys(RULE), b ? b.rule_type || '' : '', { label: (k) => RULE[k] })}</select></label>
      <label class="field"><span>Seuil</span><input type="number" name="rule_value" data-num min="1" value="${b ? (b.rule_value ?? '') : ''}"></label></div>
      <label class="field"><span>Description</span><input name="description" value="${b ? b.description || '' : ''}"></label>
      <div class="actions"><button class="btn primary" type="submit">Enregistrer</button></div></form>`,
    );
    onSubmit(m.el.querySelector('#bf'), async (d) => {
      if (b) await api(`/admin/badges/${b.id}`, { method: 'PUT', body: d });
      else await api('/admin/badges', { method: 'POST', body: d });
      m.close();
      distinctions(box);
    });
  };
  box.querySelector('#new').onclick = () => form(null);
  box.querySelector('#recheck').onclick = async () => {
    const r = await api('/admin/badges/recheck', { method: 'POST' }).catch(fail);
    if (r) toast(`${r.checked} fiches vérifiées`);
    distinctions(box);
  };
  on(box, 'click', '[data-edit]', (e, b) => form(list.find((x) => String(x.id) === b.dataset.edit)));
  on(box, 'click', '[data-del]', async (e, b) => {
    if (await confirmBox('Supprimer cette distinction pour tout le monde ?', { danger: true })) {
      await api(`/admin/badges/${b.dataset.del}`, { method: 'DELETE' }).catch(fail);
      distinctions(box);
    }
  });
}

async function journal(box) {
  let q = '';
  const draw = async () => {
    const list = await api('/admin/audit?q=' + encodeURIComponent(q));
    mount(
      box.querySelector('#j'),
      list.length
        ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Auteur</th><th>Action</th><th>Cible</th><th>Détails</th></tr></thead>
      <tbody>${list.map((a) => html`<tr><td class="small nowrap">${fmtFull(a.at)}</td><td>${a.actor_name || 'système'}</td><td><b>${a.action}</b></td><td>${a.target || ''}</td><td class="small">${a.details || ''}</td></tr>`)}</tbody></table></div>`
        : empty('Aucune entrée.'),
    );
  };
  mount(
    box,
    html`<div class="row between"><input type="search" id="q" placeholder="Filtrer (action, nom, cible…)" class="grow"><a class="btn ghost small" href="/api/admin/export/journal.csv">Exporter</a></div><div id="j" class="mt"></div>`,
  );
  let t;
  box.querySelector('#q').addEventListener('input', (e) => {
    q = e.target.value;
    clearTimeout(t);
    t = setTimeout(draw, 250);
  });
  draw();
}

async function outils(box) {
  const [checks, info] = await Promise.all([api('/admin/config-check'), api('/admin/info')]);
  mount(
    box,
    html`<div class="grid-2">
    <section class="card"><h2>Configuration à compléter</h2><p class="muted small">Ce qu'il reste à renseigner (fichier .env ou réglages).</p>
      <ul class="checklist">${checks.map((c) => html`<li class="${c.ok ? 'ok' : 'todo'}"><span>${c.ok ? '✔' : '⚠'}</span><div><b>${c.label}</b>${c.ok ? '' : html`<small>${c.hint}</small>`}</div></li>`)}</ul></section>
    <section class="card"><h2>Base de données</h2><p class="small">Node ${info.node} · base ${info.db_size ? (info.db_size / 1024).toFixed(0) + ' Ko' : 'en mémoire'} · en ligne depuis ${Math.round(info.uptime / 60)} min</p>
      <p class="muted small">Une sauvegarde est faite chaque jour automatiquement (14 jours conservés).</p>
      <div class="row wrap"><button class="btn ghost" id="bk">Sauvegarder maintenant</button><a class="btn primary" href="/api/admin/backup/download">Télécharger la base</a></div>
      <h3>Discord</h3><button class="btn ghost" id="dt">Tester le webhook</button>
      <h3>Exports CSV</h3><div class="row wrap"><a class="btn ghost small" href="/api/admin/export/ninjas.csv">Ninjas</a><a class="btn ghost small" href="/api/admin/export/inscriptions.csv">Inscriptions</a><a class="btn ghost small" href="/api/admin/export/affectations.csv">Affectations</a><a class="btn ghost small" href="/api/admin/export/journal.csv">Journal</a></div>
    </section></div>`,
  );
  box.querySelector('#bk').onclick = async () => {
    const r = await api('/admin/backup', { method: 'POST' }).catch(fail);
    if (r) toast(r.ok ? 'Sauvegarde faite' : 'Base en mémoire : rien à sauvegarder');
  };
  box.querySelector('#dt').onclick = async () => {
    const r = await api('/admin/discord-test', { method: 'POST' }).catch(fail);
    if (r) toast(r.ok ? 'Message envoyé sur Discord' : 'Échec : vérifie le webhook', r.ok ? 'ok' : 'bad');
  };
}
