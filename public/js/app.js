// Point d'entrée : chargement de la session, menu selon les droits, routeur.
import { api, state, html, raw, mount, can, isNinja, leads, avatar, toast, loading, esc, icon, glyph } from './lib.js';
import * as home from './pages/home.js';
import * as auth from './pages/auth.js';
import * as courses from './pages/courses.js';
import * as calendar from './pages/calendar.js';
import * as battalions from './pages/battalions.js';
import * as profile from './pages/profile.js';
import * as recruitment from './pages/recruitment.js';
import * as operations from './pages/operations.js';
import * as squads from './pages/squads.js';
import * as admin from './pages/admin.js';
import * as misc from './pages/misc.js';
import * as dip from './pages/diplomatie.js';
import * as msg from './pages/messages.js';
import * as locker from './pages/locker.js';
import * as calls from './pages/calls.js';
import * as council from './pages/council.js';
import { listenPush, disablePush } from './push.js';
import * as activity from './pages/activity.js';
import { reveal, checkMilestones } from './fx.js';
import { initPalette } from './palette.js';

const ROUTES = [
  ['', home.render],
  ['connexion', auth.login],
  ['inscription', auth.register],
  ['cours', courses.catalog],
  ['cours/:id', courses.course],
  ['evenements/:id', courses.event],
  ['studio', courses.studio],
  ['casier', locker.kunrenBoard],
  ['casier/:id', locker.item],
  ['calendrier', calendar.render],
  ['bataillons', battalions.list],
  ['bataillons/:id', battalions.detail],
  ['fiche', profile.me],
  ['ninjas', profile.directory],
  ['ninjas/:id', profile.view],
  ['candidatures', recruitment.mine],
  ['candidatures/:id', recruitment.dossier],
  ['appels', calls.list],
  ['appels/:id', calls.page],
  ['reperage', recruitment.scouting],
  ['recrutement', recruitment.manage],
  ['tests', recruitment.tests],
  ['operations', operations.list],
  ['operations/:id', operations.detail],
  ['escouades', squads.list],
  ['escouades/:id', squads.detail],
  ['classement', misc.leaderboard],
  ['implication', activity.involvement],
  ['notifications', misc.notifications],
  ['annonces', misc.announcements],
  ['diplomatie', dip.overview],
  ['diplomatie/poles/:key', dip.pole],
  ['diplomatie/relations', dip.relations],
  ['diplomatie/tresorerie', dip.treasury],
  ['diplomatie/pouvoirs', dip.powers],
  ['diplomatie/casier', locker.dipBoard],
  ['diplomatie/casier/:id', locker.item],
  ['militaire', dip.overview],
  ['militaire/poles/:key', dip.pole],
  ['messages', msg.inbox],
  ['messages/:id', msg.conversation],
  ['conseil', council.overview],
  ['conseil/ordres', council.orders],
  ['conseil/reunions', council.meetings],
  ['conseil/votes', council.votes],
  ['conseil/membres', council.members],
  ['ordres', council.myOrders],
  ['ordres/:id', council.order],
  ['admin', admin.render],
  ['admin/:tab', admin.render],
];

function match(path) {
  const parts = path.split('/').filter(Boolean);
  for (const [pattern, fn] of ROUTES) {
    const p = pattern.split('/').filter(Boolean);
    if (p.length !== parts.length) continue;
    const params = {};
    if (
      p.every((seg, i) =>
        seg.startsWith(':') ? ((params[seg.slice(1)] = decodeURIComponent(parts[i])), true) : seg === parts[i],
      )
    )
      return { fn, params };
  }
  return null;
}

