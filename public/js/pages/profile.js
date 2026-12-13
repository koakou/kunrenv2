// Fiche ninja (la sienne et celle des autres), annuaire, outils du staff sur une fiche.
import {
  api,
  state,
  html,
  raw,
  mount,
  can,
  isNinja,
  fmtDateTime,
  fmtFull,
  ago,
  status,
  pill,
  empty,
  nl2br,
  natures,
  avatar,
  badge,
  batTag,
  noteChip,
  toast,
  fail,
  modal,
  confirmBox,
  onSubmit,
  options,
  checks,
  on,
  userLink,
  masteryChip,
  powerChip,
} from '../lib.js';
import { refreshMe } from '../app.js';
import { scoutForm, placeForm } from './courses.js';
import { checkMilestones } from '../fx.js';
import { pushControl } from '../push.js';

// Barre de progression vers le grade suivant (repère visuel basé sur l'XP, paliers de 250).
function xpBar(p) {
  const step = 250;
  const into = (p.xp || 0) % step;
  return html`<div class="xp-bar" title="${into}/${step} points de mérite avant le prochain échelon"><span style="width:${(into / step) * 100}%"></span></div><small class="muted">Échelon ${Math.floor((p.xp || 0) / step) + 1}</small>`;
}

function sheet(p, { self }) {
  const s = state.meta.settings;
  return html`
  <header class="ninja-hero">
    ${avatar(p, 84)}
    <div class="grow">
      <p class="eyebrow">${p.roles.length ? p.roles.map((r) => state.meta.roles.find((x) => x.key === r)?.label || r).join(' · ') : 'Aspirant'}${p.status === 'suspendu' ? ' · SUSPENDU' : ''}</p>
      <h1>${p.char_name || p.display_name}</h1>
      <div class="row wrap">${p.grade ? html`<span class="grade-chip">${p.grade}</span>` : ''}${natures(p.chakra)}${p.path ? pill(p.path) : ''}
        ${p.gifts ? pill('Don héréditaire : ' + p.gifts, 'accent') : ''}${p.clan ? pill('Clan ' + p.clan.name) : ''}${p.family ? html`<span class="pill" title="${p.family.description || ''}">Famille ${p.family.name}${p.family.kind && p.family.kind !== 'Famille' ? ` · ${p.family.kind}` : ''}</span>` : ''}</div>
      ${p.masteries.length || p.powers.length ? html`<div class="row wrap mt">${p.masteries.map(masteryChip)}${p.powers.map(powerChip)}</div>` : ''}
      ${p.council ? html`<p class="small mt"><a href="#/conseil" class="pill accent">Conseil stratégique · ${p.council.title || { president: 'Présidence', conseiller: 'Conseiller', observateur: 'Observateur' }[p.council.rank]}</a></p>` : ''}
      <div class="row wrap mt">${p.battalions.map(batTag)}</div>
    </div>
    <div class="stat-col"><div class="big-stat"><b data-count="${p.xp}">${p.xp}</b><small>points de mérite</small></div>${xpBar(p)}</div>
  </header>
  <div class="stats-row">
    <div class="stat"><b data-count="${p.stats.presences}">${p.stats.presences}</b><small>présences</small></div>
    <div class="stat"><b>${p.stats.presences + p.stats.absences ? Math.round((p.stats.presences / (p.stats.presences + p.stats.absences)) * 100) + ' %' : '—'}</b><small>assiduité</small></div>
    <div class="stat"><b>${p.completions.length}</b><small>cours validés</small></div>
    <div class="stat"><b>${p.stats.operations}</b><small>opérations</small></div>
    ${p.stats.captures ? html`<div class="stat" title="${p.stats.captures.drapeau} drapeau(x) · ${p.stats.captures.cible} cible(s) · ${p.stats.captures.autre} autre(s)"><b>${p.stats.captures.total}</b><small>captures</small></div>` : ''}
    <div class="stat"><b>${p.badges.length}</b><small>distinctions</small></div>
  </div>
  <div class="grid-2">
    <section class="card"><h2>Présentation</h2>${p.bio ? html`<p>${nl2br(p.bio)}</p>` : html`<p class="muted">${self ? 'Ajoute une courte description de ton personnage.' : 'Pas de description.'}</p>`}
      ${p.story ? html`<details><summary>Parcours</summary><p>${nl2br(p.story)}</p></details>` : ''}
      ${p.specialties.length ? html`<h3>Spécialités</h3><div class="tags">${p.specialties.map((x) => pill(x))}</div>` : ''}
      ${p.squads.length ? html`<h3>Escouades</h3><div class="tags">${p.squads.map((x) => html`<a class="pill" href="#/escouades/${x.id}">${x.name}</a>`)}</div>` : ''}
    </section>
    <section class="card"><h2>Distinctions</h2>${p.badges.length ? html`<div class="tags">${p.badges.map(badge)}</div>` : empty("Aucune distinction pour l'instant.", '章')}
      <h3>Cours validés</h3>${p.completions.length ? html`<ul class="list">${p.completions.map((c) => html`<li><a href="#/cours/${c.id}">${c.title}</a><small class="muted">${fmtFull(c.at)}</small></li>`)}</ul>` : html`<p class="muted small">Aucun.</p>`}
    </section>
  </div>
  ${
    p.masteries.length || p.powers.length
      ? html`<section class="card mt-l"><h2>Maîtrises et pouvoirs supplémentaires</h2><div class="grid-2">
    <div>${p.masteries.length ? html`<ul class="list">${p.masteries.map((m) => html`<li><span>${masteryChip(m)}<br><small class="muted">${m.technique ? `Technique de maîtrise : ${m.technique}` : 'Technique supplémentaire à préciser'} · ${fmtFull(m.at)}</small></span></li>`)}</ul>` : html`<p class="muted small">Aucune nature maîtrisée.</p>`}</div>
    <div>${p.powers.length ? html`<ul class="list">${p.powers.map((x) => html`<li><span>${powerChip(x)}<br><small class="muted">${x.note || x.description || ''}</small></span></li>`)}</ul>` : html`<p class="muted small">Aucun pouvoir supplémentaire.</p>`}</div>
  </div></section>`
      : ''
  }
  <section class="card mt-l"><h2>Historique des entraînements</h2>
    ${
      p.history.length
        ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Séance</th><th>Date</th><th>Présence</th><th>Note</th><th>Remarque</th></tr></thead>
    <tbody>${p.history.map((h) => html`<tr><td><a href="#/evenements/${h.id}">${h.title}</a></td><td class="small">${fmtDateTime(h.starts_at)}</td><td>${h.presence ? status(h.presence) : '—'}</td><td>${noteChip(h.note)}</td><td class="small">${h.comment || ''}</td></tr>`)}</tbody></table></div>`
        : empty('Aucun entraînement suivi.')
    }
  </section>
  ${p.operations.length ? html`<section class="card mt-l"><h2>Opérations</h2><ul class="list">${p.operations.map((o) => html`<li><a href="#/operations/${o.id}"><b>${o.name}</b><small>${o.kind} · ${fmtDateTime(o.starts_at)}${o.role ? ' · ' + o.role : ''}${o.distinction ? ' · distinction : ' + o.distinction : ''}</small></a>${status(o.response)}</li>`)}</ul></section>` : ''}
  <details class="card mt-l"><summary><b>Parcours dans les bataillons</b></summary><ul class="list">${p.assignments.map((a) => html`<li><span><b>${a.battalion}</b> <small class="muted">depuis ${fmtFull(a.start_at)}${a.end_at ? ` jusqu'au ${fmtFull(a.end_at)}` : ''} · ${a.reason || ''}${a.end_reason ? ' → ' + a.end_reason : ''}</small></span>${a.end_at ? '' : pill('actif', 'ok')}</li>`)}</ul></details>`;
}

// ── Ma fiche ─────────────────────────────────────────────────────────────
export async function me(main) {
  if (!state.me) {
    const e = new Error('Connexion requise');
    e.status = 401;
    throw e;
  }
  const p = await api('/me');
  if (p.roles.length) setTimeout(() => checkMilestones(p), 400);
  const s = state.meta.settings;
  const ninja = p.roles.length > 0;
  const editableFiche = !ninja && p.fiche_status !== 'a_valider';
  mount(
    main,
    html`<section class="page">
    ${
      !ninja
        ? html`<section class="card fiche-card">
      <header class="card-head"><h2>Mon livret de ninja</h2>${status(p.fiche_status)}</header>
      ${p.fiche_status === 'refuse' ? html`<p class="bad-text">Refusée : ${p.fiche_reason}</p>` : ''}
      ${
        p.fiche_status === 'a_valider'
          ? html`<p>Ton livret est envoyé. Le commandement va le valider : tu recevras une notification et tu seras affecté à un bataillon de base.</p>`
          : html`
      <p class="muted">Ton nom, ton clan, ta famille, ta nature de chakra et ta voie. Une seule nature avant le grade ${s.secondNatureMinGrade}.</p>
      <form class="form" id="ff">
        <div class="grid-2">
          <label class="field"><span>Nom du personnage</span><input name="char_name" required maxlength="60" value="${p.char_name || ''}"></label>
          <label class="field"><span>Clan</span><select name="clan_id" data-num>${options(state.meta.clans, p.clan && p.clan.id, { empty: '—', value: (c) => c.id, label: (c) => c.name })}</select></label>
          <label class="field"><span>Famille</span><select name="family_id" data-num>${options(state.meta.families || [], p.family && p.family.id, { empty: '—', value: (f) => f.id, label: (f) => f.name })}</select></label>
          <label class="field"><span>Nature de chakra</span><select name="nature" required>${options(s.chakraNatures, p.chakra[0], { empty: 'Choisir…' })}</select></label>
          <label class="field"><span>Voie</span><select name="path">${options(s.paths, p.path, { empty: '—' })}</select></label>
          <label class="field"><span>Don héréditaire (s'il y en a)</span><input name="gifts" maxlength="200" value="${p.gifts || ''}" placeholder="Aucun"></label>
        </div>
        <label class="field"><span>Description courte</span><textarea name="bio" rows="3" maxlength="1000">${p.bio || ''}</textarea></label>
        <div class="actions"><button class="btn ghost" type="submit" name="save">Enregistrer</button><button class="btn primary" type="button" id="submit-fiche">Envoyer pour validation</button></div>
      </form>`
      }
    </section>`
        : ''
    }
    ${sheet(p, { self: true })}
    ${
      ninja
        ? html`<section class="card mt-l"><h2>Modifier ma présentation</h2><form class="form" id="bf">
      <label class="field"><span>Nom d'usage</span><input name="display_name" maxlength="60" value="${p.display_name}"></label>
      <label class="field"><span>Description</span><textarea name="bio" rows="3" maxlength="1000">${p.bio || ''}</textarea></label>
      <label class="field"><span>Parcours</span><textarea name="story" rows="6" maxlength="8000">${p.story || ''}</textarea></label>
      <p class="muted small">Le grade, les natures, le clan, la famille et les bataillons sont modifiés par le staff.</p>
      <div class="actions"><button class="btn primary" type="submit">Enregistrer</button></div></form></section>`
        : ''
    }
    <section class="card mt-l"><h2>Compte</h2>
      <p class="small">${p.discord ? 'Compte lié à Discord.' : 'Compte local.'} ${p.has_password ? 'Mot de passe défini.' : 'Pas de mot de passe (connexion Discord uniquement).'}</p>
      <h3>Notifications sur cet appareil</h3>
      <div class="push-box" id="push-box"><p class="muted small">Vérification…</p></div>
      ${p.discord && s.discordDM ? html`<label class="check small mt"><input type="checkbox" id="dm-pref" ${p.discord_dm ? raw('checked') : ''}><span>Recevoir aussi mes notifications en message privé Discord</span></label>` : ''}
      <h3>Connexion</h3>
      <form class="form" id="pf"><div class="grid-3">
        ${!p.has_password && p.discord ? html`<label class="field"><span>Identifiant</span><input name="username" maxlength="32"></label>` : html`<label class="field"><span>Mot de passe actuel</span><input type="password" name="current" autocomplete="current-password"></label>`}
        <label class="field"><span>Nouveau mot de passe</span><input type="password" name="password" minlength="8" autocomplete="new-password"></label>
      </div><div class="actions"><button class="btn ghost" type="submit">Changer le mot de passe</button></div></form>
    </section>
  </section>`,
  );
  pushControl(main.querySelector('#push-box'));
  const dm = main.querySelector('#dm-pref');
  if (dm)
    dm.onchange = async () => {
      try {
        await api('/me', { method: 'PATCH', body: { discord_dm: dm.checked } });
        toast(dm.checked ? 'Messages privés activés' : 'Messages privés désactivés');
      } catch (err) {
        fail(err);
      }
    };
  const ff = main.querySelector('#ff');
  if (ff && editableFiche) {
    const save = async () => {
      const d = Object.fromEntries(new FormData(ff));
      await api('/me', {
        method: 'PATCH',
        body: {
          char_name: d.char_name,
          clan_id: d.clan_id ? Number(d.clan_id) : null,
          family_id: d.family_id ? Number(d.family_id) : null,
          chakra: d.nature ? [d.nature] : [],
          path: d.path || null,
          gifts: d.gifts,
          bio: d.bio,
        },
      });
    };
    ff.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await save();
        await refreshMe();
        toast('Livret enregistré');
      } catch (err) {
        fail(err);
      }
    });
    main.querySelector('#submit-fiche').onclick = async () => {
      if (!ff.reportValidity()) return;
      try {
        await save();
        await api('/me/fiche/submit', { method: 'POST' });
        await refreshMe();
        toast('Livret envoyé pour validation');
        me(main);
      } catch (err) {
        fail(err);
      }
    };
  }
  const bf = main.querySelector('#bf');
  if (bf)
    onSubmit(bf, async (d) => {
      await api('/me', { method: 'PATCH', body: d });
      await refreshMe();
      toast('Livret mis à jour');
    });
  onSubmit(main.querySelector('#pf'), async (d, f) => {
    await api('/auth/password', { method: 'POST', body: d });
    f.reset();
    toast('Mot de passe modifié');
  });
}

