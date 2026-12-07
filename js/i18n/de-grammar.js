// Grammaire et notation de l'allemand. Même forme que fr-grammar.js, qui décrit chaque champ.
// Les petits mots sont donnés au nominatif (« dein Springer », « der Springer », « ein Springer ») ; les
// traductions demandent les autres cas avec {0:acc} ou {0:dat}, et les tables de `forms` ci-dessous.
const piece = (name, plural, f = false) => ({
  name, plural, poss: f ? 'deine' : 'dein', art: f ? 'die' : 'der', un: f ? 'eine' : 'ein', e: '', pron: f ? 'sie' : 'er',
});
// Une valeur par nom de pièce : masculin (Bauer, Springer, Läufer, Turm, König) ou féminin (Dame).
const NAMES = ['Bauer', 'Springer', 'Läufer', 'Turm', 'Dame', 'König'];
const byName = (make) => Object.fromEntries(NAMES.map((n) => [n, make(n, n === 'Dame', n === 'Bauer' ? 'Bauern' : n)]));

export default {
  html: 'de',
  speech: 'de-DE',
  decimal: ',',
  zeroPlural: true,      // « 0 Siege »
  keepCase: true,        // les noms gardent leur majuscule au milieu d'une phrase
  googleVoice: 'google deutsch',
  macVoice: 'Anna',
  letters: { K: 'K', Q: 'D', R: 'T', B: 'L', N: 'S' },
  pieces: {
    p: piece('Bauer', 'Bauern'),
    n: piece('Springer', 'Springer'),
    b: piece('Läufer', 'Läufer'),
    r: piece('Turm', 'Türme'),
    q: piece('Dame', 'Damen', true),
    k: piece('König', 'Könige'),
  },
  forms: {
    // Accusatif : « deinen Springer », « den Bauern », « einen Turm » (le féminin ne change pas).
    acc: {
      dein: 'deinen', Dein: 'Deinen', der: 'den', Der: 'Den', ein: 'einen', Ein: 'Einen',
      Bauer: 'Bauern',
    },
    // Datif : « deinem Springer », « der Dame », « einem Bauern ».
    dat: {
      dein: 'deinem', Dein: 'Deinem', deine: 'deiner', Deine: 'Deiner',
      der: 'dem', Der: 'Dem', die: 'der', Die: 'Der',
      ein: 'einem', Ein: 'Einem', eine: 'einer', Eine: 'Einer',
      Bauer: 'Bauern',
    },
    // Majuscule du petit mot en début de phrase (après un deux-points).
    gross: { dein: 'Dein', deine: 'Deine', der: 'Der', die: 'Die', ein: 'Ein', eine: 'Eine' },
    // « deinen angegriffenen Springer », « deine angegriffene Dame » (accusatif, à partir du possessif).
    angegrAcc: { dein: 'deinen angegriffenen', deine: 'deine angegriffene' },
    // À partir du nom de la pièce : pronoms (er/sie, ihn/sie), pronom relatif (der/die),
    // « in einen Springer umwandeln », et la pièce adverse au nominatif et à l'accusatif.
    er: byName((n, f) => (f ? 'sie' : 'er')),
    ihn: byName((n, f) => (f ? 'sie' : 'ihn')),
    der: byName((n, f) => (f ? 'die' : 'der')),
    einAcc: byName((n, f, obl) => (f ? `eine ${n}` : `einen ${obl}`)),
    gegnNom: byName((n, f) => (f ? `die gegnerische ${n}` : `der gegnerische ${n}`)),
    gegnAcc: byName((n, f, obl) => (f ? `die gegnerische ${n}` : `den gegnerischen ${obl}`)),
    // Noms des thèmes d'erreur, que le code met en minuscules (« à travailler : … ») : en allemand,
    // les noms gardent leur majuscule.
    thema: {
      'hängende figuren': 'Hängende Figuren', gabeln: 'Gabeln', fesselungen: 'Fesselungen', 'spieße': 'Spieße',
      abzugsangriffe: 'Abzugsangriffe', matt: 'Matt', 'eingesperrte figuren': 'Eingesperrte Figuren',
      'verpasste chancen': 'Verpasste Chancen', 'eröffnungsprinzipien': 'Eröffnungsprinzipien',
      endspiele: 'Endspiele', positionsspiel: 'Positionsspiel',
    },
  },
  // « Springer schlägt f7, Schach », « kurze Rochade », « e schlägt d8, Umwandlung in Dame, Schachmatt ».
  say: {
    names: { K: 'König', Q: 'Dame', R: 'Turm', B: 'Läufer', N: 'Springer' },
    short: 'kurze Rochade', long: 'lange Rochade', takes: 'schlägt ',
    promo: ', Umwandlung in ', check: ', Schach', mate: ', Schachmatt',
  },
};
