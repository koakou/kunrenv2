// Appels à candidatures des sections du village : la liste, la page d'un appel (candidature du ninja,
// ou étude des dossiers pour les recruteurs) et le formulaire d'ouverture.
import {
  api,
  state,
  html,
  mount,
  can,
  fmtDate,
  ago,
  pill,
  empty,
  nl2br,
  avatar,
  toast,
  fail,
  modal,
  confirmBox,
  onSubmit,
  options,
  userPicker,
  on,
  glyph,
} from '../lib.js';

const ICONS = ['募', '戦', '和', '師', '眼', '令', '盟', '判', '旗', '忍', '炎', '風'];
const APP_ST = {
  envoyee: ['Envoyée', 'accent'],
  etude: ["À l'étude", 'warn'],
  entretien: ['Entretien', 'warn'],
  retenue: ['Retenue', 'ok'],
  refusee: ['Non retenue', 'bad'],
  retiree: ['Retirée', ''],
};
const appPill = (s) => pill(...(APP_ST[s] || [s, '']));
const callPill = (c) => (c.status === 'brouillon' ? pill('Brouillon') : c.open ? pill('Ouvert', 'ok') : pill('Clos'));
const DAY = 864e5;
const excerpt = (s, n) => {
  const t = (s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
const draftKey = (id) => `kunren-appel-${id}`;

function facts(c) {
  const out = [];
  if (c.min_grade) out.push(html`<span class="fact">${c.min_grade} minimum</span>`);
  if (c.places)
    out.push(
      html`<span class="fact">${plural(c.places, 'place')}${c.taken ? ` · ${c.taken} pourvue${c.taken > 1 ? 's' : ''}` : ''}</span>`,
    );
  if (c.closes_at) {
    const left = new Date(c.closes_at).getTime() - Date.now();
    const soon = c.open && left < 3 * DAY;
    const label = !c.open
      ? `Fin le ${fmtDate(c.closes_at)}`
      : left < DAY
        ? 'Dernier jour'
        : `Jusqu'au ${fmtDate(c.closes_at)}`;
    out.push(html`<span class="fact${soon ? ' soon' : ''}">${label}</span>`);
  }
  return out;
}

const card = (c) => html`<a class="call-card st-${c.status}${c.open ? ' is-open' : ''}" href="#/appels/${c.id}">
  <span class="call-seal" aria-hidden="true">${glyph(c.icon || '募')}</span>
  <div class="call-body"><p class="lc-kind">${c.section}</p><h3>${c.title}</h3>
    ${c.body ? html`<p class="call-excerpt">${excerpt(c.body, 160)}</p>` : ''}
    <div class="call-facts">${facts(c)}</div></div>
  <div class="call-side">${callPill(c)}${c.mine ? appPill(c.mine.status) : ''}
    ${c.can_review && c.counts ? html`<small class="muted">${plural(c.counts.total, 'candidature')}${c.counts.nouvelles ? html` · <b class="call-new">${c.counts.nouvelles} à lire</b>` : ''}</small>` : ''}</div>
</a>`;

// ── Liste ──────────────────────────────────────────────────────────────────
export async function list(main) {
  const calls = await api('/calls');
  const open = calls.filter((c) => c.open);
  const prep = calls.filter((c) => c.status === 'brouillon');
  const past = calls.filter((c) => !c.open && c.status !== 'brouillon');
  mount(
    main,
    html`<section class="page">
    <header class="page-head"><div><p class="eyebrow">Sections du village</p><h1>Appels à candidatures</h1>
      <p class="muted">Les sections qui recrutent, leurs conditions et leurs questions. Ta candidature reste privée : seuls les recruteurs de l'appel la lisent.</p></div>
      ${can('call.manage') ? html`<button class="btn primary" id="new-call">Ouvrir un appel</button>` : ''}</header>
    ${
      open.length
        ? html`<div class="call-grid">${open.map(card)}</div>`
        : html`<div class="card">${empty('Aucune section ne recrute en ce moment. Les prochains appels arriveront ici, et tu seras prévenu si tu remplis les conditions.', '募')}</div>`
    }
    ${prep.length ? html`<h2 class="mt-l">En préparation</h2><div class="call-grid">${prep.map(card)}</div>` : ''}
    ${past.length ? html`<h2 class="mt-l">Appels terminés</h2><div class="call-grid">${past.map(card)}</div>` : ''}
  </section>`,
  );
  const b = main.querySelector('#new-call');
  if (b) b.onclick = () => callForm(null);
}

// ── Page d'un appel ────────────────────────────────────────────────────────
export async function page(main, { id }) {
  const c = await api(`/calls/${id}`);
  const review = c.can_review;
  mount(
    main,
    html`<section class="page">
    <a class="back" href="#/appels">← Appels à candidatures</a>
    <header class="li-head"><span class="li-ico" aria-hidden="true">${glyph(c.icon || '募')}</span>
      <div class="grow"><p class="eyebrow">${c.section}</p><h1>${c.title}</h1>
        <div class="call-facts">${callPill(c)}${facts(c)}${c.published_at ? html`<span class="fact">Publié ${ago(c.published_at)}</span>` : ''}</div></div></header>
    ${c.can_manage ? manageBar(c) : ''}
    <div class="li-grid">
      <div class="li-main">${review ? reviewBoard(c) : html`${announcement(c)}${applyCard(c)}`}</div>
      <aside class="li-side${review ? ' after' : ''}">${review ? summaryCard(c) : sideCard(c)}</aside>
    </div>
  </section>`,
  );
  const reload = () => page(main, { id });
  if (review) wireReview(main, c, reload);
  else wireApply(main, c, reload);
  if (c.can_manage) wireManage(main, c, reload);
}

const announcement = (c) => html`<section class="card call-annonce"><h2>L'annonce</h2>
  ${c.body ? html`<div class="prose">${nl2br(c.body)}</div>` : html`<p class="muted">Pas de texte d'annonce.</p>`}
  ${c.author ? html`<p class="muted small">Publiée par ${c.author}</p>` : ''}</section>`;

function conditionsList(c, mine = true) {
  const me = state.me || {};
  const grades = (state.meta && state.meta.settings.grades) || [];
  const items = [];
  if (c.min_grade) {
    const ok = grades.indexOf(c.min_grade) < 0 || grades.indexOf(me.grade) >= grades.indexOf(c.min_grade);
    items.push(
      mine
        ? html`<li class="${ok ? 'ok' : 'ko'}"><span class="cond-ico">${ok ? '✓' : '✕'}</span><span>Être ${c.min_grade} minimum${me.grade ? html` <small class="muted">(ton grade : ${me.grade})</small>` : ''}</span></li>`
        : html`<li><span class="cond-ico">◆</span><span>Être ${c.min_grade} minimum</span></li>`,
    );
  }
  items.push(...c.conditions.map((t) => html`<li><span class="cond-ico">◆</span><span>${t}</span></li>`));
  return items.length
    ? html`<ul class="cond-list">${items}</ul>`
    : html`<p class="muted small">Aucune condition particulière.</p>`;
}
const recruitersList = (c) =>
  c.recruiters.length
    ? html`<ul class="call-people">${c.recruiters.map((u) => html`<li><a class="user-link" href="#/ninjas/${u.id}">${avatar(u, 24)}<span>${u.char_name || u.display_name}</span></a>${u.grade ? html`<small class="muted">${u.grade}</small>` : ''}</li>`)}</ul>`
    : html`<p class="muted small">${c.author ? `${c.author} étudie les candidatures.` : 'Aucun recruteur nommé.'}</p>`;

const sideCard = (c) => html`<section class="card"><h2>Conditions</h2>${conditionsList(c)}
  <h3>Recruteurs</h3>${recruitersList(c)}
  <p class="muted small mt">Les recruteurs voient tes réponses et ton livret. Personne d'autre ne les lit.</p></section>`;

function summaryCard(c) {
  return html`<section class="card"><h2>L'appel</h2>
    <dl class="dl">
      <dt>Grade minimum</dt><dd>${c.min_grade || 'Aucun'}</dd>
      <dt>Places</dt><dd>${c.places ? `${c.taken} / ${c.places} pourvue${c.taken > 1 ? 's' : ''}` : 'Sans limite'}</dd>
      <dt>Date limite</dt><dd>${c.closes_at ? fmtDate(c.closes_at) : 'Aucune'}</dd>
    </dl>
    <h3>Conditions</h3>${conditionsList(c, false)}
    <h3>Questions posées</h3><ol class="call-q">${c.questions.map((q) => html`<li>${q}</li>`)}</ol>
    <h3>Recruteurs</h3>${recruitersList(c)}
    ${c.body ? html`<details class="call-more"><summary>Relire l'annonce</summary><div class="prose small">${nl2br(c.body)}</div></details>` : ''}
  </section>`;
}

// ── Candidature (côté ninja) ───────────────────────────────────────────────
const STEPS = ['Envoyée', "À l'étude", 'Entretien', 'Décision'];
function applyCard(c) {
  const m = c.mine && c.mine.status !== 'retiree' ? c.mine : null;
  if (m) {
    const idx = { envoyee: 0, etude: 1, entretien: 2, retenue: 3, refusee: 3 }[m.status];
    const editable = m.status === 'envoyee' && c.open;
    const tone = m.status === 'refusee' ? 'bad' : m.status === 'retenue' ? 'ok' : '';
    return html`<section class="card" id="my-app"><div class="card-head"><h2>Ta candidature</h2>${appPill(m.status)}</div>
      <ol class="steps">${STEPS.map((s, i) => html`<li class="${i < idx || (i === idx && i === 3) ? 'done' : i === idx ? 'now' : ''}"><span>${i + 1}</span>${s}</li>`)}</ol>
      ${
        m.status === 'retenue'
          ? html`<div class="call-msg ok"><b>Ta candidature est retenue.</b>${m.message ? html`<p>${nl2br(m.message)}</p>` : ''}</div>`
          : m.message
            ? html`<div class="call-msg ${tone}"><b>${m.status === 'refusee' ? 'Réponse des recruteurs' : 'Message des recruteurs'}</b><p>${nl2br(m.message)}</p></div>`
            : ''
      }
      ${
        editable
          ? html`<p class="muted small">Tu peux encore modifier tes réponses tant que les recruteurs ne l'ont pas prise en main.</p>${answerForm(c, m.answers, true)}`
          : html`<div class="call-answers">${c.questions.map((q, i) => html`<div class="qa"><p class="qa-q">${q}</p><p>${nl2br(m.answers[i] || '')}</p></div>`)}</div>`
      }
      <div class="row between mt"><small class="muted">Envoyée ${ago(m.created_at)}${m.updated_at !== m.created_at ? ` · mise à jour ${ago(m.updated_at)}` : ''}</small>
        ${['envoyee', 'etude', 'entretien'].includes(m.status) ? html`<button class="btn ghost small danger" id="withdraw">Retirer ma candidature</button>` : ''}</div>
    </section>`;
  }
  if (!c.eligibility.ok) {
    return html`<section class="card"><h2>Candidater</h2><p>Tu ne peux pas candidater pour le moment :</p>
      <ul class="cond-list">${c.eligibility.reasons.map((r) => html`<li class="ko"><span class="cond-ico">✕</span><span>${r}</span></li>`)}</ul>
      ${c.mine && c.mine.status === 'retiree' ? html`<p class="muted small">Tu avais retiré ta candidature.</p>` : ''}</section>`;
  }
  const me = state.me;
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(draftKey(c.id)) || 'null');
  } catch {
    /* brouillon illisible */
  }
  return html`<section class="card" id="my-app"><h2>Ta candidature</h2>
    <p class="call-as">${avatar(me, 30)}<span>Tu candidates en tant que <b>${me.char_name || me.display_name}</b>${me.grade ? ` · ${me.grade}` : ''}. Ton livret est joint automatiquement.</span></p>
    ${answerForm(c, (c.mine && c.mine.answers) || saved, false)}</section>`;
}
const answerForm = (c, values, editing) => html`<form class="form" id="af">
  ${c.questions.map((q, i) => html`<label class="field"><span>${q}</span><textarea name="q${i}" rows="6" maxlength="4000" required>${values ? values[i] || '' : ''}</textarea></label>`)}
  <div class="actions"><small class="li-saved grow" id="draft-state">${!editing && values ? 'Brouillon retrouvé sur cet appareil.' : ''}</small>
    <button class="btn primary" type="submit">${editing ? 'Mettre à jour' : 'Envoyer ma candidature'}</button></div></form>`;

function wireApply(main, c, reload) {
  const form = main.querySelector('#af');
  if (form) {
    const editing = !!(c.mine && c.mine.status === 'envoyee');
    const read = () => c.questions.map((q, i) => form.elements[`q${i}`].value);
    // Brouillon gardé sur l'appareil pendant la rédaction (une candidature soignée prend du temps)
    if (!editing) {
      let t;
      form.addEventListener('input', () => {
        clearTimeout(t);
        t = setTimeout(() => {
          try {
            localStorage.setItem(draftKey(c.id), JSON.stringify(read()));
          } catch {
            /* stockage plein */
          }
          const s = main.querySelector('#draft-state');
          if (s) s.textContent = 'Brouillon gardé sur cet appareil.';
        }, 600);
      });
    }
    onSubmit(form, async () => {
      if (!editing && !(await confirmBox('Envoyer ta candidature aux recruteurs ?', { ok: 'Envoyer' }))) return;
      await api(`/calls/${c.id}/apply`, { method: 'POST', body: { answers: read() } });
      localStorage.removeItem(draftKey(c.id));
      toast(editing ? 'Candidature mise à jour' : 'Candidature envoyée. Les recruteurs sont prévenus.');
      reload();
    });
  }
  const w = main.querySelector('#withdraw');
  if (w)
    w.onclick = async () => {
      if (
        !(await confirmBox('Retirer ta candidature ? Les recruteurs ne la verront plus comme active.', {
          danger: true,
          ok: 'Retirer',
        }))
      )
        return;
      await api(`/calls/${c.id}/withdraw`, { method: 'POST' }).catch(fail);
      reload();
    };
}

// ── Étude des candidatures (recruteurs) ────────────────────────────────────
const FILTERS = [
  ['tout', 'Toutes', (a) => a.status !== 'retiree'],
  ['envoyee', 'À lire', (a) => a.status === 'envoyee'],
  ['cours', 'En cours', (a) => a.status === 'etude' || a.status === 'entretien'],
  ['retenue', 'Retenues', (a) => a.status === 'retenue'],
  ['refusee', 'Non retenues', (a) => a.status === 'refusee'],
  ['retiree', 'Retirées', (a) => a.status === 'retiree'],
];
function reviewBoard(c) {
  const apps = c.applications || [];
  const shown = FILTERS.filter(([k, , f]) => k === 'tout' || apps.some(f));
  return html`<section class="card"><div class="card-head wrap"><h2>Candidatures</h2>
      ${apps.length ? html`<div class="seg call-filter" id="app-filter">${shown.map(([k, label, f]) => html`<button type="button" class="${k === 'tout' ? 'on' : ''}" data-f="${k}">${label} <span class="lc-count">${apps.filter(f).length}</span></button>`)}</div>` : ''}</div>
    ${
      apps.length
        ? html`<div class="app-list">${apps.map((a) => appCard(c, a))}</div>`
        : empty(
            c.status === 'brouillon'
              ? "Publie l'appel pour recevoir des candidatures."
              : 'Aucune candidature pour le moment. Les ninjas qui remplissent les conditions ont été prévenus.',
            '募',
          )
    }
  </section>`;
}
const appCard = (
  c,
  a,
) => html`<details class="app-card st-${a.status}" data-st="${a.status}"${a.status === 'retiree' ? ' hidden' : ''}>
  <summary>${avatar(a, 38)}<div class="grow"><b>${a.char_name || a.display_name}</b>
    <small>${[a.grade, a.clan, a.family ? `famille ${a.family}` : null, a.battalions].filter(Boolean).join(' · ') || 'Livret incomplet'}</small></div>
    <small class="muted app-when">${ago(a.created_at)}</small>${appPill(a.status)}</summary>
  <div class="app-body">
    ${c.questions.map((q, i) => html`<div class="qa"><p class="qa-q">${q}</p><p>${nl2br(a.answers[i] || '')}</p></div>`)}
    ${a.message ? html`<div class="call-msg"><b>Message envoyé au candidat</b><p>${nl2br(a.message)}</p>${a.decider ? html`<small class="muted">par ${a.decider}</small>` : ''}</div>` : ''}
    <label class="field"><span>Notes des recruteurs <small class="muted">(jamais montrées au candidat)</small></span>
      <textarea data-notes="${a.id}" rows="3" maxlength="4000" placeholder="Impressions, points à vérifier en entretien…">${a.notes || ''}</textarea></label>
    <div class="app-actions"><a class="btn ghost small" href="#/ninjas/${a.user_id}">Voir le livret</a>
      ${
        a.status === 'retiree'
          ? html`<span class="muted small">Candidature retirée par son auteur.</span>`
          : html`
        ${a.status === 'envoyee' ? html`<button class="btn small" data-act="etude" data-app="${a.id}">Prendre en main</button>` : ''}
        <button class="btn small" data-act="entretien" data-app="${a.id}">Proposer un entretien</button>
        ${a.status !== 'retenue' ? html`<button class="btn small primary" data-act="retenue" data-app="${a.id}">Retenir</button>` : ''}
        ${a.status !== 'refusee' ? html`<button class="btn small ghost danger" data-act="refusee" data-app="${a.id}">Ne pas retenir</button>` : ''}`
      }
    </div></div></details>`;

function wireReview(main, c, reload) {
  const f = main.querySelector('#app-filter');
  if (f)
    f.addEventListener('click', (e) => {
      const b = e.target.closest('[data-f]');
      if (!b) return;
      f.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      const test = FILTERS.find(([k]) => k === b.dataset.f)[2];
      const apps = c.applications;
      main.querySelectorAll('.app-card').forEach((el, i) => {
        el.hidden = !test(apps[i]);
      });
    });
  // Notes : enregistrées en quittant le champ
  main.querySelectorAll('[data-notes]').forEach((t) => {
    let last = t.value;
    t.addEventListener('change', async () => {
      if (t.value === last) return;
      try {
        await api(`/calls/${c.id}/applications/${t.dataset.notes}`, { method: 'PATCH', body: { notes: t.value } });
        last = t.value;
        toast('Notes enregistrées');
      } catch (e) {
        fail(e);
      }
    });
  });
  on(main, 'click', '[data-act]', async (e, b) => {
    const act = b.dataset.act;
    const appId = b.dataset.app;
    const a = c.applications.find((x) => String(x.id) === appId);
    const send = async (body) => {
      await api(`/calls/${c.id}/applications/${appId}`, { method: 'PATCH', body: { status: act, ...body } });
      reload();
    };
    if (act === 'etude') {
      await send({}).catch(fail);
      toast(`${a.char_name || a.display_name} est prévenu que sa candidature est à l'étude`);
      return;
    }
    const who = a.char_name || a.display_name;
    const cfgs = {
      entretien: [
        'Proposer un entretien',
        `Dis à ${who} quand et où le rencontrer.`,
        'Ex. : samedi 21 h, salle du Conseil.',
        true,
        'Envoyer la proposition',
      ],
      retenue: [
        'Retenir la candidature',
        `${who} sera prévenu tout de suite.`,
        "Un mot d'accueil, la suite des étapes… (facultatif)",
        false,
        'Retenir',
      ],
      refusee: [
        'Ne pas retenir la candidature',
        `Le motif est transmis à ${who}. Reste précis et respectueux : il pourra retenter sa chance.`,
        'Le motif du refus',
        true,
        'Envoyer la réponse',
      ],
    };
    const [title, hint, ph, required, ok] = cfgs[act];
    const m = modal(
      title,
      html`<form class="form" id="dm"><p class="muted">${hint}</p>
      <label class="field"><span>Message au candidat${required ? '' : ' (facultatif)'}</span><textarea name="message" rows="4" maxlength="1000" placeholder="${ph}" ${required ? 'required' : ''}></textarea></label>
      <div class="actions"><button class="btn ${act === 'refusee' ? 'danger' : 'primary'}" type="submit">${ok}</button></div></form>`,
    );
    onSubmit(m.el.querySelector('#dm'), async (d) => {
      await send({ message: d.message });
      m.close();
      toast('Réponse envoyée au candidat');
    });
  });
}

