# Journal des versions

## 1.9.1 – décembre 2026
- Les pages, scripts et styles ne sont plus gardés en cache par le navigateur : une nouvelle version s'affiche dès le rechargement, sans vider le cache.

## 1.9.0 – décembre 2026
- **Espaces séparés** : le Conseil stratégique devient un espace à part, comme la Diplomatie, avec son menu, ses couleurs et un lien « Retour à Kunren ». Il contient la vue d'ensemble, les ordres de mission, les réunions, les votes, les membres et le salon.
- **Espace militaire** (`#/militaire`), construit sur le même modèle que la Diplomatie :
  - trois pôles : Instruction militaire, Reconnaissance et Opérations militaires, chacun avec ses membres, rangs, fil d'activité, documents et salon ;
  - un tableau de bord relié à Kunren : opérations en cours, prochains cours militaires, escouades et captures de drapeau, bataillons de terrain ;
  - de nouvelles catégories de cours (Instruction militaire, Reconnaissance, Capture de drapeau) et 10 cours ajoutés au catalogue ;
  - de nouveaux droits « Espace militaire : entrer » et « Espace militaire : diriger ».
- **Captures** : chaque drapeau pris et chaque cible ramenée se notent au nom des ninjas, plusieurs à la fois et éventuellement liés à une opération ou une escouade.
  - Chaque capture rapporte des points de mérite (10 par défaut, réglable).
  - Le ninja est prévenu, et ses captures apparaissent sur son livret et dans un nouvel onglet « Captures » du tableau d'honneur (7 jours, 30 jours, 3 mois ou depuis le début).
  - Une capture saisie par erreur se retire, et ses points sont repris.
