// Messagerie : conversations privées, salons des pôles et salon général de la diplomatie.
import {
  api,
  state,
  html,
  mount,
  avatar,
  toast,
  fail,
  modal,
  onSubmit,
  userPicker,
  empty,
  ago,
  nl2br,
  confirmBox,
  glyph,
} from '../lib.js';

const POLL_MS = 8000;
const who = (u) => u.char_name || u.display_name || '—';

export async function inbox(main) {
  const list = await api('/messages');
  mount(
    main,
    html`<section class="page narrow-l">
    <header class="page-head"><div><h1>Messagerie</h1><p class="muted">Conversations privées et salons de tes pôles.</p></div>
      <button class="btn primary" id="new">Nouveau message</button></header>
    ${
      list.length
        ? html`<ul class="inbox">${list.map(
            (c) => html`<li><a href="#/messages/${c.id}" class="${c.unread ? 'unread' : ''}">
      <span class="inbox-ico">${glyph(c.pole_icon || (c.space === 'conseil' ? '策' : c.space ? '和' : '✉'))}</span>
      <span class="grow"><b>${c.subject}</b>${c.pole_id || c.space ? html` <small class="muted">salon</small>` : ''}<br>
      <small class="muted clamp">${c.last_body ? `${c.last_author || ''} : ${c.last_body}` : 'Aucun message'}</small></span>
      <span class="inbox-side"><small class="muted">${ago(c.last_at)}</small>${c.unread ? html`<span class="count">${c.unread}</span>` : ''}</span></a></li>`,
          )}</ul>`
        : empty('Aucune conversation. Écris à un ninja avec « Nouveau message ».', '✉')
    }
  </section>`,
  );
  main.querySelector('#new').onclick = () => compose();
}

function compose() {
  const picked = new Map();
  const m = modal(
    'Nouveau message',
    html`<form class="form" id="mf">
    <div class="field"><span>Destinataires</span>${userPicker('pick')}<div class="tags" id="to"></div></div>
    <label class="field"><span>Sujet (facultatif)</span><input name="subject" maxlength="120"></label>
    <label class="field"><span>Message</span><textarea name="body" rows="5" maxlength="4000" required></textarea></label>
    <div class="actions"><button class="btn primary" type="submit">Envoyer</button></div></form>`,
  );
  const form = m.el.querySelector('#mf');
  const to = m.el.querySelector('#to');
  const draw = () =>
    mount(
      to,
      html`${[...picked].map(([id, n]) => html`<button type="button" class="pill" data-unpick="${id}">${n} ✕</button>`)}`,
    );
  // Chaque ninja choisi dans la recherche s'ajoute à la liste des destinataires
  form.addEventListener('click', (e) => {
    const it = e.target.closest('.picker-item');
    if (it)
      setTimeout(() => {
        picked.set(Number(it.dataset.id), it.dataset.name);
        form.querySelector('.picker input[type=search]').value = '';
        draw();
      });
    const un = e.target.closest('[data-unpick]');
    if (un) {
      picked.delete(Number(un.dataset.unpick));
      draw();
    }
  });
  onSubmit(form, async (d) => {
    if (!picked.size) throw new Error('Choisis au moins un destinataire');
    const r = await api('/messages', {
      method: 'POST',
      body: { user_ids: [...picked.keys()], subject: d.subject, body: d.body },
    });
    m.close();
    location.hash = `#/messages/${r.id}`;
  });
}

export async function conversation(main, { id, isCurrent }) {
  const c = await api(`/messages/${id}`);
  const back = c.pole ? `#/diplomatie/poles/${c.pole.key}` : c.space ? '#/diplomatie' : '#/messages';
  mount(
    main,
    html`<section class="page narrow-l chat-page" data-live>
    <a class="back" href="${back}">← ${c.pole ? c.pole.name : c.space ? 'Diplomatie' : 'Messagerie'}</a>
    <header class="page-head"><div><h1>${
      c.subject ||
      c.participants
        .filter((p) => p.id !== state.me.id)
        .map(who)
        .join(', ') ||
      'Conversation'
    }</h1>
      <p class="muted small">${c.participants.length} participant(s) : ${c.participants.map(who).join(', ')}</p></div>
      ${c.pole || c.space ? '' : html`<div class="row"><button class="btn small" id="invite">Ajouter</button><button class="btn ghost small" id="leave">Quitter</button></div>`}</header>
    <div class="chat" id="chat">${bubbles(c.messages)}</div>
    <form class="chat-form" id="send"><textarea name="body" rows="2" maxlength="4000" placeholder="Écrire un message… (Entrée pour envoyer, Maj+Entrée pour aller à la ligne)" required></textarea>
      <button class="btn primary" type="submit">Envoyer</button></form>
  </section>`,
  );
  const chat = main.querySelector('#chat');
  const lastId = () => Number((chat.lastElementChild || {}).dataset?.id || 0);
  chat.scrollTop = chat.scrollHeight;
  const form = main.querySelector('#send');
  const ta = form.querySelector('textarea');
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  async function pull() {
    const r = await api(`/messages/${id}?after=${lastId()}`);
    if (r.messages.length) {
      chat.querySelector('.empty')?.remove();
      const atBottom = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80;
      chat.insertAdjacentHTML('beforeend', String(bubbles(r.messages)));
      if (atBottom) chat.scrollTop = chat.scrollHeight;
    }
  }
  onSubmit(form, async (d) => {
    await api(`/messages/${id}`, { method: 'POST', body: { body: d.body } });
    form.reset();
    await pull();
    chat.scrollTop = chat.scrollHeight;
    ta.focus();
  });
  const t = setInterval(() => {
    if (!isCurrent() || !document.body.contains(chat)) {
      clearInterval(t);
      return;
    }
    if (!document.hidden) pull().catch(() => {});
  }, POLL_MS);
  const inv = main.querySelector('#invite');
  if (inv)
    inv.onclick = () => {
      const m = modal(
        'Ajouter à la conversation',
        html`<form class="form" id="if">${userPicker()}<div class="actions"><button class="btn primary" type="submit">Ajouter</button></div></form>`,
      );
      onSubmit(m.el.querySelector('#if'), async (d) => {
        if (!d.user_id) throw new Error('Choisis un ninja');
        await api(`/messages/${id}/members`, { method: 'POST', body: { user_id: Number(d.user_id) } });
        m.close();
        toast('Ajouté');
        conversation(main, { id, isCurrent });
      });
    };
  const lv = main.querySelector('#leave');
  if (lv)
    lv.onclick = async () => {
      if (await confirmBox('Quitter cette conversation ?')) {
        await api(`/messages/${id}/members/me`, { method: 'DELETE' }).catch(fail);
        location.hash = '#/messages';
      }
    };
}
function bubbles(list) {
  if (!list.length) return empty("Aucun message pour l'instant.", '✉');
  return html`${list.map(
    (m) => html`<div class="bubble ${m.user_id === state.me.id ? 'mine' : ''}" data-id="${m.id}">
    ${m.user_id === state.me.id ? '' : avatar(m, 30)}<div><small><b>${who(m)}</b> · ${ago(m.at)}</small><p>${nl2br(m.body)}</p></div></div>`,
  )}`;
}