// ── Gestion de l'appel ─────────────────────────────────────────────────────
function manageBar(c) {
  return html`<div class="call-manage card">
    ${
      c.status === 'brouillon'
        ? html`<span class="grow small"><b>Brouillon.</b> <span class="muted">Visible de toi et des recruteurs seulement.</span></span><button class="btn primary" id="c-publish">Publier l'appel</button>`
        : c.status === 'ouvert'
          ? html`<span class="grow small muted">${c.open ? 'Les ninjas qui remplissent les conditions peuvent candidater.' : 'La date limite est passée : plus de nouvelle candidature.'}</span><button class="btn" id="c-close">Clore l'appel</button>`
          : html`<span class="grow small muted">Appel clos : plus de nouvelle candidature. Les décisions restent possibles.</span><button class="btn" id="c-reopen">Rouvrir</button>`
    }
    <button class="btn ghost" id="c-edit">Modifier</button><button class="btn ghost danger" id="c-del">Supprimer</button></div>`;
}
function publishForm(c, reload) {
  const m = modal(
    "Publier l'appel",
    html`<form class="form" id="pf">
    <p class="muted">« ${c.title} » devient visible de tous les ninjas${c.min_grade ? `, et ceux qui sont ${c.min_grade} ou plus peuvent candidater` : ''}.</p>
    ${publishOptions()}
    <div class="actions"><button class="btn primary" type="submit">Publier</button></div></form>`,
  );
  onSubmit(m.el.querySelector('#pf'), async (d) => {
    await api(`/calls/${c.id}`, {
      method: 'PATCH',
      body: { status: 'ouvert', notify: d.notify, flash_hours: d.flash_hours, discord: d.discord },
    });
    m.close();
    toast('Appel publié');
    reload();
  });
}
const publishOptions = () => html`<fieldset class="call-pub"><legend>À la publication</legend>
  <label class="check"><input type="checkbox" name="notify" checked><span>Prévenir les ninjas qui remplissent le grade (site, téléphone, Discord)</span></label>
  <label class="field inline"><span>Bandeau en haut du site</span><select name="flash_hours" data-num>
    <option value="0">Non</option><option value="24" selected>24 heures</option><option value="72">3 jours</option><option value="168">7 jours</option></select></label>
  <label class="check"><input type="checkbox" name="discord"><span>Publier aussi sur le salon Discord des annonces</span></label></fieldset>`;

function wireManage(main, c, reload) {
  const $ = (q) => main.querySelector(q);
  if ($('#c-publish')) $('#c-publish').onclick = () => publishForm(c, reload);
  const setStatus = (status, msg) =>
    api(`/calls/${c.id}`, { method: 'PATCH', body: { status } })
      .then(() => {
        toast(msg);
        reload();
      })
      .catch(fail);
  if ($('#c-close'))
    $('#c-close').onclick = async () => {
      if (
        await confirmBox("Clore l'appel ? Plus personne ne pourra candidater, tu pourras toujours décider.", {
          ok: 'Clore',
        })
      )
        setStatus('clos', 'Appel clos');
    };
  if ($('#c-reopen')) $('#c-reopen').onclick = () => setStatus('ouvert', 'Appel rouvert');
  $('#c-edit').onclick = () => callForm(c, reload);
  $('#c-del').onclick = async () => {
    if (
      !(await confirmBox(`Supprimer « ${c.title} » et toutes ses candidatures ? C'est définitif.`, {
        danger: true,
        ok: 'Supprimer',
      }))
    )
      return;
    await api(`/calls/${c.id}`, { method: 'DELETE' }).catch(fail);
    location.hash = '#/appels';
  };
}

