// Applique le thème choisi avant le premier affichage, pour éviter un éclair du mauvais thème.
// Script classique (pas un module) chargé dans <head> : il s'exécute avant que la page ne se dessine.
try {
  var t = localStorage.getItem('kunren-theme');
  if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
} catch (e) {
  /* stockage indisponible : thème par défaut */
}
