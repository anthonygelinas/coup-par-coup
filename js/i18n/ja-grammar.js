// Grammaire et notation du japonais. Même forme que fr-grammar.js, qui décrit chaque champ.
// Le japonais n'a ni article ni espace entre les mots : art et un sont vides, et les gabarits collent
// les valeurs ('{0}{1}'). poss (« あなたの ») marque les pièces du joueur ; là où il faut préciser qu'une pièce
// est à l'adversaire, c'est le gabarit qui ajoute « 相手の ». plural porte le compteur : « 2 » + « つのポーン ».
const piece = (name) => ({ name, plural: `つの${name}`, poss: 'あなたの', art: '', un: '', e: '', pron: 'その駒' });
export default {
  html: 'ja',
  speech: 'ja-JP',
  decimal: '.',
  zeroPlural: true,
  googleVoice: 'google 日本語',
  macVoice: 'Kyoko',
  letters: { K: 'K', Q: 'Q', R: 'R', B: 'B', N: 'N' },
  pieces: { p: piece('ポーン'), n: piece('ナイト'), b: piece('ビショップ'), r: piece('ルーク'), q: piece('クイーン'), k: piece('キング') },
  forms: {},
  // « ナイト f3 », « ナイト テイク f7、チェック », « e テイク d8、プロモーションでクイーン、チェックメイト »
  say: {
    names: { K: 'キング', Q: 'クイーン', R: 'ルーク', B: 'ビショップ', N: 'ナイト' },
    short: 'キングサイドにキャスリング', long: 'クイーンサイドにキャスリング', takes: 'テイク ',
    promo: '、プロモーションで', check: '、チェック', mate: '、チェックメイト',
  },
};
