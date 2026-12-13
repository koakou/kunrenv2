// Maîtrises de nature et pouvoirs supplémentaires.
//
//  - Maîtrise : un ninja est reconnu maître d'une de ses natures de chakra (Katon, Raiton…).
//    Elle lui donne une technique supplémentaire, notée sur son livret.
//  - Pouvoir supplémentaire : capacité rare accordée par le staff (invocation de l'aigle, Hiraishin,
//    maître du Genjutsu…). La liste se gère dans Administration › Pouvoirs.
//
// Accorder ou retirer demande le droit « power.grant ». Le ninja est prévenu (site, téléphone, Discord)
// et l'événement apparaît dans les nouvelles du village.
const router = require('express').Router();
const { all, get, run, getSetting } = require('../db');
const core = require('../core');
const { h, needAuth, needPerm, str, int, HttpError } = require('../http');

const nameOf = (u) => u.char_name || u.display_name;

function loadTarget(id) {
  const u = core.loadUser(Number(id));
  if (!u) throw new HttpError(404, 'Ninja introuvable');
  return u;
}

// ── Lecture ─────────────────────────────────────────────────────────────────

/** Maîtrises et pouvoirs d'un ninja, pour son livret. */
function ofUser(userId) {
  return {
    masteries: all(
      `SELECT m.nature, m.technique, m.at, g.char_name AS granted_by FROM user_masteries m
                    LEFT JOIN users g ON g.id = m.granted_by WHERE m.user_id = ? ORDER BY m.at`,
      userId,
    ),
    powers: all(
      `SELECT p.id, p.name, p.kind, p.description, p.color, up.note, up.at FROM user_powers up
                 JOIN powers p ON p.id = up.power_id WHERE up.user_id = ? ORDER BY p.position, p.name`,
      userId,
    ),
  };
}

/** Liste des pouvoirs, avec le nombre de détenteurs. */
function listPowers({ withInactive = false } = {}) {
  return all(`SELECT p.*, (SELECT COUNT(*) FROM user_powers up WHERE up.power_id = p.id) AS holders
              FROM powers p ${withInactive ? '' : 'WHERE p.active = 1'} ORDER BY p.position, p.name`);
}

router.get(
  '/powers',
  needAuth,
  h((req, res) => {
    res.json(listPowers({ withInactive: core.can(req.user, 'admin.site') }));
  }),
);

// Détenteurs d'un pouvoir ou maîtres d'une nature (registre)
router.get(
  '/powers/:id/holders',
  needAuth,
  h((req, res) => {
    if (!core.can(req.user, 'battalion.view_full')) throw new HttpError(403, 'Accès ninja requis');
    res.json(
      all(
        `SELECT u.id, u.char_name, u.display_name, u.avatar, u.grade, up.at FROM user_powers up JOIN users u ON u.id = up.user_id
                WHERE up.power_id = ? ORDER BY u.char_name COLLATE NOCASE`,
        Number(req.params.id),
      ),
    );
  }),
);

// ── Maîtrises de nature ─────────────────────────────────────────────────────

/**
 * Reconnaît un ninja maître d'une nature. Utilisé par le staff et par la validation d'une épreuve de maîtrise.
 * @returns {boolean} vrai si la maîtrise est nouvelle
 */
function grantMastery(userId, nature, { technique = null, actor = null, source = null } = {}) {
  const u = core.loadUser(userId);
  if (!u) return false;
  if (!u.chakra.includes(nature)) throw new HttpError(400, `${nameOf(u)} n'a pas la nature ${nature}`);
  const existed = get('SELECT 1 AS x FROM user_masteries WHERE user_id = ? AND nature = ?', userId, nature);
  run(
    `INSERT INTO user_masteries(user_id, nature, technique, granted_by) VALUES (?,?,?,?)
       ON CONFLICT(user_id, nature) DO UPDATE SET technique = COALESCE(excluded.technique, technique)`,
    userId,
    nature,
    technique,
    actor ? actor.id : null,
  );
  if (existed) return false;
  core.notify(
    userId,
    `Maîtrise ${nature} reconnue`,
    `Tu es désormais maître de la nature ${nature}${technique ? ` : nouvelle technique, ${technique}` : ' : tu gagnes une technique supplémentaire'}.`,
    '#/fiche',
  );
  core.audit(actor, 'maîtrise accordée', nameOf(u), `${nature}${source ? ` (${source})` : ''}`);
  return true;
}

