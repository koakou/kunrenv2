// Bot Discord de Kunren (facultatif) : démarre si DISCORD_BOT_TOKEN et DISCORD_GUILD_ID sont renseignés.
//  - détection des rôles en direct (un rôle donné ou retiré sur Discord met le livret à jour aussitôt) ;
//  - liste des rôles du serveur pour l'administration (on choisit un rôle par son nom) ;
//  - commandes /livret, /sync, /cours, /honneur, /bataillons, /site ;
//  - notifications du site en message privé (option).
// Une erreur du bot est notée dans son état (Administration › Rôles Discord) et n'arrête jamais le site.
const { all, get, getSetting } = require('../db');
const sync = require('./sync');
const commands = require('./commands');

const GUILD = () => process.env.DISCORD_GUILD_ID;
// Voir les salons, envoyer des messages, intégrer des liens : rien de plus n'est demandé au serveur.
const INVITE_PERMISSIONS = 1024 + 2048 + 16384;

const state = {
  enabled: false,
  ready: false,
  connecting: false,
  error: null,
  warning: null,
  guild: null,
  members: 0,
  membersIntent: true,
  commands: 0,
  lastSync: null,
  lastEvent: null,
  startedAt: null,
  appId: null,
};
let client = null;
let lib = null;
const queue = [];
let draining = false;

function log(...a) {
  if (process.env.NODE_ENV !== 'test') console.log('[discord]', ...a);
}
function fail(where, e) {
  state.error = `${where} : ${(e && e.message) || e}`;
  log(state.error);
}
const enabled = () => !!(process.env.DISCORD_BOT_TOKEN && GUILD());

async function start() {
  if (!enabled() || client || state.connecting) return;
  state.enabled = true;
  try {
    lib = require('discord.js');
  } catch {
    state.error = 'Le module discord.js est absent : lance npm install.';
    return;
  }
  await connect(true);
}

async function connect(withMembers) {
  const { Client, GatewayIntentBits, Events } = lib;
  state.connecting = true;
  state.membersIntent = withMembers;
  const intents = [GatewayIntentBits.Guilds];
  if (withMembers) intents.push(GatewayIntentBits.GuildMembers);
  const c = new Client({ intents });
  client = c;
  c.once(Events.ClientReady, () => {
    if (client === c) onReady().catch((e) => fail('Démarrage', e));
  });
  c.on(Events.GuildMemberUpdate, (oldM, newM) => onMember(oldM, newM));
  c.on(Events.GuildMemberAdd, (m) => onMember(null, m));
  c.on(Events.InteractionCreate, (i) => onInteraction(i));
  c.on(Events.Error, (e) => fail('Connexion', e));
  c.on(Events.ShardDisconnect, (ev) => {
    if (client !== c) return;
    state.ready = false;
    const code = ev && ev.code;
    if (code === 4014 && withMembers) fallbackWithoutMembers();
    else if (code === 4004) state.error = 'Jeton du bot refusé par Discord (DISCORD_BOT_TOKEN).';
    else if (code) state.error = `Discord a fermé la connexion (code ${code}).`;
  });
  c.on(Events.ShardResume, () => {
    if (client === c) state.ready = !!state.guild;
  });
  try {
    await c.login(process.env.DISCORD_BOT_TOKEN);
  } catch (e) {
    const mine = client === c;
    if (mine) client = null;
    try {
      await c.destroy();
    } catch {
      /* déjà fermé */
    }
    if (!mine) return;
    state.connecting = false;
    const msg = String((e && (e.code || e.message)) || e);
    if (withMembers && /intent/i.test(msg)) return fallbackWithoutMembers();
    state.error = /token/i.test(msg)
      ? 'Jeton du bot refusé par Discord (DISCORD_BOT_TOKEN).'
      : `Connexion impossible : ${e.message || msg}`;
    log(state.error);
    return;
  }
  state.connecting = false;
  // Garde-fou : sans réponse de Discord au bout d'une minute, on le signale dans l'administration.
  setTimeout(() => {
    if (client === c && !state.ready && !state.error)
      state.error = 'Discord ne répond pas : vérifie le jeton et que le bot est invité sur le serveur.';
  }, 60000).unref();
}

