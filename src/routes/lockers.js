// Casiers : l'espace de travail personnel de chacun, pour préparer sans rien publier.
//  - Instruction (Kunren) : les instructeurs, chefs et évaluateurs préparent leurs cours (objectifs, déroulé
//    minuté, exercices, questions), les partagent avec l'instruction s'ils le veulent, et programment une
//    séance directement depuis une préparation : le déroulé suit la séance.
//  - Diplomatie : chaque membre prépare ses formations, notes et listes de tâches. Rien n'est visible tant
//    qu'il ne le propose pas à un de ses pôles ; les cadres du pôle relisent, valident ou renvoient avec un mot,
//    et une préparation validée peut devenir un document du pôle.
const router = require('express').Router();
const { all, get, run } = require('../db');
const core = require('../core');
const poles = require('./poles');
const { h, needAuth, str, int, oneOf, HttpError } = require('../http');

const SPACES = ['kunren', 'diplomatie'];
const KINDS = ['preparation', 'note', 'taches'];
const TYPES = ['cours', 'entrainement', 'atelier', 'mise_en_situation', 'evaluation', 'formation'];
const SECTIONS = ['public', 'objectifs', 'etapes', 'points_cles', 'exercices', 'questions', 'materiel'];

/** Qui a un casier dans un espace. */
function canUse(user, space) {
  if (!user || user.status !== 'actif') return false;
  if (space === 'diplomatie') return poles.spaceAccess(user).enter;
  return core.can(user, 'event.create') || core.can(user, 'attendance.manage') || user.ledBattalions.length > 0;
}
const needSpace = (req, res, next) => {
  const space = String(req.params.space || '');
  if (!SPACES.includes(space)) return res.status(404).json({ error: 'Espace inconnu' });
  if (!req.user) return res.status(401).json({ error: 'Connexion requise' });
  if (!canUse(req.user, space))
    return res
      .status(403)
      .json({
        error:
          space === 'diplomatie' ? 'Casier réservé aux membres de la diplomatie' : "Casier réservé à l'instruction",
      });
  next();
};

// ── Contenu ─────────────────────────────────────────────────────────────────
const text = (v, max) => (v == null ? '' : String(v).slice(0, max));
function cleanData(kind, d = {}) {
  if (kind === 'note') return { texte: text(d.texte, 10000) };
  if (kind === 'taches')
    return {
      taches: (Array.isArray(d.taches) ? d.taches : [])
        .slice(0, 100)
        .map((t) => ({ texte: text(t && t.texte, 300), fait: !!(t && t.fait) }))
        .filter((t) => t.texte.trim()),
    };
  return {
    type: TYPES.includes(d.type) ? d.type : 'cours',
    public: text(d.public, 300),
    duree: Math.max(0, Math.min(600, Number(d.duree) || 0)),
    objectifs: text(d.objectifs, 3000),
    etapes: (Array.isArray(d.etapes) ? d.etapes : [])
      .slice(0, 30)
      .map((e) => ({
        titre: text(e && e.titre, 120),
        duree: Math.max(0, Math.min(300, Number(e && e.duree) || 0)),
        contenu: text(e && e.contenu, 2000),
      })),
    points_cles: text(d.points_cles, 3000),
    exercices: text(d.exercices, 3000),
    questions: text(d.questions, 3000),
    materiel: text(d.materiel, 2000),
    notes: text(d.notes, 4000),
  };
}
/** Avancement en % : sections remplies d'une préparation, tâches faites d'une liste. */
function progress(kind, d) {
  if (kind === 'taches')
    return d.taches && d.taches.length
      ? Math.round((d.taches.filter((t) => t.fait).length / d.taches.length) * 100)
      : 0;
  if (kind === 'note') return d.texte && d.texte.trim() ? 100 : 0;
  const filled = SECTIONS.filter((k) =>
    k === 'etapes' ? (d.etapes || []).some((e) => e.titre.trim()) : String(d[k] || '').trim(),
  ).length;
  return Math.round((filled / SECTIONS.length) * 100);
}
/** Texte lisible d'une préparation (document de pôle, description de séance). */
function toText(item) {
  const d = item.data;
  const out = [];
  const sec = (title, body) => {
    if (body && String(body).trim()) out.push(`${title}\n${String(body).trim()}`);
  };
  if (item.kind === 'note') return d.texte || '';
  if (item.kind === 'taches') return (d.taches || []).map((t) => `${t.fait ? '☑' : '☐'} ${t.texte}`).join('\n');
  const head = [d.public ? `Public : ${d.public}` : '', d.duree ? `Durée prévue : ${d.duree} min` : '']
    .filter(Boolean)
    .join('\n');
  if (head) out.push(head);
  sec('Objectifs', d.objectifs);
  if ((d.etapes || []).length)
    out.push(
      `Déroulé\n${d.etapes.map((e, i) => `${i + 1}. ${e.titre}${e.duree ? ` (${e.duree} min)` : ''}${e.contenu ? ` : ${e.contenu}` : ''}`).join('\n')}`,
    );
  sec('Points clés', d.points_cles);
  sec('Exercices et mises en situation', d.exercices);
  sec('Questions pour vérifier', d.questions);
  sec('Matériel et documents', d.materiel);
  return out.join('\n\n');
}

