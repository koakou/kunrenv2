// Notifications push (téléphone, ordinateur) : le navigateur reçoit les notifications du site
// même quand l'onglet est fermé. Rien à configurer : les clés VAPID sont créées au premier besoin
// et gardées dans la base (réglage interne « _vapid »). VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY les remplacent si présentes.
const { all, run, getSetting, setSetting } = require('./db');

let lib;
function webpush() {
  if (lib === undefined) {
    try {
      lib = require('web-push');
    } catch {
      lib = null;
    }
  }
  return lib;
}
function keys() {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)
    return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  let k = getSetting('_vapid');
  if (!k && webpush()) {
    k = webpush().generateVAPIDKeys();
    setSetting('_vapid', k);
  }
  return k || null;
}
const publicKey = () => (keys() || {}).publicKey || null;

function subscribe(userId, sub) {
  const endpoint = String((sub && sub.endpoint) || '');
  const k = (sub && sub.keys) || {};
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !k.p256dh || !k.auth)
    throw Object.assign(new Error('Abonnement invalide'), { status: 400 });
  run(
    `INSERT INTO push_subscriptions(user_id, endpoint, p256dh, auth) VALUES (?,?,?,?)
       ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
    userId,
    endpoint,
    String(k.p256dh).slice(0, 200),
    String(k.auth).slice(0, 100),
  );
}
function unsubscribe(userId, endpoint) {
  run('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?', userId, String(endpoint || ''));
}
const count = (userId) => all('SELECT id FROM push_subscriptions WHERE user_id = ?', userId).length;

/** Envoie une notification à tous les appareils abonnés de ces joueurs. Ne bloque jamais le site. */
function send(userIds, { title, body, link, tag } = {}) {
  const wp = webpush();
  const k = keys();
  if (!wp || !k || process.env.NODE_ENV === 'test') return 0;
  const ids = [...new Set([].concat(userIds).filter(Boolean))];
  if (!ids.length) return 0;
  const subs = all(`SELECT * FROM push_subscriptions WHERE user_id IN (${ids.map(() => '?').join(',')})`, ...ids);
  const payload = JSON.stringify({
    title: String(title || '').slice(0, 120),
    body: body ? String(body).slice(0, 240) : '',
    link: link || '#/',
    tag: tag || undefined,
  });
  const options = {
    TTL: 6 * 3600,
    urgency: 'normal',
    vapidDetails: {
      subject:
        process.env.BASE_URL && /^https:/.test(process.env.BASE_URL) ? process.env.BASE_URL : 'mailto:admin@localhost',
      publicKey: k.publicKey,
      privateKey: k.privateKey,
    },
  };
  for (const s of subs) {
    wp.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, options).catch(
      (err) => {
        if (err && (err.statusCode === 404 || err.statusCode === 410))
          run('DELETE FROM push_subscriptions WHERE id = ?', s.id);
      },
    );
  }
  return subs.length;
}

module.exports = { publicKey, subscribe, unsubscribe, send, count };
