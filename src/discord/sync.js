// Rôles Discord → fiche Kunren. Règles partagées par la connexion Discord, le bot (en direct) et la commande /sync.
// Deux sources de correspondances, cumulées : la page Administration › Rôles Discord (réglage discordRoleMap)
// et la variable ROLE_MAP=idRole:type:valeur,… (types : role, grade, chakra, maitrise, pouvoir, battalion, clan, famille, pole, conseil).
const { all, get, run, getSetting } = require('../db');
const core = require('../core');
const { ROLES } = require('../perms');

const TYPES = ['role', 'grade', 'chakra', 'maitrise', 'pouvoir', 'battalion', 'clan', 'famille', 'pole', 'conseil'];

function roleMap() {
  const env = (process.env.ROLE_MAP || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [id, type, ...rest] = s.split(':');
      return { id: String(id || '').trim(), type: String(type || '').trim(), value: rest.join(':').trim() };
    });
  return [...env, ...(getSetting('discordRoleMap') || [])]
    .map((m) => ({ ...m, id: String(m.id || '') }))
    .filter((m) => m.id && TYPES.includes(m.type) && m.value);
}

/** Retrouve une ligne par identifiant (valeur numérique) ou par nom. */
function byIdOrName(table, value) {
  return /^\d+$/.test(String(value))
    ? get(`SELECT id, name FROM ${table} WHERE id = ?`, Number(value))
    : get(`SELECT id, name FROM ${table} WHERE name = ?`, value);
}

/**
 * Applique les rôles Discord d'un membre à son compte Kunren.
 * Ajoute toujours ; ne retire (clan, famille, place de simple membre dans un pôle) que si l'option
 * « retirer quand le rôle disparaît » est active. Rôles du site, grade, natures et bataillons ne sont jamais retirés.
 * @param {number} userId compte Kunren relié
 * @param {string[]} roleIds rôles actuels du membre sur le serveur
 * @param {{removed?: string[], authoritative?: boolean, source?: string}} [opts]
 *   removed : rôles qui viennent d'être retirés (bot) ; authoritative : tout rôle de la liste absent compte comme retiré
 * @returns {string[]} les changements, lisibles
 */
