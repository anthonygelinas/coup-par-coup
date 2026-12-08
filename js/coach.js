// Logique du coach : classement d'un coup et explication (en français, traduite par t en anglais).
// Fonctions pures (aucun accès au DOM) pour pouvoir les tester hors navigateur.
import { Chess } from '../vendor/chess.js';
import { t, lang, grammar } from './lang.js';
import { critiques, merits, phaseTip, enPrise, forkTargets, nameTargets, pins, trapped, matePattern, mateThreat, isEndgame, skewer, discovery, newPin, openedFile, capturedSquare, attackersOf, quickMate, pawnOnly, safeOn } from './principles.js';

// Nom de chaque pièce et ses petits mots, dans la langue de l'interface (js/i18n/<langue>-grammar.js),
// avec sa valeur en pions.
const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const PIECES = Object.fromEntries(Object.entries(grammar.pieces).map(([type, p]) => [type, { ...p, value: VALUES[type] }]));
export const pieceInfo = (type) => PIECES[type];

// Notation affichée : lettres de la langue (R D T F C en français, K Q R B N en anglais).
export const frSan = (san) => san.replace(/[KQRBN]/g, (c) => grammar.letters[c]);

// Probabilité de gain (en %) à partir d'une évaluation en centipions.
export function winPct(cp) {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

// Précision d'un coup, de 0 à 100, selon les chances de gain qu'il a coûtées (formule de Lichess).
export function moveAccuracy(loss) {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, loss)) - 3.1669));
}

// Précision d'une partie : entre la moyenne ordinaire et la moyenne harmonique des précisions de chaque coup,
// comme chez Lichess (sans sa pondération par phase de la partie). La moyenne harmonique fait peser les gaffes :
// une partie propre avec deux grosses fautes ne ressort pas à 95.
export function gameAccuracy(losses) {
  if (!losses.length) return null;
  const acc = losses.map(moveAccuracy);
  const mean = acc.reduce((a, b) => a + b, 0) / acc.length;
  const harmonic = acc.length / acc.reduce((a, b) => a + 1 / Math.max(b, 1), 0);
  return (mean + harmonic) / 2;
}

export function scoreToCp(score) {
  if (score.mate != null) {
    return score.mate > 0 ? 100000 - score.mate * 100 : -100000 - score.mate * 100;
  }
  return score.cp;
}

export const negate = (score) => (score.mate != null ? { mate: -score.mate } : { cp: -score.cp });

// Évaluation lisible, du point de vue du joueur.
export function fmtScore(score) {
  if (score.mate != null) {
    return score.mate > 0 ? t`mat en ${score.mate} pour toi` : t`mat en ${-score.mate} contre toi`;
  }
  const v = score.cp / 100;
  // Virgule décimale en français, point en anglais.
  return (v > 0 ? '+' : '') + v.toFixed(1).replace('.', grammar.decimal);
}

export function uciToMove(uci) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] };
}

function material(chess, color) {
  let total = 0;
  for (const row of chess.board()) {
    for (const p of row) if (p && p.color === color) total += PIECES[p.type].value;
  }
  return total;
}

// Joue une suite de coups UCI et renvoie la notation, les coups et la position finale.
export function playLine(fen, uciMoves, max = 6) {
  const chess = new Chess(fen);
  const moves = [];
  let text = '';
  for (const uci of uciMoves.slice(0, max)) {
    const num = chess.moveNumber();
    const white = chess.turn() === 'w';
    let m;
    try { m = chess.move(uciToMove(uci)); } catch { break; }
    if (!m) break;
    if (white) text += `${num}. `;
    else if (!moves.length) text += `${num}... `;
    text += frSan(m.san) + ' ';
    moves.push(m);
  }
  return { chess, moves, text: text.trim() };
}

function listPieces(types, mine) {
  const parts = [];
  for (const type of 'qrbnp') {
    const n = types.filter((x) => x === type).length;
    if (!n) continue;
    const p = PIECES[type];
    if (n > 1) parts.push(t`${n} ${p.plural}`);
    else parts.push(t`${mine ? p.poss : p.un} ${p.name}`);
  }
  return parts.length > 1 ? parts.slice(0, -1).join(t`, `) + t` et ` + parts[parts.length - 1] : parts[0];
}

// Bilan d'une suite de coups, du point de vue du joueur.
const sumValues = (types) => types.reduce((sum, x) => sum + PIECES[x].value, 0);

// Variation de matériel (pour le joueur) au bout d'une suite de coups. Si la suite s'arrête sur une
// prise et que la pièce qui vient de prendre peut être reprise, on compte cette reprise : la suite
// du moteur est simplement coupée au milieu d'un échange.
export function quietDelta(fen, moves, player) {
  const opp = player === 'w' ? 'b' : 'w';
  const chess = new Chess(fen);
  const before = material(chess, player) - material(chess, opp);
  let last = null;
  for (const m of moves) last = chess.move(m.san);
  let delta = material(chess, player) - material(chess, opp) - before;
  if (last && last.captured) {
    const taker = chess.get(last.to);
    const guarded = chess.attackers(last.to, last.color).length > 0;
    // Un roi ne reprend que si la pièce n'est pas défendue.
    const att = chess.attackers(last.to, chess.turn()).filter((sq) => !(guarded && chess.get(sq).type === 'k'));
    if (taker && taker.type !== 'k' && att.length
      && (!guarded || Math.min(...att.map((sq) => PIECES[chess.get(sq).type].value)) <= PIECES[taker.type].value)) {
      delta += (last.color === player ? -1 : 1) * PIECES[taker.type].value;
    }
  }
  return delta;
}

// « ne prends que » + « un pion » → « ne prends qu'un pion ». En anglais, « only » est déjà dans la phrase.
const que = (what) => (lang !== 'fr' ? what : /^une? /.test(what) ? `qu'${what}` : `que ${what}`);

// Retire les échanges égaux (dame contre dame, fou contre cavalier) pour ne garder que le solde.
function settle(lost, won) {
  const a = [...lost];
  const b = [...won];
  for (let i = a.length - 1; i >= 0; i--) {
    const j = b.findIndex((x) => PIECES[x].value === PIECES[a[i]].value);
    if (j >= 0) { a.splice(i, 1); b.splice(j, 1); }
  }
  return [a, b];
}

// Le pion pris faisait-il partie de l'abri du roi adverse ?
function shelterPawn(fen, m) {
  if (!m || m.captured !== 'p' || m.flags.includes('e')) return false;
  const chess = new Chess(fen);
  if (chess.moveNumber() > 30) return false;
  for (const row of chess.board()) {
    for (const p of row) {
      if (p && p.type === 'k' && p.color !== m.color) {
        return Math.abs(p.square.charCodeAt(0) - m.to.charCodeAt(0)) <= 1 && Math.abs(+p.square[1] - +m.to[1]) <= 1
          && 'fgh abc'.includes(p.square[0]);
      }
    }
  }
  return false;
}

// kind : 'bad' (suite après le coup joué) ou 'best' (suite du meilleur coup).
// prev : dernier coup adverse ; s'il a pris une pièce que le meilleur coup reprend, elle entre dans le compte.
function lineSummary(fen, uciMoves, player, kind, fallback, prev = null, unavenged = null) {
  const { chess, moves } = playLine(fen, uciMoves, uciMoves.length);
  if (chess.isCheckmate()) {
    return chess.turn() === player ? t`Résultat : tu es mat.` : t`Résultat : échec et mat en ta faveur.`;
  }
  if (chess.isStalemate()) return t`Résultat : pat, la partie est nulle.`;
  let lost = moves.filter((m) => m.captured && m.color !== player).map((m) => m.captured);
  let won = moves.filter((m) => m.captured && m.color === player).map((m) => m.captured);
  if (prev && prev.captured && moves[0] && moves[0].captured && moves[0].to === prev.to) lost.push(prev.captured);
  // Pièce que l'adversaire vient de prendre et que le coup joué ne reprend pas.
  if (unavenged) lost.push(unavenged);
  // Le matériel n'est mentionné que s'il fait pencher la balance ; un échange égal ne dit rien.
  const net = sumValues(won) - sumValues(lost);
  [lost, won] = settle(lost, won);
  if (kind === 'bad' && net < 0 && lost.length) {
    return t`Bilan : tu perds ${listPieces(lost, true)}${won.length ? t` et tu ne prends ${que(listPieces(won, false))}` : ''}.`;
  }
  if (kind === 'best' && net > 0 && won.length) {
    const open = shelterPawn(fen, moves[0]) ? t` Et le roi adverse perd un pion de son abri.` : '';
    return t`Bilan : tu gagnes ${listPieces(won, false)}${lost.length ? t` en ne donnant ${que(listPieces(lost, true))}` : ''}.${open}`;
  }
  return fallback;
}

// Nombre de coups à montrer : au moins n, en allant au bout d'une série de prises
// pour ne pas couper un échange en plein milieu.
function cutLine(fen, uciMoves, n) {
  const { moves } = playLine(fen, uciMoves, 12);
  let count = Math.min(n, moves.length);
  // On ne s'arrête ni au milieu d'un échange, ni sur un échec : la réponse fait partie de l'idée.
  while (count < moves.length && count < n + 6 && (moves[count].captured || (count > 0 && moves[count - 1].san.includes('+')))) count++;
  return count;
}

const LABELS = {
  best: t`Meilleur coup`,
  ok: t`Coup jouable`,
  good: t`Bon coup`,
  inaccuracy: t`Imprécision`,
  mistake: t`Erreur`,
  blunder: t`Gaffe`,
};
export const classLabel = (cls) => LABELS[cls];

