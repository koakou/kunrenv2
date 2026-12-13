// Outils partagés du front : API, gabarits HTML sûrs, dates, toasts, fenêtres, formulaires.
import { GLYPHS, NATURE_ICON, ICON_NAMES } from './icons.js';
export const state = { me: null, meta: null };

// ── API ──────────────────────────────────────────────────────────────────
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    credentials: 'same-origin',
    headers: { 'X-Requested-With': 'kunren', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* vide */
  }
  if (!res.ok) {
    const err = new Error((data && data.error) || `Erreur ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}
export const can = (perm) => !!state.me && (state.me.roles.includes('admin') || state.me.perms.includes(perm));
export const isNinja = () => !!state.me && state.me.roles.length > 0;
export const hasRole = (r) => !!state.me && state.me.roles.includes(r);
export const leads = () => (state.me ? state.me.ledBattalions : []);

// ── Gabarits HTML échappés ───────────────────────────────────────────────
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
class Raw {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}
export const raw = (s) => new Raw(s);
function flat(v) {
  if (v == null || v === false) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(flat).join('');
  return esc(v);
}
export function html(strings, ...vals) {
  let out = strings[0];
  vals.forEach((v, i) => {
    out += flat(v) + strings[i + 1];
  });
  return new Raw(out);
}
export const when = (cond, a, b = '') =>
  cond ? (typeof a === 'function' ? a() : a) : typeof b === 'function' ? b() : b;
export function nl2br(s) {
  return raw(esc(s).replace(/\n/g, '<br>'));
}

// ── Dates (heure de Paris par défaut, celle du navigateur sinon) ──────────
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';
export const fmtDate = (d, o = {}) =>
  d
    ? new Date(d).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ, ...o })
    : '';
export const fmtTime = (d) =>
  d ? new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '';
export const fmtDateTime = (d) => (d ? `${fmtDate(d)} · ${fmtTime(d)}` : '');
export const fmtFull = (d) =>
  d
    ? new Date(d.includes('T') ? d : d.replace(' ', 'T') + 'Z').toLocaleString('fr-FR', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: TZ,
      })
    : '';
export function ago(d) {
  if (!d) return '';
  const t = new Date(d.includes('T') ? d : d.replace(' ', 'T') + 'Z').getTime();
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  if (s < 86400 * 30) return `il y a ${Math.round(s / 86400)} j`;
  return fmtFull(d);
}
export function toLocalInput(d) {
  const x = d ? new Date(d) : new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`;
}

// ── Petits composants ────────────────────────────────────────────────────
export function avatar(u, size = 36) {
  const name = (u && (u.char_name || u.display_name)) || '?';
  if (u && u.avatar)
    return html`<img class="avatar" src="${u.avatar}" alt="" width="${size}" height="${size}" loading="lazy">`;
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return html`<span class="avatar avatar-txt" style="--h:${h};width:${size}px;height:${size}px;font-size:${Math.round(size / 2.6)}px">${initials}</span>`;
}
export const userLink = (u, id = u.user_id || u.id) =>
  html`<a class="user-link" href="#/ninjas/${id}">${avatar(u, 24)}<span>${u.char_name || u.display_name}</span></a>`;
/** Icône illustrée du fichier /img/icons.svg (voir icons.js). La couleur suit celle du texte. */
export const ico = (name, cls = '') =>
  raw(`<svg class="gi ${cls}" aria-hidden="true" focusable="false"><use href="/img/icons.svg#${name}"/></svg>`);
/** Affiche un symbole : icône si on le connaît (nom ou ancien kanji), sinon le texte tel quel. */
export const glyph = (v, cls = '') => {
  if (!v) return '';
  const name = GLYPHS[v] || (ICON_NAMES.has(v) ? v : null);
  return name ? ico(name, cls) : html`<span class="glyph-txt ${cls}">${v}</span>`;
};
/** Liste des icônes proposées dans les champs « Icône » de l'administration (avec aperçu). */
export const iconDatalist = () =>
  html`<datalist id="icon-names">${[...ICON_NAMES].sort().map((n) => html`<option value="${n}"></option>`)}</datalist>`;
/** Champ « Icône » : nom d'icône (voir icons.js) ou symbole libre, avec aperçu à gauche. */
export const iconInput = (attrs, value = '') =>
  html`<span class="ico-field"><span class="ico-prev">${glyph(value)}</span><input class="ico" ${raw(attrs)} value="${value}" list="icon-names" maxlength="40" placeholder="nom" aria-label="Icône"></span>`;
// Aperçu en direct des champs « Icône ».
if (typeof document !== 'undefined')
  document.addEventListener('input', (e) => {
    const f = e.target.closest && e.target.closest('.ico-field');
    if (f) f.querySelector('.ico-prev').innerHTML = String(glyph(e.target.value.trim()));
  });
/** Emblème d'un bataillon : sa nature s'il en exige une, sinon l'icône de sa catégorie. */
const CATEGORY_ICON = [
  [/base/i, 'vertical-banner'],
  [/soutien|m[ée]dic/i, 'healing'],
  [/combat/i, 'crossed-swords'],
  [/renseign/i, 'spyglass'],
  [/techni|avanc/i, 'vortex'],
];
export const batEmblem = (b) => {
  if (b.req_chakra && NATURE_ICON[b.req_chakra]) return ico(NATURE_ICON[b.req_chakra], 'bat-emblem');
  const cat = b.kind === 'base' ? 'base' : b.category || '';
  const hit = CATEGORY_ICON.find(([re]) => re.test(cat));
  return ico(hit ? hit[1] : 'shuriken', 'bat-emblem');
};
const natureIco = (n) => (NATURE_ICON[n] ? ico(NATURE_ICON[n]) : '◆');
export const nature = (n) =>
  html`<span class="nature nature-${esc(n)
    .normalize('NFD')
    .replace(/[^a-z]/gi, '')
    .toLowerCase()}"><b>${natureIco(n)}</b>${n}</span>`;
export const natures = (list) => (list || []).map(nature);
export const pill = (text, tone = '') => html`<span class="pill ${tone}">${text}</span>`;
export const badge = (b) =>
  html`<span class="badge" title="${b.description || ''}">${b.icon ? html`<span class="badge-ico">${glyph(b.icon)}</span>` : ''}${b.name}</span>`;
export function batTag(b) {
  if (!b) return '';
  return html`<a class="bat-tag" href="#/bataillons/${b.id}" style="--c:${b.color || '#0a3f30'}">${b.sigle ? html`<b class="sigle">${b.sigle}</b>` : ''}${b.name}</a>`;
}
/** Même étiquette qu'un bataillon, sans lien (à placer dans une carte déjà cliquable). */
export const batChip = (b) =>
  html`<span class="bat-tag" style="--c:${b.color || '#0a3f30'}">${b.sigle ? html`<b class="sigle">${b.sigle}</b>` : ''}${b.name}</span>`;
/** Maîtrise d'une nature : pastille dorée « Maître Katon » (avec la technique gagnée en info-bulle). */
export const masteryChip = (m) =>
  html`<span class="mastery nature-${esc(m.nature)
    .normalize('NFD')
    .replace(/[^a-z]/gi, '')
    .toLowerCase()}" title="${m.technique ? `Technique de maîtrise : ${m.technique}` : 'Maîtrise reconnue : une technique supplémentaire'}"><b>${natureIco(m.nature)}</b>Maître ${m.nature}</span>`;
/** Pouvoir supplémentaire : pastille à la couleur du pouvoir. */
export const powerChip = (p) =>
  html`<span class="power" style="--c:${p.color || 'var(--accent)'}" title="${p.description || ''}">${p.name}</span>`;
/** Petite icône SVG au trait (cloche…) : même rendu sur tous les appareils, contrairement aux emojis. */
const ICONS = {
  menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.76V6h6v4.76l2 3.24H7z"/><path d="M8 3h8"/>',
};
export const icon = (name) =>
  raw(
    `<svg class="i" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`,
  );
export const empty = (text, icon = '巻') =>
  html`<div class="empty"><span class="empty-ico">${glyph(icon)}</span><p>${text}</p></div>`;
export const loading = () => html`<div class="loading"><span class="spinner"></span>Chargement…</div>`;
export const STATUS_LABEL = {
  en_attente: 'En attente',
  test: 'Test à passer',
  rendu: 'Test rendu',
  accepte: 'Accepté',
  refuse: 'Refusé',
  retire: 'Retiré',
  signale: 'Signalé',
  reetude: 'En réétude',
  convoque: 'Convoqué',
  planifiee: 'Planifiée',
  en_cours: 'En cours',
  terminee: 'Terminée',
  annulee: 'Annulée',
  prevu: 'Prévu',
  annule: 'Annulé',
  termine: 'Terminé',
  inscrit: 'Inscrit',
  attente: "Liste d'attente",
  present: 'Présent',
  absent: 'Absent',
  en_fuite: 'En fuite',
  localisee: 'Localisée',
  capturee: 'Capturée',
  ramenee: 'Ramenée à Konoha',
  perdue: 'Perdue',
  a_valider: 'En attente de validation',
  valide: 'Validée',
  brouillon: 'À compléter',
  emis: 'Émis, à accuser',
  accuse: 'Reçu',
  accompli: 'Accompli',
  echec: 'Échec',
  prevue: 'Prévue',
  tenue: 'Tenue',
  ouverte: 'Vote ouvert',
  adoptee: 'Adoptée',
  rejetee: 'Rejetée',
  retiree: 'Retirée',
  excuse: 'Excusé',
};
const TONE = {
  accompli: 'ok',
  adoptee: 'ok',
  tenue: 'ok',
  emis: 'warn',
  accuse: 'info',
  echec: 'bad',
  rejetee: 'bad',
  ouverte: 'warn',
  accepte: 'ok',
  present: 'ok',
  terminee: 'ok',
  ramenee: 'ok',
  valide: 'ok',
  inscrit: 'ok',
  refuse: 'bad',
  absent: 'bad',
  annulee: 'bad',
  annule: 'bad',
  perdue: 'bad',
  en_cours: 'warn',
  test: 'warn',
  rendu: 'warn',
  convoque: 'warn',
  attente: 'warn',
  a_valider: 'warn',
};
export const status = (s) => pill(STATUS_LABEL[s] || s, TONE[s] || '');
export function noteChip(n) {
  if (!n) return '';
  const scale = state.meta.settings.evalScale;
  const i = scale.indexOf(n);
  const top = i >= scale.length - 2;
  return html`<span class="note ${top ? 'note-top' : i >= scale.length / 2 ? 'note-mid' : 'note-low'}">${n}</span>`;
}

// ── Toasts ───────────────────────────────────────────────────────────────
export function toast(msg, tone = 'ok') {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast toast-${tone}`;
  el.textContent = msg;
  el.setAttribute('role', 'status');
  box.appendChild(el);
  setTimeout(() => el.classList.add('out'), 3800);
  setTimeout(() => el.remove(), 4300);
}
export const fail = (e) => toast(e.message || String(e), 'bad');

// ── Fenêtre modale ───────────────────────────────────────────────────────
export function modal(title, content, { wide = false } = {}) {
  const root = document.getElementById('modal-root');
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML =
    String(html`<div class="modal ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-label="${title}">
    <header class="modal-head"><h2>${title}</h2><button class="icon-btn" data-close aria-label="Fermer">✕</button></header>
    <div class="modal-body">${content}</div></div>`);
  root.appendChild(wrap);
  const close = () => {
    wrap.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) close();
  });
  const first = wrap.querySelector('input, select, textarea, button:not([data-close])');
  if (first) setTimeout(() => first.focus(), 30);
  return { el: wrap, close };
}
export function confirmBox(text, { ok = 'Confirmer', danger = false, input = null } = {}) {
  return new Promise((resolve) => {
    const m = modal(
      'Confirmation',
      html`<p>${text}</p>
      ${input ? html`<label class="field"><span>${input}</span><textarea name="v" rows="3"></textarea></label>` : ''}
      <div class="actions"><button class="btn ghost" data-close>Annuler</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${ok}</button></div>`,
    );
    m.el.querySelector('[data-ok]').onclick = () => {
      const v = input ? m.el.querySelector('textarea').value : true;
      m.close();
      resolve(v);
    };
    m.el.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) resolve(false);
    });
  });
}

// ── Formulaires ──────────────────────────────────────────────────────────
/** Lit un formulaire : champs simples, cases à cocher multiples (name[]), nombres (data-num). */
export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.name.endsWith('[]')) {
      const k = el.name.slice(0, -2);
      out[k] = out[k] || [];
      if ((el.type === 'checkbox' && el.checked) || (el.tagName === 'SELECT' && el.multiple)) {
        if (el.tagName === 'SELECT') out[k].push(...[...el.selectedOptions].map((o) => o.value));
        else out[k].push(el.value);
      }
      continue;
    }
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'radio') {
      if (el.checked) out[el.name] = el.value;
    } else if (el.type === 'datetime-local') out[el.name] = el.value ? new Date(el.value).toISOString() : '';
    else out[el.name] = el.dataset.num !== undefined ? (el.value === '' ? null : Number(el.value)) : el.value;
  }
  return out;
}
export function onSubmit(form, fn) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]');
    if (btn) btn.disabled = true;
    try {
      await fn(formData(form), form);
    } catch (err) {
      fail(err);
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}
export const options = (list, selected, { empty: emptyLabel = null, value = (x) => x, label = (x) => x } = {}) => html`
  ${emptyLabel !== null ? html`<option value="">${emptyLabel}</option>` : ''}
  ${list.map((x) => html`<option value="${value(x)}" ${String(value(x)) === String(selected ?? '') ? raw('selected') : ''}>${label(x)}</option>`)}`;
export const checks = (
  name,
  list,
  selected = [],
  { value = (x) => x, label = (x) => x } = {},
) => html`<div class="checks">
  ${list.map((x) => html`<label class="check"><input type="checkbox" name="${name}[]" value="${value(x)}" ${selected.map(String).includes(String(value(x))) ? raw('checked') : ''}><span>${label(x)}</span></label>`)}</div>`;

/** Sélecteur de ninja avec recherche (renvoie un champ caché user_id). */
export function userPicker(name = 'user_id', { placeholder = 'Rechercher un ninja…', role = '' } = {}) {
  const id = 'up' + Math.random().toString(36).slice(2, 8);
  setTimeout(() => {
    const box = document.getElementById(id);
    if (!box) return;
    const input = box.querySelector('input[type=search]');
    const hidden = box.querySelector('input[type=hidden]');
    const list = box.querySelector('.picker-list');
    let timer;
    input.addEventListener('input', () => {
      hidden.value = '';
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const q = input.value.trim();
        if (!q) {
          list.innerHTML = '';
          return;
        }
        try {
          const users = await api(`/users?q=${encodeURIComponent(q)}${role ? '&role=' + role : ''}`);
          list.innerHTML =
            String(
              html`${users.slice(0, 8).map((u) => html`<button type="button" class="picker-item" data-id="${u.id}" data-name="${u.char_name || u.display_name}">${avatar(u, 22)} ${u.char_name || u.display_name} <small>${u.grade || ''}</small></button>`)}`,
            ) || '<p class="muted small">Aucun résultat</p>';
        } catch (e) {
          list.innerHTML = '';
        }
      }, 200);
    });
    list.addEventListener('click', (e) => {
      const b = e.target.closest('.picker-item');
      if (!b) return;
      hidden.value = b.dataset.id;
      input.value = b.dataset.name;
      list.innerHTML = '';
    });
  });
  return html`<div class="picker" id="${id}"><input type="search" placeholder="${placeholder}" autocomplete="off"><input type="hidden" name="${name}"><div class="picker-list"></div></div>`;
}

export function mount(el, content) {
  el.innerHTML = String(content);
  return el;
}
/** Délégation d'événements : on('click', '[data-x]', fn) relative à un conteneur.
 *  Une page qui se redessine remplace son écouteur au lieu d'en empiler un second. */
export function on(root, type, selector, fn) {
  const reg = root.__on || (root.__on = new Map());
  const key = `${type}|${selector}`;
  if (reg.has(key)) root.removeEventListener(type, reg.get(key));
  const handler = (e) => {
    const t = e.target.closest(selector);
    if (t && root.contains(t)) fn(e, t);
  };
  reg.set(key, handler);
  root.addEventListener(type, handler);
}
/**
 * Sous-menu groupé qui passe à la ligne (rien n'est jamais caché hors de l'écran).
 * groups : [{ title, items: [{ key, label, href, count }] }]
 */
export function subnav(groups, active) {
  return html`<nav class="subnav" aria-label="Sections">${groups
    .filter((g) => g.items.length)
    .map(
      (g) => html`<div class="subnav-group">
    ${g.title ? html`<span class="subnav-title">${g.title}</span>` : ''}<div class="subnav-items">${g.items.map((t) => html`<a href="${t.href}" class="${t.key === active ? 'on' : ''}" ${t.key === active ? raw('aria-current="page"') : ''}>${t.label}${t.count ? html` <span class="count">${t.count}</span>` : ''}</a>`)}</div></div>`,
    )}</nav>`;
}
export function tabs(items, active) {
  return html`<nav class="tabs" role="tablist">${items.filter(Boolean).map((t) => html`<a role="tab" href="${t.href}" class="${t.key === active ? 'on' : ''}" aria-selected="${t.key === active}">${t.label}${t.count ? html` <span class="count">${t.count}</span>` : ''}</a>`)}</nav>`;
}

// ── Listes modifiables dans Administration > Catégories ─────────────────
export const courseCats = () => (state.meta && state.meta.settings.courseCategories) || [];
export const catLabel = (k) => (courseCats().find((c) => c.key === k) || {}).label || k || 'Cours';
export const opKinds = () => (state.meta && state.meta.settings.operationKinds) || [];
export const opKind = (k) => opKinds().find((x) => x.key === k) || { key: k, label: k || '—', icon: '◆' };
/** Libellé texte d'un type d'opération (listes déroulantes). */
export const opLabel = (k) => opKind(k).label;
/** Type d'opération avec son icône (pastilles, en-têtes). */
export const opBadge = (k) => {
  const x = opKind(k);
  return html`<span class="with-ico">${glyph(x.icon)}${x.label}</span>`;
};
export const orderKinds = () => (state.meta && state.meta.settings.orderKinds) || [];
export const orderKindLabel = (k) => (orderKinds().find((x) => x.key === k) || {}).label || k || 'Ordre';
export const PRIORITY = { basse: 'Basse', normale: 'Normale', haute: 'Haute', critique: 'Critique' };
export const priorityPill = (p) =>
  p && p !== 'normale'
    ? pill(`Priorité ${PRIORITY[p].toLowerCase()}`, { critique: 'bad', haute: 'warn', basse: '' }[p])
    : '';