// ── Menu selon les droits ────────────────────────────────────────────────
function navGroups() {
  const me = state.me;
  const g = [];
  g.push({
    title: null,
    items: [
      { href: '#/', icon: '⛩', label: 'Accueil', key: '' },
      { href: '#/cours', icon: '巻', label: 'Cours', key: 'cours' },
      { href: '#/calendrier', icon: '暦', label: 'Calendrier', key: 'calendrier' },
      { href: '#/bataillons', icon: '旗', label: 'Bataillons', key: 'bataillons' },
      { href: '#/classement', icon: '番', label: "Tableau d'honneur", key: 'classement' },
    ],
  });
  if (me) {
    const mine = [{ href: '#/fiche', icon: '忍', label: 'Mon livret', key: 'fiche' }];
    if (isNinja()) {
      mine.push({ href: '#/candidatures', icon: '志', label: 'Candidatures', key: 'candidatures' });
      mine.push({ href: '#/appels', icon: '募', label: 'On recrute', key: 'appels', badge: me.calls });
      mine.push({ href: '#/operations', icon: '戦', label: 'Opérations', key: 'operations' });
      mine.push({ href: '#/escouades', icon: '班', label: 'Escouades', key: 'escouades' });
      mine.push({ href: '#/ninjas', icon: '名', label: 'Registre', key: 'ninjas' });
    }
    if (isNinja() || (me.spaces || []).length)
      mine.push({ href: '#/messages', icon: '文', label: 'Messagerie', key: 'messages', badge: me.unreadMessages });
    g.push({ title: 'Mon espace', items: mine });
    const spaces = [];
    if (me.council) spaces.push({ href: '#/conseil', icon: '策', label: 'Conseil stratégique', key: 'conseil' });
    if ((me.spaces || []).includes('militaire'))
      spaces.push({ href: '#/militaire', icon: 'crossed-swords', label: 'Espace militaire', key: 'militaire' });
    if ((me.spaces || []).includes('diplomatie'))
      spaces.push({ href: '#/diplomatie', icon: '和', label: 'Diplomatie', key: 'diplomatie' });
    if (spaces.length) g.push({ title: 'Espaces', items: spaces });
    const staff = [];
    if (can('event.create') || leads().length || can('attendance.manage'))
      staff.push({ href: '#/studio', icon: '師', label: "Bureau de l'instruction", key: 'studio' });
    if (me.locker) staff.push({ href: '#/casier', icon: '箱', label: 'Mon casier', key: 'casier' });
    // Ordres du Conseil : pour ceux qui en reçoivent (instructeurs, chefs de bataillon, ninjas nommés)
    if (me.orders || me.roles.includes('instructeur') || leads().length)
      staff.push({ href: '#/ordres', icon: '令', label: 'Ordres de mission', key: 'ordres', badge: me.orders });
    if (can('scouting.write') || can('scouting.review'))
      staff.push({ href: '#/reperage', icon: '眼', label: 'Parchemin de repérage', key: 'reperage' });
    if (can('application.decide') || can('test.grade') || leads().length || me.roles.includes('instructeur'))
      staff.push({ href: '#/recrutement', icon: '判', label: 'Recrutement', key: 'recrutement' });
    if (can('involvement.view'))
      staff.push({ href: '#/implication', icon: 'checklist', label: 'Implication', key: 'implication' });
    if (can('test.manage') || leads().length)
      staff.push({ href: '#/tests', icon: '試', label: 'Examens écrits', key: 'tests' });
    if (staff.length) g.push({ title: 'Encadrement', items: staff });
    const adm = [];
    if (
      can('stats.view') ||
      can('user.manage') ||
      can('admin.site') ||
      can('audit.view') ||
      can('assignment.edit') ||
      can('battalion.admin')
    )
      adm.push({
        href: '#/admin',
        icon: '司',
        label: me.roles.includes('admin') ? 'Administration' : 'Commandement',
        key: 'admin',
      });
    if (adm.length) g.push({ title: 'Direction', items: adm });
  }
  return g;
}