// Ce que vaut une évaluation, en mots, du point de vue du joueur.
export function evalWord(score) {
  if (score.mate != null) return score.mate > 0 ? [t`Mat pour toi`, 'pos'] : [t`Mat contre toi`, 'neg'];
  const cp = score.cp;
  if (cp >= 300) return [t`Position gagnante`, 'pos'];
  if (cp >= 100) return [t`Net avantage`, 'pos'];
  if (cp >= 30) return [t`Léger avantage`, 'pos'];
  if (cp > -30) return [t`Égalité`, 'eq'];
  if (cp > -100) return [t`Léger désavantage`, 'neg'];
  if (cp > -300) return [t`Net désavantage`, 'neg'];
  return [t`Position perdante`, 'neg'];
}

// En dessous de cette évaluation (en centipions), la position est considérée comme perdue.
const LOST = -600;

const PRAISE = [
  t`Excellent, c'est le meilleur coup.`,
  t`Parfait : exactement ce que j'aurais joué.`,
  t`Très bien vu, c'est le coup le plus fort.`,
  t`Bien joué, rien de mieux dans cette position.`,
];

// Félicitations pour un bon coup qui suit un principe (mode débutant), et le principe rappelé en une phrase.
const BRAVO = [t`Bravo !`, t`Bien joué !`, t`Bon réflexe !`];
const PRINCIPLE = {
  develop: t`Sortir ses pièces, c'est la priorité de l'ouverture.`,
  center: t`Contrôler le centre, c'est le premier principe de l'ouverture.`,
  support: t`Un centre solide donne de la place à toutes tes pièces.`,
  castle: t`Roquer tôt, c'est mettre son roi en sécurité.`,
  dodge: t`Une pièce attaquée, ça se met à l'abri ou ça se défend.`,
  file: t`Les tours aiment les colonnes ouvertes.`,
};

const CAP = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const E = (P) => P.e;

// Explication d'un coup qui permet un mat forcé.
// flags.tactic : mis à vrai quand la phrase décrit le coup adverse (« Ton coup permet… »).
function mateReason({ move, pre, post, flags, prev = null }) {
  const n = post.score.mate;
  const line = playLine(move.after, post.pv, 2 * n - 1);
  const first = line.moves[0];
  if (flags) flags.tactic = true;
  if (!first) return t`Ton coup permet un mat en ${n}.`;
  const fs = `<b>${frSan(first.san)}</b>`;
  let text = n === 1 ? t`Ton coup permet un mat en 1 : ${fs}.` : t`Ton coup permet un mat en ${n}, qui commence par ${fs}.`;
  const retake = prev && prev.captured && prev.to === move.to;
  if (move.captured && PIECES[move.captured].value >= 3 && !(pre.score.mate < 0) && !retake) {
    const c = PIECES[move.captured];
    text = n === 1
      ? t`Attention aux cadeaux : en prenant ${c.art} ${c.name}, tu permets un mat en 1 : ${fs}.`
      : t`Attention aux cadeaux : en prenant ${c.art} ${c.name}, tu permets un mat en ${n}, qui commence par ${fs}.`;
    if (flags) flags.tactic = false;
  }
  const pattern = line.chess.isCheckmate() ? matePattern(line.chess, line.moves[line.moves.length - 1]) : '';
  if (pattern === 'couloir') text += t` C'est le mat du couloir : ton roi est enfermé derrière ses propres pions. Pense à lui donner une case de fuite.`;
  if (pattern === 'berger') text += t` C'est le mat du berger : la dame, soutenue par une autre pièce, prend le pion f, le point faible du début de partie.`;
  return text;
}

// Première pièce que l'adversaire gagne dans la suite : une prise que le joueur ne compense pas
// en reprenant aussitôt une pièce d'au moins la même valeur.
function firstLoss(moves, player) {
  return moves.find((m, i) => {
    if (!m.captured || m.color === player) return false;
    const next = moves[i + 1];
    const last = moves[i - 1];
    // Ni une reprise (le joueur venait de prendre sur cette case), ni une prise aussitôt compensée.
    if (last && last.captured && last.to === m.to && PIECES[last.captured].value >= PIECES[m.captured].value) return false;
    return !(next && next.captured && PIECES[next.captured].value >= PIECES[m.captured].value);
  }) || null;
}

// Coup tactique de l'adversaire (reply) : fourchette, attaque à la découverte ou enfilade ; avec pin = true,
// aussi un clouage. afterMove : position avant ce coup ; afterReply : position après.
function replyTactic(afterMove, afterReply, reply, pin = false) {
  const rs = `<b>${frSan(reply.san)}</b>`;
  const R = PIECES[reply.piece];
  const player = reply.color === 'w' ? 'b' : 'w';
  const took = reply.captured ? PIECES[reply.captured].value : 0;
  // Échec à la découverte : pendant que le joueur pare l'échec, la pièce qui a bougé se sert.
  const kingSq = afterReply.board().flat().find((p) => p && p.type === 'k' && p.color === player).square;
  if (afterReply.inCheck() && attackersOf(afterReply, kingSq, reply.color).some((sq) => sq !== reply.to)) {
    const prey = afterReply.board().flat()
      .filter((p) => p && p.color === player && p.type !== 'k' && PIECES[p.type].value > Math.max(took, 1)
        && afterReply.attackers(p.square, reply.color).includes(reply.to)
        && (PIECES[p.type].value > PIECES[reply.piece].value || enPrise(afterReply, p)))
      .sort((a, b) => PIECES[b.type].value - PIECES[a.type].value)[0];
    if (prey) {
      replyTactic.kind = 'discovery';
      return t`Ton coup permet ${rs}, un échec à la découverte : pendant que tu pares l'échec, ${R.art} ${R.name} prend ${nameTargets([prey], true)}.`;
    }
  }
  // Un coup qui prend déjà autant que ce qu'il menace est une prise, pas un motif.
  const worth = (list) => Math.max(0, ...list.filter((p) => p.type !== 'k').map((p) => PIECES[p.type].value));
  const fork = forkTargets(afterReply, reply.to);
  replyTactic.kind = 'fork';
  if (fork.length && took < worth(fork)) {
    return t`Ton coup permet ${rs}, une fourchette : ${R.art} ${R.name} attaque à la fois ${nameTargets(fork, true)}.`;
  }
  const disc = discovery(afterMove, afterReply, reply);
  if (disc && took < PIECES[disc.target.type].value) {
    replyTactic.kind = 'discovery';
    const B = PIECES[disc.byType];
    return t`Ton coup permet ${rs}, une attaque à la découverte : en bougeant, ${R.art} ${R.name} dégage ${B.art} ${B.name}, qui attaque ${nameTargets([disc.target], true)}.`;
  }
  const sk = took >= 3 ? null : skewer(afterReply, reply.to);
  if (sk) {
    replyTactic.kind = 'skewer';
    return t`Ton coup permet ${rs}, une enfilade : ${nameTargets([sk.front], true)} doit s'écarter, et ${nameTargets([sk.back], true)} juste derrière est à prendre.`;
  }
  const pinned = pin ? newPin(afterMove, afterReply, reply) : null;
  if (pinned) {
    replyTactic.kind = 'pin';
    const X = PIECES[pinned.type];
    const behind = pinned.behind === 'k' ? t`ton roi` : t`ta dame`;
    return t`Ton coup permet ${rs}, un clouage : ${X.poss} ${X.name} en ${pinned.square} ne peut plus bouger sans exposer ${behind}.`;
  }
  return null;
}

// L'idée qui compte le plus dans un coup : parer un mat ou faire une fourchette d'abord, puis la prise.
function mainMerit(list, m) {
  // Une prise qui rapporte au moins autant que la fourchette qu'elle crée : c'est la prise qui compte.
  const fork = list.find((x) => x.kind === 'fork');
  const take = m.captured && list.find((x) => x.kind === 'capture');
  if (fork && take && PIECES[m.captured].value >= fork.stake && !list.some((x) => x.kind === 'parry')) return take;
  // Une fourchette avec échec qui gagne gros dit mieux pourquoi ce coup que « tu pares le mat ».
  if (fork && fork.stake >= 5 && m.san.includes('+')) return fork;
  return list.find((x) => ['parry', 'promote', 'fork', 'discovery', 'skewer'].includes(x.kind))
    || (m.captured && list.find((x) => x.kind === 'capture')) || list[0];
}

// Pièce du joueur qui se fait enfermer dans la suite (et qui ne l'était pas avant son coup).
function trapInLine(fenBefore, move, line, player) {
  const already = new Set(trapped(new Chess(fenBefore), player).map((p) => p.square));
  const c = new Chess(move.after);
  const now = new Chess(move.after);
  const sameAt = (pos, p) => { const x = pos.get(p.square); return !!x && x.type === p.type && x.color === p.color; };
  for (const m of line.slice(0, 5)) {
    c.move(m.san);
    if (m.color === player) continue;
    const stuck = trapped(c, player).find((p) => !already.has(p.square) && attackersOf(c, p.square, m.color).includes(m.to)
      && sameAt(now, p));
    if (stuck) {
      const p = PIECES[stuck.type];
      return t`Dans cette suite, ${p.poss} ${p.name} en ${stuck.square} se fait enfermer : après <b>${frSan(m.san)}</b>, ${p.pron} n'a plus aucune case sûre.`;
    }
  }
  return null;
}

