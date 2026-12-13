// Conseil stratégique : l'espace où le Conseil se réunit, décide et donne ses ordres.
//
//  - Membres : président, conseillers, observateurs (rang réglable).
//  - Ordres de mission : le Conseil adresse un ordre à des bataillons, à des ninjas nommés ou à tout le corps
//    des instructeurs. Les destinataires accusent réception, le passent en cours, rendent compte.
//    Un ordre peut donner naissance à une opération (mobilisation des bataillons visés) ou à une séance.
//  - Réunions : ordre du jour, présences, compte rendu.
//  - Propositions : chaque conseiller vote pour, contre ou s'abstient ; la présidence clôt le vote.
//
// Qui voit quoi :
//  - le Conseil (membres et droit « council.access ») voit tout ;
//  - les responsables d'un ordre (ninjas nommés, chefs des bataillons visés, instructeurs si l'ordre leur est
//    adressé) le voient, l'accusent et en rendent compte ;
//  - les simples membres d'un bataillon visé voient l'ordre, sauf s'il est confidentiel.
const router = require('express').Router();
const { all, get, run, tx, getSetting } = require('../db');
const core = require('../core');
const lists = require('../lists');
const { h, needAuth, str, int, oneOf, date, HttpError } = require('../http');

const RANKS = ['president', 'conseiller', 'observateur'];
const PRIORITIES = ['basse', 'normale', 'haute', 'critique'];
const ORDER_STATUS = ['brouillon', 'emis', 'accuse', 'en_cours', 'accompli', 'echec', 'annule'];
const OPEN_STATUS = ['emis', 'accuse', 'en_cours'];
const CLOSED_STATUS = ['accompli', 'echec', 'annule'];
const VOTES = ['pour', 'contre', 'abstention'];

const nameOf = (u) => (u ? u.char_name || u.display_name : 'système');

// ── Accès ───────────────────────────────────────────────────────────────────

/** Droits de l'utilisateur dans le Conseil, ou null s'il n'y entre pas. */
function access(user) {
  if (!user || user.status !== 'actif') return null;
  const m = get('SELECT rank, title FROM council_members WHERE user_id = ?', user.id) || null;
  const manage = core.can(user, 'council.manage') || (m && m.rank === 'president');
  const order = manage || core.can(user, 'council.order') || (m && m.rank === 'conseiller');
  const read = order || !!m || core.can(user, 'council.access');
  if (!read) return null;
  return {
    rank: m ? m.rank : null,
    title: m ? m.title : null,
    member: !!m,
    vote: !!m && m.rank !== 'observateur',
    order: !!order,
    manage: !!manage,
  };
}
function needCouncil(level = 'read') {
  return (req, res, next) => {
    const a = access(req.user);
    if (!req.user) return res.status(401).json({ error: 'Connexion requise' });
    if (!a || (level !== 'read' && !a[level])) return res.status(403).json({ error: 'Réservé au Conseil stratégique' });
    req.council = a;
    return next();
  };
}
const councilMembers = () => all('SELECT user_id FROM council_members').map((r) => r.user_id);

// ── Destinataires d'un ordre ────────────────────────────────────────────────

function targets(orderId) {
  return {
    battalions: all(
      `SELECT b.id, b.name, b.color, b.sigle, b.chief_id, u.char_name AS chief FROM council_order_battalions ob
                     JOIN battalions b ON b.id = ob.battalion_id LEFT JOIN users u ON u.id = b.chief_id WHERE ob.order_id = ? ORDER BY b.name`,
      orderId,
    ),
    people: all(
      `SELECT u.id, u.char_name, u.display_name, u.avatar, u.grade FROM council_order_people p JOIN users u ON u.id = p.user_id
                 WHERE p.order_id = ? ORDER BY u.char_name COLLATE NOCASE`,
      orderId,
    ),
  };
}
/** Ceux qui répondent de l'ordre : ninjas nommés, chefs des bataillons visés, instructeurs si l'ordre leur est adressé. */
function responsibleIds(o) {
  const ids = new Set(all('SELECT user_id FROM council_order_people WHERE order_id = ?', o.id).map((r) => r.user_id));
  for (const b of all(
    'SELECT b.chief_id FROM council_order_battalions ob JOIN battalions b ON b.id = ob.battalion_id WHERE ob.order_id = ?',
    o.id,
  ))
    if (b.chief_id) ids.add(b.chief_id);
  if (o.to_instructors)
    for (const r of all("SELECT user_id FROM user_roles WHERE role = 'instructeur'")) ids.add(r.user_id);
  return [...ids];
}
/** Membres des bataillons visés (informés de l'ordre s'il n'est pas confidentiel). */
function informedIds(o) {
  if (o.confidential) return [];
  return [
    ...new Set(
      all(
        `SELECT a.user_id FROM assignments a JOIN council_order_battalions ob ON ob.battalion_id = a.battalion_id
                          WHERE ob.order_id = ? AND a.end_at IS NULL`,
        o.id,
      ).map((r) => r.user_id),
    ),
  ];
}
/** Rôle de l'utilisateur vis-à-vis d'un ordre : 'council' | 'responsible' | 'informed' | null. */
function relation(user, o) {
  const a = access(user);
  if (a) return 'council';
  if (o.status === 'brouillon') return null;
  if (responsibleIds(o).includes(user.id)) return 'responsible';
  if (informedIds(o).includes(user.id)) return 'informed';
  return null;
}

