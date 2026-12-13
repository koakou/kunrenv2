// Casier : l'espace de travail personnel, pour préparer sans rien publier.
//  - Instruction (#/casier) : préparations de cours et d'entraînements, à partager avec l'instruction
//    ou à programmer directement en séance.
//  - Diplomatie (#/diplomatie/casier) : formations, notes et listes ; une fiche se propose à un pôle,
//    ses cadres la relisent et la valident ou la renvoient avec un mot.
import {
  api,
  state,
  html,
  raw,
  mount,
  avatar,
  toast,
  fail,
  modal,
  confirmBox,
  onSubmit,
  options,
  on,
  pill,
  empty,
  ago,
  nl2br,
  glyph,
} from '../lib.js';
import { runSeance, timeline, stepsTotal } from '../seance.js';
import { eventForm } from './courses.js';

export const TYPE = {
  cours: { label: 'Cours théorique', icon: '巻' },
  entrainement: { label: 'Entraînement pratique', icon: '練' },
  atelier: { label: 'Atelier', icon: '師' },
  mise_en_situation: { label: 'Mise en situation', icon: '戦' },
  evaluation: { label: 'Évaluation', icon: '試' },
  formation: { label: 'Formation', icon: '和' },
};
const KIND = { note: { label: 'Note', icon: '書' }, taches: { label: 'Liste de tâches', icon: '令' } };
const kindInfo = (kind, type) => (kind === 'preparation' ? TYPE[type] || TYPE.cours : KIND[kind] || KIND.note);

const STATUS = {
  brouillon: 'En préparation',
  prete: 'Prête',
  proposee: 'En relecture',
  a_revoir: 'À revoir',
  validee: 'Validée',
};
const TONE = { prete: 'ok', proposee: 'accent', a_revoir: 'warn', validee: 'ok' };
const statusLabel = (st, space) => (st === 'proposee' && space === 'kunren' ? 'Partagée' : STATUS[st] || st);
const stPill = (st, space) => pill(statusLabel(st, space), TONE[st] || '');

const SECTIONS = [
  ['public', 'Public visé'],
  ['objectifs', 'Objectifs'],
  ['etapes', 'Déroulé'],
  ['points_cles', 'Points clés'],
  ['exercices', 'Exercices'],
  ['questions', 'Questions'],
  ['materiel', 'Matériel'],
];
const filled = (d, k) =>
  k === 'etapes' ? (d.etapes || []).some((e) => (e.titre || '').trim()) : !!String(d[k] || '').trim();
function progressOf(kind, d) {
  if (kind === 'taches')
    return d.taches && d.taches.length
      ? Math.round((d.taches.filter((t) => t.fait).length / d.taches.length) * 100)
      : 0;
  if (kind === 'note') return (d.texte || '').trim() ? 100 : 0;
  return Math.round((SECTIONS.filter(([k]) => filled(d, k)).length / SECTIONS.length) * 100);
}

// Modèles proposés à la création (déroulé de départ, modifiable ensuite)
const TEMPLATES = {
  kunren: [
    {
      key: 'cours',
      icon: '巻',
      label: 'Cours théorique',
      desc: 'Notions, démonstration, exercice guidé, questions.',
      type: 'cours',
      etapes: [
        ['Accueil et rappel', 5],
        ['Notions du jour', 20],
        ['Démonstration', 15],
        ['Exercice guidé', 20],
        ['Questions et bilan', 10],
      ],
    },
    {
      key: 'entrainement',
      icon: '練',
      label: 'Entraînement pratique',
      desc: 'Échauffement, exercices techniques, travail en binôme.',
      type: 'entrainement',
      etapes: [
        ['Échauffement', 10],
        ['Exercice technique', 20],
        ['Travail en binôme', 25],
        ['Retour au calme et bilan', 10],
      ],
    },
    {
      key: 'situation',
      icon: '戦',
      label: 'Mise en situation',
      desc: 'Briefing, scénario joué, débriefing.',
      type: 'mise_en_situation',
      etapes: [
        ['Briefing', 10],
        ['Scénario', 30],
        ['Débriefing', 15],
      ],
    },
    {
      key: 'evaluation',
      icon: '試',
      label: 'Évaluation',
      desc: 'Consignes, épreuve, correction et retours.',
      type: 'evaluation',
      etapes: [
        ['Consignes', 5],
        ['Épreuve', 40],
        ['Correction et retours', 15],
      ],
    },
    {
      key: 'vierge',
      icon: '白',
      label: 'Fiche vierge',
      desc: 'Une préparation sans plan de départ.',
      type: 'cours',
      etapes: [],
    },
    { key: 'note', icon: '書', label: 'Note libre', desc: 'Idées, brouillon, compte rendu…', kind: 'note' },
    { key: 'taches', icon: '令', label: 'Liste de tâches', desc: 'À cocher au fur et à mesure.', kind: 'taches' },
  ],
  diplomatie: [
    {
      key: 'formation',
      icon: '和',
      label: 'Formation',
      desc: 'Présentation, contenu, cas pratique, questions.',
      type: 'formation',
      etapes: [
        ['Présentation', 10],
        ['Contenu', 30],
        ['Cas pratique', 20],
        ['Questions', 10],
      ],
    },
    {
      key: 'negociation',
      icon: '盟',
      label: 'Négociation simulée',
      desc: 'Briefing et rôles, négociation jouée, débriefing.',
      type: 'mise_en_situation',
      etapes: [
        ['Briefing et rôles', 10],
        ['Négociation', 30],
        ['Débriefing', 15],
      ],
    },
    {
      key: 'cours',
      icon: '巻',
      label: 'Cours',
      desc: 'Notions, exemples, questions.',
      type: 'cours',
      etapes: [
        ['Introduction', 5],
        ['Notions', 25],
        ['Exemples', 15],
        ['Questions', 10],
      ],
    },
    {
      key: 'evaluation',
      icon: '試',
      label: 'Évaluation',
      desc: 'Consignes, épreuve, retours.',
      type: 'evaluation',
      etapes: [
        ['Consignes', 5],
        ['Épreuve', 30],
        ['Retours', 15],
      ],
    },
    {
      key: 'vierge',
      icon: '白',
      label: 'Fiche vierge',
      desc: 'Une préparation sans plan de départ.',
      type: 'formation',
      etapes: [],
    },
    { key: 'note', icon: '書', label: 'Note libre', desc: 'Compte rendu, idées, brouillon…', kind: 'note' },
    { key: 'taches', icon: '令', label: 'Liste de tâches', desc: 'À cocher au fur et à mesure.', kind: 'taches' },
  ],
};