const INTENT_WARNING =
  'Intent « Server Members » désactivé dans le portail Discord : la détection en direct et la resynchronisation sont indisponibles.';
let fellBack = false;
/** L'intent privilégié « Server Members » est refusé : on se reconnecte sans lui (commandes et messages privés restent possibles). */
async function fallbackWithoutMembers() {
  if (fellBack) return;
  fellBack = true;
  state.warning = INTENT_WARNING;
  const old = client;
  client = null;
  try {
    if (old) await old.destroy();
  } catch {
    /* déjà fermé */
  }
  await connect(false);
}

async function onReady() {
  state.appId = client.application && client.application.id;
  const guild = await client.guilds.fetch(GUILD()).catch(() => null);
  if (!guild) {
    state.ready = false;
    state.error =
      "Le bot n'est pas sur le serveur indiqué (DISCORD_GUILD_ID). Invite-le avec le lien de l'administration.";
    log(state.error);
    return;
  }
  state.guild = guild.name;
  state.ready = true;
  state.startedAt = new Date().toISOString();
  state.error = null;
  await guild.roles.fetch().catch(() => null);
  if (state.membersIntent) {
    try {
      await guild.members.fetch();
    } catch (e) {
      state.warning = `Liste des membres indisponible : ${e.message}`;
    }
  }
  state.members = guild.memberCount || 0;
  try {
    const set = await guild.commands.set(commands.DEFINITIONS);
    state.commands = set.size;
  } catch (e) {
    state.warning =
      "Commandes non enregistrées : réinvite le bot avec le lien de l'administration (autorisation « applications.commands »).";
    log(state.warning, e.message);
  }
  log(`connecté à « ${guild.name} » (${state.members} membres, ${state.commands} commandes)`);
}

/** Un membre reçoit ou perd un rôle, ou rejoint le serveur : son livret suit. */
function onMember(oldM, newM) {
  try {
    if (!newM || !newM.guild || newM.guild.id !== GUILD()) return;
    const u = get('SELECT id FROM users WHERE discord_id = ?', newM.id);
    if (!u) return;
    const now = [...newM.roles.cache.keys()];
    const known = oldM && !oldM.partial;
    const removed = known ? [...oldM.roles.cache.keys()].filter((r) => !newM.roles.cache.has(r)) : [];
    const added = known ? now.filter((r) => !oldM.roles.cache.has(r)) : now;
    if (known && !added.length && !removed.length) return; // pseudo, avatar… : rien à faire
    const changes = sync.applyRoles(u.id, now, { removed, source: 'bot (en direct)' });
    if (changes.length) state.lastEvent = { at: new Date().toISOString(), user: newM.displayName, changes };
  } catch (e) {
    fail('Synchronisation', e);
  }
}

async function onInteraction(i) {
  if (!i.isChatInputCommand || !i.isChatInputCommand()) return;
  try {
    const roles = i.member ? (Array.isArray(i.member.roles) ? i.member.roles : [...i.member.roles.cache.keys()]) : [];
    const target = i.options.getUser('membre');
    const payload = commands.handle(i.commandName, {
      discordId: i.user.id,
      targetId: target ? target.id : null,
      roles,
    });
    await i.reply(payload);
  } catch (e) {
    fail(`Commande /${i.commandName}`, e);
    if (!i.replied && !i.deferred)
      i.reply({ content: 'Une erreur est survenue, réessaie dans un instant.', flags: 64 }).catch(() => {});
  }
}

/** Liste des rôles du serveur (du plus haut au plus bas), sans @everyone ni les rôles gérés par des applications. */
function guildRoles() {
  if (!state.ready || !client) return [];
  const g = client.guilds.cache.get(GUILD());
  if (!g) return [];
  return [...g.roles.cache.values()]
    .filter((r) => r.id !== g.id && !r.managed)
    .sort((a, b) => b.position - a.position)
    .map((r) => ({ id: r.id, name: r.name, color: r.hexColor }));
}

