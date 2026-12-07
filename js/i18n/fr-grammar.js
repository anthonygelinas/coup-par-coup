// Grammaire et notation du français (langue d'origine du code : il n'y a pas de dictionnaire français).
// Chaque langue a un fichier de cette forme ; voir js/lang.js pour la façon dont il sert.
export default {
  html: 'fr',            // attribut lang de la page
  speech: 'fr-FR',       // langue demandée à la voix et à la dictée de l'appareil
  decimal: ',',          // séparateur décimal des évaluations
  zeroPlural: false,     // « 0 victoire » (false) ou « 0 wins » (true)
  // keepCase: true      // (allemand) les noms gardent leur majuscule au milieu d'une phrase : voir lower() dans js/lang.js
  googleVoice: 'google fran[cç]ais',   // voix préférée dans Chrome
  macVoice: 'Amélie',    // voix du Mac pour les enregistrements d'essai (npm run voix -- --local)
  // Lettres des pièces dans la notation affichée (clés : notation du moteur).
  letters: { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' },
  // Nom de chaque pièce et ses petits mots : poss (« ton cavalier »), art (« le cavalier »), un (« un cavalier »),
  // plural (« 2 cavaliers »), e (accord : « attaqué » + e), pron (« il n'a plus de case »).
  pieces: {
    p: { name: 'pion', plural: 'pions', poss: 'ton', art: 'le', un: 'un', e: '', pron: 'il' },
    n: { name: 'cavalier', plural: 'cavaliers', poss: 'ton', art: 'le', un: 'un', e: '', pron: 'il' },
    b: { name: 'fou', plural: 'fous', poss: 'ton', art: 'le', un: 'un', e: '', pron: 'il' },
    r: { name: 'tour', plural: 'tours', poss: 'ta', art: 'la', un: 'une', e: 'e', pron: 'elle' },
    q: { name: 'dame', plural: 'dames', poss: 'ta', art: 'la', un: 'une', e: 'e', pron: 'elle' },
    k: { name: 'roi', plural: 'rois', poss: 'ton', art: 'le', un: 'un', e: '', pron: 'il' },
  },
  // Formes fléchies demandées par une traduction avec {0:forme} (inutile en français).
  forms: {},
  // Mots pour dire un coup à voix haute.
  say: {
    names: { K: 'roi', Q: 'dame', R: 'tour', B: 'fou', N: 'cavalier' },
    short: 'petit roque', long: 'grand roque', takes: 'prend ',
    promo: ', promotion en ', check: ', échec', mate: ', échec et mat',
  },
};