function load(id) {
  const it = get(
    `SELECT l.*, u.char_name, u.display_name, u.avatar, p.key AS pole_key, p.name AS pole, p.icon AS pole_icon, p.color AS pole_color,
                  r.char_name AS reviewer FROM locker_items l JOIN users u ON u.id = l.owner_id LEFT JOIN poles p ON p.id = l.pole_id
                  LEFT JOIN users r ON r.id = l.reviewer_id WHERE l.id = ?`,
    Number(id),
  );
  if (!it) throw new HttpError(404, 'Élément introuvable');
  it.data = core.parse(it.data, {});
  it.progress = progress(it.kind, it.data);
  return it;
}
/** Droits d'un joueur sur un élément de casier. */
function rights(user, it) {
  const own = user.id === it.owner_id;
  let read = own;
  let review = false;
  let cadre = false;
  if (it.space === 'diplomatie' && it.pole_id && it.status !== 'brouillon' && it.status !== 'prete') {
    const p = get('SELECT * FROM poles WHERE id = ?', it.pole_id);
    const a = p ? poles.access(user, p) : {};
    cadre = !!a.cadre;
    review = !own && cadre && it.status !== 'validee';
    read = read || cadre || (it.status === 'validee' && !!a.enter);
  }
  if (it.space === 'kunren' && it.status === 'proposee' && canUse(user, 'kunren')) read = true;
  const locked = it.space === 'diplomatie' && (it.status === 'proposee' || it.status === 'validee');
  return {
    own,
    read,
    edit: own && !locked,
    review,
    copy: read,
    publish: it.space === 'diplomatie' && it.status === 'validee' && (own || cadre),
    program: it.kind === 'preparation' && it.space === 'kunren' && read && canUse(user, 'kunren'),
  };
}
const summary = (it) => ({
  id: it.id,
  kind: it.kind,
  space: it.space,
  title: it.title,
  status: it.status,
  progress: it.progress,
  updated_at: it.updated_at,
  type: it.data.type || null,
  duree: it.data.duree || null,
  steps: (it.data.etapes || []).length,
  pole: it.pole || null,
  pole_key: it.pole_key || null,
  pole_icon: it.pole_icon || null,
  review_note: it.review_note || null,
  owner_id: it.owner_id,
  owner: it.char_name || it.display_name,
  avatar: it.avatar,
});
const loadMany = (sql, ...p) => all(sql, ...p).map((r) => load(r.id));

// ── Lecture ─────────────────────────────────────────────────────────────────
router.get(
  '/locker/:space',
  needSpace,
  h((req, res) => {
    const space = req.params.space;
    const mine = loadMany(
      'SELECT id FROM locker_items WHERE owner_id = ? AND space = ? ORDER BY updated_at DESC',
      req.user.id,
      space,
    ).map(summary);
    let shared = [];
    let reviews = [];
    let myPoles = [];
    if (space === 'kunren') {
      shared = loadMany(
        "SELECT id FROM locker_items WHERE space = 'kunren' AND status = 'proposee' AND owner_id != ? ORDER BY updated_at DESC LIMIT 60",
        req.user.id,
      ).map(summary);
    } else {
      const sp = poles.spaceAccess(req.user);
      const cadrePoles = all("SELECT * FROM poles WHERE space = 'diplomatie'")
        .filter((p) => poles.access(req.user, p).cadre)
        .map((p) => p.id);
      if (cadrePoles.length)
        reviews = loadMany(
          `SELECT id FROM locker_items WHERE space = 'diplomatie' AND status = 'proposee' AND owner_id != ? AND pole_id IN (${cadrePoles.map(() => '?').join(',')}) ORDER BY updated_at`,
          req.user.id,
          ...cadrePoles,
        ).map(summary);
      const memberPoles = all("SELECT * FROM poles WHERE space = 'diplomatie' ORDER BY position").filter(
        (p) => poles.access(req.user, p).enter,
      );
      if (memberPoles.length)
        shared = loadMany(
          `SELECT id FROM locker_items WHERE space = 'diplomatie' AND status = 'validee' AND owner_id != ? AND pole_id IN (${memberPoles.map(() => '?').join(',')}) ORDER BY updated_at DESC LIMIT 60`,
          req.user.id,
          ...memberPoles.map((p) => p.id),
        ).map(summary);
      myPoles = (sp.seeAll ? memberPoles : memberPoles.filter((p) => poles.access(req.user, p).rank)).map((p) => ({
        key: p.key,
        name: p.name,
        icon: p.icon,
      }));
    }
    res.json({ mine, shared, reviews, poles: myPoles });
  }),
);

