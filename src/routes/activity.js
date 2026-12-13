// Captures et implication.
//
//  - Captures : chaque drapeau pris en capture de drapeau, chaque cible ramenée en opération est noté au nom
//    du ninja (droit « capture.record »). Une capture rapporte des points de mérite (réglage captureXp) et
//    compte au tableau d'honneur (vue Captures) et sur le livret.
//  - Implication : tableau de suivi pour l'encadrement (droit « involvement.view ») : présences aux cours,
//    absences, opérations, captures, activité dans les espaces et messages sur une période, avec un score et
//    un niveau (très actif → inactif) pour repérer d'un coup d'œil qui s'investit et qui décroche.
const router = require('express').Router();
const { all, get, run, tx, getSetting } = require('../db');
const core = require('../core');
const { h, needAuth, needNinja, needPerm, str, int, oneOf, HttpError } = require('../http');

const KINDS = ['drapeau', 'cible', 'autre'];
const KIND_LABEL = { drapeau: 'Drapeau', cible: 'Cible capturée', autre: 'Autre capture' };
const since = (days) =>
  days ? new Date(Date.now() - days * 864e5).toISOString().slice(0, 19).replace('T', ' ') : '0000';
const sinceIso = (days) => (days ? new Date(Date.now() - days * 864e5).toISOString() : '0000');
const periodOf = (q) => (q === 'tout' ? 0 : [7, 30, 90].includes(Number(q)) ? Number(q) : 30);

/** Nombre de captures d'un ninja, par type (pour le livret). */
function countsOf(userId) {
  const out = { drapeau: 0, cible: 0, autre: 0, total: 0 };
  for (const r of all('SELECT kind, COUNT(*) AS n FROM captures WHERE user_id = ? GROUP BY kind', userId)) {
    out[r.kind] = r.n;
    out.total += r.n;
  }
  return out;
}

// ── Captures ───────────────────────────────────────────────────────────────
router.get(
  '/captures',
  needNinja,
  h((req, res) => {
    const where = ['1 = 1'];
    const args = [];
    if (req.query.user) where.push('c.user_id = ?') && args.push(Number(req.query.user));
    if (KINDS.includes(req.query.kind)) where.push('c.kind = ?') && args.push(req.query.kind);
    res.json({
      kinds: KIND_LABEL,
      can_record: core.can(req.user, 'capture.record'),
      list: all(
        `SELECT c.*, u.char_name, u.display_name, u.avatar, o.name AS operation, s.name AS squad, r.char_name AS recorder
         FROM captures c JOIN users u ON u.id = c.user_id LEFT JOIN operations o ON o.id = c.operation_id
         LEFT JOIN squads s ON s.id = c.squad_id LEFT JOIN users r ON r.id = c.recorded_by
         WHERE ${where.join(' AND ')} ORDER BY c.at DESC, c.id DESC LIMIT 100`,
        ...args,
      ),
    });
  }),
);

/** Classement des captures sur une période (vue « Captures » du tableau d'honneur). */
router.get(
  '/captures/board',
  needNinja,
  h((req, res) => {
    const days = periodOf(req.query.periode);
    res.json({
      days,
      rows: all(
        `SELECT u.id, u.char_name, u.display_name, u.avatar, u.grade,
          SUM(c.kind = 'drapeau') AS drapeau, SUM(c.kind = 'cible') AS cible, SUM(c.kind = 'autre') AS autre, COUNT(*) AS total
         FROM captures c JOIN users u ON u.id = c.user_id
         WHERE c.at >= ? AND u.hide_ranking = 0 GROUP BY u.id ORDER BY total DESC, drapeau DESC LIMIT 50`,
        since(days),
      ),
    });
  }),
);

router.post(
  '/captures',
  needPerm('capture.record'),
  h((req, res) => {
    const ids = [
      ...new Set((Array.isArray(req.body.user_ids) ? req.body.user_ids : [req.body.user_id]).map(Number)),
    ].filter(Boolean);
    if (!ids.length) throw new HttpError(400, 'Choisis au moins un ninja');
    if (ids.length > 40) throw new HttpError(400, '40 ninjas au plus à la fois');
    const kind = oneOf(req.body.kind || 'drapeau', KINDS, 'Type de capture');
    const count = int(req.body.count, { min: 1, max: 20 }) || 1;
    const opId = int(req.body.operation_id) || null;
    const squadId = int(req.body.squad_id) || null;
    if (opId && !get('SELECT 1 AS x FROM operations WHERE id = ?', opId))
      throw new HttpError(404, 'Opération introuvable');
    if (squadId && !get('SELECT 1 AS x FROM squads WHERE id = ?', squadId))
      throw new HttpError(404, 'Escouade introuvable');
    const note = str(req.body.note, { max: 300 });
    const xp = Number(getSetting('captureXp') ?? 10) || 0;
    const users = ids.map((id) => get('SELECT id, char_name, display_name FROM users WHERE id = ?', id));
    if (users.some((u) => !u)) throw new HttpError(404, 'Ninja introuvable');
    tx(() => {
      for (const u of users)
        for (let i = 0; i < count; i++) {
          run(
            'INSERT INTO captures(user_id, kind, operation_id, squad_id, note, xp, recorded_by) VALUES (?,?,?,?,?,?,?)',
            u.id,
            kind,
            opId,
            squadId,
            note,
            xp,
            req.user.id,
          );
          if (xp) core.addXp(u.id, xp, null, null);
        }
    });
    for (const u of users)
      core.notify(
        u.id,
        count > 1 ? `${count} captures enregistrées` : `Capture enregistrée : ${KIND_LABEL[kind].toLowerCase()}`,
        `${note ? note + ' · ' : ''}${xp ? `+${xp * count} points de mérite` : ''}`,
        `#/ninjas/${u.id}`,
      );
    core.audit(req.user, 'captures', ids.map((i) => `#${i}`).join(' '), `${count} × ${kind}`);
    res.status(201).json({ ok: true, created: ids.length * count });
  }),
);