// hide : ne pas nommer le meilleur coup (pour te laisser le chercher).
// flags : objet où reason note tactic = true quand l'explication est un coup tactique adverse
// (mat, fourchette, attaque imparable, pièce enfermée), pour que judge la reprenne dans le bilan.
// matOk : le décompte de matériel des deux suites est confirmé par l'évaluation du moteur (une suite coupée
//   en pleine combinaison donne un décompte faux) ; dogma : rappels de principe pour qui apprend.
function reason({ move, pre, post, bestMove, bestSan, bestLine, playedLine, fenBefore, hide, prev, severe, toDraw, toLoss = false, flags = {}, matOk = true, dogma = true, stillWinning = false, lostNow = false }) {
  const tactic = (text) => { flags.tactic = true; return text; };
  const BETTER = t`Il y avait un bien meilleur coup dans cette position.`;
  const MATERIAL = t`Tu pouvais gagner du matériel dans cette position.`;
  const player = move.color;
  const line = playedLine ? playedLine.moves : [];
  const dBest = matOk ? quietDelta(fenBefore, bestLine.moves, player) : 0;
  const dPlayed = matOk ? quietDelta(fenBefore, [move, ...line], player) : 0;
  const reply = line[0];
  const underPromo = !!move.promotion && move.promotion !== 'q';

  flags.theme = 'mate';
  // (Une nulle qui devient perdante avec un mat lointain : c'est la nulle perdue qu'il faut expliquer, pas le mat en 15.)
  if (post && post.score.mate > 0 && !(toLoss && post.score.mate > 5)) return mateReason({ move, pre, post, flags, prev });
  // Un mat lointain ne se « trouve » pas : au-delà de quelques coups, on explique le coup comme les autres.
  if (pre.score.mate > 0 && pre.score.mate <= 5 && !underPromo) {
    const missed = hide
      ? t`Tu avais un mat en ${pre.score.mate}. À toi de le trouver !`
      : t`Tu avais un mat en ${pre.score.mate} en commençant par <b>${bestSan}</b>.`;
    // Et en plus la pièce jouée est donnée : il faut le dire aussi.
    if (reply && reply.captured && reply.to === move.to && PIECES[reply.captured].value >= 3
      && !(line[1] && line[1].captured && line[1].to === reply.to)) {
      const p = PIECES[reply.captured];
      return `${missed} ${t`La pièce que tu viens de jouer n'est pas en sécurité : l'adversaire peut prendre ${p.poss} ${p.name} avec ${`<b>${frSan(reply.san)}</b>`}.`}`;
    }
    return missed;
  }

  flags.theme = null;

  // Sous-promotion : il fallait faire dame, ou la dame aurait été plus simple.
  if (underPromo) {
    const p = PIECES[move.promotion];
    if (bestMove.promotion === 'q' && bestMove.from === move.from && bestMove.to === move.to) {
      if (hide) flags.tactic = true;
      return hide
        ? t`Tu as choisi ${p.un} ${p.name} pour ta promotion : regarde s'il n'y avait pas mieux.`
        : t`Tu as promu en ${p.name} : ici, il fallait faire dame avec <b>${bestSan}</b>, la pièce la plus forte.`;
    }
    if (stillWinning) return underPromoText(fenBefore, move);
  }
  // Dame choisie alors qu'il fallait une autre pièce (un cavalier qui donne échec, une tour qui évite le pat).
  if (move.promotion === 'q' && bestMove.promotion && bestMove.promotion !== 'q' && bestMove.from === move.from && bestMove.to === move.to) {
    if (hide) { flags.tactic = true; return t`Tu as fait dame : regarde si une autre pièce n'était pas plus forte ici.`; }
    return t`Tu as fait dame, mais ici il fallait promouvoir en ${PIECES[bestMove.promotion].name} avec <b>${bestSan}</b>.`;
  }

  // La pièce jouée est simplement donnée : c'est le sujet, même si le meilleur coup gagnait davantage.
  const gaveAway = reply && reply.captured && reply.to === move.to && PIECES[reply.captured].value >= 3
    && !(line[1] && line[1].captured && line[1].to === reply.to);
  // Le meilleur coup gagnait nettement plus que ce que la suite jouée fait perdre : c'est lui le sujet.
  const missedMore = dBest >= 2 && dBest > -dPlayed && !gaveAway;
  // Gain envolé sans pièce donnée : le sujet est la nulle, pas le pion qui tombe en chemin.
  const quietDraw = (toDraw || toLoss) && !gaveAway;
  // Échange égal : la pièce prise est aussitôt reprise sur la même case. Le dégât est ailleurs dans la suite.
  const evenTrade = reply && reply.captured && line[1] && line[1].captured && line[1].to === reply.to
    && PIECES[line[1].captured].value >= PIECES[reply.captured].value;
  const looksGuarded = (p, sq, rs) => t`${CAP(p.poss)} ${p.name} en ${sq} a l'air défendu${E(p)}, mais l'adversaire peut quand même le prendre avec ${rs} : regarde la suite.`
    .replace('le prendre', p.poss === 'ta' ? 'la prendre' : 'le prendre');

  // Coup tactique adverse : le matériel tombe parfois trop tard pour être compté.
  if (reply && severe && !missedMore && !(reply.captured && reply.to === move.to)) {
    const found = replyTactic(new Chess(move.after), new Chess(reply.after), reply);
    if (found) { flags.theme = replyTactic.kind; return tactic(found); }
  }

  // 1. La suite jouée coûte du matériel : on cherche le coup adverse qui punit.
  if (reply && dPlayed <= -1 && dPlayed - dBest <= -1 && !missedMore && !quietDraw) {
    flags.theme = 'hanging';
    const rs = `<b>${frSan(reply.san)}</b>`;
    const R = PIECES[reply.piece];
    const afterMove = new Chess(move.after);
    const afterReply = new Chess(reply.after);
    if (reply.captured && !evenTrade && (reply.to === move.to || reply.flags.includes('e'))) {
      const p = PIECES[reply.captured];
      const opened = openedFile(move, reply);
      if (opened) return opened;
      // Piège : la prise adverse offre une pièce plus chère, que l'adversaire regagne ensuite.
      const bait = line[1];
      if (bait && bait.captured && PIECES[bait.captured].value > PIECES[reply.captured].value) {
        const q = PIECES[bait.captured];
        flags.theme = 'trap';
        return tactic(t`C'est un piège : après ${rs}, tu peux prendre ${q.art} ${q.name}, mais l'adversaire regagne tout dans la suite et garde du matériel en plus.`);
      }
      // La pièce est défendue, et pourtant l'adversaire la prend : la reprise coûterait plus cher.
      if (reply.to === move.to && !enPrise(afterMove, { square: move.to, type: reply.captured, color: player })) return looksGuarded(p, move.to, rs);
      // Le moteur y voit une compensation : c'est un sacrifice, pas un oubli.
      if (!severe) return t`Avec ce coup, tu donnes ${p.poss} ${p.name} (${rs}) : c'est un sacrifice, et la compensation est un peu juste.`;
      if (reply.captured === 'p') return t`Le pion que tu viens de jouer n'est pas défendu : l'adversaire peut le prendre avec ${rs}.`;
      return t`La pièce que tu viens de jouer n'est pas en sécurité : l'adversaire peut prendre ${p.poss} ${p.name} avec ${rs}.`;
    }
    const found = replyTactic(afterMove, afterReply, reply, true);
    if (found) { flags.theme = replyTactic.kind; return tactic(found); }
    if (reply.captured && !evenTrade) {
      const p = PIECES[reply.captured];
      const victim = { square: reply.to, type: reply.captured, color: player };
      const pin = pins(afterMove, player).find((x) => x.square === reply.to);
      if (pin) {
        const B = PIECES[pin.byType];
        flags.theme = 'pin';
        return t`${CAP(p.poss)} ${p.name} en ${reply.to} est cloué${E(p)} par ${B.art} ${B.name} en ${pin.by} : l'adversaire en profite avec ${rs}.`;
      }
      if (!enPrise(afterMove, victim)) return looksGuarded(p, reply.to, rs);
      const before = new Chess(fenBefore);
      const was = before.get(reply.to);
      if (was && was.color === player && was.type === reply.captured && enPrise(before, victim)) {
        return t`${CAP(p.poss)} ${p.name} en ${reply.to} était déjà attaqué${E(p)}, et ton coup ne règle pas le problème : l'adversaire peut jouer ${rs}.`;
      }
      return t`Ton coup laisse ${p.poss} ${p.name} en ${reply.to} en prise : l'adversaire peut jouer ${rs}.`;
    }
    // Réponse sans prise : une pièce qui se fait enfermer, ou une attaque qu'on ne peut pas parer.
    const hit = afterReply.board().flat().find((p) => p && p.color === player && p.type !== 'k' && p.type !== 'p'
      && enPrise(afterReply, p) && !enPrise(afterMove, p) && afterReply.attackers(p.square, reply.color).includes(reply.to));
    // Si la pièce attaquée peut s'enfuir, le vrai problème est ailleurs : une autre pièce se fait enfermer.
    const snare = trapInLine(fenBefore, move, line, player);
    if (snare) { flags.theme = 'trap'; return tactic(snare); }
    if (hit) {
      const p = PIECES[hit.type];
      return tactic(t`Ton coup permet ${rs}, qui attaque ${p.poss} ${p.name} en ${hit.square} : tu ne peux pas ${p.poss === 'ta' ? 'la' : 'le'} sauver sans perdre autre chose.`);
    }
  }

  // Le coup tactique vient parfois un coup plus tard, après une menace à laquelle il faut d'abord répondre.
  if (severe && !missedMore && !quietDraw && line[2] && line[2].color !== player && line[3]) {
    const found = replyTactic(new Chess(line[1].after), new Chess(line[2].after), line[2]);
    // Il doit rapporter : une pièce tombe aussitôt, ou la pièce qui a joué le coup finit par prendre.
    const far = playLine(move.after, post.pv, 12).moves;
    const pays = far.some((m, i) => i >= 3 && m.color !== player && m.captured && PIECES[m.captured].value >= 3
      && (i < 6 || m.from === line[2].to));
    // (Le coup doit déjà être jouable tel quel : « ton coup permet Cxe4+ » serait faux s'il ne donne échec que plus tard.)
    const now = new Chess(move.after).moves().includes(line[2].san);
    if (found && pays && now) { flags.theme = replyTactic.kind; flags.deep = 3; return tactic(found); }
  }

  flags.theme = null;

  // Une grosse pièce laissée en prise, que le décompte de la suite a pu masquer (l'adversaire la prend et
  // la suite se termine par des prises sans lendemain).
  if (severe && reply && reply.captured && reply.to !== move.to && PIECES[reply.captured].value >= 5
    && !(line[1] && line[1].captured && PIECES[line[1].captured].value >= PIECES[reply.captured].value)) {
    const p = PIECES[reply.captured];
    flags.theme = 'hanging';
    return t`Ton coup laisse ${p.poss} ${p.name} en ${reply.to} en prise : l'adversaire peut jouer ${`<b>${frSan(reply.san)}</b>`}.`;
  }

  // Deux pièces mineures contre une tour et un pion : l'échange a l'air égal, il ne l'est pas.
  if (!isEndgame(new Chess(fenBefore))) {
    const seq = [move, ...line.slice(0, 3)];
    const given = seq.filter((m) => m.captured && m.color !== player).map((m) => m.captured);
    const taken = seq.filter((m) => m.captured && m.color === player).map((m) => m.captured);
    if (given.length === 2 && given.every((x) => 'nb'.includes(x)) && taken.includes('r') && taken.every((x) => 'rp'.includes(x)) && taken.length <= 2) {
      return t`Tu donnes deux pièces mineures pour une tour${taken.length === 2 ? t` et un pion` : ''} : en milieu de partie, un fou et un cavalier valent plus.`;
    }
  }

  // Une pièce qui se fait enfermer : le matériel tombe parfois trop tard pour être compté.
  if ((severe && !missedMore) || (dPlayed <= -1 && dPlayed - dBest <= -1)) {
    const trap = trapInLine(fenBefore, move, line, player);
    if (trap) { flags.theme = 'trap'; return tactic(trap); }
  }

  // 2. Le meilleur coup gagnait du matériel, ou évitait d'en perdre.
  if (dBest - dPlayed >= 1 && !quietDraw) {
    flags.theme = 'missed';
    const recapture = prev && prev.captured && bestMove.captured && prev.to === bestMove.to;
    if (dBest >= 1 && !recapture) {
      const idea = merits({ fenBefore, bestMove, prev }).find((x) => ['promote', 'fork', 'discovery', 'skewer', 'pin'].includes(x.kind));
      if (idea) { if (idea.kind !== 'promote') flags.theme = idea.kind; return hide ? idea.hint : idea.text; }
      // Le pion file à dame : ce n'est pas un « gain de matériel » ordinaire.
      if (bestMove.piece === 'p' && !bestMove.captured && bestLine.moves.some((m) => m.color === player && m.promotion)) {
        return hide ? t`Un de tes pions pouvait filer vers la promotion.` : t`<b>${bestSan}</b> lançait ton pion vers la promotion : personne ne pouvait plus l'arrêter.`;
      }
      // (Une prise aussitôt reprise à valeur égale n'est pas le gain : c'est la suite qui rapporte.)
      const swap = bestMove.captured && bestLine.moves[1] && bestLine.moves[1].captured && bestLine.moves[1].to === bestMove.to
        && PIECES[bestMove.captured].value <= PIECES[bestMove.piece].value;
      if (bestMove.captured && !swap) {
        if (hide) return MATERIAL;
        const p = PIECES[bestMove.captured];
        const at = capturedSquare(bestMove);   // prise en passant : le pion pris n'est pas sur la case d'arrivée
        const free = !new Chess(fenBefore).attackers(at, player === 'w' ? 'b' : 'w').length;
        const open = shelterPawn(fenBefore, bestMove) ? t` Tu gagnais un pion et tu ouvrais le roi adverse.` : '';
        return free
          ? t`${CAP(p.art)} ${p.name} en ${at} n'était pas défendu${E(p)} : tu pouvais ${p.poss === 'ta' ? 'la' : 'le'} prendre avec <b>${bestSan}</b>.`
          : t`Tu pouvais capturer ${p.art} ${p.name} en ${at} avec <b>${bestSan}</b>.${open}`;
      }
      if (dBest >= 2) {
        if (hide) return MATERIAL;
        // Le gain est nommé quand il est net (« deux pions »), pour ne pas promettre plus qu'il n'y a.
        const mine = bestLine.moves.filter((m) => m.captured && m.color === player).map((m) => m.captured);
        const theirs = bestLine.moves.filter((m) => m.captured && m.color !== player).map((m) => m.captured);
        const [lost, won] = settle(theirs, mine);
        return !lost.length && won.length
          ? t`<b>${bestSan}</b> permettait de gagner ${listPieces(won, false)} dans la suite.`
          : t`<b>${bestSan}</b> permettait de gagner du matériel.`;
      }
    }
    if (recapture && !(move.captured && move.to === prev.to)) {
      const p = PIECES[bestMove.captured];
      return hide
        ? t`L'adversaire vient de te prendre une pièce : tu pouvais la reprendre.`
        : t`Il fallait reprendre ${p.art} ${p.name} en ${bestMove.to} avec <b>${bestSan}</b> : sans cela, l'échange te coûte du matériel.`;
    }
    if (dPlayed < 0) {
      flags.theme = 'hanging';
      const loss = firstLoss([move, ...line], player);
      if (loss) {
        const p = PIECES[loss.captured];
        const there = new Chess(move.after).get(loss.to);
        return there && there.color === player && there.type === loss.captured
          ? t`Dans la suite, l'adversaire gagne ${p.poss} ${p.name} en ${loss.to} avec <b>${frSan(loss.san)}</b>.`
          : t`Dans la suite, l'adversaire gagne ${p.poss} ${p.name} avec <b>${frSan(loss.san)}</b>.`;
      }
      // Après un échange égal, le dégât n'est pas matériel : les principes l'expliquent mieux (abri du roi, structure).
      if (!evenTrade) return t`Dans la suite qui en découle, tu perds du matériel.`;
    }
  }

  flags.theme = null;

  // Échange des dernières pièces qui mène à une finale de pions perdue.
  if (severe && lostNow && move.captured && reply && reply.captured && reply.to === move.to
    && pawnOnly(new Chess(reply.after)) && !pawnOnly(new Chess(fenBefore))) {
    flags.theme = 'endgame';
    return t`Cet échange mène à une finale de pions perdante : avant d'échanger les dernières pièces, vérifie la finale de pions qui suit.`;
  }

  // 3. Pas de perte de matériel nette : on explique par les grands principes.
  const crit = ownCritiques({ fenBefore, move, line, best: bestLine.moves, severe, toDraw, dogma }, bestMove);
  const same = move.captured && bestMove.captured && move.to === bestMove.to;
  const mer = ownMerits({ fenBefore, bestMove, prev }, move, dogma).filter((x) => !(same && x.kind === 'capture'));
  if (same && !mer.length && !hide) {
    return t`${crit[0] ? `${crit[0]} ` : ''}<b>${bestSan}</b> était la meilleure façon de reprendre.`;
  }
  const head = toDraw && !crit.length
    ? t`Ta position était gagnante, mais ce coup laisse échapper le gain : la partie devrait finir nulle.`
    : toLoss && !crit.length ? t`Ce coup perd la partie, alors que la nulle était à ta portée.` : crit[0];
  // « Ton roi doit participer » ne dit rien à celui qui vient justement de jouer son roi.
  const tip = tipFor(fenBefore, move, bestMove, dogma);
  if (hide) {
    return `${head || BETTER} ${mer[0] ? mer[0].hint : tip}`.trim();
  }
  const good = mer[0] ? mer[0].text
    : toDraw ? t`<b>${bestSan}</b> gardait le gain.`
      : toLoss ? t`<b>${bestSan}</b> tenait la nulle.`
        : t`<b>${bestSan}</b> était plus utile. ${tip}`.trim();
  return head ? `${head} ${good}` : good;
}

