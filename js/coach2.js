// Coach, version 2 : les faits d'abord, les mots ensuite.
//
// 1. facts()  : à partir de la position, du coup et des recherches du moteur, une liste d'affirmations
//    structurées ({ type, ... }). Chacune n'est ajoutée que si elle est vérifiée sur l'échiquier ou par les
//    suites du moteur : rien de ce qui sort d'ici ne peut être faux au sens du banc (tools/bench).
// 2. select() : choisit, parmi ces affirmations, celle(s) à dire, selon le niveau et le contexte. C'est la
//    seule partie « de goût » : elle est remplaçable (un modèle appris pourrait prendre sa place, en restant
//    obligé de choisir parmi des affirmations vérifiées).
// 3. render() : les mots, un gabarit par type d'affirmation.
//
// judge2 garde de la version 1 (js/coach.js) la classification des coups, les suites montrées et les
// démonstrations ; il remplace l'explication, et corrige ce que la version 1 dit à tort (faux sacrifice, mat
// « qui n'y change rien », messages répétés en position perdue…). Une mémoire par partie (memory, un objet
// vide au début de la partie) évite de répéter la même annonce à chaque coup.
//
// Profondeur des explications (extra.explain, voir LEVEL_HELP dans js/coach.js) :
//   'simple' (débutant) : seulement ce qui se voit à la réponse immédiate de l'adversaire (pièce en prise, prise
//     gratuite, reprise, mat en 1, fourchette directe). Une idée, une phrase courte, les flèches plutôt que la
//     notation, et le bon réflexe à prendre. Une cause plus lointaine est dite simplement (« tu perds ton fou un
//     peu plus loin »), sans en inventer une plus simple.
//   'medium' (novice) : causes jusqu'à deux ou trois demi-coups ; au-delà, comme 'simple'.
//   'full' : toute la suite.
// extra.focus : thème que l'élève travaille (js/review.js, weakestTheme) : à choix égal, le coach en parle.
// extra.announced : la menace que le coach a montrée avant le coup (null : aucune ; undefined : on la recalcule
//   sans l'avoir montrée). Le verdict y renvoie (« c'est la menace que je t'avais signalée »).
import { Chess } from '../vendor/chess.js';
import { t } from './lang.js';
import { judge, brief as brief1, hintFor as hintFor1, opportunityNote as opportunityNote1, findThreat as findThreat1,
  frSan, playLine, pieceInfo, scoreToCp, quietDelta, nullMoveFen, winPct } from './coach.js';
import { enPrise, attackersOf, forkTargets, discovery, skewer, newPin, pins, quickMate, matePattern, merits, capturedSquare, isEndgame } from './principles.js';

const V = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const LOST = -600;
const P = (type) => pieceInfo(type);
const B = (san) => `<b>${frSan(san)}</b>`;
const CAP = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const other = (c) => (c === 'w' ? 'b' : 'w');
const TACTICAL = new Set(['mate', 'fork', 'pin', 'skewer', 'discovery', 'trap', 'hanging', 'missed']);

// Seuils, réglés avec le banc (tools/bench). cp : centipions ; « points » : chances de gain sur 100 (winPct).
const DECIDED_CP = 1500;      // au-delà, l'écart de matériel n'a plus besoin d'être confirmé par l'évaluation
const WORSE_CP = 150;         // perte d'évaluation minimale pour « ta position se dégrade »
const WORSE_POINTS = 10;      // … et perte de points minimale
const ONLY_MOVE_POINTS = 15;  // écart entre la 1re et la 2e ligne du moteur pour « seul bon coup »
const ALT_CP = 50;            // une autre réponse adverse est « raisonnable » à moins de 50 cp de la meilleure
const MAT_RATIO = 0.9;        // matOk : la perte d'évaluation doit couvrir 90 % du matériel perdu…
const MAT_SLACK = 0.3;        // … moins 0,3 pion de tolérance
const IGNORED_POINTS = 5;     // perte minimale pour reprocher une menace ignorée ou une occasion manquée
const VERY_LOST_CP = -1000;   // position déjà très perdue avant le coup : le coach reste bref

// Idées du meilleur coup (merits) que le coach peut donner comme leçon quand rien de concret ne se gagne ni ne
// se perd. Ouverture : develop, castle, center ; finale : king, opposition, lead, passed ; milieu : file, lever (« crée une menace » reste trop vague).
const IDEAS = new Set(['develop', 'castle', 'center', 'king', 'opposition', 'lead', 'passed', 'file', 'lever']);
const OPENING_IDEAS = new Set(['develop', 'castle', 'center']);
const ENDGAME_IDEAS = new Set(['king', 'opposition', 'lead', 'passed']);

// Petits utilitaires.
const uciOf = (m) => m.from + m.to + (m.promotion || '');
const sanOf = (fen, uci) => playLine(fen, [uci], 1).moves[0]?.san;
const kingSq = (chess, color) => chess.board().flat().find((p) => p && p.type === 'k' && p.color === color).square;
const fileOf = (sq) => sq.charCodeAt(0) - 97;
const rankOf = (sq) => +sq[1];
const sqAt = (f, r) => (f < 0 || f > 7 || r < 1 || r > 8 ? null : String.fromCharCode(97 + f) + r);

// ---------- Vérifications sur l'échiquier ----------

// La pièce en sq peut-elle être sauvée ? On essaie tous les coups légaux (fuite, prise de l'attaquant, défense,
// interposition…) : après le coup, la pièce doit être encore là et ne plus être en prise, sans mat rapide.
// chess : position où c'est au camp de la pièce de jouer. Renvoie le coup qui sauve, null si aucun, et
// undefined s'il n'y a pas de pièce en sq (rien à sauver : ce n'est pas « perdue »).
// Limite : une contre-menace ou un échec qui gagne du temps ne compte pas comme sauvetage ; les affirmations
// « ne peut pas se sauver » s'appuient donc aussi sur la suite du moteur, où la pièce tombe vraiment.
export function canBeSaved(chess, sq) {
  const victim = chess.get(sq);
  if (!victim) return undefined;
  for (const m of chess.moves({ verbose: true })) {
    const c = new Chess(m.after);
    const at = m.from === sq ? m.to : sq;
    const p = c.get(at);
    if (!p || p.color !== victim.color || enPrise(c, { ...p, square: at }) || quickMate(c)) continue;
    return m;
  }
  return null;
}

// La pièce que le joueur perd vraiment dans une suite : on retire les échanges à valeur égale (dame contre
// dame, fou contre cavalier) entre ce qu'il perd et ce qu'il prend, et on garde la plus chère qui reste.
// Renvoie la prise adverse correspondante ({ m, i, back }), ou null si le solde n'est pas négatif. back : la
// plus chère des prises du joueur restées sans contrepartie (dame perdue contre une tour : back = 'r'), que le
// texte mentionne. Les promotions ne comptent pas ici : elles sont dans quietDelta, qui confirme la perte.
function mainLoss(moves, player, maxPly = 10) {
  const seq = moves.slice(0, maxPly);
  const lost = seq.map((m, i) => ({ m, i })).filter((x) => x.m.captured && x.m.color !== player);
  const won = seq.map((m, i) => ({ m, i })).filter((x) => x.m.captured && x.m.color === player);
  // Chaque prise du joueur annule la prise adverse de même valeur la plus proche dans la suite (une reprise).
  const gone = new Set();
  const unmatched = [];
  for (const w of won) {
    const same = lost.filter((x) => !gone.has(x) && V[x.m.captured] === V[w.m.captured]);
    if (!same.length) { unmatched.push(w.m.captured); continue; }
    gone.add(same.reduce((a, x) => (Math.abs(x.i - w.i) < Math.abs(a.i - w.i) ? x : a)));
  }
  const left = lost.filter((x) => !gone.has(x));
  const net = left.reduce((s, x) => s + V[x.m.captured], 0) - unmatched.reduce((s, type) => s + V[type], 0);
  if (net <= 0 || !left.length) return null;
  // La plus chère, et à valeur égale la plus tôt.
  const top = left.reduce((a, x) => (V[x.m.captured] > V[a.m.captured] ? x : a));
  const back = unmatched.filter((type) => V[type] >= 1).sort((a, b) => V[b] - V[a])[0] || null;
  return { ...top, back };
}

// Même chose pour le coup joué suivi de la suite adverse : ce que le coup lui-même prend compte dans le bilan
// (Fxf6 exf6 est un échange, pas un fou perdu). L'indice i renvoyé est celui de la prise dans la suite (0 :
// la réponse immédiate), comme ailleurs dans ce fichier.
function lossAfter(move, line, player, maxPly = 10) {
  const loss = mainLoss([move, ...line], player, maxPly + 1);
  return loss && { ...loss, i: loss.i - 1 };
}

// Premier pion du joueur pris par l'adversaire dans les six premiers demi-coups de la suite jouée, sur une case
// où la meilleure suite ne perd rien. Renvoie { square, by } ou null.
function pawnLost(playedMoves, bestMoves, player) {
  const lostIn = (moves) => moves.slice(0, 7).filter((m) => m.color !== player && m.captured === 'p').map((m) => capturedSquare(m));
  const already = new Set(lostIn(bestMoves));
  const m = playedMoves.slice(0, 7).find((x) => x.color !== player && x.captured === 'p' && !already.has(capturedSquare(x)));
  return m ? { square: capturedSquare(m), by: m } : null;
}

// La suite garde-t-elle une prise du joueur (dans les n premiers demi-coups) sur l'une de ces cases ?
const takesOn = (moves, player, squares, n = 6) => moves.slice(0, n).some((m) => m.color === player && m.captured && squares.includes(capturedSquare(m)));

// ---------- 1. Affirmations ----------