- **Implication** (`#/implication`, réservé à l'encadrement) : présences, absences, opérations, captures, rapports et messages de chacun sur une période, avec un score et un niveau (très actif, actif, peu actif, inactif). On peut filtrer par bataillon et par niveau.
- **Corriger les erreurs depuis le site** :
  - retirer un compte (admin, test…) du tableau d'honneur et des nouvelles du village, puis le remettre ;
  - retirer une nouvelle du fil « En ce moment au village » ;
  - supprimer une séance ou une opération créée par erreur.
- **Permissions vérifiées** : un test essaie désormais toutes les routes qui modifient quelque chose (environ 160) en tant que visiteur et en tant que ninja de base, et échoue si l'une d'elles passe.
  - Seul un administrateur peut modifier ou suspendre le compte d'un administrateur.
  - Un cours ne se supprime que par son auteur ou un administrateur. S'il a déjà été validé par des ninjas, il est archivé au lieu d'être effacé.
  - Une séance déjà validée ne se supprime que par un administrateur : les autres l'annulent.
- Tableau d'honneur : affichage plus robuste quand des données manquent. En cas d'erreur sur une page, le détail est écrit dans la console du navigateur.

## 1.8.0 – décembre 2026
- **Icônes illustrées** : les kanji et emojis du menu, des titres de page, des types d'opération, des natures, des distinctions, des pôles et des casiers sont remplacés par de vraies icônes (jeu « Game Icons », libre de droits sous CC BY 3.0). Elles prennent la couleur du thème, en sombre comme en clair. Les anciens symboles enregistrés restent reconnus et sont convertis à l'affichage.
- Administration : les champs « Icône » proposent la liste des icônes disponibles, avec aperçu.
- **Finitions** : chaque page affiche l'icône de sa rubrique dans un sceau à côté du titre. Les cartes de bataillon portent l'emblème de leur catégorie ou de leur nature. L'accueil a un shuriken animé et des chiffres illustrés. Le survol des cartes est plus net, et le tableau des bataillons du Conseil a des colonnes alignées.
- Pour les développeurs : `public/js/icons.js` liste les icônes, et `npm run icons` regénère `public/img/icons.svg`.

## 1.7.0 – décembre 2026
- **Conseil stratégique** (`#/conseil`, réservé à ses membres) : lieu de rencontre et de commandement.
  - Vue d'ensemble : ordres en cours, réunions à venir, votes ouverts, tableau des bataillons (effectif, ordres actifs), salon de discussion du Conseil.
  - **Ordres de mission** (référence `ODM-AAAA-NNN`) : type (mission, entraînement, instruction, renseignement, défense, logistique), rang D à S, priorité, échéance, bataillons visés, personnes nommées, corps des instructeurs, ordre confidentiel. Brouillon puis émission, avec notifications.
  - Les destinataires (chefs des bataillons visés, personnes nommées, instructeurs) accusent réception, passent l'ordre en cours, rendent compte (rapport) ou signalent un échec motivé. Un ordre peut lancer directement une **opération** (bataillons mobilisés) ou une **séance** de cours ; leur fin met l'ordre à jour.
  - Menu « Ordres de mission » dans l'encadrement, avec le nombre d'ordres qui attendent une réponse. La fiche d'un bataillon montre les ordres du Conseil qui le concernent.
  - **Réunions** (ordre du jour, présences, compte rendu), **votes** (pour, contre, abstention, clôture par le président) et **membres** (président, conseiller, observateur).
- **Bataillons** : 29 bataillons par défaut (6 de base, 5 de nature, soutien, combat, renseignement, techniques avancées), chacun avec un sigle, un surnom et une catégorie. Les bataillons existants sont renommés et classés sans perte de membres. Liste filtrable par catégorie, dans le site comme dans l'administration.
- **Maîtrise de nature** : un ninja peut être reconnu maître d'une de ses natures (Katon, Raiton, Fûton…), ce qui lui donne une technique supplémentaire. Elle s'accorde depuis le livret, en réussissant une « Épreuve de maîtrise » ou via un rôle Discord, et le ninja est prévenu.
- **Pouvoirs supplémentaires** : invocation de l'aigle, Hiraishin, maître du Genjutsu, assassin, pétales, Chidori, Rasengan, maître du Fûinjutsu. Liste modifiable (Administration › Pouvoirs), conditions de nature ou de grade, notification au ninja, filtre dans le registre.
- **Administration** : sections regroupées (Pilotage, Effectifs, Univers du RP, Site), toutes visibles même sur petit écran. Droits classés par domaine. Réglages renommés plus clairement.
- **Bot Discord** : guide d'activation pas à pas qui se coche tout seul, et bouton « Classer automatiquement » qui propose la correspondance de chaque rôle du serveur (grade, nature, maîtrise, pouvoir, bataillon, clan, Conseil…). Nouveaux types de rôles : maîtrise, pouvoir, conseil.
- **Cours** : 13 cours ajoutés au catalogue, niveaux (initiation à expert), épreuves de maîtrise. **Missions** : rang D à S, nouveaux types (escorte, reconnaissance, infiltration, défense, sauvetage).
- Emojis remplacés par des kanji ou des icônes cohérentes, textes uniformisés et références directes à l'œuvre d'origine réduites. Code mis en forme (Prettier) et commenté pour la relecture du staff.

## 1.6.0 – décembre 2026
- **Appels à candidatures** (`#/appels`, menu « On recrute ») : une section du village (conseil, unité, pôle…) publie une annonce avec ses conditions (grade minimum, places, date limite, conditions libres) et ses questions.
  - Les ninjas qui remplissent le grade sont prévenus (site, téléphone, Discord), avec un bandeau en haut du site et une annonce Discord au choix.
  - Le ninja voit d'un coup d'œil s'il remplit les conditions, répond aux questions (brouillon gardé sur l'appareil pendant la rédaction), puis suit sa candidature : envoyée, à l'étude, entretien, décision. Il peut la modifier tant que les recruteurs ne l'ont pas prise en main, ou la retirer.
  - Les recruteurs nommés sur l'appel lisent les réponses avec le livret du candidat, prennent des notes privées, proposent un entretien, retiennent ou non (motif obligatoire, transmis au candidat). Le menu signale les candidatures à lire.
  - Confidentialité : seuls l'auteur de l'appel, ses recruteurs et les administrateurs lisent les candidatures. Les notes ne sont jamais montrées au candidat.
  - Nouveau droit « Ouvrir des appels à candidatures » (commandement et administration par défaut, réglable dans Administration › Droits).
- Accueil : bloc « Ils recrutent » dans « En ce moment au village ». Mes candidatures : section « Appels des sections ».
- Une annonce peut renvoyer vers une page précise (le bandeau d'un appel ouvre l'appel).

