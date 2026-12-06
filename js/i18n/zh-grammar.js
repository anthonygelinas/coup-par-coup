// 简体中文的语法和记谱。结构与 fr-grammar.js 相同（各字段的说明见该文件）。
// 中文没有冠词，词与词之间也没有空格：art 为空，poss 为「你的」，un 为「一个」，
// plural 带量词（「2」+「个兵」）。
const piece = (name) => ({ name, plural: `个${name}`, poss: '你的', art: '', un: '一个', e: '', pron: '它' });
export default {
  html: 'zh-Hans',
  speech: 'zh-CN',
  decimal: '.',
  zeroPlural: false,
  googleVoice: 'google\\s*普通话',
  macVoice: 'Tingting',
  // 记谱沿用国际通用字母。
  letters: { K: 'K', Q: 'Q', R: 'R', B: 'B', N: 'N' },
  pieces: { p: piece('兵'), n: piece('马'), b: piece('象'), r: piece('车'), q: piece('后'), k: piece('王') },
  forms: {},
  // 朗读着法用的词。
  say: {
    names: { K: '王', Q: '后', R: '车', B: '象', N: '马' },
    short: '短易位', long: '长易位', takes: '吃',
    promo: '，升变为', check: '，将军', mate: '，将死',
  },
};