// a : arguments de judge ; v : verdict de la version 1 ; extra : { threatRes, occasion }.
export function facts(a, v, extra = {}) {
  const { fenBefore, move, pre, post, prev } = a;
  const player = move.color;
  const opp = other(player);
  const out = [];
  const bestCp = scoreToCp(pre.score);
  const played = v.playedScore || { cp: 0 };
  const playedCp = scoreToCp(played);
  const uci = uciOf(move);
  const isBest = uci === pre.best;
  const bestLine = playLine(fenBefore, pre.pv.length ? pre.pv : [pre.best], 10);
  const playedLine = post ? playLine(move.after, post.pv, 12) : null;
  const line = playedLine ? playedLine.moves : [];
  const bestMove = bestLine.moves[0];
  const before = new Chess(fenBefore);
  const afterMove = new Chess(move.after);

  // État de la partie.
  if (pre.score.mate < 0) {
    out.push({ type: 'mate_unavoidable', n: -pre.score.mate });
    if (played.mate < 0 && -played.mate < -pre.score.mate) out.push({ type: 'mate_shortened', from: -pre.score.mate, to: -played.mate });
  } else if (bestCp <= LOST) out.push({ type: 'position_lost' });
  if (pre.score.mate > 0 && pre.score.mate <= 5 && !(played.mate > 0) && !isBest) {
    out.push({ type: 'mate_missed', n: pre.score.mate, best: bestMove });
  }
  // Un mat lointain dans une position déjà perdue n'apprend rien (« grand danger » pour un mat en 12) : on ne le
  // retient que s'il est court, ou si la position tenait encore.
  if (played.mate < 0 && !(pre.score.mate < 0) && line[0] && (-played.mate <= 5 || bestCp > VERY_LOST_CP)) {
    const n = -played.mate;
    const mline = playLine(move.after, post.pv, 2 * n - 1);
    const pattern = mline.chess.isCheckmate() ? matePattern(mline.chess, mline.moves[mline.moves.length - 1]) : '';
    // Le motif du berger suppose un pion en f7 (ou f2) qui tombe ; sinon on ne le nomme pas.
    const lastMate = mline.moves[mline.moves.length - 1];
    const okPattern = pattern === 'berger' ? !!(lastMate && lastMate.captured === 'p') : !!pattern;
    out.push({ type: 'mate_allowed', n, first: line[0], pattern: okPattern ? pattern : '', took: move.captured && V[move.captured] >= 3 ? move.captured : null });
  }

  // Seul bon coup : la 2e ligne du moteur (MultiPV) est nettement moins bonne. Pas pour une reprise évidente
  // ni pour un coup imposé.
  const lines = pre.lines || [];
  if (isBest && lines[1] && bestCp > LOST && !(pre.score.mate < 0) && before.moves().length > 2
    && !(prev && prev.captured && move.captured && prev.to === move.to)
    && winPct(scoreToCp(lines[0].score)) - winPct(scoreToCp(lines[1].score)) >= ONLY_MOVE_POINTS) {
    out.push({ type: 'only_move' });
  }

  // Sacrifice annoncé par la version 1 : vrai seulement si une pièce est nouvellement offerte et que la position tient.
  if (isBest || v.cls === 'good') {
    const sac = offeredPiece(before, afterMove, move);
    if (sac && bestCp > LOST && playedCp > -150 && !(pre.score.mate < 0) && takesOn(line, opp, [sac.square], 4)) {
      out.push({ type: 'sacrifice', piece: sac.type, square: sac.square });
    }
  }
  if (isBest || !post) return out;

  // Le décompte de matériel n'est retenu que s'il est confirmé par l'écart d'évaluation (comme matOk en v1).
  const cap = (cp) => Math.max(-2000, Math.min(2000, cp));
  const cpLoss = cap(bestCp) - cap(playedCp);
  const dBest = quietDelta(fenBefore, bestLine.moves, player);
  const dPlayed = quietDelta(fenBefore, [move, ...line], player);
  const decided = Math.abs(bestCp) > DECIDED_CP || Math.abs(playedCp) > DECIDED_CP;
  // (Une prise dans les deux premiers demi-coups de la suite est sûre : seul un gain lointain demande la confirmation.)
  const early = lossAfter(move, line, player, 2);
  const matOk = decided || dBest - dPlayed < 1 || cpLoss / 100 >= MAT_RATIO * (dBest - dPlayed) - MAT_SLACK || (!!early && cpLoss / 100 >= 0.5 * V[early.m.captured]);

  // Menace qui existait avant le coup, et que l'adversaire exécute. Celle que le coach a montrée (announced), ou,
  // sans annonce, celle que la recherche « à l'adversaire de jouer » trouve.
  const shown = extra.announced !== undefined;
  const threat = shown ? extra.announced
    : extra.threatRes && !before.inCheck() ? findThreat2(nullMoveFen(fenBefore), extra.threatRes) : null;
  // Pas de reproche si le meilleur coup laisse lui aussi passer la menace (même réponse adverse dans sa suite).
  const bestAllows = pre.pv[1] === (threat && threat.uci);
  // Une menace de prise n'est reprochée que si elle coûte vraiment (un échange de pièces n'est pas une menace).
  const costs = threat && (threat.kind === 'mate' || dPlayed <= dBest - 0.8 || cpLoss >= WORSE_CP);
  if (threat && threat.uci && post.best === threat.uci && v.loss >= IGNORED_POINTS && !bestAllows && costs) {
    out.push({ type: 'threat_ignored', san: line[0] ? line[0].san : null, kind: threat.kind, targets: threat.targets || [], announced: shown });
  }
  if (extra.occasion && v.loss >= IGNORED_POINTS) out.push({ type: 'opportunity_missed', best: bestMove });

  // Perte de matériel dans la suite jouée.
  if (matOk && dPlayed - dBest <= -1 && !(played.mate < 0)) {
    const loss = lossAfter(move, line, player);
    if (loss) {
      const claim = lossCause({ loss, line, move, before, afterMove, player, opp, cpLoss, lossPawns: dBest - dPlayed });
      // Une perte sans motif précis n'est affirmée que si elle tombe aussi dans les autres réponses raisonnables de
      // l'adversaire (lignes MultiPV à moins d'un demi-pion de la meilleure) : sinon elle ne tient qu'à une suite.
      // Sans MultiPV (post.lines absent), on ne sait pas : la perte n'est pas tenue pour robuste.
      const alts = (post.lines || []).slice(1).filter((x) => scoreToCp(post.score) - scoreToCp(x.score) <= ALT_CP);
      claim.robust = !!post.lines && alts.every((x) => {
        const l = lossAfter(move, playLine(move.after, x.pv, 12).moves, player);
        return l && V[l.m.captured] >= V[claim.piece];
      });
      // La pièce que le coach venait de signaler comme attaquée.
      if (shown && threat && claim.square && (threat.targets || []).includes(claim.square) && claim.at === 0) claim.announced = true;
      if (claim.robust || !['line', 'defended_lost'].includes(claim.cause)) out.push(claim);
    }
  }

  // Gain manqué avec le meilleur coup.
  if (matOk && dBest - dPlayed >= 1 && dBest >= 1 && bestMove) {
    const recap = prev && prev.captured && bestMove.captured && bestMove.to === prev.to && !(move.captured && move.to === prev.to);
    if (recap) out.push({ type: 'recapture_missed', piece: bestMove.captured, square: bestMove.to, best: bestMove, gain: dBest });
    else {
      const idea = merits({ fenBefore, bestMove, prev }).find((x) => ['fork', 'discovery', 'skewer', 'pin', 'promote'].includes(x.kind));
      // Le motif doit rapporter dans la suite du moteur : une prise du joueur d'au moins une pièce mineure.
      const pays = bestLine.moves.slice(0, 7).some((m) => m.color === player && m.captured && V[m.captured] >= 3) || idea?.kind === 'promote';
      if (idea && pays) out.push({ type: 'missed_motif', kind: idea.kind, text: idea.text, hint: idea.hint, best: bestMove, gain: dBest });
      else if (bestMove.captured) {
        const at = capturedSquare(bestMove);
        const defended = attackersOf(before, at, opp).length > 0;
        const swap = bestLine.moves[1] && bestLine.moves[1].captured && bestLine.moves[1].to === bestMove.to && V[bestMove.captured] <= V[bestMove.piece];
        if (!swap) out.push({ type: 'missed_capture', piece: bestMove.captured, square: at, free: !defended, best: bestMove, gain: dBest, ep: bestMove.flags.includes('e') });
      }
      if (!out.some((c) => c.type.startsWith('missed_')) && dBest >= 2) {
        // La pièce n'est nommée que si le gain net de la meilleure suite la couvre (une prise reprise aussitôt ne
        // « gagne » pas une tour).
        const won = bestLine.moves.filter((m) => m.color === player && m.captured).map((m) => m.captured).filter((x) => V[x] <= dBest + 0.5);
        out.push({ type: 'missed_gain', best: bestMove, gain: dBest, top: won.sort((x, y) => V[y] - V[x])[0] || null });
      }
    }
  }
  // Motif manqué (fourchette, enfilade…) même quand le coup joué prend aussi quelque chose : le bilan matériel
  // ne départage pas, mais l'écart d'évaluation et le gain de la meilleure suite le confirment.
  if (bestMove && cpLoss >= WORSE_CP && !(played.mate < 0) && !out.some((c) => /^(missed_|recapture_missed)/.test(c.type))) {
    const idea = merits({ fenBefore, bestMove, prev }).find((x) => ['fork', 'discovery', 'skewer', 'pin'].includes(x.kind));
    const pays = bestLine.moves.slice(0, 5).some((m) => m.color === player && m.captured && V[m.captured] >= 3)
      && !bestLine.moves.slice(0, 5).some((m) => m.color === opp && m.captured && V[m.captured] >= 3);
    if (idea && pays) out.push({ type: 'missed_motif', kind: idea.kind, text: idea.text, hint: idea.hint, best: bestMove, gain: dBest });
  }
  // Fourchette adverse que le coup permet : dans la suite jouée, un des trois premiers coups adverses attaque
  // deux pièces du joueur et gagne ensuite une pièce, ce que la meilleure suite évite.
  if (!(played.mate < 0) && v.loss >= IGNORED_POINTS && line.length) {
    for (let i = 0; i < Math.min(line.length, 5); i += 2) {
      const m = line[i];
      const targets = forkTargets(new Chess(m.after), m.to);
      // La fourchette doit rapporter : l'adversaire prend ensuite une pièce d'au moins trois points.
      const pays = line.slice(i + 1, i + 5).some((x) => x.color === opp && x.captured && V[x.captured] >= 3);
      if (targets.length && pays && !bestLine.moves.slice(0, 6).some((x) => x.color === opp && x.san === m.san)) {
        out.push({ type: 'fork_allowed', by: m, at: i, targets: targets.map((x) => x.type) });
        break;
      }
    }
  }
  // Faute d'ouverture du coup joué (dix premiers coups) : pion f qui découvre le roi avant le roque, dame sortie
  // tôt alors que des pièces mineures dorment, cavalier envoyé au bord.
  if (before.moveNumber() <= 10 && !move.captured && !before.inCheck() && cpLoss >= 60) {
    const minorsHome = ['b', 'g'].map((f) => `${f}${player === 'w' ? 1 : 8}`).concat(['c', 'f'].map((f) => `${f}${player === 'w' ? 1 : 8}`))
      .filter((sq) => { const p = before.get(sq); return p && p.color === player && 'nb'.includes(p.type); }).length;
    let fault = null;
    if (move.piece === 'p' && move.from[0] === 'f' && kingSq(before, player) === (player === 'w' ? 'e1' : 'e8')) fault = 'f_pawn';
    else if (move.piece === 'q' && minorsHome >= 3) fault = 'early_queen';
    else if (move.piece === 'n' && 'ah'.includes(move.to[0])) fault = 'knight_rim';
    // Pas de reproche si le meilleur coup fait la même chose (une autre sortie de dame, un autre pion f).
    const same = bestMove && bestMove.piece === move.piece && (fault !== 'f_pawn' || bestMove.from[0] === 'f');
    if (fault && !same) out.push({ type: 'opening_fault', fault, best: bestMove });
  }
  // Promotion adverse que le coup laisse passer : dans la suite jouée, un pion adverse va à dame dans les six
  // premiers demi-coups, ce qui n'arrive pas dans la meilleure suite.
  if (!(played.mate < 0) && v.loss >= IGNORED_POINTS) {
    const promo = line.slice(0, 6).findIndex((m) => m.color === opp && m.promotion);
    if (promo >= 0 && !bestLine.moves.slice(0, 7).some((m) => m.color === opp && m.promotion)) {
      out.push({ type: 'promotion_allowed', by: line[promo], at: promo, square: line[promo].to });
    }
  }
  // L'idée du meilleur coup, quand aucun gain ni perte concrète ne l'explique : ouverture (développer, roquer,
  // le centre), finale (roi actif, opposition, pion passé), colonne ouverte, levier, menace. Décrite par merits
  // (js/principles.js) sur l'échiquier.
  if (bestMove && !out.some((c) => /^(piece_lost|missed_capture|missed_motif|recapture_missed|mate_|promotion_allowed|fork_allowed)/.test(c.type))) {
    const idea = merits({ fenBefore, bestMove, prev }).find((x) => IDEAS.has(x.kind));
    if (idea) out.push({ type: 'best_idea', kind: idea.kind, text: idea.text, hint: idea.hint, best: bestMove });
  }
  // Aucune perte de matériel, mais la position se dégrade nettement : on le dit tel quel.
  if (!out.some((c) => /^(piece_lost|missed_|recapture_missed|mate_|promotion_allowed|fork_allowed)/.test(c.type)) && cpLoss >= WORSE_CP && v.loss >= WORSE_POINTS) {
    out.push({ type: 'position_worse', from: pre.score, to: played, best: bestMove, pos: positional(bestLine.moves, [move, ...line], player, before),
      // Un pion peut quand même tomber (perte non confirmée par toutes les défenses) : alors pas de « tu ne perds rien ».
      noMaterial: dPlayed >= dBest - 0.5,
      // Le pion qui tombe dans la suite jouée (et pas dans la meilleure), quand la perte est d'au moins un pion.
      pawn: dPlayed <= dBest - 0.8 && dPlayed > dBest - 2 ? pawnLost([move, ...line], bestLine.moves, player) : null });
  }
  return out;
}

