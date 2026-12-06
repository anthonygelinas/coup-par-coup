// Grammaire et notation de l'anglais. Même forme que fr-grammar.js, qui décrit chaque champ.
const piece = (name) => ({ name, plural: `${name}s`, poss: 'your', art: 'the', un: 'a', e: '', pron: 'it' });
export default {
  html: 'en',
  speech: 'en-US',
  decimal: '.',
  zeroPlural: true,
  googleVoice: 'google us english',
  macVoice: 'Samantha',
  letters: { K: 'K', Q: 'Q', R: 'R', B: 'B', N: 'N' },
  pieces: { p: piece('pawn'), n: piece('knight'), b: piece('bishop'), r: piece('rook'), q: piece('queen'), k: piece('king') },
  forms: {},
  say: {
    names: { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' },
    short: 'castles kingside', long: 'castles queenside', takes: 'takes ',
    promo: ', promotes to a ', check: ', check', mate: ', checkmate',
  },
};
