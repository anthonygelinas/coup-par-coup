// Langues de la page de présentation. Chaque langue a sa propre page (/, /fr/, /es/, ...) : ce script ne
// traduit rien. Il fait deux choses :
//  - le menu des langues ouvre la page de la langue choisie, et enregistre ce choix pour le jeu (js/lang.js) ;
//  - si la langue du visiteur (son choix enregistré, sinon celle de son appareil) n'est pas celle de la page,
//    un lien en haut lui propose sa langue. Pas de redirection automatique : les moteurs de recherche
//    doivent pouvoir lire chaque page telle quelle.
(function () {
  var KEY = 'coup-langue';
  var OFFER = {
    fr: 'Lire cette page en français',
    en: 'Read this page in English',
    es: 'Leer esta página en español',
    de: 'Diese Seite auf Deutsch lesen',
    zh: '用中文阅读本页',
    ja: 'このページを日本語で読む',
  };
  var html = document.documentElement;
  var here = html.dataset.lang;
  var address = function (lang) { return html.dataset.base + (lang === html.dataset.root ? '' : lang + '/') || './'; };

  var select = document.getElementById('lang');
  select.value = here;   // au retour sur la page, le navigateur peut avoir gardé l'ancien choix du menu
  select.addEventListener('change', function () {
    try { localStorage.setItem(KEY, select.value); } catch (e) { /* stockage indisponible */ }
    location.href = address(select.value);
  });

  var wanted = null;
  try { wanted = localStorage.getItem(KEY); } catch (e) { /* stockage indisponible */ }
  if (!OFFER[wanted]) wanted = String(navigator.language || '').slice(0, 2).toLowerCase();
  if (OFFER[wanted] && wanted !== here) {
    var link = document.getElementById('otherLang');
    link.textContent = OFFER[wanted] + ' →';
    link.lang = wanted;
    link.href = address(wanted);
    link.hidden = false;
  }
})();