router.get(
  '/locker/item/:id',
  needAuth,
  h((req, res) => {
    const it = load(req.params.id);
    const can = rights(req.user, it);
    if (!can.read) throw new HttpError(404, 'Élément introuvable');
    if (!can.own && it.data.notes !== undefined) delete it.data.notes; // les notes perso restent dans le casier
    res.json({ ...it, can, text: toText(it) });
  }),
);

// ── Écriture ────────────────────────────────────────────────────────────────
router.post(
  '/locker/:space',
  needSpace,
  h((req, res) => {
    const kind = oneOf(req.body.kind || 'preparation', KINDS, 'Type');
    const title = str(req.body.title, { max: 140, required: true, name: 'Titre' });
    const count = get('SELECT COUNT(*) AS n FROM locker_items WHERE owner_id = ?', req.user.id).n;
    if (count >= 300) throw new HttpError(400, "Casier plein (300 éléments) : supprime d'anciens éléments");
    const r = run(
      'INSERT INTO locker_items(owner_id, space, kind, title, data) VALUES (?,?,?,?,?)',
      req.user.id,
      req.params.space,
      kind,
      title,
      JSON.stringify(cleanData(kind, req.body.data)),
    );
    res.status(201).json({ id: r.id });
  }),
);

function loadOwn(req) {
  const it = load(req.params.id);
  if (it.owner_id !== req.user.id) throw new HttpError(403, "Ce casier n'est pas le tien");
  return it;
}
router.patch(
  '/locker/item/:id',
  needAuth,
  h((req, res) => {
    const it = loadOwn(req);
    if (
      it.space === 'diplomatie' &&
      (it.status === 'proposee' || it.status === 'validee') &&
      ('title' in req.body || 'data' in req.body || 'status' in req.body)
    ) {
      throw new HttpError(400, "Retire d'abord la proposition pour la modifier");
    }
    const title = 'title' in req.body ? str(req.body.title, { max: 140, required: true, name: 'Titre' }) : it.title;
    const data = 'data' in req.body ? cleanData(it.kind, req.body.data) : it.data;
    let status = it.status;
    if ('status' in req.body) status = oneOf(req.body.status, ['brouillon', 'prete'], 'État');
    run(
      "UPDATE locker_items SET title = ?, data = ?, status = ?, updated_at = datetime('now') WHERE id = ?",
      title,
      JSON.stringify(data),
      status,
      it.id,
    );
    res.json({ ok: true, progress: progress(it.kind, data), status });
  }),
);

router.post(
  '/locker/item/:id/propose',
  needAuth,
  h((req, res) => {
    const it = loadOwn(req);
    if (it.space === 'kunren') {
      run("UPDATE locker_items SET status = 'proposee', updated_at = datetime('now') WHERE id = ?", it.id);
      return res.json({ ok: true, status: 'proposee' });
    }
    const p = get("SELECT * FROM poles WHERE key = ? AND space = 'diplomatie'", String(req.body.pole || ''));
    if (!p || !poles.access(req.user, p).enter) throw new HttpError(400, 'Choisis un de tes pôles');
    run(
      "UPDATE locker_items SET status = 'proposee', pole_id = ?, review_note = NULL, reviewer_id = NULL, reviewed_at = NULL, updated_at = datetime('now') WHERE id = ?",
      p.id,
      it.id,
    );
    const cadres = all(
      "SELECT user_id FROM pole_members WHERE pole_id = ? AND rank IN ('responsable', 'adjoint')",
      p.id,
    )
      .map((m) => m.user_id)
      .filter((u) => u !== req.user.id);
    core.notify(
      cadres,
      `📥 À relire : ${it.title}`,
      `${req.user.char_name || req.user.display_name} propose une préparation au pôle ${p.name}.`,
      `#/diplomatie/casier/${it.id}`,
    );
    poles.logActivity(p.id, req.user, `propose une préparation à relire : « ${it.title} »`);
    res.json({ ok: true, status: 'proposee' });
  }),
);

