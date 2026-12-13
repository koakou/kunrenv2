// Base de données SQLite (module natif node:sqlite, aucune compilation nécessaire).
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const cfg = require('../config');

const DB_FILE = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'kunren.db');
if (DB_FILE !== ':memory:') fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT UNIQUE COLLATE NOCASE,
  password_hash TEXT,
  discord_id TEXT UNIQUE,
  display_name TEXT NOT NULL,
  avatar TEXT,
  status TEXT NOT NULL DEFAULT 'actif',          -- actif | suspendu
  char_name TEXT, clan_id INTEGER REFERENCES clans(id) ON DELETE SET NULL,
  grade TEXT, chakra TEXT NOT NULL DEFAULT '[]', specialties TEXT NOT NULL DEFAULT '[]',
  gifts TEXT, bio TEXT, story TEXT, path TEXT,
  fiche_status TEXT NOT NULL DEFAULT 'brouillon', -- brouillon | a_valider | valide | refuse
  fiche_reason TEXT,
  xp INTEGER NOT NULL DEFAULT 0,
  ics_token TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login TEXT
);
CREATE TABLE IF NOT EXISTS user_roles (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  PRIMARY KEY (user_id, role)
);
CREATE TABLE IF NOT EXISTS role_permissions (role TEXT NOT NULL, perm TEXT NOT NULL, PRIMARY KEY (role, perm));
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS clans (
  id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, gifts TEXT, description TEXT
);
CREATE TABLE IF NOT EXISTS families (
  id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, kind TEXT, description TEXT
);
CREATE TABLE IF NOT EXISTS staff_notes (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL, content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS battalions (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'special', -- base | special
  description TEXT, conditions TEXT, max_members INTEGER, color TEXT DEFAULT '#0a3f30',
  chief_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  visibility TEXT NOT NULL DEFAULT 'public',     -- public | members | staff
  status TEXT NOT NULL DEFAULT 'actif',          -- actif | ferme
  req_grade TEXT, req_chakra TEXT, req_course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
  discord_role_id TEXT, merged_into INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS assignments (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  battalion_id INTEGER NOT NULL REFERENCES battalions(id) ON DELETE CASCADE,
  start_at TEXT NOT NULL DEFAULT (datetime('now')), end_at TEXT,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL, reason TEXT, end_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_assign_active ON assignments(user_id, end_at);
CREATE TABLE IF NOT EXISTS courses (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT,
  category TEXT NOT NULL DEFAULT 'cours',          -- academie | cours | formation
  official INTEGER NOT NULL DEFAULT 1,             -- 1 officiel, 0 communautaire
  chakra TEXT, specialty TEXT, min_grade TEXT,
  unlock_battalion_id INTEGER REFERENCES battalions(id) ON DELETE SET NULL,
  unlock_grade TEXT, grants_ninja INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'cours',   -- cours | entrainement
  course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
  battalion_id INTEGER REFERENCES battalions(id) ON DELETE SET NULL,
  title TEXT NOT NULL, description TEXT, starts_at TEXT NOT NULL, duration_min INTEGER NOT NULL DEFAULT 60,
  location TEXT, capacity INTEGER, instructor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  series_id TEXT, status TEXT NOT NULL DEFAULT 'prevu',          -- prevu | annule | termine
  members_only INTEGER NOT NULL DEFAULT 0, reminded INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_events_start ON events(starts_at);
CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'inscrit',   -- inscrit | attente | annule
  presence TEXT, note TEXT, comment TEXT, validated INTEGER NOT NULL DEFAULT 0, xp_awarded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(event_id, user_id)
);
CREATE TABLE IF NOT EXISTS course_completions (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  validated_by INTEGER REFERENCES users(id) ON DELETE SET NULL, at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, course_id)
);
CREATE TABLE IF NOT EXISTS scouting (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  comment TEXT NOT NULL, strengths TEXT, targets TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'signale',   -- signale | reetude | convoque | accepte | refuse
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS tests (
  id INTEGER PRIMARY KEY, battalion_id INTEGER NOT NULL REFERENCES battalions(id) ON DELETE CASCADE,
  title TEXT NOT NULL, instructions TEXT, questions TEXT NOT NULL DEFAULT '[]',
  duration_min INTEGER, deadline_days INTEGER DEFAULT 7, pass_score INTEGER DEFAULT 50,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  battalion_id INTEGER NOT NULL REFERENCES battalions(id) ON DELETE CASCADE,
  origin TEXT NOT NULL DEFAULT 'candidature', scouting_id INTEGER REFERENCES scouting(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'en_attente', -- en_attente | test | rendu | accepte | refuse | retire
  motivation TEXT, decision_reason TEXT, decided_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  test_id INTEGER REFERENCES tests(id) ON DELETE SET NULL, test_deadline TEXT,
  answers TEXT, started_at TEXT, submitted_at TEXT, auto_score INTEGER, max_score INTEGER,
  final_score INTEGER, reviewer_id INTEGER REFERENCES users(id) ON DELETE SET NULL, review_comment TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS operations (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'guerre',   -- guerre | capture | mission
  name TEXT NOT NULL, starts_at TEXT, location TEXT, objectives TEXT,
  status TEXT NOT NULL DEFAULT 'planifiee',  -- planifiee | en_cours | terminee | annulee
  target_name TEXT, target_status TEXT,      -- capture : en_fuite | localisee | capturee | ramenee | perdue
  report TEXT, losses TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS operation_battalions (
  operation_id INTEGER NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
  battalion_id INTEGER NOT NULL REFERENCES battalions(id) ON DELETE CASCADE,
  at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (operation_id, battalion_id)
);
CREATE TABLE IF NOT EXISTS operation_members (
  operation_id INTEGER NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  response TEXT NOT NULL DEFAULT 'en_attente', -- en_attente | present | absent
  role TEXT, means TEXT, distinction TEXT, PRIMARY KEY (operation_id, user_id)
);
CREATE TABLE IF NOT EXISTS squads (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, purpose TEXT,
  leader_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  battalion_id INTEGER REFERENCES battalions(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS squad_members (
  squad_id INTEGER NOT NULL REFERENCES squads(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (squad_id, user_id)
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL, body TEXT, link TEXT, read_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read_at);
CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY, battalion_id INTEGER REFERENCES battalions(id) ON DELETE CASCADE,
  title TEXT NOT NULL, body TEXT, pinned INTEGER NOT NULL DEFAULT 0,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS badges (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT, icon TEXT DEFAULT '🎖',
  rule_type TEXT, rule_value INTEGER        -- presences | xp | operations | null (manuel)
);
CREATE TABLE IF NOT EXISTS user_badges (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_id INTEGER NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
  awarded_by INTEGER REFERENCES users(id) ON DELETE SET NULL, reason TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (user_id, badge_id)
);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY, actor_id INTEGER, actor_name TEXT, action TEXT NOT NULL,
  target TEXT, details TEXT, at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Pôles (diplomatie, administration, recrutement…) : membres avec un rang, activité, documents
CREATE TABLE IF NOT EXISTS poles (
  id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, space TEXT NOT NULL DEFAULT 'diplomatie',
  name TEXT NOT NULL, icon TEXT, color TEXT, description TEXT,
  visibility TEXT NOT NULL DEFAULT 'public',       -- public | prive (visible des seuls membres)
  position INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS pole_members (
  pole_id INTEGER NOT NULL REFERENCES poles(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rank TEXT NOT NULL DEFAULT 'membre',             -- responsable | adjoint | membre
  title TEXT, joined_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (pole_id, user_id)
);
CREATE TABLE IF NOT EXISTS pole_activity (
  id INTEGER PRIMARY KEY, pole_id INTEGER REFERENCES poles(id) ON DELETE CASCADE,   -- vide = fil général de l'espace
  space TEXT NOT NULL DEFAULT 'diplomatie',
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, kind TEXT NOT NULL DEFAULT 'rapport',
  text TEXT NOT NULL, at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_pole_activity ON pole_activity(pole_id, id);
CREATE TABLE IF NOT EXISTS pole_docs (
  id INTEGER PRIMARY KEY, pole_id INTEGER NOT NULL REFERENCES poles(id) ON DELETE CASCADE,
  title TEXT NOT NULL, body TEXT, access TEXT NOT NULL DEFAULT 'membres',   -- membres | cadres
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Trésorerie du village : un mouvement = une entrée (+) ou une sortie (−) en ryô
CREATE TABLE IF NOT EXISTS treasury (
  id INTEGER PRIMARY KEY, amount INTEGER NOT NULL, label TEXT NOT NULL, category TEXT,
  pole_id INTEGER REFERENCES poles(id) ON DELETE SET NULL, author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Relations diplomatiques avec les autres villages
CREATE TABLE IF NOT EXISTS relations (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, leader TEXT, status TEXT NOT NULL DEFAULT 'neutre',
  summary TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Messagerie : conversations privées, et un salon par pôle (pole_id)
CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY, subject TEXT, pole_id INTEGER UNIQUE REFERENCES poles(id) ON DELETE CASCADE,
  space TEXT UNIQUE,                                 -- salon général d'un espace (ex. diplomatie)
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), last_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS conversation_members (
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_id INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (conversation_id, user_id)
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY, conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, body TEXT NOT NULL, at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_messages ON messages(conversation_id, id);
`;
db.exec(SCHEMA);

// ── Migrations ─────────────────────────────────────────────────────────────
// Pour ajouter une colonne à une base qui existe déjà, ajoute une ligne ici.
// Elle n'est appliquée que si la colonne manque, donc on peut relancer sans risque.
// Exemple : addColumn('battalions', 'devise', 'TEXT');
function addColumn(table, column, type) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}
addColumn('users', 'last_seen_at', 'TEXT');   // activité en temps réel (pôles, annuaire)
addColumn('users', 'family_id', 'INTEGER REFERENCES families(id) ON DELETE SET NULL');
addColumn('users', 'discord_dm_off', 'INTEGER NOT NULL DEFAULT 0');  // refus des messages privés du bot

// v1.5 : casiers (préparations de cours et de formations, notes, listes) et notifications push
db.exec(`
CREATE TABLE IF NOT EXISTS locker_items (
  id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  space TEXT NOT NULL DEFAULT 'kunren',            -- kunren (instruction) | diplomatie
  kind TEXT NOT NULL DEFAULT 'preparation',       -- preparation | note | taches
  title TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'brouillon',       -- brouillon | prete | proposee | a_revoir | validee
  pole_id INTEGER REFERENCES poles(id) ON DELETE SET NULL,     -- pôle à qui la préparation est proposée
  review_note TEXT, reviewer_id INTEGER REFERENCES users(id) ON DELETE SET NULL, reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_locker_owner ON locker_items(owner_id, space);
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);
addColumn('events', 'plan', 'TEXT');                 // déroulé préparé (JSON) : objectifs, étapes minutées, matériel
addColumn('announcements', 'flash_until', 'TEXT');   // annonce flash : bandeau en haut du site jusqu'à cette date
addColumn('announcements', 'link', 'TEXT');          // page ouverte par le bandeau (ex. un appel à candidatures)

// Appels à candidatures des sections du village (v1.6) : une annonce, des conditions, des questions ;
// les recruteurs nommés lisent les candidatures, les étudient et décident.
db.exec(`
CREATE TABLE IF NOT EXISTS calls (
  id INTEGER PRIMARY KEY, section TEXT NOT NULL, title TEXT NOT NULL, icon TEXT, body TEXT,
  min_grade TEXT, conditions TEXT NOT NULL DEFAULT '[]', questions TEXT NOT NULL DEFAULT '[]',
  places INTEGER, closes_at TEXT,
  status TEXT NOT NULL DEFAULT 'brouillon',          -- brouillon | ouvert | clos
  published_at TEXT, created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS call_recruiters (
  call_id INTEGER NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (call_id, user_id)
);
CREATE TABLE IF NOT EXISTS call_applications (
  id INTEGER PRIMARY KEY, call_id INTEGER NOT NULL REFERENCES calls(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  answers TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'envoyee',            -- envoyee | etude | entretien | retenue | refusee | retiree
  message TEXT,                                      -- message au candidat : motif du refus, rendez-vous d'entretien…
  notes TEXT,                                        -- notes privées des recruteurs, jamais montrées au candidat
  decided_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (call_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_call_apps ON call_applications(call_id, status);
`);

// ── Helpers ────────────────────────────────────────────────────────────────
const stmtCache = new Map();
function prep(sql) {
  let s = stmtCache.get(sql);
  if (!s) { s = db.prepare(sql); stmtCache.set(sql, s); }
  return s;
}
const clean = (params) => params.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
const all = (sql, ...p) => prep(sql).all(...clean(p)).map((r) => ({ ...r }));
const get = (sql, ...p) => { const r = prep(sql).get(...clean(p)); return r ? { ...r } : undefined; };
const run = (sql, ...p) => { const r = prep(sql).run(...clean(p)); return { changes: Number(r.changes), id: Number(r.lastInsertRowid) }; };
function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// ── Réglages ───────────────────────────────────────────────────────────────
const OLD_WELCOME_TEXT = 'Bienvenue sur la plateforme des bataillons. Suis des cours, rejoins un bataillon et sers le village.';
const WELCOME_TEXT = "Bienvenue au quartier des bataillons. Suis l'enseignement des instructeurs, rejoins un bataillon et sers le village.";
const DEFAULT_SETTINGS = {
  siteName: cfg.siteName,
  siteKanji: cfg.siteKanji,
  village: cfg.village,
  kage: cfg.kage,
  treasuryCategories: ['Missions', 'Impôts et taxes', 'Salaires', 'Équipement', 'Diplomatie', 'Dons', 'Autre'],
  grades: cfg.grades,
  chakraNatures: cfg.chakraNatures,
  specialties: cfg.specialties,
  paths: cfg.paths,
  secondNatureMinGrade: cfg.secondNatureMinGrade,
  evalScale: cfg.evalScale,
  courseCategories: cfg.courseCategories,
  operationKinds: cfg.operationKinds,
  xpPerPresence: cfg.xpPerPresence,
  xpBonusByNote: cfg.xpBonusByNote,
  autoAssignRule: 'equilibre',       // equilibre | manuel
  maxSpecialPerNinja: 2,
  testCorrector: 'commandement',     // commandement | chef | instructeur
  chefsDecide: true,                 // les chefs valident les candidatures de leur bataillon
  autoSendTest: true,                // le test part automatiquement à la candidature
  allowSelfRegister: true,
  maintenance: false,
  maintenanceMessage: 'Le site est en maintenance, revenez bientôt.',
  discordWebhook: '',
  reminderMinutes: 60,
  welcomeText: WELCOME_TEXT,
};
function getSetting(key) {
  const r = get('SELECT value FROM settings WHERE key = ?', key);
  if (!r) return DEFAULT_SETTINGS[key];
  try { return JSON.parse(r.value); } catch { return r.value; }
}
function setSetting(key, value) {
  run('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
}
/** Tous les réglages modifiables. Les clés qui commencent par « _ » (clés de chiffrement…) restent internes. */
function allSettings() {
  const out = { ...DEFAULT_SETTINGS };
  for (const r of all("SELECT key, value FROM settings WHERE key NOT LIKE '\\_%' ESCAPE '\\'")) { try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = r.value; } }
  return out;
}

// ── Seed ───────────────────────────────────────────────────────────────────
function seed() {
  const { DEFAULT_ROLE_PERMS } = require('./perms');
  if (!get('SELECT 1 AS x FROM role_permissions LIMIT 1')) {
    for (const [role, perms] of Object.entries(DEFAULT_ROLE_PERMS)) for (const p of perms) run('INSERT OR IGNORE INTO role_permissions(role, perm) VALUES (?, ?)', role, p);
  }
  // Droits ajoutés en v1.3 (pôles, trésorerie, diplomatie) : une seule fois, pour ne pas écraser la matrice réglée à la main
  if ((getSetting('permsVersion') || 1) < 2) {
    const { PERMS_V2 } = require('./perms');
    for (const [role, perms] of Object.entries(PERMS_V2)) for (const p of perms) run('INSERT OR IGNORE INTO role_permissions(role, perm) VALUES (?, ?)', role, p);
    setSetting('permsVersion', 2);
  }
  // Droits ajoutés en v1.6 (appels à candidatures), même principe
  if ((getSetting('permsVersion') || 1) < 3) {
    const { PERMS_V3 } = require('./perms');
    for (const [role, perms] of Object.entries(PERMS_V3)) for (const p of perms) run('INSERT OR IGNORE INTO role_permissions(role, perm) VALUES (?, ?)', role, p);
    setSetting('permsVersion', 3);
  }
  if (!get('SELECT 1 AS x FROM clans LIMIT 1')) for (const c of cfg.defaultClans) run('INSERT INTO clans(name, gifts) VALUES (?, ?)', c.name, c.gifts);
  // Lore Zenkai, appliqué une seule fois par version (un clan ou une famille supprimé à la main ne revient pas au redémarrage)
  const lore = getSetting('loreVersion') || 0;
  if (lore < 1) {
    // Clans absents du serveur retirés s'ils ne sont portés par personne, clans manquants ajoutés
    for (const name of cfg.removedClans || []) run('DELETE FROM clans WHERE name = ? AND id NOT IN (SELECT clan_id FROM users WHERE clan_id IS NOT NULL)', name);
    for (const c of cfg.defaultClans) if (!get('SELECT 1 AS x FROM clans WHERE name = ?', c.name)) run('INSERT INTO clans(name, gifts) VALUES (?, ?)', c.name, c.gifts);
  }
  if (lore < 2) {
    for (const f of cfg.defaultFamilies || []) if (!get('SELECT 1 AS x FROM families WHERE name = ?', f.name)) run('INSERT INTO families(name, kind, description) VALUES (?,?,?)', f.name, f.kind, f.description);
  }
  if (lore < 2) setSetting('loreVersion', 2);
  if (lore < 3) {
    // Immersion : moins de références directes à l'œuvre d'origine, vocabulaire du village
    run("UPDATE badges SET name = 'Flamme du village' WHERE name = 'Feu de la volonté'");
    run("UPDATE badges SET name = 'Distinction d''honneur' WHERE name = 'Distinction du Hokage'");
    run("UPDATE badges SET description = replace(description, ' XP', ' points de mérite') WHERE rule_type = 'xp' AND description LIKE '% XP'");
    if (getSetting('welcomeText') === OLD_WELCOME_TEXT) setSetting('welcomeText', WELCOME_TEXT);
    setSetting('loreVersion', 3);
  }
  if (!get('SELECT 1 AS x FROM poles LIMIT 1')) {
    cfg.defaultPoles.forEach((p, i) => {
      const r = run('INSERT INTO poles(key, space, name, icon, color, description, position) VALUES (?,?,?,?,?,?,?)', p.key, p.space, p.name, p.icon, p.color, p.description, i);
      run('INSERT INTO conversations(subject, pole_id) VALUES (?, ?)', p.name, r.id);
    });
  }
  if (!get("SELECT 1 AS x FROM conversations WHERE space = 'diplomatie'")) run("INSERT INTO conversations(subject, space) VALUES ('Diplomatie : salon général', 'diplomatie')");
  if (!get('SELECT 1 AS x FROM relations LIMIT 1')) for (const n of cfg.defaultRelations) run('INSERT INTO relations(name) VALUES (?)', n);
  if (!get('SELECT 1 AS x FROM battalions LIMIT 1')) {
    for (const b of cfg.defaultBattalions) {
      run('INSERT INTO battalions(name, kind, description, color, visibility, req_chakra, conditions) VALUES (?,?,?,?,?,?,?)',
        b.name, b.kind, b.description, b.color, b.visibility || 'public', b.reqChakra || null,
        b.kind === 'special' ? 'Être repéré par un instructeur ou candidater, puis réussir le test écrit.' : 'Affectation automatique à la sortie de l\'académie.');
    }
  }
  if (!get('SELECT 1 AS x FROM badges LIMIT 1')) {
    const badges = [
      ['Premier pas', 'Première présence à un cours', '🌱', 'presences', 1],
      ['Assidu', '10 présences', '📜', 'presences', 10],
      ['Vétéran de l\'entraînement', '50 présences', '🏯', 'presences', 50],
      ['Ninja confirmé', '500 points de mérite', '🔥', 'xp', 500],
      ['Flamme du village', '2 000 points de mérite', '🍃', 'xp', 2000],
      ['Baptême du feu', 'Première opération', '⚔', 'operations', 1],
      ['Distinction d\'honneur', 'Remise manuelle par le commandement', '🏅', null, null],
    ];
    for (const b of badges) run('INSERT INTO badges(name, description, icon, rule_type, rule_value) VALUES (?,?,?,?,?)', ...b);
  }
  // Cours de base
  if (!get('SELECT 1 AS x FROM courses LIMIT 1')) {
    const med = get('SELECT id FROM battalions WHERE name = ?', cfg.battalionName('medical'));
    const cap = get('SELECT id FROM battalions WHERE name = ?', cfg.battalionName('capture'));
    const courses = [
      ['Fin d\'académie : examen pratique', 'Valide la sortie de l\'académie : le ninja obtient son accès et rejoint un bataillon de base.', 'academie', 1, null, null, null, 1],
      ['Premiers soins sur le terrain', 'Bandages, points vitaux, stabiliser un blessé sous la pression.', 'formation', 1, null, 'Guérisseur', med && med.id, 0],
      ['Ninjutsu médical : Shôsen', 'Initiation à la paume mystique. Contrôle fin du chakra requis.', 'formation', 1, null, 'Guérisseur', med && med.id, 0],
      ['Contrôle du chakra', 'Marche sur les arbres et sur l\'eau. Cours ouvert à tous.', 'cours', 1, null, null, null, 0],
      ['Immobilisation et capture', 'Techniques de contention, sceaux, travail en binôme.', 'formation', 1, null, 'Capture', cap && cap.id, 0],
      ['Katon : maîtrise du souffle', 'Puissance et précision des techniques de feu.', 'cours', 1, 'Katon', null, null, 0],
      ['Doton : murs et repli', 'Construire un mur de terre rapidement pour couvrir une retraite.', 'cours', 1, 'Doton', 'Fumigènes', null, 0],
      ['Taijutsu du matin', 'Séance communautaire, ouverte à tous les niveaux.', 'cours', 0, null, null, null, 0],
    ];
    for (const c of courses) run('INSERT INTO courses(title, description, category, official, chakra, specialty, unlock_battalion_id, grants_ninja) VALUES (?,?,?,?,?,?,?,?)', ...c);
    if (med) {
      const q = [
        { type: 'qcm', text: 'Un allié saigne abondamment à la cuisse. Que fais-tu en premier ?', choices: ['Je continue le combat', 'Je comprime la plaie et je le mets à couvert', 'Je lui donne une pilule du soldat'], answer: 1, points: 2 },
        { type: 'qcm', text: 'Quelle technique sert à refermer une plaie ?', choices: ['Shôsen no jutsu', 'Kage bunshin', 'Kawarimi'], answer: 0, points: 2 },
        { type: 'ouverte', text: 'Décris comment tu organiserais un poste de soins pendant une bataille.', points: 6 },
      ];
      run('INSERT INTO tests(battalion_id, title, instructions, questions, duration_min, deadline_days, pass_score) VALUES (?,?,?,?,?,?,?)',
        med.id, 'Test d\'entrée du bataillon médical', 'Réponds seul, sans aide. Les questions ouvertes sont corrigées à la main.', JSON.stringify(q), 30, 7, 50);
    }
  }
}

module.exports = { db, addColumn, all, get, run, tx, getSetting, setSetting, allSettings, DEFAULT_SETTINGS, seed, DB_FILE };