// ── Formulaire d'ouverture ou de modification ──────────────────────────────
function callForm(c, reload) {
  const grades = (state.meta && state.meta.settings.grades) || [];
  const picked = new Map((c ? c.recruiters : []).map((u) => [u.id, u.char_name || u.display_name]));
  const day = c && c.closes_at ? new Date(c.closes_at).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }) : '';
  const m = modal(
    c ? "Modifier l'appel" : 'Ouvrir un appel à candidatures',
    html`<form class="form" id="cf">
    <div class="call-form-top">
      <label class="field"><span>Sceau</span><select name="icon" class="seal-select">${ICONS.map((k) => html`<option value="${k}" ${(c ? c.icon : '募') === k ? 'selected' : ''}>${k}</option>`)}</select></label>
      <label class="field grow"><span>Section qui recrute</span><input name="section" maxlength="80" required value="${c ? c.section : ''}" placeholder="Ex. : Conseil stratégique militaire"></label></div>
    <label class="field"><span>Titre de l'appel</span><input name="title" maxlength="140" required value="${c ? c.title : ''}" placeholder="Ex. : Le Conseil stratégique militaire recrute"></label>
    <label class="field"><span>Annonce</span><textarea name="body" rows="7" maxlength="6000" placeholder="Ce que fait la section, ce qu'elle cherche, comment se passe la sélection…">${c ? c.body || '' : ''}</textarea></label>
    <div class="grid-2">
      <label class="field"><span>Grade minimum</span><select name="min_grade">${options(grades, c ? c.min_grade : '', { empty: 'Aucun' })}</select></label>
      <label class="field"><span>Places</span><input type="number" name="places" data-num min="1" max="500" value="${c && c.places ? c.places : ''}" placeholder="Sans limite"></label></div>
    <label class="field"><span>Autres conditions <small class="muted">(une par ligne)</small></span><textarea name="conditions" rows="4" placeholder="Être sérieux et impliqué&#10;Faire preuve d'une activité régulière">${c ? c.conditions.join('\n') : ''}</textarea></label>
    <label class="field"><span>Questions posées aux candidats <small class="muted">(une par ligne)</small></span><textarea name="questions" rows="3" required>${c ? c.questions.join('\n') : 'Pourquoi vous ?\nProjet / Idées'}</textarea>
      <small class="muted">Le nom, le grade et le livret du candidat sont joints automatiquement.</small></label>
    <label class="field"><span>Date limite <small class="muted">(facultatif)</small></span><input type="date" name="closes_day" value="${day}"></label>
    <div class="field"><span>Recruteurs <small class="muted">(ils lisent les candidatures et décident)</small></span>${userPicker('pick')}<div class="tags" id="rec"></div></div>
    ${c ? '' : html`<label class="check"><input type="checkbox" name="publish" checked><span><b>Publier tout de suite</b> (sinon l'appel reste en brouillon)</span></label>${publishOptions()}`}
    <div class="actions"><button class="btn primary" type="submit">${c ? 'Enregistrer' : "Ouvrir l'appel"}</button></div></form>`,
    { wide: true },
  );
  const form = m.el.querySelector('#cf');
  const rec = m.el.querySelector('#rec');
  const draw = () =>
    mount(
      rec,
      html`${[...picked].map(([id, n]) => html`<button type="button" class="pill" data-unpick="${id}">${n} ✕</button>`)}`,
    );
  draw();
  form.addEventListener('click', (e) => {
    const it = e.target.closest('.picker-item');
    if (it)
      setTimeout(() => {
        picked.set(Number(it.dataset.id), it.dataset.name);
        form.querySelector('.picker input[type=search]').value = '';
        draw();
      });
    const un = e.target.closest('[data-unpick]');
    if (un) {
      picked.delete(Number(un.dataset.unpick));
      draw();
    }
  });
  // Les options de publication ne servent que si l'appel part tout de suite
  const pub = form.querySelector('[name=publish]');
  const opts = form.querySelector('.call-pub');
  if (pub && opts)
    pub.addEventListener('change', () => {
      opts.disabled = !pub.checked;
    });
  onSubmit(form, async (d) => {
    const body = {
      section: d.section,
      title: d.title,
      body: d.body,
      icon: d.icon,
      min_grade: d.min_grade || null,
      places: d.places,
      conditions: d.conditions,
      questions: d.questions,
      recruiter_ids: [...picked.keys()],
      closes_at: d.closes_day ? new Date(`${d.closes_day}T23:59:00`).toISOString() : null,
    };
    if (c) {
      await api(`/calls/${c.id}`, { method: 'PATCH', body });
      m.close();
      toast('Appel modifié');
      if (reload) reload();
    } else {
      const r = await api('/calls', {
        method: 'POST',
        body: { ...body, publish: d.publish, notify: d.notify, flash_hours: d.flash_hours, discord: d.discord },
      });
      m.close();
      toast(d.publish ? 'Appel publié' : 'Brouillon enregistré');
      location.hash = `#/appels/${r.id}`;
    }
  });
}
