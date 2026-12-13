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
test.before(
  () =>
    new Promise((resolve) => {
      server = app.listen(0, () => {
        base = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    }),
);
test.after(() => server.close());

/** Petit client HTTP qui garde son cookie de session. */
function client() {
  let cookie = '';
  const call = async (method, path, body, { csrf = true } = {}) => {
    const res = await fetch(base + '/api' + path, {
      method,
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(csrf ? { 'X-Requested-With': 'kunren' } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let data = null;
    try {
      data = await res.json();
    } catch {
      /* vide */
    }
    return { status: res.status, data };
  };
  return {
    get: (p) => call('GET', p),
    post: (p, b, o) => call('POST', p, b || {}, o),
    patch: (p, b) => call('PATCH', p, b),
    put: (p, b) => call('PUT', p, b),
    del: (p, b) => call('DELETE', p, b),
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

test("un visiteur crée un compte, voit les cours et s'inscrit", async () => {
  ctx.v1 = await register('visiteur1');
  const courses = await ctx.v1.get('/courses');
  assert.equal(courses.status, 200);
  assert.ok(courses.data.length > 0);
  const course = courses.data.find((c) => c.title.startsWith('Contrôle du chakra'));
  const ev = await admin.post('/events', {
    title: 'Contrôle du chakra',
    course_id: course.id,
    starts_at: new Date(Date.now() + 864e5).toISOString(),
    capacity: 1,
  });
  assert.equal(ev.status, 201);
  ctx.eventId = ev.data.id;
  const r = await ctx.v1.post(`/events/${ctx.eventId}/register`);
  assert.equal(r.data.status, 'inscrit');
  // Le visiteur n'a pas accès aux données réservées.
  assert.equal((await ctx.v1.get('/users')).status, 403);
  assert.equal((await ctx.v1.get('/scouting')).status, 403);
  assert.equal((await ctx.v1.get('/operations')).status, 403);
});

test("liste d'attente : la place libérée profite au suivant", async () => {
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
  assert.deepEqual(
    after.data.battalions.filter((b) => b.kind === 'base').map((b) => b.id),
    [target.id],
  );
  const notifs = await ctx.v1.get('/notifications');
  assert.ok(
    notifs.data.some((n) => n.title.includes(target.name)),
    'le ninja est notifié',
  );
});

test('chaque rôle ne voit que son panel', async () => {
  assert.equal((await ctx.v1.get('/admin/settings')).status, 403);
  assert.equal((await ctx.v1.get('/admin/audit')).status, 403);
  assert.equal((await ctx.v1.post('/operations', { name: 'x' })).status, 403);
  assert.equal((await ctx.v1.post('/scouting', { user_id: ctx.v2.id, comment: 'x' })).status, 403);
  assert.equal((await ctx.v1.get('/users')).status, 200, "un ninja voit l'annuaire");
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
  assert.ok(
    me.data.badges.some((b) => b.name === 'Premier pas'),
    'distinction automatique',
  );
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
  const sub = await ctx.v1.post(`/applications/${appId}/submit`, {
    answers: [1, 0, 'Je trie les blessés par gravité…'],
  });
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
  const op = await admin.post('/operations', {
    kind: 'guerre',
    name: 'Opération test',
    starts_at: new Date(Date.now() + 3600e3).toISOString(),
    battalion_ids: [med.id],
  });
  assert.equal(op.status, 201);
  assert.ok(op.data.mobilized >= 1);
  const n = await ctx.v1.get('/notifications');
  assert.ok(n.data.some((x) => x.title.includes('Mobilisation')));
  const resp = await ctx.v1.post(`/operations/${op.data.id}/respond`, { response: 'present' });
  assert.equal(resp.status, 200);
  const rot = await admin.get('/rotation');
  assert.notEqual(rot.data[0].id, med.id, "le bataillon engagé n'est pas suggéré en premier");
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

test("suppression d'un bataillon sans code : confirmation par le nom, membres réaffectés", async () => {
  const b = await admin.post('/battalions', { name: 'Bataillon éphémère', kind: 'base' });
  assert.equal((await admin.post(`/battalions/${b.data.id}/members`, { user_id: ctx.v2.id, force: true })).status, 201);
  assert.equal(
    (await ctx.v1.del(`/battalions/${b.data.id}`, { confirm: 'Bataillon éphémère' })).status,
    403,
    'un ninja ne supprime pas',
  );
  assert.equal((await admin.del(`/battalions/${b.data.id}`, { confirm: 'mauvais nom' })).status, 400);
  const ok = await admin.del(`/battalions/${b.data.id}`, { confirm: 'Bataillon éphémère' });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal((await admin.get(`/battalions/${b.data.id}`)).status, 404);
  const me = await ctx.v2.get('/me');
  assert.ok(
    me.data.battalions.some((x) => x.kind === 'base'),
    'membre réaffecté à un bataillon de base',
  );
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
  assert.equal(
    (await admin.post('/admin/lists/courseCategories/delete', { value: 'atelier_clan', replace: 'cours' })).status,
    200,
  );
  assert.equal((await admin.get('/courses?all=1')).data.find((x) => x.id === c.data.id).category, 'cours');
  // Nouveau type d'opération avec suivi de cible
  await admin.post('/admin/lists/operationKinds', { label: 'Protection rapprochée', icon: '護', target: true });
  const op = await admin.post('/operations', {
    kind: 'protection_rapprochee',
    name: 'Escorte du daimyo',
    target_name: 'Daimyo',
  });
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
  assert.deepEqual(
    (await admin.put('/admin/lists/evalScale/order', { values: rev })).data.find((l) => l.key === 'evalScale').items,
    rev,
  );
  assert.equal((await ctx.v1.get('/admin/lists')).status, 403);
});

test("suppression d'un cours par son auteur", async () => {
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
  for (const a of [
    'affectation',
    'accès ninja',
    'repérage',
    'convocation',
    'candidature acceptée',
    'mobilisation',
    'droits modifiés',
    'fusion de bataillons',
    'bataillon supprimé',
  ]) {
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
  assert.equal(
    (await admin.post('/poles/administration/members', { user_id: ctx.dip.id, rank: 'responsable' })).status,
    201,
  );
  const me = await ctx.dip.get('/meta');
  assert.deepEqual(me.data.me.spaces, ['diplomatie']);
  const mine = await ctx.dip.get('/spaces/diplomatie');
  assert.equal(mine.status, 200);
  assert.ok(mine.data.access.treasuryWrite && mine.data.access.relationsEdit);
  // Un simple membre de la Formation ne voit pas l'intérieur de l'Administration ni ses documents réservés
  ctx.dip2 = await register('diplomate2');
  assert.equal(
    (await ctx.dip.post('/poles/administration/docs', { title: 'Procédure cadres', access: 'cadres' })).status,
    201,
  );
  assert.equal((await admin.post('/poles/formation-diplomatique/members', { user_id: ctx.dip2.id })).status, 201);
  const adm = await ctx.dip2.get('/poles/administration');
  assert.equal(adm.status, 200);
  assert.equal(adm.data.activity, undefined);
  assert.equal((await ctx.dip2.get('/treasury')).status, 403);
  // Un adjoint ne peut pas nommer de cadre
  assert.equal(
    (await ctx.dip.post('/poles/administration/members', { user_id: ctx.dip2.id, rank: 'adjoint' })).status,
    201,
  );
  assert.equal(
    (await ctx.dip2.post('/poles/administration/members', { user_id: ctx.v1.id, rank: 'responsable' })).status,
    403,
  );
});

test('trésorerie, relations et activité en direct', async () => {
  assert.equal(
    (await ctx.dip.post('/treasury', { amount: 5000, label: "Mission d'escorte", category: 'Missions' })).status,
    201,
  );
  assert.equal(
    (await ctx.dip.post('/treasury', { amount: -1200, label: "Cadeaux à l'ambassade", category: 'Diplomatie' })).status,
    201,
  );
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

test("messagerie : privée et salons de l'espace", async () => {
  const c = await ctx.dip.post('/messages', {
    user_ids: [ctx.dip2.id],
    subject: 'Ambassade de Suna',
    body: 'On prépare la visite ?',
  });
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
  const bad = await admin.put('/admin/discord-roles', {
    map: [{ id: 'abc', type: 'famille', value: String(amano.id) }],
  });
  assert.equal(bad.status, 400);
  const ok = await admin.put('/admin/discord-roles', {
    map: [
      { id: '123456789012345678', label: 'Amano', type: 'famille', value: String(amano.id) },
      { id: '223456789012345678', type: 'pole', value: 'recrutement' },
    ],
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.count, 2);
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
  const R = {
    fam: '100000000000000001',
    pole: '100000000000000002',
    genin: '100000000000000003',
    chunin: '100000000000000004',
    clan: '100000000000000005',
    ninja: '100000000000000006',
  };
  const put = await admin.put('/admin/discord-roles', {
    map: [
      { id: R.fam, type: 'famille', value: String(amano.id) },
      { id: R.pole, type: 'pole', value: 'recrutement' },
      { id: R.genin, type: 'grade', value: 'Genin' },
      { id: R.chunin, type: 'grade', value: 'Chunin' },
      { id: R.clan, type: 'clan', value: String(uchiha.id) },
      { id: R.ninja, type: 'role', value: 'ninja' },
    ],
    options: { removals: false, dm: true },
  });
  assert.equal(put.status, 200);
  const st = (await admin.get('/admin/discord-roles')).data;
  assert.equal(st.options.dm, true);
  assert.equal(st.bot.configured, false);
  assert.deepEqual(st.roles, []);

  const v = await register('discord1');
  db.run('UPDATE users SET discord_id = ? WHERE id = ?', '900000000000000001', v.id);
  const changes = sync.applyRoles(v.id, [R.fam, R.pole, R.genin, R.chunin, R.clan, R.ninja], { source: 'test' });
  assert.ok(
    changes.includes('Famille : Amano') && changes.includes('Clan : Uchiha') && changes.includes('Grade : Chunin'),
    changes.join(' | '),
  );
  let p = (await admin.get(`/users/${v.id}`)).data;
  assert.equal(p.family.name, 'Amano');
  assert.equal(p.grade, 'Chunin');
  assert.ok(p.roles.includes('ninja'));
  assert.ok(
    db.get(
      "SELECT 1 AS x FROM pole_members m JOIN poles p ON p.id = m.pole_id WHERE p.key = 'recrutement' AND m.user_id = ?",
      v.id,
    ),
  );
  assert.deepEqual(
    sync.applyRoles(v.id, [R.fam, R.pole, R.genin, R.chunin, R.clan, R.ninja]),
    [],
    'deuxième passage sans changement',
  );
  // Sans l'option, rien n'est retiré
  assert.deepEqual(sync.applyRoles(v.id, [], { removed: [R.fam], authoritative: true }), []);
  // Avec l'option : famille, clan et place de simple membre retirés ; grade et accès ninja conservés
  db.setSetting('discordSyncRemovals', true);
  const gone = sync.applyRoles(v.id, [], { authoritative: true });
  assert.ok(
    gone.includes('Famille retirée : Amano') &&
      gone.includes('Clan retiré : Uchiha') &&
      gone.includes('Pôle quitté : Recrutement'),
    gone.join(' | '),
  );
  p = (await admin.get(`/users/${v.id}`)).data;
  assert.equal(p.family, null);
  assert.equal(p.clan, null);
  assert.equal(p.grade, 'Chunin');
  assert.ok(p.roles.includes('ninja'));
  db.setSetting('discordSyncRemovals', false);

  // Commandes (sans Discord)
  const f = cmd.handle('livret', { discordId: '900000000000000001' });
  assert.equal(f.embeds[0].title, 'DISCORD1');
  assert.ok(f.flags);
  assert.match(cmd.handle('livret', { discordId: '999' }).content, /pas encore relié/);
  assert.match(cmd.handle('livret', { discordId: '999', targetId: '900000000000000001' }).content, /ninjas validés/);
  const s = cmd.handle('sync', { discordId: '900000000000000001', roles: [R.fam] });
  assert.match(s.content, /Famille : Amano/);
  assert.ok(cmd.handle('honneur').embeds[0].description.includes('DISCORD1'));
  assert.ok(cmd.handle('bataillons').embeds[0].fields.length >= 1);
  assert.ok(cmd.handle('cours', {}).content || cmd.handle('cours', {}).embeds);
  assert.equal(cmd.DEFINITIONS.length, 6);
  // Bot absent : aucune erreur, aucun message privé
  assert.equal(bot.notifyDM([v.id], 'x', 'y'), 0);
  // Préférence personnelle des messages privés
  const me = await v.patch('/me', { discord_dm: false });
  assert.equal(me.data.discord_dm, false);
});

test("casiers de l'instruction : préparation privée, partage, séance avec déroulé", async () => {
  assert.equal((await ctx.v1.get('/locker/kunren')).status, 403, "un simple ninja n'a pas de casier d'instruction");
  assert.equal((await ctx.v1.get('/meta')).data.me.locker, false);
  assert.equal((await ctx.inst.get('/meta')).data.me.locker, true);
  const c = await ctx.inst.post('/locker/kunren', {
    kind: 'preparation',
    title: 'Lecture de terrain',
    data: {
      type: 'cours',
      objectifs: 'Lire un terrain',
      notes: 'rappel perso',
      etapes: [
        { titre: 'Accueil', duree: 5 },
        { titre: 'Exercice', duree: 20, contenu: 'Carte du secteur' },
      ],
    },
  });
  assert.equal(c.status, 201);
  const id = c.data.id;
  const it = (await ctx.inst.get(`/locker/item/${id}`)).data;
  assert.equal(it.status, 'brouillon');
  assert.ok(it.progress > 0 && it.progress < 100);
  // Privée tant qu'elle n'est pas partagée
  assert.equal((await admin.get(`/locker/item/${id}`)).status, 404);
  assert.ok(!(await admin.get('/locker/kunren')).data.shared.some((x) => x.id === id));
  const full = {
    ...it.data,
    public: 'Aspirants',
    points_cles: "Observer avant d'agir",
    exercices: 'Relevé',
    questions: 'Pourquoi ?',
    materiel: 'Une carte',
  };
  assert.equal((await ctx.inst.patch(`/locker/item/${id}`, { data: full, status: 'prete' })).data.progress, 100);
  assert.equal((await ctx.inst.post(`/locker/item/${id}/propose`)).data.status, 'proposee');
  assert.ok(
    (await admin.get('/locker/kunren')).data.shared.some((x) => x.id === id),
    "visible dans la bibliothèque de l'instruction",
  );
  const seen = await admin.get(`/locker/item/${id}`);
  assert.equal(seen.status, 200);
  assert.equal(seen.data.data.notes, undefined, 'les notes perso ne sortent pas du casier');
  assert.equal((await admin.patch(`/locker/item/${id}`, { title: 'x' })).status, 403, "seul l'auteur modifie");
  const cp = await admin.post(`/locker/item/${id}/copy`);
  assert.equal(cp.status, 201);
  assert.equal((await admin.get(`/locker/item/${cp.data.id}`)).data.data.notes, undefined);
  // Séance programmée depuis la préparation
  const ev = await ctx.inst.post('/events', {
    title: 'Lecture de terrain',
    starts_at: new Date(Date.now() + 864e5).toISOString(),
    duration_min: 30,
    locker_id: id,
  });
  assert.equal(ev.status, 201);
  const evId = ev.data.id;
  const mgr = (await ctx.inst.get(`/events/${evId}`)).data;
  assert.equal(mgr.plan.etapes.length, 2);
  assert.equal(mgr.plan.source_id, id);
  assert.equal(mgr.description, 'Lire un terrain');
  assert.equal((await ctx.v1.post(`/events/${evId}/register`)).data.status, 'inscrit');
  const pub = (await ctx.v1.get(`/events/${evId}`)).data;
  assert.deepEqual(
    Object.keys(pub.plan).sort(),
    ['materiel', 'objectifs'],
    'les inscrits ne voient que les objectifs et le matériel',
  );
  assert.ok((await ctx.inst.get('/events?mine=1')).data.find((e) => e.id === evId).has_plan);
  // Message aux inscrits : réservé à l'encadrant
  assert.equal((await ctx.v1.post(`/events/${evId}/notify`, { message: 'Salut' })).status, 403);
  assert.equal((await ctx.inst.post(`/events/${evId}/notify`, { message: '' })).status, 400);
  assert.equal((await ctx.inst.post(`/events/${evId}/notify`, { message: 'Rendez-vous au terrain n°3' })).data.sent, 1);
  assert.ok(
    (await ctx.v1.get('/notifications')).data.some(
      (n) => n.title === 'Séance « Lecture de terrain »' && n.body.includes('terrain n°3'),
    ),
  );
  // Retirer puis rejoindre un déroulé
  assert.equal((await ctx.inst.post(`/events/${evId}/plan`, { locker_id: null })).data.plan, null);
  assert.equal((await ctx.inst.post(`/events/${evId}/plan`, { locker_id: id })).data.plan.etapes.length, 2);
  assert.equal(
    (await ctx.inst.post(`/events/${evId}/plan`, { locker_id: cp.data.id })).status,
    400,
    "la copie privée de l'admin est hors de portée",
  );
  // Suppression par l'auteur seulement
  assert.equal((await ctx.inst.del(`/locker/item/${cp.data.id}`)).status, 403);
  assert.equal((await admin.del(`/locker/item/${cp.data.id}`)).status, 200);
});

test('casiers de la diplomatie : proposition à un pôle, relecture par les cadres, publication', async () => {
  assert.equal((await ctx.inst.get('/locker/diplomatie')).status, 403, "l'instruction n'a pas de casier diplomatique");
  const c = await ctx.dip2.post('/locker/diplomatie', {
    kind: 'preparation',
    title: "Protocole d'accueil",
    data: { type: 'formation', objectifs: 'Accueillir une délégation' },
  });
  assert.equal(c.status, 201);
  const id = c.data.id;
  assert.equal((await ctx.dip.get(`/locker/item/${id}`)).status, 404, "privée tant qu'elle n'est pas proposée");
  const keys = (await ctx.dip2.get('/locker/diplomatie')).data.poles.map((p) => p.key);
  assert.ok(
    keys.includes('formation-diplomatique') && keys.includes('administration') && !keys.includes('recrutement'),
  );
  assert.equal((await ctx.dip2.post(`/locker/item/${id}/propose`, { pole: 'recrutement' })).status, 400);
  assert.equal((await ctx.dip2.post(`/locker/item/${id}/propose`, { pole: 'administration' })).status, 200);
  assert.equal(
    (await ctx.dip2.patch(`/locker/item/${id}`, { title: 'Autre' })).status,
    400,
    'verrouillée pendant la relecture',
  );
  assert.ok((await ctx.dip.get('/notifications')).data.some((n) => n.title.startsWith('📥 À relire')));
  assert.ok((await ctx.dip.get('/locker/diplomatie')).data.reviews.some((x) => x.id === id));
  assert.equal(
    (await ctx.dip2.post(`/locker/item/${id}/review`, { decision: 'validee' })).status,
    403,
    'on ne relit pas sa propre fiche',
  );
  assert.equal(
    (await ctx.dip.post(`/locker/item/${id}/review`, { decision: 'a_revoir' })).status,
    400,
    'un mot est obligatoire pour renvoyer',
  );
  assert.equal(
    (await ctx.dip.post(`/locker/item/${id}/review`, { decision: 'a_revoir', note: 'Ajoute le déroulé' })).status,
    200,
  );
  const back = (await ctx.dip2.get(`/locker/item/${id}`)).data;
  assert.equal(back.status, 'a_revoir');
  assert.equal(back.review_note, 'Ajoute le déroulé');
  assert.ok(back.can.edit);
  assert.equal(
    (
      await ctx.dip2.patch(`/locker/item/${id}`, {
        data: { ...back.data, etapes: [{ titre: 'Accueil de la délégation', duree: 10 }] },
      })
    ).status,
    200,
  );
  await ctx.dip2.post(`/locker/item/${id}/propose`, { pole: 'administration' });
  assert.equal((await ctx.dip.post(`/locker/item/${id}/review`, { decision: 'validee' })).data.status, 'validee');
  assert.ok((await ctx.dip2.get(`/locker/item/${id}`)).data.can.publish);
  const pub = await ctx.dip2.post(`/locker/item/${id}/publish`);
  assert.equal(pub.status, 201);
  assert.equal(pub.data.pole, 'administration');
  const pole = (await ctx.dip.get('/poles/administration')).data;
  assert.ok(
    pole.docs.some(
      (d) =>
        d.title === "Protocole d'accueil" &&
        d.body.includes('Accueillir une délégation') &&
        d.body.includes('Accueil de la délégation'),
    ),
  );
  // Retirer la validation pour la modifier
  assert.equal((await ctx.dip2.post(`/locker/item/${id}/withdraw`)).data.status, 'prete');
  assert.equal((await ctx.dip2.patch(`/locker/item/${id}`, { title: "Protocole d'accueil v2" })).status, 200);
  // Notes et listes de tâches
  const t = await ctx.dip.post('/locker/diplomatie', {
    kind: 'taches',
    title: 'Préparer la rencontre',
    data: { taches: [{ texte: 'Salle', fait: true }, { texte: 'Cadeaux' }, { texte: ' ' }] },
  });
  const tl = (await ctx.dip.get(`/locker/item/${t.data.id}`)).data;
  assert.equal(tl.data.taches.length, 2);
  assert.equal(tl.progress, 50);
});

test('annonce flash, notifications push et « en ce moment au village »', async () => {
  assert.equal((await admin.post('/announcements', { title: 'trop long', flash_hours: 500 })).status, 400);
  assert.equal(
    (await admin.post('/announcements', { title: 'Rassemblement ce soir', body: 'Place centrale', flash_hours: 24 }))
      .status,
    201,
  );
  assert.equal((await ctx.v1.get('/meta')).data.flash.title, 'Rassemblement ce soir');
  assert.equal(
    (await client().get('/meta')).data.flash.title,
    'Rassemblement ce soir',
    'une annonce générale est visible de tous',
  );
  // Push : clé publique créée au premier besoin, clé privée jamais exposée
  const key = (await ctx.v1.get('/push/key')).data.key;
  assert.ok(key && key.length > 60);
  assert.ok(!JSON.stringify((await admin.get('/admin/settings')).data).includes('privateKey'));
  const sub = {
    endpoint: 'https://push.example.test/appareil-1',
    keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) },
  };
  assert.equal(
    (await ctx.v1.post('/push/subscribe', { subscription: { endpoint: 'http://non-securise', keys: sub.keys } }))
      .status,
    400,
  );
  assert.equal((await ctx.v1.post('/push/subscribe', { subscription: sub })).data.devices, 1);
  assert.equal((await ctx.v1.get('/meta')).data.me.push, 1);
  // Le même appareil passe à un autre compte (changement de joueur sur le même navigateur)
  assert.equal((await ctx.v2.post('/push/subscribe', { subscription: sub })).data.devices, 1);
  assert.equal((await ctx.v1.get('/meta')).data.me.push, 0);
  assert.equal((await ctx.v2.post('/push/unsubscribe', { endpoint: sub.endpoint })).data.devices, 0);
  assert.equal((await client().post('/push/subscribe', { subscription: sub })).status, 401);
  // En ce moment au village
  const now = (await client().get('/village/now')).data;
  assert.ok(Array.isArray(now.live) && Array.isArray(now.next) && Array.isArray(now.feed));
  assert.equal(now.mine, null);
  assert.ok(now.feed.some((f) => f.text === 'Rassemblement ce soir'));
  const mine = (await ctx.v1.get('/village/now')).data.mine;
  assert.ok(mine && mine.title, 'le ninja voit sa prochaine inscription');
  // Vocabulaire du village dans les distinctions
  const badges = require('../src/db').all('SELECT name, description FROM badges');
  assert.ok(
    !badges.some((b) => /Hokage|volonté/.test(b.name)) && !badges.some((b) => / XP$/.test(b.description || '')),
  );
});

async function ninja(name, grade) {
  const c = await register(name);
  await c.patch('/me', { chakra: ['Katon'], path: 'Taijutsu' });
  assert.equal((await c.post('/me/fiche/submit')).status, 200);
  assert.equal((await admin.post(`/users/${c.id}/fiche`, { decision: 'valide', grade })).status, 200);
  return c;
}

test('appels à candidatures : conditions, candidature privée, étude et décision par les recruteurs', async () => {
  const konin = await ninja('candidate1', 'Konin');
  const tkj = await ninja('candidate2', 'TKJ');
  const genin = await ninja('candidate3', 'Genin confirmé');
  const rec = await ninja('recruteur1', 'Jonin');
  const link = (id) => `#/appels/${id}`;
  // Seuls ceux qui en ont le droit ouvrent un appel
  assert.equal(
    (await konin.post('/calls', { section: 'Conseil', title: 'x', questions: 'Pourquoi vous ?' })).status,
    403,
  );
  const body = {
    section: 'Conseil stratégique militaire',
    title: 'Le Conseil stratégique militaire recrute',
    body: 'Places très limitées.',
    min_grade: 'Konin',
    conditions: 'Être sérieux et impliqué\nActivité régulière',
    questions: 'Pourquoi vous ?\nProjet / Idées',
    places: 1,
    recruiter_ids: [rec.id],
  };
  assert.equal((await admin.post('/calls', { ...body, min_grade: 'Inconnu' })).status, 400);
  assert.equal((await admin.post('/calls', { ...body, questions: ' \n ' })).status, 400);
  const draft = await admin.post('/calls', body);
  assert.equal(draft.status, 201);
  const id = draft.data.id;
  // Un brouillon n'est visible que de ceux qui le préparent
  assert.equal((await konin.get(`/calls/${id}`)).status, 404);
  assert.ok(!(await konin.get('/calls')).data.some((c) => c.id === id));
  assert.equal((await rec.get(`/calls/${id}`)).data.can_review, true);
  assert.ok(
    (await rec.get('/notifications')).data.some((n) => n.link === link(id)),
    'le recruteur est prévenu',
  );
  // Publication avec bandeau : seuls les ninjas qui ont le grade sont prévenus
  assert.equal((await admin.patch(`/calls/${id}`, { status: 'ouvert', flash_hours: 24 })).status, 200);
  assert.equal((await konin.get('/meta')).data.flash.link, link(id));
  assert.ok((await konin.get('/notifications')).data.some((n) => n.link === link(id)));
  assert.ok(!(await genin.get('/notifications')).data.some((n) => n.link === link(id)));
  assert.ok((await konin.get('/village/now')).data.calls.some((c) => c.id === id));
  // Conditions
  const g = (await genin.get(`/calls/${id}`)).data;
  assert.equal(g.eligibility.ok, false);
  assert.ok(g.eligibility.reasons.some((r) => r.includes('Konin')));
  assert.equal((await genin.post(`/calls/${id}/apply`, { answers: ['a', 'b'] })).status, 403);
  assert.equal(
    (await rec.post(`/calls/${id}/apply`, { answers: ['a', 'b'] })).status,
    403,
    'un recruteur ne candidate pas',
  );
  assert.equal(
    (await konin.post(`/calls/${id}/apply`, { answers: ['Parce que', ''] })).status,
    400,
    'toutes les questions sont obligatoires',
  );
  assert.equal((await konin.post(`/calls/${id}/apply`, { answers: ['Parce que', 'La Kunren'] })).status, 201);
  assert.equal((await tkj.post(`/calls/${id}/apply`, { answers: ['Expérience', 'Idées'] })).status, 201);
  assert.ok((await rec.get('/notifications')).data.some((n) => n.title.includes('CANDIDATE1')));
  // Modifiable tant que les recruteurs ne l'ont pas prise en main
  assert.equal(
    (await konin.post(`/calls/${id}/apply`, { answers: ['Parce que, version 2', 'La Kunren'] })).status,
    200,
  );
  // Confidentialité : un candidat ne voit que sa propre candidature
  const k = (await konin.get(`/calls/${id}`)).data;
  assert.equal(k.applications, undefined);
  assert.equal(k.counts, undefined);
  assert.deepEqual(k.mine.answers, ['Parce que, version 2', 'La Kunren']);
  // Étude par le recruteur
  const view = (await rec.get(`/calls/${id}`)).data;
  assert.equal(view.applications.length, 2);
  assert.equal(view.counts.nouvelles, 2);
  assert.equal((await rec.get('/meta')).data.me.calls, 2, 'le menu signale les candidatures à lire');
  assert.equal((await konin.get('/meta')).data.me.calls, 0);
  const appK = view.applications.find((a) => a.user_id === konin.id);
  const appT = view.applications.find((a) => a.user_id === tkj.id);
  assert.equal(appK.grade, 'Konin');
  assert.equal((await konin.patch(`/calls/${id}/applications/${appK.id}`, { status: 'retenue' })).status, 403);
  assert.equal(
    (
      await rec.patch(`/calls/${id}/applications/${appK.id}`, {
        notes: 'Très bon projet',
        status: 'entretien',
        message: 'Samedi 21 h, salle du Conseil',
      })
    ).status,
    200,
  );
  const k2 = (await konin.get(`/calls/${id}`)).data;
  assert.equal(k2.mine.status, 'entretien');
  assert.equal(k2.mine.message, 'Samedi 21 h, salle du Conseil');
  assert.ok(!JSON.stringify(k2).includes('Très bon projet'), 'les notes restent entre recruteurs');
  assert.ok((await konin.get('/notifications')).data.some((n) => n.title.includes('entretien')));
  assert.equal(
    (await konin.post(`/calls/${id}/apply`, { answers: ['x', 'y'] })).status,
    400,
    'plus modifiable une fois prise en main',
  );
  // Décision : motif obligatoire pour ne pas retenir, places limitées
  assert.equal((await rec.patch(`/calls/${id}/applications/${appT.id}`, { status: 'refusee' })).status, 400);
  assert.equal((await rec.patch(`/calls/${id}/applications/${appK.id}`, { status: 'retenue' })).status, 200);
  assert.equal(
    (await rec.patch(`/calls/${id}/applications/${appT.id}`, { status: 'retenue' })).status,
    400,
    'une seule place',
  );
  assert.equal(
    (
      await rec.patch(`/calls/${id}/applications/${appT.id}`, {
        status: 'refusee',
        message: 'Le Conseil est complet pour cette session',
      })
    ).status,
    200,
  );
  assert.equal((await tkj.get(`/calls/${id}`)).data.mine.message, 'Le Conseil est complet pour cette session');
  // Appel plein puis clos
  const late = await ninja('candidate4', 'Jonin');
  assert.ok((await late.get(`/calls/${id}`)).data.eligibility.reasons.includes('Toutes les places sont pourvues'));
  assert.equal((await admin.patch(`/calls/${id}`, { status: 'clos' })).status, 200);
  assert.equal((await admin.patch(`/calls/${id}`, { status: 'brouillon' })).status, 400);
  assert.ok(!(await konin.get('/village/now')).data.calls.some((c) => c.id === id));
  assert.ok(
    (await konin.get('/calls')).data.some((c) => c.id === id && !c.open),
    'un appel clos reste consultable',
  );
  const { all } = require('../src/db');
  assert.ok(
    all("SELECT action FROM audit WHERE action IN ('appel publié', 'candidature retenue', 'candidature non retenue')")
      .length >= 3,
  );
});

test('v1.7 : bataillons rangés par catégorie, nouveaux bataillons et listes', async () => {
  const bats = (await admin.get('/battalions?all=1')).data;
  assert.ok(bats.length >= 25, 'beaucoup plus de bataillons');
  assert.ok(
    bats.filter((b) => b.seed_key).every((b) => b.category && b.sigle),
    'chaque bataillon de départ a une catégorie et un sigle',
  );
  assert.equal(bats.filter((b) => b.kind === 'base').length, 6);
  // Catégorie inconnue refusée, catégorie ajoutée dans les listes acceptée
  assert.equal((await admin.post('/battalions', { name: 'Test catégorie', category: 'Inconnue' })).status, 400);
  await admin.post('/admin/lists/battalionCategories', { label: 'Réserve' });
  assert.equal(
    (await admin.post('/battalions', { name: 'Bataillon de réserve', category: 'Réserve', sigle: 'RES' })).status,
    201,
  );
  const lists = (await admin.get('/admin/lists')).data.map((l) => l.key);
  for (const k of ['battalionCategories', 'courseLevels', 'missionRanks', 'orderKinds'])
    assert.ok(lists.includes(k), k);
  // Rang de mission sur une opération
  assert.equal((await admin.post('/operations', { kind: 'mission', name: 'Rang test', rank: 'Z' })).status, 400);
  assert.equal((await admin.post('/operations', { kind: 'escorte', name: 'Escorte rang B', rank: 'B' })).status, 201);
});

test('v1.7 : maîtrises de nature et pouvoirs supplémentaires', async () => {
  const n = await ninja('maitre1', 'Chunin');
  // Un simple ninja n'accorde rien
  assert.equal((await n.post(`/users/${n.id}/masteries`, { nature: 'Katon' })).status, 403);
  // Maîtrise d'une nature qu'il n'a pas : refusée
  assert.equal((await admin.post(`/users/${n.id}/masteries`, { nature: 'Raiton' })).status, 400);
  const m = await admin.post(`/users/${n.id}/masteries`, { nature: 'Katon', technique: 'Mur de flammes' });
  assert.equal(m.status, 200, JSON.stringify(m.data));
  assert.equal(m.data.masteries[0].technique, 'Mur de flammes');
  assert.ok((await n.get('/notifications')).data.some((x) => x.title === 'Maîtrise Katon reconnue'));
  // Pouvoirs : liste par défaut, condition de nature, notification, filtre du registre
  const powers = (await admin.get('/powers')).data;
  for (const name of [
    "Invocation de l'aigle",
    'Hiraishin',
    'Maître du Genjutsu',
    'Assassin',
    'Pétales',
    'Chidori',
    'Rasengan',
    'Maître du Fûinjutsu',
  ]) {
    assert.ok(
      powers.some((p) => p.name === name),
      name,
    );
  }
  const chidori = powers.find((p) => p.name === 'Chidori');
  assert.equal(
    (await admin.post(`/users/${n.id}/powers`, { power_id: chidori.id })).status,
    400,
    'Chidori demande Raiton',
  );
  const eagle = powers.find((p) => p.name === "Invocation de l'aigle");
  assert.equal((await admin.post(`/users/${n.id}/powers`, { power_id: eagle.id, note: 'Aigle royal' })).status, 200);
  const me = (await n.get('/me')).data;
  assert.equal(me.powers[0].name, "Invocation de l'aigle");
  assert.ok((await n.get('/notifications')).data.some((x) => x.title === "Nouveau pouvoir : Invocation de l'aigle"));
  assert.ok((await admin.get(`/users?power=${eagle.id}`)).data.some((u) => u.id === n.id));
  assert.ok((await admin.get('/users?mastery=Katon')).data.some((u) => u.id === n.id));
  assert.ok((await n.get('/village/now')).data.feed.some((f) => f.text.includes('maître de la nature Katon')));
  // Épreuve de maîtrise : valider le cours rend maître
  const n2 = await ninja('maitre2', 'Chunin');
  const course = (await admin.get('/courses')).data.find((c) => c.title === 'Épreuve de maîtrise Katon');
  assert.equal(course.grants_mastery, 'Katon');
  const ev = await admin.post('/events', {
    title: course.title,
    course_id: course.id,
    starts_at: new Date(Date.now() + 864e5).toISOString(),
  });
  await n2.post(`/events/${ev.data.id}/register`);
  await admin.put(`/events/${ev.data.id}/participants/${n2.id}`, { presence: 'present' });
  await admin.post(`/events/${ev.data.id}/validate`, { user_ids: [n2.id] });
  assert.ok((await n2.get('/me')).data.masteries.some((x) => x.nature === 'Katon'));
  // Administration de la liste
  const add = await admin.post('/admin/powers', { name: 'Invocation du loup', kind: 'Invocation' });
  assert.equal(add.status, 201);
  assert.equal((await admin.del(`/admin/powers/${eagle.id}`, {})).status, 409, 'détenu : suppression à confirmer');
  ctx.maitre = n;
});

test('v1.7 : Conseil stratégique, ordres de mission vers bataillons et instructeurs', async () => {
  const n = ctx.maitre;
  const conseiller = await ninja('conseiller1', 'Jonin');
  // Hors du Conseil : pas d'accès
  assert.equal((await conseiller.get('/council')).status, 403);
  assert.equal(
    (await admin.put('/council/members', { user_id: conseiller.id, rank: 'conseiller', title: 'Stratège' })).status,
    200,
  );
  const ov = await conseiller.get('/council');
  assert.equal(ov.status, 200);
  assert.ok(ov.data.access.order && !ov.data.access.manage);
  assert.ok(ov.data.battalions.length >= 25);
  // Ordre adressé au bataillon du ninja dont le chef est nommé
  const myBat = (await n.get('/me')).data.battalions.find((b) => b.kind === 'base');
  const chief = await ninja('chefordre', 'Jonin');
  await admin.patch(`/battalions/${myBat.id}`, { chief_id: chief.id });
  assert.equal((await conseiller.post('/council/orders', { title: 'Sans destinataire', issue: true })).status, 400);
  const draft = await conseiller.post('/council/orders', {
    title: 'Patrouille à la frontière nord',
    kind: 'mission',
    priority: 'haute',
    rank: 'C',
    battalion_ids: [myBat.id],
    objective: 'Repérer les mouvements ennemis',
  });
  assert.equal(draft.status, 201, JSON.stringify(draft.data));
  // Brouillon invisible des destinataires
  assert.equal((await chief.get(`/council/orders/${draft.data.id}`)).status, 404);
  const iss = await conseiller.post(`/council/orders/${draft.data.id}/issue`);
  assert.ok(/^ODM-\d{4}-\d{3}$/.test(iss.data.ref));
  // Le chef répond de l'ordre, le membre est informé
  assert.ok((await chief.get('/notifications')).data.some((x) => x.title.includes('Ordre du Conseil')));
  assert.equal((await chief.get('/meta')).data.me.orders, 1);
  const seen = await n.get(`/council/orders/${draft.data.id}`);
  assert.equal(seen.data.relation, 'informed');
  assert.equal((await n.post(`/council/orders/${draft.data.id}/status`, { status: 'accuse' })).status, 403);
  assert.equal((await chief.post(`/council/orders/${draft.data.id}/status`, { status: 'accuse' })).status, 200);
  assert.equal(
    (await chief.post(`/council/orders/${draft.data.id}/status`, { status: 'annule' })).status,
    403,
    'seul le Conseil annule',
  );
  assert.ok((await conseiller.get('/notifications')).data.some((x) => x.title.includes('Réception accusée')));
  // Ordre visible sur la page du bataillon
  assert.ok((await n.get(`/battalions/${myBat.id}`)).data.orders.some((o) => o.id === draft.data.id));
  // Le Conseil en fait une opération : bataillon mobilisé, ordre en cours, puis accompli à la fin de l'opération
  const op = await conseiller.post(`/council/orders/${draft.data.id}/operation`, {});
  assert.equal(op.status, 201, JSON.stringify(op.data));
  assert.ok(op.data.mobilized >= 2);
  assert.equal((await chief.get(`/council/orders/${draft.data.id}`)).data.status, 'en_cours');
  await admin.patch(`/operations/${op.data.id}`, { status: 'terminee' });
  const done = (await chief.get(`/council/orders/${draft.data.id}`)).data;
  assert.equal(done.status, 'accompli');
  await chief.post(`/council/orders/${draft.data.id}/log`, { kind: 'rapport', text: 'Aucun mouvement ennemi repéré.' });
  assert.equal(
    (await conseiller.get(`/council/orders/${draft.data.id}`)).data.report,
    'Aucun mouvement ennemi repéré.',
  );
  // Ordre d'instruction adressé à tous les instructeurs, qui y répondent par une séance
  const inst = await ninja('instordre', 'Chunin');
  await admin.put(`/users/${inst.id}/roles`, { roles: ['ninja', 'instructeur'] });
  const o2 = await conseiller.post('/council/orders', {
    title: 'Former les Genin au pistage',
    kind: 'instruction',
    to_instructors: true,
    issue: true,
  });
  assert.ok((await inst.get('/council/orders')).data.some((o) => o.id === o2.data.id));
  const ev = await inst.post('/events', {
    title: 'Pistage pour Genin',
    starts_at: new Date(Date.now() + 2 * 864e5).toISOString(),
    order_id: o2.data.id,
  });
  assert.equal(ev.status, 201);
  const o2d = (await inst.get(`/council/orders/${o2.data.id}`)).data;
  assert.equal(o2d.event_id, ev.data.id);
  assert.equal(o2d.status, 'en_cours');
  // Réunions et votes
  const meet = await conseiller.post('/council/meetings', {
    title: 'Point mensuel',
    starts_at: new Date(Date.now() + 864e5).toISOString(),
    agenda: 'Bilan des ordres',
  });
  assert.equal(meet.status, 201);
  assert.equal(
    (await conseiller.post(`/council/meetings/${meet.data.id}/presence`, { response: 'present' })).status,
    200,
  );
  const prop = await conseiller.post('/council/proposals', { title: 'Rotation mensuelle des bataillons de base' });
  assert.equal((await conseiller.post(`/council/proposals/${prop.data.id}/vote`, { vote: 'pour' })).status, 200);
  assert.equal(
    (await conseiller.post(`/council/proposals/${prop.data.id}/close`, { decision: 'majorite' })).status,
    403,
    'la présidence clôt',
  );
  const closed = await admin.post(`/council/proposals/${prop.data.id}/close`, { decision: 'majorite' });
  assert.equal(closed.data.status, 'adoptee');
  // Salon du Conseil dans la messagerie
  const inbox = (await conseiller.get('/messages')).data;
  assert.ok(inbox.some((c) => c.space === 'conseil'));
  assert.ok(!(await n.get('/messages')).data.some((c) => c.space === 'conseil'));
});

test('v1.7 : classement automatique des rôles Discord par leur nom', () => {
  const { suggest, applyRoles } = require('../src/discord/sync');
  const { setSetting } = require('../src/db');
  const s = suggest([
    { id: '101', name: 'Chunin' },
    { id: '102', name: '🔥 Katon' },
    { id: '103', name: 'Clan Uchiha' },
    { id: '104', name: 'Maître Katon' },
    { id: '105', name: 'Hiraishin' },
    { id: '106', name: 'Conseil Stratégique' },
    { id: '107', name: 'Joueurs' },
  ]);
  const by = Object.fromEntries(s.map((x) => [x.id, x]));
  assert.equal(by['101'].type, 'grade');
  assert.equal(by['102'].type, 'chakra');
  assert.equal(by['103'].type, 'clan');
  assert.equal(by['104'].type, 'maitrise');
  assert.equal(by['105'].type, 'pouvoir');
  assert.equal(by['106'].type, 'conseil');
  assert.ok(!by['107'], "un rôle sans rapport n'est pas classé");
  // Appliquer : le ninja devient maître Katon et reçoit Hiraishin
  setSetting(
    'discordRoleMap',
    s.map(({ id, type, value }) => ({ id, type, value })),
  );
  const changes = applyRoles(ctx.v1.id, ['104', '105']);
  assert.ok(
    changes.some((c) => c.startsWith('Maîtrise')) && changes.some((c) => c.startsWith('Pouvoir')),
    changes.join(', '),
  );
  setSetting('discordRoleMap', []);
});

test('v1.9 : retirer un compte du tableau d’honneur et une nouvelle du fil', async () => {
  const n = await ninja('cachetest', 'Genin');
  await admin.post(`/users/${n.id}/xp`, { amount: 5000, reason: 'test' });
  const before = (await admin.get('/leaderboard')).data;
  assert.ok(before.ninjas.some((x) => x.id === n.id));
  assert.equal(before.can_hide, true);
  // Un ninja ne peut pas retirer quelqu'un
  assert.equal((await n.put(`/users/${n.id}/ranking`, { hidden: true })).status, 403);
  assert.equal((await admin.put(`/users/${n.id}/ranking`, { hidden: true })).status, 200);
  const after = (await admin.get('/leaderboard')).data;
  assert.ok(!after.ninjas.some((x) => x.id === n.id));
  assert.ok(after.hidden.some((x) => x.id === n.id));
  assert.equal((await n.get('/leaderboard')).data.hidden.length, 0);
  // Fil des nouvelles : on retire une entrée par sa clé
  const feed = (await admin.get('/village/now')).data;
  assert.equal(feed.can_hide, true);
  if (feed.feed.length) {
    const key = feed.feed[0].key;
    assert.equal((await admin.post('/village/feed/hide', { key })).status, 200);
    assert.ok(!(await admin.get('/village/now')).data.feed.some((f) => f.key === key));
  }
  assert.equal((await n.post('/village/feed/hide', { key: 'x' })).status, 403);
  await admin.put(`/users/${n.id}/ranking`, { hidden: false });
  assert.ok((await admin.get('/leaderboard')).data.ninjas.some((x) => x.id === n.id));
});

test('v1.9 : espace militaire séparé (pôles, salon, tableau de bord) et suppressions', async () => {
  const me = (await admin.get('/meta')).data.me;
  assert.ok(me.spaces.includes('militaire') && me.spaces.includes('diplomatie'));
  const sp = (await admin.get('/spaces/militaire')).data;
  assert.deepEqual(
    sp.poles.map((p) => p.key),
    ['instruction-militaire', 'reconnaissance', 'militaire'],
  );
  assert.ok(sp.salon_id);
  // Les pôles militaires n'apparaissent pas dans la diplomatie, et inversement
  assert.ok(!(await admin.get('/spaces/diplomatie')).data.poles.some((p) => p.space === 'militaire'));
  assert.equal((await admin.get('/poles/reconnaissance')).status, 404);
  const pole = await admin.get('/militaire/poles/reconnaissance');
  assert.equal(pole.status, 200);
  // Un ninja sans pôle n'entre pas ; membre d'un pôle, il entre
  const n = await ninja('soldat1', 'Genin');
  assert.equal((await n.get('/spaces/militaire')).status, 403);
  assert.ok(
    [200, 201].includes((await admin.post('/militaire/poles/reconnaissance/members', { user_id: n.id })).status),
  );
  const ns = await n.get('/spaces/militaire');
  assert.equal(ns.status, 200);
  assert.equal((await n.get('/spaces/diplomatie')).status, 403);
  const ov = await n.get('/militaire/overview');
  assert.equal(ov.status, 200);
  assert.ok(ov.data.courses.some((c) => c.category === 'capture_drapeau'));
  assert.ok((await n.get('/messages')).data.some((c) => c.space === 'militaire'));
  // Catégories de cours militaires ajoutées
  const cats = (await admin.get('/meta')).data.settings.courseCategories.map((c) => c.key);
  for (const k of ['instruction_militaire', 'reconnaissance', 'capture_drapeau']) assert.ok(cats.includes(k), k);
  // Suppression d'une opération et d'une séance créées par erreur
  const op = await admin.post('/operations', { kind: 'mission', name: 'Erreur de saisie' });
  assert.equal(op.status, 201, JSON.stringify(op.data));
  assert.equal((await admin.del(`/operations/${op.data.id}`, { confirm: 'mauvais' })).status, 400);
  assert.equal((await admin.del(`/operations/${op.data.id}`, { confirm: 'Erreur de saisie' })).status, 200);
  assert.equal((await admin.get(`/operations/${op.data.id}`)).status, 404);
  const ev = await admin.post('/events', {
    title: 'Séance en double',
    starts_at: new Date(Date.now() + 864e5).toISOString(),
  });
  assert.equal(ev.status, 201);
  assert.equal((await admin.del(`/events/${ev.data.id}`)).status, 200);
  assert.equal((await admin.get(`/events/${ev.data.id}`)).status, 404);
});

test('v1.9 : captures comptées par ninja et suivi de l’implication', async () => {
  const a = await ninja('capteur1', 'Genin');
  const b = await ninja('capteur2', 'Genin');
  const xp0 = (await admin.get(`/users/${a.id}`)).data.xp;
  // Un simple ninja n'enregistre pas de captures
  assert.equal((await a.post('/captures', { user_ids: [a.id], kind: 'drapeau' })).status, 403);
  const r = await admin.post('/captures', { user_ids: [a.id, b.id], kind: 'drapeau', count: 2, note: 'Partie test' });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.created, 4);
  await admin.post('/captures', { user_ids: [a.id], kind: 'cible' });
  const prof = (await admin.get(`/users/${a.id}`)).data;
  assert.deepEqual(prof.stats.captures, { drapeau: 2, cible: 1, autre: 0, total: 3 });
  assert.equal(prof.xp, xp0 + 30);
  assert.ok((await a.get('/notifications')).data.some((n) => n.title.includes('capture')));
  const board = (await a.get('/captures/board?periode=30')).data;
  assert.equal(board.rows[0].id, a.id);
  assert.equal(board.rows[0].total, 3);
  // Retrait d'une capture saisie par erreur : les points sont repris
  const list = (await admin.get(`/captures?user=${a.id}`)).data.list;
  assert.equal((await admin.del(`/captures/${list[0].id}`)).status, 200);
  assert.equal((await admin.get(`/users/${a.id}`)).data.xp, xp0 + 20);
  // Implication : réservé à l'encadrement, score et niveau calculés
  assert.equal((await a.get('/involvement')).status, 403);
  const inv = (await admin.get('/involvement?periode=30')).data;
  const rowA = inv.rows.find((x) => x.id === a.id);
  assert.equal(rowA.captures, 2);
  assert.equal(rowA.score, 4);
  assert.ok(['peu_actif', 'inactif', 'actif', 'tres_actif'].includes(rowA.level));
  assert.equal(
    Object.values(inv.summary).reduce((x, y) => x + y, 0),
    inv.rows.length,
  );
});

// Garde-fou : un ninja de base (ou un visiteur non connecté) essaie toutes les routes qui modifient quelque chose.
// Seules les actions personnelles listées ici peuvent réussir ; tout le reste doit être refusé.
test('permissions : un ninja de base ne peut rien modifier en dehors de son propre compte', async () => {
  const mods = {
    users: '',
    battalions: '',
    events: '',
    recruitment: '',
    operations: '',
    squads: '',
    comms: '',
    poles: '',
    military: '',
    activity: '',
    messages: '',
    lockers: '',
    calls: '',
    powers: '',
    council: '',
    admin: '/admin',
  };
  const routes = [];
  const walk = (stack, prefix) => {
    for (const l of stack) {
      if (l.route) for (const m of Object.keys(l.route.methods)) routes.push([m.toUpperCase(), prefix + l.route.path]);
      else if (l.handle && l.handle.stack) walk(l.handle.stack, prefix);
    }
  };
  for (const [m, p] of Object.entries(mods)) walk(require(`../src/routes/${m}`).stack, p);
  const ALLOWED = new Set([
    'PATCH /me',
    'POST /notifications/read',
    'POST /push/unsubscribe',
    'POST /push/test',
    'POST /messages',
    'POST /events/:id/register',
    'DELETE /events/:id/register',
  ]);
  const body = {
    title: 'x',
    name: 'x',
    label: 'x',
    text: 'x',
    body: 'x',
    content: 'x',
    confirm: 'x',
    user_id: 1,
    user_ids: [1],
    roles: ['admin'],
    amount: 1000,
    kind: 'drapeau',
    status: 'accompli',
    rank: 'responsable',
    hidden: true,
    key: 'x',
    vote: 'pour',
    battalion_id: 1,
    starts_at: new Date(Date.now() + 864e5).toISOString(),
  };
  const params = { key: 'administration', name: 'grades', nature: 'Katon', space: 'kunren' };
  const n = await ninja('garde1', 'Genin');
  const anon = client();
  const breaches = [];
  for (const [method, pattern] of routes) {
    if (method === 'GET') continue;
    for (const id of ['1', '2']) {
      const path = pattern.replace(/:(\w+)/g, (_, k) => params[k] || id);
      const a = await anon[{ POST: 'post', PUT: 'put', PATCH: 'patch', DELETE: 'del' }[method]](path, body);
      if (a.status < 300) breaches.push(`anonyme ${method} ${path} → ${a.status}`);
      if (ALLOWED.has(`${method} ${pattern}`)) continue;
      const r = await n[{ POST: 'post', PUT: 'put', PATCH: 'patch', DELETE: 'del' }[method]](path, body);
      if (r.status < 300) breaches.push(`ninja ${method} ${path} → ${r.status}`);
    }
  }
  assert.deepEqual(breaches, []);
});

test('permissions : le staff ne touche ni aux comptes admin ni à l’historique', async () => {
  const staff = await ninja('gerant1', 'Chunin');
  // Un commandement (user.manage, attendance.manage) n'est pas administrateur
  assert.equal((await admin.put(`/users/${staff.id}/roles`, { roles: ['ninja', 'commandement'] })).status, 200);
  const adminId = (await admin.get('/meta')).data.me.id;
  assert.equal((await staff.patch(`/users/${adminId}`, { status: 'suspendu' })).status, 403);
  assert.equal((await staff.put(`/users/${adminId}/roles`, { roles: [] })).status, 403);
  // Un cours officiel du catalogue ne se supprime que par son auteur ou un administrateur
  const official = (await admin.get('/courses')).data.find((c) => c.title.startsWith('Contrôle du chakra'));
  assert.equal((await staff.del(`/courses/${official.id}`)).status, 403);
  const own = await staff.post('/courses', { title: 'Cours éphémère', category: 'cours' });
  assert.equal(own.status, 201, JSON.stringify(own.data));
  assert.equal((await staff.del(`/courses/${own.data.id}`)).status, 200);
});