// Conseil général de la phase de jeu, sauf quand il tomberait à côté : l'élève vient de parer un échec, ou il
// vient justement de jouer son roi ou de pousser un pion en finale.
function tipFor(fenBefore, move, bestMove, dogma) {
  const before = new Chess(fenBefore);
  if (before.inCheck() || (isEndgame(before) && 'kp'.includes(move.piece))) return '';
  return phaseTip(fenBefore, bestMove, !dogma);
}

// Sacrifice correct : la pièce jouée peut être prise, et c'est voulu. Le dire, et montrer pourquoi.
// line : le coup joué puis la suite prévue, en UCI.
function sacrificeNote(fenBefore, move, line, maxLine) {
  const landed = new Chess(move.after);
  if (landed.isGameOver()) return null;
  const took = move.captured ? PIECES[move.captured].value : 0;
  // La pièce offerte : celle qui vient de jouer, sinon une autre pièce laissée en prise (le cavalier f3 du gambit Muzio).
  // (Quand l'adversaire doit d'abord parer un échec sans pouvoir prendre, rien n'est offert.)
  const takes = landed.moves({ verbose: true }).filter((m) => m.captured);
  const offered = (p) => PIECES[p.type].value >= 3 && PIECES[p.type].value > took && enPrise(landed, p) && takes.some((m) => m.to === p.square);
  const moved = { square: move.to, type: move.promotion || move.piece, color: move.color };
  const given = offered(moved) ? moved : landed.board().flat()
    .filter((p) => p && p.color === move.color && p.type !== 'k' && p.square !== move.to && offered(p))
    .sort((a, b) => PIECES[b.type].value - PIECES[a.type].value)[0];
  if (!given) return null;
  const g = PIECES[given.type];
  const n = cutLine(fenBefore, line, maxLine + 1);
  if (n < 2) return null;
  return `<p>${t`C'est un sacrifice : l'adversaire peut prendre ${g.poss} ${g.name}, mais la suite montre pourquoi c'est bon pour toi.`}</p>`
    + `<p class="line">${t`Suite prévue :`} ${playLine(fenBefore, line, n).text}</p>`;
}

// Sous-promotion dans une position qui reste gagnante : une dame était plus simple, sauf si elle faisait pat.
function underPromoText(fenBefore, move) {
  const p = PIECES[move.promotion];
  const alt = new Chess(fenBefore);
  alt.move({ from: move.from, to: move.to, promotion: 'q' });
  return alt.isStalemate()
    ? t`Bien vu : une dame aurait fait pat. Ta promotion en ${p.name} garde le gain.`
    : t`Tu as promu en ${p.name} : ta position reste gagnante, mais une dame aurait été plus forte et plus simple.`;
}