router.delete(
  '/captures/:id',
  needPerm('capture.record'),
  h((req, res) => {
    const c = get('SELECT * FROM captures WHERE id = ?', Number(req.params.id));
    if (!c) throw new HttpError(404, 'Capture introuvable');
    run('DELETE FROM captures WHERE id = ?', c.id);
    if (c.xp) core.addXp(c.user_id, -c.xp, null, null);
    core.audit(req.user, 'capture retirée', `#${c.user_id}`, c.kind);
    res.json({ ok: true });
  }),
);

// ── Implication ────────────────────────────────────────────────────────────
const LEVELS = [
  [40, 'tres_actif', 'Très actif'],
  [15, 'actif', 'Actif'],
  [5, 'peu_actif', 'Peu actif'],
  [0, 'inactif', 'Inactif'],
];
/** Score d'implication : une présence vaut 3, une opération 4, une capture 2, un rapport 1, 10 messages 1. */
const score = (r) =>
  r.presences * 3 + r.operations * 4 + r.captures * 2 + r.reports + Math.floor(r.messages / 10) - r.absences * 2;

router.get(
  '/involvement',
  needAuth,
  h((req, res) => {
    if (!core.can(req.user, 'involvement.view')) throw new HttpError(403, 'Droits insuffisants');
    const days = periodOf(req.query.periode);
    const s = since(days);
    const si = sinceIso(days);
    const batId = int(req.query.bataillon) || null;
    const rows = all(
      `SELECT u.id, u.char_name, u.display_name, u.avatar, u.grade, u.last_seen_at, u.xp,
        (SELECT GROUP_CONCAT(b.name, ' · ') FROM assignments a JOIN battalions b ON b.id = a.battalion_id WHERE a.user_id = u.id AND a.end_at IS NULL) AS battalions,
        (SELECT COUNT(*) FROM registrations r JOIN events e ON e.id = r.event_id WHERE r.user_id = u.id AND r.presence = 'present' AND e.starts_at >= ?) AS presences,
        (SELECT COUNT(*) FROM registrations r JOIN events e ON e.id = r.event_id WHERE r.user_id = u.id AND r.presence = 'absent' AND e.starts_at >= ?) AS absences,
        (SELECT COUNT(*) FROM operation_members m JOIN operations o ON o.id = m.operation_id WHERE m.user_id = u.id AND m.response = 'present' AND COALESCE(o.starts_at, o.created_at) >= ?) AS operations,
        (SELECT COUNT(*) FROM captures c WHERE c.user_id = u.id AND c.at >= ?) AS captures,
        (SELECT COUNT(*) FROM pole_activity p WHERE p.user_id = u.id AND p.at >= ?) AS reports,
        (SELECT COUNT(*) FROM messages m WHERE m.user_id = u.id AND m.at >= ?) AS messages
       FROM users u
       WHERE u.status = 'actif' AND u.hide_ranking = 0 AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id)
         ${batId ? 'AND EXISTS (SELECT 1 FROM assignments a WHERE a.user_id = u.id AND a.battalion_id = ? AND a.end_at IS NULL)' : ''}
       ORDER BY u.char_name`,
      si,
      si,
      si,
      s,
      s,
      s,
      ...(batId ? [batId] : []),
    ).map((r) => {
      const sc = score(r);
      const [, level, label] = LEVELS.find(([min]) => sc >= min) || LEVELS[LEVELS.length - 1];
      return { ...r, score: sc, level: sc <= 0 ? 'inactif' : level, level_label: sc <= 0 ? 'Inactif' : label };
    });
    rows.sort((a, b) => b.score - a.score);
    const by = (l) => rows.filter((r) => r.level === l).length;
    res.json({
      days,
      rows,
      summary: { tres_actif: by('tres_actif'), actif: by('actif'), peu_actif: by('peu_actif'), inactif: by('inactif') },
      levels: LEVELS.map(([min, key, label]) => ({ min, key, label })),
    });
  }),
);

module.exports = router;
module.exports.countsOf = countsOf;