// Pièce de valeur nouvellement offerte par le coup : celle qui vient de jouer, ou une autre qui n'était pas
// déjà en prise avant. Une pièce déjà perdue avant le coup n'est pas un sacrifice.
function offeredPiece(before, after, move) {
  const took = move.captured ? V[move.captured] : 0;
  const takes = after.moves({ verbose: true }).filter((m) => m.captured);
  const offered = (p) => V[p.type] >= 3 && V[p.type] > took && enPrise(after, p) && takes.some((m) => m.to === p.square);
  const moved = { square: move.to, type: move.promotion || move.piece, color: move.color };
  if (offered(moved)) {
    // Une pièce qui fuyait une attaque (déjà en prise sur sa case de départ) n'est pas offerte : elle était perdue.
    const was = before.get(move.from);
    if (was && enPrise(before, { ...was, square: move.from }) && !canBeSaved(before, move.from)) return null;
    return moved;
  }
  return after.board().flat().filter((p) => p && p.color === move.color && p.type !== 'k' && p.square !== move.to && offered(p)
    && !(before.get(p.square) && enPrise(before, { ...before.get(p.square), square: p.square })))
    .sort((x, y) => V[y.type] - V[x.type])[0] || null;
}

// Pourquoi la pièce tombe-t-elle ? Chaque cause est vérifiée ; sans cause sûre, on décrit simplement la suite.
function lossCause({ loss, line, move, before, afterMove, player, opp, cpLoss, lossPawns }) {
  const { m, i } = loss;
  const sq = capturedSquare(m);
  const victim = { square: sq, type: m.captured, color: player };
  // La case n'est nommée que si la pièce y est déjà après le coup (elle peut y arriver plus tard dans la suite).
  const there = afterMove.get(sq);
  const placed = !!there && there.color === player && there.type === m.captured;
  const base = { type: 'piece_lost', piece: m.captured, square: placed ? sq : null, by: m, at: i, first: line[0], back: loss.back, worse: cpLoss / 100 >= V[m.captured] + 3 && lossPawns < V[m.captured] + 3 };
  const reply = line[0];
  const afterReply = new Chess(reply.after);
  if (i === 0) {
    // Les reprises possibles mènent-elles toutes à un mat rapide ? Alors la pièce ne se reprend pas.
    const recaps = afterReply.moves({ verbose: true }).filter((r) => r.to === m.to);
    if (recaps.length) {
      const mated = recaps.map((r) => ({ r, mate: quickMate(new Chess(r.after)) }));
      if (mated.every((x) => x.mate)) return { ...base, cause: 'recapture_mated', recapture: mated[0].r, mate: mated[0].mate };
    }
    if (sq === move.to) return { ...base, cause: enPrise(afterMove, victim) ? 'hanging_moved' : 'defended_lost' };
    const was = before.get(sq);
    if (was && was.color === player && was.type === m.captured && enPrise(before, { ...was, square: sq })) return { ...base, cause: 'left_hanging' };
    const pin = pins(afterMove, player).find((x) => x.square === sq);
    if (pin) return { ...base, cause: 'pinned', pinBy: pin.by, pinByType: pin.byType };
    return { ...base, cause: enPrise(afterMove, victim) ? 'exposed' : 'defended_lost' };
  }
  // La pièce tombe plus tard : le coup adverse qui prépare la prise (la première réponse, ou le coup adverse
  // juste avant la prise). La pièce visée est celle qui se trouve, à ce moment-là, sur la case de la prise.
  const keys = [0, i - 2].filter((k, j, arr) => k >= 0 && arr.indexOf(k) === j && line[k] && line[k].color === opp);
  for (const k of keys) {
    const key = line[k];
    const pos0 = new Chess(k === 0 ? move.after : line[k - 1].after);
    const pos1 = new Chess(key.after);
    // La pièce prise plus tard doit déjà être sur sa case à ce moment-là.
    const there1 = pos1.get(sq);
    const onSq = !!there1 && there1.color === player && there1.type === m.captured;
    const king = kingSq(pos1, player);
    if (onSq && pos1.inCheck() && attackersOf(pos1, king, opp).some((s) => s !== key.to) && pos1.attackers(sq, opp).includes(key.to)) {
      return { ...base, cause: 'discovered_check', key, keyAt: k };
    }
    const fork = forkTargets(pos1, key.to);
    if (fork.some((p) => p.square === sq)) return { ...base, cause: 'fork', key, keyAt: k, targets: fork };
    const disc = discovery(pos0, pos1, key);
    if (disc && disc.target.square === sq) return { ...base, cause: 'discovery', key, keyAt: k, byType: disc.byType };
    const sk = skewer(pos1, key.to);
    if (sk && (sk.back.square === sq || sk.front.square === sq)) return { ...base, cause: 'skewer', key, keyAt: k, skFront: sk.front, skBack: sk.back };
    const pinned = newPin(pos0, pos1, key);
    if (pinned && pinned.square === sq) return { ...base, cause: 'pin', key, keyAt: k, behind: pinned.behind };
  }
  const atSq = afterReply.get(sq);
  if (atSq && atSq.color === player && atSq.type === m.captured && afterReply.attackers(sq, opp).includes(reply.to) && !afterReply.inCheck()) {
    if (canBeSaved(afterReply, sq) === null) return { ...base, cause: 'cannot_save', key: reply, keyAt: 0 };
  }
  return { ...base, cause: 'line' };
}

// ---------- Indicateurs de position (pertes sans matériel) ----------

// Indicateurs simples, du point de vue de me : cases autour de son roi contrôlées par l'adversaire, pions
// passés adverses (aucun de ses pions ne peut les arrêter), pions isolés et doublés, nombre de coups possibles.
function features(chess, me) {
  const them = other(me);
  const all = chess.board().flat().filter(Boolean);
  const king = kingSq(chess, me);
  let zone = 0;
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      const sq = sqAt(fileOf(king) + df, rankOf(king) + dr);
      if (sq && chess.isAttacked(sq, them)) zone++;
    }
  }
  const pawns = (c) => all.filter((p) => p.type === 'p' && p.color === c);
  const passedOf = (c) => pawns(c).filter((p) => {
    const dir = c === 'w' ? 1 : -1;
    return !pawns(other(c)).some((q) => Math.abs(fileOf(q.square) - fileOf(p.square)) <= 1 && (rankOf(q.square) - rankOf(p.square)) * dir > 0);
  });
  // Un pion passé adverse compte s'il a passé le milieu de l'échiquier.
  const passed = passedOf(them).filter((p) => (them === 'w' ? rankOf(p.square) >= 5 : rankOf(p.square) <= 4)).map((p) => p.square);
  const files = pawns(me).map((p) => fileOf(p.square));
  const doubled = files.length - new Set(files).size;
  const isolated = pawns(me).filter((p) => !files.includes(fileOf(p.square) - 1) && !files.includes(fileOf(p.square) + 1)).map((p) => p.square);
  return { zone, passed, doubled, isolated, mob: mobility(chess.fen(), me) };
}

// Ce qui change le plus, à même distance dans les deux suites (meilleure et jouée), au détriment du joueur.
// Renvoie { kind, from, to, square } ou null : chaque valeur est calculée sur l'échiquier.
// start : position avant le coup ; un pion déjà isolé ou passé avant le coup ne compte pas comme nouveau.
function positional(bestMoves, playedMoves, player, start = null) {
  let n = Math.min(bestMoves.length, playedMoves.length, 8);
  if (n % 2) n--;
  if (n < 2) return null;
  const b = features(new Chess(bestMoves[n - 1].after), player);
  const p = features(new Chess(playedMoves[n - 1].after), player);
  if (start) {
    const s0 = features(start, player);
    p.passed = p.passed.filter((sq) => !s0.passed.some((x) => x[0] === sq[0]));
    p.isolated = p.isolated.filter((sq) => !s0.isolated.some((x) => x[0] === sq[0]));
  }
  if (p.zone - b.zone >= 2 && p.zone >= 3) return { kind: 'king', from: b.zone, to: p.zone };
  const newPassed = p.passed.filter((sq) => !b.passed.some((x) => x[0] === sq[0]));
  if (newPassed.length && p.passed.length > b.passed.length) return { kind: 'passed', square: newPassed[0] };
  if (b.mob != null && p.mob != null && b.mob - p.mob >= 6 && p.mob <= 0.8 * b.mob) return { kind: 'activity', from: b.mob, to: p.mob };
  const newIso = p.isolated.filter((sq) => !b.isolated.some((x) => x[0] === sq[0]));
  if (newIso.length && p.isolated.length > b.isolated.length) return { kind: 'isolated', square: newIso[0] };
  if (p.doubled > b.doubled) return { kind: 'doubled' };
  return null;
}

// À quel demi-coup de la suite jouée se situe ce que l'affirmation raconte (0 : la réponse immédiate).
// Les causes « directes » d'une perte se voient dès la réponse adverse.
const DIRECT = new Set(['hanging_moved', 'left_hanging', 'exposed', 'defended_lost']);
export function horizonOf(c) {
  if (c.type === 'piece_lost' || c.type === 'also_lost') {
    if (DIRECT.has(c.cause) && c.at === 0) return 0;
    if (c.keyAt != null && c.cause !== 'cannot_save') return c.keyAt;
    return c.at;
  }
  if (c.type === 'mate_allowed') return 2 * c.n - 2;
  if (c.type === 'mate_missed') return 2 * c.n - 2;
  if (c.type === 'missed_motif') return c.kind === 'fork' ? 0 : 2;
  if (c.type === 'missed_gain') return 2;
  if (c.type === 'position_worse') return 4;
  if (c.type === 'promotion_allowed' || c.type === 'fork_allowed') return c.at;
  if (c.type === 'threat_ignored') return 0;
  return 0;
}
// L'affirmation peut-elle être expliquée en détail à ce niveau ? Au niveau débutant, une perte ne s'explique
// que par une cause qui se voit sur l'échiquier tout de suite (pièce en prise, fourchette directe) ; les autres
// (clouage, enfilade, découverte, reprise qui mène au mat…) sont dites « un peu plus loin ».
function within(c, explain) {
  if (explain === 'full') return true;
  if (explain === 'simple' && (c.type === 'piece_lost' || c.type === 'also_lost')) {
    return (DIRECT.has(c.cause) && c.at === 0) || (c.cause === 'fork' && c.keyAt === 0);
  }
  return horizonOf(c) <= (explain === 'medium' ? 2 : 0);
}