// Critiques du coup joué, sans celles que le coup recommandé mériterait lui aussi : une règle que le
// meilleur coup enfreint ne s'applique pas dans cette position.
function ownCritiques(args, bestMove) {
  const shared = new Set(critiques({ fenBefore: args.fenBefore, move: bestMove, soft: true, dogma: args.dogma }));
  return critiques(args).filter((c) => !shared.has(c));
}

// Mérites du meilleur coup, sans ceux que le coup joué obtient aussi (pièce mise à l'abri, mat paré).
function ownMerits(args, move, dogma = true) {
  const after = new Chess(move.after);
  return merits(args).filter((x) => {
    // « Chaque pièce sortie compte » est un rappel pour ceux qui apprennent.
    if (x.kind === 'develop' && !dogma) return false;
    if (x.kind === 'parry') return !!quickMate(after);
    // « Activer ton roi » n'explique rien quand le coup joué était lui aussi un coup de roi.
    if (x.kind === 'king') return move.piece !== 'k';
    if (x.kind === 'save' || x.kind === 'dodge') {
      const from = x.kind === 'save' ? x.square : args.bestMove.from;
      const sq = move.from === from ? move.to : from;
      // La pièce attaquée a été échangée contre une pièce qui la vaut : le coup joué s'en est occupé aussi.
      if (move.from === from && move.captured && VALUES[move.captured] >= VALUES[move.piece]) return false;
      const p = after.get(sq);
      return !p || p.color !== move.color || enPrise(after, { ...p, square: sq });
    }
    return true;
  });
}

// Raison d'une nulle provoquée par le coup joué.
function drawText(reasonKey) {
  if (reasonKey === 'stalemate') return t`Pat ! Le roi adverse n'est pas en échec, mais il n'a plus aucun coup légal : la partie est nulle. Avant de jouer, vérifie qu'il lui reste toujours un coup.`;
  if (reasonKey === 'repetition') return t`Ce coup répète la même position pour la troisième fois : la partie est nulle.`;
  if (reasonKey === 'material') return t`Après ce coup, il ne reste plus assez de matériel pour mater : la partie est nulle.`;
  return t`Ce coup termine la partie par une nulle.`;
}

// ---------- Niveaux ----------

// Aide du coach à chaque niveau proposé (js/app.js y ajoute le nom et la description affichés) :
//   help : aide sur les menaces ('warn' avertit, 'ask' questionne, 'serious' ne questionne que sur les menaces
//   graves, 'off') ; routine : rappel avant chaque coup ; encourage : félicitations qui nomment le principe ;
//   detail : ce que le coach détaille ; maxLine : longueur des suites montrées ; stats : bilan de partie chiffré
//   (précision, compte des coups par qualité) au lieu du bilan court et encourageant des débutants.
//   explain : jusqu'où vont les explications (js/coach2.js) : 'simple' (la réponse immédiate de l'adversaire,
//   une idée, une phrase courte et le bon réflexe), 'medium' (deux ou trois demi-coups), sinon toute la suite.
export const LEVEL_HELP = [
  { elo: 800, help: 'warn', routine: true, encourage: true, detail: 'mistakes', maxLine: 2, explain: 'simple' },
  { elo: 1200, help: 'ask', routine: false, encourage: true, detail: 'mistakes', maxLine: 3, explain: 'medium' },
  { elo: 1600, help: 'serious', routine: false, detail: 'mistakes', maxLine: 3, stats: true },
  { elo: 2000, help: 'off', routine: false, detail: 'all', maxLine: 4, stats: true },
  { elo: 2300, help: 'off', routine: false, detail: 'all', maxLine: 5, stats: true },
  { elo: 2700, help: 'off', routine: false, detail: 'all', maxLine: 5, stats: true },
  { elo: 3200, help: 'off', routine: false, detail: 'all', maxLine: 5, stats: true },
];

// Les rappels de principe (dame sortie tôt, pièce rejouée, pion du bord) s'adressent à ceux qui apprennent :
// pour un joueur de club ou plus, ils contredisent trop souvent la théorie.
export const teaches = (elo) => elo < 1400;

// Finales de pions et positions à très peu de pièces : tout se joue à un temps près, et la recherche y est
// rapide. Le coach regarde donc plus loin, pour ne pas féliciter un coup qui laisse filer le gain.
export function extraDepth(fen) {
  const men = new Chess(fen).board().flat().filter(Boolean);
  return men.length <= 7 || men.every((p) => p.type === 'p' || p.type === 'k') ? 8 : 0;
}

// Sous le seuil choisi (detail : 'all', 'mistakes' ou 'blunders'), le coach reste bref : pas de flèches,
// pas de suites de coups. Le détail complet reste disponible sur demande.
export function brief(verdict, detail) {
  const rank = { good: 0, inaccuracy: 1, mistake: 2, blunder: 3 }[verdict.cls];
  const threshold = { all: 0, mistakes: 2, blunders: 3 }[detail];
  // Restent affichés tels quels : les félicitations du mode débutant, un mat manqué, et une remarque de
  // principe (elle tient en une phrase, et « Bon coup » la contredirait).
  if (rank == null || rank >= threshold || verdict.missedMate || verdict.praised || verdict.principle) return verdict;
  // Près d'un pion d'écart, « l'écart est faible » serait faux, même si les chances de gain bougent peu.
  const text = verdict.cls === 'good' ? t`Bon coup.`
    : verdict.cls !== 'inaccuracy' ? t`Coup jouable. Il y avait mieux, mais ta position tient bon.`
      : verdict.note ? t`Coup jouable. ${verdict.note}`
        : verdict.cpLoss >= 60 ? t`Coup jouable, mais il y avait nettement mieux : regarde le détail.`
          : t`Coup jouable. Il y avait un peu mieux, mais l'écart est faible.`;
  return {
    ...verdict,
    quiet: true,
    shownCls: verdict.cls === 'good' ? 'good' : 'ok',
    html: `<p>${text}</p>`,
    htmlFull: verdict.htmlFull || (verdict.demos ? verdict.html : null),
    showBest: false,
    threatUci: null,
  };
}

// ---------- Verdict ----------

