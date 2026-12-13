// Icônes illustrées du site (jeu « Game Icons », licence CC BY 3.0 : https://game-icons.net).
//
// Toutes les icônes sont regroupées dans un seul fichier, /img/icons.svg, généré par
// `npm run icons` (scripts/build-icons.mjs). Pour en ajouter une : choisir son nom sur
// game-icons.net, l'ajouter dans GLYPHS ou l'utiliser directement avec ico('nom'), puis relancer
// `npm run icons`.
//
// Les anciens symboles (kanji) restent acceptés partout : ils sont traduits ici en icône. Un
// symbole inconnu (saisi dans l'administration, par exemple) s'affiche tel quel.

/** Symbole historique → nom de l'icône. */
export const GLYPHS = {
  // Navigation
  '⛩': 'pagoda',
  巻: 'scroll-unfurled',
  暦: 'calendar',
  旗: 'vertical-banner',
  番: 'laurels-trophy',
  忍: 'ninja-head',
  志: 'scroll-quill',
  募: 'megaphone',
  戦: 'crossed-swords',
  班: 'meeple-group',
  名: 'bookshelf',
  文: 'envelope',
  '✉': 'envelope',
  策: 'round-table',
  和: 'shaking-hands',
  師: 'teacher',
  箱: 'locked-chest',
  令: 'wax-seal',
  眼: 'spyglass',
  判: 'scales',
  試: 'graduate-cap',
  司: 'cog',
  盟: 'linked-rings',
  両: 'two-coins',
  銭: 'coins',
  権: 'crown',
  入: 'entry-door',
  新: 'quill-ink',
  // Vie du village
  告: 'megaphone',
  知: 'ringing-bell',
  今: 'hourglass',
  章: 'medal',
  会: 'discussion',
  票: 'vote',
  練: 'fist',
  書: 'quill',
  白: 'notebook',
  極: 'star-medal',
  技: 'star-swirl',
  外: 'globe',
  礼: 'temple-gate',
  政: 'scales',
  // Types d'opération
  捕: 'manacles',
  任: 'flag-objective',
  護: 'arrows-shield',
  偵: 'binoculars',
  潜: 'hooded-assassin',
  守: 'watchtower',
  救: 'healing',
  // Distinctions (anciennes valeurs en emoji)
  '🌱': 'sprout',
  '📜': 'scroll-unfurled',
  '🏯': 'pagoda',
  '🔥': 'fire',
  '🍃': 'falling-leaf',
  '⚔': 'crossed-swords',
  '🏅': 'medal',
  '🎖': 'medal',
  '⬆': 'upgrade',
  // Natures de chakra
  火: 'fire',
  炎: 'fire',
  雷: 'focused-lightning',
  風: 'tornado',
  水: 'water-splash',
  土: 'stone-wall',
};

/** Icône de chaque nature de chakra. */
export const NATURE_ICON = {
  Katon: 'fire',
  Raiton: 'focused-lightning',
  Fûton: 'tornado',
  Suiton: 'water-splash',
  Doton: 'stone-wall',
};

/** Icônes utilisées seulement par leur nom dans le code (gardées dans le fichier généré). */
export const EXTRA = [
  'eagle-head',
  'teleport',
  'spiral-bloom',
  'flower-twirl',
  'lightning-trio',
  'vortex',
  'tied-scroll',
  'shuriken',
  'checklist',
  'stamper',
];

/** Tous les noms disponibles dans /img/icons.svg. */
export const ICON_NAMES = new Set([...Object.values(GLYPHS), ...Object.values(NATURE_ICON), ...EXTRA]);