// ── Espaces séparés (Conseil stratégique, Espace militaire, Diplomatie) ──
// Chaque espace a son propre menu, ses couleurs et un lien « Retour à Kunren ».
const SPACE_BRAND = {
  conseil: { href: '#/conseil', seal: '策', name: 'CONSEIL STRATÉGIQUE' },
  militaire: { href: '#/militaire', seal: '戦', name: 'ESPACE MILITAIRE' },
  diplomatie: { href: '#/diplomatie', seal: '和', name: 'DIPLOMATIE' },
};
/** Espace demandé par l'adresse ('' = Kunren). */
function spaceOf() {
  const first = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  return SPACE_BRAND[first] ? first : '';
}
/** Espace réellement affiché : il faut y avoir accès (sinon la page affiche l'erreur dans le cadre de Kunren). */
function activeSpace() {
  const sp = spaceOf();
  if (!sp || !state.me) return '';
  if (sp === 'conseil') return state.me.council ? sp : '';
  return state.dip && state.dip.space === sp ? sp : '';
}
const inSpace = () => spaceOf() === 'diplomatie' || spaceOf() === 'militaire';
const BACK = { title: null, items: [{ href: '#/', icon: '←', label: 'Retour à Kunren', key: '__back' }] };
const messagesItem = () => ({
  href: '#/messages',
  icon: '文',
  label: 'Messagerie',
  key: 'messages',
  badge: state.me && state.me.unreadMessages,
});
function spaceGroups(space = activeSpace()) {
  if (space === 'conseil') {
    const c = state.me.council || {};
    return [
      BACK,
      {
        title: 'Conseil stratégique',
        items: [
          { href: '#/conseil', icon: '策', label: "Vue d'ensemble", key: 'conseil' },
          { href: '#/conseil/ordres', icon: '令', label: 'Ordres de mission', key: 'conseil/ordres' },
          { href: '#/conseil/reunions', icon: '会', label: 'Réunions', key: 'conseil/reunions' },
          { href: '#/conseil/votes', icon: '票', label: 'Votes', key: 'conseil/votes' },
          { href: '#/conseil/membres', icon: '名', label: 'Membres', key: 'conseil/membres' },
          messagesItem(),
        ],
      },
      {
        title: 'Liens utiles',
        items: [
          { href: '#/bataillons', icon: '旗', label: 'Bataillons', key: 'bataillons' },
          { href: '#/operations', icon: '戦', label: 'Opérations', key: 'operations' },
          ...(c.order
            ? [{ href: '#/conseil/ordres?nouveau=1', icon: '新', label: 'Rédiger un ordre', key: '__new' }]
            : []),
        ],
      },
    ];
  }
  const d = state.dip;
  const g = [BACK];
  const poleGroup = () => {
    const poles = ((d && d.poles) || []).filter((p) => (p.access ? p.access.see : true));
    if (poles.length)
      g.push({
        title: 'Pôles',
        items: poles.map((p) => ({
          href: `#/${space}/poles/${p.key}`,
          icon: p.icon || '◆',
          label: p.name,
          key: `${space}/poles/${p.key}`,
        })),
      });
  };
  if (space === 'militaire') {
    g.push({
      title: 'Espace militaire',
      items: [
        { href: '#/militaire', icon: 'crossed-swords', label: "Vue d'ensemble", key: 'militaire' },
        { href: '#/operations', icon: '戦', label: 'Opérations', key: 'operations' },
        { href: '#/escouades', icon: 'flag-objective', label: 'Escouades et drapeaux', key: 'escouades' },
        { href: '#/cours', icon: '巻', label: 'Cours', key: 'cours' },
        { href: '#/classement?vue=captures', icon: 'laurels-trophy', label: 'Captures', key: 'classement' },
        ...(can('involvement.view')
          ? [{ href: '#/implication', icon: 'checklist', label: 'Implication', key: 'implication' }]
          : []),
        messagesItem(),
      ],
    });
    poleGroup();
    return g;
  }
  return spaceGroupsDiplomatie(d, g, poleGroup);
}
function spaceGroupsDiplomatie(d, g, poleGroup) {
  const a = (d && d.access) || {};
  g.push({
    title: 'Diplomatie',
    items: [
      { href: '#/diplomatie', icon: '和', label: "Vue d'ensemble", key: 'diplomatie' },
      { href: '#/diplomatie/relations', icon: '盟', label: 'Relations', key: 'diplomatie/relations' },
      ...(a.treasury
        ? [{ href: '#/diplomatie/tresorerie', icon: '両', label: 'Trésorerie', key: 'diplomatie/tresorerie' }]
        : []),
      { href: '#/diplomatie/pouvoirs', icon: '権', label: 'Pouvoirs', key: 'diplomatie/pouvoirs' },
      { href: '#/diplomatie/casier', icon: '箱', label: 'Mon casier', key: 'diplomatie/casier' },
      messagesItem(),
    ],
  });
  poleGroup();
  return g;
}
function navKey() {
  const parts = location.hash.replace(/^#\/?/, '').split('?')[0].split('/');
  if (!SPACE_BRAND[parts[0]]) return parts[0];
  return parts.slice(0, parts[1] === 'poles' ? 3 : 2).join('/');
}

function layout() {
  const me = state.me;
  const s = state.meta.settings;
  const space = activeSpace();
  const groups = space ? spaceGroups(space) : navGroups();
  const current = navKey();
  const bottom = space
    ? [groups[0].items[0], ...groups[1].items.slice(0, 3)]
    : [
        groups[0].items[0],
        groups[0].items[1],
        groups[0].items[3],
        me
          ? { href: '#/fiche', icon: '忍', label: 'Livret', key: 'fiche' }
          : { href: '#/connexion', icon: '入', label: 'Connexion', key: 'connexion' },
      ];
  return html`
  <a class="skip" href="#main">Aller au contenu</a>
  <header class="topbar">
    <button class="icon-btn menu-btn" id="menu-btn" aria-label="Menu">${icon('menu')}</button>
    ${
      space
        ? html`<a class="brand" href="${SPACE_BRAND[space].href}"><span class="seal">${SPACE_BRAND[space].seal}</span><span><b>${SPACE_BRAND[space].name}</b><small>${s.siteName} · ${s.village}</small></span></a>`
        : html`<a class="brand" href="#/"><span class="seal">${[...(s.siteKanji || s.siteName)][0]}</span><span><b>${s.siteName.toUpperCase()}</b><small>Les bataillons de ${s.village}</small></span></a>`
    }
    <button class="search-btn" data-palette type="button" aria-label="Recherche rapide"><span>⌕</span><span class="search-label">Rechercher…</span><kbd>Ctrl K</kbd></button>
    <div class="top-actions">
      <button class="icon-btn" id="theme-btn" aria-label="Changer de thème" title="Clair / sombre">${icon('moon')}</button>
      ${
        me
          ? html`
        <a class="icon-btn bell" href="#/notifications" aria-label="Notifications">${icon('bell')}${me.unread ? html`<span class="dot">${me.unread > 99 ? '99+' : me.unread}</span>` : ''}</a>
        <a class="me-chip" href="#/fiche">${avatar(me, 30)}<span>${me.char_name || me.display_name}<small>${me.grade || (isNinja() ? 'Ninja' : 'Aspirant')}</small></span></a>`
          : html`<a class="btn primary small" href="#/connexion">Se connecter</a>`
      }
    </div>
  </header>
  <aside class="sidebar" id="sidebar">
    ${groups.map(
      (gr) => html`<nav class="nav-group">${gr.title ? html`<h3>${gr.title}</h3>` : ''}
      ${gr.items.map((i) => html`<a href="${i.href}" data-key="${i.key}" class="${i.key === current ? 'on' : ''}"><span class="ico">${glyph(i.icon)}</span>${i.label}${i.badge ? html`<span class="nav-badge">${i.badge > 99 ? '99+' : i.badge}</span>` : ''}</a>`)}</nav>`,
    )}
    ${me ? html`<button class="nav-logout" id="logout-btn">Se déconnecter</button>` : ''}
    <p class="side-foot">${s.siteName} · ${s.village}${state.meta.version ? ` · v${state.meta.version}` : ''}<br><a href="https://game-icons.net" target="_blank" rel="noopener">Icônes : Game Icons (CC BY 3.0)</a></p>
  </aside>
  <div class="banners">${s.maintenance ? html`<div class="maint-banner">Mode maintenance actif : ${s.maintenanceMessage}</div>` : ''}${flashBanner()}</div>
  <main id="main" tabindex="-1"></main>
  <nav class="bottom-nav" aria-label="Navigation">
    ${bottom.map((i) => html`<a href="${i.href}" data-key="${i.key}" class="${i.key === current ? 'on' : ''}"><span>${glyph(i.icon)}</span>${i.label}</a>`)}
  </nav>`;
}

// Annonce flash : bandeau en haut du site tant qu'elle est active (masquable).
const FLASH_KEY = 'kunren-flash-vu';
function flashBanner() {
  const f = state.meta && state.meta.flash;
  if (!f || localStorage.getItem(FLASH_KEY) === String(f.id)) return '';
  const link = f.link || (f.battalion_id ? `#/bataillons/${f.battalion_id}` : '#/annonces');
  const body = (f.body || '').replace(/\s+/g, ' ').trim();
  return html`<div class="flash-banner" role="status"><span class="flash-ico" aria-hidden="true">${glyph('告')}</span>
    <a href="${link}" class="grow"><b>${f.battalion ? `${f.battalion} · ` : ''}${f.title}</b>${body ? html`<span>${body.length > 140 ? body.slice(0, 138) + '…' : body}</span>` : ''}</a>
    <button class="icon-btn" data-flash-close="${f.id}" aria-label="Masquer l'annonce">${icon('x')}</button></div>`;
}

async function loadMeta() {
  const meta = await api('/meta');
  state.meta = meta;
  state.me = meta.me;
  document.title = meta.settings.siteName;
}
export async function refreshMe() {
  await loadMeta();
  renderShell();
}

// Couleur de la barre du navigateur sur mobile, accordée au thème.
function syncThemeColor() {
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.content = document.documentElement.dataset.theme === 'light' ? '#f5f0e6' : '#0b1411';
}

// Menu latéral sur mobile : il se ferme en touchant à côté ou avec Échap.
document.addEventListener('click', (e) => {
  if (document.body.classList.contains('nav-open') && !e.target.closest('#sidebar, #menu-btn'))
    document.body.classList.remove('nav-open');
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.body.classList.remove('nav-open');
});

let shellSpace = null;
function renderShell() {
  const app = document.getElementById('app');
  shellSpace = activeSpace();
  document.body.dataset.space = shellSpace;
  const oldMain = document.getElementById('main');
  mount(app, layout());
  // On garde la page en cours (et ses écouteurs) : seul le cadre (menu, profil) est redessiné.
  if (oldMain) app.querySelector('#main').replaceWith(oldMain);
  app.querySelector('#menu-btn').onclick = () => document.body.classList.toggle('nav-open');
  app.querySelector('#theme-btn').onclick = () => {
    const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    localStorage.setItem('kunren-theme', t);
    syncThemeColor();
  };
  const lo = app.querySelector('#logout-btn');
  // À la déconnexion, cet appareil cesse de recevoir les notifications de ce compte.
  if (lo)
    lo.onclick = async () => {
      await disablePush().catch(() => {});
      await api('/auth/logout', { method: 'POST' });
      state.me = null;
      location.hash = '#/';
      await refreshMe();
      route();
      toast('À bientôt.');
    };
  const fc = app.querySelector('[data-flash-close]');
  if (fc)
    fc.onclick = () => {
      localStorage.setItem(FLASH_KEY, fc.dataset.flashClose);
      fc.closest('.flash-banner').remove();
    };
}

let renderId = 0;
export async function route() {
  const id = ++renderId;
  document.body.classList.remove('nav-open');
  const path = location.hash.replace(/^#\/?/, '').split('?')[0];
  const query = Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] || ''));
  if (inSpace() && state.me) {
    try {
      await dip.loadSpace();
    } catch {
      state.dip = null;
    }
    if (id !== renderId) return;
  }
  if (activeSpace() !== shellSpace) renderShell();
  const current = navKey();
  document
    .querySelectorAll('.sidebar a, .bottom-nav a')
    .forEach((a) => a.classList.toggle('on', a.dataset.key === current));
  // Zone de page neuve à chaque navigation : les écouteurs de la page précédente disparaissent avec elle.
  const old = document.getElementById('main');
  const main = old.cloneNode(false);
  main.classList.remove('enter');
  old.replaceWith(main);
  const m = match(path);
  if (!m) {
    mount(
      main,
      html`<section class="page"><h1>Page introuvable</h1><p><a href="#/">Retour à l'accueil</a></p></section>`,
    );
    return;
  }
  mount(main, loading());
  try {
    await m.fn(main, { ...m.params, query, isCurrent: () => id === renderId });
  } catch (e) {
    if (id !== renderId) return;
    if (e.status === 401) {
      mount(
        main,
        html`<section class="page narrow"><div class="card center"><h1>Connexion requise</h1><p>Connecte-toi pour accéder à cette page.</p><a class="btn primary" href="#/connexion?next=${encodeURIComponent(location.hash)}">Se connecter</a></div></section>`,
      );
      return;
    }
    if (e.data && e.data.maintenance) {
      mount(
        main,
        html`<section class="page narrow"><div class="card center"><h1>Maintenance</h1><p>${e.message}</p></div></section>`,
      );
      return;
    }
    console.error(e); // détail de l'erreur (console du navigateur, F12) pour le signaler
    mount(
      main,
      html`<section class="page narrow"><div class="card center"><h1>Oups</h1><p>${e.message}</p><a href="#/">Retour à l'accueil</a></div></section>`,
    );
  }
  if (id === renderId) {
    main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    main.classList.remove('enter');
    void main.offsetWidth;
    main.classList.add('enter');
    markPageHead(main);
    reveal(main);
  }
}