// pre  : analyse de la position avant le coup (score du point de vue du joueur)
// post : analyse de la position après le coup (score du point de vue de l'adversaire), ou null si la partie est finie
// drawnAfter : true si le coup joué termine la partie par une nulle (drawReason : 'stalemate', 'repetition',
//   'material' ou 'fifty', si on le sait)
// maxLine : nombre de coups à montrer dans les suites (réglage du joueur)
// prev : dernier coup de l'adversaire (objet chess.js), pour reconnaître une reprise
// encourage : pour les débutants, un bon coup qui suit un principe est félicité en nommant ce principe.
// dogma : rappels de principe (dame sortie tôt, pièce rejouée…) ; à couper pour les joueurs confirmés.
export function judge({ fenBefore, move, pre, post, drawnAfter = false, drawReason = null, maxLine = 3, prev = null, encourage = false, dogma = true }) {
  const uci = move.from + move.to + (move.promotion || '');
  const bestCp = scoreToCp(pre.score);

  if (uci === pre.best && drawnAfter) {
    if (!drawReason) {
      const end = new Chess(move.after);
      drawReason = end.isStalemate() ? 'stalemate' : end.isInsufficientMaterial() ? 'material' : null;
    }
    const html = drawReason === 'stalemate' && bestCp <= 50
      ? t`<p>Pat : le roi adverse n'a plus aucun coup légal, la partie est nulle. C'était ta meilleure chance.</p>`
      : t`<p>${drawText(drawReason)} Tu n'avais rien de mieux.</p>`;
    return { cls: 'best', loss: 0, bestUci: pre.best, playedScore: { cp: 0 }, html, principle: true };
  }
  if (uci === pre.best) {
    // Le compliment dit aussi ce que le coup apporte, pour que l'idée reste.
    const mer = mainMerit(merits({ fenBefore, bestMove: move, prev }), move);
    const mating = pre.score.mate > 0;
    // Position perdue : un compliment enthousiaste sonnerait faux.
    const praise = pre.score.mate < 0 ? t`C'est la défense la plus tenace, mais le mat ne peut plus être évité.`
      : bestCp <= LOST ? t`C'est la meilleure défense, mais la position reste très difficile.`
        : PRAISE[Math.floor(Math.random() * PRAISE.length)];
    const sac = !mating && !(pre.score.mate < 0) && !(mer && ['fork', 'discovery', 'skewer', 'promote'].includes(mer.kind)) ? sacrificeNote(fenBefore, move, pre.pv, maxLine) : null;
    if (sac) return { cls: 'best', loss: 0, bestUci: pre.best, playedScore: pre.score, html: `<p>${praise} ${sac.slice(3)}`, principle: true };
    return {
      cls: 'best', loss: 0, bestUci: pre.best, playedScore: pre.score,
      html: `<p>${praise}${mating && pre.score.mate > 1 ? ` ${t`C'est le début d'un mat en ${pre.score.mate} coups.`}`
        : mer && !mating && !(pre.score.mate < 0) ? ` ${mer.now}` : ''}</p>`,
    };
  }

  const playedScore = drawnAfter ? { cp: 0 } : negate(post.score);
  const playedCp = scoreToCp(playedScore);
  const loss = winPct(bestCp) - winPct(playedCp);
  let cls = loss >= 15 ? 'blunder' : loss >= 10 ? 'mistake' : loss >= 5 ? 'inaccuracy' : 'good';

  const bestLine = playLine(fenBefore, pre.pv.length ? pre.pv : [pre.best], 7);
  const bestMove = bestLine.moves[0];
  if (!bestMove) return { cls: 'good', loss: 0, bestUci: null, playedScore, html: t`<p>Coup joué.</p>` };
  const bestSan = frSan(bestMove.san);
  const playedLine = post && post.pv.length ? playLine(move.after, post.pv, 8) : null;
  const rank = { good: 0, inaccuracy: 1, mistake: 2, blunder: 3 };

  // Quand la partie est déjà très déséquilibrée, les chances de gain ne bougent presque plus : donner
  // une dame dans une position perdue ne coûte que quelques points. On juge donc aussi par le matériel
  // perdu dans la suite (par rapport au meilleur coup), confirmé par l'écart d'évaluation en pions.
  const cap = (cp) => Math.max(-2000, Math.min(2000, cp));
  const cpLoss = cap(bestCp) - cap(playedCp);
  const matLoss = quietDelta(fenBefore, bestLine.moves, move.color)
    - quietDelta(fenBefore, [move, ...(playedLine ? playedLine.moves : [])], move.color);
  // Le décompte de matériel n'est fiable que si l'évaluation le confirme : une suite coupée en pleine
  // combinaison (pièce regagnée deux coups plus loin) annonce un gain ou une perte qui n'existe pas.
  const decided = Math.abs(bestCp) > 1500 || Math.abs(playedCp) > 1500;
  const matOk = drawnAfter || decided || matLoss < 1 || cpLoss / 100 >= 0.9 * matLoss - 0.3;
  if (!drawnAfter) {
    // Le coup permet un mat forcé qui n'existait pas (sauf si tout était déjà perdu et le mat lointain).
    const allowsMate = playedScore.mate < 0 && !(pre.score.mate < 0) && (bestCp > -700 || playedScore.mate >= -3);
    let floor = 'good';
    if (allowsMate || (matLoss >= 3 && cpLoss >= 250)) floor = 'blunder';
    else if (matLoss >= 2 && cpLoss >= 150) floor = 'mistake';
    else if (matLoss >= 1 && cpLoss >= 80) floor = 'inaccuracy';
    // Position déjà perdue : les chances de gain ne bougent plus, mais un coup qui aggrave nettement
    // les choses (ou qui permet un mat) mérite d'être signalé.
    else if (bestCp <= LOST && !(pre.score.mate < 0) && (cpLoss >= 150 || playedScore.mate < 0)) floor = 'inaccuracy';
    if (rank[floor] > rank[cls]) cls = floor;
    // Promotion en tour ou en pièce mineure qui gagne encore : moins simple, mais pas une gaffe.
    if (move.promotion && move.promotion !== 'q' && playedCp >= 400 && rank[cls] > rank.inaccuracy) cls = 'inaccuracy';
  }
  const missedMate = pre.score.mate > 0 && !(playedScore.mate > 0);
  // Un mat court était là, et le coup joué mate encore, mais plus lentement.
  // (Après le meilleur coup, le compte du moteur baisse d'un coup : s'il ne baisse pas, un coup a été perdu.)
  const slowerMate = pre.score.mate > 0 && pre.score.mate <= 3 && playedScore.mate >= pre.score.mate;
  // Un mat court manqué mérite qu'on s'arrête, même si la position reste gagnante.
  let label = null;
  if (missedMate && pre.score.mate <= 3) {
    if (rank[cls] < rank.mistake) cls = 'mistake';
    if (!drawnAfter && playedCp > 0) label = t`Mat manqué`;
  }
  // Une position gagnante qui n'est plus que nulle.
  // (Dans les finales de pions et avec très peu de pièces, le moteur garde souvent un petit plus pour une nulle sûre.)
  const startPos = new Chess(fenBefore);
  const few = pawnOnly(startPos) || startPos.board().flat().filter(Boolean).length <= 6;
  const toDraw = (!missedMate || pre.score.mate > 5) && bestCp >= 300 && Math.abs(playedCp) <= (few ? 100 : 30) && isEndgame(startPos);
  // Une position nulle qui devient perdante.
  const toLoss = Math.abs(bestCp) <= (few ? 100 : 30) && playedCp <= -300 && isEndgame(startPos);
  const severe = rank[cls] >= rank.mistake;
  if (drawnAfter && !drawReason) {
    const end = new Chess(move.after);
    drawReason = end.isStalemate() ? 'stalemate' : end.isInsufficientMaterial() ? 'material' : null;
  }
  // Suites affichées, limitées au nombre de coups choisi
  const bestPv = pre.pv.length ? pre.pv : [pre.best];
  const nBest = cutLine(fenBefore, bestPv, maxLine);
  const bestText = playLine(fenBefore, bestPv, nBest).text;
  let nPlayed = playedLine ? cutLine(move.after, post.pv, maxLine) : 0;
  if (playedLine && cls !== 'good' && matOk) {
    // La suite va au moins jusqu'au coup qui punit : s'arrêter avant, c'est cacher la raison de l'erreur.
    const hit = playedLine.moves.indexOf(firstLoss([move, ...playedLine.moves], move.color));
    if (hit >= nPlayed) nPlayed = cutLine(move.after, post.pv, hit + 1);
  }
  let playedText = playedLine ? playLine(move.after, post.pv, nPlayed).text : '';
  // Une suite qui se termine par un pat : il faut le dire, sinon elle a l'air gagnante.
  if (playedLine && playLine(move.after, post.pv, nPlayed).chess.isStalemate()) playedText += ` (${t`pat`})`;

  let html;
  let praised = false;
  if (cls === 'good') {
    if (missedMate || slowerMate) {
      html = t`<p>Ton coup garde l'avantage, mais tu avais un mat en ${pre.score.mate} avec <b>${bestSan}</b>.</p>`
        + `<p class="line">${t`Suite gagnante :`} ${bestLine.text}</p>`;
    } else if (drawnAfter) {
      // Un pat cherché pour sauver une position perdue est une ressource, pas une maladresse.
      html = drawReason === 'stalemate' && bestCp <= 50
        ? t`<p>Pat : le roi adverse n'a plus aucun coup légal, la partie est nulle. C'était ta meilleure chance.</p>`
        : t`<p>${drawText(drawReason)} Tu n'avais rien de mieux.</p>`;
    } else if (pre.score.mate < 0) {
      html = t`<p>Le mat ne peut plus être évité : ce coup n'y change rien.</p>`;
    } else if (bestCp <= LOST) {
      html = playedScore.mate < 0
        ? t`<p>La position était déjà perdue, et ce coup permet un mat forcé.</p>`
        : t`<p>Coup correct, mais la position reste très difficile.</p>`;
    } else {
      // Coup correct pour le moteur, mais contraire à un principe : on le signale en douceur,
      // sauf si le coup recommandé enfreint lui aussi un principe (la règle ne s'applique pas ici).
      const soft = softNote({ fenBefore, move, bestMove, loss, dogma });
      // Débutants : on félicite le bon réflexe en le nommant, sans parler du coup un peu plus précis.
      // (Pas de félicitations quand le coup laisse filer une part notable de l'avantage.)
      const idea = encourage && !soft && loss < 2 ? mainMerit(merits({ fenBefore, bestMove: move, prev }), move) : null;
      const p = move.promotion && move.promotion !== 'q' ? PIECES[move.promotion] : null;
      if (p && playedCp >= 400) {
        html = `<p>${underPromoText(fenBefore, move)}</p>`;
        return { cls, loss, cpLoss, bestUci: pre.best, playedScore, html, showBest: false, missedMate, praised, principle: true };
      } else if (loss <= -5) {
        // L'analyse d'après le coup le trouve nettement meilleur que mon premier choix : je le dis.
        html = t`<p>Très bon coup : il est même plus fort que mon premier choix.</p>`;
      } else if (idea) {
        praised = true;
        html = `<p>${BRAVO[Math.floor(Math.random() * BRAVO.length)]} ${idea.now}${PRINCIPLE[idea.kind] ? ` ${PRINCIPLE[idea.kind]}` : ''}</p>`;
      } else if (loss < 1.5) {
        html = t`<p>Très bon coup, aussi fort que mon premier choix.</p>`;
      } else {
        html = soft
          ? t`<p>Coup jouable. ${soft} <b>${bestSan}</b> était un peu plus précis.</p>`
          : loss < 3 ? t`<p>Bon coup. <b>${bestSan}</b> était un tout petit peu plus précis.</p>`
            : t`<p>Bon coup, mais <b>${bestSan}</b> était plus précis.</p>`;
        if (soft) return { cls, loss, cpLoss, bestUci: pre.best, playedScore, html, showBest: true, missedMate, praised, principle: true };
      }
      // Sacrifice correct : la pièce jouée peut être prise, et c'est voulu. Le dire, et montrer pourquoi.
      const sac = loss < 2 && post ? sacrificeNote(fenBefore, move, [uci, ...post.pv], maxLine) : null;
      if (sac) return { cls, loss, cpLoss, bestUci: pre.best, playedScore, html: sac, showBest: false, missedMate, praised: false, principle: true };
    }
    // Une nulle qui termine la partie ou un mat inévitable se disent, même en version brève.
    const said = slowerMate || drawnAfter || (pre.score.mate < 0 && !missedMate);
    return { cls, loss, cpLoss, bestUci: pre.best, playedScore, html, showBest: missedMate || slowerMate || (loss >= 1.5 && !praised), missedMate, praised, principle: said };
  }

  const args = { move, pre, post, bestMove, bestSan, bestLine, playedLine, fenBefore, prev, severe, toDraw, toLoss, matOk, dogma, stillWinning: playedCp >= 400, lostNow: playedCp <= -300 };
  const winning = pre.score.mate > 0 && pre.score.mate <= 5 ? t`un mat en ${pre.score.mate}` : bestCp >= 300 ? t`une position gagnante` : t`mieux`;
  const why = drawnAfter
    ? t`${drawText(drawReason)} Tu avais ${winning} avec <b>${bestSan}</b>.`
    : reason(args);
  // Erreur ou gaffe : le meilleur coup n'est pas dévoilé d'emblée, pour que tu puisses le chercher.
  const hideBest = cls !== 'inaccuracy';
  const flags = {};
  const whyHidden = drawnAfter
    ? t`${drawText(drawReason)} Tu avais ${winning}.`
    : reason({ ...args, hide: true, flags });
  // Le coup tactique cité vient plus loin que la suite prévue : elle va jusqu'à lui, et jusqu'à la prise.
  if (flags.deep && playedLine && nPlayed <= flags.deep) {
    nPlayed = cutLine(move.after, post.pv, flags.deep + 1);
    playedText = playLine(move.after, post.pv, nPlayed).text;
  }
  const CLICK = t`Cliquer pour voir la séquence sur l'échiquier`;
  const EXPECT = t`Après ton coup, attends-toi à :`;
  let hidden = `<p>${whyHidden}</p>`;
  if (playedLine && playedLine.text) {
    hidden += `<p class="line" data-demo="bad" title="${CLICK}"><span>${EXPECT}</span> ${playedText}</p>`;
  }
  html = `<p>${why}</p>`;
  // Coup adverse cité dans l'explication : il sera fléché sur l'échiquier.
  const reply = playedLine && playedLine.moves[0];
  const threatUci = reply && !drawnAfter && why.includes(`<b>${frSan(reply.san)}</b>`) ? reply.from + reply.to : null;
  html += `<p class="line" data-demo="best" title="${CLICK}"><span>${t`Meilleure suite :`}</span> ${bestText}</p>`;
  if (playedLine && playedLine.text) {
    html += `<p class="line" data-demo="bad" title="${CLICK}"><span>${EXPECT}</span> ${playedText}</p>`;
  }

  // Démonstrations rejouables sur l'échiquier
  const player = move.color;
  const badMoves = [uci, ...(post ? post.pv.slice(0, nPlayed) : [])];
  const bestMoves = bestPv.slice(0, nBest);
  // Sans gain ni perte de matériel, le bilan s'appuie sur les grands principes.
  const crit = ownCritiques({ fenBefore, move, line: playedLine ? playedLine.moves : [], best: bestLine.moves, severe, toDraw, dogma }, bestMove);
  const sameTake = move.captured && bestMove.captured && move.to === bestMove.to;
  const mer = ownMerits({ fenBefore, bestMove, prev }, move, dogma).filter((x) => !(sameTake && x.kind === 'capture'));
  const tactic = flags.tactic ? whyHidden : null;
  const gainBest = matOk ? quietDelta(fenBefore, bestLine.moves, player) : 0;
  const missedGain = gainBest >= 1 && matLoss >= 1;
  const shortMate = missedMate && pre.score.mate <= 5;
  let badFallback;
  if (shortMate) {
    badFallback = playedCp >= 150 ? t`Tu gardes une position gagnante, mais tu laisses passer un mat.` : t`Tu laisses passer un mat.`;
  } else if (toDraw) {
    badFallback = t`Pas de matériel perdu, mais le gain s'est envolé : la position est maintenant nulle.${crit[0] ? ` ${crit[0]}` : ''}`;
  } else if (tactic) {
    badFallback = tactic;
  } else if (bestCp <= LOST) {
    badFallback = t`La position était déjà très difficile, et ce coup la rend encore plus dure à défendre.`;
  } else if (missedGain) {
    badFallback = playedCp >= 100 ? t`Tu gardes l'avantage, mais tu laisses passer bien mieux.` : t`Tu laisses passer un gain de matériel.`;
  } else if (crit.length) {
    badFallback = crit[0];
  } else if (playedCp >= 100) {
    badFallback = t`Tu gardes l'avantage, mais tu laisses passer bien mieux.`;
  } else if (playedCp > -50) {
    badFallback = bestCp >= 100
      ? t`Pas de matériel perdu, mais ton avantage s'est envolé : la position est redevenue équilibrée.`
      : t`Pas de matériel perdu, mais ta position est un peu moins bonne qu'avec le meilleur coup.`;
  } else if (matOk && gainBest - (gainBest >= 1 ? 0 : quietDelta(fenBefore, [move, ...(playedLine ? playedLine.moves : [])], player)) > 0) {
    badFallback = t`La suite tourne à l'avantage de ton adversaire : suis-la jusqu'au bout.`;
  } else {
    badFallback = t`Pas de matériel perdu, mais ton adversaire prend l'avantage. ${tipFor(fenBefore, move, bestMove, dogma)}`.trim();
  }
  const bestFallback = mer.length
    ? mer[0].text
    : toDraw ? t`<b>${bestSan}</b> gardait le gain.`
    : toLoss ? t`<b>${bestSan}</b> tenait la nulle.`
    : sameTake ? t`<b>${bestSan}</b> était la meilleure façon de reprendre.`
      : t`Pas de gain de matériel, mais une position plus saine. ${tipFor(fenBefore, move, bestMove, dogma)}`.trim();
  const unavenged = prev && prev.captured && bestMove.captured && bestMove.to === prev.to && !sameTake ? prev.captured : null;
  let badDemoMoves = badMoves;
  // Sans confirmation du moteur, le bilan ne parle pas de matériel (voir matOk).
  const tally = (moves, kind, fallback, last, lostBefore) => {
    const played = playLine(fenBefore, moves, moves.length);
    const end = played.chess;
    if (end.isCheckmate() || end.isStalemate()) return lineSummary(fenBefore, moves, player, kind, fallback, last, lostBefore);
    // Un mat forcé se dit, même quand la suite montrée s'arrête avant.
    if (kind === 'bad' && playedScore.mate < 0) return t`Résultat : tu es mat.`;
    if (kind === 'best' && pre.score.mate > 0) return t`Résultat : échec et mat en ta faveur.`;
    // Suite arrêtée en plein échange (la pièce qui vient de prendre va être reprise) : le décompte serait faux.
    const lastMove = played.moves[played.moves.length - 1];
    if (lastMove && lastMove.captured && enPrise(end, { square: lastMove.to, type: lastMove.promotion || lastMove.piece, color: lastMove.color })) return fallback;
    return matOk ? lineSummary(fenBefore, moves, player, kind, fallback, last, lostBefore) : fallback;
  };
  let badSummary = tally(badMoves, 'bad', null, null, unavenged);
  // La suite montrée s'arrête parfois avant que le matériel ne tombe : on la prolonge jusqu'au bout.
  if (!badSummary && !tactic && !toDraw && !shortMate && post && playedLine && playedLine.moves.length > nPlayed) {
    const longer = [uci, ...post.pv.slice(0, playedLine.moves.length)];
    const full = tally(longer, 'bad', null, null, unavenged);
    if (full) { badDemoMoves = longer; badSummary = full; }
  }
  const demos = {
    bad: badMoves.length > 1 ? {
      kind: 'bad', fen: fenBefore, moves: badDemoMoves, player,
      title: t`Après ton coup :`, intro: t`Voici ce qui arrive après ton coup.`,
      summary: badSummary || badFallback,
    } : null,
    best: {
      kind: 'best', fen: fenBefore, moves: bestMoves, player,
      title: t`Avec le meilleur coup :`, intro: t`Voici ce que donnait le meilleur coup.`,
      summary: tally(bestMoves, 'best', bestFallback, prev, null),
    },
  };
  // Thème de l'erreur, pour le suivi des progrès : la tactique en cause, sinon la phase de la partie.
  const start = new Chess(fenBefore);
  const theme = shortMate ? 'mate' : flags.theme
    || (isEndgame(start) ? 'endgame' : start.moveNumber() <= 12 ? 'opening' : 'position');
  if (hideBest) {
    return { cls, label, loss, cpLoss, bestUci: pre.best, playedScore, html: hidden, htmlFull: html, demos, showBest: false, threatUci, missedMate, theme };
  }
  // Imprécision : la remarque de principe, s'il y en a une, reste visible même quand le coach est bref.
  const note = softNote({ fenBefore, move, bestMove, loss, dogma });
  return { cls, label, loss, cpLoss, bestUci: pre.best, playedScore, html, demos, showBest: true, threatUci, missedMate, theme, note };
}

