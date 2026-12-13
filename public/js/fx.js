// Effets visuels : feuilles qui tombent, apparition au défilement, compteurs animés,
// célébration de promotion ou de distinction. Tout se coupe si l'utilisateur limite les animations.
import { state, html, raw, mount, esc, glyph } from './lib.js';

export const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ── Feuilles de Konoha (canvas léger, s'arrête quand l'onglet est caché) ──
export function leaves(canvas, { count = 14 } = {}) {
  if (!canvas || reduceMotion()) return () => {};
  const ctx = canvas.getContext('2d');
  let w = 0;
  let h = 0;
  let raf = 0;
  let alive = true;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const resize = () => {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  const rnd = (a, b) => a + Math.random() * (b - a);
  const css = getComputedStyle(document.body);
  const accent = css.getPropertyValue('--accent').trim() || '#f27a2e';
  const accent2 = css.getPropertyValue('--accent2').trim() || '#ffab6e';
  const colors = [accent, accent2, '#3fbf86', '#2f9e44', accent];
  const P = Array.from({ length: count }, () => ({
    x: rnd(0, w),
    y: rnd(-h, h),
    s: rnd(6, 13),
    vy: rnd(0.3, 0.9),
    vx: rnd(-0.3, 0.3),
    a: rnd(0, 6.28),
    va: rnd(-0.02, 0.02),
    sw: rnd(0.5, 1.5),
    t: rnd(0, 100),
    c: colors[Math.floor(rnd(0, colors.length))],
  }));
  const leaf = (p) => {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.a);
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = p.c;
    ctx.beginPath();
    ctx.moveTo(0, -p.s);
    ctx.quadraticCurveTo(p.s * 0.7, 0, 0, p.s);
    ctx.quadraticCurveTo(-p.s * 0.7, 0, 0, -p.s);
    ctx.fill();
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = '#0b1411';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, -p.s);
    ctx.lineTo(0, p.s);
    ctx.stroke();
    ctx.restore();
  };
  // Pause quand le bandeau sort de l'écran : rien ne tourne pour rien pendant la lecture de la page.
  let visible = true;
  const watch =
    'IntersectionObserver' in window
      ? new IntersectionObserver(([e]) => {
          if (!canvas.isConnected) {
            alive = false;
            watch.disconnect();
            return;
          }
          const was = visible;
          visible = e.isIntersecting;
          if (visible && !was && alive) {
            cancelAnimationFrame(raf);
            raf = requestAnimationFrame(tick);
          }
        })
      : null;
  if (watch) watch.observe(canvas);
  const tick = () => {
    if (!alive) return;
    if (!canvas.isConnected) {
      alive = false;
      window.removeEventListener('resize', resize);
      if (watch) watch.disconnect();
      return;
    }
    if (!visible) return;
    ctx.clearRect(0, 0, w, h);
    for (const p of P) {
      p.t += 0.01;
      p.y += p.vy;
      p.x += p.vx + Math.sin(p.t * p.sw) * 0.4;
      p.a += p.va;
      if (p.y > h + 20) {
        p.y = -20;
        p.x = rnd(0, w);
      }
      if (p.x > w + 20) p.x = -20;
      if (p.x < -20) p.x = w + 20;
      leaf(p);
    }
    raf = requestAnimationFrame(tick);
  };
  window.addEventListener('resize', resize);
  tick();
  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    if (watch) watch.disconnect();
  };
}

// ── Apparition au défilement + compteurs ─────────────────────────────────
let io;
export function reveal(root) {
  if (reduceMotion() || !('IntersectionObserver' in window)) return;
  io =
    io ||
    new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            e.target.classList.add('in');
            io.unobserve(e.target);
            if (e.target.dataset.count != null) countUp(e.target);
          }
      },
      { rootMargin: '0px 0px -40px 0px' },
    );
  let i = 0;
  root
    .querySelectorAll('.card, .stat, .bat-card, .course-card, .ninja-card, .op-card, .event-card, [data-count]')
    .forEach((el) => {
      if (el.classList.contains('rv')) return;
      el.classList.add('rv');
      el.style.setProperty('--d', `${Math.min(i++, 10) * 30}ms`);
      io.observe(el);
    });
}
export function countUp(el) {
  const target = Number(el.dataset.count);
  if (!Number.isFinite(target)) return;
  const t0 = performance.now();
  const dur = 900;
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    el.textContent = Math.round(target * (1 - (1 - k) ** 3)).toLocaleString('fr-FR');
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ── Célébrations : promotion de grade, nouvelle distinction ──────────────
export function celebrate({ title, subtitle, card = null, icon = null }) {
  const el = document.createElement('div');
  el.className = 'celebrate';
  mount(
    el,
    html`<div class="celebrate-burst" aria-hidden="true">${raw(Array.from({ length: 14 }, (_, i) => `<i style="--i:${i}"></i>`).join(''))}</div>
    <div class="celebrate-box" role="dialog" aria-label="${title}">
      <p class="eyebrow">${subtitle || ''}</p><h2>${title}</h2>
      ${card ? html`<div class="celebrate-card">${card}</div>` : icon ? html`<div class="celebrate-icon">${typeof icon === 'string' ? glyph(icon) : icon}</div>` : ''}
      <button class="btn primary" type="button">Continuer</button></div>`,
  );
  document.body.appendChild(el);
  const close = () => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  };
  el.querySelector('button').onclick = close;
  el.addEventListener('click', (e) => {
    if (e.target === el) close();
  });
  setTimeout(() => el.querySelector('button').focus(), 50);
}

/** Compare l'état du joueur à sa dernière visite pour fêter les promotions et nouvelles distinctions. */
export function checkMilestones(profile) {
  if (!state.me || !profile) return;
  const k = `shinobi-seen-${state.me.id}`;
  let seen = null;
  try {
    seen = JSON.parse(localStorage.getItem(k));
  } catch {
    /* rien */
  }
  const now = { grade: profile.grade || null, badges: (profile.badges || []).map((b) => b.id) };
  localStorage.setItem(k, JSON.stringify(now));
  if (!seen) return; // première visite : on mémorise sans fêter
  const grades = state.meta.settings.grades;
  if (now.grade && seen.grade !== now.grade && grades.indexOf(now.grade) > grades.indexOf(seen.grade)) {
    celebrate({ title: `Promotion : ${now.grade}`, subtitle: 'Le village reconnaît ta valeur', icon: '⬆' });
    return;
  }
  const fresh = (profile.badges || []).filter((b) => !seen.badges.includes(b.id));
  if (fresh.length)
    celebrate({
      title: fresh.length > 1 ? `${fresh.length} nouvelles distinctions` : fresh[0].name,
      subtitle: 'Distinction obtenue',
      icon: fresh.map((b) => glyph(b.icon || '章')),
    });
}

export { esc };
