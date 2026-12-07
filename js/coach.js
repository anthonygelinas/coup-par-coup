// Logique du coach : classement d'un coup et explication (en français, traduite par t en anglais).
// Fonctions pures (aucun accès au DOM) pour pouvoir les tester hors navigateur.
import { Chess } from '../vendor/chess.js';
import { t, lang, grammar } from './lang.js';
import { critiques, merits, phaseTip, enPrise, forkTargets, nameTargets, pins, trapped, matePattern, mateThreat, isEndgame, skewer, discovery, newPin, openedFile, capturedSquare } from './principles.js';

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
function quietDelta(fen, moves, player) {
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
  while (count < moves.length && moves[count].captured) count++;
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
function mateReason({ move, pre, post, flags }) {
  const n = post.score.mate;
  const line = playLine(move.after, post.pv, 2 * n - 1);
  const first = line.moves[0];
  if (flags) flags.tactic = true;
  if (!first) return t`Ton coup permet un mat en ${n}.`;
  const fs = `<b>${frSan(first.san)}</b>`;
  let text = n === 1 ? t`Ton coup permet un mat en 1 : ${fs}.` : t`Ton coup permet un mat en ${n}, qui commence par ${fs}.`;
  if (move.captured && PIECES[move.captured].value >= 3 && !(pre.score.mate < 0)) {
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
    return !(next && next.captured && PIECES[next.captured].value >= PIECES[m.captured].value);
  }) || null;
}

// Coup tactique de l'adversaire (reply) : fourchette, attaque à la découverte ou enfilade ; avec pin = true,
// aussi un clouage. afterMove : position avant ce coup ; afterReply : position après.
function replyTactic(afterMove, afterReply, reply, pin = false) {
  const rs = `<b>${frSan(reply.san)}</b>`;
  const R = PIECES[reply.piece];
  const fork = forkTargets(afterReply, reply.to);
  replyTactic.kind = 'fork';
  if (fork.length) {
    return t`Ton coup permet ${rs}, une fourchette : ${R.art} ${R.name} attaque à la fois ${nameTargets(fork, true)}.`;
  }
  const disc = discovery(afterMove, afterReply, reply);
  if (disc) {
    replyTactic.kind = 'discovery';
    const B = PIECES[disc.byType];
    return t`Ton coup permet ${rs}, une attaque à la découverte : en bougeant, ${R.art} ${R.name} dégage ${B.art} ${B.name}, qui attaque ${nameTargets([disc.target], true)}.`;
  }
  const sk = skewer(afterReply, reply.to);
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
  return list.find((x) => ['parry', 'promote', 'fork', 'discovery', 'skewer'].includes(x.kind))
    || (m.captured && list.find((x) => x.kind === 'capture')) || list[0];
}