// Thème d'erreur (js/review.js, ERROR_THEMES) de l'affirmation.
export function themeOf(c) {
  switch (c.type) {
    case 'mate_allowed': case 'mate_missed': return 'mate';
    case 'piece_lost': return { fork: 'fork', pin: 'pin', pinned: 'pin', skewer: 'skewer', discovery: 'discovery', discovered_check: 'discovery' }[c.cause] || 'hanging';
    case 'recapture_missed': case 'missed_capture': case 'missed_gain': return 'missed';
    case 'missed_motif': return ['fork', 'pin', 'skewer', 'discovery'].includes(c.kind) ? c.kind : 'missed';
    case 'position_worse': return 'position';
    case 'promotion_allowed': return 'endgame';
    case 'fork_allowed': return 'fork';
    case 'opening_fault': return 'opening';
    case 'threat_ignored': return { mate: 'mate', fork: 'fork', pin: 'pin', skewer: 'skewer', trapped: 'trap', promote: 'endgame' }[c.kind] || 'hanging';
    case 'best_idea': return OPENING_IDEAS.has(c.kind) ? 'opening' : ENDGAME_IDEAS.has(c.kind) ? 'endgame' : 'position';
    case 'opportunity_missed': return 'missed';
    default: return null;
  }
}

// ---------- 2. Choix de ce qu'on dit ----------

const PRIORITY = ['mate_allowed', 'mate_missed', 'piece_lost', 'fork_allowed', 'promotion_allowed', 'recapture_missed', 'missed_motif', 'missed_capture', 'threat_ignored', 'missed_gain', 'opening_fault', 'best_idea', 'position_worse', 'opportunity_missed'];

// claims : affirmations vérifiées ; ctx : { cls, loss, help, memory }. Renvoie { main, extra[] } ou null
// (rien de concret : on garde l'explication de la version 1 si elle est tactique, voir judge2).
export function select(claims, ctx) {
  const has = (type) => claims.find((c) => c.type === type);
  let main = null;
  for (const type of PRIORITY) { main = has(type); if (main) break; }
  if (!main) return null;
  // Un gain sans pièce nommée (« gagnait du matériel ») cède la place à l'idée du meilleur coup, plus parlante.
  if (main.type === 'missed_gain' && !main.top && has('best_idea')) main = has('best_idea');
  // Une perte trop lointaine pour le niveau (ctx.explain) cède la place à une leçon proche : prise gratuite,
  // reprise, fourchette permise ou menace ignorée.
  if (main.type === 'piece_lost' && ctx.explain && ctx.explain !== 'full' && !within(main, ctx.explain)) {
    const near = ['fork_allowed', 'recapture_missed', 'missed_capture', 'missed_motif', 'threat_ignored'].map(has).find((c) => c && within(c, ctx.explain === 'simple' ? 'medium' : ctx.explain));
    if (near) main = near;
  }
  const extra = [];
  // Le gain manqué passe devant la pièce perdue s'il rapportait au moins autant, ou si le coach venait
  // d'annoncer l'occasion : c'est la leçon du coup. La pièce perdue est alors dite en second.
  const missed = claims.find((c) => /^(missed_|recapture_missed)/.test(c.type));
  // Le thème que l'élève travaille (ctx.focus) départage.
  const focusMissed = ctx.focus && themeOf(missed || {}) === ctx.focus && themeOf(main) !== ctx.focus;
  const focusLoss = ctx.focus && themeOf(main) === ctx.focus;
  // Un gain vague (missed_gain) ne passe jamais devant une pièce perdue : c'est elle, la leçon concrète.
  if (main.type === 'piece_lost' && missed && missed.type !== 'missed_gain' && !focusLoss && (missed.gain >= V[main.piece] || has('opportunity_missed') || focusMissed)) {
    extra.push({ ...main, type: 'also_lost' });
    main = missed;
  }
  const threat = has('threat_ignored');
  if (threat && main !== threat && ['piece_lost', 'mate_allowed', 'fork_allowed'].includes(main.type)) extra.push(threat);
  // L'occasion que le coach venait d'annoncer est toujours rappelée, quelle que soit la leçon principale.
  if (main.type !== 'opportunity_missed' && has('opportunity_missed')) extra.push(has('opportunity_missed'));
  return { main, extra };
}

// ---------- 3. Les mots ----------

const pron = (type) => (P(type).poss === 'ta' ? t`la` : t`le`);

function renderLoss(c) {
  const p = P(c.piece);
  // Le coup clé est la réponse immédiate (« Ton coup permet… ») ou vient plus tard (« Dans la suite, … »).
  const now = c.key === c.first;
  const either = (first, later) => (now ? first : later);
  const by = B(c.by.san);
  const where = c.square ? t`${p.poss} ${p.name} en ${c.square}` : t`${p.poss} ${p.name}`;
  let s;
  switch (c.cause) {
    case 'recapture_mated':
      s = t`L'adversaire prend ${where} avec ${by}, et tu ne peux pas reprendre : après ${B(c.recapture.san)}, il ferait mat avec ${B(c.mate.san)}.`;
      break;
    case 'hanging_moved':
      s = c.piece === 'p' ? t`Le pion que tu viens de jouer n'est pas défendu : l'adversaire peut le prendre avec ${by}.`
        : t`La pièce que tu viens de jouer n'est pas en sécurité : l'adversaire peut prendre ${p.poss} ${p.name} avec ${by}.`;
      break;
    case 'left_hanging':
      s = t`${CAP(where)} était déjà attaqué${p.e}, et ton coup ne règle pas le problème : l'adversaire peut jouer ${by}.`;
      break;
    case 'exposed':
      s = t`Ton coup laisse ${where} en prise : l'adversaire peut jouer ${by}.`;
      break;
    case 'pinned': {
      const q = P(c.pinByType);
      s = t`${CAP(where)} est cloué${p.e} par ${q.art} ${q.name} en ${c.pinBy} : l'adversaire en profite avec ${by}.`;
      break;
    }
    case 'defended_lost':
      s = t`${CAP(where)} a l'air défendu${p.e}, mais l'adversaire ${pron(c.piece)} gagne quand même (${by}) : compte bien les attaquants et les défenseurs.`;
      break;
    case 'discovered_check':
      s = either(t`Ton coup permet ${B(c.key.san)}, un échec à la découverte : pendant que tu pares l'échec, l'adversaire prend ${where}.`,
        t`Dans la suite, ${B(c.key.san)} est un échec à la découverte : pendant que tu pares l'échec, l'adversaire prend ${where}.`);
      break;
    case 'fork':
      s = either(t`Ton coup permet ${B(c.key.san)}, une fourchette : la pièce attaque à la fois plusieurs de tes pièces, et ${where} tombe.`,
        t`Dans la suite, ${B(c.key.san)} est une fourchette : la pièce attaque à la fois plusieurs de tes pièces, et ${where} tombe.`);
      break;
    case 'discovery':
      s = either(t`Ton coup permet ${B(c.key.san)}, une attaque à la découverte : en bougeant, la pièce adverse en dégage une autre, et ${where} tombe.`,
        t`Dans la suite, ${B(c.key.san)} est une attaque à la découverte : en bougeant, la pièce adverse en dégage une autre, et ${where} tombe.`);
      break;
    case 'skewer':
      s = either(t`Ton coup permet ${B(c.key.san)}, une enfilade : ${where} tombe derrière la pièce qui doit s'écarter.`,
        t`Dans la suite, ${B(c.key.san)} est une enfilade : ${where} tombe derrière la pièce qui doit s'écarter.`);
      break;
    case 'pin':
      s = either(t`Ton coup permet ${B(c.key.san)}, un clouage : ${where} ne peut plus bouger, et l'adversaire ${pron(c.piece)} gagne avec ${by}.`,
        t`Dans la suite, ${B(c.key.san)} est un clouage : ${where} ne peut plus bouger, et l'adversaire ${pron(c.piece)} gagne avec ${by}.`);
      break;
    case 'cannot_save':
      s = t`Ton coup permet ${B(c.key.san)}, qui attaque ${where} : tu ne peux plus ${pron(c.piece)} sauver.`;
      break;
    default:
      s = t`Dans la suite, l'adversaire gagne ${where} avec ${by}.`;
  }
  if (c.back) s += ` ${t`Tu récupères ${P(c.back).un} ${P(c.back).name} en échange, mais le bilan reste en ta défaveur.`}`;
  else if (c.worse) s += ` ${t`Et ce n'est pas tout : la suite te coûte encore davantage.`}`;
  return s;
}