const base = (space) => (space === 'diplomatie' ? '#/diplomatie/casier' : '#/casier');
const hasLocker = (space) =>
  space === 'diplomatie' ? (state.me?.spaces || []).includes('diplomatie') : !!state.me?.locker;
function needLogin() {
  if (!state.me) {
    const e = new Error('Connexion requise');
    e.status = 401;
    throw e;
  }
}

function cardMeta(it) {
  const parts = [];
  if (it.kind === 'preparation') {
    if (it.steps) parts.push(`${it.steps} étape${it.steps > 1 ? 's' : ''}`);
    if (it.duree) parts.push(`${it.duree} min`);
  }
  if (it.pole && it.space === 'diplomatie') parts.push(`${it.pole_icon || ''} ${it.pole}`.trim());
  return parts.join(' · ') || (it.kind === 'note' ? 'Note libre' : it.kind === 'taches' ? 'À cocher' : 'À remplir');
}
function card(it, { owner = false } = {}) {
  const k = kindInfo(it.kind, it.type);
  return html`<a class="locker-card st-${it.status}" href="${base(it.space)}/${it.id}" data-title="${it.title.toLowerCase()}">
    <div class="lc-top"><span class="lc-ico">${glyph(k.icon)}</span><span class="lc-kind">${k.label}</span>${stPill(it.status, it.space)}</div>
    <h3>${it.title}</h3>
    <p class="muted small">${cardMeta(it)}</p>
    ${it.status === 'a_revoir' && it.review_note ? html`<p class="lc-note">✏ ${it.review_note}</p>` : ''}
    ${it.kind === 'note' ? '' : html`<div class="lc-foot"><div class="progress"><i style="width:${it.progress}%"></i></div><small>${it.progress} %</small></div>`}
    ${
      owner
        ? html`<div class="lc-owner">${avatar({ char_name: it.owner, avatar: it.avatar }, 20)}<span>${it.owner}</span><small>${ago(it.updated_at)}</small></div>`
        : html`<small class="lc-when">Modifiée ${ago(it.updated_at)}</small>`
    }
  </a>`;
}

// ── Tableau du casier ────────────────────────────────────────────────────
export const kunrenBoard = (main, p) => board(main, { ...p, space: 'kunren' });
export const dipBoard = (main, p) => board(main, { ...p, space: 'diplomatie' });

