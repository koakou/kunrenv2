// Recherche rapide (Ctrl + K ou /) : pages, ninjas, bataillons, cours.
// Sans saisie, on n'affiche que quelques raccourcis (pages récentes, puis principales).
// Avec une saisie, les résultats sont regroupés par type, quelques-uns par groupe.
import { api, html, mount, isNinja } from './lib.js';

const SHORTCUTS = 6;
const PER_GROUP = 5;
const RECENT_KEY = 'kunren-recent';
let open = false;

export function initPalette(groups) {
  document.addEventListener('keydown', (e) => {
    const typing =
      /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable;
    if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
      e.preventDefault();
      show(groups());
    }
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-palette]')) show(groups());
  });
}

function recent() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY)) || [];
  } catch {
    return [];
  }
}
function remember(it) {
  const list = [
    { icon: it.icon, label: it.label, href: it.href, kind: it.kind },
    ...recent().filter((r) => r.href !== it.href),
  ].slice(0, 4);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
}

async function show(groups) {
  if (open) return;
  open = true;
  const pages = groups.flatMap((g) => g.items);
  const allowed = new Set(pages.map((p) => p.href));
  const el = document.createElement('div');
  el.className = 'palette';
  mount(
    el,
    html`<div class="palette-box" role="dialog" aria-label="Recherche rapide">
    <label class="palette-field"><span aria-hidden="true">⌕</span><input type="search" placeholder="Rechercher une page, un ninja, un bataillon, un cours…" aria-label="Recherche" autocomplete="off"><kbd>Échap</kbd></label>
    <div class="palette-list" role="listbox"></div>
    <p class="palette-hint"><kbd>↑</kbd><kbd>↓</kbd> naviguer · <kbd>Entrée</kbd> ouvrir</p></div>`,
  );
  document.body.appendChild(el);
  const input = el.querySelector('input');
  const list = el.querySelector('.palette-list');
  let sections = [];
  let flat = [];
  let sel = 0;
  let data = null;
  let t;
  const close = () => {
    open = false;
    el.remove();
  };
  const go = (it) => {
    if (!it) return;
    remember(it);
    close();
    location.hash = it.href;
  };
  const draw = () => {
    flat = sections.flatMap((s) => s.items);
    let i = -1;
    mount(
      list,
      flat.length
        ? html`${sections.map(
            (s) => html`<section class="palette-sec"><h4>${s.title}</h4><ul>
      ${s.items.map((it) => {
        i += 1;
        return html`<li role="option" class="${i === sel ? 'on' : ''}" data-i="${i}"><span class="pi">${it.icon}</span><span class="grow">${it.label}</span>${it.sub ? html`<small>${it.sub}</small>` : ''}</li>`;
      })}</ul></section>`,
          )}`
        : html`<p class="palette-empty">Aucun résultat pour « ${input.value.trim()} »</p>`,
    );
    const on = list.querySelector('.on');
    if (on) on.scrollIntoView({ block: 'nearest' });
  };
  const norm = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  const search = async () => {
    const raw = input.value.trim();
    const q = norm(raw);
    if (!q) {
      const rec = recent()
        .filter((r) => allowed.has(r.href) || !r.href.startsWith('#/') || /\/\d+$/.test(r.href))
        .slice(0, 3);
      const seen = new Set(rec.map((r) => r.href));
      const short = pages.filter((p) => !seen.has(p.href)).slice(0, SHORTCUTS - rec.length);
      sections = [rec.length && { title: 'Récents', items: rec }, { title: 'Raccourcis', items: short }].filter(
        Boolean,
      );
      sel = 0;
      draw();
      return;
    }
    if (!data) {
      const [bats, courses] = await Promise.all([api('/battalions').catch(() => []), api('/courses').catch(() => [])]);
      data = { bats, courses };
    }
    const out = [];
    const pg = pages
      .filter((p) => norm(p.label).includes(q))
      .slice(0, PER_GROUP)
      .map((p) => ({ ...p, kind: 'Page' }));
    if (pg.length) out.push({ title: 'Pages', items: pg });
    const ninjas = isNinja() && q.length >= 2 ? await api('/users?q=' + encodeURIComponent(raw)).catch(() => []) : [];
    if (norm(input.value.trim()) !== q) return; // une saisie plus récente a pris le relais
    if (ninjas.length)
      out.push({
        title: 'Ninjas',
        items: ninjas
          .slice(0, PER_GROUP)
          .map((u) => ({
            icon: '忍',
            label: u.char_name || u.display_name,
            sub: u.grade || '',
            href: `#/ninjas/${u.id}`,
            kind: 'Ninja',
          })),
      });
    const b = data.bats.filter((x) => norm(x.name).includes(q)).slice(0, PER_GROUP);
    if (b.length)
      out.push({
        title: 'Bataillons',
        items: b.map((x) => ({ icon: '旗', label: x.name, href: `#/bataillons/${x.id}`, kind: 'Bataillon' })),
      });
    const c = data.courses.filter((x) => norm(x.title).includes(q)).slice(0, PER_GROUP);
    if (c.length)
      out.push({
        title: 'Cours',
        items: c.map((x) => ({ icon: '巻', label: x.title, href: `#/cours/${x.id}`, kind: 'Cours' })),
      });
    sections = out;
    sel = 0;
    draw();
  };
  input.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(search, 150);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      sel = Math.min(flat.length - 1, sel + 1);
      draw();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      sel = Math.max(0, sel - 1);
      draw();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(flat[sel]);
    } else if (e.key === 'Escape') close();
  });
  list.addEventListener('click', (e) => {
    const li = e.target.closest('[data-i]');
    if (li) go(flat[Number(li.dataset.i)]);
  });
  el.addEventListener('click', (e) => {
    if (e.target === el) close();
  });
  input.focus();
  search();
}
