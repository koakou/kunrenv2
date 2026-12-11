// Tests de bout en bout de l'API, calqués sur les critères de validation du cahier des charges.
// Lancement : npm test
process.env.NODE_ENV = 'test';
process.env.DB_FILE = ':memory:';
process.env.ADMIN_USERNAME = 'admin';
process.env.ADMIN_PASSWORD = 'admin-password';
process.env.SEED_DEMO = 'false';

const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../server');
const cfg = require('../config');

let base;
let server;
test.before(() => new Promise((resolve) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; resolve(); }); }));
test.after(() => server.close());

/** Petit client HTTP qui garde son cookie de session. */
function client() {
  let cookie = '';
  const call = async (method, path, body, { csrf = true } = {}) => {
    const res = await fetch(base + '/api' + path, {
      method,
      headers: { ...(cookie ? { cookie } : {}), ...(csrf ? { 'X-Requested-With': 'kunren' } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let data = null; try { data = await res.json(); } catch { /* vide */ }
    return { status: res.status, data };
  };
  return {
    get: (p) => call('GET', p), post: (p, b, o) => call('POST', p, b || {}, o), patch: (p, b) => call('PATCH', p, b),
    put: (p, b) => call('PUT', p, b), del: (p, b) => call('DELETE', p, b),
  };
}
async function register(name) {
  const c = client();
  const r = await c.post('/auth/register', { username: name, password: 'motdepasse1', char_name: name.toUpperCase() });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  c.id = r.data.user.id;
  return c;
}

const admin = client();
const ctx = {};

test('connexion admin et protection CSRF', async () => {
  const bad = await admin.post('/auth/login', { username: 'admin', password: 'faux' });
  assert.equal(bad.status, 401);
  const ok = await admin.post('/auth/login', { username: 'admin', password: 'admin-password' });
  assert.equal(ok.status, 200);
  assert.ok(ok.data.user.roles.includes('admin'));
  const noCsrf = await admin.post('/courses', { title: 'x' }, { csrf: false });
  assert.equal(noCsrf.status, 403);
});

test('un visiteur crée un compte, voit les cours et s\'inscrit', async () => {
  ctx.v1 = await register('visiteur1');
  const courses = await ctx.v1.get('/courses');
  assert.equal(courses.status, 200);
  assert.ok(courses.data.length > 0);
  const course = courses.data.find((c) => c.title.startsWith('Contrôle du chakra'));
  const ev = await admin.post('/events', { title: 'Contrôle du chakra', course_id: course.id, starts_at: new Date(Date.now() + 864e5).toISOString(), capacity: 1 });
  assert.equal(ev.status, 201);
  ctx.eventId = ev.data.id;
  const r = await ctx.v1.post(`/events/${ctx.eventId}/register`);
  assert.equal(r.data.status, 'inscrit');
  // Le visiteur n'a pas accès aux données réservées.
  assert.equal((await ctx.v1.get('/users')).status, 403);
  assert.equal((await ctx.v1.get('/scouting')).status, 403);
  assert.equal((await ctx.v1.get('/operations')).status, 403);
});

test('liste d\'attente : la place libérée profite au suivant', async () => {
  ctx.v2 = await register('visiteur2');
  const r = await ctx.v2.post(`/events/${ctx.eventId}/register`);
  assert.equal(r.data.status, 'attente');
  await ctx.v1.del(`/events/${ctx.eventId}/register`);
  const e = await ctx.v2.get(`/events/${ctx.eventId}`);
  assert.equal(e.data.my_status, 'inscrit');
  await ctx.v1.post(`/events/${ctx.eventId}/register`);
});

test('règle Zenkai : une seule nature avant le grade TKJ', async () => {
  const r = await ctx.v1.patch('/me', { chakra: ['Katon', 'Suiton'] });
  assert.equal(r.status, 400);
  const ok = await ctx.v1.patch('/me', { chakra: ['Katon'], path: 'Taijutsu' });
  assert.equal(ok.status, 200);
});

test('fiche validée : affectation automatique équilibrée, puis déplacement par un admin', async () => {
  const sub = await ctx.v1.post('/me/fiche/submit');
  assert.equal(sub.status, 200);
  const fiches = await admin.get('/fiches');
  assert.ok(fiches.data.some((f) => f.id === ctx.v1.id));
  const val = await admin.post(`/users/${ctx.v1.id}/fiche`, { decision: 'valide', grade: 'Genin' });
  assert.ok(val.data.battalion, 'doit être affecté automatiquement');
  const me = await ctx.v1.get('/me');
  assert.ok(me.data.roles.includes('ninja'));
  const base = me.data.battalions.filter((b) => b.kind === 'base');
  assert.equal(base.length, 1);
  // Un deuxième ninja va dans un autre bataillon de base (répartition équilibrée).
  await ctx.v2.patch('/me', { chakra: ['Doton'] });
  await ctx.v2.post('/me/fiche/submit');
  const v2 = await admin.post(`/users/${ctx.v2.id}/fiche`, { decision: 'valide' });
  assert.notEqual(v2.data.battalion, val.data.battalion);
  // L'admin déplace le premier ninja.
  const bats = (await admin.get('/battalions')).data.filter((b) => b.kind === 'base');
  const target = bats.find((b) => b.id !== base[0].id);
  const mv = await admin.post(`/battalions/${target.id}/members`, { user_id: ctx.v1.id, reason: 'Test' });
  assert.equal(mv.status, 201);
  const after = await ctx.v1.get('/me');
  assert.deepEqual(after.data.battalions.filter((b) => b.kind === 'base').map((b) => b.id), [target.id]);
  const notifs = await ctx.v1.get('/notifications');
  assert.ok(notifs.data.some((n) => n.title.includes(target.name)), 'le ninja est notifié');
});

test('chaque rôle ne voit que son panel', async () => {
  assert.equal((await ctx.v1.get('/admin/settings')).status, 403);
  assert.equal((await ctx.v1.get('/admin/audit')).status, 403);
  assert.equal((await ctx.v1.post('/operations', { name: 'x' })).status, 403);
  assert.equal((await ctx.v1.post('/scouting', { user_id: ctx.v2.id, comment: 'x' })).status, 403);
  assert.equal((await ctx.v1.get('/users')).status, 200, 'un ninja voit l\'annuaire');
  // Les droits sont réglables : on donne « scouting.write » aux ninjas puis on le retire.
  const perms = (await admin.get('/admin/permissions')).data;
  const matrix = { ...perms.matrix, ninja: [...perms.matrix.ninja, 'scouting.write'] };
  await admin.put('/admin/permissions', { matrix });
  assert.equal((await ctx.v1.get('/scouting')).status, 200);
  await admin.put('/admin/permissions', { matrix: perms.matrix });
  assert.equal((await ctx.v1.get('/scouting')).status, 403);
});

test('présence et note : XP attribuée, cours validé', async () => {
  const p = await admin.put(`/events/${ctx.eventId}/participants/${ctx.v1.id}`, { presence: 'present', note: 'SS' });
  assert.equal(p.status, 200);
  assert.ok(p.data.xp > 10);
  const v = await admin.post(`/events/${ctx.eventId}/validate`, { user_ids: [ctx.v1.id] });
  assert.ok(v.data.results[0].ok);
  const me = await ctx.v1.get('/me');
  assert.ok(me.data.xp > 0);
  assert.equal(me.data.completions.length, 1);
  assert.ok(me.data.badges.some((b) => b.name === 'Premier pas'), 'distinction automatique');
});

test('repérage → convocation → test écrit → correction → bataillon spécialisé', async () => {
  // Un instructeur
  ctx.inst = await register('instructeur1');
  await admin.put(`/users/${ctx.inst.id}/roles`, { roles: ['ninja', 'instructeur'] });
  const med = (await admin.get('/battalions')).data.find((b) => b.name === cfg.battalionName('medical'));
  const s = await ctx.inst.post('/scouting', { user_id: ctx.v1.id, comment: 'Très bon contrôle', targets: [med.id] });
  assert.equal(s.status, 201);
  // Le commandement (ici l'admin) réétudie puis convoque : le test actif part tout seul.
  await admin.patch(`/scouting/${s.data.id}`, { status: 'reetude' });
  const conv = await admin.patch(`/scouting/${s.data.id}`, { status: 'convoque', battalion_id: med.id });
  const appId = conv.data.application;
  let app = await ctx.v1.get(`/applications/${appId}`);
  assert.equal(app.data.status, 'test');
  assert.equal(app.data.test.questions.length, 0, 'questions cachées avant le début');
  await ctx.v1.post(`/applications/${appId}/start`);
  app = await ctx.v1.get(`/applications/${appId}`);
  assert.ok(app.data.test.questions.length > 0);
  assert.equal(app.data.test.questions[0].answer, undefined, 'les réponses ne fuient pas');
  const sub = await ctx.v1.post(`/applications/${appId}/submit`, { answers: [1, 0, 'Je trie les blessés par gravité…'] });
  assert.equal(sub.data.auto_score, 4);
  // Un simple instructeur ne corrige pas (réglage : commandement).
  assert.equal((await ctx.inst.post(`/applications/${appId}/grade`, { scores: [0, 0, 5] })).status, 403);
  const g = await admin.post(`/applications/${appId}/grade`, { scores: [0, 0, 5], comment: 'Bien' });
  assert.equal(g.data.final_score, 9);
  // Refus sans motif interdit, acceptation = affectation.
  assert.equal((await admin.post(`/applications/${appId}/decide`, { decision: 'refuse' })).status, 400);
  const d = await admin.post(`/applications/${appId}/decide`, { decision: 'accepte', reason: 'Excellent' });
  assert.equal(d.status, 200);
  const me = await ctx.v1.get('/me');
  assert.ok(me.data.battalions.some((b) => b.id === med.id));
  const sc = await admin.get('/scouting');
  assert.equal(sc.data.find((x) => x.id === s.data.id).status, 'accepte');
});

test('candidature spontanée soumise aux conditions (nature requise)', async () => {
  const katon = (await ctx.v2.get('/battalions')).data.find((b) => b.name === cfg.battalionName('katon'));
  assert.equal(katon.eligibility.eligible, false);
  const r = await ctx.v2.post('/applications', { battalion_id: katon.id });
  assert.equal(r.status, 403);
});

test('mobilisation : tout le bataillon est prévenu, rotation suggérée', async () => {
  const med = (await admin.get('/battalions')).data.find((b) => b.name === cfg.battalionName('medical'));
  const op = await admin.post('/operations', { kind: 'guerre', name: 'Opération test', starts_at: new Date(Date.now() + 3600e3).toISOString(), battalion_ids: [med.id] });
  assert.equal(op.status, 201);
  assert.ok(op.data.mobilized >= 1);
  const n = await ctx.v1.get('/notifications');
  assert.ok(n.data.some((x) => x.title.includes('Mobilisation')));
  const resp = await ctx.v1.post(`/operations/${op.data.id}/respond`, { response: 'present' });
  assert.equal(resp.status, 200);
  const rot = await admin.get('/rotation');
  assert.notEqual(rot.data[0].id, med.id, 'le bataillon engagé n\'est pas suggéré en premier');
  const sug = await admin.post(`/operations/${op.data.id}/mobilize`, { suggest: 1 });
  assert.equal(sug.status, 200);
  await admin.patch(`/operations/${op.data.id}`, { status: 'terminee', report: 'Succès' });
  const me = await ctx.v1.get('/me');
  assert.equal(me.data.stats.operations, 1);
});

test('bataillons dynamiques : création, effectif max, fusion, fermeture', async () => {
  const b = await admin.post('/battalions', { name: 'Bataillon de barrière', kind: 'special', max_members: 1 });
  assert.equal(b.status, 201);
  assert.equal((await admin.post(`/battalions/${b.data.id}/members`, { user_id: ctx.v2.id })).status, 201);
  const full = await admin.post(`/battalions/${b.data.id}/members`, { user_id: ctx.inst.id });
  assert.equal(full.status, 409);
  const forced = await admin.post(`/battalions/${b.data.id}/members`, { user_id: ctx.inst.id, force: true });
  assert.equal(forced.status, 201, 'dérogation admin');
  const other = await admin.post('/battalions', { name: 'Bataillon de soutien', kind: 'special' });
  const m = await admin.post(`/battalions/${b.data.id}/merge`, { into: other.data.id });
  assert.equal(m.data.moved, 2);
  const closed = await admin.get(`/battalions/${b.data.id}`);
  assert.equal(closed.data.status, 'ferme');
});

test('suppression d\'un bataillon sans code : confirmation par le nom, membres réaffectés', async () => {
  const b = await admin.post('/battalions', { name: 'Bataillon éphémère', kind: 'base' });
  assert.equal((await admin.post(`/battalions/${b.data.id}/members`, { user_id: ctx.v2.id, force: true })).status, 201);
  assert.equal((await ctx.v1.del(`/battalions/${b.data.id}`, { confirm: 'Bataillon éphémère' })).status, 403, 'un ninja ne supprime pas');
  assert.equal((await admin.del(`/battalions/${b.data.id}`, { confirm: 'mauvais nom' })).status, 400);
  const ok = await admin.del(`/battalions/${b.data.id}`, { confirm: 'Bataillon éphémère' });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal((await admin.get(`/battalions/${b.data.id}`)).status, 404);
  const me = await ctx.v2.get('/me');
  assert.ok(me.data.battalions.some((x) => x.kind === 'base'), 'membre réaffecté à un bataillon de base');
});

test('catégories sans code : ajout, renommage propagé, remplacement à la suppression', async () => {
  // Nouvelle catégorie de cours, utilisée tout de suite
  const add = await admin.post('/admin/lists/courseCategories', { label: 'Atelier clan' });
  assert.equal(add.status, 200, JSON.stringify(add.data));
  const cats = add.data.find((l) => l.key === 'courseCategories').items;
  const atelier = cats.find((c) => c.label === 'Atelier clan');
  assert.equal(atelier.key, 'atelier_clan');
  const c = await admin.post('/courses', { title: 'Sceaux du clan', category: 'atelier_clan' });
  assert.equal(c.status, 201, JSON.stringify(c.data));
  assert.equal((await admin.post('/courses', { title: 'X', category: 'inconnue' })).status, 400);
  // Une catégorie utilisée ne part pas sans remplacement
  assert.equal((await admin.post('/admin/lists/courseCategories/delete', { value: 'atelier_clan' })).status, 409);
  assert.equal((await admin.post('/admin/lists/courseCategories/delete', { value: 'atelier_clan', replace: 'cours' })).status, 200);
  assert.equal((await admin.get('/courses?all=1')).data.find((x) => x.id === c.data.id).category, 'cours');
  // Nouveau type d'opération avec suivi de cible
  await admin.post('/admin/lists/operationKinds', { label: 'Escorte', icon: '🛡', target: true });
  const op = await admin.post('/operations', { kind: 'escorte', name: 'Escorte du daimyo', target_name: 'Daimyo' });
  assert.equal(op.status, 201, JSON.stringify(op.data));
  assert.equal((await admin.get(`/operations/${op.data.id}`)).data.target_status, 'en_fuite');
  // Renommer un grade met à jour les fiches
  const before = (await ctx.v1.get('/me')).data.grade;
  const r = await admin.patch('/admin/lists/grades', { value: before, label: before + ' (renommé)' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await ctx.v1.get('/me')).data.grade, before + ' (renommé)');
  assert.ok((await admin.get('/meta')).data.settings.grades.includes(before + ' (renommé)'));
  // Ordre
  const g = (await admin.get('/admin/lists')).data.find((l) => l.key === 'evalScale').items;
  const rev = [...g].reverse();
  assert.deepEqual((await admin.put('/admin/lists/evalScale/order', { values: rev })).data.find((l) => l.key === 'evalScale').items, rev);
  assert.equal((await ctx.v1.get('/admin/lists')).status, 403);
});

test('suppression d\'un cours par son auteur', async () => {
  const c = await admin.post('/courses', { title: 'Cours à supprimer' });
  assert.equal((await admin.del(`/courses/${c.data.id}`)).status, 200);
  assert.ok(!(await admin.get('/courses?all=1')).data.some((x) => x.id === c.data.id));
});

test('escouades et annonces', async () => {
  const s = await ctx.inst.post('/squads', { name: 'Escouade test', purpose: 'Capture de drapeau' });
  assert.equal(s.status, 201);
  assert.equal((await ctx.inst.post(`/squads/${s.data.id}/members`, { user_id: ctx.v1.id })).status, 201);
  const a = await admin.post('/announcements', { title: 'Annonce générale', body: 'Bonjour' });
  assert.equal(a.status, 201);
  assert.ok((await ctx.v1.get('/announcements')).data.some((x) => x.title === 'Annonce générale'));
});

test('toutes les actions sensibles sont dans le journal', async () => {
  const j = await admin.get('/admin/audit');
  const actions = new Set(j.data.map((x) => x.action));
  for (const a of ['affectation', 'accès ninja', 'repérage', 'convocation', 'candidature acceptée', 'mobilisation', 'droits modifiés', 'fusion de bataillons', 'bataillon supprimé']) {
    assert.ok(actions.has(a), `action « ${a} » absente du journal`);
  }
});

test('calendrier .ics et exports CSV', async () => {
  const cal = await ctx.v1.get('/me/calendar');
  const ics = await fetch(cal.data.url.replace(/^https?:\/\/[^/]+/, base)).then((r) => r.text());
  assert.ok(ics.startsWith('BEGIN:VCALENDAR'));
  const csv = await fetch(base + '/api/admin/export/ninjas.csv', { headers: { cookie: '' } });
  assert.equal(csv.status, 401);
});

test('espace Diplomatie : séparé des accès de Kunren', async () => {
  // Un instructeur de Kunren n'entre pas dans la diplomatie
  assert.equal((await ctx.inst.get('/spaces/diplomatie')).status, 403);
  assert.equal((await ctx.inst.get('/treasury')).status, 403);
  assert.equal((await ctx.inst.get('/relations')).status, 403);
  // L'admin voit les 3 pôles et nomme un responsable à l'Administration
  const sp = await admin.get('/spaces/diplomatie');
  assert.equal(sp.status, 200);
  assert.deepEqual(sp.data.poles.map((p) => p.key).sort(), ['administration', 'formation-diplomatique', 'recrutement']);
  ctx.dip = await register('diplomate1');
  assert.equal((await ctx.dip.get('/spaces/diplomatie')).status, 403);
  assert.equal((await admin.post('/poles/administration/members', { user_id: ctx.dip.id, rank: 'responsable' })).status, 201);
  const me = await ctx.dip.get('/meta');
  assert.deepEqual(me.data.me.spaces, ['diplomatie']);
  const mine = await ctx.dip.get('/spaces/diplomatie');
  assert.equal(mine.status, 200);
  assert.ok(mine.data.access.treasuryWrite && mine.data.access.relationsEdit);
  // Un simple membre de la Formation ne voit pas l'intérieur de l'Administration ni ses documents réservés
  ctx.dip2 = await register('diplomate2');
  assert.equal((await ctx.dip.post('/poles/administration/docs', { title: 'Procédure cadres', access: 'cadres' })).status, 201);
  assert.equal((await admin.post('/poles/formation-diplomatique/members', { user_id: ctx.dip2.id })).status, 201);
  const adm = await ctx.dip2.get('/poles/administration');
  assert.equal(adm.status, 200);
  assert.equal(adm.data.activity, undefined);
  assert.equal((await ctx.dip2.get('/treasury')).status, 403);
  // Un adjoint ne peut pas nommer de cadre
  assert.equal((await ctx.dip.post('/poles/administration/members', { user_id: ctx.dip2.id, rank: 'adjoint' })).status, 201);
  assert.equal((await ctx.dip2.post('/poles/administration/members', { user_id: ctx.v1.id, rank: 'responsable' })).status, 403);
});

test('trésorerie, relations et activité en direct', async () => {
  assert.equal((await ctx.dip.post('/treasury', { amount: 5000, label: 'Mission d\'escorte', category: 'Missions' })).status, 201);
  assert.equal((await ctx.dip.post('/treasury', { amount: -1200, label: 'Cadeaux à l\'ambassade', category: 'Diplomatie' })).status, 201);
  assert.equal((await ctx.dip.post('/treasury', { amount: 0, label: 'rien' })).status, 400);
  const t = await ctx.dip.get('/treasury');
  assert.equal(t.data.balance, 3800);
  const rel = (await ctx.dip.get('/relations')).data.relations.find((r) => r.name === 'Suna');
  assert.equal((await ctx.dip.patch(`/relations/${rel.id}`, { status: 'allie', leader: 'À préciser' })).status, 200);
  const live = await ctx.dip.get('/spaces/diplomatie/live');
  assert.ok(live.data.activity.some((a) => a.text.includes('Suna')));
  assert.ok(live.data.activity.some((a) => a.text.includes('Trésorerie')));
  assert.ok(live.data.members.some((m) => m.id === ctx.dip.id && m.online));
});

test('messagerie : privée et salons de l\'espace', async () => {
  const c = await ctx.dip.post('/messages', { user_ids: [ctx.dip2.id], subject: 'Ambassade de Suna', body: 'On prépare la visite ?' });
  assert.equal(c.status, 201);
  assert.equal((await ctx.dip2.get('/messages/unread')).data.unread >= 1, true);
  const conv = await ctx.dip2.get(`/messages/${c.data.id}`);
  assert.equal(conv.data.messages.length, 1);
  assert.equal((await ctx.dip2.post(`/messages/${c.data.id}`, { body: 'Oui, demain.' })).status, 201);
  // Un ninja extérieur ne lit ni la conversation, ni le salon de l'espace
  assert.equal((await ctx.v1.get(`/messages/${c.data.id}`)).status, 404);
  const salon = (await ctx.dip.get('/spaces/diplomatie')).data.salon_id;
  assert.equal((await ctx.dip.post(`/messages/${salon}`, { body: 'Bienvenue à tous.' })).status, 201);
  assert.equal((await ctx.inst.get(`/messages/${salon}`)).status, 404);
});

test('familles du lore Zenkai et correspondances de rôles Discord', async () => {
  const meta = (await admin.get('/meta')).data;
  const names = meta.families.map((f) => f.name);
  for (const n of ['Amano', 'Shinokawa', 'Fukurō', 'Amatsugi']) assert.ok(names.includes(n), n);
  assert.ok(!meta.clans.some((c) => ['Yamanaka', 'Inuzuka'].includes(c.name)));
  // Le joueur choisit sa famille avant validation ; le staff peut la corriger ensuite
  const v = await register('famille1');
  const amano = meta.families.find((f) => f.name === 'Amano');
  const r = await v.patch('/me', { family_id: amano.id });
  assert.equal(r.data.family.name, 'Amano');
  const shino = meta.families.find((f) => f.name === 'Shinokawa');
  assert.equal((await admin.patch(`/users/${v.id}`, { family_id: shino.id })).status, 200);
  assert.equal((await admin.get(`/users/${v.id}`)).data.family.name, 'Shinokawa');
  // Gestion des familles
  const nf = await admin.post('/admin/families', { name: 'Famille test', kind: 'Clan mineur' });
  assert.equal(nf.status, 201);
  assert.equal((await admin.del(`/admin/families/${shino.id}`)).status, 200);
  assert.equal((await admin.get(`/users/${v.id}`)).data.family, null);
  // Correspondances : validées, réservées à l'administration
  const bad = await admin.put('/admin/discord-roles', { map: [{ id: 'abc', type: 'famille', value: String(amano.id) }] });
  assert.equal(bad.status, 400);
  const ok = await admin.put('/admin/discord-roles', { map: [{ id: '123456789012345678', label: 'Amano', type: 'famille', value: String(amano.id) }, { id: '223456789012345678', type: 'pole', value: 'recrutement' }] });
  assert.equal(ok.status, 200); assert.equal(ok.data.count, 2);
  assert.equal((await admin.get('/admin/discord-roles')).data.map.length, 2);
  assert.equal((await v.get('/admin/discord-roles')).status, 403);
});

test('Discord : rôles appliqués (ajouts, grade le plus haut, retraits en option) et commandes du bot', async () => {
  const db = require('../src/db');
  const sync = require('../src/discord/sync');
  const cmd = require('../src/discord/commands');
  const bot = require('../src/discord/bot');
  const meta = (await admin.get('/meta')).data;
  const amano = meta.families.find((f) => f.name === 'Amano');
  const uchiha = meta.clans.find((c) => c.name === 'Uchiha');
  const R = { fam: '100000000000000001', pole: '100000000000000002', genin: '100000000000000003', chunin: '100000000000000004', clan: '100000000000000005', ninja: '100000000000000006' };
  const put = await admin.put('/admin/discord-roles', {
    map: [
      { id: R.fam, type: 'famille', value: String(amano.id) }, { id: R.pole, type: 'pole', value: 'recrutement' },
      { id: R.genin, type: 'grade', value: 'Genin' }, { id: R.chunin, type: 'grade', value: 'Chunin' },
      { id: R.clan, type: 'clan', value: String(uchiha.id) }, { id: R.ninja, type: 'role', value: 'ninja' },
    ],
    options: { removals: false, dm: true },
  });
  assert.equal(put.status, 200);
  const st = (await admin.get('/admin/discord-roles')).data;
  assert.equal(st.options.dm, true); assert.equal(st.bot.configured, false); assert.deepEqual(st.roles, []);

  const v = await register('discord1');
  db.run('UPDATE users SET discord_id = ? WHERE id = ?', '900000000000000001', v.id);
  const changes = sync.applyRoles(v.id, [R.fam, R.pole, R.genin, R.chunin, R.clan, R.ninja], { source: 'test' });
  assert.ok(changes.includes('Famille : Amano') && changes.includes('Clan : Uchiha') && changes.includes('Grade : Chunin'), changes.join(' | '));
  let p = (await admin.get(`/users/${v.id}`)).data;
  assert.equal(p.family.name, 'Amano'); assert.equal(p.grade, 'Chunin'); assert.ok(p.roles.includes('ninja'));
  assert.ok(db.get("SELECT 1 AS x FROM pole_members m JOIN poles p ON p.id = m.pole_id WHERE p.key = 'recrutement' AND m.user_id = ?", v.id));
  assert.deepEqual(sync.applyRoles(v.id, [R.fam, R.pole, R.genin, R.chunin, R.clan, R.ninja]), [], 'deuxième passage sans changement');
  // Sans l'option, rien n'est retiré
  assert.deepEqual(sync.applyRoles(v.id, [], { removed: [R.fam], authoritative: true }), []);
  // Avec l'option : famille, clan et place de simple membre retirés ; grade et accès ninja conservés
  db.setSetting('discordSyncRemovals', true);
  const gone = sync.applyRoles(v.id, [], { authoritative: true });
  assert.ok(gone.includes('Famille retirée : Amano') && gone.includes('Clan retiré : Uchiha') && gone.includes('Pôle quitté : Recrutement'), gone.join(' | '));
  p = (await admin.get(`/users/${v.id}`)).data;
  assert.equal(p.family, null); assert.equal(p.clan, null); assert.equal(p.grade, 'Chunin'); assert.ok(p.roles.includes('ninja'));
  db.setSetting('discordSyncRemovals', false);

  // Commandes (sans Discord)
  const f = cmd.handle('fiche', { discordId: '900000000000000001' });
  assert.equal(f.embeds[0].title, 'DISCORD1'); assert.ok(f.flags);
  assert.match(cmd.handle('fiche', { discordId: '999' }).content, /pas encore relié/);
  assert.match(cmd.handle('fiche', { discordId: '999', targetId: '900000000000000001' }).content, /ninjas validés/);
  const s = cmd.handle('sync', { discordId: '900000000000000001', roles: [R.fam] });
  assert.match(s.content, /Famille : Amano/);
  assert.ok(cmd.handle('classement').embeds[0].description.includes('DISCORD1'));
  assert.ok(cmd.handle('bataillons').embeds[0].fields.length >= 1);
  assert.ok(cmd.handle('cours', {}).content || cmd.handle('cours', {}).embeds);
  assert.equal(cmd.DEFINITIONS.length, 6);
  // Bot absent : aucune erreur, aucun message privé
  assert.equal(bot.notifyDM([v.id], 'x', 'y'), 0);
  // Préférence personnelle des messages privés
  const me = await v.patch('/me', { discord_dm: false });
  assert.equal(me.data.discord_dm, false);
});