function renderMain(c, hide) {
  switch (c.type) {
    case 'mate_allowed': {
      const fs = B(c.first.san);
      let s = c.took
        ? (c.n === 1 ? t`Attention aux cadeaux : en prenant ${P(c.took).art} ${P(c.took).name}, tu permets un mat en 1 : ${fs}.`
          : t`Attention aux cadeaux : en prenant ${P(c.took).art} ${P(c.took).name}, tu permets un mat en ${c.n}, qui commence par ${fs}.`)
        : (c.n === 1 ? t`Ton coup permet un mat en 1 : ${fs}.` : t`Ton coup permet un mat en ${c.n}, qui commence par ${fs}.`);
      if (c.pattern === 'couloir') s += ` ${t`C'est le mat du couloir : ton roi est enfermé derrière ses propres pions. Pense à lui donner une case de fuite.`}`;
      if (c.pattern === 'berger') s += ` ${t`C'est le mat du berger : la dame, soutenue par une autre pièce, prend le pion f, le point faible du début de partie.`}`;
      return s;
    }
    case 'mate_missed':
      return hide ? t`Tu avais un mat en ${c.n}. Reprends ton coup et cherche-le !` : t`Tu avais un mat en ${c.n} en commençant par ${B(c.best.san)}.`;
    case 'piece_lost': return renderLoss(c);
    case 'recapture_missed': {
      const p = P(c.piece);
      return hide ? t`L'adversaire vient de te prendre ${p.un} ${p.name} : tu pouvais ${pron(c.piece)} reprendre.`
        : t`Il fallait reprendre ${p.art} ${p.name} en ${c.square} avec ${B(c.best.san)} : sans cela, l'échange te coûte du matériel.`;
    }
    case 'missed_motif': return hide ? c.hint : c.text;
    case 'missed_capture': {
      const p = P(c.piece);
      if (c.ep) return hide ? t`Tu pouvais prendre un pion en passant. Cherche-le !` : t`Tu pouvais prendre le pion en passant avec ${B(c.best.san)} : un pion qui avance de deux cases à côté du tien peut être pris comme s'il n'avait avancé que d'une.`;
      if (hide) return c.free ? t`Une pièce adverse n'était pas défendue : tu pouvais la prendre.` : t`Tu pouvais gagner du matériel dans cette position.`;
      return c.free ? t`${CAP(p.art)} ${p.name} en ${c.square} n'était pas défendu${p.e} : tu pouvais ${pron(c.piece)} prendre avec ${B(c.best.san)}.`
        : t`Tu pouvais capturer ${p.art} ${p.name} en ${c.square} avec ${B(c.best.san)}.`;
    }
    case 'missed_gain':
      if (hide) return t`Tu pouvais gagner du matériel dans cette position.`;
      return c.top ? t`${B(c.best.san)} permettait de gagner ${P(c.top).un} ${P(c.top).name} dans la suite.` : t`${B(c.best.san)} permettait de gagner du matériel.`;
    case 'fork_allowed': {
      const names = c.targets.map((x) => t`${P(x).poss} ${P(x).name}`);
      const both = names.length > 1 ? `${names.slice(0, -1).join(t`, `)}${t` et `}${names[names.length - 1]}` : names[0];
      return c.at === 0 ? t`Ton coup permet une fourchette : ${B(c.by.san)} attaque à la fois ${both}.`
        : t`Ton coup permet une fourchette un peu plus loin : ${B(c.by.san)} attaquera à la fois ${both}.`;
    }
    case 'opening_fault':
      return OPENING_FAULT[c.fault]();
    case 'promotion_allowed':
      return t`Ton coup laisse passer un pion adverse : il va à dame en ${c.square} (${B(c.by.san)}).`;
    case 'best_idea':
      return hide ? c.hint : c.text;
    case 'threat_ignored': {
      const said = c.announced ? ` ${t`C'était la menace que je t'avais signalée.`}` : '';
      return hide || !c.san ? t`Ton coup laisse passer la menace de l'adversaire : regarde ce qu'il peut jouer maintenant.${said}`
        : t`Ton coup laisse passer la menace de l'adversaire : ${B(c.san)}.${said}`;
    }
    case 'opportunity_missed':
      return hide ? t`L'adversaire venait de se tromper : reprends ton coup et cherche comment en profiter.`
        : t`L'adversaire venait de se tromper, et ${B(c.best.san)} en profitait : regarde la meilleure suite.`;
    case 'position_worse': {
      // Un pion qui tombe est plus concret qu'une raison de position.
      if (c.pawn) return hide ? t`Ton coup coûte un pion : cherche lequel l'adversaire va gagner.` : t`Ton coup coûte un pion : dans la suite, l'adversaire prend ton pion en ${c.pawn.square} (${B(c.pawn.by.san)}).`;
      const why = c.pos ? renderPositional(c.pos, hide ? null : c.best) : '';
      if (why) return why;
      if (!c.noMaterial) return hide ? t`Il y avait mieux dans cette position : cherche un coup plus actif.` : t`${B(c.best.san)} était plus précis : compare les deux suites.`;
      return hide ? t`Tu ne perds pas de matériel au bout du compte, mais ta position se dégrade nettement : il y avait beaucoup mieux. Cherche-le !`
        : t`Tu ne perds pas de matériel au bout du compte, mais ta position se dégrade nettement. ${B(c.best.san)} était bien plus solide : regarde la meilleure suite.`;
    }
    default: return '';
  }
}

// Ce qui se dégrade sans perte de matériel (voir positional). best : meilleur coup, ou null s'il reste à chercher.
function renderPositional(pos, best) {
  const alt = best ? t` (avec ${B(best.san)}, ce n'était pas le cas)` : '';
  switch (pos.kind) {
    case 'king':
      return best ? t`Ta position se dégrade : dans la suite, ton roi devient plus exposé. L'adversaire contrôle ${pos.to} cases autour de lui, contre ${pos.from} avec ${B(best.san)}.`
        : t`Ta position se dégrade : dans la suite, ton roi devient plus exposé. Cherche un coup qui le garde à l'abri !`;
    case 'passed':
      return t`Ta position se dégrade : dans la suite, l'adversaire obtient un pion passé en ${pos.square}, qu'aucun de tes pions ne peut plus arrêter${alt}.`;
    case 'activity':
      return best ? t`Ta position se dégrade : dans la suite, tes pièces ont beaucoup moins de place (${pos.to} coups possibles, contre ${pos.from} avec ${B(best.san)}).`
        : t`Ta position se dégrade : dans la suite, tes pièces ont beaucoup moins de place. Cherche un coup qui les garde actives !`;
    case 'isolated':
      return t`Ta position se dégrade : dans la suite, ton pion en ${pos.square} se retrouve isolé, sans pion voisin pour le protéger${alt}.`;
    case 'doubled':
      return t`Ta position se dégrade : dans la suite, tu te retrouves avec deux pions sur la même colonne, qui se gênent${alt}.`;
    default: return '';
  }
}

// ---------- Version simple (débutants) ----------

// Le bon réflexe à prendre, selon ce qui s'est passé. Toujours formulé positivement.
// Fautes d'ouverture du coup joué (affirmation opening_fault).
const OPENING_FAULT = {
  f_pawn: () => t`Avancer le pion f si tôt découvre ton roi : développe plutôt une pièce, puis roque.`,
  early_queen: () => t`Ta dame sort trop tôt : l'adversaire va la chasser en développant ses pièces. Sors d'abord tes cavaliers et tes fous.`,
  knight_rim: () => t`Un cavalier au bord de l'échiquier contrôle peu de cases : vers le centre, il est bien plus fort.`,
};

const HABITS = {
  protect: () => t`Le bon réflexe : avant de jouer, demande-toi si ta pièce sera protégée.`,
  attacked: () => t`Le bon réflexe : avant de jouer, regarde si une de tes pièces est attaquée.`,
  double: () => t`Le bon réflexe : avant de jouer, regarde si l'adversaire peut attaquer deux pièces à la fois.`,
  checks: () => t`Le bon réflexe : avant de jouer, regarde tous les échecs que l'adversaire peut faire.`,
  mine: () => t`Le bon réflexe : regarde toujours tes échecs, l'un d'eux peut faire mat.`,
  recapture: () => t`Le bon réflexe : quand l'adversaire prend, regarde d'abord si tu peux reprendre.`,
  free: () => t`Le bon réflexe : à chaque coup, regarde si une pièce adverse est sans protection.`,
  forks: () => t`Le bon réflexe : cherche les coups qui attaquent deux pièces à la fois.`,
  look: () => t`Le bon réflexe : avant de jouer, regarde ce que l'adversaire peut répondre.`,
  captures: () => t`Le bon réflexe : avant de jouer, passe en revue toutes tes prises et tous tes échecs.`,
};

// Une idée, une phrase courte et le bon réflexe. Les coups sont montrés par les flèches (rouge : la réponse
// adverse, verte : le meilleur coup), pas écrits. hide : le meilleur coup reste à chercher.
// again : la même idée a déjà été dite dans la partie (on varie la phrase).
function renderSimple(c, hide, again = 0) {
  const p = c.piece ? P(c.piece) : null;
  const seeBest = hide ? t`Cherche le bon coup !` : t`La flèche verte te montre le bon coup.`;
  const pron2 = c.piece ? pron(c.piece) : t`le`;
  switch (c.type) {
    case 'mate_allowed':
      if (c.n === 1) return [t`Attention : après ton coup, l'adversaire peut faire échec et mat (flèche rouge).`, HABITS.checks()];
      return [[t`Attention : après ton coup, ton roi est en grand danger. L'adversaire peut forcer le mat.`,
        t`Ton roi est encore en danger : l'adversaire peut forcer le mat.`, t`Attention à ton roi : l'adversaire peut toujours forcer le mat.`][again % 3],
      again ? t`Regarde ses échecs avant chaque coup.` : HABITS.checks()];
    case 'mate_missed':
      return c.n === 1 ? [t`Tu pouvais faire échec et mat en un coup ! ${seeBest}`, HABITS.mine()]
        : [t`Tu avais une attaque gagnante contre le roi adverse. ${seeBest}`, HABITS.mine()];
    case 'piece_lost': {
      if (!within(c, 'simple')) {
        return [c.piece === 'p' ? t`Ce coup te fait perdre un pion un peu plus loin.` : t`Ce coup te fait perdre ${p.poss} ${p.name} un peu plus loin.`,
          hide ? t`Cherche un coup plus sûr !` : t`La flèche verte montre un coup plus sûr.`];
      }
      if (c.cause === 'fork') return [t`Après ton coup, l'adversaire peut attaquer deux pièces à la fois (flèche rouge) : c'est une fourchette.`, HABITS.double()];
      const habit = c.announced ? t`Je te l'avais signalé : regarde bien ces avertissements, tu vas y arriver !` : null;
      if (c.cause === 'left_hanging') return [t`${CAP(p.poss)} ${p.name} était déjà attaqué${p.e} : l'adversaire peut ${pron2} prendre (flèche rouge).`, habit || HABITS.attacked()];
      if (c.cause === 'defended_lost') return [t`${CAP(p.poss)} ${p.name} semble protégé${p.e}, mais l'adversaire ${pron2} gagne quand même (flèche rouge).`, HABITS.protect()];
      if (c.cause === 'hanging_moved') {
        return [c.piece === 'p' ? t`Ce pion n'est pas protégé : l'adversaire peut le prendre (flèche rouge).`
          : t`${CAP(p.poss)} ${p.name} n'est pas protégé${p.e} sur sa nouvelle case : l'adversaire peut ${pron2} prendre (flèche rouge).`, HABITS.protect()];
      }
      return [t`Ton coup laisse ${p.poss} ${p.name} sans protection : l'adversaire peut ${pron2} prendre (flèche rouge).`, habit || HABITS.protect()];
    }
    case 'recapture_missed':
      return [t`L'adversaire venait de prendre : tu pouvais reprendre ${p.art} ${p.name}. ${seeBest}`, HABITS.recapture()];
    case 'missed_capture':
      if (c.ep) return [t`Tu pouvais prendre un pion en passant. ${seeBest}`, HABITS.captures()];
      return c.free ? [t`${CAP(p.art)} ${p.name} adverse n'était pas protégé${p.e} : tu pouvais ${pron2} prendre gratuitement. ${seeBest}`, HABITS.free()]
        : [t`Tu pouvais prendre ${p.art} ${p.name} adverse et gagner du matériel. ${seeBest}`, HABITS.captures()];
    case 'missed_motif':
      if (c.kind === 'fork') return [t`Tu pouvais attaquer deux pièces à la fois : c'est une fourchette. ${seeBest}`, HABITS.forks()];
      return [t`Tu pouvais gagner du matériel. ${seeBest}`, HABITS.captures()];
    case 'missed_gain':
      return [t`Tu pouvais gagner du matériel. ${seeBest}`, HABITS.captures()];
    case 'fork_allowed':
      // La flèche rouge ne montre que la réponse immédiate (errorVerdict) : plus loin, pas de flèche à citer.
      return [c.at === 0 ? t`Après ton coup, l'adversaire peut attaquer deux de tes pièces à la fois (flèche rouge) : c'est une fourchette.`
        : t`Après ton coup, l'adversaire pourra bientôt attaquer deux de tes pièces à la fois : c'est une fourchette.`, HABITS.double()];
    case 'opening_fault':
      return [OPENING_FAULT[c.fault](), hide ? t`Cherche le bon coup !` : t`La flèche verte te montre le bon coup.`];
    case 'promotion_allowed':
      return [t`Après ton coup, un pion adverse peut aller à dame.`, t`Le bon réflexe : surveille les pions adverses qui approchent de ta dernière rangée.`];
    case 'threat_ignored':
      return [t`Ton coup laisse passer la menace de l'adversaire (flèche rouge).`,
        c.announced ? t`C'était la menace que je t'avais signalée : regarde bien ces avertissements, tu vas y arriver !` : HABITS.look()];
    case 'best_idea':
      return [c.hint, hide ? t`Cherche le bon coup !` : t`La flèche verte te montre le bon coup.`];
    case 'opportunity_missed':
      return [t`L'adversaire venait de se tromper : tu pouvais en profiter.`, seeBest];
    case 'position_worse': {
      if (c.pawn) return [t`Ce coup laisse un de tes pions sans défense : l'adversaire peut le gagner.`, HABITS.protect()];
      const what = c.pos && { king: t`Après ce coup, ton roi est moins bien protégé.`, passed: t`Après ce coup, un pion adverse peut filer vers la dame.`, activity: t`Après ce coup, tes pièces ont moins de place pour bouger.` }[c.pos.kind];
      return [what || t`Il y avait un coup plus solide.`, hide ? t`Cherche le bon coup !` : t`La flèche verte montre un coup plus solide.`];
    }
    default: return [''];
  }
}

