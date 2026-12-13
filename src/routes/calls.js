// Appels à candidatures des sections du village (conseil, unité, pôle…) : une annonce, des conditions et
// des questions. Les ninjas candidatent depuis le site ; seuls les recruteurs nommés sur l'appel (et ceux qui
// le gèrent) lisent les réponses, les étudient, proposent un entretien et décident. Les notes des recruteurs
// ne sont jamais montrées au candidat.
const router = require('express').Router();
const { all, get, run, getSetting } = require('../db');
const core = require('../core');
const { h, needAuth, str, int, oneOf, date, HttpError } = require('../http');

const CALL_STATUS = ['brouillon', 'ouvert', 'clos'];
const REVIEW_STATUS = ['etude', 'entretien', 'retenue', 'refusee'];
// Sceaux proposés (présents dans la police des kanji du site)
const ICONS = ['募', '戦', '和', '師', '眼', '令', '盟', '判', '旗', '忍', '炎', '風'];
const who = (u) => (u && (u.char_name || u.display_name)) || 'Un ninja';

function load(id) {
  const c = get('SELECT * FROM calls WHERE id = ?', Number(id));
  if (!c) throw new HttpError(404, 'Appel introuvable');
  return c;
}
const recruiterIds = (callId) =>
  all('SELECT user_id FROM call_recruiters WHERE call_id = ?', callId).map((r) => r.user_id);
const taken = (callId) =>
  get("SELECT COUNT(*) AS n FROM call_applications WHERE call_id = ? AND status = 'retenue'", callId).n;
const isOpen = (c) => c.status === 'ouvert' && !(c.closes_at && Date.parse(c.closes_at) <= Date.now());

// Le droit « call.manage » permet d'ouvrir un appel ; seuls son auteur et les administrateurs le gèrent ensuite,
// et seuls eux et les recruteurs nommés lisent les candidatures (un appel du Conseil reste entre ses membres).
function rights(user, c) {
  if (!user) return { manage: false, review: false, recruiter: false };
  const manage = user.roles.includes('admin') || c.created_by === user.id;
  const recruiter = recruiterIds(c.id).includes(user.id);
  return { manage, review: manage || recruiter, recruiter };
}
// Un brouillon n'est visible que de ceux qui le préparent ; ouverts et clos sont visibles de tous les connectés
const visible = (user, c) => c.status !== 'brouillon' || rights(user, c).review;

function gradeOk(user, c) {
  if (!c.min_grade) return true;
  const grades = getSetting('grades') || [];
  const need = grades.indexOf(c.min_grade);
  return need < 0 || grades.indexOf(user.grade) >= need;
}
function eligibility(user, c, r, { editing = false } = {}) {
  const reasons = [];
  if (!core.isNinja(user)) reasons.push('Il faut un livret validé');
  if (c.status === 'brouillon') reasons.push('Appel pas encore publié');
  else if (c.status === 'clos') reasons.push('Appel clos');
  else if (c.closes_at && Date.parse(c.closes_at) <= Date.now()) reasons.push('La date limite est passée');
  if (!gradeOk(user, c)) reasons.push(`Grade minimum : ${c.min_grade}`);
  if (!editing && c.places && taken(c.id) >= c.places) reasons.push('Toutes les places sont pourvues');
  if (r.recruiter) reasons.push('Tu fais partie des recruteurs de cet appel');
  return { ok: !reasons.length, reasons };
}

function shape(c, user) {
  const r = rights(user, c);
  const mine =
    get(
      'SELECT id, status, message, created_at, updated_at FROM call_applications WHERE call_id = ? AND user_id = ?',
      c.id,
      user.id,
    ) || null;
  const out = {
    ...c,
    conditions: core.parse(c.conditions, []),
    questions: core.parse(c.questions, []),
    recruiters: all(
      `SELECT u.id, u.char_name, u.display_name, u.avatar, u.grade FROM call_recruiters r JOIN users u ON u.id = r.user_id
                     WHERE r.call_id = ? ORDER BY u.char_name`,
      c.id,
    ),
    author: (get('SELECT char_name, display_name FROM users WHERE id = ?', c.created_by) || {}).char_name || null,
    taken: taken(c.id),
    open: isOpen(c),
    mine,
    can_manage: r.manage,
    can_review: r.review,
    eligibility: eligibility(user, c, r, { editing: !!mine && mine.status === 'envoyee' }),
  };
  if (r.review) {
    out.counts = get(
      `SELECT COUNT(*) AS total, COALESCE(SUM(status = 'envoyee'), 0) AS nouvelles,
                      COALESCE(SUM(status IN ('etude', 'entretien')), 0) AS en_cours, COALESCE(SUM(status = 'retenue'), 0) AS retenues
                      FROM call_applications WHERE call_id = ? AND status <> 'retiree'`,
      c.id,
    );
  }
  return out;
}