/** Nombre d'ordres en attente d'un accusé de réception de l'utilisateur (pastille du menu). */
function pendingOrders(user) {
  if (!user) return 0;
  const open = all("SELECT * FROM council_orders WHERE status = 'emis'");
  return open.filter((o) => responsibleIds(o).includes(user.id)).length;
}

// ── Ordres : lecture ────────────────────────────────────────────────────────

const ORDER_COLS = `o.*, i.char_name AS issuer, op.name AS operation_name, op.status AS operation_status, e.title AS event_title, e.starts_at AS event_starts_at`;
const ORDER_FROM = `council_orders o LEFT JOIN users i ON i.id = o.issued_by LEFT JOIN operations op ON op.id = o.operation_id LEFT JOIN events e ON e.id = o.event_id`;

function summary(o, user) {
  const t = targets(o.id);
  return {
    ...o,
    ...t,
    relation: relation(user, o),
    overdue: !!(o.deadline && OPEN_STATUS.includes(o.status) && o.deadline < new Date().toISOString()),
    last:
      get(
        'SELECT l.kind, l.text, l.at, u.char_name AS author FROM council_order_log l LEFT JOIN users u ON u.id = l.user_id WHERE l.order_id = ? ORDER BY l.id DESC LIMIT 1',
        o.id,
      ) || null,
  };
}

/** Ordres visibles par l'utilisateur. scope : 'all' (Conseil) | 'mine' (dont il répond ou qu'il voit par son bataillon). */
function visibleOrders(user, { scope = 'mine', status = null, battalionId = null } = {}) {
  const rows = all(`SELECT ${ORDER_COLS} FROM ${ORDER_FROM}
                    ORDER BY CASE o.status WHEN 'emis' THEN 0 WHEN 'accuse' THEN 1 WHEN 'en_cours' THEN 2 WHEN 'brouillon' THEN 3 ELSE 4 END,
                    CASE o.priority WHEN 'critique' THEN 0 WHEN 'haute' THEN 1 WHEN 'normale' THEN 2 ELSE 3 END, o.deadline IS NULL, o.deadline, o.id DESC`);
  return rows
    .filter(
      (o) =>
        !status ||
        (status === 'ouverts'
          ? OPEN_STATUS.includes(o.status)
          : status === 'clos'
            ? CLOSED_STATUS.includes(o.status)
            : o.status === status),
    )
    .filter(
      (o) =>
        !battalionId ||
        get('SELECT 1 AS x FROM council_order_battalions WHERE order_id = ? AND battalion_id = ?', o.id, battalionId),
    )
    .map((o) => summary(o, user))
    .filter((o) =>
      scope === 'all'
        ? o.relation === 'council'
        : o.relation && (o.relation !== 'council' || responsibleIds(o).includes(user.id)),
    );
}

function loadOrder(req) {
  const o = get(`SELECT ${ORDER_COLS} FROM ${ORDER_FROM} WHERE o.id = ?`, Number(req.params.id));
  if (!o) throw new HttpError(404, 'Ordre introuvable');
  const rel = relation(req.user, o);
  if (!rel) throw new HttpError(404, 'Ordre introuvable');
  return { o, rel };
}

function log(orderId, user, kind, text) {
  run(
    'INSERT INTO council_order_log(order_id, user_id, kind, text) VALUES (?,?,?,?)',
    orderId,
    user ? user.id : null,
    kind,
    text,
  );
  run("UPDATE council_orders SET updated_at = datetime('now') WHERE id = ?", orderId);
}

// ── Vue d'ensemble ──────────────────────────────────────────────────────────

