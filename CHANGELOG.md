# Journal des versions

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
