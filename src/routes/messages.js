// Messagerie interne : conversations privées entre ninjas, un salon par pôle, le salon général de l'espace Diplomatie
// et le salon du Conseil stratégique.
// Le salon d'un pôle est ouvert à ses membres ; un salon d'espace à tous ceux qui entrent dans l'espace.
const router = require('express').Router();
const { all, get, run, tx } = require('../db');
const core = require('../core');
const { h, str, int, HttpError } = require('../http');

// Messagerie ouverte aux ninjas et aux membres de l'espace Diplomatie
const canUse = (user) => !!user && (core.isNinja(user) || spaces(user).length > 0);
const needNinja = (req, res, next) =>
  !req.user
    ? res.status(401).json({ error: 'Connexion requise' })
    : canUse(req.user)
      ? next()
      : res.status(403).json({ error: 'Accès ninja requis' });

const poles = require('./poles');
/** Pôles dont on peut lire le salon (membre, ou accès complet à l'espace). */
function poleIds(user) {
  const ids = new Set((user.poles || []).map((p) => p.id));
  for (const [space, r] of Object.entries(poles.SPACES))
    if (r.spaceAccess(user).seeAll) for (const p of all('SELECT id FROM poles WHERE space = ?', space)) ids.add(p.id);
  return [...ids];
}
function spaces(user) {
  const out = [];
  for (const [space, r] of Object.entries(poles.SPACES)) if (r.spaceAccess(user).enter) out.push(space);
  if (require('./council').access(user)) out.push('conseil');
  return out;
}

/** Conversation + droit d'accès. Lève 404 si l'utilisateur n'y a pas accès. */
function loadConv(user, id) {
  const c = get('SELECT * FROM conversations WHERE id = ?', Number(id));
  if (!c) throw new HttpError(404, 'Conversation introuvable');
  const ok = c.pole_id
    ? poleIds(user).includes(c.pole_id)
    : c.space
      ? spaces(user).includes(c.space)
      : !!get('SELECT 1 AS x FROM conversation_members WHERE conversation_id = ? AND user_id = ?', c.id, user.id);
  if (!ok) throw new HttpError(404, 'Conversation introuvable');
  return c;
}
/** Conversations visibles dans la boîte : privées où l'on figure + salons des pôles dont on est membre. */
function inbox(user) {
  const ids = poleIds(user);
  const sp = spaces(user);
  const ph = ids.map(() => '?').join(',') || 'NULL';
  const ps = sp.map(() => '?').join(',') || 'NULL';
  return all(
    `SELECT c.id, c.subject, c.pole_id, c.space, c.last_at, p.key AS pole_key, p.icon AS pole_icon,
      COALESCE(cm.last_read_id, 0) AS last_read_id,
      (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.id > COALESCE(cm.last_read_id, 0) AND (m.user_id IS NULL OR m.user_id != ?)) AS unread,
      (SELECT m.body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_body,
      (SELECT COALESCE(u.char_name, u.display_name) FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_author
    FROM conversations c LEFT JOIN poles p ON p.id = c.pole_id
    LEFT JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = ?
    WHERE (c.pole_id IS NULL AND c.space IS NULL AND cm.user_id IS NOT NULL) OR c.pole_id IN (${ph}) OR c.space IN (${ps})
    ORDER BY c.last_at DESC`,
    user.id,
    user.id,
    ...ids,
    ...sp,
  );
}
function unreadCount(user) {
  if (!canUse(user)) return 0;
  return inbox(user).reduce((n, c) => n + c.unread, 0);
}
function participants(c) {
  const sub = c.pole_id
    ? ['SELECT user_id FROM pole_members WHERE pole_id = ?', c.pole_id]
    : c.space === 'conseil'
      ? ['SELECT user_id FROM council_members WHERE ? IS NOT NULL', c.space]
      : c.space
        ? ['SELECT m.user_id FROM pole_members m JOIN poles p ON p.id = m.pole_id WHERE p.space = ?', c.space]
        : ['SELECT user_id FROM conversation_members WHERE conversation_id = ?', c.id];
  return all(
    `SELECT u.id, u.char_name, u.display_name, u.avatar, u.grade, u.last_seen_at FROM users u WHERE u.id IN (${sub[0]}) ORDER BY u.char_name`,
    sub[1],
  );
}

router.get(
  '/messages',
  needNinja,
  h((req, res) => {
    const rows = inbox(req.user).map((c) => {
      if (c.subject) return c;
      const others = all(
        `SELECT COALESCE(u.char_name, u.display_name) AS n FROM conversation_members cm JOIN users u ON u.id = cm.user_id
                        WHERE cm.conversation_id = ? AND cm.user_id != ? ORDER BY 1 LIMIT 4`,
        c.id,
        req.user.id,
      ).map((x) => x.n);
      return { ...c, subject: others.join(', ') || 'Conversation' };
    });
    res.json(rows);
  }),
);
router.get(
  '/messages/unread',
  needNinja,
  h((req, res) => res.json({ unread: unreadCount(req.user) })),
);

