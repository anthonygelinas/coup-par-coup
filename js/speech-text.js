// Texte à prononcer par le coach : fonctions pures (sans navigateur), partagées entre la page
// et le script qui préenregistre les textes fixes (tools/record-voice.mjs).

import { grammar } from './lang.js';

// Mots pour dire un coup, dans la langue de l'interface. Les lettres des pièces sont celles de la
// notation affichée : R D T F C en français, K Q R B N en anglais.
const SAY = { ...grammar.say, names: Object.fromEntries(Object.entries(grammar.say.names).map(([k, name]) => [grammar.letters[k], name])) };
const NAMES = SAY.names;
const LETTERS = Object.keys(NAMES).join('');
const PROMO = new RegExp(`=([${LETTERS}])`);

// Transforme un coup en notation affichée ("Cxf7+" en français, "Nxf7+" en anglais, "O-O") en texte prononçable.
export function sayMove(san) {
  let s = san.trim().replace(/^\d+\.(\.\.)?\s*/, '');
  if (s.startsWith('O-O-O')) return SAY.long + suffix(s);
  if (s.startsWith('O-O')) return SAY.short + suffix(s);
  let out = '';
  const promo = s.match(PROMO);
  const core = s.replace(PROMO, '').replace(/[+#]/g, '');
  const piece = NAMES[core[0]];
  let rest = piece ? core.slice(1) : core;
  if (piece) out += piece + ' ';
  const [before, after] = rest.includes('x') ? rest.split('x') : ['', rest];
  if (rest.includes('x')) out += (before ? before + ' ' : '') + SAY.takes + after;
  else out += after.length > 2 ? after.slice(0, -2) + ' ' + after.slice(-2) : after;
  if (promo) out += SAY.promo + NAMES[promo[1]];
  return out + suffix(s);
}

function suffix(s) {
  if (s.includes('#')) return SAY.mate;
  if (s.includes('+')) return SAY.check;
  return '';
}

const MOVE = new RegExp(`^(\\d+\\.+\\s*)?([${LETTERS}]?[a-h]?[1-8]?x?[a-h][1-8]|O-O)`);
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&nbsp;': ' ', '&#39;': '\'', '&quot;': '"' };
const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt|nbsp|#39|quot);/g, (e) => ENTITIES[e]);

// Garde les phrases du coach, sans les lignes de variantes ni les chiffres d'évaluation.
export function htmlToSpeech(html) {
  let h = String(html).replace(/<p[^>]*class="[^"]*\b(?:line|eval)\b[^"]*"[^>]*>[\s\S]*?<\/p>/g, '');
  h = h.replace(/<b[^>]*>([\s\S]*?)<\/b>/g, (m, t) => (MOVE.test(t) ? sayMove(t) : t));
  const paragraphs = [...h.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((m) => plain(m[1]).trim()).filter(Boolean);
  return paragraphs.length ? paragraphs.join('\n') : plain(h).trim();
}

// Découpe un texte en phrases. Chaque phrase est lue (et enregistrée) séparément : une phrase fixe
// reste ainsi reconnaissable même quand elle est entourée de phrases qui changent à chaque coup.
// Un numéro de coup (« 1. e4 ») ne termine pas une phrase.
// (Écrit sans « lookbehind » dans les expressions régulières : Safari ne les comprend qu'à partir d'iOS 16.4.)
const END = /[.!?…][»")]?\s+(?=[A-ZÀ-Ý«"(¿¡])|[。！？][」』”）]?(?![」』”）。！？\s]|$)/g;
const MOVE_NUMBER = /(?:^|\s)\d{1,3}\.$/;
export function sentences(text) {
  const out = [];
  for (const line of String(text).split(/\n+/)) {
    let start = 0;
    END.lastIndex = 0;
    for (let m = END.exec(line); m; m = END.exec(line)) {
      const head = line.slice(0, m.index + 1);
      // « 1. e4 » : le point d'un numéro de coup ne termine pas la phrase.
      if (line[m.index] === '.' && MOVE_NUMBER.test(head)) continue;
      out.push(line.slice(start, m.index + m[0].length));
      start = m.index + m[0].length;
    }
    out.push(line.slice(start));
  }
  return out.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

// Identifiant stable d'une phrase : nom de son fichier audio (audio/<clé>.mp3).
export function voiceKey(sentence) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < sentence.length; i++) {
    const c = sentence.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}