// Une liste reçue en tableau ou en texte (une ligne par élément)
function lines(v, { max, len, name }) {
  const arr = (Array.isArray(v) ? v : String(v || '').split('\n')).map((x) => String(x ?? '').trim()).filter(Boolean);
  if (arr.length > max) throw new HttpError(400, `${name} : ${max} au maximum`);
  arr.forEach((x) => {
    if (x.length > len) throw new HttpError(400, `${name} : une ligne dépasse ${len} caractères`);
  });
  return arr;
}
function readCall(body, partial) {
  const v = {};
  const has = (k) => !partial || body[k] !== undefined;
  if (has('section')) v.section = str(body.section, { max: 80, required: true, name: 'Section' });
  if (has('title')) v.title = str(body.title, { max: 140, required: true, name: 'Titre' });
  if (has('body')) v.body = str(body.body, { max: 6000, name: 'Annonce' });
  if (has('icon')) v.icon = ICONS.includes(body.icon) ? body.icon : '募';
  if (has('min_grade')) {
    const g = body.min_grade || null;
    if (g && !(getSetting('grades') || []).includes(g)) throw new HttpError(400, 'Grade inconnu');
    v.min_grade = g;
  }
  if (has('conditions'))
    v.conditions = JSON.stringify(lines(body.conditions, { max: 12, len: 200, name: 'Conditions' }));
  if (has('questions')) {
    const q = lines(body.questions, { max: 10, len: 300, name: 'Questions' });
    if (!q.length) throw new HttpError(400, 'Ajoute au moins une question');
    v.questions = JSON.stringify(q);
  }
  if (has('places')) v.places = int(body.places, { min: 1, max: 500, name: 'Places' });
  if (has('closes_at')) v.closes_at = date(body.closes_at, 'Date limite', false);
  return v;
}
function setRecruiters(callId, ids) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter(Number.isInteger))].slice(0, 20);
  const valid = list.filter((id) => get("SELECT 1 AS x FROM users WHERE id = ? AND status = 'actif'", id));
  const before = recruiterIds(callId);
  run('DELETE FROM call_recruiters WHERE call_id = ?', callId);
  for (const id of valid) run('INSERT OR IGNORE INTO call_recruiters(call_id, user_id) VALUES (?, ?)', callId, id);
  return valid.filter((id) => !before.includes(id)); // recruteurs ajoutés
}