router.get(
  '/council',
  needCouncil(),
  h((req, res) => {
    const now = new Date().toISOString();
    const orders = visibleOrders(req.user, { scope: 'all' });
    const count = (st) => orders.filter((o) => st.includes(o.status)).length;
    // Bataillons vus par le Conseil : effectif, ordres en cours, dernière activité
    const battalions = all(`SELECT b.id, b.name, b.sigle, b.color, b.category, b.kind, u.char_name AS chief,
                            (SELECT COUNT(*) FROM assignments a WHERE a.battalion_id = b.id AND a.end_at IS NULL) AS members,
                            (SELECT COUNT(*) FROM council_order_battalions ob JOIN council_orders o ON o.id = ob.order_id
                              WHERE ob.battalion_id = b.id AND o.status IN ('emis','accuse','en_cours')) AS open_orders,
                            (SELECT MAX(e.starts_at) FROM events e WHERE e.battalion_id = b.id AND e.status = 'termine') AS last_training
                          FROM battalions b LEFT JOIN users u ON u.id = b.chief_id WHERE b.status = 'actif'
                          ORDER BY b.kind, b.category, b.name COLLATE NOCASE`);
    res.json({
      access: req.council,
      members:
        all(`SELECT c.user_id AS id, c.rank, c.title, c.joined_at, u.char_name, u.display_name, u.avatar, u.grade, u.last_seen_at
                  FROM council_members c JOIN users u ON u.id = c.user_id
                  ORDER BY CASE c.rank WHEN 'president' THEN 0 WHEN 'conseiller' THEN 1 ELSE 2 END, u.char_name COLLATE NOCASE`),
      stats: {
        draft: count(['brouillon']),
        waiting: count(['emis']),
        running: count(['accuse', 'en_cours']),
        done: count(['accompli']),
        failed: count(['echec']),
        overdue: orders.filter((o) => o.overdue).length,
      },
      orders: orders.filter((o) => !CLOSED_STATUS.includes(o.status)).slice(0, 8),
      meetings: all(
        `SELECT m.*, (SELECT COUNT(*) FROM council_meeting_presence p WHERE p.meeting_id = m.id AND p.response = 'present') AS present
                   FROM council_meetings m WHERE m.status = 'prevue' AND m.starts_at >= ? ORDER BY m.starts_at LIMIT 3`,
        new Date(Date.now() - 3 * 3600e3).toISOString(),
      ),
      proposals: proposals(req.user)
        .filter((p) => p.status === 'ouverte')
        .slice(0, 5),
      battalions,
      salon: (get("SELECT id FROM conversations WHERE space = 'conseil'") || {}).id || null,
      now,
    });
  }),
);

// ── Membres ─────────────────────────────────────────────────────────────────

router.put(
  '/council/members',
  needCouncil('manage'),
  h((req, res) => {
    const uid = int(req.body.user_id, { required: true, min: 1, name: 'Ninja' });
    const u = core.loadUser(uid);
    if (!u) throw new HttpError(404, 'Ninja introuvable');
    const rank = oneOf(req.body.rank || 'conseiller', RANKS, 'Rang');
    const title = str(req.body.title, { max: 60 });
    const existed = get('SELECT rank FROM council_members WHERE user_id = ?', uid);
    run(
      `INSERT INTO council_members(user_id, rank, title) VALUES (?,?,?)
       ON CONFLICT(user_id) DO UPDATE SET rank = excluded.rank, title = excluded.title`,
      uid,
      rank,
      title,
    );
    if (!existed) core.notify(uid, 'Tu rejoins le Conseil stratégique', title || null, '#/conseil');
    core.audit(req.user, existed ? 'rang au Conseil modifié' : 'entrée au Conseil', nameOf(u), rank);
    res.json({ ok: true });
  }),
);
router.delete(
  '/council/members/:uid',
  needCouncil('manage'),
  h((req, res) => {
    const u = core.loadUser(Number(req.params.uid));
    if (!u) throw new HttpError(404, 'Ninja introuvable');
    const r = run('DELETE FROM council_members WHERE user_id = ?', u.id);
    if (r.changes) core.audit(req.user, 'sortie du Conseil', nameOf(u));
    res.json({ ok: true });
  }),
);

// ── Ordres de mission ───────────────────────────────────────────────────────

router.get(
  '/council/orders',
  needAuth,
  h((req, res) => {
    const scope = req.query.scope === 'all' && access(req.user) ? 'all' : 'mine';
    res.json(
      visibleOrders(req.user, {
        scope,
        status: req.query.status || null,
        battalionId: Number(req.query.battalion) || null,
      }),
    );
  }),
);

