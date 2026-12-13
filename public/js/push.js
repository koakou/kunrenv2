// Notifications push : le téléphone ou l'ordinateur sonne même quand le site est fermé.
// Le service worker (/sw.js) affiche la notification et ouvre la bonne page au toucher.
import { api, state, html, mount, toast, fail } from './lib.js';

export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
/** iPhone/iPad : le push ne marche qu'une fois le site ajouté à l'écran d'accueil. */
export const needsInstall = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) &&
  !(window.matchMedia('(display-mode: standalone)').matches || navigator.standalone);

async function registration() {
  return (
    (await navigator.serviceWorker.getRegistration('/')) || navigator.serviceWorker.register('/sw.js', { scope: '/' })
  );
}
function keyBytes(b64) {
  const s = (b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

/** 'unsupported' | 'install' | 'denied' | 'on' | 'off' pour cet appareil. */
export async function pushStatus() {
  if (!pushSupported()) return needsInstall() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = reg && (await reg.pushManager.getSubscription());
    return sub && Notification.permission === 'granted' ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

export async function enablePush() {
  if (!pushSupported())
    throw new Error(
      needsInstall()
        ? "Sur iPhone, ajoute d'abord le site à l'écran d'accueil, puis ouvre-le depuis son icône."
        : 'Ce navigateur ne gère pas les notifications push.',
    );
  const perm = await Notification.requestPermission();
  if (perm !== 'granted')
    throw new Error(
      perm === 'denied'
        ? 'Notifications bloquées : autorise-les dans les réglages du navigateur pour ce site.'
        : 'Autorisation non accordée.',
    );
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const { key } = await api('/push/key');
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    // Abonnement fait avec une autre clé (serveur réinstallé) : on le refait.
    const cur = sub.options && sub.options.applicationServerKey;
    if (
      cur &&
      btoa(String.fromCharCode(...new Uint8Array(cur)))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '') !== key
    ) {
      await sub.unsubscribe();
      sub = null;
    }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  const r = await api('/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } });
  if (state.me) state.me.push = r.devices;
  await api('/push/test', { method: 'POST' }).catch(() => {});
  return r.devices;
}

export async function disablePush({ local = true } = {}) {
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = reg && (await reg.pushManager.getSubscription());
  if (!sub) return;
  try {
    const r = await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } });
    if (state.me) state.me.push = r.devices;
  } catch {
    /* déjà déconnecté */
  }
  if (local) await sub.unsubscribe().catch(() => {});
}

/** Le service worker demande d'ouvrir une page (notification touchée alors que le site est ouvert). */
export function listenPush() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'open' && typeof e.data.link === 'string' && e.data.link.startsWith('#/'))
      location.hash = e.data.link;
  });
}

/** Réglage « Notifications sur cet appareil » (fiche, invitation de l'accueil). */
export async function pushControl(el, { compact = false, onDone } = {}) {
  const st = await pushStatus();
  const text = {
    unsupported:
      'Ce navigateur ne gère pas les notifications push. Sur téléphone, utilise Chrome (Android) ou Safari (iPhone).',
    install:
      "Sur iPhone et iPad : dans Safari, touche Partager puis « Sur l'écran d'accueil ». Ouvre ensuite le site depuis son icône pour activer les notifications.",
    denied:
      'Les notifications sont bloquées pour ce site : autorise-les dans les réglages du navigateur, puis recharge la page.',
    off: 'Reçois les annonces, les convocations et les rappels de séance sur cet appareil, même site fermé.',
    on: '✔ Notifications activées sur cet appareil.',
  }[st];
  mount(
    el,
    html`<p class="small ${st === 'on' ? 'ok-text' : compact ? '' : 'muted'}">${text}</p>
    ${st === 'off' ? html`<div class="row wrap"><button type="button" class="btn ${compact ? 'primary small' : 'primary small'}" data-push="on">Activer les notifications</button></div>` : ''}
    ${st === 'on' && !compact ? html`<div class="row wrap"><button type="button" class="btn ghost small" data-push="test">Envoyer un test</button><button type="button" class="btn ghost small" data-push="off">Désactiver sur cet appareil</button></div>` : ''}`,
  );
  el.onclick = async (e) => {
    const b = e.target.closest('[data-push]');
    if (!b) return;
    b.disabled = true;
    try {
      if (b.dataset.push === 'on') {
        await enablePush();
        toast('Notifications activées : un message de test arrive');
      } else if (b.dataset.push === 'off') {
        await disablePush();
        toast('Notifications désactivées sur cet appareil');
      } else {
        const r = await api('/push/test', { method: 'POST' });
        toast(r.devices ? 'Notification de test envoyée' : 'Aucun appareil abonné', r.devices ? 'ok' : 'bad');
      }
      if (onDone) onDone();
      else pushControl(el, { compact });
    } catch (err) {
      fail(err);
      b.disabled = false;
    }
  };
  return st;
}
