// Grammaire et notation de l'espagnol. Même forme que fr-grammar.js, qui décrit chaque champ.
const masc = (name, plural) => ({ name, plural, poss: 'tu', art: 'el', un: 'un', e: 'o', pron: 'él' });
const fem = (name, plural) => ({ name, plural, poss: 'tu', art: 'la', un: 'una', e: 'a', pron: 'ella' });
export default {
  html: 'es',
  speech: 'es-ES',
  decimal: ',',
  zeroPlural: true,      // « 0 victorias »
  googleVoice: 'google español',
  macVoice: 'Mónica',
  letters: { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' },
  // e : terminaison d'accord (« atacado » / « atacada »).
  pieces: {
    p: masc('peón', 'peones'),
    n: masc('caballo', 'caballos'),
    b: masc('alfil', 'alfiles'),
    r: fem('torre', 'torres'),
    q: fem('dama', 'damas'),
    k: masc('rey', 'reyes'),
  },
  // Formes demandées par les traductions avec {n:forme}, à partir du nom de la pièce :
  //   o  : terminaison d'accord ou pronom (« atacad{1:o} » -> atacado / atacada, « capturarl{1:o} » -> capturarlo / capturarla) ;
  //   el : le nom avec son article défini, là où le gabarit ne fournit que le nom (« {2:el} rival » -> « la dama rival »).
  forms: {
    o: { 'peón': 'o', caballo: 'o', alfil: 'o', torre: 'a', dama: 'a', rey: 'o' },
    el: { 'peón': 'el peón', caballo: 'el caballo', alfil: 'el alfil', torre: 'la torre', dama: 'la dama', rey: 'el rey' },
  },
  say: {
    names: { K: 'rey', Q: 'dama', R: 'torre', B: 'alfil', N: 'caballo' },
    short: 'enroque corto', long: 'enroque largo', takes: 'captura en ',
    promo: ', corona ', check: ', jaque', mate: ', jaque mate',
  },
};