router.post(
  '/users/:id/masteries',
  needPerm('power.grant'),
  h((req, res) => {
    const u = loadTarget(req.params.id);
    const nature = String(req.body.nature || '');
    if (!(getSetting('chakraNatures') || []).includes(nature)) throw new HttpError(400, 'Nature inconnue');
    const technique = str(req.body.technique, { max: 120 });
    const created = grantMastery(u.id, nature, { technique, actor: req.user });
    if (!created && technique) core.audit(req.user, 'maîtrise modifiée', nameOf(u), `${nature} : ${technique}`);
    res.json({ ok: true, created, ...ofUser(u.id) });
  }),
);

router.delete(
  '/users/:id/masteries/:nature',
  needPerm('power.grant'),
  h((req, res) => {
    const u = loadTarget(req.params.id);
    const r = run('DELETE FROM user_masteries WHERE user_id = ? AND nature = ?', u.id, req.params.nature);
    if (r.changes) core.audit(req.user, 'maîtrise retirée', nameOf(u), req.params.nature);
    res.json({ ok: true, ...ofUser(u.id) });
  }),
);

// ── Pouvoirs supplémentaires accordés à un ninja ───────────────────────────

function grantPower(userId, powerId, { note = null, actor = null, source = null, force = false } = {}) {
  const u = core.loadUser(userId);
  const p = get('SELECT * FROM powers WHERE id = ?', powerId);
  if (!u || !p) throw new HttpError(404, 'Ninja ou pouvoir introuvable');
  if (!force && p.req_chakra && !u.chakra.includes(p.req_chakra))
    throw new HttpError(400, `${p.name} demande la nature ${p.req_chakra}`);
  if (!force && p.req_grade) {
    const g = getSetting('grades') || [];
    if (g.indexOf(u.grade) < g.indexOf(p.req_grade))
      throw new HttpError(400, `${p.name} demande le grade ${p.req_grade}`);
  }
  if (get('SELECT 1 AS x FROM user_powers WHERE user_id = ? AND power_id = ?', userId, powerId)) return false;
  run(
    'INSERT INTO user_powers(user_id, power_id, note, granted_by) VALUES (?,?,?,?)',
    userId,
    powerId,
    note,
    actor ? actor.id : null,
  );
  core.notify(
    userId,
    `Nouveau pouvoir : ${p.name}`,
    note || p.description || 'Un pouvoir supplémentaire est ajouté à ton livret.',
    '#/fiche',
  );
  core.audit(actor, 'pouvoir accordé', nameOf(u), `${p.name}${source ? ` (${source})` : ''}`);
  return true;
}

router.post(
  '/users/:id/powers',
  needPerm('power.grant'),
  h((req, res) => {
    const u = loadTarget(req.params.id);
    const powerId = int(req.body.power_id, { min: 1, required: true, name: 'Pouvoir' });
    const created = grantPower(u.id, powerId, {
      note: str(req.body.note, { max: 300 }),
      actor: req.user,
      force: !!req.body.force,
    });
    res.json({ ok: true, created, ...ofUser(u.id) });
  }),
);

router.delete(
  '/users/:id/powers/:pid',
  needPerm('power.grant'),
  h((req, res) => {
    const u = loadTarget(req.params.id);
    const p = get('SELECT name FROM powers WHERE id = ?', Number(req.params.pid));
    const r = run('DELETE FROM user_powers WHERE user_id = ? AND power_id = ?', u.id, Number(req.params.pid));
    if (r.changes) core.audit(req.user, 'pouvoir retiré', nameOf(u), p && p.name);
    res.json({ ok: true, ...ofUser(u.id) });
  }),
);

