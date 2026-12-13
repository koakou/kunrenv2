// Accueil : bandeau du village, chiffres clés, rendez-vous, cours ouverts, annonces, bataillons.
import { leaves } from '../fx.js';
import {
  api,
  state,
  html,
  mount,
  isNinja,
  fmtDateTime,
  fmtDate,
  fmtTime,
  batTag,
  status,
  empty,
  nl2br,
  ago,
  toast,
  fail,
  on,
  glyph,
  ico,
  batEmblem,
  icon,
} from '../lib.js';
import { pushStatus, pushControl } from '../push.js';

function steps(me) {
  const st = !me ? 0 : isNinja() ? 4 : me.fiche_status === 'a_valider' ? 2 : me.char_name && me.chakra.length ? 1 : 1;
  const items = ['Inscription', 'Livret du ninja', 'Validation', 'Bataillon'];
  return html`<ol class="steps">${items.map((s, i) => html`<li class="${i < st ? 'done' : i === st ? 'now' : ''}"><span>${i + 1}</span>${s}</li>`)}</ol>`;
}

export async function render(main) {
  const s = state.meta.settings;
  const me = state.me;
  const [events, bats, dash, board] = await Promise.all([
    api('/events?kind=cours'),
    api('/battalions'),
    me ? api('/me/dashboard') : null,
    api('/leaderboard').catch(() => ({ ninjas: [] })),
  ]);
  const next = events.filter((e) => e.status === 'prevu').slice(0, 6);
  const totalXp = board.ninjas.reduce((a, n) => a + (n.xp || 0), 0);
  let cta;
  if (!me)
    cta = html`<p>Connecte-toi, remplis ton livret de ninja et rejoins l'armée de ${s.village}.</p><div class="row"><a class="btn primary" href="#/connexion">Se connecter</a><a class="btn ghost" href="#/cours">Voir les cours ouverts</a></div>`;
  else if (!isNinja()) {
    cta =
      me.fiche_status === 'a_valider'
        ? html`<p>Ton livret est <b>en attente de validation</b>. En attendant, tu peux suivre les cours ouverts.</p><a class="btn primary" href="#/cours">Voir les cours</a>`
        : me.fiche_status === 'refuse'
          ? html`<p>Ton livret a été refusé : ${me.fiche_reason}. Corrige-le et renvoie-le.</p><a class="btn primary" href="#/fiche">Modifier mon livret</a>`
          : html`<p>Remplis ton livret de ninja : nom, clan, nature de chakra et voie. Le commandement le valide ensuite.</p><a class="btn primary" href="#/fiche">Remplir mon livret</a>`;
  } else
    cta = html`<p>Bon retour, <b>${me.char_name || me.display_name}</b>. ${dash.upcoming.length ? `Prochain rendez-vous : ${dash.upcoming[0].title}, ${fmtDateTime(dash.upcoming[0].starts_at)}.` : 'Aucun cours prévu : choisis-en un.'}</p><div class="row"><a class="btn primary" href="#/cours">Trouver un cours</a><a class="btn ghost" href="#/fiche">Mon livret</a></div>`;

  mount(
    main,
    html`
  <section class="hero">
    <canvas class="hero-leaves" aria-hidden="true"></canvas>
    <div class="hero-text">
      <p class="eyebrow">${s.village} · Armée du village${s.kage ? html` · Sous l'autorité de ${s.kage}` : ''}</p>
      <h1>${s.siteName}${s.siteKanji ? html`<span class="kanji">${s.siteKanji}</span>` : ''}</h1>
      <p class="lead">${s.welcomeText}</p>
      ${steps(me)}
      <div class="hero-cta">${cta}</div>
    </div>
    <div class="hero-art" aria-hidden="true"><div class="leaf"></div><div class="leaf l2"></div><span>${ico('shuriken')}</span></div>
  </section>
  <section class="village-stats">
    <div>${ico('ninja-head', 'vs-ico')}<b data-count="${board.ninjas.length}">${board.ninjas.length}</b><small>ninjas en service</small></div>
    <div>${ico('vertical-banner', 'vs-ico')}<b data-count="${bats.length}">${bats.length}</b><small>bataillons</small></div>
    <div>${ico('scroll-unfurled', 'vs-ico')}<b data-count="${next.length}">${next.length}</b><small>cours à venir</small></div>
    <div>${ico('laurels-trophy', 'vs-ico')}<b data-count="${totalXp}">${totalXp.toLocaleString('fr-FR')}</b><small>points de mérite gagnés</small></div>
  </section>
  <div id="push-invite"></div>
  <section class="village-now" id="village-now" aria-live="polite"><div class="loading"><span class="spinner"></span>Le village s'éveille…</div></section>


  ${
    dash && dash.mobilizations.some((m) => m.response === 'en_attente')
      ? html`
  <section class="alert-war">
    <b><span class="live-dot" aria-hidden="true"></span> Mobilisation en cours</b>
    ${dash.mobilizations
      .filter((m) => m.response === 'en_attente')
      .map(
        (m) => html`<div class="row between"><span>${m.name} · ${fmtDateTime(m.starts_at)}</span>
      <span class="row"><button class="btn small primary" data-respond="${m.id}" data-r="present">Je serai présent</button><button class="btn small ghost" data-respond="${m.id}" data-r="absent">Absent</button><a class="btn small ghost" href="#/operations/${m.id}">Détails</a></span></div>`,
      )}
  </section>`
      : ''
  }

  <div class="grid-2">
    ${
      dash
        ? html`
    <section class="card">
      <header class="card-head"><h2>Mes prochains rendez-vous</h2><a href="#/calendrier">Calendrier</a></header>
      ${dash.upcoming.length ? html`<ul class="list">${dash.upcoming.map((e) => html`<li><a href="#/evenements/${e.id}"><b>${e.title}</b><small>${fmtDateTime(e.starts_at)}${e.location ? ' · ' + e.location : ''}</small></a>${e.reg_status === 'attente' ? status('attente') : ''}</li>`)}</ul>` : empty('Aucune inscription à venir.')}
    </section>
    <section class="card">
      <header class="card-head"><h2>Mes bataillons</h2><a href="#/bataillons">Tous les bataillons</a></header>
      ${dash.battalions.length ? html`<div class="tags">${dash.battalions.map(batTag)}</div>` : empty(isNinja() ? "Pas encore d'affectation." : "L'affectation se fait après validation de ton livret.")}
      ${dash.applications.length ? html`<h3 class="mt">Mes dossiers en cours</h3><ul class="list">${dash.applications.map((a) => html`<li><a href="#/candidatures/${a.id}"><b>${a.battalion}</b><small>${a.origin === 'convocation' ? 'Convocation' : 'Candidature'}${a.test_deadline && a.status === 'test' ? ' · test avant le ' + fmtDate(a.test_deadline) : ''}</small></a>${status(a.status)}</li>`)}</ul>` : ''}
    </section>`
        : ''
    }
    <section class="card">
      <header class="card-head"><h2>Cours ouverts</h2><a href="#/cours">Tout voir</a></header>
      ${
        next.length
          ? html`<ul class="list">${next.map(
              (
                e,
              ) => html`<li><a href="#/evenements/${e.id}"><b>${e.title}</b><small>${fmtDate(e.starts_at)} · ${fmtTime(e.starts_at)} · ${e.instructor || '—'}</small></a>
        <span class="muted small">${e.capacity ? `${e.registered}/${e.capacity}` : `${e.registered} inscrit(s)`}</span></li>`,
            )}</ul>`
          : empty('Aucun cours programmé pour le moment.')
      }
    </section>
    <section class="card">
      <header class="card-head"><h2>Annonces</h2>${me ? html`<a href="#/annonces">Toutes</a>` : ''}</header>
      ${
        (dash ? dash.announcements : []).length
          ? html`${dash.announcements.slice(0, 4).map((a) => html`<article class="announce ${a.pinned ? 'pinned' : ''}"><h3>${a.pinned ? html`<span class="pill small accent">Épinglée</span> ` : ''}${a.title}</h3><p class="muted small">${a.battalion || 'Annonce générale'} · ${a.author || ''} · ${ago(a.created_at)}</p>${a.body ? html`<p>${nl2br(a.body)}</p>` : ''}</article>`)}`
          : empty(me ? 'Aucune annonce.' : 'Connecte-toi pour voir les annonces.')
      }
    </section>
  </div>

  <section class="mt-l">
    <header class="section-head"><h2>Les bataillons</h2><a href="#/bataillons">Tous les bataillons</a></header>
    <div class="bat-grid">${bats.slice(0, 8).map(
      (b) => html`<a class="bat-card" href="#/bataillons/${b.id}" style="--c:${b.color}">${batEmblem(b)}
      <span class="bat-kind">${b.sigle ? html`<b class="sigle">${b.sigle}</b>` : ''}${b.kind === 'base' ? 'Bataillon de base' : b.category || 'Spécialisé'}</span><b>${b.name}</b>
      <small>${b.members != null ? `${b.members} membre(s)` : ''}${b.chief ? ` · Chef : ${b.chief}` : ''}</small></a>`,
    )}</div>
  </section>`,
  );

  leaves(main.querySelector('.hero-leaves'));
  villageNow(main.querySelector('#village-now'));
  if (me && (isNinja() || me.locker) && localStorage.getItem('kunren-push-invite') !== 'non') {
    pushStatus()
      .then((st) => {
        const box = main.querySelector('#push-invite');
        if (st !== 'off' || !box) return;
        mount(
          box,
          html`<section class="card push-invite"><span class="pi-ico" aria-hidden="true">${glyph('知')}</span><div class="grow"><b>Ne rate plus rien</b><div id="pi-ctl"></div></div>
        <button class="icon-btn" id="pi-close" aria-label="Plus tard" title="Plus tard">✕</button></section>`,
        );
        pushControl(box.querySelector('#pi-ctl'), { compact: true, onDone: () => mount(box, '') });
        box.querySelector('#pi-close').onclick = () => {
          localStorage.setItem('kunren-push-invite', 'non');
          mount(box, '');
          toast('Tu pourras les activer depuis ton livret, rubrique Compte.');
        };
      })
      .catch(() => {});
  }
  on(main, 'click', '[data-respond]', async (e, b) => {
    try {
      await api(`/operations/${b.dataset.respond}/respond`, { method: 'POST', body: { response: b.dataset.r } });
      toast('Réponse enregistrée');
      render(main);
    } catch (err) {
      fail(err);
    }
  });
}

// ── En ce moment au village : séances en cours, prochains rendez-vous, nouvelles ──
function until(ms) {
  if (ms <= 0) return 'maintenant';
  const m = Math.floor(ms / 60000);
  const sec = Math.floor((ms % 60000) / 1000);
  if (m < 10) return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ${String(m % 60).padStart(2, '0')}`;
  const d = Math.floor(h / 24);
  return `${d} j${h % 24 ? ` ${h % 24} h` : ''}`;
}
const end = (e) => new Date(new Date(e.starts_at).getTime() + e.duration_min * 60000).toISOString();

async function villageNow(box) {
  if (!box) return;
  let data;
  try {
    data = await api('/village/now');
  } catch {
    box.remove();
    return;
  }
  if (!document.body.contains(box)) return;
  const { live, next, mine, feed, calls = [] } = data;
  const mineExtra = mine && !next.some((e) => e.id === mine.id) ? mine : null;
  mount(
    box,
    html`<div class="now-main">
      <header class="now-head"><span class="now-kanji" aria-hidden="true">${glyph('今')}</span><div><p class="eyebrow">En ce moment au village</p>
        <h2>${live.length ? `${live.length} séance${live.length > 1 ? 's' : ''} en cours` : next.length ? 'Prochains rendez-vous' : 'Calme plat au village'}</h2></div></header>
      <div class="now-items">
        ${live.map(
          (
            e,
          ) => html`<a class="now-item live" href="#/evenements/${e.id}" style="--c:${e.color || 'var(--accent)'}"><span class="live-dot" aria-hidden="true"></span>
          <div class="grow"><b>${e.title}</b><small>En cours · se termine dans <span data-cd="${end(e)}">…</span>${e.location ? ` · ${e.location}` : ''}${e.instructor ? ` · ${e.instructor}` : ''}</small></div></a>`,
        )}
        ${next.map(
          (
            e,
          ) => html`<a class="now-item" href="#/evenements/${e.id}" style="--c:${e.color || 'var(--accent)'}"><span class="cd-box"><b data-cd="${e.starts_at}">…</b><small>avant le début</small></span>
          <div class="grow"><b>${e.title}</b><small>${fmtDate(e.starts_at)} · ${fmtTime(e.starts_at)}${e.location ? ` · ${e.location}` : ''}${e.instructor ? ` · ${e.instructor}` : ''}</small>
          <small>${e.capacity ? `${e.registered}/${e.capacity} places prises` : `${e.registered} inscrit(s)`}${e.battalion ? ` · ${e.battalion}` : ''}</small></div></a>`,
        )}
        ${mineExtra ? html`<a class="now-item mine" href="#/evenements/${mineExtra.id}"><span class="cd-box"><b data-cd="${mineExtra.starts_at}">…</b><small>avant ta séance</small></span><div class="grow"><b>${mineExtra.title}</b><small>Ta prochaine inscription · ${fmtDateTime(mineExtra.starts_at)}</small></div></a>` : ''}
        ${!live.length && !next.length && !mineExtra ? html`<p class="muted">Aucune séance prévue pour le moment. Les instructeurs préparent la suite.</p>` : ''}
      </div>
      ${
        calls.length
          ? html`<div class="now-calls"><h3>Ils recrutent</h3>${calls.map(
              (c) => html`<a class="now-call" href="#/appels/${c.id}">
        <span class="now-seal" aria-hidden="true">${glyph(c.icon || '募')}</span><div class="grow"><b>${c.section}</b><small>${c.title}${c.min_grade ? ` · ${c.min_grade} minimum` : ''}${c.closes_at ? ` · jusqu'au ${fmtDate(c.closes_at)}` : ''}</small></div>
        <span class="now-go" aria-hidden="true">→</span></a>`,
            )}</div>`
          : ''
      }</div>
    <div class="now-feed"><h3>Nouvelles du village</h3>
      ${
        feed.length
          ? html`<ul class="now-list">${feed.map((f) => html`<li><span class="now-ico" style="${f.color ? `--c:${f.color}` : ''}">${glyph(f.icon)}</span><div><a href="${f.link}">${f.text}</a><small>${ago(f.at)}</small></div>${data.can_hide && f.key ? html`<button class="icon-btn feed-hide" data-feed-hide="${f.key}" title="Retirer cette nouvelle" aria-label="Retirer cette nouvelle">${icon('x')}</button>` : ''}</li>`)}</ul>`
          : html`<p class="muted small">Pas encore de nouvelles.</p>`
      }</div>`,
  );
  if (!box._hide) {
    box._hide = true;
    box.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-feed-hide]');
      if (!b) return;
      await api('/village/feed/hide', { method: 'POST', body: { key: b.dataset.feedHide } }).catch(fail);
      b.closest('li').remove();
      toast('Nouvelle retirée du fil');
    });
  }
  const tick = () => {
    if (!document.body.contains(box)) return false;
    const now = Date.now();
    box.querySelectorAll('[data-cd]').forEach((el) => {
      const ms = new Date(el.dataset.cd).getTime() - now;
      el.textContent = until(ms);
      el.closest('.now-item')?.classList.toggle('soon', ms > 0 && ms < 15 * 60000);
    });
    return true;
  };
  tick();
  clearInterval(box._t);
  clearTimeout(box._r);
  box._t = setInterval(() => {
    if (!tick()) clearInterval(box._t);
  }, 1000);
  box._r = setTimeout(() => {
    if (document.body.contains(box)) {
      clearInterval(box._t);
      villageNow(box);
    }
  }, 60000);
}