async function board(main, { space, query = {} }) {
  needLogin();
  const d = await api(`/locker/${space}`);
  const dip = space === 'diplomatie';
  const mine = d.mine;
  const cols = [
    [
      'work',
      'En préparation',
      (i) => i.status === 'brouillon' || i.status === 'a_revoir',
      'Rien en cours. Crée une fiche pour commencer.',
    ],
    ['prete', 'Prêtes', (i) => i.status === 'prete', 'Passe une fiche en « Prête » quand elle est complète.'],
    [
      'proposee',
      dip ? 'En relecture' : 'Partagées',
      (i) => i.status === 'proposee' || (!dip && i.status === 'validee'),
      dip
        ? 'Propose une fiche prête à un de tes pôles.'
        : "Partage une fiche pour que les autres instructeurs puissent s'en servir.",
    ],
    ...(dip
      ? [['validee', 'Validées', (i) => i.status === 'validee', 'Les fiches validées par les cadres arrivent ici.']]
      : []),
  ];
  const avg = mine.length ? Math.round(mine.reduce((a, i) => a + i.progress, 0) / mine.length) : 0;
  mount(
    main,
    html`<section class="page locker-page">
    ${dip ? '' : html`<a class="back" href="#/studio">← Bureau de l'instruction</a>`}
    <header class="page-head"><div><p class="eyebrow">Espace personnel · privé</p><h1>Mon casier</h1>
      <p class="muted">${
        dip
          ? "Prépare tes formations, tes notes et tes listes. Rien n'est visible tant que tu ne le proposes pas à un de tes pôles : ses cadres relisent, puis valident ou te renvoient un mot."
          : "Prépare tes cours sans rien publier : objectifs, déroulé minuté, exercices. Partage une fiche avec l'instruction si tu le souhaites, ou programme une séance directement depuis elle."
      }</p></div>
      <div class="row wrap">${mine.length > 5 ? html`<input type="search" id="lc-q" placeholder="Filtrer…" aria-label="Filtrer mes fiches">` : ''}<button class="btn primary" id="lc-new">＋ Nouvelle fiche</button></div></header>
    <div class="stats-row">
      <div class="stat"><b data-count="${mine.length}">${mine.length}</b><small>fiche(s) dans le casier</small></div>
      <div class="stat"><b>${avg} %</b><small>avancement moyen</small></div>
      <div class="stat"><b>${mine.filter((i) => i.status === 'prete').length}</b><small>prête(s)</small></div>
      <div class="stat"><b>${mine.filter((i) => i.status === (dip ? 'validee' : 'proposee')).length}</b><small>${dip ? 'validée(s)' : 'partagée(s)'}</small></div>
      ${d.reviews.length ? html`<div class="stat stat-warn"><b>${d.reviews.length}</b><small>à relire</small></div>` : ''}
    </div>
    ${
      d.reviews.length
        ? html`<section class="card warn-card"><div class="card-head"><h2>À relire (${d.reviews.length})</h2><small class="muted">propositions faites à tes pôles</small></div>
      <div class="locker-grid">${d.reviews.map((it) => card(it, { owner: true }))}</div></section>`
        : ''
    }
    ${
      mine.length
        ? html`<div class="locker-board mt" style="--cols:${cols.length}">${cols.map(([key, label, f, hint]) => {
            const list = mine.filter(f);
            return html`<section class="locker-col" data-col="${key}"><header><h2>${label}</h2><span class="lc-count">${list.length}</span></header>
        <div class="lc-list">${list.length ? list.map((it) => card(it)) : html`<p class="lc-empty">${hint}</p>`}</div></section>`;
          })}</div>`
        : html`<section class="card locker-welcome mt"><h2>Ton casier est vide</h2><p class="muted">Choisis un modèle pour commencer. Tout reste privé tant que tu ne décides pas de le ${dip ? 'proposer' : 'partager'}.</p>
      <div class="tpl-grid">${TEMPLATES[space].map((t) => html`<button type="button" class="tpl" data-tpl="${t.key}"><span class="tpl-ico">${glyph(t.icon)}</span><b>${t.label}</b><small>${t.desc}</small></button>`)}</div></section>`
    }
    <section class="mt-l"><header class="section-head"><h2>${dip ? 'Validé dans mes pôles' : "Bibliothèque de l'instruction"}</h2></header>
      <p class="muted small">${dip ? 'Les préparations validées des autres membres de tes pôles.' : 'Les fiches que les autres instructeurs ont partagées. Copie-les dans ton casier pour les adapter.'}</p>
      ${d.shared.length ? html`<div class="locker-grid">${d.shared.map((it) => card(it, { owner: true }))}</div>` : empty(dip ? "Rien de validé pour l'instant." : "Personne n'a encore partagé de fiche.", '箱')}</section>
  </section>`,
  );
  main.querySelector('#lc-new').onclick = () => createForm(space);
  on(main, 'click', '[data-tpl]', (e, b) => createForm(space, b.dataset.tpl));
  const q = main.querySelector('#lc-q');
  if (q)
    q.addEventListener('input', () => {
      const v = q.value.trim().toLowerCase();
      main.querySelectorAll('.locker-board .locker-card').forEach((c) => {
        c.hidden = !!v && !c.dataset.title.includes(v);
      });
    });
  if (query.nouveau) {
    history.replaceState(null, '', base(space));
    createForm(space, query.nouveau);
  }
}

export function createForm(space, preset) {
  const tpls = TEMPLATES[space];
  if (!tpls.some((t) => t.key === preset)) preset = tpls[0].key;
  const m = modal(
    'Nouvelle fiche',
    html`<form class="form" id="lc-f">
    <fieldset class="field"><legend>Modèle de départ</legend><div class="tpl-grid">${tpls.map((t) => html`<label class="tpl"><input type="radio" name="tpl" value="${t.key}" ${t.key === preset ? raw('checked') : ''}><span class="tpl-ico">${glyph(t.icon)}</span><b>${t.label}</b><small>${t.desc}</small></label>`)}</div></fieldset>
    <label class="field"><span>Titre</span><input name="title" required maxlength="140" placeholder="${space === 'diplomatie' ? 'Ex. : Préparer une rencontre avec un village voisin' : 'Ex. : Lecture de terrain et pistage'}"></label>
    <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn primary" type="submit">Créer la fiche</button></div></form>`,
    { wide: true },
  );
  setTimeout(() => m.el.querySelector('[name=title]').focus(), 40);
  onSubmit(m.el.querySelector('#lc-f'), async (d) => {
    const t = tpls.find((x) => x.key === d.tpl) || tpls[0];
    const kind = t.kind || 'preparation';
    const data =
      kind === 'preparation'
        ? {
            type: t.type,
            duree: t.etapes.reduce((a, e) => a + e[1], 0),
            etapes: t.etapes.map(([titre, duree]) => ({ titre, duree, contenu: '' })),
          }
        : kind === 'taches'
          ? { taches: [] }
          : { texte: '' };
    const r = await api(`/locker/${space}`, { method: 'POST', body: { kind, title: d.title, data } });
    m.close();
    location.hash = `${base(space)}/${r.id}`;
  });
}

