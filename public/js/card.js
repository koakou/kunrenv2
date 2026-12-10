// Carte shinobi façon jeu de cartes : rareté selon le grade, effet holographique et inclinaison au survol.
import { state, html, raw, esc } from './lib.js';

const KANJI = { Katon: '火', 'Fûton': '風', Raiton: '雷', Doton: '土', Suiton: '水' };
const NATURE_HUE = { Katon: 18, 'Fûton': 140, Raiton: 48, Doton: 30, Suiton: 210 };

// Raretés, de la plus commune à la plus haute. Le grade du ninja choisit la rareté.
export const RARITIES = [
  { key: 'commune', label: 'Commune', short: 'C' },
  { key: 'peu-commune', label: 'Peu commune', short: 'PC' },
  { key: 'rare', label: 'Rare', short: 'R' },
  { key: 'epique', label: 'Épique', short: 'É' },
  { key: 'legendaire', label: 'Légendaire', short: 'L' },
  { key: 'mythique', label: 'Mythique', short: 'M' },
];

export function rarityOf(grade) {
  const grades = (state.meta && state.meta.settings.grades) || [];
  const i = grades.indexOf(grade);
  if (i < 0) return RARITIES[0];
  if (i === grades.length - 1 && grades.length > 2) return RARITIES[5];
  const r = grades.length > 2 ? i / (grades.length - 2) : 0;
  return RARITIES[Math.min(4, Math.floor(r * 5))];
}

const hash = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

/** p : un ninja (char_name, grade, chakra[], clan, path, xp, avatar, battalions[] ou texte, id). */
export function shinobiCard(p, { size = 'm', href = null, number = true } = {}) {
  const name = p.char_name || p.display_name || '?';
  const rar = rarityOf(p.grade);
  const nat = (p.chakra || [])[0];
  const hue = nat in NATURE_HUE ? NATURE_HUE[nat] : hash(name) % 360;
  const clan = typeof p.clan === 'object' && p.clan ? p.clan.name : p.clan;
  const bats = Array.isArray(p.battalions) ? p.battalions.map((b) => b.name).join(' · ') : (p.battalions || '');
  const initials = name.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
  const tag = href ? 'a' : 'div';
  return html`${raw(`<${tag} class="sc sc-${size} r-${rar.key}"${href ? ` href="${esc(href)}"` : ''} style="--h:${hue}" data-tilt>`)}
    <div class="sc-inner">
      <div class="sc-top"><b class="sc-name">${name}</b><span class="sc-cost" title="Rareté : ${rar.label}">${rar.short}</span></div>
      <div class="sc-art">
        ${p.avatar ? html`<img src="${p.avatar}" alt="" loading="lazy">` : html`<span class="sc-initials">${initials}</span>`}
        <span class="sc-kanji" aria-hidden="true">${KANJI[nat] || '忍'}</span>
      </div>
      <div class="sc-type"><span>${p.grade || 'Élève de l\'académie'}</span><span>${clan ? (/^sans\b/i.test(clan) ? clan : 'Clan ' + clan) : ''}</span></div>
      <div class="sc-body">
        <div class="sc-natures">${(p.chakra || []).map((n) => html`<span class="sc-nat" title="${n}">${KANJI[n] || '◆'}</span>`)}${p.path ? html`<span class="sc-path">${p.path}</span>` : ''}</div>
        <p class="sc-bats">${bats || 'Sans bataillon'}</p>
      </div>
      <div class="sc-foot"><span class="sc-rar">${rar.label}</span>${number && p.id ? html`<span>N° ${String(p.id).padStart(3, '0')}</span>` : ''}<span class="sc-xp">${p.xp || 0} XP</span></div>
    </div>
    <span class="sc-shine" aria-hidden="true"></span><span class="sc-glare" aria-hidden="true"></span>
  ${raw(`</${tag}>`)}`;
}

// Inclinaison et reflets qui suivent la souris (désactivés si l'utilisateur limite les animations).
const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export function enableTilt(root = document) {
  if (root.__tilt) return; root.__tilt = true;
  root.addEventListener('pointermove', (e) => {
    const c = e.target.closest && e.target.closest('[data-tilt]');
    if (!c || reduce() || e.pointerType === 'touch') return;
    const r = c.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
    c.style.setProperty('--mx', `${x * 100}%`); c.style.setProperty('--my', `${y * 100}%`);
    c.style.setProperty('--rx', `${(0.5 - y) * 14}deg`); c.style.setProperty('--ry', `${(x - 0.5) * 18}deg`);
    c.style.setProperty('--o', '1');
  });
  root.addEventListener('pointerout', (e) => {
    const c = e.target.closest && e.target.closest('[data-tilt]');
    if (c && !c.contains(e.relatedTarget)) { c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg'); c.style.setProperty('--o', '0'); }
  });
}