router.get(
  '/council/orders/:id',
  needAuth,
  h((req, res) => {
    const { o, rel } = loadOrder(req);
    const a = access(req.user);
    const responsible = responsibleIds(o).includes(req.user.id);
    res.json({
      ...summary(o, req.user),
      log: all(
        `SELECT l.*, u.char_name, u.display_name, u.avatar FROM council_order_log l LEFT JOIN users u ON u.id = l.user_id
              WHERE l.order_id = ? ORDER BY l.id`,
        o.id,
      ),
      can: {
        edit: !!(a && a.order) && !CLOSED_STATUS.includes(o.status),
        issue: !!(a && a.order) && o.status === 'brouillon',
        respond: (responsible || !!(a && a.order)) && OPEN_STATUS.includes(o.status),
        report: rel === 'council' || responsible,
        cancel: !!(a && a.order) && !CLOSED_STATUS.includes(o.status),
        operation:
          !o.operation_id &&
          o.status !== 'brouillon' &&
          !CLOSED_STATUS.includes(o.status) &&
          (core.can(req.user, 'operation.manage') || !!(a && a.order)),
        event:
          !o.event_id &&
          o.status !== 'brouillon' &&
          !CLOSED_STATUS.includes(o.status) &&
          (responsible || !!(a && a.order)),
      },
      responsible,
    });
  }),
);

function readOrder(body, partial) {
  const f = {};
  if (!partial || 'title' in body) f.title = str(body.title, { max: 140, required: true, name: 'Titre' });
  if (!partial || 'kind' in body)
    f.kind = oneOf(body.kind || lists.keys('orderKinds')[0] || 'mission', lists.keys('orderKinds'), "Type d'ordre");
  if (!partial || 'priority' in body) f.priority = oneOf(body.priority || 'normale', PRIORITIES, 'Priorité');
  if (!partial || 'objective' in body) f.objective = str(body.objective, { max: 2000 });
  if (!partial || 'details' in body) f.details = str(body.details, { max: 8000 });
  if (!partial || 'location' in body) f.location = str(body.location, { max: 120 });
  if (!partial || 'rank' in body)
    f.rank = body.rank ? oneOf(body.rank, getSetting('missionRanks') || [], 'Rang de mission') : null;
  if (!partial || 'deadline' in body) f.deadline = date(body.deadline, 'Échéance', false);
  if (!partial || 'to_instructors' in body) f.to_instructors = body.to_instructors ? 1 : 0;
  if (!partial || 'confidential' in body) f.confidential = body.confidential ? 1 : 0;
  return f;
}
function setTargets(orderId, body) {
  if (Array.isArray(body.battalion_ids)) {
    run('DELETE FROM council_order_battalions WHERE order_id = ?', orderId);
    for (const bid of [...new Set(body.battalion_ids.map(Number).filter(Boolean))]) {
      if (get('SELECT 1 AS x FROM battalions WHERE id = ?', bid))
        run('INSERT INTO council_order_battalions(order_id, battalion_id) VALUES (?,?)', orderId, bid);
    }
  }
  if (Array.isArray(body.user_ids)) {
    run('DELETE FROM council_order_people WHERE order_id = ?', orderId);
    for (const uid of [...new Set(body.user_ids.map(Number).filter(Boolean))]) {
      if (get('SELECT 1 AS x FROM users WHERE id = ?', uid))
        run('INSERT INTO council_order_people(order_id, user_id) VALUES (?,?)', orderId, uid);
    }
  }
}

/** Émet un ordre : référence, statut « émis », destinataires prévenus. */
function issue(orderId, user) {
  const o = get('SELECT * FROM council_orders WHERE id = ?', orderId);
  const t = targets(o.id);
  if (!t.battalions.length && !t.people.length && !o.to_instructors)
    throw new HttpError(400, 'Choisis au moins un destinataire : bataillon, ninja ou instructeurs');
  const ref = `ODM-${new Date().getFullYear()}-${String(o.id).padStart(3, '0')}`;
  run(
    "UPDATE council_orders SET status = 'emis', ref = ?, issued_by = ?, issued_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
    ref,
    user.id,
    o.id,
  );
  log(o.id, user, 'statut', 'Ordre émis');
  const pr = { critique: 'URGENT · ', haute: 'Priorité haute · ' }[o.priority] || '';
  const responsible = responsibleIds(o);
  core.notify(
    responsible,
    `${pr}Ordre du Conseil : ${o.title}`,
    `${ref}. Accuse réception et rends compte depuis l'ordre.`,
    `#/ordres/${o.id}`,
  );
  core.notify(
    informedIds(o).filter((id) => !responsible.includes(id)),
    `Ordre du Conseil pour ton bataillon : ${o.title}`,
    ref,
    `#/ordres/${o.id}`,
  );
  core.audit(user, 'ordre émis', `${ref} ${o.title}`, t.battalions.map((b) => b.name).join(', ') || null);
  return ref;
}

