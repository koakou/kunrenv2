// Notifications du site (et push sur les appareils), annonces générales ou par bataillon (avec bandeau flash),
// et « En ce moment au village » : séances en cours, prochains rendez-vous, fil des nouvelles.
const router = require('express').Router();
const { all, get, run, getSetting, setSetting } = require('../db');
const core = require('../core');
const push = require('../push');
const { h, needAuth, str, int, HttpError } = require('../http');

router.get(
  '/notifications',
  needAuth,
  h((req, res) => {
    res.json(
      all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 100', req.user.id),
    );
  }),
);
router.post(
  '/notifications/read',
  needAuth,
  h((req, res) => {
    if (req.body.id)
      run(
        "UPDATE notifications SET read_at = datetime('now') WHERE id = ? AND user_id = ?",
        Number(req.body.id),
        req.user.id,
      );
    else run("UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL", req.user.id);
    res.json({ ok: true });
  }),
);

router.get(
  '/announcements',
  h((req, res) => {
    const uid = req.user ? req.user.id : 0;
    res.json(
      all(
        `SELECT a.*, b.name AS battalion, b.color, u.char_name AS author FROM announcements a LEFT JOIN battalions b ON b.id = a.battalion_id
                LEFT JOIN users u ON u.id = a.author_id
                WHERE a.battalion_id IS NULL OR a.battalion_id IN (SELECT battalion_id FROM assignments WHERE user_id = ? AND end_at IS NULL)
                ORDER BY a.pinned DESC, a.created_at DESC LIMIT 50`,
        uid,
      ),
    );
  }),
);
router.post(
  '/announcements',
  needAuth,
  h((req, res) => {
    const bid = int(req.body.battalion_id, { min: 1 });
    if (bid ? !core.canManageBattalion(req.user, bid) : !core.can(req.user, 'announcement.general'))
      throw new HttpError(403, 'Droits insuffisants');
    const title = str(req.body.title, { max: 140, required: true, name: 'Titre' });
    const body = str(req.body.body, { max: 5000 });
    const flashHours = int(req.body.flash_hours, { min: 0, max: 168, name: 'Durée du bandeau' }) || 0;
    const flashUntil = flashHours ? new Date(Date.now() + flashHours * 3600e3).toISOString() : null;
    const r = run(
      'INSERT INTO announcements(battalion_id, title, body, pinned, author_id, flash_until) VALUES (?,?,?,?,?,?)',
      bid,
      title,
      body,
      req.body.pinned ? 1 : 0,
      req.user.id,
      flashUntil,
    );
    const b = bid ? get('SELECT name FROM battalions WHERE id = ?', bid) : null;
    if (req.body.notify !== false) {
      const users = bid
        ? core.battalionMembers(bid)
        : all(
            "SELECT id FROM users WHERE status = 'actif' AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = users.id)",
          ).map((u) => u.id);
      core.notify(
        users.filter((u) => u !== req.user.id),
        `Annonce${b ? ` · ${b.name}` : ''} : ${title}`,
        body ? body.slice(0, 200) : null,
        bid ? `#/bataillons/${bid}` : '#/',
      );
    }
    if (req.body.discord)
      core.discord(null, { title, description: body || '', footer: { text: b ? b.name : 'Annonce générale' } });
    core.audit(req.user, 'annonce', title, b ? b.name : 'générale');
    res.status(201).json({ id: r.id });
  }),
);
router.delete(
  '/announcements/:id',
  needAuth,
  h((req, res) => {
    const a = get('SELECT * FROM announcements WHERE id = ?', Number(req.params.id));
    if (!a) throw new HttpError(404, 'Annonce introuvable');
    if (
      a.battalion_id ? !core.canManageBattalion(req.user, a.battalion_id) : !core.can(req.user, 'announcement.general')
    )
      throw new HttpError(403, 'Droits insuffisants');
    run('DELETE FROM announcements WHERE id = ?', a.id);
    res.json({ ok: true });
  }),
);
// ── Notifications push ─────────────────────────────────────────────────────
router.get('/push/key', (req, res) => res.json({ key: push.publicKey() }));
router.post(
  '/push/subscribe',
  needAuth,
  h((req, res) => {
    try {
      push.subscribe(req.user.id, req.body.subscription);
    } catch (e) {
      throw new HttpError(e.status || 400, e.message);
    }
    res.json({ ok: true, devices: push.count(req.user.id) });
  }),
);
router.post(
  '/push/unsubscribe',
  needAuth,
  h((req, res) => {
    push.unsubscribe(req.user.id, req.body.endpoint);
    res.json({ ok: true, devices: push.count(req.user.id) });
  }),
);
router.post(
  '/push/test',
  needAuth,
  h((req, res) => {
    const n = push.send(req.user.id, {
      title: 'Notifications activées',
      body: 'Tu seras prévenu ici des annonces, des cours et des convocations.',
      link: '#/notifications',
    });
    res.json({ ok: true, devices: n });
  }),
);