// Pièce du joueur qui se fait enfermer dans la suite (et qui ne l'était pas avant son coup).
function trapInLine(fenBefore, move, line, player) {
  const already = new Set(trapped(new Chess(fenBefore), player).map((p) => p.square));
  const c = new Chess(move.after);
  for (const m of line.slice(0, 5)) {
    c.move(m.san);
    if (m.color === player) continue;
    const stuck = trapped(c, player).find((p) => !already.has(p.square) && c.attackers(p.square, m.color).includes(m.to));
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
function reason({ move, pre, post, bestMove, bestSan, bestLine, playedLine, fenBefore, hide, prev, severe, toDraw, flags = {} }) {
  const tactic = (text) => { flags.tactic = true; return text; };
  const BETTER = t`Il y avait un bien meilleur coup dans cette position.`;
  const MATERIAL = t`Tu pouvais gagner du matériel dans cette position.`;
  const player = move.color;
  const line = playedLine ? playedLine.moves : [];
  const dBest = quietDelta(fenBefore, bestLine.moves, player);
  const dPlayed = quietDelta(fenBefore, [move, ...line], player);
  const reply = line[0];

  flags.theme = 'mate';
  if (post && post.score.mate > 0) return mateReason({ move, pre, post, flags });
  if (pre.score.mate > 0) {
    return hide
      ? t`Tu avais un mat en ${pre.score.mate}. À toi de le trouver !`
      : t`Tu avais un mat en ${pre.score.mate} en commençant par <b>${bestSan}</b>.`;
  }

  flags.theme = null;

  // Sous-promotion alors qu'il fallait faire dame
  if (move.promotion && move.promotion !== 'q' && bestMove.promotion === 'q' && bestMove.from === move.from && bestMove.to === move.to) {
    const p = PIECES[move.promotion];
    if (hide) flags.tactic = true;
    return hide
      ? t`Tu as choisi ${p.un} ${p.name} pour ta promotion : regarde s'il n'y avait pas mieux.`
      : t`Tu as promu en ${p.name} : ici, il fallait faire dame avec <b>${bestSan}</b>, la pièce la plus forte.`;
  }

  // Le meilleur coup gagnait nettement plus que ce que la suite jouée fait perdre : c'est lui le sujet.
  const missedMore = dBest >= 2 && dBest > -dPlayed;

  // Coup tactique adverse : le matériel tombe parfois trop tard pour être compté.
  if (reply && severe && !missedMore && !(reply.captured && reply.to === move.to)) {
    const found = replyTactic(new Chess(move.after), new Chess(reply.after), reply);
    if (found) { flags.theme = replyTactic.kind; return tactic(found); }
  }

  // 1. La suite jouée coûte du matériel : on cherche le coup adverse qui punit.
  if (reply && dPlayed <= -1 && dPlayed - dBest <= -1 && !missedMore) {
    flags.theme = 'hanging';
    const rs = `<b>${frSan(reply.san)}</b>`;
    const R = PIECES[reply.piece];
    const afterMove = new Chess(move.after);
    const afterReply = new Chess(reply.after);
    if (reply.captured && (reply.to === move.to || reply.flags.includes('e'))) {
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
      return t`La pièce que tu viens de jouer n'est pas en sécurité : l'adversaire peut prendre ${p.poss} ${p.name} avec ${rs}.`;
    }
    const found = replyTactic(afterMove, afterReply, reply, true);
    if (found) { flags.theme = replyTactic.kind; return tactic(found); }
    if (reply.captured) {
      const p = PIECES[reply.captured];
      const victim = { square: reply.to, type: reply.captured, color: player };
      const pin = pins(afterMove, player).find((x) => x.square === reply.to);
      if (pin) {
        const B = PIECES[pin.byType];
        flags.theme = 'pin';
        return t`${CAP(p.poss)} ${p.name} en ${reply.to} est cloué${E(p)} par ${B.art} ${B.name} en ${pin.by} : l'adversaire en profite avec ${rs}.`;
      }
      if (!enPrise(afterMove, victim)) {
        return t`${CAP(p.poss)} ${p.name} en ${reply.to} a l'air défendu${E(p)}, mais l'adversaire peut quand même le prendre avec ${rs} : regarde la suite.`
          .replace('le prendre', p.poss === 'ta' ? 'la prendre' : 'le prendre');
      }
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
    const snare = hit && trapped(afterReply, player).some((x) => x.square === hit.square)
      ? null : trapInLine(fenBefore, move, line, player);
    if (snare) { flags.theme = 'trap'; return tactic(snare); }
    if (hit) {
      const p = PIECES[hit.type];
      return tactic(t`Ton coup permet ${rs}, qui attaque ${p.poss} ${p.name} en ${hit.square} : tu ne peux pas ${p.poss === 'ta' ? 'la' : 'le'} sauver sans perdre autre chose.`);
    }
  }

  flags.theme = null;

  // Une pièce qui se fait enfermer : le matériel tombe parfois trop tard pour être compté.
  if (severe || (dPlayed <= -1 && dPlayed - dBest <= -1)) {
    const trap = trapInLine(fenBefore, move, line, player);
    if (trap) { flags.theme = 'trap'; return tactic(trap); }
  }

  // 2. Le meilleur coup gagnait du matériel, ou évitait d'en perdre.
  if (dBest - dPlayed >= 1) {
    flags.theme = 'missed';
    const recapture = prev && prev.captured && bestMove.captured && prev.to === bestMove.to;
    if (dBest >= 1 && !recapture) {
      const idea = merits({ fenBefore, bestMove, prev }).find((x) => ['promote', 'fork', 'discovery', 'skewer'].includes(x.kind));
      if (idea) { if (idea.kind !== 'promote') flags.theme = idea.kind; return hide ? idea.hint : idea.text; }
      if (bestMove.captured) {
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
        return t`Dans la suite, l'adversaire gagne ${p.poss} ${p.name} en ${loss.to} avec <b>${frSan(loss.san)}</b>.`;
      }
      return t`Dans la suite qui en découle, tu perds du matériel.`;
    }
  }

  flags.theme = null;

  // 3. Pas de perte de matériel nette : on explique par les grands principes.
  const crit = critiques({ fenBefore, move, line, best: bestLine.moves, severe, toDraw });
  const same = move.captured && bestMove.captured && move.to === bestMove.to;
  const mer = merits({ fenBefore, bestMove, prev }).filter((x) => !(same && x.kind === 'capture'));
  if (same && !mer.length && !hide) {
    return t`${crit[0] ? `${crit[0]} ` : ''}<b>${bestSan}</b> était la meilleure façon de reprendre.`;
  }
  const head = toDraw && !crit.length
    ? t`Ta position était gagnante, mais ce coup laisse échapper le gain : la partie devrait finir nulle.`
    : crit[0];
  if (hide) {
    return `${head || BETTER} ${mer[0] ? mer[0].hint : phaseTip(fenBefore, bestMove)}`;
  }
  const good = mer[0] ? mer[0].text : t`<b>${bestSan}</b> était plus utile. ${phaseTip(fenBefore, bestMove)}`;
  return head ? `${head} ${good}` : good;
}

// Raison d'une nulle provoquée par le coup joué.
function drawText(reasonKey) {
  if (reasonKey === 'stalemate') return t`Pat ! Le roi adverse n'est pas en échec, mais il n'a plus aucun coup légal : la partie est nulle. Avant de jouer, vérifie qu'il lui reste toujours un coup.`;
  if (reasonKey === 'repetition') return t`Ce coup répète la même position pour la troisième fois : la partie est nulle.`;
  if (reasonKey === 'material') return t`Après ce coup, il ne reste plus assez de matériel pour mater : la partie est nulle.`;
  return t`Ce coup termine la partie par une nulle.`;
}

// pre  : analyse de la position avant le coup (score du point de vue du joueur)
// post : analyse de la position après le coup (score du point de vue de l'adversaire), ou null si la partie est finie
// drawnAfter : true si le coup joué termine la partie par une nulle (drawReason : 'stalemate', 'repetition',
//   'material' ou 'fifty', si on le sait)
// maxLine : nombre de coups à montrer dans les suites (réglage du joueur)
// prev : dernier coup de l'adversaire (objet chess.js), pour reconnaître une reprise
// encourage : pour les débutants, un bon coup qui suit un principe est félicité en nommant ce principe.
export function judge({ fenBefore, move, pre, post, drawnAfter = false, drawReason = null, maxLine = 3, prev = null, encourage = false }) {
  const uci = move.from + move.to + (move.promotion || '');
  const bestCp = scoreToCp(pre.score);

  if (uci === pre.best) {
    // Le compliment dit aussi ce que le coup apporte, pour que l'idée reste.
    const mer = mainMerit(merits({ fenBefore, bestMove: move, prev }), move);
    const mating = pre.score.mate > 0;
    // Position perdue : un compliment enthousiaste sonnerait faux.
    const praise = pre.score.mate < 0 ? t`C'est la défense la plus tenace, mais le mat ne peut plus être évité.`
      : bestCp <= LOST ? t`C'est la meilleure défense, mais la position reste très difficile.`
        : PRAISE[Math.floor(Math.random() * PRAISE.length)];
    return {
      cls: 'best', loss: 0, bestUci: pre.best, playedScore: pre.score,
      html: `<p>${praise}${mer && !mating && !(pre.score.mate < 0) ? ` ${mer.now}` : ''}</p>`,
    };
  }

  const playedScore = drawnAfter ? { cp: 0 } : negate(post.score);
  const playedCp = scoreToCp(playedScore);
  const loss = winPct(bestCp) - winPct(playedCp);
  let cls = loss >= 20 ? 'blunder' : loss >= 10 ? 'mistake' : loss >= 5 ? 'inaccuracy' : 'good';

  const bestLine = playLine(fenBefore, pre.pv.length ? pre.pv : [pre.best], 7);
  const bestMove = bestLine.moves[0];
  if (!bestMove) return { cls: 'good', loss: 0, bestUci: null, playedScore, html: t`<p>Coup joué.</p>` };
  const bestSan = frSan(bestMove.san);
  const playedLine = post && post.pv.length ? playLine(move.after, post.pv, 8) : null;
  const rank = { good: 0, inaccuracy: 1, mistake: 2, blunder: 3 };

  // Quand la partie est déjà très déséquilibrée, les chances de gain ne bougent presque plus : donner
  // une dame dans une position perdue ne coûte que quelques points. On juge donc aussi par le matériel
  // perdu dans la suite (par rapport au meilleur coup), confirmé par l'écart d'évaluation en pions.
  if (!drawnAfter) {
    const cap = (cp) => Math.max(-2000, Math.min(2000, cp));
    const cpLoss = cap(bestCp) - cap(playedCp);
    const matLoss = quietDelta(fenBefore, bestLine.moves, move.color)
      - quietDelta(fenBefore, [move, ...(playedLine ? playedLine.moves : [])], move.color);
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
  }
  const missedMate = pre.score.mate > 0 && !(playedScore.mate > 0);
  // Un mat court manqué mérite qu'on s'arrête, même si la position reste gagnante.
  let label = null;
  if (missedMate && pre.score.mate <= 3) {
    if (rank[cls] < rank.mistake) cls = 'mistake';
    if (!drawnAfter && playedCp > 0) label = t`Mat manqué`;
  }
  // Une position gagnante qui n'est plus que nulle.
  const toDraw = !missedMate && bestCp >= 300 && Math.abs(playedCp) <= 30 && isEndgame(new Chess(fenBefore));
  const severe = rank[cls] >= rank.mistake;
  if (drawnAfter && !drawReason) {
    const end = new Chess(move.after);
    drawReason = end.isStalemate() ? 'stalemate' : end.isInsufficientMaterial() ? 'material' : null;
  }
  // Suites affichées, limitées au nombre de coups choisi
  const bestPv = pre.pv.length ? pre.pv : [pre.best];
  const nBest = cutLine(fenBefore, bestPv, maxLine);
  const bestText = playLine(fenBefore, bestPv, nBest).text;
  const nPlayed = playedLine ? cutLine(move.after, post.pv, maxLine) : 0;
  const playedText = playedLine ? playLine(move.after, post.pv, nPlayed).text : '';

  let html;
  let praised = false;
  if (cls === 'good') {
    if (missedMate) {
      html = t`<p>Ton coup garde l'avantage, mais tu avais un mat en ${pre.score.mate} avec <b>${bestSan}</b>.</p>`
        + `<p class="line">${t`Suite gagnante :`} ${bestLine.text}</p>`;
    } else if (drawnAfter) {
      html = t`<p>${drawText(drawReason)} Tu n'avais rien de mieux.</p>`;
    } else if (pre.score.mate < 0) {
      html = t`<p>Le mat ne peut plus être évité : ce coup n'y change rien.</p>`;
    } else if (bestCp <= LOST) {
      html = playedScore.mate < 0
        ? t`<p>La position était déjà perdue, et ce coup permet un mat forcé.</p>`
        : t`<p>Coup correct, mais la position reste très difficile.</p>`;
    } else {
      // Coup correct pour le moteur, mais contraire à un principe : on le signale en douceur,
      // sauf si le coup recommandé enfreint lui aussi un principe (la règle ne s'applique pas ici).
      const soft = loss < 1.5 || mateThreat(fenBefore) || critiques({ fenBefore, move: bestMove, soft: true }).length
        ? null : critiques({ fenBefore, move, soft: true })[0];
      // Débutants : on félicite le bon réflexe en le nommant, sans parler du coup un peu plus précis.
      const idea = encourage && !soft ? mainMerit(merits({ fenBefore, bestMove: move, prev }), move) : null;
      if (idea) {
        praised = true;
        html = `<p>${BRAVO[Math.floor(Math.random() * BRAVO.length)]} ${idea.now}${PRINCIPLE[idea.kind] ? ` ${PRINCIPLE[idea.kind]}` : ''}</p>`;
      } else if (loss < 1.5) {
        html = t`<p>Très bon coup, aussi fort que mon premier choix.</p>`;
      } else {
        html = soft
          ? t`<p>Coup jouable. ${soft} <b>${bestSan}</b> était un peu plus précis.</p>`
          : t`<p>Bon coup. <b>${bestSan}</b> était un tout petit peu plus précis.</p>`;
      }
    }
    return { cls, loss, bestUci: pre.best, playedScore, html, showBest: missedMate || (loss >= 1.5 && !praised), missedMate, praised };
  }

  const args = { move, pre, post, bestMove, bestSan, bestLine, playedLine, fenBefore, prev, severe, toDraw };
  const winning = pre.score.mate > 0 ? t`un mat en ${pre.score.mate}` : bestCp >= 300 ? t`une position gagnante` : t`mieux`;
  const why = drawnAfter
    ? t`${drawText(drawReason)} Tu avais ${winning} avec <b>${bestSan}</b>.`
    : reason(args);
  // Erreur ou gaffe : le meilleur coup n'est pas dévoilé d'emblée, pour que tu puisses le chercher.
  const hideBest = cls !== 'inaccuracy';
  const flags = {};
  const whyHidden = drawnAfter
    ? t`${drawText(drawReason)} Tu avais ${winning}.`
    : reason({ ...args, hide: true, flags });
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
  const crit = critiques({ fenBefore, move, line: playedLine ? playedLine.moves : [], best: bestLine.moves, severe, toDraw });
  const sameTake = move.captured && bestMove.captured && move.to === bestMove.to;
  const mer = merits({ fenBefore, bestMove, prev }).filter((x) => !(sameTake && x.kind === 'capture'));
  const tactic = flags.tactic ? whyHidden : null;
  const gainBest = quietDelta(fenBefore, bestLine.moves, player);
  const missedGain = gainBest >= 1 && gainBest - quietDelta(fenBefore, [move, ...(playedLine ? playedLine.moves : [])], player) >= 1;
  let badFallback;
  if (missedMate) {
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
  } else if (gainBest - (gainBest >= 1 ? 0 : quietDelta(fenBefore, [move, ...(playedLine ? playedLine.moves : [])], player)) > 0) {
    badFallback = t`La suite tourne à l'avantage de ton adversaire : suis-la jusqu'au bout.`;
  } else {
    badFallback = t`Pas de matériel perdu, mais ton adversaire prend l'avantage. ${phaseTip(fenBefore, bestMove)}`;
  }
  const bestFallback = mer.length
    ? mer[0].text
    : sameTake ? t`<b>${bestSan}</b> était la meilleure façon de reprendre.`
      : t`Pas de gain de matériel, mais une position plus saine. ${phaseTip(fenBefore, bestMove)}`;
  const unavenged = prev && prev.captured && bestMove.captured && bestMove.to === prev.to && !sameTake ? prev.captured : null;
  let badDemoMoves = badMoves;
  let badSummary = lineSummary(fenBefore, badMoves, player, 'bad', null, null, unavenged);
  // La suite montrée s'arrête parfois avant que le matériel ne tombe : on la prolonge jusqu'au bout.
  if (!badSummary && !tactic && !toDraw && !missedMate && post && playedLine && playedLine.moves.length > nPlayed) {
    const longer = [uci, ...post.pv.slice(0, playedLine.moves.length)];
    const full = lineSummary(fenBefore, longer, player, 'bad', null, null, unavenged);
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
      summary: lineSummary(fenBefore, bestMoves, player, 'best', bestFallback, prev),
    },
  };
  // Thème de l'erreur, pour le suivi des progrès : la tactique en cause, sinon la phase de la partie.
  const start = new Chess(fenBefore);
  const theme = missedMate ? 'mate' : flags.theme
    || (isEndgame(start) ? 'endgame' : start.moveNumber() <= 12 ? 'opening' : 'position');
  if (hideBest) {
    return { cls, label, loss, bestUci: pre.best, playedScore, html: hidden, htmlFull: html, demos, showBest: false, threatUci, missedMate, theme };
  }
  return { cls, label, loss, bestUci: pre.best, playedScore, html, demos, showBest: true, threatUci, missedMate, theme };
}

// Indice en deux temps pour le coup recommandé : d'abord le principe et la pièce, puis le coup.
// prev : dernier coup de l'adversaire, pour reconnaître une reprise.
// pv : suite prévue par le moteur, montrée quand aucune règle simple n'explique le coup.
export function hintFor(fen, bestUci, prev = null, pv = null) {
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
export function attackNotice(fen, prev, refFen = null) {
  if (!prev) return null;
  const now = new Chess(fen);
  const me = now.turn();
  const before = new Chess(refFen || prev.before);
  const hit = now.board().flat()
    .filter((p) => p && p.color === me && p.type !== 'k' && enPrise(now, p))
    .filter((p) => { const was = before.get(p.square); return !(was && was.type === p.type && was.color === me && enPrise(before, { ...was, square: p.square })); })
    .sort((a, b) => PIECES[b.type].value - PIECES[a.type].value)[0];
  if (!hit) return null;
  const attackers = now.attackers(hit.square, prev.color);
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
  if (res.score && res.score.mate > 0 && res.score.mate <= 2) {
    let king = null;
    for (const row of new Chess(nullFen).board()) {
      for (const p of row) if (p && p.type === 'k' && p.color === me) king = p.square;
    }
    return {
      uci, from: first.from, to: first.to, targets: [king, first.to],
      text: res.score.mate === 1 ? t`Il menace <b>${san}</b>, et ce serait échec et mat !` : t`Il menace <b>${san}</b>, avec un mat au coup suivant !`,
    };
  }
  if (!first.captured) {
    // Fourchette sans prise : le coup attaque deux pièces, et la suite gagne du matériel.
    const fork = forkTargets(new Chess(first.after), first.to);
    // Gain compté après une réponse du joueur (nombre pair de coups), pour ne pas s'arrêter en plein échange.
    const even = line.moves.slice(0, line.moves.length - (line.moves.length % 2));
    const c = new Chess(nullFen);
    const start = material(c, first.color) - material(c, me);
    for (const m of even) c.move(m.san);
    if (!fork.length || material(c, first.color) - material(c, me) - start < 2) return null;
    return {
      uci, from: first.from, to: first.to, targets: fork.map((p) => p.square),
      text: t`Il menace <b>${san}</b>, une fourchette sur ${nameTargets(fork, true)}.`,
    };
  }
  // Bilan matériel après la série de prises qui suit.
  let n = 1;
  while (n < line.moves.length && line.moves[n].captured) n++;
  const chess = new Chess(nullFen);
  const before = material(chess, first.color) - material(chess, me);
  for (const m of line.moves.slice(0, n)) chess.move(m.san);
  if (material(chess, first.color) - material(chess, me) - before < 2) return null;
  const c = PIECES[first.captured];
  return {
    uci, from: first.from, to: first.to, targets: [capturedSquare(first)],
    text: t`Il menace <b>${san}</b> : il prendrait ${c.poss} ${c.name} en ${capturedSquare(first)}.`,
  };
}