function applyRoles(userId, roleIds, { removed = [], authoritative = false, source = 'Discord' } = {}) {
  const user = core.loadUser(userId);
  if (!user || user.status === 'suspendu') return [];
  const has = new Set((roleIds || []).map(String));
  const map = roleMap();
  const matched = map.filter((m) => has.has(m.id));
  const changes = [];
  const name = user.char_name || user.display_name;

  // Rôles du site
  for (const m of matched.filter((x) => x.type === 'role')) {
    const role = ROLES.find((r) => r.key === m.value);
    if (!role) continue;
    const had = user.roles.includes(role.key);
    if (role.key === 'ninja') core.promoteToNinja(user.id, null, 'Rôle Discord');
    else if (!had) run('INSERT OR IGNORE INTO user_roles(user_id, role) VALUES (?,?)', user.id, role.key);
    if (!had) {
      user.roles.push(role.key);
      changes.push(`Rôle : ${role.label}`);
    }
  }
  // Grade : le plus haut parmi les rôles détenus
  const grades = getSetting('grades') || [];
  const gradeVals = matched.filter((x) => x.type === 'grade').map((x) => x.value);
  if (gradeVals.length) {
    const best = gradeVals.reduce((a, b) => (grades.indexOf(b) > grades.indexOf(a) ? b : a));
    if (best !== user.grade) {
      run('UPDATE users SET grade = ? WHERE id = ?', best, user.id);
      changes.push(`Grade : ${best}`);
    }
  }
  // Natures de chakra
  const chakra = new Set(user.chakra);
  const before = chakra.size;
  for (const m of matched.filter((x) => x.type === 'chakra'))
    if (!chakra.has(m.value)) {
      chakra.add(m.value);
      changes.push(`Nature : ${m.value}`);
    }
  if (chakra.size !== before) run('UPDATE users SET chakra = ? WHERE id = ?', JSON.stringify([...chakra]), user.id);
  // Maîtrise d'une nature (la nature est ajoutée si besoin) et pouvoirs supplémentaires
  for (const m of matched.filter((x) => x.type === 'maitrise')) {
    if (!(getSetting('chakraNatures') || []).includes(m.value)) continue;
    if (!core.loadUser(user.id).chakra.includes(m.value)) {
      const list = [...new Set([...core.loadUser(user.id).chakra, m.value])];
      run('UPDATE users SET chakra = ? WHERE id = ?', JSON.stringify(list), user.id);
    }
    try {
      if (require('../routes/powers').grantMastery(user.id, m.value, { source: source }))
        changes.push(`Maîtrise : ${m.value}`);
    } catch {
      /* ignoré */
    }
  }
  for (const m of matched.filter((x) => x.type === 'pouvoir')) {
    const p = byIdOrName('powers', m.value);
    try {
      if (p && require('../routes/powers').grantPower(user.id, p.id, { source, force: true }))
        changes.push(`Pouvoir : ${p.name}`);
    } catch {
      /* ignoré */
    }
  }
  // Conseil stratégique : entrée avec le rang indiqué (jamais retirée automatiquement)
  const councilM = matched.find((x) => x.type === 'conseil');
  if (councilM && !get('SELECT 1 AS x FROM council_members WHERE user_id = ?', user.id)) {
    run(
      'INSERT INTO council_members(user_id, rank) VALUES (?, ?)',
      user.id,
      ['president', 'conseiller', 'observateur'].includes(councilM.value) ? councilM.value : 'conseiller',
    );
    changes.push('Conseil stratégique');
  }
  // Clan et famille
  const clanM = matched.find((x) => x.type === 'clan');
  const clan = clanM && byIdOrName('clans', clanM.value);
  if (clan && clan.id !== user.clan_id) {
    run('UPDATE users SET clan_id = ? WHERE id = ?', clan.id, user.id);
    changes.push(`Clan : ${clan.name}`);
  }
  const famM = matched.find((x) => x.type === 'famille');
  const fam = famM && byIdOrName('families', famM.value);
  if (fam && fam.id !== user.family_id) {
    run('UPDATE users SET family_id = ? WHERE id = ?', fam.id, user.id);
    changes.push(`Famille : ${fam.name}`);
  }
  // Pôles (espace Diplomatie) : entrée comme simple membre
  for (const m of matched.filter((x) => x.type === 'pole')) {
    const p = get('SELECT id, name FROM poles WHERE key = ?', m.value);
    if (p && !get('SELECT 1 AS x FROM pole_members WHERE pole_id = ? AND user_id = ?', p.id, user.id)) {
      run("INSERT INTO pole_members(pole_id, user_id, rank) VALUES (?, ?, 'membre')", p.id, user.id);
      require('../routes/poles').logActivity(p.id, null, `${name} rejoint le pôle (rôle Discord).`);
      changes.push(`Pôle : ${p.name}`);
    }
  }
  // Bataillons : par la liste, ou par l'identifiant de rôle Discord porté par le bataillon
  const batIds = new Set();
  for (const m of matched.filter((x) => x.type === 'battalion')) {
    const b = byIdOrName('battalions', m.value);
    if (b) batIds.add(b.id);
  }
  for (const b of all(
    "SELECT id, discord_role_id FROM battalions WHERE discord_role_id IS NOT NULL AND discord_role_id != '' AND status = 'actif'",
  )) {
    if (has.has(String(b.discord_role_id).trim())) batIds.add(b.id);
  }
  for (const id of batIds) {
    const b = get("SELECT id, name FROM battalions WHERE id = ? AND status = 'actif'", id);
    if (
      b &&
      !get('SELECT 1 AS x FROM assignments WHERE user_id = ? AND battalion_id = ? AND end_at IS NULL', user.id, b.id)
    ) {
      try {
        core.assign(user.id, b.id, null, { reason: 'Rôle Discord', force: true });
        changes.push(`Bataillon : ${b.name}`);
      } catch {
        /* conditions non remplies : ignoré */
      }
    }
  }

  // Retraits (option)
  if (getSetting('discordSyncRemovals')) {
    const gone = new Set((removed || []).map(String));
    if (authoritative) for (const m of map) if (!has.has(m.id)) gone.add(m.id);
    const stillHeld = (type, test) => matched.some((x) => x.type === type && test(x));
    for (const m of map.filter((x) => gone.has(x.id) && !has.has(x.id))) {
      if (m.type === 'clan') {
        const c = byIdOrName('clans', m.value);
        const cur = get('SELECT clan_id FROM users WHERE id = ?', user.id).clan_id;
        if (c && cur === c.id && !stillHeld('clan', (x) => (byIdOrName('clans', x.value) || {}).id === c.id)) {
          run('UPDATE users SET clan_id = NULL WHERE id = ?', user.id);
          changes.push(`Clan retiré : ${c.name}`);
        }
      } else if (m.type === 'famille') {
        const f = byIdOrName('families', m.value);
        const cur = get('SELECT family_id FROM users WHERE id = ?', user.id).family_id;
        if (f && cur === f.id && !stillHeld('famille', (x) => (byIdOrName('families', x.value) || {}).id === f.id)) {
          run('UPDATE users SET family_id = NULL WHERE id = ?', user.id);
          changes.push(`Famille retirée : ${f.name}`);
        }
      } else if (m.type === 'pole') {
        const p = get('SELECT id, name FROM poles WHERE key = ?', m.value);
        if (
          p &&
          !stillHeld('pole', (x) => x.value === m.value) &&
          get("SELECT 1 AS x FROM pole_members WHERE pole_id = ? AND user_id = ? AND rank = 'membre'", p.id, user.id)
        ) {
          run('DELETE FROM pole_members WHERE pole_id = ? AND user_id = ?', p.id, user.id);
          require('../routes/poles').logActivity(p.id, null, `${name} quitte le pôle (rôle Discord retiré).`);
          changes.push(`Pôle quitté : ${p.name}`);
        }
      }
    }
  }
  if (changes.length) core.audit(user, 'synchronisation Discord', name, `${source} : ${changes.join(', ')}`);
  return changes;
}