// encourage : niveaux débutant et novice, où le coach reste positif (le bon réflexe à prendre, pas le reproche).
function renderExtra(c, help, encourage) {
  if (c.type === 'threat_ignored') {
    if (c.announced && encourage) return t`C'était la menace que je t'avais signalée : regarde bien ces avertissements, tu vas y arriver !`;
    if (c.announced) return t`C'était la menace que je t'avais signalée.`;
    if (encourage) return t`Le bon réflexe à prendre : avant chaque coup, regarde ce que menace l'adversaire. Tu vas y arriver !`;
    return help === 'warn' || help === 'ask' || help === 'serious'
      ? t`C'était la menace à surveiller avant de jouer.`
      : t`Avant de jouer, demande-toi toujours ce que menace le dernier coup adverse.`;
  }
  if (c.type === 'opportunity_missed') {
    return encourage ? t`L'adversaire t'avait laissé une occasion : avec un peu d'entraînement, tu la verras la prochaine fois !`
      : t`L'adversaire venait de se tromper : c'était le moment d'en profiter.`;
  }
  if (c.type === 'also_lost') { const p = P(c.piece); return t`En plus, ton coup te coûte ${p.poss} ${p.name} (${B(c.by.san)}).`; }
  if (c.type === 'piece_lost' && c.announced) return t`Je te l'avais signalé avant ton coup.`;
  return '';
}

// Phrases d'état, variées et dites une seule fois en détail par partie (memory).
const LOST_FIRST = () => t`Ta position est très difficile. Ne lâche rien : cherche les échecs et les pièges, l'adversaire peut encore se tromper.`;
const LOST_AGAIN = () => [t`Bonne défense.`, t`Coup correct : tu compliques la tâche de l'adversaire.`, t`Tu tiens bon.`, t`Bien, continue à chercher des ressources.`];
const MATE_FIRST = (n) => t`Le mat ne peut plus être évité (mat en ${n}). Défends-toi le plus longtemps possible : chaque coup compte.`;
const MATE_AGAIN = () => [t`Tu retardes le mat autant que possible.`, t`Bonne défense, c'est la plus tenace.`, t`Tu tiens le plus longtemps possible.`];
const pickNext = (list, memory, key) => { memory[key] = (memory[key] || 0) + 1; return list[(memory[key] - 1) % list.length]; };

// Bons réflexes repérés sur un bon coup (débutants et novices) : menace parée, pièce mise à l'abri, prise
// gratuite vue. Chacun vérifié sur l'échiquier ; le coach les compte dans la partie pour souligner le progrès.
// v : verdict de la version 1 (son évaluation après le coup confirme qu'un mat menacé n'existe plus).
function habitOf(a, extra, v) {
  const { fenBefore, move } = a;
  const before = new Chess(fenBefore);
  const after = new Chess(move.after);
  const me = move.color;
  const opp = other(me);
  const th = extra.announced;
  // Menace parée : le coup menacé n'est plus possible, la pièce visée s'est écartée, ou le mat menacé ne marche plus.
  if (th && th.uci && !th.simple) {
    const legal = after.moves({ verbose: true }).find((m) => uciOf(m) === th.uci);
    const target = (th.targets || [])[0];
    const fled = !!target && move.from === target;
    // Mat menacé : paré seulement si le moteur ne voit plus de mat contre le joueur après son coup (quickMate
    // ne voit que les mats courts).
    if (th.kind === 'mate') {
      // Évaluation après le coup : pour le meilleur coup, judge ne donne pas de vrai score (playedScore vaut
      // { cp: 0 }) ; c'est alors celui de la position avant le coup (pre), qui est celui du meilleur coup.
      const score = v.cls === 'best' ? a.pre.score : v.playedScore;
      if (score && !(score.mate < 0) && !quickMate(after)) return 'parry';
    } else if (!legal || fled) return 'parry';
  }
  const attacked = before.board().flat().filter((p) => p && p.color === me && V[p.type] >= 3 && enPrise(before, p));
  if (attacked.length) {
    const now = attacked.map((p) => (p.square === move.from ? { ...p, square: move.to } : p)).map((p) => after.get(p.square) && { ...after.get(p.square), square: p.square });
    if (now.every((p) => p && !enPrise(after, p))) return 'save';
  }
  if (move.captured && V[move.captured] >= 3 && !attackersOf(before, capturedSquare(move), opp).length) return 'take';
  return null;
}
const HABIT_TEXT = {
  parry: (n) => (n === 1 ? t`Bien joué : tu as paré la menace.` : n === 2 ? t`Encore une menace parée : tu regardes bien les coups de l'adversaire !`
    : t`Déjà ${n} menaces parées dans cette partie : excellent réflexe !`),
  save: (n) => (n === 1 ? t`Bien vu : tu mets ta pièce à l'abri.` : n === 2 ? t`Encore une pièce mise à l'abri : c'est le bon réflexe !`
    : t`Déjà ${n} pièces mises à l'abri dans cette partie : le réflexe s'installe !`),
  take: (n) => (n === 1 ? t`Bien vu : cette pièce n'était pas protégée, et tu la prends.` : n === 2 ? t`Encore une prise gratuite repérée : bravo !`
    : t`Déjà ${n} prises gratuites repérées dans cette partie : tu as l'œil !`),
};

// ---------- Verdict ----------

const firstP = /^<p>[\s\S]*?<\/p>/;
const withFirst = (html, text) => (html && firstP.test(html) ? html.replace(firstP, `<p>${text}</p>`) : `<p>${text}</p>${html || ''}`);

