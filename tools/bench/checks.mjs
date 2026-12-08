// Métriques du banc : chaque vérification relit ce que le coach a dit pour un coup et le confronte à
// l'échiquier (chess.js) et aux recherches du moteur. Elle renvoie un message court si le texte est faux,
// incohérent, creux ou répétitif, sinon rien.
//
// Familles :
//   F : fait faux (le coach affirme quelque chose que l'échiquier dément)
//   I : incohérence (deux messages, ou le ton et les chiffres, se contredisent)
//   E : explication creuse ou à côté (grosse perte sans vraie raison, principe hors de propos)
//   R : répétition (calculée sur la partie entière, voir repeats)
//
// Pour ajouter une métrique : une entrée dans CHECKS (id, famille, nom, fonction). La fonction reçoit ctx
// (voir run.mjs : fen, coup, recherches, sorties du coach) et renvoie une chaîne si le problème est présent.
import { load } from './engine.mjs';

const { Chess } = await load('vendor/chess.js');
const { enPrise, attackersOf, isEndgame, quickMate } = await load('js/principles.js');
const { scoreToCp, nullMoveFen } = await load('js/coach.js');

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NAME = { pion: 'p', cavalier: 'n', fou: 'b', tour: 'r', dame: 'q', roi: 'k' };
const FR_TO_EN = { C: 'N', F: 'B', T: 'R', D: 'Q', R: 'K' };
// Notation française du coach → notation anglaise de chess.js.
const enSan = (s) => s.replace(/^[CFTDR]/, (c) => FR_TO_EN[c]).replace(/=([CFTD])/, (_, c) => `=${FR_TO_EN[c]}`).replace(/[.,;:!?)]+$/, '');
const tryMove = (fen, san) => { try { const c = new Chess(fen); const m = c.move(enSan(san)); return { c, m }; } catch { return null; } };
const PRAISE = /^(Bravo|Bien joué|Bon réflexe|Très bon coup|Excellent|Parfait|Très bien vu)/;
const lost = (score) => !!score && (score.mate < 0 || (score.mate == null && score.cp <= -300));
const mateAgainst = (score) => !!score && score.mate < 0;
// Mat subi après le coup joué, en nombre de coups adverses (null si pas de mat).
const matedIn = (v) => (v && v.playedScore && v.playedScore.mate < 0 ? -v.playedScore.mate : null);