## 1.5.0 – décembre 2026
- **Casiers** : chacun a un espace de travail privé pour préparer sans rien publier.
  - Instruction (`#/casier`) : fiches de préparation de cours (public visé, objectifs, déroulé minuté par étapes, points clés, exercices, questions, matériel, notes personnelles), notes libres et listes de tâches. Modèles de départ (cours théorique, entraînement, mise en situation, évaluation), enregistrement automatique, barre d'avancement, partage avec l'instruction et bibliothèque des fiches partagées à copier.
  - Diplomatie (`#/diplomatie/casier`) : mêmes fiches (modèles formation, négociation simulée…). Une fiche se **propose à un pôle** ; ses cadres sont prévenus, relisent, puis la valident ou la renvoient avec un mot. Une fiche validée peut devenir un document du pôle. Les notes personnelles ne sortent jamais du casier.
- **Séances préparées** : une séance se programme depuis une préparation (le déroulé la suit), ou en reçoit une après coup. **Mode séance** plein écran : étapes enchaînées avec un minuteur, pause, retour, aide-mémoire, écran maintenu allumé. Les inscrits voient les objectifs et le matériel à prévoir.
- **Prévenir les inscrits** en un clic depuis la séance (messages rapides : début imminent, retard, changement de lieu…).
- **Notifications push** sur téléphone et ordinateur, même site fermé : à activer depuis le livret (rubrique Compte) ou l'invitation de l'accueil. Sur iPhone, il faut d'abord ajouter le site à l'écran d'accueil. Les clés sont créées automatiquement par le serveur.
- **Annonces flash** : une annonce peut s'afficher en bandeau en haut du site pendant 6 h à 7 jours.
- **Accueil plus vivant** : « En ce moment au village » avec les séances en cours, les comptes à rebours des prochaines et le fil des nouvelles (distinctions, nouveaux ninjas, affectations, séances terminées, annonces).
- **Immersion** : vocabulaire du village à la place des termes de jeu ou trop proches de l'œuvre d'origine. Fiche → livret, XP → mérite, classement → tableau d'honneur, visiteur → aspirant, annuaire → registre, tests écrits → examens écrits, palier → échelon, Kekkei Genkai → don héréditaire, studio instructeur → bureau de l'instruction. Distinctions renommées (« Flamme du village », « Distinction d'honneur »), texte d'accueil revu. Commandes du bot : `/livret` et `/honneur` remplacent `/fiche` et `/classement`.
- Icônes de l'application (écran d'accueil du téléphone), manifeste complété.
- Correctif : les actions d'une page ne se déclenchaient plus en double après plusieurs visites.