// ── Fiche d'un autre ninja (+ outils du staff) ───────────────────────────
export async function view(main, { id }) {
  if (state.me && String(state.me.id) === String(id)) {
    location.hash = '#/fiche';
    return;
  }
  const p = await api(`/users/${id}`);
  const s = state.meta.settings;
  const staffTools =
    can('user.manage') || can('assignment.edit') || can('scouting.write') || can('badge.award') || can('user.notes');
  mount(
    main,
    html`<section class="page">
    <a class="back" href="#/ninjas">← Registre</a>
    ${
      staffTools
        ? html`<div class="toolbar">
      ${can('user.manage') ? html`<button class="btn small ghost" id="edit">Modifier le livret</button><button class="btn small ghost" id="roles">Rôles</button><button class="btn small ghost" id="xp">Mérite</button>` : ''}
      ${can('user.manage') && !p.roles.length ? html`<button class="btn small primary" id="promote">Valider comme ninja</button>` : ''}
      ${can('assignment.edit') ? html`<button class="btn small ghost" id="place">Affecter</button>` : ''}
      ${can('scouting.write') ? html`<button class="btn small ghost" id="scout">Signaler (repérage)</button>` : ''}
      ${can('scouting.review') || can('application.decide') ? html`<button class="btn small ghost" id="convoke">Convoquer à un test</button>` : ''}
      ${can('badge.award') ? html`<button class="btn small ghost" id="award">Remettre une distinction</button>` : ''}
      ${can('power.grant') && p.roles.length ? html`<button class="btn small ghost" id="powers">Maîtrises et pouvoirs</button>` : ''}
      ${can('user.manage') ? html`<button class="btn small ${p.status === 'suspendu' ? '' : 'danger'}" id="suspend">${p.status === 'suspendu' ? 'Réactiver' : 'Suspendre'}</button>` : ''}
    </div>`
        : ''
    }
    ${sheet(p, { self: false })}
    ${
      p.notes
        ? html`<section class="card mt-l staff-only"><header class="card-head"><h2>Remarques du staff</h2><span class="pill warn">Visible du staff uniquement</span></header>
      <form class="form row" id="nf"><input name="content" class="grow" placeholder="Ajouter une remarque…" maxlength="2000" required><button class="btn primary" type="submit">Ajouter</button></form>
      ${p.notes.length ? html`<ul class="list">${p.notes.map((n) => html`<li><span><b>${n.author || '—'}</b> <small class="muted">${ago(n.created_at)}</small><br>${n.content}</span><button class="icon-btn" data-del-note="${n.id}" title="Supprimer">✕</button></li>`)}</ul>` : html`<p class="muted small">Aucune remarque.</p>`}
      ${p.scouting && p.scouting.length ? html`<h3>Repérages</h3><ul class="list">${p.scouting.map((x) => html`<li><span>${x.comment} <small class="muted">par ${x.author} · ${ago(x.created_at)}</small></span>${status(x.status)}</li>`)}</ul>` : ''}
    </section>`
        : ''
    }
  </section>`,
  );
  const reload = () => view(main, { id });
  const $ = (q) => main.querySelector(q);
  const nf = $('#nf');
  if (nf)
    onSubmit(nf, async (d) => {
      await api(`/users/${id}/notes`, { method: 'POST', body: d });
      reload();
    });
  on(main, 'click', '[data-del-note]', async (e, b) => {
    if (await confirmBox('Supprimer cette remarque ?', { danger: true })) {
      await api(`/notes/${b.dataset.delNote}`, { method: 'DELETE' }).catch(fail);
      reload();
    }
  });
  if ($('#edit'))
    $('#edit').onclick = () => {
      const m = modal(
        `Livret de ${p.char_name || p.display_name}`,
        html`<form class="form" id="ef"><div class="grid-2">
      <label class="field"><span>Nom du personnage</span><input name="char_name" maxlength="60" value="${p.char_name || ''}"></label>
      <label class="field"><span>Nom d'usage</span><input name="display_name" maxlength="60" value="${p.display_name}"></label>
      <label class="field"><span>Grade</span><select name="grade">${options(s.grades, p.grade, { empty: '—' })}</select></label>
      <label class="field"><span>Clan</span><select name="clan_id" data-num>${options(state.meta.clans, p.clan && p.clan.id, { empty: '—', value: (c) => c.id, label: (c) => c.name })}</select></label>
      <label class="field"><span>Famille</span><select name="family_id" data-num>${options(state.meta.families || [], p.family && p.family.id, { empty: '—', value: (f) => f.id, label: (f) => f.name })}</select></label>
      <label class="field"><span>Voie</span><select name="path">${options(s.paths, p.path, { empty: '—' })}</select></label>
      <label class="field"><span>Dons héréditaires</span><input name="gifts" maxlength="500" value="${p.gifts || ''}"></label></div>
      <fieldset class="field"><legend>Natures de chakra (2 à partir de ${s.secondNatureMinGrade})</legend>${checks('chakra', s.chakraNatures, p.chakra)}</fieldset>
      <label class="check small"><input type="checkbox" name="force_natures"><span>Dérogation à la règle des natures</span></label>
      <fieldset class="field"><legend>Spécialités</legend>${checks('specialties', s.specialties, p.specialties)}</fieldset>
      <label class="field"><span>Description</span><textarea name="bio" rows="3">${p.bio || ''}</textarea></label>
      <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn primary" type="submit">Enregistrer</button></div></form>`,
        { wide: true },
      );
      onSubmit(m.el.querySelector('#ef'), async (d) => {
        await api(`/users/${id}`, { method: 'PATCH', body: d });
        m.close();
        toast('Livret mis à jour');
        reload();
      });
    };
  if ($('#roles'))
    $('#roles').onclick = () => {
      const isAdmin = state.me.roles.includes('admin');
      const roles = state.meta.roles.filter((r) => isAdmin || !['admin', 'commandement'].includes(r.key));
      const m = modal(
        'Rôles et accès',
        html`<form class="form" id="rf"><p class="muted small">Sans aucun rôle, le compte est « aspirant ». Ajouter « Ninja » valide le livret et lance l'affectation automatique.</p>
      ${checks('roles', roles, p.roles, { value: (r) => r.key, label: (r) => r.label })}
      ${!isAdmin ? html`<p class="muted small">Seul un administrateur gère les rôles Administrateur et Commandement.</p>` : ''}
      <div class="actions"><button class="btn primary" type="submit">Enregistrer</button></div></form>`,
      );
      onSubmit(m.el.querySelector('#rf'), async (d) => {
        const keep = isAdmin ? [] : p.roles.filter((r) => ['admin', 'commandement'].includes(r));
        await api(`/users/${id}/roles`, { method: 'PUT', body: { roles: [...(d.roles || []), ...keep] } });
        m.close();
        toast('Rôles mis à jour');
        reload();
      });
    };
  if ($('#xp'))
    $('#xp').onclick = () => {
      const m = modal(
        'Ajuster le mérite',
        html`<form class="form" id="xf"><label class="field"><span>Montant (négatif pour retirer)</span><input type="number" name="amount" data-num required></label>
      <label class="field"><span>Motif</span><input name="reason" maxlength="200"></label><div class="actions"><button class="btn primary" type="submit">Appliquer</button></div></form>`,
      );
      onSubmit(m.el.querySelector('#xf'), async (d) => {
        await api(`/users/${id}/xp`, { method: 'POST', body: d });
        m.close();
        reload();
      });
    };
  if ($('#promote'))
    $('#promote').onclick = async () => {
      const r = await api(`/users/${id}/fiche`, { method: 'POST', body: { decision: 'valide' } }).catch(fail);
      if (r) {
        toast(r.battalion ? `Validé et affecté : ${r.battalion}` : 'Validé');
        reload();
      }
    };
  if ($('#place')) $('#place').onclick = () => placeForm(id, p, reload);
  if ($('#scout')) $('#scout').onclick = () => scoutForm(id, p);
  if ($('#convoke'))
    $('#convoke').onclick = async () => {
      const bats = (await api('/battalions')).filter((b) => b.kind === 'special');
      const m = modal(
        'Convoquer au test',
        html`<form class="form" id="cf"><label class="field"><span>Bataillon</span><select name="battalion_id" data-num required>${options(bats, '', { empty: 'Choisir…', value: (b) => b.id, label: (b) => b.name })}</select></label>
      <label class="field"><span>Message au ninja</span><textarea name="message" rows="3"></textarea></label><div class="actions"><button class="btn primary" type="submit">Convoquer</button></div></form>`,
      );
      onSubmit(m.el.querySelector('#cf'), async (d) => {
        const r = await api('/applications/convoke', { method: 'POST', body: { ...d, user_id: Number(id) } });
        m.close();
        toast('Convocation envoyée');
        location.hash = `#/candidatures/${r.id}`;
      });
    };
  if ($('#award'))
    $('#award').onclick = async () => {
      const badges = await api('/badges');
      const m = modal(
        'Remettre une distinction',
        html`<form class="form" id="wf"><label class="field"><span>Distinction</span><select name="badge_id" data-num required>${options(badges, '', { empty: 'Choisir…', value: (b) => b.id, label: (b) => `${b.icon} ${b.name}` })}</select></label>
      <label class="field"><span>Motif</span><input name="reason" maxlength="300"></label><div class="actions"><button class="btn primary" type="submit">Remettre</button></div></form>`,
      );
      onSubmit(m.el.querySelector('#wf'), async (d) => {
        await api(`/users/${id}/badges`, { method: 'POST', body: d });
        m.close();
        toast('Distinction remise');
        reload();
      });
    };
  if ($('#powers')) $('#powers').onclick = () => powersForm(p, s, reload);
  if ($('#suspend'))
    $('#suspend').onclick = async () => {
      const to = p.status === 'suspendu' ? 'actif' : 'suspendu';
      if (
        await confirmBox(to === 'suspendu' ? 'Suspendre ce compte ? Il sera déconnecté.' : 'Réactiver ce compte ?', {
          danger: to === 'suspendu',
        })
      ) {
        await api(`/users/${id}`, { method: 'PATCH', body: { status: to } }).catch(fail);
        reload();
      }
    };
}