// Phrases qui ne disent rien de concret sur la position.
const GENERIC = [/^Tu ne perds pas de matériel au bout du compte/, /^Il y avait un bien meilleur coup/, /était plus utile/, /^Cherche les coups qui/, /^Tu avais un coup qui (crée une menace|attaque une pièce)/,
  /^Tu avais une prise intéressante/, /^Tu avais un échange intéressant/, /^Dans la suite qui en découle, tu perds du matériel/,
  /^Tu pouvais gagner du matériel/, /^Il te reste des pièces à développer/, /^(Coup jouable|Bon coup)\.?$/, /initiative/,
  /^Dans l'ouverture, les priorités sont/];
const sentences = (s) => s.split(/\n|(?<=[.!?])\s+(?=[A-ZÀ-Ý])/).map((x) => x.trim()).filter(Boolean);
// Partie explicative du détail (sans les suites de coups).
const explanation = (full) => full.split('\n').filter((l) => !/^(Meilleure suite|Après ton coup|Suite prévue)/.test(l)).join('\n');

function capped(score) { return Math.max(-2000, Math.min(2000, scoreToCp(score))); }

// La pièce en sq peut-elle échapper à l'attaque (fuite ou prise de l'attaquant) sans rester en prise
// et sans permettre un mat immédiat ? chess : position où c'est à son camp de jouer.
function canBeSaved(chess, sq) {
  const victim = chess.get(sq);
  if (!victim) return null;
  const attackers = attackersOf(chess, sq, victim.color === 'w' ? 'b' : 'w');
  for (const m of chess.moves({ verbose: true })) {
    const moves = m.from === sq;
    const takes = attackers.includes(m.to);
    if (!moves && !takes) continue;
    const c = new Chess(m.after);
    const at = moves ? m.to : sq;
    const p = c.get(at);
    if (!p || enPrise(c, { ...p, square: at })) continue;
    if (quickMate(c)) continue;
    return m.san;
  }
  return null;
}

export const CHECKS = [
  // ---------- F : faits faux ----------
  { id: 'F1', fam: 'F', nom: '« sacrifice… bon pour toi » faux (pièce déjà en prise, ou position perdue)', f: (x) => {
    const t = x.vtext;
    const m = t.match(/C'est un sacrifice : l'adversaire peut prendre (?:ton|ta) (\w+)/);
    if (!m) return null;
    if (lost(x.pre.score)) return `position perdue (${x.evalBefore})`;
    const type = NAME[m[1]];
    const now = new Chess(x.move.after);
    const offered = now.board().flat().filter((p) => p && p.color === x.move.color && p.type === type && enPrise(now, p));
    const before = new Chess(x.move.before);
    const fresh = offered.filter((p) => !(p.square !== x.move.to && before.get(p.square) && before.get(p.square).type === type
      && enPrise(before, { ...before.get(p.square), square: p.square })));
    if (offered.length && !fresh.length) return `${m[1]} déjà en prise avant le coup`;
    return null;
  } },
  { id: 'F2', fam: 'F', nom: '« ne peut pas se sauver » alors qu\'une fuite ou une prise la sauve (vérif. au premier coup : à relire)', f: (x) => {
    const out = [];
    let m = x.vtext.match(/Ton coup permet (\S+), qui attaque (?:ton|ta) \w+ en ([a-h][1-8]) : tu ne peux pas (?:le|la) sauver/);
    if (m) {
      const r = tryMove(x.move.after, m[1]);
      if (!r) out.push(`verdict : ${m[1]} illégal`);
      else { const s = canBeSaved(r.c, m[2]); if (s) out.push(`verdict : ${s} sauve la pièce en ${m[2]}`); }
    }
    m = x.threat && x.threat.text.match(/Il menace (\S+) : .* en ([a-h][1-8]) serait attaquée? et ne pourrait pas se sauver/);
    if (m) {
      const r = tryMove(nullMoveFen(x.move.before), m[1]);
      if (r) { const s = canBeSaved(r.c, m[2]); if (s) out.push(`menace : ${s} sauve la pièce en ${m[2]}`); }
    }
    return out.join(' ; ') || null;
  } },
  { id: 'F3', fam: 'F', nom: '« tu pares la menace de mat » alors que le mat reste', f: (x) => {
    const out = [];
    if (/pares la menace de mat/.test(x.vtext) && x.post && x.post.score && x.post.score.mate > 0) out.push(`verdict : mat en ${x.post.score.mate} après le coup`);
    if (/pares la menace de mat/.test(x.vtext) && x.played === x.pre.best && mateAgainst(x.pre.score)) out.push('verdict : mat inévitable');
    if (x.hint && /parer la menace de mat/.test(x.hint.join(' ')) && mateAgainst(x.pre.score)) out.push(`indice : mat en ${-x.pre.score.mate} quoi qu'il arrive`);
    return out.join(' ; ') || null;
  } },
  { id: 'F4', fam: 'F', nom: 'coup adverse annoncé comme immédiat, mais illégal ou sans prise', f: (x) => {
    const out = [];
    for (const re of [/l'adversaire peut (?:le |la |les )?prendre (?:avec |par )?(?:\S+ \S+ )?avec (\S+)/g, /l'adversaire peut prendre \S+ \S+ avec (\S+)/g, /l'adversaire peut jouer (\S+)/g]) {
      for (const m of x.vtext.matchAll(re)) {
        const r = tryMove(x.move.after, m[1]);
        if (!r) out.push(`${m[1]} illégal après le coup`);
        else if (/prendre|en prise/.test(m[0] + x.vtext.slice(0, m.index)) && !r.m.captured && /prendre/.test(m[0])) out.push(`${m[1]} ne prend rien`);
      }
    }
    return [...new Set(out)].join(' ; ') || null;
  } },
  { id: 'F5', fam: 'F', nom: '« le mat ne peut plus être évité : ce coup n\'y change rien » alors qu\'il raccourcit le mat', f: (x) => {
    if (!/ce coup n'y change rien/.test(x.vtext) || !mateAgainst(x.pre.score)) return null;
    const k = matedIn(x.v);
    return k != null && k < -x.pre.score.mate ? `mat en ${-x.pre.score.mate} devenu mat en ${k}` : null;
  } },
  { id: 'F6', fam: 'F', nom: 'occasion « une de ses pièces peut être prise » pour un pion, un échange égal ou un mat', f: (x) => {
    if (!x.occasion || !/une de ses pièces peut être prise/.test(x.occasion)) return null;
    if (x.pre.score.mate > 0) return `il y avait un mat en ${x.pre.score.mate}`;
    const c = new Chess(x.move.before);
    const m = c.move({ from: x.pre.best.slice(0, 2), to: x.pre.best.slice(2, 4), promotion: x.pre.best[4] });
    if (!m.captured) return null;
    if (m.captured === 'p') return 'la prise est un pion';
    const defended = attackersOf(new Chess(x.move.before), m.to, m.color === 'w' ? 'b' : 'w').length > 0;
    if (defended && VALUE[m.captured] <= VALUE[m.piece]) return `échange (${m.san} contre une pièce défendue)`;
    return null;
  } },
  { id: 'F7', fam: 'F', nom: 'roque présenté comme une attaque à la découverte', f: (x) => {
    const out = [];
    if (/découverte/.test(x.vtext) && /O-O/.test(x.move.san) && x.v && ['best', 'good'].includes(x.v.cls)) out.push('verdict');
    if (x.hint && /découverte/.test(x.hint.join(' ')) && /O-O/.test(x.hint.join(' '))) out.push('indice');
    return out.join(' ; ') || null;
  } },
  { id: 'F8', fam: 'F', nom: '« tu soutiens ton centre » sans aucun pion en d4, e4, d5, e5 (discutable)', f: (x) => {
    if (!/soutiens ton centre/.test(x.vtext)) return null;
    const c = new Chess(x.move.after);
    const has = ['d4', 'e4', 'd5', 'e5'].some((s) => { const p = c.get(s); return p && p.type === 'p' && p.color === x.move.color; });
    return has ? null : 'aucun de tes pions en d4, e4, d5 ou e5';
  } },
  { id: 'F9', fam: 'F', nom: 'roi « exposé au milieu de l\'échiquier » hors des colonnes c à f', f: (x) => {
    const m = x.vtext.match(/sacrifice (\S+), ton roi doit reprendre et se retrouve exposé au milieu/);
    if (!m) return null;
    const sq = enSan(m[1]).match(/([a-h][1-8])/);
    return sq && !'cdef'.includes(sq[1][0]) ? `roi en ${sq[1]}` : sq && 'cf'.includes(sq[1][0]) ? `roi en ${sq[1]} (colonne de bord du centre)` : null;
  } },

  // ---------- I : incohérences ----------
  { id: 'I1', fam: 'I', nom: 'message bref rassurant alors que le coup permet un mat forcé', f: (x) => {
    if (!x.v || !x.v.quiet) return null;
    const k = matedIn(x.v);
    if (k == null || mateAgainst(x.pre.score)) return null;
    return `« ${x.v.text} » mais mat en ${k}`;
  } },
  { id: 'I2', fam: 'I', nom: '« nettement mieux » pour une perte minime', f: (x) => (x.v && /nettement mieux/.test(x.v.text) && x.v.loss < 1.5 ? `perte ${x.v.loss.toFixed(1)}` : null) },
  { id: 'I3', fam: 'I', nom: 'félicitations sur un coup qui perd', f: (x) => (x.v && PRAISE.test(x.v.text) && (x.v.loss >= 5 || ['inaccuracy', 'mistake', 'blunder'].includes(x.v.cls)) ? `classe ${x.v.cls}, perte ${x.v.loss.toFixed(1)}` : null) },
  { id: 'I4', fam: 'I', nom: 'menace annoncée, exécutée, et non rappelée dans le verdict', f: (x) => {
    if (!x.threat || !x.threat.uci || !x.v || x.v.loss < 10 || !x.post) return null;
    if (x.post.best !== x.threat.uci) return null;
    const san = x.threat.text.match(/Il menace (\S+)/);
    if (san && x.vtext.includes(san[1].replace(/[^\w=#+]/g, ''))) return null;
    if (/menace|prévenu|averti/.test(x.vtext)) return null;
    return `menace « ${x.threat.text} » jouée par l'adversaire`;
  } },
  { id: 'I5', fam: 'I', nom: 'occasion annoncée puis manquée, sans retour dans le verdict', f: (x) => {
    if (!x.occasion || !x.v || x.v.loss < 10) return null;
    return /pouvais|avais|occasion|manqu|venait de se tromper/.test(x.vtext) ? null : `« ${x.v.text.slice(0, 80)} »`;
  } },
  { id: 'I6', fam: 'I', nom: 'occasion annoncée, mais l\'indice dit « pas de règle simple »', f: (x) => (x.occasion && x.hint && /Pas de règle simple/.test(x.hint[0]) ? 'indice vague' : null) },
  { id: 'I7', fam: 'I', nom: 'indice qui « prépare la suite » alors que le mat est inévitable', f: (x) => (mateAgainst(x.pre.score) && x.hint && /Pas de règle simple|prépare la suite|espace au centre|Développe|participer/.test(x.hint.join(' ')) ? `mat en ${-x.pre.score.mate}` : null) },
  { id: 'I8', fam: 'I', nom: '« Tu avais un mat… À toi de le trouver ! » après le coup', f: (x) => (/À toi de le trouver/.test(x.vtext) ? 'le coup est déjà joué' : null) },
  // (Une pièce entière ou un mat qui tombent justifient l'étiquette, même dans une position décidée.)
  { id: 'I9', fam: 'I', nom: 'erreur ou gaffe annoncée pour une perte minime, sans pièce ni mat en jeu', f: (x) => (x.v && ['mistake', 'blunder'].includes(x.v.cls) && x.v.loss < 3 && !(x.v.label)
    && !/(cavalier|fou|tour|dame)\b|mat en/.test(x.vtext) ? `${x.v.cls}, perte ${x.v.loss.toFixed(1)}, éval ${x.evalBefore}` : null) },
  { id: 'I10', fam: 'I', nom: 'nombre de coups du mat différent entre menace et verdict', f: (x) => {
    const a = x.threat && x.threat.text.match(/mat en (\d+)/);
    const b = x.vtext.match(/permet un mat en (\d+), qui commence par (\S+)/);
    if (!a || !b) return null;
    const first = x.threat.text.match(/Il menace (\S+)/);
    return first && b[2].startsWith(first[1].replace(/[,.]$/, '')) && a[1] !== b[1] ? `menace : mat en ${a[1]}, verdict : mat en ${b[1]}` : null;
  } },

  // ---------- E : explications ----------
  { id: 'E1', fam: 'E', nom: 'grosse perte (≥ 10) expliquée seulement par des phrases génériques', f: (x) => {
    if (!x.v || x.v.loss < 10) return null;
    const s = sentences(explanation(x.v.full));
    return s.every((l) => GENERIC.some((re) => re.test(l))) ? `« ${s.join(' ').slice(0, 110)} »` : null;
  } },
  { id: 'E2', fam: 'E', nom: 'perte de matériel sous-estimée (« gagne ton pion » pour plusieurs points)', f: (x) => {
    if (!x.v || !['mistake', 'blunder'].includes(x.v.cls) || !x.post) return null;
    const m = x.vtext.match(/(?:gagne|gagner|prendre|prend|perds) (?:ton|ta) (pion|cavalier|fou|tour|dame)/);
    if (!m || /ce n'est pas tout/.test(x.vtext)) return null;
    const a = capped(x.pre.score);
    const b = capped(x.v.playedScore);
    if (Math.abs(a) >= 1500 || Math.abs(b) >= 1500 || x.v.playedScore.mate != null) return null;
    const lossPawns = (a - b) / 100;
    return lossPawns >= VALUE[NAME[m[1]]] + 3 ? `« ${m[0]} » pour ${lossPawns.toFixed(1)} pions perdus` : null;
  } },
  { id: 'E3', fam: 'E', nom: 'principe d\'ouverture alors que le roi était en échec', f: (x) => (new Chess(x.move.before).inCheck() && /case de départ|développ|Sortir la dame|priorités|chaque pièce sortie|pion au bord/.test(x.vtext) ? 'coup forcé par l\'échec' : null) },
  { id: 'E4', fam: 'E', nom: 'conseil d\'ouverture hors de l\'ouverture (coup 16+ ou finale)', f: (x) => {
    const late = x.ply >= 30 || isEndgame(new Chess(x.move.before));
    if (!late) return null;
    const out = [];
    if (/ouverture|case de départ|Développe tes pièces|espace au centre/.test(x.vtext)) out.push('verdict');
    if (x.hint && /ouverture|Développe tes pièces|espace au centre|case de départ/.test(x.hint.join(' '))) out.push('indice');
    return out.length ? `${out.join(' et ')} au coup ${Math.floor(x.ply / 2) + 1}` : null;
  } },
  { id: 'E5', fam: 'E', nom: 'rappel de principe d\'ouverture aux niveaux club et plus (discutable : l\'indice décrit le coup)', f: (x) => (x.L.elo >= 1400 && x.hint && /Développe tes pièces|espace au centre/.test(x.hint[0]) ? 'indice' : null) },
  { id: 'E6', fam: 'E', nom: 'indice « pas de règle simple »', f: (x) => (x.hint && /Pas de règle simple/.test(x.hint[0]) ? 'indice vague' : null) },

  // ---------- L : lisibilité aux niveaux débutant (explain 'simple') et novice ('medium') ----------
  { id: 'L1', fam: 'L', nom: 'débutant : phrase de plus de 22 mots', f: (x) => {
    if (!x.v || x.v.explain !== 'simple') return null;
    const long = sentences(explanation(x.v.text)).find((p) => p.split(/\s+/).length > 22);
    return long ? `« ${long.slice(0, 70)}… »` : null;
  } },
  { id: 'L2', fam: 'L', nom: 'débutant : notation dans l\'explication (plus d\'un coup ou d\'une case écrits)', f: (x) => {
    if (!x.v || x.v.explain !== 'simple') return null;
    const n = (explanation(x.v.text).match(NOTATION) || []).length;
    return n > 1 ? `${n} coups ou cases` : null;
  } },
  { id: 'L3', fam: 'L', nom: 'débutant : jargon (clouage, enfilade, découverte, pion passé…)', f: (x) => {
    if (!x.v || x.v.explain !== 'simple') return null;
    const m = explanation(x.v.text).match(JARGON);
    return m ? m[0] : null;
  } },
  { id: 'L4', fam: 'L', nom: 'débutant ou novice : cause expliquée au-delà de l\'horizon du niveau', f: (x) => {
    if (!x.v || !['simple', 'medium'].includes(x.v.explain)) return null;
    const limit = x.v.explain === 'simple' ? 0 : 2;
    return x.v.horizon != null && x.v.horizon > limit && /Dans la suite/.test(x.v.text) ? `horizon ${x.v.horizon}` : null;
  } },
  { id: 'L5', fam: 'L', nom: 'débutant : indice avec des chiffres ou un coup lointain écrit', f: (x) => {
    if (!x.hint || x.L.explain !== 'simple') return null;
    return /\d+ (cases|coups possibles)|pour préparer/.test(x.hint.join(' ')) ? 'indice' : null;
  } },
];
// Coups (Cxe5, O-O, e4) et cases (en f7) écrits en notation.
const NOTATION = /\b(?:[CFTDR]?[a-h]?[1-8]?x?[a-h][1-8](?:=[CFTD])?[+#]?|O-O(?:-O)?)(?![\w])/g;
const JARGON = /clou|enfilade|à la découverte|pion passé|isolé|colonne|cases accessibles|coups possibles|levier|chaîne de pions|ouvrir des lignes/i;

// Répétitions sur une partie : messages[] = textes affichés après chaque coup de l'élève (dans l'ordre).
export function repeats(messages) {
  const first = messages.map((m) => (m ? sentences(m)[0] || '' : ''));
  let same = 0;
  let runs = 0;
  let run = 1;
  for (let i = 1; i < first.length; i++) {
    if (first[i] && first[i] === first[i - 1]) { same++; run++; } else { if (run >= 4) runs++; run = 1; }
  }
  if (run >= 4) runs++;
  return { same, runs, distinct: new Set(first.filter(Boolean)).size, total: first.filter(Boolean).length };
}
