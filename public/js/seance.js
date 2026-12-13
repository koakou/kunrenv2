// Mode séance : le déroulé d'une préparation en plein écran, étape par étape, avec un minuteur.
// Clavier : → étape suivante, ← précédente, Espace pause, Échap pour quitter.
// L'écran reste allumé pendant la séance quand le navigateur le permet.
import { html, nl2br } from './lib.js';

const pad = (n) => String(n).padStart(2, '0');
function clock(sec) {
  const s = Math.abs(Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? h + ':' + pad(m) : pad(m)}:${pad(s % 60)}`;
}

/** Ouvre le mode séance. plan : { titre, etapes:[{titre, duree, contenu}], points_cles, questions, exercices, materiel } */
export function runSeance(plan) {
  const steps = (plan.etapes || []).filter((e) => e.titre || e.contenu);
  if (!steps.length) return false;
  const total = steps.reduce((a, e) => a + (Number(e.duree) || 0), 0);
  const memo = [
    ['Points clés', plan.points_cles],
    ['Questions pour vérifier', plan.questions],
    ['Exercices', plan.exercices],
    ['Matériel', plan.materiel],
  ].filter(([, v]) => v && String(v).trim());

  const el = document.createElement('div');
  el.className = 'seance';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Mode séance');
  el.innerHTML = String(html`
    <header class="seance-top">
      <div class="grow"><p class="eyebrow">Mode séance${total ? ` · ${total} min prévues` : ''}</p><b class="seance-title">${plan.titre || 'Séance'}</b></div>
      <span class="seance-total" title="Temps écoulé depuis le début"><small>Écoulé</small><b data-total>00:00</b></span>
      <button class="icon-btn" data-quit aria-label="Quitter le mode séance">✕</button>
    </header>
    <ol class="seance-steps">${steps.map((s, i) => html`<li><button data-go="${i}" title="${s.titre || `Étape ${i + 1}`}"><i></i><span>${s.titre || `Étape ${i + 1}`}</span></button></li>`)}</ol>
    <div class="seance-body">
      <p class="eyebrow" data-count></p>
      <h2 data-title></h2>
      <div class="seance-timer" data-timer>00:00</div>
      <div class="seance-bar"><i data-bar></i></div>
      <div class="seance-text" data-text></div>
      <p class="seance-next muted" data-upnext></p>
      ${memo.length ? html`<details class="seance-memo"><summary>Aide-mémoire</summary>${memo.map(([t, v]) => html`<h3>${t}</h3><p>${nl2br(v)}</p>`)}</details>` : ''}
    </div>
    <footer class="seance-ctrl">
      <button class="btn ghost" data-prev>◀ <span>Précédente</span></button>
      <button class="btn primary" data-pause>⏸ <span>Pause</span></button>
      <button class="btn ghost" data-next><span>Suivante</span> ▶</button>
    </footer>`);
  document.body.appendChild(el);
  document.body.classList.add('seance-open');

  const $ = (s) => el.querySelector(s);
  let cur = 0;
  let paused = false;
  let alerted = false;
  let stepStart = Date.now();
  let stepPausedMs = 0;
  const startedAt = Date.now();
  let pausedTotal = 0;
  let pauseAt = 0;

  const elapsedStep = () => ((paused ? pauseAt : Date.now()) - stepStart - stepPausedMs) / 1000;
  function show(i) {
    cur = Math.max(0, Math.min(steps.length - 1, i));
    stepStart = Date.now();
    stepPausedMs = 0;
    alerted = false;
    if (paused) pauseAt = Date.now();
    const s = steps[cur];
    $('[data-count]').textContent = `Étape ${cur + 1} sur ${steps.length}${s.duree ? ` · ${s.duree} min` : ''}`;
    $('[data-title]').textContent = s.titre || `Étape ${cur + 1}`;
    $('[data-text]').innerHTML = s.contenu ? String(nl2br(s.contenu)) : '';
    const n = steps[cur + 1];
    $('[data-upnext]').textContent = n
      ? `Ensuite : ${n.titre || `étape ${cur + 2}`}${n.duree ? ` (${n.duree} min)` : ''}`
      : 'Dernière étape : pense au bilan et aux questions.';
    el.querySelectorAll('.seance-steps li').forEach((li, k) => {
      li.className = k < cur ? 'done' : k === cur ? 'now' : '';
    });
    $('button[data-prev]').disabled = cur === 0;
    $('button[data-next] span').textContent = cur === steps.length - 1 ? 'Terminer' : 'Suivante';
    const nowLi = el.querySelector('.seance-steps li.now');
    if (nowLi) nowLi.scrollIntoView({ block: 'nearest', inline: 'center' });
    tick();
  }
  function tick() {
    const s = steps[cur];
    const e = elapsedStep();
    const dur = (Number(s.duree) || 0) * 60;
    const timer = $('[data-timer]');
    const bar = $('[data-bar]');
    if (dur) {
      const left = dur - e;
      timer.textContent = left >= 0 ? clock(left) : `+${clock(left)}`;
      timer.classList.toggle('over', left < 0);
      timer.classList.toggle('soon', left >= 0 && left <= 60);
      bar.style.width = `${Math.min(100, (e / dur) * 100)}%`;
      el.querySelector('.seance-steps li.now i')?.style.setProperty('--p', `${Math.min(100, (e / dur) * 100)}%`);
      if (left < 0 && !alerted) {
        alerted = true;
        if (navigator.vibrate) navigator.vibrate([120, 80, 120]);
      }
    } else {
      timer.textContent = clock(e);
      timer.classList.remove('over', 'soon');
      bar.style.width = '0';
    }
    $('[data-total]').textContent = clock(((paused ? pauseAt : Date.now()) - startedAt - pausedTotal) / 1000);
  }
  function togglePause() {
    if (!paused) {
      paused = true;
      pauseAt = Date.now();
    } else {
      const d = Date.now() - pauseAt;
      stepPausedMs += d;
      pausedTotal += d;
      paused = false;
    }
    el.classList.toggle('paused', paused);
    $('[data-pause]').innerHTML = paused ? '▶ <span>Reprendre</span>' : '⏸ <span>Pause</span>';
    tick();
  }
  const timerId = setInterval(tick, 250);

  // Écran allumé pendant la séance
  let lock = null;
  const keepAwake = async () => {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible')
        lock = await navigator.wakeLock.request('screen');
    } catch {
      /* refusé */
    }
  };
  const onVis = () => {
    if (document.visibilityState === 'visible' && !lock) keepAwake();
  };
  keepAwake();
  document.addEventListener('visibilitychange', onVis);

  function close() {
    clearInterval(timerId);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('hashchange', close);
    if (lock) lock.release().catch(() => {});
    document.body.classList.remove('seance-open');
    el.remove();
  }
  function next() {
    if (cur === steps.length - 1) close();
    else show(cur + 1);
  }
  function onKey(e) {
    if (e.target.closest && e.target.closest('input, textarea, select')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') {
      e.preventDefault();
      next();
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      show(cur - 1);
    } else if (e.key === ' ' || e.key === 'k') {
      e.preventDefault();
      togglePause();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  }
  document.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', close);
  el.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.matches('[data-quit]')) close();
    else if (t.matches('[data-next]')) next();
    else if (t.matches('[data-prev]')) show(cur - 1);
    else if (t.matches('[data-pause]')) togglePause();
    else if (t.dataset.go !== undefined) show(Number(t.dataset.go));
  });
  show(0);
  setTimeout(() => $('[data-pause]').focus(), 30);
  return true;
}

/** Durée totale d'un déroulé, en minutes. */
export const stepsTotal = (etapes) => (etapes || []).reduce((a, e) => a + (Number(e.duree) || 0), 0);
/** Déroulé en lecture : chaque étape avec son heure de départ relative (0′, 10′, 25′…). */
export function timeline(etapes) {
  let t = 0;
  return html`<ol class="timeline">${(etapes || []).map((e) => {
    const at = t;
    t += Number(e.duree) || 0;
    return html`<li><span class="tl-at">${at}′</span><div><b>${e.titre || 'Étape'}</b>${e.duree ? html` <small class="muted">${e.duree} min</small>` : ''}${e.contenu ? html`<p>${nl2br(e.contenu)}</p>` : ''}</div></li>`;
  })}</ol>`;
}