// ── Une fiche ────────────────────────────────────────────────────────────
export async function item(main, { id }) {
  needLogin();
  const it = await api(`/locker/item/${id}`);
  if (it.can.edit) return editor(main, it);
  return reader(main, it);
}

const stepRow = (e = {}) => html`<li class="step-row">
  <span class="step-n" aria-hidden="true"></span>
  <div class="step-main">
    <div class="step-line"><input data-f="titre" maxlength="120" value="${e.titre || ''}" placeholder="Titre de l'étape" aria-label="Titre de l'étape">
      <label class="step-min"><input data-f="duree" type="number" min="0" max="300" value="${e.duree || ''}" placeholder="0" aria-label="Durée en minutes"><span>min</span></label></div>
    <textarea data-f="contenu" rows="2" maxlength="2000" placeholder="Ce que tu fais, ce que tu dis, ce que font les participants…">${e.contenu || ''}</textarea>
  </div>
  <div class="step-tools"><button type="button" class="icon-btn" data-move="-1" aria-label="Monter" title="Monter">↑</button><button type="button" class="icon-btn" data-move="1" aria-label="Descendre" title="Descendre">↓</button><button type="button" class="icon-btn" data-del-step aria-label="Supprimer l'étape" title="Supprimer">✕</button></div>
</li>`;
const taskRow = (t = {}) =>
  html`<li class="task-row ${t.fait ? 'done' : ''}"><input type="checkbox" data-f="fait" ${t.fait ? raw('checked') : ''} aria-label="Fait"><input data-f="texte" maxlength="300" value="${t.texte || ''}" aria-label="Tâche"><button type="button" class="icon-btn" data-del-task aria-label="Supprimer la tâche">✕</button></li>`;

function prepFields(d, dip) {
  const area = (
    name,
    title,
    hint,
    ph,
    rows = 3,
    max = 3000,
    cls = '',
  ) => html`<section class="card li-sec ${cls}"><h2>${title}</h2>${hint ? html`<p class="hint">${hint}</p>` : ''}
    <textarea name="${name}" rows="${rows}" maxlength="${max}" placeholder="${ph}">${d[name] || ''}</textarea></section>`;
  return html`
  <section class="card li-sec"><h2>Cadre</h2><div class="grid-3">
    <label class="field"><span>Type</span><select name="type">${options(Object.keys(TYPE), d.type, { label: (t) => TYPE[t].label })}</select></label>
    <label class="field"><span>Public visé</span><input name="public" maxlength="300" value="${d.public || ''}" placeholder="${dip ? 'Ex. : nouveaux membres du pôle' : 'Ex. : aspirants, ninjas confirmés…'}"></label>
    <label class="field"><span>Durée prévue (min)</span><input type="number" name="duree" min="0" max="600" value="${d.duree || ''}" placeholder="${stepsTotal(d.etapes) || 60}"></label>
  </div></section>
  ${area('objectifs', 'Objectifs', 'Ce que les participants sauront faire à la fin.', 'À la fin, chacun saura…')}
  <section class="card li-sec"><div class="card-head"><h2>Déroulé</h2><span class="muted small">Total : <b id="steps-total">${stepsTotal(d.etapes)}</b> min</span></div>
    <p class="hint">Les étapes et leur durée. Le mode séance les enchaîne avec un minuteur.</p>
    <ol class="steps-edit" id="steps">${(d.etapes || []).map(stepRow)}</ol>
    <button type="button" class="btn ghost small" id="add-step">＋ Ajouter une étape</button></section>
  ${area('points_cles', 'Points clés à retenir', '', 'Les trois ou quatre idées à retenir absolument.')}
  ${area('exercices', 'Exercices et mises en situation', '', 'Exercices, scénarios, consignes…')}
  ${area('questions', 'Questions pour vérifier', '', 'Questions à poser pour vérifier que tout est compris.')}
  ${area('materiel', 'Matériel et documents', '', "Ce qu'il faut prévoir ou apporter.", 2, 2000)}
  ${area('notes', 'Notes pour moi', 'Jamais partagées, même quand la préparation est proposée ou copiée.', 'Rappels, idées, retours après la séance…', 3, 4000, 'li-private')}`;
}
function readForm(form, kind) {
  if (kind === 'note') return { texte: form.querySelector('[name=texte]').value };
  if (kind === 'taches')
    return {
      taches: [...form.querySelectorAll('.task-row')]
        .map((li) => ({
          texte: li.querySelector('[data-f=texte]').value,
          fait: li.querySelector('[data-f=fait]').checked,
        }))
        .filter((t) => t.texte.trim()),
    };
  const v = (n) => form.querySelector(`[name="${n}"]`).value;
  return {
    type: v('type'),
    public: v('public'),
    duree: Number(v('duree')) || 0,
    objectifs: v('objectifs'),
    points_cles: v('points_cles'),
    exercices: v('exercices'),
    questions: v('questions'),
    materiel: v('materiel'),
    notes: v('notes'),
    etapes: [...form.querySelectorAll('.step-row')].map((li) => ({
      titre: li.querySelector('[data-f=titre]').value,
      duree: Number(li.querySelector('[data-f=duree]').value) || 0,
      contenu: li.querySelector('[data-f=contenu]').value,
    })),
  };
}
const checksHtml = (d) =>
  html`${SECTIONS.map(([k, label]) => html`<li class="${filled(d, k) ? 'ok' : ''}">${label}</li>`)}`;