// ── En ce moment au village ─────────────────────────────────────────────────
const iso = (t) => (t && !t.includes('T') ? t.replace(' ', 'T') + 'Z' : t);
router.get(
  '/village/now',
  h((req, res) => {
    const { eventVisible } = require('./events');
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const cols =
      'e.id, e.title, e.kind, e.starts_at, e.duration_min, e.location, e.battalion_id, e.members_only, e.capacity, b.color, b.name AS battalion, u.char_name AS instructor';
    const recent = all(
      `SELECT ${cols} FROM events e LEFT JOIN battalions b ON b.id = e.battalion_id LEFT JOIN users u ON u.id = e.instructor_id
                      WHERE e.status = 'prevu' AND e.starts_at >= ? AND e.starts_at <= ? ORDER BY e.starts_at`,
      new Date(now - 864e5).toISOString(),
      nowIso,
    ).filter((e) => eventVisible(e, req.user));
    const live = recent.filter((e) => Date.parse(e.starts_at) + e.duration_min * 60e3 > now);
    const next = all(
      `SELECT ${cols}, (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status = 'inscrit') AS registered
                    FROM events e LEFT JOIN battalions b ON b.id = e.battalion_id LEFT JOIN users u ON u.id = e.instructor_id
                    WHERE e.status = 'prevu' AND e.starts_at > ? ORDER BY e.starts_at LIMIT 30`,
      nowIso,
    )
      .filter((e) => eventVisible(e, req.user))
      .slice(0, 3);
    const mine = req.user
      ? get(
          `SELECT e.id, e.title, e.starts_at, e.location FROM registrations r JOIN events e ON e.id = r.event_id
                               WHERE r.user_id = ? AND r.status = 'inscrit' AND e.status = 'prevu' AND e.starts_at > ? ORDER BY e.starts_at LIMIT 1`,
          req.user.id,
          nowIso,
        ) || null
      : null;
    // Fil des nouvelles : distinctions, nouveaux ninjas, affectations aux bataillons spécialisés publics, séances terminées, annonces générales
    const who = (r) => r.char_name || r.display_name;
    const hiddenUsers = new Set(all('SELECT id FROM users WHERE hide_ranking = 1').map((u) => u.id));
    const hiddenKeys = new Set(getSetting('feedHidden') || []);
    const feed = [
      ...all(`SELECT ub.at, b.name, b.icon, u.id, u.char_name, u.display_name FROM user_badges ub JOIN badges b ON b.id = ub.badge_id JOIN users u ON u.id = ub.user_id
            ORDER BY ub.at DESC LIMIT 8`).map((r) => ({
        at: iso(r.at),
        key: `badge:${r.id}:${r.at}`,
        user_id: r.id,
        icon: r.icon || '🎖',
        text: `${who(r)} reçoit la distinction « ${r.name} »`,
        link: `#/ninjas/${r.id}`,
      })),
      ...all(
        `SELECT a.at, u.id, u.char_name, u.display_name FROM audit a JOIN users u ON ('#' || u.id) = a.target WHERE a.action = 'accès ninja' ORDER BY a.id DESC LIMIT 6`,
      ).map((r) => ({
        at: iso(r.at),
        key: `ninja:${r.id}`,
        user_id: r.id,
        icon: '忍',
        text: `${who(r)} rejoint l'armée du village`,
        link: `#/ninjas/${r.id}`,
      })),
      ...all(`SELECT a.start_at AS at, u.id, u.char_name, u.display_name, b.name, b.color FROM assignments a JOIN users u ON u.id = a.user_id JOIN battalions b ON b.id = a.battalion_id
            WHERE b.kind = 'special' AND b.visibility = 'public' ORDER BY a.start_at DESC LIMIT 6`).map((r) => ({
        at: iso(r.at),
        key: `bat:${r.id}:${r.at}`,
        user_id: r.id,
        icon: '旗',
        color: r.color,
        text: `${who(r)} rejoint ${r.name}`,
        link: `#/ninjas/${r.id}`,
      })),
      ...all(`SELECT e.id, e.title, e.starts_at AS at, e.battalion_id, e.members_only, (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.presence = 'present') AS present
            FROM events e WHERE e.status = 'termine' ORDER BY e.starts_at DESC LIMIT 8`)
        .filter((e) => eventVisible(e, req.user))
        .map((r) => ({
          at: iso(r.at),
          key: `event:${r.id}`,
          icon: '巻',
          text: `Séance « ${r.title} » terminée${r.present ? ` · ${r.present} présent(s)` : ''}`,
          link: `#/evenements/${r.id}`,
        })),
      ...all(
        'SELECT id, title, link, created_at AS at FROM announcements WHERE battalion_id IS NULL ORDER BY created_at DESC LIMIT 4',
      ).map((r) => ({ key: `ann:${r.id}`, at: iso(r.at), icon: '告', text: r.title, link: r.link || '#/annonces' })),
      ...all(
        `SELECT m.at, m.nature, u.id, u.char_name, u.display_name FROM user_masteries m JOIN users u ON u.id = m.user_id ORDER BY m.at DESC LIMIT 5`,
      ).map((r) => ({
        at: iso(r.at),
        key: `mastery:${r.id}:${r.nature}`,
        user_id: r.id,
        icon: '極',
        text: `${who(r)} devient maître de la nature ${r.nature}`,
        link: `#/ninjas/${r.id}`,
      })),
      ...all(`SELECT up.at, p.name, p.color, u.id, u.char_name, u.display_name FROM user_powers up JOIN powers p ON p.id = up.power_id JOIN users u ON u.id = up.user_id
            ORDER BY up.at DESC LIMIT 5`).map((r) => ({
        at: iso(r.at),
        key: `power:${r.id}:${r.at}`,
        user_id: r.id,
        icon: '技',
        color: r.color,
        text: `${who(r)} obtient le pouvoir « ${r.name} »`,
        link: `#/ninjas/${r.id}`,
      })),
    ]
      .filter((f) => f.at && f.at <= new Date(now + 60e3).toISOString())
      .filter((f) => !hiddenKeys.has(f.key) && !hiddenUsers.has(f.user_id))
      .sort((a, b) => (a.at < b.at ? 1 : -1))
      .slice(0, 10);
    // Sections qui recrutent en ce moment (appels à candidatures ouverts)
    const calls = req.user ? require('./calls').openCalls() : [];
    res.json({ now: nowIso, live, next, mine, feed, calls, can_hide: core.can(req.user, 'announcement.general') });
  }),
);

// Retirer une nouvelle du fil « En ce moment au village » (erreur, compte de test…). Réversible : POST { key, hidden: false }.
router.post(
  '/village/feed/hide',
  needAuth,
  h((req, res) => {
    if (!core.can(req.user, 'announcement.general')) throw new HttpError(403, 'Droits insuffisants');
    const key = str(req.body.key, { max: 120, required: true, name: 'Nouvelle' });
    const list = (getSetting('feedHidden') || []).filter((k) => k !== key);
    if (req.body.hidden !== false) list.push(key);
    setSetting('feedHidden', list.slice(-500));
    core.audit(req.user, req.body.hidden === false ? 'nouvelle rétablie' : 'nouvelle retirée', key);
    res.json({ ok: true });
  }),
);

module.exports = router;