// ── Administration de la liste des pouvoirs ─────────────────────────────────

function readPower(body, partial) {
  const f = {};
  const s = (k, o) => {
    if (!partial || k in body) f[k] = str(body[k], o);
  };
  s('name', { max: 60, required: !partial, name: 'Nom' });
  s('kind', { max: 40 });
  s('description', { max: 1000 });
  if (!partial || 'color' in body) f.color = /^#[0-9a-f]{6}$/i.test(body.color || '') ? body.color : null;
  if (!partial || 'req_chakra' in body) {
    f.req_chakra = body.req_chakra || null;
    if (f.req_chakra && !getSetting('chakraNatures').includes(f.req_chakra))
      throw new HttpError(400, 'Nature inconnue');
  }
  if (!partial || 'req_grade' in body) {
    f.req_grade = body.req_grade || null;
    if (f.req_grade && !getSetting('grades').includes(f.req_grade)) throw new HttpError(400, 'Grade inconnu');
  }
  if ('active' in body) f.active = body.active ? 1 : 0;
  return f;
}

router.post(
  '/admin/powers',
  needPerm('admin.site'),
  h((req, res) => {
    const f = readPower(req.body, false);
    if (get('SELECT 1 AS x FROM powers WHERE name = ?', f.name)) throw new HttpError(409, `« ${f.name} » existe déjà`);
    f.position = (get('SELECT MAX(position) AS m FROM powers').m ?? -1) + 1;
    const keys = Object.keys(f);
    const r = run(
      `INSERT INTO powers(${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`,
      ...keys.map((k) => f[k]),
    );
    core.audit(req.user, 'pouvoir créé', f.name);
    res.status(201).json({ id: r.id, list: listPowers({ withInactive: true }) });
  }),
);

router.put(
  '/admin/powers/:id',
  needPerm('admin.site'),
  h((req, res) => {
    const p = get('SELECT * FROM powers WHERE id = ?', Number(req.params.id));
    if (!p) throw new HttpError(404, 'Pouvoir introuvable');
    const f = readPower(req.body, true);
    if (f.name && f.name !== p.name && get('SELECT 1 AS x FROM powers WHERE name = ?', f.name))
      throw new HttpError(409, `« ${f.name} » existe déjà`);
    const keys = Object.keys(f);
    if (keys.length)
      run(`UPDATE powers SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => f[k]), p.id);
    core.audit(req.user, 'pouvoir modifié', f.name || p.name);
    res.json({ ok: true, list: listPowers({ withInactive: true }) });
  }),
);

router.put(
  '/admin/powers-order',
  needPerm('admin.site'),
  h((req, res) => {
    (req.body.ids || []).map(Number).forEach((id, i) => run('UPDATE powers SET position = ? WHERE id = ?', i, id));
    res.json({ ok: true, list: listPowers({ withInactive: true }) });
  }),
);

router.delete(
  '/admin/powers/:id',
  needPerm('admin.site'),
  h((req, res) => {
    const p = get('SELECT * FROM powers WHERE id = ?', Number(req.params.id));
    if (!p) throw new HttpError(404, 'Pouvoir introuvable');
    const holders = get('SELECT COUNT(*) AS n FROM user_powers WHERE power_id = ?', p.id).n;
    if (holders && !req.body.confirm)
      throw new HttpError(
        409,
        `${holders} ninja(s) détiennent ce pouvoir : désactive-le plutôt, ou confirme la suppression`,
      );
    run('DELETE FROM powers WHERE id = ?', p.id);
    core.audit(req.user, 'pouvoir supprimé', p.name, holders ? `${holders} détenteur(s)` : null);
    res.json({ ok: true, list: listPowers({ withInactive: true }) });
  }),
);

module.exports = router;
module.exports.ofUser = ofUser;
module.exports.grantMastery = grantMastery;
module.exports.grantPower = grantPower;
module.exports.listPowers = listPowers;