function editor(main, it) {
  const space = it.space;
  const dip = space === 'diplomatie';
  let data = it.data;
  let title = it.title;
  let status = it.status;
  const k = kindInfo(it.kind, data.type);
  mount(
    main,
    html`<section class="page locker-item">
    <a class="back" href="${base(space)}">← Mon casier</a>
    <header class="li-head">
      <span class="li-ico" id="li-ico">${glyph(k.icon)}</span>
      <div class="grow">
        <p class="eyebrow"><span id="li-kind">${k.label}</span> · <span id="li-status">${stPill(status, space)}</span></p>
        <textarea class="title-input" id="li-title" rows="1" maxlength="140" aria-label="Titre de la fiche">${title}</textarea>
        <p class="li-saved" id="li-saved" aria-live="polite">Enregistrement automatique</p>
      </div>
    </header>
    ${status === 'a_revoir' && it.review_note ? html`<div class="card warn-card li-review"><b>✏ À revoir${it.reviewer ? ` · ${it.reviewer}` : ''}</b><p>${nl2br(it.review_note)}</p><small class="muted">Corrige la fiche, puis propose-la de nouveau.</small></div>` : ''}
    <div class="li-grid">
      <form class="li-main" id="li-form" autocomplete="off">
        ${
          it.kind === 'preparation'
            ? prepFields(data, dip)
            : it.kind === 'taches'
              ? html`<section class="card li-sec"><h2>Tâches</h2><ul class="task-edit" id="tasks">${(data.taches || []).map(taskRow)}</ul>
            <div class="add-task"><input id="task-new" maxlength="300" placeholder="Nouvelle tâche, puis Entrée"><button type="button" class="btn small" id="task-add">Ajouter</button></div></section>`
              : html`<section class="card li-sec"><textarea name="texte" class="note-area" rows="16" maxlength="10000" placeholder="Écris librement…">${data.texte || ''}</textarea></section>`
        }
      </form>
      <aside class="li-side">
        ${
          it.kind !== 'note'
            ? html`<section class="card li-progress"><div class="row between"><h2>Avancement</h2><b id="li-pct">${it.progress} %</b></div>
          <div class="progress big"><i id="li-bar" style="width:${it.progress}%"></i></div>
          ${it.kind === 'preparation' ? html`<ul class="li-checks" id="li-checks">${checksHtml(data)}</ul>` : ''}</section>`
            : ''
        }
        <section class="card li-actions" id="li-actions"></section>
      </aside>
    </div></section>`,
  );

  const $ = (s) => main.querySelector(s);
  const form = $('#li-form');
  const titleEl = $('#li-title');
  const savedEl = $('#li-saved');

  // ── Enregistrement automatique (les envois partent l'un après l'autre) ──
  let timer = null;
  let pending = false;
  let chain = Promise.resolve();
  const setSaved = (text, tone = '') => {
    savedEl.textContent = text;
    savedEl.className = `li-saved ${tone}`;
  };
  function changed() {
    data = readForm(form, it.kind);
    title = titleEl.value.trim() || title;
    refreshProgress();
    pending = true;
    setSaved('Modifications en cours…');
    clearTimeout(timer);
    timer = setTimeout(save, 800);
  }
  function save() {
    clearTimeout(timer);
    if (!pending) return chain;
    pending = false;
    const body = { title, data };
    setSaved('Enregistrement…');
    chain = chain.then(() =>
      api(`/locker/item/${it.id}`, { method: 'PATCH', body })
        .then(() => {
          if (!pending)
            setSaved(
              `Enregistré à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`,
              'ok-text',
            );
        })
        .catch((e) => {
          pending = true;
          setSaved(`Non enregistré : ${e.message}`, 'bad-text');
        }),
    );
    return chain;
  }
  function refreshProgress() {
    const p = progressOf(it.kind, data);
    if ($('#li-pct')) {
      $('#li-pct').textContent = `${p} %`;
      $('#li-bar').style.width = `${p}%`;
    }
    if ($('#li-checks')) mount($('#li-checks'), checksHtml(data));
    if ($('#steps-total')) $('#steps-total').textContent = stepsTotal(data.etapes);
    if (it.kind === 'preparation') {
      const kk = kindInfo('preparation', data.type);
      $('#li-ico').innerHTML = String(glyph(kk.icon));
      $('#li-kind').textContent = kk.label;
      const dur = form.querySelector('[name=duree]');
      if (dur) dur.placeholder = stepsTotal(data.etapes) || 60;
    }
  }
  // Quitter la page : on envoie ce qui reste
  const onHide = () => {
    if (!pending) return;
    pending = false;
    fetch(`/api/locker/item/${it.id}`, {
      method: 'PATCH',
      keepalive: true,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'kunren' },
      body: JSON.stringify({ title, data }),
    }).catch(() => {});
  };
  window.addEventListener('pagehide', onHide);
  window.addEventListener(
    'hashchange',
    () => {
      window.removeEventListener('pagehide', onHide);
      save();
    },
    { once: true },
  );

  form.addEventListener('input', changed);
  form.addEventListener('change', changed);
  // Le titre passe à la ligne au lieu d'être coupé (téléphone) ; Entrée ne crée pas de nouvelle ligne.
  const fit = () => {
    titleEl.style.height = 'auto';
    titleEl.style.height = `${titleEl.scrollHeight}px`;
  };
  titleEl.addEventListener('input', () => {
    if (/\n/.test(titleEl.value)) titleEl.value = titleEl.value.replace(/\s*\n+\s*/g, ' ');
    fit();
    changed();
  });
  titleEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      titleEl.blur();
    }
  });
  fit();
  window.addEventListener('resize', fit);
  window.addEventListener('hashchange', () => window.removeEventListener('resize', fit), { once: true });
  form.addEventListener('submit', (e) => e.preventDefault());

  // Étapes
  const addStep = $('#add-step');
  if (addStep)
    addStep.onclick = () => {
      $('#steps').insertAdjacentHTML('beforeend', String(stepRow({})));
      $('#steps').lastElementChild.querySelector('[data-f=titre]').focus();
      changed();
    };
  on(form, 'click', '[data-move]', (e, b) => {
    const li = b.closest('li');
    const dir = Number(b.dataset.move);
    const other = dir < 0 ? li.previousElementSibling : li.nextElementSibling;
    if (!other) return;
    if (dir < 0) other.before(li);
    else other.after(li);
    b.focus();
    changed();
  });
  on(form, 'click', '[data-del-step]', async (e, b) => {
    const li = b.closest('li');
    const hasText = [...li.querySelectorAll('input, textarea')].some((x) => x.value.trim() && x.dataset.f !== 'duree');
    if (hasText && !(await confirmBox('Supprimer cette étape ?', { ok: 'Supprimer', danger: true }))) return;
    li.remove();
    changed();
  });
  // Tâches
  const newTask = $('#task-new');
  const addTask = () => {
    const v = newTask.value.trim();
    if (!v) return;
    $('#tasks').insertAdjacentHTML('beforeend', String(taskRow({ texte: v })));
    newTask.value = '';
    newTask.focus();
    changed();
  };
  if (newTask) {
    newTask.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addTask();
      }
    });
    newTask.addEventListener('input', (e) => e.stopPropagation());
    $('#task-add').onclick = addTask;
    on(form, 'change', '[data-f=fait]', (e, cb) => cb.closest('li').classList.toggle('done', cb.checked));
    on(form, 'click', '[data-del-task]', (e, b) => {
      b.closest('li').remove();
      changed();
    });
  }

  // ── Actions ──
  function renderActions() {
    const prep = it.kind === 'preparation';
    const shared = !dip && status === 'proposee';
    mount(
      $('#li-actions'),
      html`<h2>Actions</h2>
      ${
        shared
          ? ''
          : html`<div class="seg li-seg" role="group" aria-label="État de la fiche">
        <button type="button" data-status="brouillon" class="${status === 'brouillon' || status === 'a_revoir' ? 'on' : ''}">En préparation</button>
        <button type="button" data-status="prete" class="${status === 'prete' ? 'on ok' : ''}">Prête</button></div>`
      }
      <div class="stack mt">
        ${prep ? html`<button type="button" class="btn" data-act="rehearse">▶ Répéter avec le minuteur</button>` : ''}
        ${!dip && prep ? html`<button type="button" class="btn primary" data-act="program">Programmer une séance</button>` : ''}
        ${
          dip
            ? html`<button type="button" class="btn primary" data-act="propose">${status === 'a_revoir' ? 'Proposer de nouveau' : 'Proposer à un pôle'}</button>`
            : shared
              ? html`<button type="button" class="btn" data-act="withdraw">Ne plus partager</button>`
              : html`<button type="button" class="btn" data-act="share">Partager avec l'instruction</button>`
        }
        <button type="button" class="btn ghost" data-act="text">Copier le texte</button>
        <button type="button" class="btn ghost" data-act="dup">Dupliquer</button>
        <button type="button" class="btn ghost danger" data-act="delete">Supprimer</button>
      </div>
      <p class="muted small mt">${dip ? "Privée : personne d'autre ne la voit tant que tu ne la proposes pas." : shared ? 'Partagée : les autres instructeurs peuvent la lire et la copier.' : "Privée : personne d'autre ne voit cette fiche."}</p>`,
    );
  }
  renderActions();
  const setStatus = (st) => {
    status = st;
    mount($('#li-status'), stPill(status, space));
    renderActions();
  };
  on($('#li-actions'), 'click', '[data-status]', async (e, b) => {
    try {
      await save();
      await api(`/locker/item/${it.id}`, { method: 'PATCH', body: { status: b.dataset.status } });
      setStatus(b.dataset.status);
      toast(b.dataset.status === 'prete' ? 'Fiche prête' : 'Fiche en préparation');
    } catch (err) {
      fail(err);
    }
  });
  on($('#li-actions'), 'click', '[data-act]', async (e, b) => {
    const act = b.dataset.act;
    try {
      await save();
      if (act === 'rehearse') {
        if (!runSeance({ titre: title, ...data })) toast('Ajoute au moins une étape au déroulé', 'bad');
      } else if (act === 'program') eventForm({ lockerId: it.id });
      else if (act === 'share') {
        await api(`/locker/item/${it.id}/propose`, { method: 'POST', body: {} });
        setStatus('proposee');
        toast("Fiche partagée avec l'instruction");
      } else if (act === 'withdraw') {
        await api(`/locker/item/${it.id}/withdraw`, { method: 'POST' });
        setStatus('prete');
        toast("La fiche n'est plus partagée");
      } else if (act === 'propose') proposeForm(it, () => item(main, { id: it.id }));
      else if (act === 'text') await copyText(it.id, title);
      else if (act === 'dup') {
        const r = await api(`/locker/item/${it.id}/copy`, { method: 'POST' });
        toast('Copie créée');
        location.hash = `${base(space)}/${r.id}`;
      } else if (act === 'delete') {
        if (
          !(await confirmBox(`Supprimer « ${title} » de ton casier ? C'est définitif.`, {
            ok: 'Supprimer',
            danger: true,
          }))
        )
          return;
        pending = false;
        clearTimeout(timer);
        await api(`/locker/item/${it.id}`, { method: 'DELETE' });
        toast('Fiche supprimée');
        location.hash = base(space);
      }
    } catch (err) {
      fail(err);
    }
  });
}