router.post(
  '/messages',
  needNinja,
  h((req, res) => {
    const ids = [
      ...new Set(
        (req.body.user_ids || []).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n !== req.user.id),
      ),
    ];
    if (!ids.length) throw new HttpError(400, 'Choisis au moins un destinataire');
    if (ids.length > 30) throw new HttpError(400, '30 destinataires au maximum');
    for (const id of ids)
      if (!get('SELECT 1 AS x FROM users WHERE id = ?', id)) throw new HttpError(404, 'Destinataire introuvable');
    const subject = str(req.body.subject, { max: 120 });
    const body = str(req.body.body, { max: 4000, required: true, name: 'Message' });
    const id = tx(() => {
      const c = run('INSERT INTO conversations(subject, created_by) VALUES (?, ?)', subject, req.user.id);
      for (const uid of [req.user.id, ...ids])
        run('INSERT INTO conversation_members(conversation_id, user_id) VALUES (?, ?)', c.id, uid);
      const m = run('INSERT INTO messages(conversation_id, user_id, body) VALUES (?,?,?)', c.id, req.user.id, body);
      run(
        'UPDATE conversation_members SET last_read_id = ? WHERE conversation_id = ? AND user_id = ?',
        m.id,
        c.id,
        req.user.id,
      );
      return c.id;
    });
    core.notify(
      ids,
      `Message de ${req.user.char_name || req.user.display_name}`,
      subject || body.slice(0, 120),
      `#/messages/${id}`,
    );
    res.status(201).json({ id });
  }),
);

router.get(
  '/messages/:id',
  needNinja,
  h((req, res) => {
    const c = loadConv(req.user, req.params.id);
    const after = Number(req.query.after) || 0;
    const msgs = all(
      `SELECT m.id, m.body, m.at, m.user_id, u.char_name, u.display_name, u.avatar FROM messages m LEFT JOIN users u ON u.id = m.user_id
                    WHERE m.conversation_id = ? AND m.id > ? ORDER BY m.id DESC LIMIT 200`,
      c.id,
      after,
    ).reverse();
    const last = msgs.length ? msgs[msgs.length - 1].id : 0;
    if (last) {
      run(
        `INSERT INTO conversation_members(conversation_id, user_id, last_read_id) VALUES (?,?,?)
         ON CONFLICT(conversation_id, user_id) DO UPDATE SET last_read_id = MAX(last_read_id, excluded.last_read_id)`,
        c.id,
        req.user.id,
        last,
      );
    }
    const pole = c.pole_id ? get('SELECT key, name, icon FROM poles WHERE id = ?', c.pole_id) : null;
    res.json({
      id: c.id,
      subject: c.subject,
      pole,
      space: c.space,
      messages: msgs,
      participants: after ? undefined : participants(c),
    });
  }),
);
router.post(
  '/messages/:id',
  needNinja,
  h((req, res) => {
    const c = loadConv(req.user, req.params.id);
    const body = str(req.body.body, { max: 4000, required: true, name: 'Message' });
    const m = run('INSERT INTO messages(conversation_id, user_id, body) VALUES (?,?,?)', c.id, req.user.id, body);
    run("UPDATE conversations SET last_at = datetime('now') WHERE id = ?", c.id);
    run(
      `INSERT INTO conversation_members(conversation_id, user_id, last_read_id) VALUES (?,?,?)
       ON CONFLICT(conversation_id, user_id) DO UPDATE SET last_read_id = excluded.last_read_id`,
      c.id,
      req.user.id,
      m.id,
    );
    res.status(201).json({ id: m.id });
  }),
);
router.post(
  '/messages/:id/members',
  needNinja,
  h((req, res) => {
    const c = loadConv(req.user, req.params.id);
    if (c.pole_id || c.space) throw new HttpError(400, "Les membres d'un salon se gèrent depuis l'espace Diplomatie");
    const uid = int(req.body.user_id, { required: true, name: 'Ninja' });
    if (!get('SELECT 1 AS x FROM users WHERE id = ?', uid)) throw new HttpError(404, 'Ninja introuvable');
    run('INSERT OR IGNORE INTO conversation_members(conversation_id, user_id) VALUES (?, ?)', c.id, uid);
    core.notify(
      uid,
      'Nouvelle conversation',
      c.subject || 'Tu as été ajouté à une conversation.',
      `#/messages/${c.id}`,
    );
    res.status(201).json({ ok: true });
  }),
);
router.delete(
  '/messages/:id/members/me',
  needNinja,
  h((req, res) => {
    const c = loadConv(req.user, req.params.id);
    if (c.pole_id || c.space) throw new HttpError(400, 'Pour quitter un salon, quitte le pôle');
    run('DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?', c.id, req.user.id);
    if (!get('SELECT 1 AS x FROM conversation_members WHERE conversation_id = ?', c.id))
      run('DELETE FROM conversations WHERE id = ?', c.id);
    res.json({ ok: true });
  }),
);

router.unreadCount = unreadCount;
module.exports = router;