router.post(
  '/council/orders',
  needCouncil('order'),
  h((req, res) => {
    const f = readOrder(req.body, false);
    const id = tx(() => {
      const keys = Object.keys(f);
      const r = run(
        `INSERT INTO council_orders(${keys.join(',')}, created_by) VALUES (${keys.map(() => '?').join(',')}, ?)`,
        ...keys.map((k) => f[k]),
        req.user.id,
      );
      setTargets(r.id, req.body);
      log(r.id, req.user, 'statut', 'Ordre rédigé');
      return r.id;
    });
    core.audit(req.user, 'ordre rédigé', f.title);
    const ref = req.body.issue ? issue(id, req.user) : null;
    res.status(201).json({ id, ref });
  }),
);

router.patch(
  '/council/orders/:id',
  needCouncil('order'),
  h((req, res) => {
    const { o } = loadOrder(req);
    if (CLOSED_STATUS.includes(o.status)) throw new HttpError(400, 'Un ordre clos ne se modifie plus');
    const f = readOrder(req.body, true);
    tx(() => {
      const keys = Object.keys(f);
      if (keys.length)
        run(
          `UPDATE council_orders SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`,
          ...keys.map((k) => f[k]),
          o.id,
        );
      setTargets(o.id, req.body);
    });
    if (o.status !== 'brouillon') log(o.id, req.user, 'statut', 'Ordre modifié');
    res.json({ ok: true });
  }),
);

router.post(
  '/council/orders/:id/issue',
  needCouncil('order'),
  h((req, res) => {
    const { o } = loadOrder(req);
    if (o.status !== 'brouillon') throw new HttpError(400, 'Cet ordre est déjà émis');
    res.json({ ok: true, ref: issue(o.id, req.user) });
  }),
);

const STATUS_TEXT = {
  accuse: 'Réception accusée',
  en_cours: 'Exécution en cours',
  accompli: 'Ordre accompli',
  echec: 'Ordre en échec',
  annule: 'Ordre annulé',
  emis: 'Ordre rouvert',
};
function changeStatus(o, status, user, text) {
  run("UPDATE council_orders SET status = ?, updated_at = datetime('now') WHERE id = ?", status, o.id);
  log(o.id, user, 'statut', `${STATUS_TEXT[status] || status}${text ? ` : ${text}` : ''}`);
  // Le Conseil est tenu au courant de chaque étape ; les responsables, de l'annulation
  const council = councilMembers().filter((id) => !user || id !== user.id);
  core.notify(
    council,
    `${o.ref || 'Ordre'} · ${STATUS_TEXT[status] || status}`,
    `${o.title}${user ? ` (${nameOf(user)})` : ''}`,
    `#/ordres/${o.id}`,
  );
  if (status === 'annule')
    core.notify(
      responsibleIds(o).filter((id) => !user || id !== user.id),
      `Ordre annulé : ${o.title}`,
      text || null,
      `#/ordres/${o.id}`,
    );
  core.audit(user, 'ordre : statut', `${o.ref || '#' + o.id} ${o.title}`, status);
}

router.post(
  '/council/orders/:id/status',
  needAuth,
  h((req, res) => {
    const { o } = loadOrder(req);
    const a = access(req.user);
    const responsible = responsibleIds(o).includes(req.user.id);
    const status = oneOf(
      req.body.status,
      ORDER_STATUS.filter((s) => s !== 'brouillon'),
      'Statut',
    );
    const text = str(req.body.text, { max: 2000 });
    if (o.status === 'brouillon') throw new HttpError(400, "Émets d'abord l'ordre");
    if (['annule', 'emis'].includes(status) && !(a && a.order))
      throw new HttpError(403, 'Seul le Conseil annule ou rouvre un ordre');
    if (!responsible && !(a && a.order)) throw new HttpError(403, 'Tu ne réponds pas de cet ordre');
    if (CLOSED_STATUS.includes(o.status) && !(a && a.order)) throw new HttpError(400, 'Cet ordre est clos');
    if (status === 'echec' && !text)
      throw new HttpError(400, "Explique en une phrase ce qui a empêché l'ordre d'aboutir");
    changeStatus(o, status, req.user, text);
    res.json({ ok: true });
  }),
);