async function copyText(id, title) {
  const r = await api(`/locker/item/${id}`);
  const text = `${title}\n\n${r.text}`.trim();
  try {
    await navigator.clipboard.writeText(text);
    toast('Texte copié : colle-le où tu veux (Discord, document…)');
  } catch {
    modal('Texte de la fiche', html`<textarea rows="14" readonly class="copy-area">${text}</textarea>`);
  }
}

async function proposeForm(it, done) {
  const { poles } = await api('/locker/diplomatie');
  if (!poles.length) {
    toast("Tu n'es membre d'aucun pôle pour l'instant", 'bad');
    return;
  }
  const m = modal(
    'Proposer à un pôle',
    html`<form class="form" id="pp">
    <p class="muted small">Les cadres du pôle (responsable et adjoints) sont prévenus. Ils valident la fiche ou te la renvoient avec un mot. Tu pourras retirer la proposition tant qu'elle n'est pas relue.</p>
    <label class="field"><span>Pôle</span><select name="pole" required>${options(poles, it.pole_key || (poles.length === 1 ? poles[0].key : ''), { empty: poles.length > 1 ? 'Choisir…' : null, value: (p) => p.key, label: (p) => `${p.icon || '◆'} ${p.name}` })}</select></label>
    <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn primary" type="submit">Proposer</button></div></form>`,
  );
  onSubmit(m.el.querySelector('#pp'), async (d) => {
    await api(`/locker/item/${it.id}/propose`, { method: 'POST', body: { pole: d.pole } });
    m.close();
    toast('Fiche proposée : les cadres du pôle sont prévenus');
    done();
  });
}

