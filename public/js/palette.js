// Recherche rapide (Ctrl + K ou /) : pages, ninjas, bataillons, cours.
import { api, html, mount, isNinja } from './lib.js';

let open = false;
export function initPalette(pages) {
  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable;
    if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) { e.preventDefault(); show(pages()); }
  });
  document.addEventListener('click', (e) => { if (e.target.closest('[data-palette]')) show(pages()); });
}

async function show(pages) {
  if (open) return; open = true;
  const el = document.createElement('div'); el.className = 'palette';
  mount(el, html`<div class="palette-box" role="dialog" aria-label="Recherche rapide">
    <input type="search" placeholder="Aller à une page, chercher un ninja, un bataillon, un cours…" aria-label="Recherche">
    <ul class="palette-list" role="listbox"></ul><p class="palette-hint"><kbd>↑</kbd><kbd>↓</kbd> naviguer · <kbd>Entrée</kbd> ouvrir · <kbd>Échap</kbd> fermer</p></div>`);
  document.body.appendChild(el);
  const input = el.querySelector('input'); const list = el.querySelector('ul');
  let items = []; let sel = 0; let data = null; let t;
  const close = () => { open = false; el.remove(); };
  const go = (it) => { if (!it) return; close(); location.hash = it.href; };
  const draw = () => {
    mount(list, items.length ? html`${items.map((it, i) => html`<li role="option" class="${i === sel ? 'on' : ''}" data-i="${i}"><span class="pi">${it.icon}</span><span class="grow">${it.label}</span><small>${it.kind}</small></li>`)}`
      : html`<li class="muted">Aucun résultat</li>`);
    const on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  };
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const search = async () => {
    const q = norm(input.value.trim());
    if (!data) {
      const [bats, courses] = await Promise.all([api('/battalions').catch(() => []), api('/courses').catch(() => [])]);
      data = { bats, courses };
    }
    const res = pages.filter((p) => !q || norm(p.label).includes(q)).map((p) => ({ ...p, kind: 'Page' }));
    if (q) {
      res.push(...data.bats.filter((b) => norm(b.name).includes(q)).slice(0, 6).map((b) => ({ icon: '旗', label: b.name, href: `#/bataillons/${b.id}`, kind: 'Bataillon' })));
      res.push(...data.courses.filter((c) => norm(c.title).includes(q)).slice(0, 6).map((c) => ({ icon: '巻', label: c.title, href: `#/cours/${c.id}`, kind: 'Cours' })));
      if (isNinja() && q.length >= 2) {
        const users = await api('/users?q=' + encodeURIComponent(input.value.trim())).catch(() => []);
        res.push(...users.slice(0, 8).map((u) => ({ icon: '忍', label: `${u.char_name || u.display_name}${u.grade ? ' · ' + u.grade : ''}`, href: `#/ninjas/${u.id}`, kind: 'Ninja' })));
      }
    }
    items = res.slice(0, 30); sel = 0; draw();
  };
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(search, 150); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); go(items[sel]); }
    else if (e.key === 'Escape') close();
  });
  list.addEventListener('click', (e) => { const li = e.target.closest('[data-i]'); if (li) go(items[Number(li.dataset.i)]); });
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  input.focus(); search();
}