router.post(
  '/council/orders/:id/log',
  needAuth,
  h((req, res) => {
    const { o, rel } = loadOrder(req);
    const responsible = responsibleIds(o).includes(req.user.id);
    if (rel !== 'council' && !responsible)
      throw new HttpError(403, "Seuls le Conseil et les responsables de l'ordre écrivent ici");
    const kind = req.body.kind === 'rapport' ? 'rapport' : 'commentaire';
    const text = str(req.body.text, { max: 6000, required: true, name: kind === 'rapport' ? 'Rapport' : 'Message' });
    log(o.id, req.user, kind, text);
    if (kind === 'rapport') {
      run('UPDATE council_orders SET report = ? WHERE id = ?', text, o.id);
      core.notify(
        councilMembers().filter((id) => id !== req.user.id),
        `Rapport reçu : ${o.ref || o.title}`,
        `${nameOf(req.user)} : ${text.slice(0, 140)}`,
        `#/ordres/${o.id}`,
      );
    } else {
      const others = [...councilMembers(), ...responsibleIds(o)].filter((id) => id !== req.user.id);
      core.notify(
        others,
        `${o.ref || 'Ordre'} · message de ${nameOf(req.user)}`,
        text.slice(0, 140),
        `#/ordres/${o.id}`,
      );
    }
    res.status(201).json({ ok: true });
  }),
);

// Un ordre devient une opération : bataillons visés mobilisés, ordre passé « en cours »
router.post(
  '/council/orders/:id/operation',
  needAuth,
  h((req, res) => {
    const { o } = loadOrder(req);
    const a = access(req.user);
    if (!core.can(req.user, 'operation.manage') && !(a && a.order)) throw new HttpError(403, 'Droits insuffisants');
    if (o.operation_id) throw new HttpError(400, 'Une opération est déjà liée à cet ordre');
    if (o.status === 'brouillon' || CLOSED_STATUS.includes(o.status))
      throw new HttpError(400, "L'ordre doit être émis et ouvert");
    const kinds = lists.keys('operationKinds');
    const kind = kinds.includes(req.body.kind)
      ? req.body.kind
      : kinds.includes(o.kind)
        ? o.kind
        : kinds.includes('mission')
          ? 'mission'
          : kinds[0];
    const starts = date(req.body.starts_at, 'Date', false);
    const objectives = [o.objective, o.details].filter(Boolean).join('\n\n') || null;
    const r = run(
      `INSERT INTO operations(kind, name, starts_at, location, objectives, rank, order_id, created_by) VALUES (?,?,?,?,?,?,?,?)`,
      kind,
      o.title,
      starts,
      o.location,
      objectives,
      o.rank,
      o.id,
      req.user.id,
    );
    run('UPDATE council_orders SET operation_id = ? WHERE id = ?', r.id, o.id);
    let mobilized = 0;
    const bats = targets(o.id).battalions.map((b) => b.id);
    if (req.body.mobilize !== false && bats.length) mobilized = require('./operations').mobilize(r.id, bats, req.user);
    log(o.id, req.user, 'statut', `Opération créée${mobilized ? ` : ${mobilized} ninja(s) mobilisé(s)` : ''}`);
    if (['emis', 'accuse'].includes(o.status)) changeStatus(o, 'en_cours', req.user, null);
    core.audit(req.user, 'opération déclarée', o.title, `depuis l'ordre ${o.ref || o.id}`);
    res.status(201).json({ id: r.id, mobilized });
  }),
);

/** Appelé quand une opération liée à un ordre change de statut. */
function syncFromOperation(orderId, opStatus, user) {
  const o = get('SELECT * FROM council_orders WHERE id = ?', orderId);
  if (!o || CLOSED_STATUS.includes(o.status)) return;
  if (opStatus === 'en_cours' && o.status !== 'en_cours') changeStatus(o, 'en_cours', user, "l'opération a commencé");
  else if (opStatus === 'terminee') changeStatus(o, 'accompli', user, "l'opération est terminée");
  else if (opStatus === 'annulee') log(o.id, user, 'statut', "L'opération liée a été annulée");
}

/** Une séance programmée pour répondre à un ordre (body.order_id à la création d'une séance). */
function linkEvent(orderId, eventId, user) {
  const o = get('SELECT * FROM council_orders WHERE id = ?', orderId);
  if (!o || relation(user, o) === null || relation(user, o) === 'informed') return false;
  run('UPDATE council_orders SET event_id = COALESCE(event_id, ?) WHERE id = ?', eventId, o.id);
  run('UPDATE events SET order_id = ? WHERE id = ?', o.id, eventId);
  const e = get('SELECT title, starts_at FROM events WHERE id = ?', eventId);
  log(
    o.id,
    user,
    'statut',
    `Séance programmée : ${e.title} (${new Date(e.starts_at).toLocaleString('fr-FR', { timeZone: process.env.TZ_DISPLAY || 'Europe/Paris' })})`,
  );
  if (['emis', 'accuse'].includes(o.status)) changeStatus(o, 'en_cours', user, null);
  return true;
}