// ── Lecture (fiche d'un autre, ou la sienne en relecture / validée) ───────
function readBody(it) {
  const d = it.data;
  const sec = (t, v) =>
    v && String(v).trim()
      ? html`<section class="card li-sec"><h2>${t}</h2><p class="prose">${nl2br(v)}</p></section>`
      : '';
  if (it.kind === 'note') return sec('Note', d.texte) || empty('Note vide.', '書');
  if (it.kind === 'taches') {
    return html`<section class="card li-sec"><h2>Tâches</h2>${(d.taches || []).length ? html`<ul class="task-read">${d.taches.map((t) => html`<li class="${t.fait ? 'done' : ''}"><span>${t.fait ? '✓' : ''}</span>${t.texte}</li>`)}</ul>` : empty('Aucune tâche.', '令')}</section>`;
  }
  const body = html`${sec('Objectifs', d.objectifs)}
    ${(d.etapes || []).length ? html`<section class="card li-sec"><div class="card-head"><h2>Déroulé</h2><span class="muted small">${stepsTotal(d.etapes)} min</span></div>${timeline(d.etapes)}</section>` : ''}
    ${sec('Points clés à retenir', d.points_cles)}${sec('Exercices et mises en situation', d.exercices)}
    ${sec('Questions pour vérifier', d.questions)}${sec('Matériel et documents', d.materiel)}
    ${it.can.own ? sec('Notes pour moi', d.notes) : ''}`;
  return String(body).trim() ? body : empty('Fiche encore vide.', '白');
}

