// Kunren – plateforme des bataillons. Point d'entrée du serveur.
require('./src/env').load();
if (process.argv.includes('--demo')) process.env.SEED_DEMO = 'true';
const path = require('path');
const express = require('express');
const { seed, getSetting, run } = require('./src/db');
const core = require('./src/core');

seed();
require('./src/bootstrap').ensureAdmin();
if (process.env.SEED_DEMO === 'true') require('./src/demo').seedDemo();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);
// Derrière Netlify, l'IP du joueur arrive dans un en-tête dédié (CLIENT_IP_HEADER=x-nf-client-connection-ip).
const clientIp = (req) => (process.env.CLIENT_IP_HEADER && req.get(process.env.CLIENT_IP_HEADER)) || req.ip;
app.use(express.json({ limit: '1mb' }));

// En-têtes de sécurité
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data: https://cdn.discordapp.com; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'",
  });
  next();
});

// Limitation de débit simple (par IP)
const hits = new Map();
function rateLimit(max, windowMs) {
  return (req, res, next) => {
    if (process.env.NODE_ENV === 'test') return next();
    const key = clientIp(req) + req.baseUrl + max;
    const now = Date.now();
    const e = hits.get(key) || { n: 0, t: now };
    if (now - e.t > windowMs) {
      e.n = 0;
      e.t = now;
    }
    e.n++;
    hits.set(key, e);
    if (e.n > max) return res.status(429).json({ error: 'Trop de requêtes, réessaie dans un instant.' });
    next();
  };
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of hits) if (now - v.t > 600000) hits.delete(k);
}, 600000).unref();

// Session depuis le cookie
function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
app.use((req, res, next) => {
  req.cookies = cookies(req);
  req.user = core.sessionUser(req.cookies.kunren_session);
  if (req.user && req.user.status === 'suspendu' && !req.path.startsWith('/api/auth')) req.user = null;
  // Activité en temps réel : on note la dernière action (au plus une écriture par minute et par compte)
  if (
    req.user &&
    req.path.startsWith('/api') &&
    (!req.user.last_seen_at || Date.now() - Date.parse(req.user.last_seen_at.replace(' ', 'T') + 'Z') > 60000)
  ) {
    run("UPDATE users SET last_seen_at = datetime('now') WHERE id = ?", req.user.id);
  }
  next();
});

// Protection CSRF : toute requête d'écriture de l'API doit venir du site (en-tête ajouté par le front).
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-Requested-With') !== 'kunren') return res.status(403).json({ error: 'Requête refusée' });
  next();
});

// Mode maintenance (les admins passent)
app.use('/api', (req, res, next) => {
  if (
    getSetting('maintenance') &&
    !(req.user && req.user.roles.includes('admin')) &&
    !req.path.startsWith('/auth') &&
    req.path !== '/meta'
  ) {
    return res.status(503).json({ error: getSetting('maintenanceMessage'), maintenance: true });
  }
  next();
});

app.use('/api/auth', rateLimit(30, 60000), require('./src/routes/auth'));
app.use('/api', rateLimit(600, 60000));
app.use('/api', require('./src/routes/users'));
app.use('/api', require('./src/routes/battalions'));
app.use('/api', require('./src/routes/events'));
app.use('/api', require('./src/routes/recruitment'));
app.use('/api', require('./src/routes/operations'));
app.use('/api', require('./src/routes/squads'));
app.use('/api', require('./src/routes/comms'));
app.use('/api', require('./src/routes/poles'));
app.use('/api', require('./src/routes/military'));
app.use('/api', require('./src/routes/activity'));
app.use('/api', require('./src/routes/messages'));
app.use('/api', require('./src/routes/lockers'));
app.use('/api', require('./src/routes/calls'));
app.use('/api', require('./src/routes/powers'));
app.use('/api', require('./src/routes/council'));
app.use('/api/admin', require('./src/routes/admin'));
app.get('/calendar/:token.ics', require('./src/routes/events').ics);
app.get('/healthz', (req, res) => res.json({ ok: true }));

app.use('/api', (req, res) => res.status(404).json({ error: 'Route inconnue' }));
app.use(
  express.static(path.join(__dirname, 'public'), {
    index: 'index.html',
    maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
    // Pages, scripts et styles : le navigateur revérifie à chaque visite, pour qu'une mise à jour soit visible tout de suite
    setHeaders(res, file) {
      if (/\.(html|js|css|webmanifest)$/.test(file)) res.setHeader('Cache-Control', 'no-cache');
    },
  }),
);
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// Erreurs
app.use((err, req, res, next) => {
  // eslint-disable-line no-unused-vars
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Erreur interne' : err.message });
});

// Tâches de fond : rappels avant les cours, nettoyage, sauvegardes
require('./src/jobs').start();

const PORT = Number(process.env.PORT) || 3000;
if (require.main === module) {
  app.listen(PORT, () => console.log(`Kunren prêt sur ${process.env.BASE_URL || 'http://localhost:' + PORT}`));
  // Bot Discord facultatif (DISCORD_BOT_TOKEN + DISCORD_GUILD_ID) : une panne du bot n'arrête jamais le site.
  require('./src/discord/bot')
    .start()
    .catch((e) => console.error('[discord]', e.message));
  process.on('SIGTERM', () => {
    require('./src/discord/bot')
      .stop()
      .finally(() => process.exit(0));
  });
}
module.exports = app;