/** Ordres ouverts d'un bataillon, pour sa page (si l'utilisateur peut les voir). */
function forBattalion(battalionId, user) {
  if (!user) return [];
  return visibleOrders(user, { scope: access(user) ? 'all' : 'mine', status: 'ouverts', battalionId }).map((o) => ({
    id: o.id,
    ref: o.ref,
    title: o.title,
    priority: o.priority,
    status: o.status,
    deadline: o.deadline,
    kind: o.kind,
    overdue: o.overdue,
  }));
}

// ── Réunions ────────────────────────────────────────────────────────────────

router.get(
  '/council/meetings',
  needCouncil(),
  h((req, res) => {
    const rows = all(`SELECT m.*, u.char_name AS author FROM council_meetings m LEFT JOIN users u ON u.id = m.created_by
                    ORDER BY CASE m.status WHEN 'prevue' THEN 0 ELSE 1 END, CASE m.status WHEN 'prevue' THEN m.starts_at END ASC, m.starts_at DESC LIMIT 100`);
    for (const m of rows) {
      m.presence = all(
        `SELECT p.user_id, p.response, u.char_name, u.display_name FROM council_meeting_presence p JOIN users u ON u.id = p.user_id
                      WHERE p.meeting_id = ? ORDER BY u.char_name`,
        m.id,
      );
      m.mine = (m.presence.find((p) => p.user_id === req.user.id) || {}).response || null;
    }
    res.json(rows);
  }),
);
function readMeeting(body, partial) {
  const f = {};
  if (!partial || 'title' in body) f.title = str(body.title, { max: 140, required: true, name: 'Titre' });
  if (!partial || 'starts_at' in body) f.starts_at = date(body.starts_at, 'Date');
  if (!partial || 'location' in body) f.location = str(body.location, { max: 120 });
  if (!partial || 'agenda' in body) f.agenda = str(body.agenda, { max: 6000 });
  if ('minutes' in body) f.minutes = str(body.minutes, { max: 20000 });
  if ('status' in body) f.status = oneOf(body.status, ['prevue', 'tenue', 'annulee'], 'Statut');
  return f;
}
router.post(
  '/council/meetings',
  needCouncil('order'),
  h((req, res) => {
    const f = readMeeting(req.body, false);
    const keys = Object.keys(f);
    const r = run(
      `INSERT INTO council_meetings(${keys.join(',')}, created_by) VALUES (${keys.map(() => '?').join(',')}, ?)`,
      ...keys.map((k) => f[k]),
      req.user.id,
    );
    core.notify(
      councilMembers().filter((id) => id !== req.user.id),
      `Réunion du Conseil : ${f.title}`,
      new Date(f.starts_at).toLocaleString('fr-FR', { timeZone: process.env.TZ_DISPLAY || 'Europe/Paris' }),
      '#/conseil/reunions',
    );
    core.audit(req.user, 'réunion du Conseil', f.title, f.starts_at);
    res.status(201).json({ id: r.id });
  }),
);
router.patch(
  '/council/meetings/:id',
  needCouncil('order'),
  h((req, res) => {
    const m = get('SELECT * FROM council_meetings WHERE id = ?', Number(req.params.id));
    if (!m) throw new HttpError(404, 'Réunion introuvable');
    const f = readMeeting(req.body, true);
    const keys = Object.keys(f);
    if (keys.length)
      run(
        `UPDATE council_meetings SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`,
        ...keys.map((k) => f[k]),
        m.id,
      );
    if (f.minutes && !m.minutes)
      core.notify(
        councilMembers().filter((id) => id !== req.user.id),
        `Compte rendu disponible : ${m.title}`,
        null,
        '#/conseil/reunions',
      );
    res.json({ ok: true });
  }),
);
router.post(
  '/council/meetings/:id/presence',
  needCouncil(),
  h((req, res) => {
    const m = get('SELECT * FROM council_meetings WHERE id = ?', Number(req.params.id));
    if (!m) throw new HttpError(404, 'Réunion introuvable');
    const response = oneOf(req.body.response, ['present', 'absent', 'excuse'], 'Réponse');
    run(
      `INSERT INTO council_meeting_presence(meeting_id, user_id, response) VALUES (?,?,?)
       ON CONFLICT(meeting_id, user_id) DO UPDATE SET response = excluded.response`,
      m.id,
      req.user.id,
      response,
    );
    res.json({ ok: true });
  }),
);

// ── Propositions et votes ───────────────────────────────────────────────────

