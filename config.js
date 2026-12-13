// ─────────────────────────────────────────────────────────────────────────────
//  Configuration RP de Kunren.
//  Les repères « ⚠ À REMPLIR » indiquent ce que tu dois adapter à ton serveur.
//  Presque tout le reste se règle ensuite en direct depuis l'administration.
// ─────────────────────────────────────────────────────────────────────────────
/** Nom d'un bataillon de départ à partir de sa clé (ex. battalionName('medical')). */
const battalionName = (key) => (module.exports.defaultBattalions.find((b) => b.key === key) || {}).name;

module.exports = {
  // ⚠ À REMPLIR : nom affiché du site et du village
  siteName: 'Kunren',
  // Kanji du nom : le premier caractère sert de sceau (logo), le mot entier s'affiche sur l'accueil
  siteKanji: '訓練',
  village: 'Konoha',
  // Dirigeant actuel affiché sur l'accueil (vide = rien d'affiché). Se change dans Administration > Réglages.
  kage: '',

  // ⚠ À REMPLIR : grades du RP, du plus bas au plus haut
  grades: ['Étudiant', 'Genin', 'Genin confirmé', 'Chunin', 'Konin', 'TKJ', 'Jonin', 'Commandant Jonin', 'Kage'],
  // Grade à partir duquel un ninja peut avoir une deuxième nature de chakra (règle Zenkai)
  secondNatureMinGrade: 'TKJ',

  // Natures de chakra et spécialités proposées sur les fiches
  chakraNatures: ['Katon', 'Fûton', 'Raiton', 'Doton', 'Suiton'],
  // Voies de combat
  paths: [
    'Ninjutsu',
    'Taijutsu',
    'Genjutsu',
    'Kenjutsu, lame simple',
    'Kenjutsu, lame double',
    'Kenjutsu, lame lourde',
  ],
  specialties: [
    'Guérisseur',
    'Ravageur',
    'Soutien',
    'Éclaireur',
    'Tacticien',
    'Capture',
    'Barrière',
    'Sensoriel',
    'Fumigènes',
  ],

  // Catégories de cours et types d'opération (clé interne fixe + libellé modifiable).
  // Ensuite, tout se gère dans Administration > Catégories, sans code.
  courseCategories: [
    { key: 'academie', label: 'Académie' },
    { key: 'cours', label: 'Cours' },
    { key: 'formation', label: 'Formation' },
    { key: 'maitrise', label: 'Maîtrise' },
    { key: 'tactique', label: 'Tactique et stratégie' },
    { key: 'instruction_militaire', label: 'Instruction militaire' },
    { key: 'reconnaissance', label: 'Reconnaissance' },
    { key: 'capture_drapeau', label: 'Capture de drapeau' },
  ],
  // Niveaux des cours, du plus simple au plus exigeant
  courseLevels: ['Initiation', 'Intermédiaire', 'Avancé', 'Maîtrise'],
  operationKinds: [
    { key: 'guerre', label: 'Guerre', icon: '戦' },
    { key: 'capture', label: 'Capture', icon: '捕', target: true },
    { key: 'mission', label: 'Mission', icon: '任' },
    { key: 'escorte', label: 'Escorte', icon: '護' },
    { key: 'reconnaissance', label: 'Reconnaissance', icon: '偵' },
    { key: 'infiltration', label: 'Infiltration', icon: '潜' },
    { key: 'defense', label: 'Défense du village', icon: '守' },
    { key: 'sauvetage', label: 'Sauvetage', icon: '救' },
  ],

  // ⚠ À REMPLIR : échelle de notes des évaluations (de la plus basse à la plus haute)
  evalScale: ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS'],

  // XP gagnée par présence et seuils de badges automatiques
  xpPerPresence: 10,
  xpBonusByNote: { S: 15, SS: 25, A: 8 },

  // ⚠ À REMPLIR : bataillons créés au premier lancement (modifiables ensuite dans Administration › Bataillons).
  //  key      : repère interne fixe (jamais affiché), sert aux mises à jour et aux données de démo
  //  sigle    : abréviation courte affichée dans les tableaux (B1, MED…)
  //  category : regroupement dans l'annuaire et l'administration (liste « Catégories de bataillons »)
  //  nickname : surnom facultatif du bataillon
  //  oldNames : anciens noms par défaut, pour renommer proprement une base existante
  battalionCategories: ['Bataillons de base', 'Natures', 'Soutien', 'Combat', 'Renseignement', 'Techniques avancées'],
  defaultBattalions: [
    // Bataillons de base : tout ninja validé est affecté à l'un d'eux (répartition équilibrée)
    ...[
      ['base1', '1er bataillon', 'B1', 'Hagane', '#c0392b', '1er bataillon – Hagane'],
      ['base2', '2e bataillon', 'B2', 'Shiranami', '#27ae60', '2e bataillon – Shiranami'],
      ['base3', '3e bataillon', 'B3', 'Kagerō', '#e67e22', '3e bataillon – Kagerō'],
      ['base4', '4e bataillon', 'B4', 'Tsumuji', '#2980b9', '4e bataillon – Tsumuji'],
      ['base5', '5e bataillon', 'B5', 'Kunugi', '#8e44ad', null],
      ['base6', '6e bataillon', 'B6', 'Yamabiko', '#b7950b', null],
    ].map(([key, name, sigle, nickname, color, old]) => ({
      key,
      name,
      sigle,
      nickname,
      color,
      kind: 'base',
      category: 'Bataillons de base',
      oldNames: old ? [old] : [],
      description: 'Bataillon de base : entraînement général, cohésion et mobilisation en bloc en temps de guerre.',
    })),
    // Natures : les meilleurs utilisateurs de chaque élément
    {
      key: 'katon',
      name: 'Bataillon Katon',
      sigle: 'KAT',
      nickname: 'Homura',
      category: 'Natures',
      color: '#d35400',
      reqChakra: 'Katon',
      oldNames: ['Homura – bataillon Katon'],
      description: 'Les meilleurs utilisateurs du feu : puissance offensive et contrôle de zone.',
    },
    {
      key: 'futon',
      name: 'Bataillon Fûton',
      sigle: 'FUT',
      nickname: 'Hayate',
      category: 'Natures',
      color: '#1abc9c',
      reqChakra: 'Fûton',
      oldNames: ['Hayate – bataillon Fûton'],
      description: 'Les meilleurs utilisateurs du vent : frappes tranchantes, vitesse et soutien des autres natures.',
    },
    {
      key: 'raiton',
      name: 'Bataillon Raiton',
      sigle: 'RAI',
      nickname: 'Inazuma',
      category: 'Natures',
      color: '#f1c40f',
      reqChakra: 'Raiton',
      oldNames: ['Inazuma – bataillon Raiton'],
      description: 'Les meilleurs utilisateurs de la foudre : percée, paralysie et assauts rapides.',
    },
    {
      key: 'suiton',
      name: 'Bataillon Suiton',
      sigle: 'SUI',
      nickname: 'Mizuchi',
      category: 'Natures',
      color: '#3498db',
      reqChakra: 'Suiton',
      oldNames: ['Mizuchi – bataillon Suiton'],
      description: "Les meilleurs utilisateurs de l'eau : défense, contrôle du terrain et appui des soigneurs.",
    },
    {
      key: 'doton',
      name: 'Bataillon Doton',
      sigle: 'DOT',
      nickname: 'Iwao',
      category: 'Natures',
      color: '#8e6e53',
      reqChakra: 'Doton',
      oldNames: ['Iwao – bataillon Doton'],
      description: 'Les meilleurs utilisateurs de la terre : murs, fortifications et tenue des positions.',
    },
    // Soutien
    {
      key: 'medical',
      name: 'Bataillon médical',
      sigle: 'MED',
      nickname: 'Iyashi',
      category: 'Soutien',
      color: '#16a085',
      oldNames: ['Iyashi – bataillon médical'],
      description: 'Soins sur le terrain, postes de secours, évacuation et soutien des unités engagées.',
    },
    {
      key: 'logistique',
      name: 'Bataillon logistique',
      sigle: 'LOG',
      category: 'Soutien',
      color: '#7f8c8d',
      description:
        'Ravitaillement, matériel, campements et convois. Sans lui, aucune armée ne tient plus de deux jours.',
    },
    {
      key: 'transmissions',
      name: 'Bataillon des transmissions',
      sigle: 'TRA',
      category: 'Soutien',
      color: '#5d6d7e',
      description: 'Messages, relais entre les unités, oiseaux messagers et codes. Garde le commandement informé.',
    },
    {
      key: 'repli',
      name: 'Bataillon de couverture et de repli',
      sigle: 'REP',
      nickname: 'Kasumi',
      category: 'Soutien',
      color: '#566573',
      oldNames: ['Kasumi – fumigènes et repli'],
      description: 'Fumigènes, murs et organisation des replis : ramener tout le monde au village.',
    },
    {
      key: 'genie',
      name: 'Bataillon du génie',
      sigle: 'GEN',
      category: 'Soutien',
      color: '#a04000',
      description: 'Pièges, fortifications, ponts et obstacles. Prépare le terrain avant et pendant les combats.',
    },
    // Combat
    {
      key: 'guerre',
      name: 'Force de réaction rapide',
      sigle: 'FRR',
      nickname: 'Ikusa',
      category: 'Combat',
      color: '#7b241c',
      oldNames: ['Ikusa – bataillon de guerre'],
      description: "Unité d'élite entraînée uniquement pour la guerre : premiers engagés, derniers partis.",
    },
    {
      key: 'avantgarde',
      name: "Bataillon d'avant-garde",
      sigle: 'AVG',
      category: 'Combat',
      color: '#922b21',
      reqGrade: 'Chunin',
      description: "Ouvre la voie au reste de l'armée : premiers contacts, percées et prises de position.",
    },
    {
      key: 'lames',
      name: 'Bataillon des lames',
      sigle: 'LAM',
      category: 'Combat',
      color: '#34495e',
      description:
        'Épéistes de toutes les écoles (lame simple, double, lourde) : duels, escortes armées et assauts au contact.',
    },
    {
      key: 'corpsacorps',
      name: 'Bataillon de corps à corps',
      sigle: 'CAC',
      category: 'Combat',
      color: '#6e2c00',
      description: 'Spécialistes du combat à mains nues : endurance, vitesse et frappes décisives.',
    },
    {
      key: 'garde',
      name: 'Garde du village',
      sigle: 'GAR',
      category: 'Combat',
      color: '#1e8449',
      description:
        'Défense des portes, des murs et des points sensibles du village. Patrouilles de jour comme de nuit.',
    },
    {
      key: 'escorte',
      name: "Bataillon d'escorte",
      sigle: 'ESC',
      category: 'Combat',
      color: '#2e4053',
      description: 'Protection des convois, des émissaires et des personnalités du village pendant leurs déplacements.',
    },
    // Renseignement
    {
      key: 'reconnaissance',
      name: 'Bataillon de reconnaissance',
      sigle: 'REC',
      category: 'Renseignement',
      color: '#196f3d',
      description: 'Observer sans être vu : cartographie, repérage des forces adverses et rapports au commandement.',
    },
    {
      key: 'sensoriel',
      name: 'Bataillon sensoriel',
      sigle: 'SEN',
      category: 'Renseignement',
      color: '#117a65',
      description: 'Détection et pistage : retrouver une cible, sentir une embuscade, suivre une piste ancienne.',
    },
    {
      key: 'infiltration',
      name: "Bataillon d'infiltration",
      sigle: 'INF',
      category: 'Renseignement',
      color: '#4a235a',
      visibility: 'staff',
      reqGrade: 'Chunin',
      description: 'Entrer, observer, sortir. Missions sous couverture en territoire adverse.',
    },
    {
      key: 'capture',
      name: 'Bataillon de capture',
      sigle: 'CAP',
      nickname: 'Kusari',
      category: 'Renseignement',
      color: '#6c3483',
      visibility: 'staff',
      oldNames: ['Kusari – bataillon de capture'],
      description:
        'Immobiliser, affaiblir et ramener vivant un ninja au village. Dons héréditaires et techniques de clan.',
    },
    // Techniques avancées
    {
      key: 'sceaux',
      name: 'Bataillon des sceaux',
      sigle: 'SCE',
      category: 'Techniques avancées',
      color: '#9a7d0a',
      reqGrade: 'Chunin',
      description: 'Scellements, barrières et contre-sceaux. Accueille en priorité les maîtres du Fûinjutsu.',
    },
    {
      key: 'illusions',
      name: 'Bataillon des illusions',
      sigle: 'ILL',
      category: 'Techniques avancées',
      color: '#76448a',
      description: "Genjutsu offensif et défensif : désorienter l'ennemi, protéger les siens des illusions.",
    },
    {
      key: 'ops',
      name: "Unité d'opérations spéciales",
      sigle: 'OPS',
      category: 'Techniques avancées',
      color: '#17202a',
      visibility: 'staff',
      reqGrade: 'Jonin',
      description: 'Missions sensibles et éliminations ciblées, sur ordre du Conseil stratégique uniquement.',
    },
  ],

  // Pouvoirs supplémentaires : capacités rares accordées par le staff, en plus de la voie et des natures.
  // Modifiables ensuite dans Administration › Pouvoirs.
  defaultPowers: [
    {
      key: 'aigle',
      name: "Invocation de l'aigle",
      kind: 'Invocation',
      color: '#a04000',
      description:
        "Invoque un aigle capable de porter son invocateur : permet de s'envoler, de se déplacer vite et de surveiller depuis les airs.",
    },
    {
      key: 'hiraishin',
      name: 'Hiraishin',
      kind: 'Technique',
      color: '#d4ac0d',
      description: 'Déplacement instantané vers une marque posée au préalable (kunai, sceau).',
    },
    {
      key: 'genjutsu',
      name: 'Maître du Genjutsu',
      kind: 'Maîtrise',
      color: '#76448a',
      description: 'Illusions avancées : piéger plusieurs adversaires à la fois et briser les illusions des autres.',
    },
    {
      key: 'assassin',
      name: 'Assassin',
      kind: 'Voie',
      color: '#17202a',
      description: 'Formé aux éliminations silencieuses : approche indétectable, frappe létale, disparition.',
    },
    {
      key: 'petales',
      name: 'Pétales',
      kind: 'Technique',
      color: '#c0392b',
      description: 'Nuées de pétales pour aveugler, désorienter ou frapper à distance.',
    },
    {
      key: 'chidori',
      name: 'Chidori',
      kind: 'Technique',
      color: '#2e86c1',
      reqChakra: 'Raiton',
      description: 'Foudre concentrée dans la main pour une frappe perforante. Nature Raiton requise.',
    },
    {
      key: 'rasengan',
      name: 'Rasengan',
      kind: 'Technique',
      color: '#3498db',
      description: 'Sphère de chakra en rotation : frappe dévastatrice au contact.',
    },
    {
      key: 'fuinjutsu',
      name: 'Maître du Fûinjutsu',
      kind: 'Maîtrise',
      color: '#9a7d0a',
      description: 'Sceaux avancés : scellements, barrières, contre-sceaux et marques.',
    },
  ],

  // Conseil stratégique : types d'ordres (clé fixe + libellé modifiable dans Administration › Listes).
  orderKinds: [
    { key: 'mission', label: 'Mission' },
    { key: 'entrainement', label: 'Entraînement ciblé' },
    { key: 'instruction', label: "Ordre d'instruction" },
    { key: 'renseignement', label: 'Renseignement' },
    { key: 'defense', label: 'Défense du village' },
    { key: 'logistique', label: 'Logistique' },
  ],
  // Rangs de mission, du plus simple au plus dangereux
  missionRanks: ['D', 'C', 'B', 'A', 'S'],

  // Clans de Konoha dans le lore Zenkai (app Zenkai > Lore). Modifiables dans Administration > Clans.
  defaultClans: [
    { name: 'Uchiha', gifts: 'Sharingan' },
    { name: 'Senju', gifts: 'Vitalité hors du commun' },
    { name: 'Nara', gifts: 'Manipulation des ombres' },
    { name: 'Hyûga', gifts: 'Byakugan' },
    { name: 'Akimichi', gifts: 'Expansion corporelle' },
    { name: 'Sans clan', gifts: '' },
  ],
  // Familles de Konoha (lore Zenkai). Modifiables ensuite dans Administration › Clans et familles.
  defaultFamilies: [
    {
      name: 'Amano',
      kind: 'Famille majeure',
      description: "Ancienne famille de Konoha, connue pour son travail et sa présence à l'académie.",
    },
    {
      name: 'Shinokawa',
      kind: 'Famille',
      description:
        'Famille de Konoha reconnue pour sa rigueur au combat, sa compétition interne et son héritage du Genjutsu.',
    },
    {
      name: 'Fukurō',
      kind: 'Clan mineur',
      description:
        'Lié aux chouettes depuis la fondation des villages. Bienveillance, discrétion et protection des sans-clan ; chaque Fukurō reçoit une chouette tutélaire à sa naissance.',
    },
    { name: 'Amatsugi', kind: 'Famille', description: '' },
  ],
  // Clans retirés car absents du lore Zenkai (supprimés des bases existantes s'ils ne sont portés par personne)
  removedClans: ['Yamanaka', 'Aburame', 'Inuzuka'],

  // Espace Diplomatie : un sous-site à part, avec ses propres accès (les accès instructeur ou chef n'y donnent pas droit).
  // On y entre en étant membre d'un de ses pôles, ou avec le droit « Accéder à l'espace Diplomatie ».
  defaultPoles: [
    {
      key: 'formation-diplomatique',
      space: 'diplomatie',
      name: 'Formation diplomatique',
      icon: '礼',
      color: '#8e44ad',
      description: 'Former les futurs émissaires : protocole, négociation, connaissance des villages.',
    },
    {
      key: 'administration',
      space: 'diplomatie',
      name: 'Administration',
      icon: '政',
      color: '#b9770e',
      description: 'Registres, suivi des membres et trésorerie de la diplomatie.',
    },
    {
      key: 'recrutement',
      space: 'diplomatie',
      name: 'Recrutement',
      icon: '募',
      color: '#1e8449',
      description: 'Accueil et sélection des futurs diplomates.',
    },
  ],
  // Espace Militaire : même fonctionnement que la Diplomatie (pôles, membres, fil, documents, salon),
  // relié aux opérations, aux escouades et aux cours militaires de Kunren.
  militaryPoles: [
    {
      key: 'instruction-militaire',
      space: 'militaire',
      name: 'Instruction militaire',
      icon: 'teacher',
      color: '#c0392b',
      description: 'Former les ninjas au combat en groupe : discipline, formations, entraînements et évaluations.',
    },
    {
      key: 'reconnaissance',
      space: 'militaire',
      name: 'Reconnaissance',
      icon: 'spyglass',
      color: '#16a085',
      description: 'Repérer, cartographier et renseigner le commandement avant et pendant les opérations.',
    },
    {
      key: 'militaire',
      space: 'militaire',
      name: 'Opérations militaires',
      icon: 'crossed-swords',
      color: '#7f8c8d',
      description: 'Préparer les opérations, les captures de drapeau et les manœuvres avec les bataillons et les escouades.',
    },
  ],
  // Villages suivis par la diplomatie : statut neutre au départ, dirigeants et notes à remplir sur le site.
  defaultRelations: ['Suna', 'Kiri', 'Kumo', 'Iwa', 'Ame'],
};
module.exports.battalionName = battalionName;