router.post(
  '/locker/item/:id/withdraw',
  needAuth,
  h((req, res) => {
    const it = loadOwn(req);
    if (!['proposee', 'a_revoir', 'validee'].includes(it.status)) throw new HttpError(400, 'Rien à retirer');
    run("UPDATE locker_items SET status = 'prete', updated_at = datetime('now') WHERE id = ?", it.id);
    res.json({ ok: true, status: 'prete' });
  }),
);

router.post(
  '/locker/item/:id/review',
  needAuth,
  h((req, res) => {
    const it = load(req.params.id);
    if (!rights(req.user, it).review) throw new HttpError(403, 'Réservé aux cadres du pôle');
    const decision = oneOf(req.body.decision, ['validee', 'a_revoir'], 'Décision');
    const note = str(req.body.note, { max: 1000, required: decision === 'a_revoir', name: 'Remarque' });
    run(
      "UPDATE locker_items SET status = ?, review_note = ?, reviewer_id = ?, reviewed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
      decision,
      note,
      req.user.id,
      it.id,
    );
    core.notify(
      it.owner_id,
      decision === 'validee' ? `✅ Préparation validée : ${it.title}` : `✏ À revoir : ${it.title}`,
      note || `Validée par ${req.user.char_name || req.user.display_name}.`,
      `#/diplomatie/casier/${it.id}`,
    );
    poles.logActivity(
      it.pole_id,
      req.user,
      decision === 'validee'
        ? `valide la préparation « ${it.title} »`
        : `renvoie la préparation « ${it.title} » pour la revoir`,
    );
    res.json({ ok: true, status: decision });
  }),
);

router.post(
  '/locker/item/:id/publish',
  needAuth,
  h((req, res) => {
    const it = load(req.params.id);
    const can = rights(req.user, it);
    if (it.space !== 'diplomatie' || it.status !== 'validee' || !it.pole_id)
      throw new HttpError(400, 'Seule une préparation validée devient un document du pôle');
    const p = get('SELECT * FROM poles WHERE id = ?', it.pole_id);
    if (!can.publish) throw new HttpError(403, 'Droits insuffisants');
    const r = run(
      'INSERT INTO pole_docs(pole_id, title, body, access, author_id) VALUES (?,?,?,?,?)',
      p.id,
      it.title.slice(0, 120),
      toText(it).slice(0, 20000),
      'membres',
      it.owner_id,
    );
    poles.logActivity(p.id, req.user, `publie « ${it.title} » dans les documents du pôle`);
    res.status(201).json({ id: r.id, pole: p.key });
  }),
);

router.post(
  '/locker/item/:id/copy',
  needAuth,
  h((req, res) => {
    const it = load(req.params.id);
    if (!rights(req.user, it).copy) throw new HttpError(404, 'Élément introuvable');
    const space = canUse(req.user, it.space) ? it.space : null;
    if (!space) throw new HttpError(403, 'Pas de casier dans cet espace');
    const data = { ...it.data };
    if (it.owner_id !== req.user.id) delete data.notes; // les notes perso de l'auteur ne suivent pas la copie
    const r = run(
      'INSERT INTO locker_items(owner_id, space, kind, title, data) VALUES (?,?,?,?,?)',
      req.user.id,
      space,
      it.kind,
      `${it.title} (copie)`.slice(0, 140),
      JSON.stringify(data),
    );
    res.status(201).json({ id: r.id });
  }),
);

router.delete(
  '/locker/item/:id',
  needAuth,
  h((req, res) => {
    const it = loadOwn(req);
    run('DELETE FROM locker_items WHERE id = ?', it.id);
    res.json({ ok: true });
  }),
);

/** Déroulé d'une préparation à joindre à une séance (lecture vérifiée). */
function planFrom(user, id) {
  const it = load(id);
  if (it.kind !== 'preparation' || !rights(user, it).read) throw new HttpError(400, 'Préparation introuvable');
  const d = it.data;
  return {
    source_id: it.id,
    source_title: it.title,
    objectifs: d.objectifs,
    etapes: d.etapes,
    points_cles: d.points_cles,
    exercices: d.exercices,
    questions: d.questions,
    materiel: d.materiel,
    duree: d.duree,
  };
}

router.canUse = canUse;
router.planFrom = planFrom;
router.toText = toText;
module.exports = router;