// Publication : prévient les ninjas qui remplissent le grade, bandeau flash et salon Discord au choix
function publish(c, actor, opts = {}) {
  const first = !c.published_at;
  run(
    "UPDATE calls SET status = 'ouvert', published_at = COALESCE(published_at, ?), updated_at = datetime('now') WHERE id = ?",
    new Date().toISOString(),
    c.id,
  );
  core.audit(actor, first ? 'appel publié' : 'appel rouvert', c.title, c.section);
  if (!first) return;
  const link = `#/appels/${c.id}`;
  if (opts.notify !== false) {
    const rec = recruiterIds(c.id);
    const users = all(
      "SELECT id, grade FROM users WHERE status = 'actif' AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = users.id)",
    )
      .filter((u) => u.id !== actor.id && !rec.includes(u.id) && gradeOk(u, c))
      .map((u) => u.id);
    core.notify(users, `募 ${c.section} recrute`, c.title, link);
  }
  const summary = (c.body || '').replace(/\s+/g, ' ').trim().slice(0, 400);
  const flash = int(opts.flash_hours, { min: 0, max: 168, name: 'Durée du bandeau' }) || 0;
  if (flash) {
    run(
      'INSERT INTO announcements(title, body, author_id, flash_until, link) VALUES (?,?,?,?,?)',
      c.title,
      summary || `${c.section} ouvre ses candidatures.`,
      actor.id,
      new Date(Date.now() + flash * 3600e3).toISOString(),
      link,
    );
  }
  if (opts.discord) {
    const base = (process.env.BASE_URL || '').replace(/\/$/, '');
    core.discord(null, {
      title: `募 ${c.title}`,
      description: summary || `${c.section} ouvre ses candidatures.`,
      url: base ? `${base}/${link}` : undefined,
      fields: [
        ...(c.min_grade ? [{ name: 'Grade minimum', value: c.min_grade, inline: true }] : []),
        ...(c.places ? [{ name: 'Places', value: String(c.places), inline: true }] : []),
        ...(c.closes_at
          ? [
              {
                name: "Jusqu'au",
                value: new Date(c.closes_at).toLocaleDateString('fr-FR', {
                  day: 'numeric',
                  month: 'long',
                  timeZone: 'Europe/Paris',
                }),
                inline: true,
              },
            ]
          : []),
      ],
      footer: { text: `${c.section} · candidatures sur le site` },
    });
  }
}

// ── Lecture ────────────────────────────────────────────────────────────────
router.get(
  '/calls',
  needAuth,
  h((req, res) => {
    const rows = all(`SELECT * FROM calls ORDER BY CASE status WHEN 'ouvert' THEN 0 WHEN 'brouillon' THEN 1 ELSE 2 END,
                    COALESCE(published_at, created_at) DESC, id DESC`);
    res.json(rows.filter((c) => visible(req.user, c)).map((c) => shape(c, req.user)));
  }),
);

router.get(
  '/calls/:id',
  needAuth,
  h((req, res) => {
    const c = load(req.params.id);
    if (!visible(req.user, c)) throw new HttpError(404, 'Appel introuvable');
    const out = shape(c, req.user);
    if (out.mine)
      out.mine.answers = core.parse(get('SELECT answers FROM call_applications WHERE id = ?', out.mine.id).answers, []);
    if (out.can_review) {
      out.applications = all(
        `SELECT a.id, a.user_id, a.answers, a.status, a.message, a.notes, a.created_at, a.updated_at, d.char_name AS decider,
        u.char_name, u.display_name, u.avatar, u.grade, u.chakra, u.xp, cl.name AS clan, f.name AS family,
        (SELECT GROUP_CONCAT(b.name, ' · ') FROM assignments x JOIN battalions b ON b.id = x.battalion_id WHERE x.user_id = u.id AND x.end_at IS NULL) AS battalions
        FROM call_applications a JOIN users u ON u.id = a.user_id LEFT JOIN users d ON d.id = a.decided_by
        LEFT JOIN clans cl ON cl.id = u.clan_id LEFT JOIN families f ON f.id = u.family_id
        WHERE a.call_id = ?
        ORDER BY CASE a.status WHEN 'envoyee' THEN 0 WHEN 'etude' THEN 1 WHEN 'entretien' THEN 2 WHEN 'retenue' THEN 3 WHEN 'refusee' THEN 4 ELSE 5 END, a.created_at`,
        c.id,
      ).map((a) => ({ ...a, answers: core.parse(a.answers, []), chakra: core.parse(a.chakra, []) }));
    }
    res.json(out);
  }),
);

// ── Gestion de l'appel ─────────────────────────────────────────────────────
router.post(
  '/calls',
  needAuth,
  h((req, res) => {
    if (!core.can(req.user, 'call.manage')) throw new HttpError(403, 'Droits insuffisants');
    const v = readCall(req.body, false);
    const r = run(
      `INSERT INTO calls(section, title, icon, body, min_grade, conditions, questions, places, closes_at, created_by)
                 VALUES (?,?,?,?,?,?,?,?,?,?)`,
      v.section,
      v.title,
      v.icon,
      v.body,
      v.min_grade,
      v.conditions,
      v.questions,
      v.places,
      v.closes_at,
      req.user.id,
    );
    const added = setRecruiters(r.id, req.body.recruiter_ids);
    core.audit(req.user, 'appel créé', v.title, v.section);
    if (req.body.publish) publish(load(r.id), req.user, req.body);
    core.notify(
      added.filter((id) => id !== req.user.id),
      `Tu recrutes pour ${v.section}`,
      v.title,
      `#/appels/${r.id}`,
    );
    res.status(201).json({ id: r.id });
  }),
);

