// Espaces à pôles : sous-sites à part de Kunren, avec leurs propres accès.
// Le même code sert à l'espace Diplomatie et à l'espace Militaire (voir SPACES en bas du fichier) :
// chacun a ses pôles, ses membres, son fil, ses documents et son salon. La trésorerie et les
// relations avec les autres villages n'existent que dans la Diplomatie.
//
// Diplomatie :
// Les rôles de Kunren (instructeur, chef, commandement…) n'y donnent pas accès : on y entre
// en étant membre d'un de ses pôles (Formation diplomatique, Administration, Recrutement),
// ou avec les droits « diplomacy.access » / « diplomacy.manage » (administrateurs par défaut).
//
// À l'intérieur :
//  - chaque pôle a des membres avec un rang (responsable, adjoint, membre), un fil d'activité,
//    des documents (ouverts aux membres, ou réservés aux cadres) et un salon ;
//  - un pôle « privé » n'est visible que de ses membres ;
//  - la trésorerie est tenue par l'Administration ; les relations avec les villages par les responsables.
const { all, get, run, tx, getSetting } = require('../db');
const core = require('../core');
const { h, str, int, oneOf, date, HttpError } = require('../http');

function buildSpace(cfg) {
  const router = require('express').Router();
  const SPACE = cfg.space;
  const P = cfg.prefix; // préfixe des routes des pôles ('' pour la diplomatie, '/militaire' pour l'espace militaire)
  const RANKS = ['responsable', 'adjoint', 'membre'];
  const RELATION_STATUS = ['allie', 'neutre', 'tendu', 'hostile', 'guerre'];
  const ONLINE_MS = 5 * 60 * 1000;

  // ── Droits ──────────────────────────────────────────────────────────────────
  const isCadreRank = (r) => r === 'responsable' || r === 'adjoint';
  const myPoles = (user) => (user && user.poles ? user.poles.filter((p) => p.space === SPACE) : []);
  const rankIn = (user, poleId) => (myPoles(user).find((p) => p.id === poleId) || {}).rank || null;
  const rankInKey = (user, key) => (myPoles(user).find((p) => p.key === key) || {}).rank || null;
  /** Droits dans l'espace lui-même. */
  function spaceAccess(user) {
    const manage = core.can(user, cfg.perms.manage);
    const seeAll = manage || core.can(user, cfg.perms.access);
    const mine = myPoles(user);
    const admin = rankInKey(user, 'administration');
    return {
      enter: seeAll || mine.length > 0,
      seeAll,
      manage,
      treasury: seeAll || core.can(user, 'treasury.view') || !!admin || mine.some((p) => isCadreRank(p.rank)),
      treasuryWrite: manage || core.can(user, 'treasury.manage') || isCadreRank(admin),
      relationsEdit: manage || mine.some((p) => p.rank === 'responsable'),
    };
  }
  /** Droits sur un pôle de l'espace. */
  function access(user, p) {
    const sp = spaceAccess(user);
    const rank = rankIn(user, p.id);
    const manage = sp.manage || rank === 'responsable';
    return {
      rank,
      see: sp.seeAll || !!rank || (sp.enter && p.visibility === 'public'),
      enter: sp.seeAll || !!rank, // activité, documents, salon du pôle
      cadre: sp.seeAll || isCadreRank(rank), // documents réservés aux cadres
      manage, // modifier le pôle, nommer les cadres
      addMembers: manage || rank === 'adjoint',
    };
  }
  const needSpace = (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Connexion requise' });
    if (!spaceAccess(req.user).enter)
      return res.status(403).json({ error: `Espace réservé aux membres de ${cfg.label}` });
    next();
  };
  const needSpaceManage = (req, res, next) =>
    spaceAccess(req.user).manage ? next() : res.status(403).json({ error: `Réservé à la direction de ${cfg.label}` });

  function loadPole(req) {
    const p = get('SELECT * FROM poles WHERE key = ? AND space = ?', String(req.params.key), SPACE);
    if (!p) throw new HttpError(404, 'Pôle introuvable');
    p.access = access(req.user, p);
    if (!p.access.see) throw new HttpError(404, 'Pôle introuvable'); // un pôle privé n'existe pas pour les autres
    return p;
  }
  const name = (u) => u.char_name || u.display_name;
  /** Note une action dans le fil d'un pôle (poleId) ou dans le fil général de l'espace (null). */
  function logActivity(poleId, user, text, kind = 'systeme') {
    run(
      'INSERT INTO pole_activity(pole_id, space, user_id, kind, text) VALUES (?,?,?,?,?)',
      poleId,
      SPACE,
      user ? user.id : null,
      kind,
      text,
    );
  }
  const poleIdOf = (key) => (get('SELECT id FROM poles WHERE key = ?', key) || {}).id || null;
  const online = (seen) => !!seen && Date.now() - Date.parse(seen.replace(' ', 'T') + 'Z') < ONLINE_MS;

  function members(poleId) {
    return all(
      `SELECT u.id, u.char_name, u.display_name, u.avatar, u.grade, u.last_seen_at, m.rank, m.title, m.joined_at,
              (SELECT COUNT(*) FROM pole_activity a WHERE a.pole_id = m.pole_id AND a.user_id = u.id AND a.at >= datetime('now', '-7 days')) AS week,
              (SELECT MAX(a.at) FROM pole_activity a WHERE a.pole_id = m.pole_id AND a.user_id = u.id) AS last_action
              FROM pole_members m JOIN users u ON u.id = m.user_id WHERE m.pole_id = ?
              ORDER BY CASE m.rank WHEN 'responsable' THEN 0 WHEN 'adjoint' THEN 1 ELSE 2 END, u.char_name`,
      poleId,
    ).map((m) => ({ ...m, online: online(m.last_seen_at) }));
  }
  const activity = (poleId, after = 0, limit = 60) =>
    all(
      `SELECT a.id, a.kind, a.text, a.at, a.user_id, u.char_name, u.display_name, u.avatar
  FROM pole_activity a LEFT JOIN users u ON u.id = a.user_id WHERE a.pole_id = ? AND a.id > ? ORDER BY a.id DESC LIMIT ?`,
      poleId,
      after,
      limit,
    );
  /** Fil de l'espace : actions générales + celles des pôles où l'on peut entrer. */
  function spaceActivity(user, after = 0, limit = 60) {
    const poles = all('SELECT * FROM poles WHERE space = ?', SPACE)
      .filter((p) => access(user, p).enter)
      .map((p) => p.id);
    const ph = poles.map(() => '?').join(',') || 'NULL';
    return all(
      `SELECT a.id, a.kind, a.text, a.at, a.user_id, a.pole_id, p.name AS pole, p.icon AS pole_icon, u.char_name, u.display_name, u.avatar
    FROM pole_activity a LEFT JOIN users u ON u.id = a.user_id LEFT JOIN poles p ON p.id = a.pole_id
    WHERE a.space = ? AND (a.pole_id IS NULL OR a.pole_id IN (${ph})) AND a.id > ? ORDER BY a.id DESC LIMIT ?`,
      SPACE,
      ...poles,
      after,
      limit,
    );
  }
  /** Tous les membres de l'espace, avec leurs pôles. */
  function spaceMembers() {
    const rows = all(
      `SELECT u.id, u.char_name, u.display_name, u.avatar, u.grade, u.last_seen_at, p.name AS pole, p.key AS pole_key, m.rank
    FROM pole_members m JOIN users u ON u.id = m.user_id JOIN poles p ON p.id = m.pole_id WHERE p.space = ? ORDER BY u.char_name`,
      SPACE,
    );
    const by = new Map();
    for (const r of rows) {
      if (!by.has(r.id))
        by.set(r.id, {
          id: r.id,
          char_name: r.char_name,
          display_name: r.display_name,
          avatar: r.avatar,
          grade: r.grade,
          last_seen_at: r.last_seen_at,
          online: online(r.last_seen_at),
          poles: [],
        });
      by.get(r.id).poles.push({ name: r.pole, key: r.pole_key, rank: r.rank });
    }
    return [...by.values()].sort(
      (a, b) => b.online - a.online || String(b.last_seen_at || '').localeCompare(String(a.last_seen_at || '')),
    );
  }

  // ── Espace ──────────────────────────────────────────────────────────────────
  router.get(
    `/spaces/${SPACE}`,
    needSpace,
    h((req, res) => {
      const sp = spaceAccess(req.user);
      const poles = all(
        `SELECT p.*, (SELECT COUNT(*) FROM pole_members m WHERE m.pole_id = p.id) AS members,
    (SELECT COUNT(*) FROM pole_members m JOIN users u ON u.id = m.user_id WHERE m.pole_id = p.id AND u.last_seen_at >= datetime('now', '-5 minutes')) AS online,
    (SELECT COUNT(*) FROM pole_activity a WHERE a.pole_id = p.id AND a.at >= datetime('now', '-7 days')) AS week
    FROM poles p WHERE p.space = ? ORDER BY p.position, p.name`,
        SPACE,
      )
        .map((p) => ({ ...p, access: access(req.user, p) }))
        .filter((p) => p.access.see);
      const salon = get('SELECT id FROM conversations WHERE space = ?', SPACE);
      const directors =
        all(`SELECT DISTINCT u.id, u.char_name, u.display_name, u.avatar FROM users u JOIN user_roles r ON r.user_id = u.id
    WHERE r.role = 'admin' OR r.role IN (SELECT role FROM role_permissions WHERE perm = '${cfg.perms.manage}') ORDER BY u.char_name`);
      res.json({
        access: sp,
        poles,
        members: spaceMembers(),
        activity: spaceActivity(req.user),
        relations: cfg.diplomacy ? all('SELECT * FROM relations ORDER BY name') : [],
        statuses: RELATION_STATUS,
        salon_id: salon ? salon.id : null,
        directors,
      });
    }),
  );
  router.get(
    `/spaces/${SPACE}/live`,
    needSpace,
    h((req, res) => {
      res.json({ activity: spaceActivity(req.user, Number(req.query.after) || 0), members: spaceMembers() });
    }),
  );
  router.post(
    `/spaces/${SPACE}/activity`,
    needSpace,
    h((req, res) => {
      const text = str(req.body.text, { max: 1000, required: true, name: 'Rapport' });
      const poleKey = req.body.pole ? String(req.body.pole) : null;
      let poleId = null;
      if (poleKey) {
        const p = get('SELECT * FROM poles WHERE key = ? AND space = ?', poleKey, SPACE);
        if (!p || !rankIn(req.user, p.id)) throw new HttpError(403, 'Réservé aux membres du pôle');
        poleId = p.id;
      }
      const r = run(
        'INSERT INTO pole_activity(pole_id, space, user_id, kind, text) VALUES (?,?,?,?,?)',
        poleId,
        SPACE,
        req.user.id,
        'rapport',
        text,
      );
      res.status(201).json({ id: r.id });
    }),
  );

  // ── Pôles ───────────────────────────────────────────────────────────────────
  router.get(
    `${P}/poles/:key`,
    needSpace,
    h((req, res) => {
      const p = loadPole(req);
      p.members = members(p.id);
      if (p.access.enter) {
        p.activity = activity(p.id);
        p.docs = all(
          `SELECT d.id, d.title, d.body, d.access, d.updated_at, u.char_name AS author FROM pole_docs d LEFT JOIN users u ON u.id = d.author_id
                  WHERE d.pole_id = ? ${p.access.cadre ? '' : "AND d.access = 'membres'"} ORDER BY d.updated_at DESC`,
          p.id,
        );
        const c = get('SELECT id FROM conversations WHERE pole_id = ?', p.id);
        p.conversation_id = c ? c.id : null;
      }
      res.json(p);
    }),
  );
  // Rafraîchissement en direct : nouvelles actions + présence des membres
  router.get(
    `${P}/poles/:key/live`,
    needSpace,
    h((req, res) => {
      const p = loadPole(req);
      if (!p.access.enter) throw new HttpError(403, 'Réservé aux membres du pôle');
      res.json({ activity: activity(p.id, Number(req.query.after) || 0), members: members(p.id) });
    }),
  );

  function poleFields(body, partial) {
    const f = {};
    if (!partial || 'name' in body) f.name = str(body.name, { max: 80, required: true, name: 'Nom' });
    if ('icon' in body) f.icon = str(body.icon, { max: 40 });
    if ('color' in body) f.color = /^#[0-9a-f]{6}$/i.test(body.color || '') ? body.color : null;
    if ('description' in body) f.description = str(body.description, { max: 1000 });
    if ('visibility' in body) f.visibility = oneOf(body.visibility, ['public', 'prive'], 'Visibilité');
    return f;
  }
  router.post(
    `${P}/poles`,
    needSpace,
    needSpaceManage,
    h((req, res) => {
      const f = poleFields(req.body, false);
      let key =
        f.name
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'pole';
      while (get('SELECT 1 AS x FROM poles WHERE key = ?', key)) key += '-2';
      const pos = get('SELECT COALESCE(MAX(position), -1) + 1 AS n FROM poles').n;
      const id = tx(() => {
        const r = run(
          'INSERT INTO poles(key, space, name, icon, color, description, visibility, position) VALUES (?,?,?,?,?,?,?,?)',
          key,
          SPACE,
          f.name,
          f.icon || '◆',
          f.color || null,
          f.description || null,
          f.visibility || 'public',
          pos,
        );
        run('INSERT INTO conversations(subject, pole_id) VALUES (?, ?)', f.name, r.id);
        return r.id;
      });
      core.audit(req.user, 'pôle créé', f.name);
      res.status(201).json({ id, key });
    }),
  );
  router.patch(
    `${P}/poles/:key`,
    needSpace,
    h((req, res) => {
      const p = loadPole(req);
      if (!p.access.manage) throw new HttpError(403, 'Droits insuffisants');
      const f = poleFields(req.body, true);
      const keys = Object.keys(f);
      if (keys.length)
        run(`UPDATE poles SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => f[k]), p.id);
      if (f.name) run('UPDATE conversations SET subject = ? WHERE pole_id = ?', f.name, p.id);
      res.json({ ok: true });
    }),
  );
  router.delete(
    `${P}/poles/:key`,
    needSpace,
    needSpaceManage,
    h((req, res) => {
      const p = loadPole(req);
      if (str(req.body.confirm) !== p.name) throw new HttpError(400, 'Retape le nom exact du pôle pour confirmer');
      run('DELETE FROM poles WHERE id = ?', p.id);
      core.audit(req.user, 'pôle supprimé', p.name);
      res.json({ ok: true });
    }),
  );

  // Membres
  router.post(
    `${P}/poles/:key/members`,
    needSpace,
    h((req, res) => {
      const p = loadPole(req);
      if (!p.access.addMembers) throw new HttpError(403, 'Droits insuffisants');
      const uid = int(req.body.user_id, { required: true, name: 'Ninja' });
      const u = get('SELECT id, char_name, display_name FROM users WHERE id = ?', uid);
      if (!u) throw new HttpError(404, 'Ninja introuvable');
      const rank = req.body.rank ? oneOf(req.body.rank, RANKS, 'Rang') : 'membre';
      if (rank !== 'membre' && !p.access.manage) throw new HttpError(403, 'Seul le responsable nomme les cadres');
      run(
        `INSERT INTO pole_members(pole_id, user_id, rank, title) VALUES (?,?,?,?)
       ON CONFLICT(pole_id, user_id) DO UPDATE SET rank = excluded.rank, title = COALESCE(excluded.title, title)`,
        p.id,
        uid,
        rank,
        str(req.body.title, { max: 60 }),
      );
      logActivity(p.id, req.user, `${name(u)} rejoint le pôle (${rank}).`);
      core.notify(uid, `${p.name}`, `Tu fais maintenant partie du pôle (${rank}).`, `#/poles/${p.key}`);
      core.audit(req.user, 'membre de pôle ajouté', p.name, name(u));
      res.status(201).json({ ok: true });
    }),
  );
  router.patch(
    `${P}/poles/:key/members/:user`,
    needSpace,
    h((req, res) => {
      const p = loadPole(req);
      if (!p.access.manage) throw new HttpError(403, 'Droits insuffisants');
      const uid = Number(req.params.user);
      const m = get('SELECT * FROM pole_members WHERE pole_id = ? AND user_id = ?', p.id, uid);
      if (!m) throw new HttpError(404, "Ce ninja n'est pas membre du pôle");
      const rank = 'rank' in req.body ? oneOf(req.body.rank, RANKS, 'Rang') : m.rank;
      const title = 'title' in req.body ? str(req.body.title, { max: 60 }) : m.title;
      run('UPDATE pole_members SET rank = ?, title = ? WHERE pole_id = ? AND user_id = ?', rank, title, p.id, uid);
      if (rank !== m.rank) {
        const u = get('SELECT char_name, display_name FROM users WHERE id = ?', uid);
        logActivity(p.id, req.user, `${name(u)} passe ${rank}.`);
        core.audit(req.user, 'rang de pôle', p.name, `${name(u)} : ${m.rank} → ${rank}`);
      }
      res.json({ ok: true });
    }),
  );
  router.delete(
    `${P}/poles/:key/members/:user`,
    needSpace,
    h((req, res) => {
      const p = loadPole(req);
      const uid = Number(req.params.user);
      const m = get('SELECT * FROM pole_members WHERE pole_id = ? AND user_id = ?', p.id, uid);
      if (!m) throw new HttpError(404, "Ce ninja n'est pas membre du pôle");
      const self = uid === req.user.id;
      if (!self && !(p.access.manage || (p.access.addMembers && m.rank === 'membre')))
        throw new HttpError(403, 'Droits insuffisants');
      run('DELETE FROM pole_members WHERE pole_id = ? AND user_id = ?', p.id, uid);
      const u = get('SELECT char_name, display_name FROM users WHERE id = ?', uid);
      logActivity(p.id, req.user, `${name(u)} quitte le pôle.`);
      core.audit(req.user, 'membre de pôle retiré', p.name, name(u));
      res.json({ ok: true });
    }),
  );

  // Documents du pôle (procédures, comptes rendus, fiches de formation…)
  router.post(
    `${P}/poles/:key/docs`,
    needSpace,
    h((req, res) => {
      const p = loadPole(req);
      if (!p.access.rank && !p.access.cadre) throw new HttpError(403, 'Réservé aux membres du pôle');
      const acc = req.body.access ? oneOf(req.body.access, ['membres', 'cadres'], 'Accès') : 'membres';
      if (acc === 'cadres' && !p.access.cadre) throw new HttpError(403, 'Réservé aux cadres du pôle');
      const title = str(req.body.title, { max: 120, required: true, name: 'Titre' });
      const r = run(
        'INSERT INTO pole_docs(pole_id, title, body, access, author_id) VALUES (?,?,?,?,?)',
        p.id,
        title,
        str(req.body.body, { max: 20000 }),
        acc,
        req.user.id,
      );
      logActivity(p.id, req.user, `Nouveau document : ${title}${acc === 'cadres' ? ' (cadres)' : ''}.`);
      res.status(201).json({ id: r.id });
    }),
  );
  function loadDoc(req, p) {
    const d = get('SELECT * FROM pole_docs WHERE id = ? AND pole_id = ?', Number(req.params.id), p.id);
    if (!d || (d.access === 'cadres' && !p.access.cadre)) throw new HttpError(404, 'Document introuvable');
    if (d.author_id !== req.user.id && !p.access.cadre)
      throw new HttpError(403, "Seuls l'auteur et les cadres modifient ce document");
    return d;
  }
  router.patch(
    `${P}/poles/:key/docs/:id`,
    needSpace,
    h((req, res) => {
      const p = loadPole(req);
      const d = loadDoc(req, p);
      const f = {};
      if ('title' in req.body) f.title = str(req.body.title, { max: 120, required: true, name: 'Titre' });
      if ('body' in req.body) f.body = str(req.body.body, { max: 20000 });
      if ('access' in req.body) {
        f.access = oneOf(req.body.access, ['membres', 'cadres'], 'Accès');
        if (f.access === 'cadres' && !p.access.cadre) throw new HttpError(403, 'Réservé aux cadres du pôle');
      }
      const keys = Object.keys(f);
      if (keys.length)
        run(
          `UPDATE pole_docs SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`,
          ...keys.map((k) => f[k]),
          d.id,
        );
      res.json({ ok: true });
    }),
  );
  router.delete(
    `${P}/poles/:key/docs/:id`,
    needSpace,
    h((req, res) => {
      const p = loadPole(req);
      const d = loadDoc(req, p);
      run('DELETE FROM pole_docs WHERE id = ?', d.id);
      res.json({ ok: true });
    }),
  );

  if (cfg.diplomacy) {
    // ── Trésorerie ──────────────────────────────────────────────────────────────
    router.get(
      '/treasury',
      needSpace,
      h((req, res) => {
        if (!spaceAccess(req.user).treasury)
          throw new HttpError(403, 'Réservé au pôle administration et au commandement');
        const where = [];
        const params = [];
        if (req.query.category) {
          where.push('t.category = ?');
          params.push(String(req.query.category));
        }
        if (req.query.pole) {
          where.push('t.pole_id = ?');
          params.push(Number(req.query.pole));
        }
        const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
        const sum = (cond) => get(`SELECT COALESCE(SUM(amount), 0) AS n FROM treasury ${cond}`).n;
        res.json({
          balance: sum(''),
          month_in: sum("WHERE amount > 0 AND at >= date('now', 'start of month')"),
          month_out: -sum("WHERE amount < 0 AND at >= date('now', 'start of month')"),
          by_category: all(
            "SELECT COALESCE(category, 'Autre') AS category, SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END) AS income, SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END) AS spent FROM treasury GROUP BY 1 ORDER BY 2 + 3 DESC",
          ),
          moves: all(
            `SELECT t.*, p.name AS pole, u.char_name AS author FROM treasury t LEFT JOIN poles p ON p.id = t.pole_id LEFT JOIN users u ON u.id = t.author_id
                ${w} ORDER BY t.at DESC, t.id DESC LIMIT 300`,
            ...params,
          ),
          poles: all('SELECT id, name FROM poles WHERE space = ? ORDER BY position', SPACE),
          categories: getSetting('treasuryCategories') || [],
          can_manage: spaceAccess(req.user).treasuryWrite,
        });
      }),
    );
    router.post(
      '/treasury',
      needSpace,
      h((req, res) => {
        if (!spaceAccess(req.user).treasuryWrite) throw new HttpError(403, 'Droits insuffisants');
        const amount = int(req.body.amount, { required: true, min: -1e10, max: 1e10, name: 'Montant' });
        if (!amount) throw new HttpError(400, 'Le montant ne peut pas être nul');
        const label = str(req.body.label, { max: 200, required: true, name: 'Libellé' });
        const cats = getSetting('treasuryCategories') || [];
        const category = req.body.category ? oneOf(req.body.category, cats, 'Catégorie') : null;
        const at = req.body.at ? date(req.body.at).slice(0, 10) : new Date().toISOString().slice(0, 10);
        const r = run(
          'INSERT INTO treasury(amount, label, category, pole_id, author_id, at) VALUES (?,?,?,?,?,?)',
          amount,
          label,
          category,
          int(req.body.pole_id, { min: 1 }),
          req.user.id,
          at,
        );
        const fmt = `${amount > 0 ? '+' : '−'}${Math.abs(amount).toLocaleString('fr-FR')} ryô`;
        logActivity(poleIdOf('administration'), req.user, `Trésorerie : ${fmt} (${label}).`);
        core.audit(req.user, 'trésorerie', label, fmt);
        res.status(201).json({ id: r.id });
      }),
    );
    router.delete(
      '/treasury/:id',
      needSpace,
      h((req, res) => {
        if (!spaceAccess(req.user).treasuryWrite) throw new HttpError(403, 'Droits insuffisants');
        const t = get('SELECT * FROM treasury WHERE id = ?', Number(req.params.id));
        if (!t) throw new HttpError(404, 'Mouvement introuvable');
        run('DELETE FROM treasury WHERE id = ?', t.id);
        logActivity(
          poleIdOf('administration'),
          req.user,
          `Trésorerie : mouvement annulé (${t.label}, ${t.amount} ryô).`,
        );
        core.audit(req.user, 'trésorerie annulée', t.label, String(t.amount));
        res.json({ ok: true });
      }),
    );

    // ── Diplomatie : relations avec les autres villages ────────────────────────
    router.get(
      '/relations',
      needSpace,
      h((req, res) => {
        res.json({
          relations: all('SELECT * FROM relations ORDER BY name'),
          statuses: RELATION_STATUS,
          can_edit: spaceAccess(req.user).relationsEdit,
        });
      }),
    );
    function relationFields(body, partial) {
      const f = {};
      if (!partial || 'name' in body) f.name = str(body.name, { max: 60, required: true, name: 'Village' });
      if ('leader' in body) f.leader = str(body.leader, { max: 120 });
      if ('status' in body) f.status = oneOf(body.status, RELATION_STATUS, 'Statut');
      if ('summary' in body) f.summary = str(body.summary, { max: 4000 });
      return f;
    }
    router.post(
      '/relations',
      needSpace,
      h((req, res) => {
        if (!spaceAccess(req.user).relationsEdit) throw new HttpError(403, 'Droits insuffisants');
        const f = relationFields(req.body, false);
        if (get('SELECT 1 AS x FROM relations WHERE name = ?', f.name))
          throw new HttpError(409, 'Ce village est déjà suivi');
        const r = run(
          'INSERT INTO relations(name, leader, status, summary) VALUES (?,?,?,?)',
          f.name,
          f.leader || null,
          f.status || 'neutre',
          f.summary || null,
        );
        logActivity(null, req.user, `Nouveau village suivi : ${f.name}.`);
        res.status(201).json({ id: r.id });
      }),
    );
    router.patch(
      '/relations/:id',
      needSpace,
      h((req, res) => {
        if (!spaceAccess(req.user).relationsEdit) throw new HttpError(403, 'Droits insuffisants');
        const r = get('SELECT * FROM relations WHERE id = ?', Number(req.params.id));
        if (!r) throw new HttpError(404, 'Village introuvable');
        const f = relationFields(req.body, true);
        const keys = Object.keys(f);
        if (keys.length)
          run(
            `UPDATE relations SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`,
            ...keys.map((k) => f[k]),
            r.id,
          );
        if (f.status && f.status !== r.status) {
          logActivity(null, req.user, `${r.name} : relation ${r.status} → ${f.status}.`);
          core.audit(req.user, 'diplomatie', r.name, `${r.status} → ${f.status}`);
        }
        res.json({ ok: true });
      }),
    );
    router.delete(
      '/relations/:id',
      needSpace,
      h((req, res) => {
        if (!spaceAccess(req.user).relationsEdit) throw new HttpError(403, 'Droits insuffisants');
        run('DELETE FROM relations WHERE id = ?', Number(req.params.id));
        res.json({ ok: true });
      }),
    );
  } // fin des parties propres à la diplomatie

  router.access = access;
  router.spaceAccess = spaceAccess;
  router.space = SPACE;
  return router;
}

/** Note une action dans le fil d'un pôle, quel que soit son espace (utilisé par le bot Discord). */
function logActivity(poleId, user, text, kind = 'systeme') {
  const p = get('SELECT space FROM poles WHERE id = ?', poleId);
  run(
    'INSERT INTO pole_activity(pole_id, space, user_id, kind, text) VALUES (?,?,?,?,?)',
    poleId,
    p ? p.space : 'diplomatie',
    user ? user.id : null,
    kind,
    text,
  );
}

const diplomatie = buildSpace({
  space: 'diplomatie',
  prefix: '',
  label: 'la diplomatie',
  perms: { access: 'diplomacy.access', manage: 'diplomacy.manage' },
  diplomacy: true,
});
const militaire = buildSpace({
  space: 'militaire',
  prefix: '/militaire',
  label: "l'espace militaire",
  perms: { access: 'military.access', manage: 'military.manage' },
  diplomacy: false,
});

// Le routeur exporté sert les deux espaces ; spaceAccess/access restent ceux de la diplomatie
// (compatibilité), les autres espaces sont dans SPACES.
const router = require('express').Router();
router.use(diplomatie);
router.use(militaire);
router.access = (user, p) => (p.space === 'militaire' ? militaire : diplomatie).access(user, p);
router.spaceAccess = diplomatie.spaceAccess;
router.logActivity = logActivity;
router.SPACES = { diplomatie, militaire };
module.exports = router;