// a : mêmes arguments que judge (js/coach.js). extra : { threatRes, occasion, help, memory, explain, focus, announced }.
// Niveau débutant : les suites sont montrées sur l'échiquier (touche la ligne) plutôt qu'écrites en notation.
export function judge2(a, extra = {}) {
  const r = judgeText(a, extra);
  if (extra.explain !== 'simple') return r;
  // Une seule suite à toucher : celle qui suit le coup joué (la meilleure est déjà montrée par la flèche verte).
  const show = (html) => {
    if (!html) return html;
    let h = html;
    if (/data-demo="bad"/.test(h)) h = h.replace(/<p class="line" data-demo="best"[^>]*>[\s\S]*?<\/p>/g, '');
    return h.replace(/(<p class="line"[^>]*>)(?:<span>([^<]*)<\/span>)?[^<]*<\/p>/g, (m, open, span) => `${open}<span>${span || ''}</span> ${t`touche ici pour voir les coups sur l'échiquier.`}</p>`);
  };
  return { ...r, html: show(r.html), htmlFull: show(r.htmlFull) };
}

// Le verdict en trois temps : l'état de la partie (mat inévitable, position perdue), puis les bons coups, puis
// les coups imprécis ou faux. Chaque étape renvoie un verdict complet, ou null pour passer à la suivante.
function judgeText(a, extra) {
  const v = judge(a);
  const claims = facts(a, v, extra);
  const ctx = {
    a, extra, v, claims,
    has: (type) => claims.find((c) => c.type === type),
    out: { ...v, claims },
    memory: extra.memory || {},
    explain: extra.explain || 'full',
    good: v.cls === 'best' || v.cls === 'good',
  };
  return stateVerdict(ctx) || (ctx.good ? goodVerdict(ctx) : errorVerdict(ctx));
}

// États : mat inévitable, position perdue. Dits une fois en détail, puis brièvement, en variant.
function stateVerdict({ a, v, has, out, memory, good }) {
  if (has('mate_unavoidable') && !v.missedMate) {
    const short = has('mate_shortened');
    let text;
    if (short && !good) text = t`Ce coup rapproche le mat : mat en ${short.to} au lieu de ${short.from}. Cherche le coup qui le retarde le plus.`;
    else if (short) text = t`Ce coup rapproche le mat (mat en ${short.to} au lieu de ${short.from}) : un autre coup le retardait davantage.`;
    else if (!memory.mateSaid) { memory.mateSaid = true; text = MATE_FIRST(-a.pre.score.mate); }
    else text = pickNext(MATE_AGAIN(), memory, 'mateAgain');
    return { ...out, html: `<p>${text}</p>`, htmlFull: null, principle: true, quiet: false, said: ['mate_unavoidable'] };
  }
  if (has('position_lost') && good && !has('mate_allowed') && !v.missedMate) {
    const text = memory.lostSaid ? pickNext(LOST_AGAIN(), memory, 'lostAgain') : LOST_FIRST();
    memory.lostSaid = true;
    return { ...out, html: `<p>${text}</p>`, htmlFull: null, principle: true, said: ['position_lost'] };
  }
  return null;
}

// Bons coups : le texte de la version 1, sauf ce qu'elle dit à tort ou ce que la version 2 dit mieux.
function goodVerdict({ a, extra, v, has, out, memory, explain }) {
  // Sacrifice annoncé par la version 1 (texte avec une suite, sans flèche du meilleur coup) : gardé seulement
  // s'il est vérifié, sinon remplacé par le compliment ordinaire.
  const sacV1 = v.principle && (v.cls === 'best' || v.showBest === false) && /class="line"/.test(v.html) && !v.missedMate;
  if (sacV1 && !has('sacrifice')) {
    const text = v.cls === 'best' ? t`Excellent, c'est le meilleur coup.` : t`Bon coup.`;
    return { ...out, html: `<p>${text}</p>`, principle: false, said: ['plain'] };
  }
  // Parade d'un échec : pas de principe d'ouverture (« tu développes », « tu rejoues une pièce ») sur un coup imposé.
  if (new Chess(a.fenBefore).inCheck() && !v.missedMate) {
    const text = v.cls === 'best' ? (a.encourage ? t`Bravo ! C'était la meilleure façon de parer l'échec.` : t`Bien vu : c'était la meilleure façon de parer l'échec.`)
      : v.loss < 1.5 ? (a.encourage ? t`Bon réflexe : tu pares l'échec.` : t`Bonne parade de l'échec.`)
        : t`Tu pares l'échec, mais ${B(sanOf(a.fenBefore, a.pre.best))} était plus précis.`;
    return { ...out, html: `<p>${text}</p>`, praised: false, principle: v.cls !== 'best', said: ['check_parry'] };
  }
  // Débutant : bon coup, mais un mat était là. Dit simplement, la flèche verte montre le mat.
  if (v.missedMate && explain === 'simple') {
    const text = a.pre.score.mate === 1 ? t`Bon coup, mais tu pouvais faire échec et mat en un coup ! La flèche verte te le montre. ${HABITS.mine()}`
      : t`Bon coup, mais tu avais une attaque gagnante contre le roi adverse. La flèche verte montre par où commencer.`;
    return { ...out, html: `<p>${text}</p>`, showBest: true, said: ['mate_missed_simple'] };
  }
  // Le mat est toujours là, mais plus lent (missedMate ne couvre que le mat perdu).
  if (explain === 'simple' && a.pre.score.mate > 0 && v.playedScore && v.playedScore.mate > a.pre.score.mate) {
    return { ...out, html: `<p>${t`Bon coup ! Il y avait même un mat plus rapide : la flèche verte te le montre.`}</p>`, showBest: true, said: ['mate_slower_simple'] };
  }
  // Bon réflexe (débutants, novices) : il passe avant le principe, et le coach compte les progrès de la partie.
  // Le compteur existe dès que le coach compte les réflexes (le bilan sait ainsi que la partie était suivie).
  if (a.encourage) memory.habits = memory.habits || {};
  const habit = a.encourage && !v.missedMate && !has('sacrifice') ? habitOf(a, extra, v) : null;
  if (habit) {
    memory.habits = memory.habits || {};
    const n = (memory.habits[habit] = (memory.habits[habit] || 0) + 1);
    return { ...out, html: `<p>${HABIT_TEXT[habit](n)}</p>`, principle: false, praised: true, said: [`habit_${habit}`] };
  }
  if (has('only_move')) {
    const add = a.encourage ? t`Et c'était le seul bon coup ici : bravo !` : t`C'était le seul coup qui gardait ta position.`;
    return { ...out, html: v.html.replace(/<\/p>/, ` ${add}</p>`), said: ['v1', 'only_move'] };
  }
  return { ...out, said: ['v1'] };
}

// Coups imprécis ou faux : l'explication vient des affirmations vérifiées.
function errorVerdict({ a, extra, v, claims, has, out, memory, explain }) {
  // html, htmlFull : le texte de la version 1 que l'on complète (premier paragraphe remplacé, suites gardées).
  let html = v.html;
  let htmlFull = v.htmlFull;
  const res = { ...out };
  // Position déjà décidée : « erreur » ou « gaffe » pour une perte minime seulement si un mat rapide ou une
  // pièce entière est en jeu ; sinon c'est une imprécision, et le meilleur coup est montré.
  const decided = has('position_lost') || has('mate_unavoidable') || scoreToCp(a.pre.score) >= -LOST;
  if (decided && (v.cls === 'mistake' || v.cls === 'blunder') && v.loss < 3) {
    const mate = has('mate_allowed');
    const piece = claims.find((c) => c.type === 'piece_lost' && V[c.piece] >= 3);
    if (!(mate && mate.n <= 3) && !piece) {
      html = htmlFull || html;
      htmlFull = null;
      Object.assign(res, { cls: 'inaccuracy', label: null, showBest: true });
    }
  }

  // Position déjà très perdue : expliquer une perte lointaine n'apprend rien. Le coach reste bref, sauf pour un
  // mat rapide ou une pièce laissée en prise tout de suite (un réflexe utile à toute position).
  const veryLost = scoreToCp(a.pre.score) <= VERY_LOST_CP && !(a.pre.score.mate > 0);
  const mateSoon = claims.find((c) => c.type === 'mate_allowed' && c.n <= 3);
  const hangs = claims.find((c) => c.type === 'piece_lost' && V[c.piece] >= 3 && DIRECT.has(c.cause) && c.at === 0);
  const freeGain = claims.find((c) => (c.type === 'recapture_missed' || (c.type === 'missed_capture' && c.free)) && V[c.piece] >= 3);
  if (veryLost && !mateSoon && !hangs && !freeGain) {
    // Une perte minime dans une position déjà perdue n'est pas une gaffe, même si le moteur voit un mat lointain.
    if ((v.cls === 'mistake' || v.cls === 'blunder') && v.loss < 3) Object.assign(res, { cls: 'inaccuracy', label: null, showBest: true });
    const text = pickNext([t`Ta position était déjà très difficile : un autre coup résistait mieux.`,
      t`Dans une position aussi difficile, cherche les coups qui compliquent la tâche de l'adversaire.`], memory, 'veryLost');
    return { ...res, threatUci: null, html: withFirst(html, text), htmlFull: htmlFull ? withFirst(htmlFull, text) : htmlFull, said: ['lost_brief'] };
  }

  const pick = select(claims, { cls: v.cls, loss: v.loss, help: extra.help, memory, focus: extra.focus, explain });
  let shown;
  let full;
  if (pick && explain === 'simple') {
    // Une seule idée et le bon réflexe ; la menace signalée avant le coup remplace le réflexe générique.
    const ignored = pick.extra.find((c) => c.type === 'threat_ignored' && c.announced);
    // Seule l'alerte « roi en danger » varie d'une fois à l'autre ; brief2 ne raccourcit jamais un coup qui
    // permet un mat, donc chaque fois comptée a bien été dite.
    let again = 0;
    if (pick.main.type === 'mate_allowed') { again = memory.simpleMate || 0; memory.simpleMate = again + 1; }
    const say = (hide) => {
      const [main, habit] = renderSimple(pick.main, hide, again);
      // L'occasion annoncée avant le coup remplace aussi le réflexe : le débutant doit savoir qu'elle est passée.
      const occasion = pick.extra.some((c) => c.type === 'opportunity_missed');
      const tip = ignored ? t`C'était la menace que je t'avais signalée : regarde bien ces avertissements, tu vas y arriver !`
        : occasion ? (hide ? t`L'adversaire venait de se tromper : cherche comment en profiter !` : t`L'adversaire venait de se tromper : la flèche verte montre comment en profiter.`)
        : habit;
      return tip ? `${main} ${tip}` : main;
    };
    shown = say(!!htmlFull);
    full = say(false);
  } else if (pick) {
    const tail = pick.extra.map((c) => renderExtra(c, extra.help, !!a.encourage)).filter(Boolean).join(' ');
    // Novice : une cause plus lointaine que deux ou trois demi-coups est dite simplement.
    const main = (hide) => (within(pick.main, explain) ? renderMain(pick.main, hide) : renderSimple(pick.main, hide)[0]);
    shown = `${main(!!htmlFull)}${tail ? ` ${tail}` : ''}`;
    full = `${main(false)}${tail ? ` ${tail}` : ''}`;
  } else if (TACTICAL.has(v.theme)) {
    // La version 1 a reconnu un motif que la version 2 ne modélise pas encore (pièce enfermée…) : on le garde,
    // en plus simple pour les débutants quand c'est une fourchette ou une pièce en prise.
    if (explain === 'simple' && (v.theme === 'fork' || v.theme === 'hanging')) {
      const red = v.threatUci ? t` (flèche rouge)` : '';
      const text = v.theme === 'fork' ? t`Après ton coup, l'adversaire peut attaquer deux pièces à la fois${red} : c'est une fourchette. ${HABITS.double()}`
        : t`Après ton coup, l'adversaire peut prendre une de tes pièces${red}. ${HABITS.protect()}`;
      return { ...res, html: withFirst(html, text), htmlFull: htmlFull ? withFirst(htmlFull, text) : htmlFull, said: ['v1-simple'] };
    }
    return { ...res, html, htmlFull, said: ['v1'] };
  } else {
    // Principe de la version 1 : seulement en début de partie, hors échec, et pour une perte modérée.
    const start = new Chess(a.fenBefore);
    const early = start.moveNumber() <= 12 && !isEndgame(start) && !start.inCheck();
    if (early && v.loss < 10) return { ...res, html, htmlFull, said: ['v1-principle'] };
    const bestSan = sanOf(a.fenBefore, a.pre.best);
    if (explain === 'simple') {
      // Débutant : rien à nommer de sûr à sa portée. Dit simplement, la flèche verte montre le coup.
      shown = `${t`Il y avait un coup plus solide.`} ${htmlFull ? t`Cherche le bon coup !` : t`La flèche verte montre un coup plus solide.`}`;
      full = `${t`Il y avait un coup plus solide.`} ${t`La flèche verte montre un coup plus solide.`}`;
    } else {
      shown = htmlFull ? t`Il y avait mieux dans cette position : cherche un coup plus actif.` : t`${B(bestSan)} était plus précis : compare les deux suites.`;
      full = t`${B(bestSan)} était plus précis : compare les deux suites.`;
    }
  }
  // La suite « après ton coup » va au moins jusqu'à la prise citée, pour qu'on la voie (niveaux sans limite
  // d'horizon). Seul le paragraphe de cette suite compte : le premier paragraphe sera remplacé.
  const lostClaim = pick && [pick.main, ...pick.extra].find((c) => c.type === 'piece_lost' || c.type === 'also_lost');
  if (lostClaim && a.post && explain === 'full') {
    const n = lostClaim.at + 1;
    const ext = playLine(a.move.after, a.post.pv, n).text;
    const BAD = /(<p class="line" data-demo="bad"[^>]*><span>[^<]*<\/span>) ([^<]*)/;
    const longer = (h) => {
      const m = h && h.match(BAD);
      return m && !m[2].includes(frSan(lostClaim.by.san)) ? h.replace(BAD, `$1 ${ext}`) : h;
    };
    html = longer(html);
    htmlFull = longer(htmlFull);
    if (res.demos && res.demos.bad && res.demos.bad.moves.length < n + 1) {
      res.demos = { ...res.demos, bad: { ...res.demos.bad, moves: [uciOf(a.move), ...a.post.pv.slice(0, n)] } };
    }
  }
  // Flèche rouge : seulement pour la réponse adverse dont parle le texte.
  let threatUci = null;
  if (pick && a.post && a.post.pv.length) {
    const m = pick.main;
    const first = (m.type === 'piece_lost' && horizonOf(m) === 0 && within(m, explain)) || m.type === 'mate_allowed' || m.type === 'threat_ignored' || (m.type === 'fork_allowed' && m.at === 0)
      || pick.extra.some((c) => c.type === 'threat_ignored');
    if (first) threatUci = a.post.pv[0].slice(0, 4);
  }
  return {
    ...res,
    threatUci,
    theme: pick ? themeOf(pick.main) || v.theme : v.theme,
    horizon: pick ? horizonOf(pick.main) : null,
    html: htmlFull ? withFirst(html, shown) : withFirst(html, full),
    htmlFull: htmlFull ? withFirst(htmlFull, full) : htmlFull,
    said: pick ? [pick.main.type, ...pick.extra.map((c) => c.type)] : ['fallback'],
  };
}

// Version brève (réglage « détail ») : jamais rassurante pour un coup qui permet un mat, et « nettement mieux »
// seulement si la perte est réelle.
export function brief2(verdict, detail) {
  const allowsMate = verdict.claims && verdict.claims.some((c) => c.type === 'mate_allowed');
  // Ni un mat permis (même lointain, sans affirmation retenue) ni le bref « position très difficile » ne se
  // résument en « coup jouable » : ce serait rassurant à tort.
  if (allowsMate || (verdict.playedScore && verdict.playedScore.mate < 0) || (verdict.said || []).includes('lost_brief')) return verdict;
  // Une leçon concrète (pièce perdue, pièce gratuite, reprise, mat manqué, menace signalée puis ignorée) ne se
  // résume pas en « coup jouable ».
  const CONCRETE = ['piece_lost', 'missed_capture', 'recapture_missed', 'missed_motif', 'mate_missed', 'threat_ignored', 'promotion_allowed',
    'fork_allowed', 'opening_fault'];
  // L'idée du meilleur coup ou l'occasion manquée ne valent le détail que si l'écart compte ; sinon « écart faible ».
  const SOFT = ['best_idea', 'opportunity_missed'];
  const said = verdict.said || [];
  if (said.some((x) => CONCRETE.includes(x)) || (verdict.loss >= 5 && said.some((x) => SOFT.includes(x)))) return verdict;
  const b = brief1(verdict, detail);
  if (b.quiet && verdict.cls === 'inaccuracy' && !verdict.note) {
    const text = verdict.loss >= 5 ? t`Coup jouable, mais il y avait nettement mieux : regarde le détail.` : t`Coup jouable. Il y avait un peu mieux, mais l'écart est faible.`;
    return { ...b, html: `<p>${text}</p>` };
  }
  return b;
}

// ---------- Avant le coup ----------

// Indice : rien de trompeur quand le mat est inévitable ou la position perdue.
// threatRes : recherche « à l'adversaire de jouer » (menace), si on l'a. explain : voir judge2 ('simple' : ni
// coup lointain écrit, ni chiffres).
export function hintFor2(fen, bestUci, prev = null, pv = null, score = null, threatRes = null, explain = 'full') {
  const simple = explain === 'simple';
  const h = hintFor1(fen, bestUci, prev, pv, score);
  if (!h) return h;
  const m = playLine(fen, [bestUci], 1).moves[0];
  if (!m) return h;
  const piece = P(m.piece);
  const look = t`<p>Regarde ce que peut faire ${piece.poss} ${piece.name} en ${m.from}.</p>`;
  const make = (tip, why) => ({ ...h, first: t`<p>Indice : ${CAP(tip)}</p>` + look, second: t`<p>Je jouerais ${B(m.san)}${why ? ` ${why}` : ''}.</p>` });
  if (score && score.mate < 0) return make(t`le mat ne peut plus être évité. Cherche le coup qui le retarde le plus.`, t`: c'est la défense la plus tenace`);
  const start = new Chess(fen);
  if (start.inCheck() || (score && score.mate > 0)) return h;
  const all = merits({ fenBefore: fen, bestMove: m, prev });
  const opening = all.length && ['develop', 'center'].includes(all[0].kind) && all.every((x) => !['parry', 'promote', 'fork', 'discovery', 'skewer', 'pin', 'capture', 'save', 'dodge'].includes(x.kind));
  const late = start.moveNumber() > 15 || isEndgame(start);
  if (all.length && !(opening && late)) return h;
  // Pas de règle simple : on regarde ce que le coup prépare, deux ou trois coups plus loin.
  // 1. Il pare une menace (la menace existe avant, plus après le coup).
  const threat = threatRes ? findThreat2(nullMoveFen(fen), threatRes) : null;
  if (threat && threat.uci) {
    const after = new Chess(m.after);
    const still = after.moves({ verbose: true }).some((x) => uciOf(x) === threat.uci);
    // Une menace de mat est parée par le meilleur coup si le moteur ne voit plus de mat contre le joueur après lui
    // (score de la position avec ce coup ; le cas « mat inévitable » est traité plus haut).
    // Mat menacé en un coup : il est paré si le coup menacé ne fait plus mat. Mat plus lointain : on s'en tient
    // au moteur (pas de mat contre le joueur après le coup conseillé, le cas « mat inévitable » est traité plus
    // haut) ; ce coup peut aussi être une contre-attaque, mais il neutralise la menace.
    const threatMove = still && after.moves({ verbose: true }).find((x) => uciOf(x) === threat.uci);
    const mateGone = threat.kind === 'mate' && score && !(score.mate < 0) && !(threatMove && new Chess(threatMove.after).isCheckmate());
    if (!still || mateGone) return make(t`l'adversaire menace quelque chose. Commence par chercher ce qu'il veut jouer.`, t`pour parer la menace`);
  }
  // 2. Il prépare une prise, un échec ou une promotion à ton coup suivant.
  const line = pv && pv[0] === bestUci ? playLine(fen, pv, 5).moves : [];
  const next = [line[2], line[4]].find((x) => x && x.color === m.color && ((x.captured && V[x.captured] >= 3) || x.promotion || x.san.includes('#')));
  if (next) {
    if (next.san.includes('#')) return make(t`prépare une attaque contre le roi : pense à tes échecs au coup suivant.`, simple ? t`: au coup suivant, tu pourras faire mat` : t`pour préparer ${B(next.san)}`);
    if (next.promotion) return make(t`un de tes pions peut aller à dame : prépare sa route.`, simple ? t`: ton pion pourra ensuite aller à dame` : t`pour préparer ${B(next.san)}`);
    if (simple) return make(t`cherche un coup qui prépare une prise.`, t`: au coup suivant, tu pourras prendre une pièce`);
    return make(t`ce coup prépare une prise au coup suivant : regarde deux coups plus loin.`, t`pour préparer ${B(next.san)}`);
  }
  // 3. Coups tranquilles, chacun vérifié sur l'échiquier.
  const quiet = quietIdea(fen, m, simple);
  if (quiet) return make(quiet.tip, quiet.why);
  if (opening && late) return make(t`pas de gain immédiat : cherche le coup qui rend tes pièces plus actives.`, '');
  return h;
}

// Nombre de coups légaux d'une pièce (ou de tout un camp) dans une position, quel que soit le camp au trait.
function mobility(fen, color, square = null) {
  try {
    const c = new Chess(fen);
    const pos = c.turn() === color ? c : new Chess(nullMoveFen(fen));
    return pos.moves(square ? { square, verbose: true } : { verbose: true }).length;
  } catch { return null; }
}

// Cases où le roi de color peut aller (vides ou adverses, non attaquées), dans la position fen.
function kingRoom(fen, color) {
  const c = new Chess(fen);
  const k = kingSq(c, color);
  let n = 0;
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      const sq = (df || dr) && sqAt(fileOf(k) + df, rankOf(k) + dr);
      if (!sq) continue;
      const x = c.get(sq);
      if (x && x.color === color) continue;
      if (!c.isAttacked(sq, other(color))) n++;
    }
  }
  return n;
}

