// Génère public/img/icons.svg : un fichier unique qui contient toutes les icônes du site.
// Les noms sont lus dans public/js/icons.js (valeurs entre apostrophes de GLYPHS, NATURE_ICON et EXTRA).
// Usage : npm run icons
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const set = require('@iconify-json/game-icons/icons.json');
const src = readFileSync(new URL('../public/js/icons.js', import.meta.url), 'utf8');

// Noms d'icônes : chaînes en minuscules avec tirets, en dehors des commentaires.
const code = src.replace(/\/\/.*$/gm, '');
const names = [...new Set([...code.matchAll(/'([a-z0-9]+(?:-[a-z0-9]+)*)'/g)].map((m) => m[1]))]
  .filter((n) => n.length > 2)
  .sort();

const missing = names.filter((n) => !set.icons[n]);
if (missing.length) {
  console.error('Icônes introuvables :', missing.join(', '));
  process.exit(1);
}

const size = set.width || 512;
const symbols = names.map((n) => `<symbol id="${n}" viewBox="0 0 ${size} ${size}">${set.icons[n].body}</symbol>`);
const out = `<svg xmlns="http://www.w3.org/2000/svg">
<!-- Game Icons (https://game-icons.net), CC BY 3.0. Fichier généré par scripts/build-icons.mjs : ne pas modifier à la main. -->
${symbols.join('\n')}
</svg>
`;
writeFileSync(new URL('../public/img/icons.svg', import.meta.url), out);
console.log(`${names.length} icônes écrites dans public/img/icons.svg`);
