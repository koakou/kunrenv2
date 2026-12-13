// Commandes du bot Discord. Chaque commande renvoie un message prêt à envoyer (objet de l'API Discord),
// ce qui permet de les tester sans Discord.
const { all, get } = require('../db');
const core = require('../core');
const sync = require('./sync');

const COLOR = 0xe8622c;
const EPHEMERAL = 64;
const base = () => (process.env.BASE_URL || '').replace(/\/+$/, '');
const link = (hash) => (base() ? `${base()}/${hash}` : undefined);
const when = (iso) =>
  new Date(iso).toLocaleString('fr-FR', {
    timeZone: process.env.TZ_DISPLAY || 'Europe/Paris',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** Déclarations envoyées à Discord (commandes du serveur, visibles aussitôt). */
const DEFINITIONS = [
  {
    name: 'livret',
    description: "Affiche ton livret de ninja, ou celui d'un membre",
    options: [{ type: 6, name: 'membre', description: 'Le membre dont tu veux voir le livret', required: false }],
  },
  { name: 'sync', description: "Met à jour ton livret d'après tes rôles Discord" },
  { name: 'cours', description: 'Les prochains cours et entraînements' },
  { name: 'honneur', description: "Le tableau d'honneur : les ninjas les plus méritants" },
  { name: 'bataillons', description: 'Les bataillons du village et leurs effectifs' },
  { name: 'site', description: 'Le lien du site Kunren' },
];

function linkedUser(discordId) {
  if (!discordId) return null;
  const r = get('SELECT id FROM users WHERE discord_id = ?', String(discordId));
  return r ? core.loadUser(r.id) : null;
}
function notLinked(self) {
  return {
    flags: EPHEMERAL,
    content: self
      ? `Ton compte Discord n'est pas encore relié à Kunren. Connecte-toi une fois sur le site avec Discord${base() ? ` : ${base()}/#/connexion` : '.'}`
      : "Ce membre n'a pas encore relié son compte Kunren.",
  };
}

function fiche({ discordId, targetId }) {
  const self = !targetId || String(targetId) === String(discordId);
  const viewer = linkedUser(discordId);
  if (!self && !core.can(viewer, 'battalion.view_full'))
    return { flags: EPHEMERAL, content: 'Seuls les ninjas validés peuvent consulter le livret des autres membres.' };
  const u = self ? viewer : linkedUser(targetId);
  if (!u) return notLinked(self);
  const clan = u.clan_id ? get('SELECT name FROM clans WHERE id = ?', u.clan_id) : null;
  const fam = u.family_id ? get('SELECT name FROM families WHERE id = ?', u.family_id) : null;
  const bats = core.activeBattalions(u.id).filter((b) => b.visibility !== 'staff' || self);
  const badges = get('SELECT COUNT(*) AS n FROM user_badges WHERE user_id = ?', u.id).n;
  const fields = [
    { name: 'Grade', value: u.grade || '—', inline: true },
    { name: 'Clan', value: clan ? clan.name : '—', inline: true },
    { name: 'Famille', value: fam ? fam.name : '—', inline: true },
    { name: 'Nature(s)', value: u.chakra.join(', ') || '—', inline: true },
    { name: 'Voie', value: u.path || '—', inline: true },
    { name: 'Mérite', value: `${u.xp} points`, inline: true },
    { name: 'Bataillons', value: cut(bats.map((b) => b.name).join('\n') || 'Aucun', 1000) },
  ];
  if (badges) fields.push({ name: 'Distinctions', value: String(badges), inline: true });
  const footer =
    u.status === 'suspendu'
      ? 'Compte suspendu'
      : core.isNinja(u)
        ? 'Livret de ninja'
        : 'Livret en attente de validation';
  return {
    flags: EPHEMERAL,
    embeds: [
      {
        title: cut(u.char_name || u.display_name, 250),
        url: link(`#/ninjas/${u.id}`),
        color: COLOR,
        fields,
        footer: { text: footer },
        thumbnail: /^https:\/\//.test(u.avatar || '') ? { url: u.avatar } : undefined,
      },
    ],
  };
}

function syncCmd({ discordId, roles }) {
  const u = linkedUser(discordId);
  if (!u) return notLinked(true);
  const changes = sync.applyRoles(u.id, roles || [], { authoritative: true, source: 'commande /sync' });
  return {
    flags: EPHEMERAL,
    content: changes.length
      ? `Livret mis à jour :\n${changes.map((c) => `• ${c}`).join('\n')}`
      : 'Ton livret est déjà à jour avec tes rôles Discord.',
  };
}

function cours({ discordId }) {
  const viewer = linkedUser(discordId);
  const { eventVisible } = require('../routes/events');
  const rows = all(
    `SELECT e.*, (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status = 'inscrit') AS registered
                    FROM events e WHERE e.status = 'prevu' AND e.starts_at >= ? ORDER BY e.starts_at LIMIT 40`,
    new Date().toISOString(),
  )
    .filter((e) => eventVisible(e, viewer))
    .slice(0, 6);
  if (!rows.length) return { content: 'Aucun cours ni entraînement prévu pour le moment.' };
  return {
    embeds: [
      {
        title: 'Prochains cours et entraînements',
        url: link('#/calendrier'),
        color: COLOR,
        fields: rows.map((e) => {
          const places = e.capacity ? `${e.registered}/${e.capacity} inscrits` : `${e.registered} inscrit(s)`;
          const go = link(`#/evenements/${e.id}`);
          return {
            name: cut(`${e.kind === 'entrainement' ? '⚔' : '📜'} ${e.title}`, 250),
            value: cut(
              `${when(e.starts_at)}${e.location ? ` · ${e.location}` : ''}\n${places}${go ? ` · [S'inscrire](${go})` : ''}`,
              1000,
            ),
          };
        }),
      },
    ],
  };
}

function classement() {
  const rows = all(`SELECT u.char_name, u.display_name, u.grade, u.xp FROM users u WHERE u.status = 'actif'
                    AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role = 'ninja') ORDER BY u.xp DESC, u.char_name LIMIT 10`);
  if (!rows.length) return { content: "Le tableau d'honneur est encore vide." };
  const medal = ['🥇', '🥈', '🥉'];
  return {
    embeds: [
      {
        title: "Tableau d'honneur",
        url: link('#/classement'),
        color: COLOR,
        description: rows
          .map(
            (u, i) =>
              `${medal[i] || `**${i + 1}.**`} ${u.char_name || u.display_name}${u.grade ? ` · ${u.grade}` : ''} · **${u.xp} pts**`,
          )
          .join('\n'),
      },
    ],
  };
}

function bataillons() {
  const rows =
    all(`SELECT b.name, b.kind, b.max_members, (SELECT COUNT(*) FROM assignments a WHERE a.battalion_id = b.id AND a.end_at IS NULL) AS members
                    FROM battalions b WHERE b.status = 'actif' AND b.visibility != 'staff' ORDER BY b.kind, b.name`);
  if (!rows.length) return { content: 'Aucun bataillon pour le moment.' };
  const line = (b) => `${b.name} · ${b.members}${b.max_members ? `/${b.max_members}` : ''} membre(s)`;
  const fields = [];
  const baseB = rows.filter((b) => b.kind === 'base');
  const spec = rows.filter((b) => b.kind !== 'base');
  if (baseB.length) fields.push({ name: 'Bataillons de base', value: cut(baseB.map(line).join('\n'), 1000) });
  if (spec.length) fields.push({ name: 'Bataillons spécialisés', value: cut(spec.map(line).join('\n'), 1000) });
  return { embeds: [{ title: 'Bataillons du village', url: link('#/bataillons'), color: COLOR, fields }] };
}

function site() {
  if (!base()) return { flags: EPHEMERAL, content: "L'adresse du site n'est pas encore réglée (BASE_URL)." };
  return { flags: EPHEMERAL, content: `Kunren : ${base()}\nConnexion avec Discord : ${base()}/#/connexion` };
}

const HANDLERS = { livret: fiche, sync: syncCmd, cours, honneur: classement, bataillons, site };
function handle(name, ctx) {
  const fn = HANDLERS[name];
  return fn ? fn(ctx || {}) : { flags: EPHEMERAL, content: 'Commande inconnue.' };
}

module.exports = { DEFINITIONS, handle, COLOR };