/** Reprend l'icône de la rubrique (menu de gauche) devant le titre de la page. */
function markPageHead(main) {
  const svg = document.querySelector('.sidebar a.on .ico svg');
  const h1 = main.querySelector('.page-head h1');
  if (!svg || !h1 || h1.querySelector('.ph-ico')) return;
  h1.insertAdjacentHTML('afterbegin', `<span class="ph-ico" aria-hidden="true">${svg.outerHTML}</span>`);
}

async function pollUnread() {
  if (!state.me || document.hidden) return;
  try {
    const n = (await api('/notifications')).filter((x) => !x.read_at).length;
    if (n !== state.me.unread) {
      state.me.unread = n;
      const bell = document.querySelector('.bell');
      if (bell) bell.innerHTML = String(icon('bell')) + (n ? `<span class="dot">${n > 99 ? '99+' : n}</span>` : '');
    }
  } catch {
    /* hors ligne */
  }
  if (!isNinja() && !(state.me.spaces || []).length) return;
  try {
    const { unread: count } = await api('/messages/unread');
    if (count !== state.me.unreadMessages) {
      state.me.unreadMessages = count;
      document.querySelectorAll('a[data-key="messages"]').forEach((a) => {
        let b = a.querySelector('.nav-badge');
        if (!count) {
          if (b) b.remove();
          return;
        }
        if (!b) {
          b = document.createElement('span');
          b.className = 'nav-badge';
          a.append(b);
        }
        b.textContent = count > 99 ? '99+' : count;
      });
    }
  } catch {
    /* hors ligne */
  }
}

(async function start() {
  const t = localStorage.getItem('kunren-theme');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  syncThemeColor();
  try {
    await loadMeta();
  } catch (e) {
    document.getElementById('app').innerHTML =
      `<p class="boot-error">Le serveur ne répond pas (${esc(e.message)}).</p>`;
    return;
  }
  renderShell();
  listenPush();
  window.addEventListener('hashchange', route);
  initPalette(() =>
    (activeSpace() ? spaceGroups() : navGroups()).map((g) => ({
      title: g.title || 'Navigation',
      items: g.items.filter((i) => i.key !== '__back').map((i) => ({ icon: i.icon, label: i.label, href: i.href })),
    })),
  );
  route();
  setInterval(pollUnread, 30000);
  if (state.me && state.me.roles.length && !location.hash.startsWith('#/fiche'))
    api('/me')
      .then((p) => setTimeout(() => checkMilestones(p), 900))
      .catch(() => {});
})();

export { raw };