// Idée d'un coup tranquille (sans prise, sans motif tactique), vérifiée : air pour le roi, pièce activée,
// levier de pions, adversaire restreint. Renvoie { tip, why } ou null.
function quietIdea(fen, m, simple = false) {
  if (m.captured || m.san.includes('+')) return null;
  const me = m.color;
  const them = other(me);
  const start = new Chess(fen);
  const heavy = start.board().flat().some((p) => p && p.color === them && (p.type === 'r' || p.type === 'q'));
  // Air pour le roi : il n'avait aucune case de fuite, il en a une, et l'adversaire a encore une tour ou une dame.
  if (m.piece === 'p' && heavy && kingRoom(fen, me) === 0 && kingRoom(m.after, me) > 0) {
    return { tip: t`ton roi n'a aucune case de fuite. Pense à lui donner de l'air avant qu'un mat du couloir ne le menace.`, why: t`pour donner une case de fuite à ton roi` };
  }
  // Pièce activée : elle gagne au moins trois cases.
  if (m.piece !== 'p' && m.piece !== 'k') {
    const was = mobility(fen, me, m.from);
    const now = mobility(m.after, me, m.to);
    if (was != null && now != null && now - was >= 3) {
      const p = P(m.piece);
      return { tip: t`cherche ta pièce la moins active, et trouve-lui une meilleure case.`,
        why: simple ? t`pour donner plus de place à ${p.poss} ${p.name}` : t`: ${p.poss} ${p.name} passe de ${was} à ${now} cases accessibles` };
    }
  }
  // Levier : le pion vient attaquer un pion adverse pour ouvrir le jeu.
  if (m.piece === 'p') {
    const after = new Chess(m.after);
    const r = rankOf(m.to) + (me === 'w' ? 1 : -1);
    const hits = [-1, 1].some((df) => {
      const sq = sqAt(fileOf(m.to) + df, r);
      const x = sq && after.get(sq);
      return x && x.type === 'p' && x.color === them;
    });
    if (hits) return { tip: simple ? t`un coup de pion peut attaquer les pions adverses.` : t`un coup de pion peut ouvrir le jeu : attaque la chaîne de pions adverse.`, why: t`pour attaquer les pions adverses et ouvrir des lignes` };
  }
  // L'adversaire restreint : il perd au moins six coups possibles (et un quart de ses coups).
  const theirsBefore = mobility(fen, them);
  const theirsAfter = mobility(m.after, them);
  if (theirsBefore && theirsAfter != null && theirsBefore - theirsAfter >= 6 && theirsAfter <= 0.75 * theirsBefore) {
    return { tip: t`cherche un coup qui gêne les pièces adverses.`, why: simple ? t`pour gêner les pièces adverses` : t`: l'adversaire passe de ${theirsBefore} à ${theirsAfter} coups possibles` };
  }
  return null;
}

// Note « ton adversaire vient de se tromper » : nomme le bon objet (mat, pièce gratuite, pion, ou rien de précis).
export function opportunityNote2(fen, bestUci, score = null) {
  const head = t`Ton adversaire vient de se tromper : `;
  if (score && score.mate > 0 && score.mate <= 3) return t`${head}il y a un mat à trouver !`;
  const note = opportunityNote1(fen, bestUci);
  const m = playLine(fen, [bestUci], 1).moves[0];
  if (!m || !m.captured) return note;
  const chess = new Chess(fen);
  const defended = attackersOf(chess, capturedSquare(m), other(m.color)).length > 0;
  if (m.captured === 'p') return t`${head}un pion peut être pris. Cherche bien !`;
  if (defended && V[m.captured] <= V[m.piece]) return t`${head}il y a une occasion à saisir dans cette position. Cherche bien !`;
  return note;
}

// Menace : « ne pourrait pas se sauver » seulement si c'est vrai.
export function findThreat2(nullFen, res) {
  const th = findThreat1(nullFen, res);
  if (!th || th.kind !== 'trapped') return th;
  const c = new Chess(nullFen);
  try { c.move({ from: th.from, to: th.to, promotion: th.uci[4] }); } catch { return th; }
  // null : aucun sauvetage, la menace tient ; un coup ou undefined (plus de pièce sur la case) : on l'écarte.
  return canBeSaved(c, th.targets[0]) !== null ? null : th;
}
