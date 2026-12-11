// ─────────────────────────────────────────────────────────────────────────────
//  Configuration RP de Kunren.
//  Les repères « ⚠ À REMPLIR » indiquent ce que tu dois adapter à ton serveur.
//  Presque tout le reste se règle ensuite en direct depuis l'administration.
// ─────────────────────────────────────────────────────────────────────────────
/** Nom d'un bataillon de départ à partir de son code (ex. battalionName('medical')). */
const battalionName = (code) => (module.exports.defaultBattalions.find((b) => b.code === code) || {}).name;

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
  // Voies de combat (comme sur Senshuken)
  paths: ['Ninjutsu', 'Taijutsu', 'Genjutsu', 'Kenjutsu, lame simple', 'Kenjutsu, lame double', 'Kenjutsu, lame lourde'],
  specialties: ['Guérisseur', 'Ravageur', 'Soutien', 'Éclaireur', 'Tacticien', 'Capture', 'Barrière', 'Sensoriel', 'Fumigènes'],

  // Catégories de cours et types d'opération (clé interne fixe + libellé modifiable).
  // Ensuite, tout se gère dans Administration > Catégories, sans code.
  courseCategories: [
    { key: 'academie', label: 'Académie' },
    { key: 'cours', label: 'Cours' },
    { key: 'formation', label: 'Formation' },
  ],
  operationKinds: [
    { key: 'guerre', label: 'Guerre', icon: '⚔' },
    { key: 'capture', label: 'Capture', icon: '⛓', target: true },
    { key: 'mission', label: 'Mission', icon: '🗺' },
  ],

  // ⚠ À REMPLIR : échelle de notes des évaluations (de la plus basse à la plus haute)
  evalScale: ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS'],

  // XP gagnée par présence et seuils de badges automatiques
  xpPerPresence: 10,
  xpBonusByNote: { S: 15, SS: 25, A: 8 },

  // ⚠ À REMPLIR : bataillons créés au tout premier lancement (modifiables ensuite)
  defaultBattalions: [
    // code : repère interne fixe utilisé par les données de démo (ne s'affiche pas). Le nom reste libre.
    { code: 'base1', name: '1er bataillon – Hagane', kind: 'base', color: '#c0392b', description: 'Hagane (鋼), l\'acier. Bataillon de base : entraînement général et cohésion.' },
    { code: 'base2', name: '2e bataillon – Shiranami', kind: 'base', color: '#27ae60', description: 'Shiranami (白波), les vagues blanches. Bataillon de base : entraînement général et cohésion.' },
    { code: 'base3', name: '3e bataillon – Kagerō', kind: 'base', color: '#e67e22', description: 'Kagerō (陽炎), le mirage. Bataillon de base : entraînement général et cohésion.' },
    { code: 'base4', name: '4e bataillon – Tsumuji', kind: 'base', color: '#2980b9', description: 'Tsumuji (旋), le tourbillon. Bataillon de base : entraînement général et cohésion.' },
    { code: 'medical', name: 'Iyashi – bataillon médical', kind: 'special', color: '#16a085', description: 'Iyashi (癒), la guérison. Soins sur le terrain, soutien et ninjutsu médical.' },
    { code: 'katon', name: 'Homura – bataillon Katon', kind: 'special', color: '#d35400', reqChakra: 'Katon', description: 'Homura (焔), la flamme. Les meilleurs utilisateurs du feu.' },
    { code: 'futon', name: 'Hayate – bataillon Fûton', kind: 'special', color: '#1abc9c', reqChakra: 'Fûton', description: 'Hayate (疾風), la bourrasque. Les meilleurs utilisateurs du vent.' },
    { code: 'raiton', name: 'Inazuma – bataillon Raiton', kind: 'special', color: '#f1c40f', reqChakra: 'Raiton', description: 'Inazuma (稲妻), l\'éclair. Les meilleurs utilisateurs de la foudre.' },
    { code: 'suiton', name: 'Mizuchi – bataillon Suiton', kind: 'special', color: '#3498db', reqChakra: 'Suiton', description: 'Mizuchi (蛟), le dragon des eaux. Les meilleurs utilisateurs de l\'eau.' },
    { code: 'doton', name: 'Iwao – bataillon Doton', kind: 'special', color: '#8e6e53', reqChakra: 'Doton', description: 'Iwao (巌), le rocher. Les meilleurs utilisateurs de la terre.' },
    { code: 'capture', name: 'Kusari – bataillon de capture', kind: 'special', color: '#6c3483', visibility: 'staff', description: 'Kusari (鎖), la chaîne. Immobiliser, affaiblir et ramener vivant un ninja au village. Dons héréditaires et techniques de clan.' },
    { code: 'guerre', name: 'Ikusa – bataillon de guerre', kind: 'special', color: '#7b241c', description: 'Ikusa (戦), la bataille. Force de réaction rapide, entraînée uniquement pour la guerre.' },
    { code: 'repli', name: 'Kasumi – fumigènes et repli', kind: 'special', color: '#5d6d7e', description: 'Kasumi (霞), la brume. Fumigènes, murs et organisation des replis militaires.' },
  ],

  // Clans de Konoha dans le lore Zenkai (app Zenkai > Lore). Modifiables dans Administration > Clans.
  defaultClans: [
    { name: 'Uchiha', gifts: 'Sharingan' }, { name: 'Senju', gifts: 'Vitalité hors du commun' },
    { name: 'Nara', gifts: 'Manipulation des ombres' }, { name: 'Hyûga', gifts: 'Byakugan' },
    { name: 'Akimichi', gifts: 'Expansion corporelle' }, { name: 'Sans clan', gifts: '' },
  ],
  // Familles de Konoha (lore Zenkai). Modifiables ensuite dans Administration › Clans et familles.
  defaultFamilies: [
    { name: 'Amano', kind: 'Famille majeure', description: "Ancienne famille de Konoha, connue pour son travail et sa présence à l'académie." },
    { name: 'Shinokawa', kind: 'Famille', description: 'Famille de Konoha reconnue pour sa rigueur au combat, sa compétition interne et son héritage du Genjutsu.' },
    { name: 'Fukurō', kind: 'Clan mineur', description: 'Lié aux chouettes depuis la fondation des villages. Bienveillance, discrétion et protection des sans-clan ; chaque Fukurō reçoit une chouette tutélaire à sa naissance.' },
    { name: 'Amatsugi', kind: 'Famille', description: '' },
  ],
  // Clans retirés car absents du lore Zenkai (supprimés des bases existantes s'ils ne sont portés par personne)
  removedClans: ['Yamanaka', 'Aburame', 'Inuzuka'],

  // Espace Diplomatie : un sous-site à part, avec ses propres accès (les accès instructeur ou chef n'y donnent pas droit).
  // On y entre en étant membre d'un de ses pôles, ou avec le droit « Accéder à l'espace Diplomatie ».
  defaultPoles: [
    { key: 'formation-diplomatique', space: 'diplomatie', name: 'Formation diplomatique', icon: '礼', color: '#8e44ad', description: 'Former les futurs émissaires : protocole, négociation, connaissance des villages.' },
    { key: 'administration', space: 'diplomatie', name: 'Administration', icon: '政', color: '#b9770e', description: 'Registres, suivi des membres et trésorerie de la diplomatie.' },
    { key: 'recrutement', space: 'diplomatie', name: 'Recrutement', icon: '募', color: '#1e8449', description: 'Accueil et sélection des futurs diplomates.' },
  ],
  // Villages suivis par la diplomatie : statut neutre au départ, dirigeants et notes à remplir sur le site.
  defaultRelations: ['Suna', 'Kiri', 'Kumo', 'Iwa', 'Ame'],
};
module.exports.battalionName = battalionName;