## 1.4.0 – décembre 2026
- **Bot Discord (facultatif)** : les rôles du serveur sont appliqués dès qu'ils changent, sans attendre la connexion du joueur. Commandes `/fiche`, `/sync`, `/cours`, `/classement`, `/bataillons`, `/site`. Notifications du site en message privé, que chacun peut refuser depuis sa fiche.
- Administration › Rôles Discord : état du bot, lien d'invitation, choix des rôles par leur nom, resynchronisation de tout le serveur, message test, retrait optionnel du clan, de la famille ou de la place dans un pôle quand le rôle disparaît.
- **Refonte graphique « Encre et vermillon »** : nouvelles couleurs (sombre et clair), polices hébergées sur le site (Inter pour le texte, Source Serif et Zen Old Mincho pour les titres et les kanji), surfaces pleines au lieu des panneaux en verre, animations plus courtes et coupées si l'appareil le demande, meilleur contraste des textes et des boutons, mise en page pour l'impression.
- Mobile : le menu se ferme en touchant à côté ou avec Échap, fenêtres en bas de l'écran sur téléphone, notifications au-dessus de la barre de navigation.
- Le thème choisi s'applique dès l'ouverture (plus d'éclair du thème sombre), la barre du navigateur mobile suit le thème.
- Correctif : le total d'XP du village restait à 0 quand les animations sont désactivées.
- Les feuilles de l'accueil s'arrêtent quand le bandeau n'est plus visible.

## 1.3.1 – décembre 2026
- **Familles** : champ « Famille » sur la fiche ninja, à côté du clan (Amano, Shinokawa, Fukurō, Amatsugi au départ), filtre dans l'annuaire, gestion dans Administration › Clans et familles.
- **Rôles Discord** : nouvelle page d'administration pour dire ce que donne chaque rôle du serveur (clan, famille, grade, nature, bataillon, pôle de la diplomatie, rôle du site). Appliqué à chaque connexion avec Discord, sans bot. La variable ROLE_MAP reste prise en compte.
- Le lore (clans retirés ou ajoutés, familles) n'est appliqué qu'une fois : un clan ou une famille supprimé à la main ne revient plus au redémarrage.

## 1.3.0 – décembre 2026
- **Espace Diplomatie**, séparé de Kunren avec ses propres accès (les rôles instructeur, chef, etc. n'y donnent pas accès) : pôles Formation diplomatique, Administration et Recrutement, membres classés par rang (responsable, adjoint, membre), présence et activité en direct, documents réservés aux membres ou aux cadres.
- Relations avec les villages (Suna, Kiri, Kumo, Iwa, Ame) : statut, dirigeant, notes, historique des changements.
- Trésorerie : solde, entrées et sorties du mois, répartition par catégorie, journal des mouvements.
- Page Pouvoirs : qui peut faire quoi dans l'espace.
- Messagerie : conversations privées, salon de chaque pôle et salon général de la diplomatie, compteur de non-lus.
- Clans alignés sur le lore Zenkai (Yamanaka, Inuzuka et Aburame retirés s'ils ne sont pas utilisés).
- Dirigeant actuel du village réglable dans Administration → Réglages (affiché sur l'accueil s'il est renseigné).
- Recherche rapide plus sobre : quelques raccourcis au départ, résultats regroupés par type. Barres de défilement fines aux couleurs du site.

## 1.2.0 – décembre 2026
- Refonte graphique : panneaux en verre, halos de chakra animés, feuilles qui tombent sur l'accueil, transitions entre les pages, apparition au défilement, compteurs animés, boutons lumineux.
- Chiffres du village sur l'accueil, barre de progression d'XP sur la fiche.
- Recherche rapide (Ctrl + K ou /) : pages, ninjas, bataillons, cours.
- Animation de promotion de grade et de nouvelle distinction.
- Bataillons de départ renommés (noms inventés de style japonais) et repérés par un code interne.
- Mise en ligne : `netlify.toml` (pages sur Netlify, API relayée), `deploy/` (serveur perso avec HTTPS automatique), en-tête d'IP client configurable.
- Le kanji du nom du site se règle dans l'administration.

## 1.1.0 – décembre 2026
- Nouvel onglet **Administration → Catégories** : grades, natures, voies, spécialités, notes, catégories de cours et types d'opération se gèrent sans code (ajout, renommage propagé aux données, ordre, suppression avec remplacement).
- Les catégories de cours et les types d'opération ne sont plus figés dans le code. Un type d'opération peut activer le suivi de cible.
- Suppression définitive d'un bataillon depuis l'interface, confirmée en écrivant son nom ; les membres d'un bataillon de base sont réaffectés.
- Suppression d'un cours du catalogue.
- Filtre par catégorie dans le catalogue des cours.
- Correctifs : la page ne se vide plus après l'enregistrement d'une fiche ou des réglages ; plus de fenêtres en double dans l'administration.

## 1.0.0 – décembre 2026
- Première version complète conforme au cahier des charges « Plateforme des bataillons de Konoha ».
- Comptes locaux et Discord, fiches personnelles validées par l'administration, règles Zenkai (grades, natures, voies).
- Bataillons de base et spécialisés, affectation automatique, fusion, fermeture, effectif maximum.
- Cours, entraînements récurrents, liste d'attente, présences, notes F → SS, XP et distinctions.
- Parchemin de repérage, candidatures, tests écrits en ligne, correction et décision motivée.
- Opérations de guerre, capture et mission, mobilisation de bataillons entiers et rotation.
- Escouades, annonces, notifications, webhook Discord, calendrier .ics, classement.
- Administration : tableau de bord, matrice des droits, réglages, clans, journal, exports, sauvegardes.