// Remarque de principe sur un coup par ailleurs correct, sauf si le coup recommandé enfreint lui aussi
// un principe (la règle ne s'applique pas ici) ou si une menace de mat prime.
function softNote({ fenBefore, move, bestMove, loss, dogma }) {
  if (!dogma || loss < 1.5 || mateThreat(fenBefore) || critiques({ fenBefore, move: bestMove, soft: true }).length) return null;
  return critiques({ fenBefore, move, soft: true })[0] || null;
}

// Indice en deux temps pour le coup recommandé : d'abord le principe et la pièce, puis le coup.
// prev : dernier coup de l'adversaire, pour reconnaître une reprise.
// pv : suite prévue par le moteur, montrée quand aucune règle simple n'explique le coup.
// score : évaluation du moteur, pour annoncer un mat forcé (le premier coup est souvent un sacrifice).
export function hintFor(fen, bestUci, prev = null, pv = null, score = null) {
  const line = playLine(fen, [bestUci], 1);
  const m = line.moves[0];
  if (!m) return null;
  const p = PIECES[m.piece];
  const all = merits({ fenBefore: fen, bestMove: m, prev });
  const mer = mainMerit(all, m);
  let tip;
  let why;
  if (line.chess.isCheckmate()) {
    tip = t`Tu as un échec et mat !`;
    why = t`et c'est mat`;
  } else if (score && score.mate > 1 && score.mate <= 5) {
    tip = t`Tu as un mat forcé en ${score.mate} coups : passe en revue tes échecs, même ceux qui donnent une pièce.`;
    why = t`: c'est le début d'un mat en ${score.mate} coups`;
  } else if (new Chess(fen).inCheck()) {
    const start = new Chess(fen);
    const king = start.board().flat().find((x) => x && x.type === 'k' && x.color === m.color);
    const takesChecker = !!m.captured && start.attackers(king.square, m.color === 'w' ? 'b' : 'w').includes(capturedSquare(m));
    tip = t`Tu es en échec. Trois façons de parer : bouger le roi, interposer une pièce, ou prendre la pièce qui donne échec.`;
    why = takesChecker ? t`pour parer l'échec en prenant la pièce qui le donne` : m.piece === 'k' ? t`pour mettre ton roi hors d'échec` : t`pour parer l'échec en interposant une pièce`;
  } else if (mer) {
    tip = mer.tip;
    why = mer.why;
  } else {
    tip = t`Pas de règle simple ici : c'est un coup qui prépare la suite.`;
    why = '';
  }
  const plan = !why && pv && pv.length > 1 && pv[0] === bestUci
    ? `<p class="line">${t`Suite prévue :`} ${playLine(fen, pv, 4).text}</p>` : '';
  return {
    from: m.from, to: m.to,
    first: t`<p>Indice : ${tip}</p><p>Regarde ce que peut faire ${p.poss} ${p.name} en ${m.from}.</p>`,
    second: t`<p>Je jouerais <b>${frSan(m.san)}</b>${why ? t` ${why}` : ''}.</p>` + plan,
  };
}