router.patch(
  '/calls/:id',
  needAuth,
  h((req, res) => {
    const c = load(req.params.id);
    if (!rights(req.user, c).manage) throw new HttpError(403, 'Droits insuffisants');
    const v = readCall(req.body, true);
    const keys = Object.keys(v);
    if (keys.length)
      run(
        `UPDATE calls SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`,
        ...keys.map((k) => v[k]),
        c.id,
      );
    if (req.body.recruiter_ids !== undefined) {
      const added = setRecruiters(c.id, req.body.recruiter_ids);
      core.notify(
        added.filter((id) => id !== req.user.id),
        `Tu recrutes pour ${v.section || c.section}`,
        v.title || c.title,
        `#/appels/${c.id}`,
      );
    }
    if (req.body.status !== undefined) {
      const st = oneOf(req.body.status, CALL_STATUS, 'Statut');
      if (st === 'ouvert' && c.status !== 'ouvert') publish(load(c.id), req.user, req.body);
      else if (st !== c.status) {
        if (st === 'brouillon' && c.published_at)
          throw new HttpError(400, 'Un appel déjà publié ne redevient pas un brouillon');
        run("UPDATE calls SET status = ?, updated_at = datetime('now') WHERE id = ?", st, c.id);
        core.audit(req.user, st === 'clos' ? 'appel clos' : 'appel modifié', c.title, c.section);
      }
    }
    res.json({ ok: true });
  }),
);

router.delete(
  '/calls/:id',
  needAuth,
  h((req, res) => {
    const c = load(req.params.id);
    if (!rights(req.user, c).manage) throw new HttpError(403, 'Droits insuffisants');
    run('DELETE FROM calls WHERE id = ?', c.id);
    run('DELETE FROM announcements WHERE link = ?', `#/appels/${c.id}`);
    core.audit(req.user, 'appel supprimé', c.title, c.section);
    res.json({ ok: true });
  }),
);

// ── Candidature ────────────────────────────────────────────────────────────
router.post(
  '/calls/:id/apply',
  needAuth,
  h((req, res) => {
    const c = load(req.params.id);
    if (!visible(req.user, c)) throw new HttpError(404, 'Appel introuvable');
    const existing = get('SELECT * FROM call_applications WHERE call_id = ? AND user_id = ?', c.id, req.user.id);
    if (existing && !['envoyee', 'retiree'].includes(existing.status))
      throw new HttpError(400, 'Ta candidature est déjà entre les mains des recruteurs : elle ne se modifie plus');
    const el = eligibility(req.user, c, rights(req.user, c), { editing: !!existing && existing.status === 'envoyee' });
    if (!el.ok) throw new HttpError(403, el.reasons.join(' · '));
    const questions = core.parse(c.questions, []);
    const given = Array.isArray(req.body.answers) ? req.body.answers : [];
    const answers = questions.map((q, i) => str(given[i], { max: 4000, required: true, name: `« ${q} »` }));
    let id;
    if (existing) {
      run(
        "UPDATE call_applications SET answers = ?, status = 'envoyee', message = NULL, decided_by = NULL, updated_at = datetime('now') WHERE id = ?",
        JSON.stringify(answers),
        existing.id,
      );
      id = existing.id;
    } else
      id = run(
        'INSERT INTO call_applications(call_id, user_id, answers) VALUES (?,?,?)',
        c.id,
        req.user.id,
        JSON.stringify(answers),
      ).id;
    if (!existing || existing.status === 'retiree') {
      const rec = recruiterIds(c.id);
      core.notify(
        rec.length ? rec : [c.created_by],
        `Nouvelle candidature : ${who(req.user)}`,
        `${c.section} · ${c.title}`,
        `#/appels/${c.id}`,
      );
      core.audit(req.user, 'candidature envoyée', c.title, c.section);
    }
    res.status(existing ? 200 : 201).json({ id });
  }),
);

