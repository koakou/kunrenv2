// Rôles et permissions. Les permissions de chaque rôle se modifient depuis
// l'administration (onglet « Droits ») sans toucher au code.
const ROLES = [
  { key: 'ninja', label: 'Ninja' },
  { key: 'instructeur', label: 'Instructeur' },
  { key: 'evaluateur', label: 'Évaluateur' },
  { key: 'chef', label: 'Chef de bataillon' },
  { key: 'commandement', label: 'Commandement' },
  { key: 'admin', label: 'Administrateur' },
];
// « visiteur » = compte sans aucun rôle.
// Droits rangés par domaine : l'onglet Administration › Droits les affiche dans cet ordre, sous ces titres.
const PERM_GROUPS = [
  [
    'Livret et accès',
    {
      'profile.view': 'Avoir un livret de ninja',
      'battalion.view_full': 'Voir le registre complet et les membres des bataillons',
      'application.create': 'Candidater à un bataillon spécialisé',
    },
  ],
  [
    'Instruction',
    {
      'event.create': 'Programmer des cours et des entraînements',
      'event.official': 'Publier des cours officiels (sinon : communautaires)',
      'attendance.manage': "Gérer les présences et les notes de n'importe quelle séance",
    },
  ],
  [
    'Repérage et recrutement',
    {
      'scouting.write': 'Signaler un ninja dans le parchemin de repérage',
      'scouting.review': 'Traiter le parchemin de repérage',
      'application.decide': 'Accepter ou refuser une candidature',
      'test.grade': 'Corriger les examens écrits',
      'test.manage': 'Créer et modifier les examens écrits',
      'call.manage': 'Ouvrir des appels à candidatures pour une section du village',
    },
  ],
  [
    'Bataillons et opérations',
    {
      'battalion.manage_all': 'Gérer tous les bataillons (membres, annonces, entraînements)',
      'battalion.admin': 'Créer, modifier, fermer, fusionner et supprimer des bataillons',
      'assignment.edit': 'Changer un ninja de bataillon',
      'operation.manage': 'Déclarer des opérations et mobiliser des bataillons',
      'capture.record': 'Enregistrer les captures (drapeaux, cibles) des ninjas',
      'involvement.view': 'Voir le suivi de présence et d’implication de chacun',
      'squad.manage': 'Gérer toutes les escouades',
    },
  ],
  [
    'Conseil stratégique',
    {
      'council.access': "Entrer dans l'espace du Conseil et tout consulter sans en être membre",
      'council.order': 'Émettre des ordres de mission au nom du Conseil',
      'council.manage': 'Diriger le Conseil (membres, réunions, clôture des votes)',
    },
  ],
  [
    'Livrets et distinctions',
    {
      'user.notes': 'Lire et écrire les remarques du staff',
      'user.manage': 'Modifier les livrets et les grades des ninjas',
      'power.grant': 'Accorder les maîtrises de nature et les pouvoirs supplémentaires',
      'badge.award': 'Remettre des distinctions',
    },
  ],
  [
    'Diplomatie',
    {
      'diplomacy.access': "Entrer dans l'espace Diplomatie et tout consulter sans être membre d'un pôle",
      'diplomacy.manage': "Diriger l'espace Diplomatie (pôles, membres, rangs, relations)",
      'treasury.view': 'Consulter la trésorerie',
      'treasury.manage': 'Enregistrer des mouvements de fonds',
    },
  ],
  [
    'Espace militaire',
    {
      'military.access': "Entrer dans l'espace Militaire et tout consulter sans être membre d'un pôle",
      'military.manage': "Diriger l'espace Militaire (pôles, membres, rangs)",
    },
  ],
  [
    'Administration',
    {
      'announcement.general': 'Publier des annonces générales',
      'audit.view': 'Consulter le journal des actions',
      'stats.view': 'Voir le tableau de bord',
      'admin.site': 'Réglages du site et matrice des droits (administrateur)',
    },
  ],
];
const PERMS = Object.assign({}, ...PERM_GROUPS.map(([, perms]) => perms));
const BASE_NINJA = ['profile.view', 'battalion.view_full', 'application.create'];
const DEFAULT_ROLE_PERMS = {
  ninja: BASE_NINJA,
  instructeur: [...BASE_NINJA, 'event.create', 'event.official', 'scouting.write', 'user.notes'],
  evaluateur: [...BASE_NINJA, 'attendance.manage', 'scouting.write', 'test.grade', 'user.notes'],
  chef: [...BASE_NINJA, 'event.create', 'event.official', 'scouting.write', 'user.notes'],
  commandement: [
    ...BASE_NINJA,
    'event.create',
    'event.official',
    'attendance.manage',
    'scouting.write',
    'scouting.review',
    'battalion.manage_all',
    'application.decide',
    'test.grade',
    'test.manage',
    'operation.manage',
    'squad.manage',
    'announcement.general',
    'call.manage',
    'user.notes',
    'badge.award',
    'power.grant',
    'audit.view',
    'stats.view',
    'council.access',
  ],
  admin: Object.keys(PERMS),
};

// Droits ajoutés après la première installation, appliqués une seule fois aux bases existantes.
// L'espace Diplomatie est volontairement séparé : aucun rôle de Kunren n'y a accès par défaut
// (seuls les administrateurs, et les membres nommés dans ses pôles).
const PERMS_V2 = {};
// v1.6 : le commandement peut ouvrir des appels à candidatures
const PERMS_V3 = { commandement: ['call.manage'] };
// v1.7 : le commandement consulte le Conseil et accorde maîtrises et pouvoirs.
// Émettre des ordres reste réservé aux membres du Conseil (ou au droit « council.order » donné à la main).
const PERMS_V4 = { commandement: ['council.access', 'power.grant'] };
const PERMS_V5 = {
  commandement: ['military.access', 'military.manage', 'capture.record', 'involvement.view'],
  chef: ['capture.record', 'involvement.view'],
  instructeur: ['military.access', 'capture.record', 'involvement.view'],
};

module.exports = { ROLES, PERMS, PERM_GROUPS, DEFAULT_ROLE_PERMS, PERMS_V2, PERMS_V3, PERMS_V4, PERMS_V5 };
