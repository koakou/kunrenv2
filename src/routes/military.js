// Espace Militaire : tableau de bord qui relie l'espace (pôles Instruction militaire, Reconnaissance,
// Opérations militaires) au reste de Kunren : opérations en cours, escouades et captures de drapeau,
// prochains cours militaires et bataillons de renseignement.
// Les pôles, membres, documents et salons sont gérés par poles.js (même code que la Diplomatie).
const router = require('express').Router();
const { all } = require('../db');
const { h } = require('../http');
const poles = require('./poles');

/** Catégories de cours affichées dans l'espace militaire. */
const MILITARY_CATEGORIES = ['instruction_militaire', 'reconnaissance', 'capture_drapeau', 'tactique'];

const needMilitary = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Connexion requise' });
  if (!poles.SPACES.militaire.spaceAccess(req.user).enter)
    return res.status(403).json({ error: "Espace réservé aux membres de l'espace militaire" });
  next();
};

router.get(
  '/militaire/overview',
  needMilitary,
  h((req, res) => {
    const ph = MILITARY_CATEGORIES.map(() => '?').join(',');
    const now = new Date().toISOString();
    res.json({
      categories: MILITARY_CATEGORIES,
      operations: all(
        `SELECT o.id, o.kind, o.name, o.starts_at, o.location, o.status, o.rank,
          (SELECT COUNT(*) FROM operation_members m WHERE m.operation_id = o.id) AS mobilized
         FROM operations o WHERE o.status IN ('planifiee', 'en_cours') ORDER BY o.starts_at LIMIT 8`,
      ),
      squads: all(
        `SELECT s.id, s.name, s.purpose, u.char_name AS leader, COUNT(m.user_id) AS members, IFNULL(SUM(x.xp), 0) AS xp
         FROM squads s LEFT JOIN users u ON u.id = s.leader_id LEFT JOIN squad_members m ON m.squad_id = s.id
         LEFT JOIN users x ON x.id = m.user_id GROUP BY s.id ORDER BY xp DESC LIMIT 12`,
      ),
      events: all(
        `SELECT e.id, e.title, e.starts_at, e.location, e.capacity, c.category, c.title AS course, u.char_name AS instructor,
          (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status = 'inscrit') AS registered
         FROM events e JOIN courses c ON c.id = e.course_id LEFT JOIN users u ON u.id = e.instructor_id
         WHERE e.status = 'prevu' AND e.starts_at >= ? AND c.category IN (${ph}) ORDER BY e.starts_at LIMIT 10`,
        now,
        ...MILITARY_CATEGORIES,
      ),
      courses: all(
        `SELECT id, title, category, level FROM courses WHERE active = 1 AND category IN (${ph}) ORDER BY category, title`,
        ...MILITARY_CATEGORIES,
      ),
      battalions: all(
        `SELECT b.id, b.name, b.sigle, b.color, b.category,
          (SELECT COUNT(*) FROM assignments a WHERE a.battalion_id = b.id AND a.end_at IS NULL) AS members
         FROM battalions b WHERE b.status = 'actif' AND b.visibility != 'staff' AND (b.category LIKE 'Renseign%' OR b.category = 'Combat')
         ORDER BY b.category, b.name`,
      ),
    });
  }),
);

module.exports = router;