router.post(
  '/calls/:id/withdraw',
  needAuth,
  h((req, res) => {
    const a = get(
      'SELECT * FROM call_applications WHERE call_id = ? AND user_id = ?',
      Number(req.params.id),
      req.user.id,
    );
    if (!a || !['envoyee', 'etude', 'entretien'].includes(a.status))
      throw new HttpError(400, 'Aucune candidature à retirer');
    run("UPDATE call_applications SET status = 'retiree', updated_at = datetime('now') WHERE id = ?", a.id);
    res.json({ ok: true });
  }),
);

// ── Étude et décision (recruteurs) ─────────────────────────────────────────
const NEWS = {
  etude: "ta candidature est à l'étude",
  entretien: 'les recruteurs te proposent un entretien',
  retenue: 'ta candidature est retenue',
  refusee: "ta candidature n'est pas retenue",
};
router.patch(
  '/calls/:id/applications/:appId',
  needAuth,
  h((req, res) => {
    const c = load(req.params.id);
    if (!rights(req.user, c).review) throw new HttpError(403, 'Réservé aux recruteurs de cet appel');
    const a = get('SELECT * FROM call_applications WHERE id = ? AND call_id = ?', Number(req.params.appId), c.id);
    if (!a) throw new HttpError(404, 'Candidature introuvable');
    const sets = [];
    const p = [];
    if (req.body.notes !== undefined) {
      sets.push('notes = ?');
      p.push(str(req.body.notes, { max: 4000, name: 'Notes' }));
    }
    let st = null;
    let message = null;
    if (req.body.status !== undefined) {
      if (a.status === 'retiree') throw new HttpError(400, 'Le candidat a retiré sa candidature');
      st = oneOf(req.body.status, REVIEW_STATUS, 'Statut');
      message = str(req.body.message, { max: 1000, name: 'Message' });
      if (st === 'refusee' && !message)
        throw new HttpError(400, 'Le motif est obligatoire pour ne pas retenir une candidature');
      if (st === 'retenue' && a.status !== 'retenue' && c.places && taken(c.id) >= c.places)
        throw new HttpError(400, 'Toutes les places sont déjà pourvues');
      sets.push('status = ?', 'message = ?', 'decided_by = ?');
      p.push(st, message, req.user.id);
    }
    if (!sets.length) return res.json({ ok: true });
    run(`UPDATE call_applications SET ${sets.join(', ')}, updated_at = datetime('now') WHERE id = ?`, ...p, a.id);
    if (st && (st !== a.status || message)) {
      core.notify([a.user_id], `${c.section} : ${NEWS[st]}`, message || c.title, `#/appels/${c.id}`);
      if (st === 'retenue' || st === 'refusee') {
        const u = get('SELECT char_name, display_name FROM users WHERE id = ?', a.user_id);
        core.audit(req.user, st === 'retenue' ? 'candidature retenue' : 'candidature non retenue', who(u), c.title);
      }
    }
    res.json({ ok: true });
  }),
);

// Pour le menu : candidatures à lire dans les appels que l'on gère ou où l'on recrute
function toRead(user) {
  if (!user) return 0;
  return get(
    `SELECT COUNT(*) AS n FROM call_applications a JOIN calls c ON c.id = a.call_id WHERE a.status = 'envoyee'
              AND (? OR c.created_by = ? OR EXISTS (SELECT 1 FROM call_recruiters r WHERE r.call_id = c.id AND r.user_id = ?))`,
    user.roles.includes('admin') ? 1 : 0,
    user.id,
    user.id,
  ).n;
}

// Pour l'accueil : les appels ouverts (titre, section, échéance)
function openCalls() {
  return all(
    "SELECT id, section, title, icon, min_grade, places, closes_at FROM calls WHERE status = 'ouvert' ORDER BY published_at DESC LIMIT 6",
  ).filter((c) => !(c.closes_at && Date.parse(c.closes_at) <= Date.now()));
}

module.exports = router;
module.exports.openCalls = openCalls;
module.exports.toRead = toRead;
module.exports.ICONS = ICONS;
