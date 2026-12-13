// Connexion : compte local (identifiant + mot de passe) et/ou Discord OAuth2.
const crypto = require('crypto');
const router = require('express').Router();
const { get, run, getSetting } = require('../db');
const core = require('../core');
const { h, str } = require('../http');

const COOKIE = 'kunren_session';
function setCookie(res, token) {
  const secure = (process.env.BASE_URL || '').startsWith('https') ? '; Secure' : '';
  res.set('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}${secure}`);
}
function clearCookie(res) {
  res.set('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

router.post(
  '/register',
  h((req, res) => {
    if (!getSetting('allowSelfRegister')) return res.status(403).json({ error: 'Les inscriptions sont fermées' });
    const username = str(req.body.username, { max: 32, required: true, name: 'Identifiant' });
    const password = String(req.body.password || '');
    const charName = str(req.body.char_name, { max: 60, name: 'Nom du personnage' });
    if (!/^[\w.-]{3,32}$/.test(username))
      return res.status(400).json({ error: 'Identifiant : 3 à 32 caractères (lettres, chiffres, . _ -)' });
    if (password.length < 8) return res.status(400).json({ error: 'Mot de passe : 8 caractères minimum' });
    if (get('SELECT 1 AS x FROM users WHERE username = ?', username))
      return res.status(409).json({ error: 'Identifiant déjà pris' });
    const r = run(
      'INSERT INTO users(username, password_hash, display_name, char_name) VALUES (?,?,?,?)',
      username,
      core.hashPassword(password),
      charName || username,
      charName,
    );
    core.audit({ id: r.id, display_name: username }, 'inscription', username);
    setCookie(res, core.createSession(r.id));
    res.status(201).json({ user: core.loadUser(r.id) });
  }),
);

router.post(
  '/login',
  h((req, res) => {
    const u = get('SELECT id, password_hash, status FROM users WHERE username = ?', String(req.body.username || ''));
    if (!u || !core.checkPassword(String(req.body.password || ''), u.password_hash))
      return res.status(401).json({ error: 'Identifiant ou mot de passe incorrect' });
    if (u.status === 'suspendu') return res.status(403).json({ error: 'Compte suspendu' });
    setCookie(res, core.createSession(u.id));
    res.json({ user: core.loadUser(u.id) });
  }),
);

router.post('/logout', (req, res) => {
  if (req.cookies.kunren_session) core.destroySession(req.cookies.kunren_session);
  clearCookie(res);
  res.json({ ok: true });
});

router.post(
  '/password',
  h((req, res) => {
    if (!req.user) return res.status(401).json({ error: 'Connexion requise' });
    const u = get('SELECT password_hash FROM users WHERE id = ?', req.user.id);
    if (u.password_hash && !core.checkPassword(String(req.body.current || ''), u.password_hash))
      return res.status(400).json({ error: 'Mot de passe actuel incorrect' });
    if (String(req.body.password || '').length < 8)
      return res.status(400).json({ error: 'Mot de passe : 8 caractères minimum' });
    if (!get('SELECT username FROM users WHERE id = ?', req.user.id).username) {
      const username = str(req.body.username, { max: 32, required: true, name: 'Identifiant' });
      if (get('SELECT 1 AS x FROM users WHERE username = ?', username))
        return res.status(409).json({ error: 'Identifiant déjà pris' });
      run('UPDATE users SET username = ? WHERE id = ?', username, req.user.id);
    }
    run('UPDATE users SET password_hash = ? WHERE id = ?', core.hashPassword(String(req.body.password)), req.user.id);
    res.json({ ok: true });
  }),
);

// ── Discord OAuth2 ─────────────────────────────────────────────────────────
const states = new Map();
const discordEnabled = () => !!(process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET);
const redirectUri = () => `${process.env.BASE_URL || 'http://localhost:3000'}/api/auth/discord/callback`;

router.get('/discord', (req, res) => {
  if (!discordEnabled()) return res.status(404).send('Connexion Discord non configurée (voir .env)');
  const state = crypto.randomBytes(16).toString('hex');
  states.set(state, Date.now());
  const scope = process.env.DISCORD_GUILD_ID ? 'identify guilds.members.read' : 'identify';
  const q = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope,
    state,
    prompt: 'none',
  });
  res.redirect(`https://discord.com/oauth2/authorize?${q}`);
});

router.get(
  '/discord/callback',
  h(async (req, res) => {
    if (!discordEnabled()) return res.status(404).send('Discord non configuré');
    const { code, state } = req.query;
    if (!state || !states.has(state) || Date.now() - states.get(state) > 600000)
      return res.status(400).send('Lien expiré, recommence la connexion.');
    states.delete(state);
    const tok = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.DISCORD_CLIENT_ID,
        client_secret: process.env.DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code: String(code || ''),
        redirect_uri: redirectUri(),
      }),
    }).then((r) => r.json());
    if (!tok.access_token) return res.status(400).send('Connexion Discord refusée.');
    const auth = { Authorization: `Bearer ${tok.access_token}` };
    const me = await fetch('https://discord.com/api/users/@me', { headers: auth }).then((r) => r.json());
    if (!me.id) return res.status(400).send('Profil Discord introuvable.');

    let member = null;
    if (process.env.DISCORD_GUILD_ID) {
      const r = await fetch(`https://discord.com/api/users/@me/guilds/${process.env.DISCORD_GUILD_ID}/member`, {
        headers: auth,
      });
      if (!r.ok) return res.status(403).send('Tu dois être membre du serveur Discord pour te connecter.');
      member = await r.json();
    }
    const avatar = me.avatar ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=128` : null;
    const name = (member && member.nick) || me.global_name || me.username;
    let u = get('SELECT id FROM users WHERE discord_id = ?', me.id);
    if (!u) {
      const r = run(
        'INSERT INTO users(discord_id, display_name, avatar, char_name) VALUES (?,?,?,?)',
        me.id,
        name,
        avatar,
        name,
      );
      u = { id: r.id };
      core.audit({ id: r.id, display_name: name }, 'inscription Discord', name);
    } else {
      run('UPDATE users SET avatar = ?, display_name = ? WHERE id = ?', avatar, name, u.id);
    }
    const user = core.loadUser(u.id);
    if (user.status === 'suspendu') return res.status(403).send('Compte suspendu.');

    // Synchronisation des rôles Discord → site
    const adminIds = (process.env.ADMIN_DISCORD_IDS || '').split(',').map((s) => s.trim());
    if (adminIds.includes(me.id))
      for (const r of ['admin', 'ninja']) run('INSERT OR IGNORE INTO user_roles(user_id, role) VALUES (?,?)', u.id, r);
    // Rôles Discord → fiche (clan, famille, grade, natures, bataillons, pôles, rôles du site)
    if (member) require('../discord/sync').applyRoles(u.id, member.roles || [], { source: 'connexion Discord' });
    setCookie(res, core.createSession(u.id));
    res.redirect('/#/');
  }),
);

router.get('/providers', (req, res) =>
  res.json({ discord: discordEnabled(), local: true, register: !!getSetting('allowSelfRegister') }),
);

module.exports = router;