/** Relit les rôles de tous les membres reliés (bouton de l'administration). */
async function resyncAll() {
  if (!state.ready || !client) throw new Error("Le bot n'est pas connecté.");
  if (!state.membersIntent)
    throw new Error("Active l'intent « Server Members » du bot dans le portail Discord pour tout resynchroniser.");
  const guild = await client.guilds.fetch(GUILD());
  const members = await guild.members.fetch();
  const linked = all('SELECT id, discord_id FROM users WHERE discord_id IS NOT NULL');
  let found = 0;
  let changed = 0;
  for (const u of linked) {
    const m = members.get(u.discord_id);
    if (!m) continue;
    found += 1;
    if (sync.applyRoles(u.id, [...m.roles.cache.keys()], { authoritative: true, source: 'resynchronisation' }).length)
      changed += 1;
  }
  state.lastSync = new Date().toISOString();
  state.members = members.size;
  return { members: members.size, linked: linked.length, found, changed };
}

// ── Messages privés ────────────────────────────────────────────────────────
function embedFor(title, body, hash) {
  const base = (process.env.BASE_URL || '').replace(/\/+$/, '');
  return {
    title: String(title).slice(0, 250),
    description: body ? String(body).slice(0, 2000) : undefined,
    url: base && hash ? `${base}/${hash}` : undefined,
    color: commands.COLOR,
    footer: { text: 'Kunren' },
  };
}
/** Appelée par core.notify : envoie la notification en message privé aux comptes reliés qui l'acceptent. */
function notifyDM(userIds, title, body, hash) {
  if (!state.ready || !client || !getSetting('discordDM')) return 0;
  const ids = [...new Set([].concat(userIds).filter(Boolean).map(Number))];
  if (!ids.length) return 0;
  const rows = all(
    `SELECT discord_id FROM users WHERE id IN (${ids.map(() => '?').join(',')}) AND discord_id IS NOT NULL AND COALESCE(discord_dm_off, 0) = 0 AND status = 'actif'`,
    ...ids,
  );
  const embed = embedFor(title, body, hash);
  for (const r of rows) if (queue.length < 2000) queue.push({ discordId: r.discord_id, embed });
  drain();
  return rows.length;
}
async function drain() {
  if (draining) return;
  draining = true;
  while (queue.length && client && state.ready) {
    const job = queue.shift();
    try {
      const user = await client.users.fetch(job.discordId);
      await user.send({ embeds: [job.embed] });
    } catch {
      /* messages privés fermés : ignoré */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  draining = false;
}
async function testDM(user) {
  if (!state.ready || !client) throw new Error("Le bot n'est pas connecté.");
  if (!user.discord_id) throw new Error("Ton compte n'est pas relié à Discord : connecte-toi une fois avec Discord.");
  const u = await client.users.fetch(user.discord_id);
  await u.send({
    embeds: [embedFor('Test de Kunren', 'Les notifications du site arriveront ici.', '#/notifications')],
  });
  return true;
}

function status() {
  const appId = state.appId || process.env.DISCORD_CLIENT_ID || null;
  return {
    configured: enabled(),
    enabled: state.enabled,
    ready: state.ready,
    connecting: state.connecting,
    error: state.error,
    warning: state.warning,
    guild: state.guild,
    members: state.members,
    membersIntent: state.membersIntent,
    commands: state.commands,
    lastSync: state.lastSync,
    lastEvent: state.lastEvent,
    startedAt: state.startedAt,
    queue: queue.length,
    invite: appId
      ? `https://discord.com/oauth2/authorize?client_id=${appId}&scope=bot%20applications.commands&permissions=${INVITE_PERMISSIONS}${GUILD() ? `&guild_id=${GUILD()}&disable_guild_select=true` : ''}`
      : null,
  };
}

async function stop() {
  if (client) {
    const c = client;
    client = null;
    state.ready = false;
    try {
      await c.destroy();
    } catch {
      /* déjà fermé */
    }
  }
}

module.exports = { start, stop, status, guildRoles, resyncAll, notifyDM, testDM, INVITE_PERMISSIONS };