/** Maîtrises de nature et pouvoirs supplémentaires d'un ninja (staff avec le droit « power.grant »). */
async function powersForm(p, s, done) {
  const powers = await api('/powers');
  const has = new Set(p.powers.map((x) => x.id));
  const mastered = new Map(p.masteries.map((m) => [m.nature, m]));
  const m = modal(
    `Maîtrises et pouvoirs de ${p.char_name || p.display_name}`,
    html`<div class="stack">
    <section><h3>Maîtrise des natures</h3><p class="muted small">Un maître de sa nature gagne une technique supplémentaire. Le ninja est prévenu et la nouvelle s'affiche au village.</p>
      ${
        p.chakra.length
          ? html`<div class="stack">${p.chakra.map(
              (n) => html`<form class="row wrap mastery-row" data-nature="${n}">${natures([n])}
        <input name="technique" maxlength="120" class="grow" placeholder="Technique gagnée (facultatif)" value="${mastered.has(n) ? mastered.get(n).technique || '' : ''}">
        <button class="btn small ${mastered.has(n) ? 'ghost' : 'primary'}" type="submit">${mastered.has(n) ? 'Mettre à jour' : 'Reconnaître maître'}</button>
        ${mastered.has(n) ? html`<button class="btn small danger" type="button" data-unmaster="${n}">Retirer</button>` : ''}</form>`,
            )}</div>`
          : html`<p class="muted small">Ce ninja n'a pas encore de nature de chakra.</p>`
      }</section>
    <section><h3>Pouvoirs supplémentaires</h3>
      <div class="power-pick">${powers.map(
        (
          x,
        ) => html`<div class="power-row"><span class="grow">${powerChip(x)}<br><small class="muted">${x.description || ''}${x.req_chakra ? ` · nature ${x.req_chakra} requise` : ''}${x.req_grade ? ` · grade ${x.req_grade}+` : ''}</small></span>
        ${has.has(x.id) ? html`<button class="btn small danger" type="button" data-unpower="${x.id}">Retirer</button>` : html`<button class="btn small primary" type="button" data-power="${x.id}">Accorder</button>`}</div>`,
      )}</div>
      <p class="muted small">La liste se gère dans Administration › Pouvoirs supplémentaires.</p></section></div>`,
    { wide: true },
  );
  const after = (r, msg) => {
    if (!r) return;
    toast(msg);
    m.close();
    done();
  };
  on(m.el, 'submit', '[data-nature]', async (e, f) => {
    e.preventDefault();
    after(
      await api(`/users/${p.id}/masteries`, {
        method: 'POST',
        body: { nature: f.dataset.nature, technique: f.technique.value },
      }).catch(fail),
      `Maîtrise ${f.dataset.nature} enregistrée`,
    );
  });
  on(m.el, 'click', '[data-unmaster]', async (e, b) => {
    if (await confirmBox(`Retirer la maîtrise ${b.dataset.unmaster} ?`, { danger: true }))
      after(
        await api(`/users/${p.id}/masteries/${encodeURIComponent(b.dataset.unmaster)}`, { method: 'DELETE' }).catch(
          fail,
        ),
        'Maîtrise retirée',
      );
  });
  on(m.el, 'click', '[data-power]', async (e, b) => {
    const x = powers.find((y) => String(y.id) === b.dataset.power);
    let r = await api(`/users/${p.id}/powers`, { method: 'POST', body: { power_id: x.id } }).catch((err) => err);
    if (r instanceof Error) {
      if (!(await confirmBox(`${r.message}. Accorder quand même (dérogation) ?`, { ok: 'Accorder quand même' })))
        return;
      r = await api(`/users/${p.id}/powers`, { method: 'POST', body: { power_id: x.id, force: true } }).catch(fail);
    }
    after(r, `${x.name} accordé`);
  });
  on(m.el, 'click', '[data-unpower]', async (e, b) => {
    if (await confirmBox('Retirer ce pouvoir du livret ?', { danger: true }))
      after(
        await api(`/users/${p.id}/powers/${b.dataset.unpower}`, { method: 'DELETE' }).catch(fail),
        'Pouvoir retiré',
      );
  });
}

// ── Annuaire ─────────────────────────────────────────────────────────────
export async function directory(main, { query }) {
  if (!isNinja()) {
    const e = new Error('Accès ninja requis');
    throw e;
  }
  const s = state.meta.settings;
  const [bats, powers] = await Promise.all([api('/battalions'), api('/powers')]);
  mount(
    main,
    html`<section class="page">
    <header class="page-head"><div><h1>Registre des ninjas</h1><p class="muted">Recherche par nom, bataillon, nature, maîtrise ou pouvoir.</p></div></header>
    <div class="filters">
      <input type="search" id="q" placeholder="Nom…" value="${query.q || ''}">
      <select id="bat"><option value="">Tous les bataillons</option>${options(bats, query.bataillon, { value: (b) => b.id, label: (b) => b.name })}</select>
      <select id="nat"><option value="">Toutes les natures</option>${options(s.chakraNatures, query.nature)}</select>
      <select id="mas"><option value="">Maîtres ou non</option>${options(s.chakraNatures, query.maitre, { label: (n) => `Maîtres ${n}` })}</select>
      <select id="pow"><option value="">Tous les pouvoirs</option>${options(powers, query.pouvoir, { value: (x) => x.id, label: (x) => x.name })}</select>
      <select id="clan"><option value="">Tous les clans</option>${options(state.meta.clans, '', { value: (c) => c.id, label: (c) => c.name })}</select>
      ${(state.meta.families || []).length ? html`<select id="fam"><option value="">Toutes les familles</option>${options(state.meta.families, '', { value: (f) => f.id, label: (f) => f.name })}</select>` : ''}
      ${
        can('user.manage')
          ? html`<select id="role"><option value="">Tous les ninjas</option><option value="visiteur">Aspirants</option>${options(state.meta.roles, '', { value: (r) => r.key, label: (r) => r.label })}</select>
        <label class="check"><input type="checkbox" id="unassigned"><span>Sans bataillon de base</span></label>`
          : ''
      }
    </div>
    <div id="res">${raw('<div class="loading"><span class="spinner"></span></div>')}</div></section>`,
  );
  let t;
  const load = async () => {
    const p = new URLSearchParams();
    const v = (sel) => {
      const el = main.querySelector(sel);
      return el ? (el.type === 'checkbox' ? (el.checked ? '1' : '') : el.value) : '';
    };
    if (v('#q')) p.set('q', v('#q'));
    if (v('#bat')) p.set('battalion', v('#bat'));
    if (v('#nat')) p.set('chakra', v('#nat'));
    if (v('#clan')) p.set('clan', v('#clan'));
    if (v('#fam')) p.set('family', v('#fam'));
    if (v('#mas')) p.set('mastery', v('#mas'));
    if (v('#pow')) p.set('power', v('#pow'));
    if (v('#role')) p.set('role', v('#role'));
    if (v('#unassigned')) p.set('unassigned', '1');
    const users = await api('/users?' + p);
    mount(
      main.querySelector('#res'),
      users.length
        ? html`<p class="muted small">${users.length} résultat(s)</p><div class="ninja-grid">${users.map(
            (u) => html`<a class="ninja-card" href="#/ninjas/${u.id}">
      ${avatar(u, 48)}<div><b>${u.char_name || u.display_name}</b><small>${u.grade || (u.roles.length ? '' : 'Aspirant')}${u.clan ? ' · ' + u.clan : ''}${u.family ? ' · ' + u.family : ''}</small>
      <div class="row wrap">${natures(u.chakra)}${u.masteries.length ? html`<span class="pill small accent" title="Maîtrise : ${u.masteries.join(', ')}">Maître</span>` : ''}${u.power_count ? html`<span class="pill small" title="Pouvoirs supplémentaires">${u.power_count} pouvoir${u.power_count > 1 ? 's' : ''}</span>` : ''}</div><small class="muted clamp">${u.battalions || 'Sans bataillon'}</small></div><span class="xp" title="Points de mérite">${u.xp} pts</span></a>`,
          )}</div>`
        : empty('Aucun ninja trouvé.'),
    );
  };
  main.querySelectorAll('.filters input, .filters select').forEach((el) =>
    el.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(load, 250);
    }),
  );
  load();
}
export { userLink };