function reader(main, it) {
  const space = it.space;
  const c = it.can;
  const d = it.data;
  const k = kindInfo(it.kind, d.type);
  const owner = it.char_name || it.display_name;
  const prep = it.kind === 'preparation';
  mount(
    main,
    html`<section class="page locker-item">
    <a class="back" href="${base(space)}">← ${c.own ? 'Mon casier' : 'Casier'}</a>
    <header class="li-head"><span class="li-ico">${glyph(k.icon)}</span><div class="grow">
      <p class="eyebrow">${k.label} · ${stPill(it.status, space)}${it.pole && space === 'diplomatie' ? html` · ${it.pole_icon || ''} ${it.pole}` : ''}</p>
      <h1>${it.title}</h1>
      <p class="li-by">${avatar(it, 22)}<span>${owner}</span><span class="muted">· modifiée ${ago(it.updated_at)}${prep && d.duree ? ` · ${d.duree} min` : ''}${prep && d.public ? ` · pour ${d.public}` : ''}</span></p>
    </div></header>
    <div class="li-grid">
      <div class="li-main">${readBody(it)}</div>
      <aside class="li-side">
        ${prep ? html`<section class="card li-progress"><div class="row between"><h2>Avancement</h2><b>${it.progress} %</b></div><div class="progress big"><i style="width:${it.progress}%"></i></div><ul class="li-checks">${checksHtml(d)}</ul></section>` : ''}
        ${
          c.review
            ? html`<section class="card li-reviewbox"><h2>Relecture</h2>
          <p class="muted small">Proposée au pôle ${it.pole} par ${owner}${it.status === 'a_revoir' ? ' · déjà renvoyée une fois' : ''}.</p>
          <form class="form" id="rv"><textarea name="note" rows="3" maxlength="1000" placeholder="Un mot pour l'auteur (obligatoire pour renvoyer la fiche)"></textarea>
          <div class="row wrap"><button type="button" class="btn primary" data-review="validee">✓ Valider</button><button type="button" class="btn" data-review="a_revoir">Renvoyer à revoir</button></div></form></section>`
            : ''
        }
        <section class="card li-actions"><h2>Actions</h2><div class="stack">
          ${c.own && it.status === 'proposee' ? html`<p class="small">En relecture au pôle <b>${it.pole}</b> : ses cadres ont été prévenus.</p><button class="btn" data-act="withdraw">Retirer la proposition</button>` : ''}
          ${c.own && it.status === 'validee' ? html`<p class="small ok-text">✓ Validée${it.reviewer ? ` par ${it.reviewer}` : ''}${it.reviewed_at ? `, ${ago(it.reviewed_at)}` : ''}.</p>${it.review_note ? html`<p class="small muted">« ${it.review_note} »</p>` : ''}` : ''}
          ${c.publish ? html`<button class="btn primary" data-act="publish">Publier dans les documents du pôle</button>` : ''}
          ${prep && (d.etapes || []).length ? html`<button class="btn" data-act="rehearse">▶ Voir en mode séance</button>` : ''}
          ${c.program ? html`<button class="btn ${c.own ? '' : 'primary'}" data-act="program">Programmer une séance</button>` : ''}
          ${c.copy && hasLocker(space) ? html`<button class="btn" data-act="dup">${c.own ? 'Dupliquer' : 'Copier dans mon casier'}</button>` : ''}
          <button class="btn ghost" data-act="text">Copier le texte</button>
          ${c.own && it.status === 'validee' ? html`<button class="btn ghost" data-act="reopen">Modifier (retire la validation)</button>` : ''}
        </div></section>
      </aside>
    </div></section>`,
  );
  const reload = () => item(main, { id: it.id });
  on(main, 'click', '[data-review]', async (e, b) => {
    const note = main.querySelector('#rv [name=note]').value.trim();
    if (b.dataset.review === 'a_revoir' && !note) {
      toast("Écris un mot pour expliquer ce qu'il faut revoir", 'bad');
      main.querySelector('#rv [name=note]').focus();
      return;
    }
    try {
      await api(`/locker/item/${it.id}/review`, { method: 'POST', body: { decision: b.dataset.review, note } });
      toast(b.dataset.review === 'validee' ? 'Fiche validée' : 'Fiche renvoyée à son auteur');
      reload();
    } catch (err) {
      fail(err);
    }
  });
  on(main, 'click', '[data-act]', async (e, b) => {
    const act = b.dataset.act;
    try {
      if (act === 'withdraw') {
        await api(`/locker/item/${it.id}/withdraw`, { method: 'POST' });
        toast('Proposition retirée');
        reload();
      } else if (act === 'reopen') {
        if (!(await confirmBox('Modifier cette fiche ? Elle repasse en « Prête » et devra être proposée de nouveau.')))
          return;
        await api(`/locker/item/${it.id}/withdraw`, { method: 'POST' });
        reload();
      } else if (act === 'publish') {
        const r = await api(`/locker/item/${it.id}/publish`, { method: 'POST' });
        toast('Publiée dans les documents du pôle');
        location.hash = `#/diplomatie/poles/${r.pole}`;
      } else if (act === 'rehearse') runSeance({ titre: it.title, ...d });
      else if (act === 'program') eventForm({ lockerId: it.id });
      else if (act === 'dup') {
        const r = await api(`/locker/item/${it.id}/copy`, { method: 'POST' });
        toast(c.own ? 'Copie créée' : 'Copiée dans ton casier');
        location.hash = `${base(space)}/${r.id}`;
      } else if (act === 'text') await copyText(it.id, it.title);
    } catch (err) {
      fail(err);
    }
  });
}

/** Résumé du casier pour le bureau de l'instruction et l'espace Diplomatie. */
export function lockerSummary(d, space) {
  const mine = d.mine;
  const recent = mine.slice(0, 3);
  return html`<section class="card locker-summary"><div class="card-head"><h2><span class="lc-ico">${glyph('箱')}</span> Mon casier</h2><a href="${base(space)}">Ouvrir →</a></div>
    ${
      mine.length
        ? html`<p class="muted small">${mine.length} fiche(s) · ${mine.filter((i) => i.status === 'prete').length} prête(s)${d.reviews.length ? html` · <b class="warn-text">${d.reviews.length} à relire</b>` : ''}</p>
      <ul class="ls-list">${recent.map(
        (
          it,
        ) => html`<li><a href="${base(space)}/${it.id}"><span class="lc-ico">${glyph(kindInfo(it.kind, it.type).icon)}</span><span class="grow"><b>${it.title}</b><small>${statusLabel(it.status, space)} · ${ago(it.updated_at)}</small></span>
        ${it.kind === 'note' ? '' : html`<span class="ls-pct"><span class="progress"><i style="width:${it.progress}%"></i></span><small>${it.progress} %</small></span>`}</a></li>`,
      )}</ul>`
        : html`<p class="muted small">Prépare tes ${space === 'diplomatie' ? 'formations' : 'cours'} ici sans rien publier.</p>`
    }
    <a class="btn small" href="${base(space)}?nouveau=1">＋ Nouvelle fiche</a></section>`;
}