// ── Classement automatique ──────────────────────────────────────────────────
// Propose une correspondance pour chaque rôle du serveur dont le nom ressemble à un élément du site
// (grade, nature, clan, famille, bataillon, pouvoir, rôle du site…). Rien n'est enregistré : l'administration
// relit la proposition, la corrige si besoin, puis l'enregistre.
const norm = (t) =>
  String(t || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^(clan|famille|bataillon|grade|role|pole)\s+(du |de la |des |de |d')?/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function candidates() {
  const out = [];
  const push = (type, value, ...names) =>
    names.filter(Boolean).forEach((n) => out.push({ type, value: String(value), key: norm(n), label: n }));
  for (const r of ROLES) push('role', r.key, r.label, r.key);
  for (const g of getSetting('grades') || []) push('grade', g, g);
  for (const n of getSetting('chakraNatures') || []) {
    push('chakra', n, n);
    push('maitrise', n, `Maître ${n}`, `Maîtrise ${n}`, `Maitre ${n}`);
  }
  for (const c of all('SELECT id, name FROM clans')) push('clan', c.id, c.name);
  for (const f of all('SELECT id, name FROM families')) push('famille', f.id, f.name);
  for (const b of all("SELECT id, name, sigle, nickname FROM battalions WHERE status = 'actif'"))
    push('battalion', b.id, b.name, b.nickname);
  for (const p of all('SELECT id, name FROM powers WHERE active = 1')) push('pouvoir', p.id, p.name);
  for (const p of all('SELECT key, name FROM poles')) push('pole', p.key, p.name);
  push('conseil', 'conseiller', 'Conseil stratégique', 'Conseil stratégique militaire', 'Conseiller', 'Conseil');
  return out.filter((c) => c.key);
}

/**
 * @param {{id: string, name: string}[]} guildRoles rôles du serveur
 * @returns {{id, label, type, value, match}[]} propositions pour les rôles pas encore reliés
 */
function suggest(guildRoles) {
  const known = new Set((getSetting('discordRoleMap') || []).map((m) => String(m.id)));
  const cands = candidates();
  const out = [];
  for (const r of guildRoles || []) {
    if (known.has(String(r.id))) continue;
    const key = norm(r.name);
    if (!key) continue;
    // 1) nom identique ; 2) le nom du rôle contient l'élément en entier (ex. « 🔥 Katon » ou « Clan Uchiha »)
    const exact = cands.find((c) => c.key === key);
    const partial = exact
      ? null
      : cands
          .filter((c) => c.key.length >= 4 && new RegExp(`(^| )${c.key}( |$)`).test(key))
          .sort((a, b) => b.key.length - a.key.length)[0];
    const c = exact || partial;
    if (c)
      out.push({ id: String(r.id), label: r.name, type: c.type, value: c.value, match: exact ? 'exact' : 'proche' });
  }
  return out;
}

module.exports = { TYPES, roleMap, byIdOrName, applyRoles, suggest };