function proposals(user) {
  const rows = all(`SELECT p.*, u.char_name AS author FROM council_proposals p LEFT JOIN users u ON u.id = p.author_id
                    ORDER BY CASE p.status WHEN 'ouverte' THEN 0 ELSE 1 END, p.created_at DESC LIMIT 100`);
  const voters = all("SELECT user_id FROM council_members WHERE rank != 'observateur'").length;
  for (const p of rows) {
    const t = get(
      `SELECT COALESCE(SUM(vote = 'pour'), 0) AS pour, COALESCE(SUM(vote = 'contre'), 0) AS contre, COALESCE(SUM(vote = 'abstention'), 0) AS abstention
                   FROM council_votes WHERE proposal_id = ?`,
      p.id,
    );
    p.tally = { ...t, voters };
    p.my_vote =
      (get('SELECT vote FROM council_votes WHERE proposal_id = ? AND user_id = ?', p.id, user.id) || {}).vote || null;
    p.votes =
      p.status === 'ouverte'
        ? undefined
        : all(
            'SELECT v.vote, u.char_name, u.display_name FROM council_votes v JOIN users u ON u.id = v.user_id WHERE v.proposal_id = ? ORDER BY u.char_name',
            p.id,
          );
  }
  return rows;
}
router.get(
  '/council/proposals',
  needCouncil(),
  h((req, res) => res.json(proposals(req.user))),
);
router.post(
  '/council/proposals',
  needCouncil('vote'),
  h((req, res) => {
    const title = str(req.body.title, { max: 140, required: true, name: 'Titre' });
    const body = str(req.body.body, { max: 8000 });
    const closes = date(req.body.closes_at, 'Fin du vote', false);
    const r = run(
      'INSERT INTO council_proposals(title, body, closes_at, author_id) VALUES (?,?,?,?)',
      title,
      body,
      closes,
      req.user.id,
    );
    core.notify(
      councilMembers().filter((id) => id !== req.user.id),
      `Vote au Conseil : ${title}`,
      `Proposé par ${nameOf(req.user)}`,
      '#/conseil/votes',
    );
    core.audit(req.user, 'proposition au Conseil', title);
    res.status(201).json({ id: r.id });
  }),
);
router.post(
  '/council/proposals/:id/vote',
  needCouncil('vote'),
  h((req, res) => {
    const p = get('SELECT * FROM council_proposals WHERE id = ?', Number(req.params.id));
    if (!p) throw new HttpError(404, 'Proposition introuvable');
    if (p.status !== 'ouverte' || (p.closes_at && p.closes_at < new Date().toISOString()))
      throw new HttpError(400, 'Le vote est clos');
    const vote = oneOf(req.body.vote, VOTES, 'Vote');
    run(
      `INSERT INTO council_votes(proposal_id, user_id, vote) VALUES (?,?,?)
       ON CONFLICT(proposal_id, user_id) DO UPDATE SET vote = excluded.vote, at = datetime('now')`,
      p.id,
      req.user.id,
      vote,
    );
    res.json({ ok: true });
  }),
);
// Clôture : la présidence tranche, ou laisse la majorité des voix exprimées décider (decision: 'majorite')
router.post(
  '/council/proposals/:id/close',
  needAuth,
  h((req, res) => {
    const p = get('SELECT * FROM council_proposals WHERE id = ?', Number(req.params.id));
    if (!p) throw new HttpError(404, 'Proposition introuvable');
    const a = access(req.user);
    const author = p.author_id === req.user.id;
    if (!(a && a.manage) && !(author && req.body.decision === 'retiree'))
      throw new HttpError(403, 'Seule la présidence clôt un vote');
    if (p.status !== 'ouverte') throw new HttpError(400, 'Le vote est déjà clos');
    let status = req.body.decision;
    if (status === 'majorite') {
      const t = get(
        "SELECT COALESCE(SUM(vote = 'pour'), 0) AS pour, COALESCE(SUM(vote = 'contre'), 0) AS contre FROM council_votes WHERE proposal_id = ?",
        p.id,
      );
      status = t.pour > t.contre ? 'adoptee' : 'rejetee';
    }
    status = oneOf(status, ['adoptee', 'rejetee', 'retiree'], 'Décision');
    run("UPDATE council_proposals SET status = ?, decided_at = datetime('now') WHERE id = ?", status, p.id);
    const label = { adoptee: 'adoptée', rejetee: 'rejetée', retiree: 'retirée' }[status];
    core.notify(
      councilMembers().filter((id) => id !== req.user.id),
      `Proposition ${label} : ${p.title}`,
      null,
      '#/conseil/votes',
    );
    core.audit(req.user, `proposition ${label}`, p.title);
    res.json({ ok: true, status });
  }),
);

module.exports = router;
Object.assign(module.exports, { access, pendingOrders, syncFromOperation, linkEvent, forBattalion, responsibleIds });