// L'adversaire vient de se tromper : note qui oriente la recherche sans donner le coup.
export function opportunityNote(fen, bestUci) {
  const line = playLine(fen, [bestUci], 1);
  const m = line.moves[0];
  const head = t`Ton adversaire vient de se tromper : `;
  if (!m) return t`${head}il y a une occasion à saisir dans cette position. Cherche bien !`;
  if (line.chess.isCheckmate()) return t`${head}il y a un mat à trouver !`;
  if (forkTargets(line.chess, m.to).length) return t`${head}tu peux attaquer deux pièces à la fois. Cherche bien !`;
  if (m.captured) return t`${head}une de ses pièces peut être prise. Cherche bien !`;
  if (m.san.includes('+')) return t`${head}passe en revue tes échecs. Cherche bien !`;
  return t`${head}il y a une occasion à saisir dans cette position. Cherche bien !`;
}

// ---------- Menace adverse (« que veut faire l'adversaire ? ») ----------

// Pièce du joueur qui vient de se retrouver en prise (la plus précieuse d'abord), par le dernier coup adverse
// (prev) ou par son propre coup précédent. refFen : position de référence, celle de son tour précédent ;
// une pièce qui y était déjà en prise sur la même case n'est pas signalée une seconde fois.
// Même forme que findThreat, pour servir d'avertissement ou de question.
// res : recherche « à l'adversaire de jouer » ; un pion n'est signalé que si le moteur compte bien le prendre
// (un pion qu'on peut laisser, comme b2 dans bien des ouvertures, ne mérite pas d'arrêter l'élève).
export function attackNotice(fen, prev, refFen = null, res = null) {
  if (!prev) return null;
  const now = new Chess(fen);
  const me = now.turn();
  const before = new Chess(refFen || prev.before);
  const hit = now.board().flat()
    .filter((p) => p && p.color === me && p.type !== 'k' && enPrise(now, p))
    .filter((p) => { const was = before.get(p.square); return !(was && was.type === p.type && was.color === me && enPrise(before, { ...was, square: p.square })); })
    .sort((a, b) => PIECES[b.type].value - PIECES[a.type].value)[0];
  if (!hit) return null;
  if (hit.type === 'p' && res && res.pv && res.pv.length && res.pv[0].slice(2, 4) !== hit.square) return null;
  const attackers = attackersOf(now, hit.square, prev.color);
  if (!attackers.length) return null;
  const from = attackers.includes(prev.to) ? prev.to
    : attackers.sort((a, b) => PIECES[now.get(a).type].value - PIECES[now.get(b).type].value)[0];
  const P = PIECES[hit.type];
  const A = PIECES[now.get(from).type];
  return {
    simple: true, from, to: hit.square, targets: [hit.square],
    text: t`${CAP(A.art)} ${A.name} en ${from} attaque ${P.poss} ${P.name} en ${hit.square}.`,
  };
}

// Même position, mais comme si c'était à l'autre camp de jouer.
export function nullMoveFen(fen) {
  const p = fen.split(' ');
  p[1] = p[1] === 'w' ? 'b' : 'w';
  p[3] = '-';
  return p.join(' ');
}

// res : résultat du moteur sur la position « à l'adversaire de jouer ».
// Renvoie la menace concrète (mat rapide ou gain d'au moins deux points de matériel), ou null.
export function findThreat(nullFen, res) {
  if (!res || !res.pv || !res.pv.length) return null;
  let line;
  try { line = playLine(nullFen, res.pv, 6); } catch { return null; }
  const first = line.moves[0];
  if (!first) return null;
  const me = first.color === 'w' ? 'b' : 'w';
  const uci = first.from + first.to + (first.promotion || '');
  const san = frSan(first.san);
  if (res.score && res.score.mate > 0 && res.score.mate <= 3) {
    let king = null;
    for (const row of new Chess(nullFen).board()) {
      for (const p of row) if (p && p.type === 'k' && p.color === me) king = p.square;
    }
    const n = res.score.mate;
    return {
      kind: 'mate', n, uci, from: first.from, to: first.to, targets: [king, first.to],
      text: n === 1 ? t`Il menace <b>${san}</b>, et ce serait échec et mat !`
        : n === 2 ? t`Il menace <b>${san}</b>, avec un mat au coup suivant !` : t`Il menace <b>${san}</b>, avec un mat en ${n} coups !`,
    };
  }
  // Gain compté après une réponse du joueur (nombre pair de coups), pour ne pas s'arrêter en plein échange :
  // une fourchette qui commence par une prise, un clouage ou une enfilade ne rapportent qu'au coup suivant.
  const even = line.moves.slice(0, line.moves.length - (line.moves.length % 2));
  if (!even.length) return null;
  const gain = quietDelta(nullFen, even, first.color);
  if (gain < 2) return null;
  const before = new Chess(nullFen);
  const after = new Chess(first.after);
  const took = first.captured ? PIECES[first.captured].value : 0;
  const direct = () => {
    const c = PIECES[first.captured];
    const at = capturedSquare(first);
    return { kind: 'take', uci, from: first.from, to: first.to, targets: [at], text: t`Il menace <b>${san}</b> : il prendrait ${c.poss} ${c.name} en ${at}.` };
  };
  const fork = forkTargets(after, first.to);
  // Une prise qui rapporte déjà autant que ce qu'elle menace est une prise, pas une fourchette.
  if (fork.length && took < Math.max(...fork.filter((p) => p.type !== 'k').map((p) => PIECES[p.type].value))) {
    return {
      kind: 'fork', uci, from: first.from, to: first.to, targets: fork.map((p) => p.square),
      text: t`Il menace <b>${san}</b>, une fourchette sur ${nameTargets(fork, true)}.`,
    };
  }
  // Premier coup qui prend une pièce : c'est elle l'enjeu (la suite n'est souvent qu'une série d'échanges).
  if (took >= 3) return direct();
  // Un pion qui va à dame.
  const queening = line.moves.find((m) => m.color === first.color && m.promotion);
  if (queening && (first === queening || first.piece === 'p')) {
    return { kind: 'promote', uci, from: first.from, to: first.to, targets: [first.to], text: t`Il menace <b>${san}</b> : son pion va faire dame.` };
  }
  const sk = skewer(after, first.to);
  if (sk) {
    return {
      kind: 'skewer', uci, from: first.from, to: first.to, targets: [sk.front.square, sk.back.square],
      text: t`Il menace <b>${san}</b>, une enfilade : ${nameTargets([sk.front], true)} devrait s'écarter, et ${nameTargets([sk.back], true)} serait à prendre.`,
    };
  }
  const pinned = safeOn(after, first.to) ? newPin(before, after, first) : null;
  if (pinned) {
    const X = PIECES[pinned.type];
    const behind = pinned.behind === 'k' ? t`ton roi` : t`ta dame`;
    return {
      kind: 'pin', uci, from: first.from, to: first.to, targets: [pinned.square],
      text: t`Il menace <b>${san}</b>, un clouage : ${X.poss} ${X.name} en ${pinned.square} ne pourrait plus bouger sans exposer ${behind}.`,
    };
  }
  // La pièce la plus chère qu'il gagne dans la suite : c'est elle l'enjeu, pas forcément la première prise.
  const takes = even.filter((m) => m.captured && m.color === first.color);
  let top = takes.reduce((a, m) => (!a || PIECES[m.captured].value > PIECES[a.captured].value ? m : a), null);
  // Si la pièce « gagnée » ne vaut pas plus que ce qu'il donne en route, ce n'est qu'un échange : seule la première prise compte.
  const paid = sumValues(even.filter((m) => m.captured && m.color !== first.color).map((m) => m.captured));
  if (top && PIECES[top.captured].value <= paid) top = first.captured ? first : null;
  // Coup tranquille qui attaque une pièce incapable de se sauver (clouée, enfermée) : elle tombe dans la suite.
  if (top && !first.captured && PIECES[top.captured].value >= 3) {
    const sq = capturedSquare(top);
    const victim = before.get(sq);
    if (victim && victim.color === me && victim.type === top.captured && after.attackers(sq, first.color).includes(first.to)) {
      const v = PIECES[victim.type];
      return {
        kind: 'trapped', uci, from: first.from, to: first.to, targets: [sq],
        text: t`Il menace <b>${san}</b> : ${v.poss} ${v.name} en ${sq} serait attaqué${E(v)} et ne pourrait pas se sauver.`,
      };
    }
  }
  // Sans motif reconnu, un premier coup tranquille ne suffit pas : la fin d'une suite du moteur est trop incertaine.
  if (!top || !(first.captured || first.san.includes('+'))) return null;
  const c = PIECES[top.captured];
  const at = capturedSquare(top);
  if (top === first) return direct();
  // La case visée est celle où la pièce se trouve maintenant (elle peut avoir bougé dans la suite).
  const now = before.get(at);
  const stays = now && now.type === top.captured && now.color === me;
  return {
    kind: 'line', uci, from: first.from, to: first.to, targets: stays ? [at, first.to] : [first.to],
    text: stays ? t`Il menace <b>${san}</b> : dans la suite, il gagnerait ${c.poss} ${c.name} en ${at}.`
      : t`Il menace <b>${san}</b> : dans la suite, il gagnerait ${c.un} ${c.name}.`,
  };
}
