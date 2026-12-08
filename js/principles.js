// Explications fondées sur les grands principes : développement, centre, sécurité du roi,
// temps perdus, pièces non défendues. Fonctions pures, utilisées par coach.js.
import { Chess } from '../vendor/chess.js';
import { pieceInfo, frSan } from './coach.js';
import { t } from './lang.js';

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const other = (c) => (c === 'w' ? 'b' : 'w');
const CENTER = ['d4', 'e4', 'd5', 'e5'];
// Case de la pièce prise par le coup m : pour une prise en passant, le pion pris n'est pas sur la case d'arrivée.
export const capturedSquare = (m) => (m.flags && m.flags.includes('e') ? m.to[0] + m.from[1] : m.to);

const HOME = {
  w: { n: ['b1', 'g1'], b: ['c1', 'f1'] },
  b: { n: ['b8', 'g8'], b: ['c8', 'f8'] },
};
const isHome = (sq, type, color) => !!HOME[color][type] && HOME[color][type].includes(sq);

function pieces(chess, color) {
  const out = [];
  for (const row of chess.board()) for (const p of row) if (p && p.color === color) out.push(p);
  return out;
}

// Nombre de cavaliers et de fous encore sur leur case de départ.
function undeveloped(chess, color) {
  return pieces(chess, color).filter((p) => isHome(p.square, p.type, color)).length;
}

export function isEndgame(chess) {
  let total = 0;
  for (const c of ['w', 'b']) {
    for (const p of pieces(chess, c)) if (p.type !== 'p' && p.type !== 'k') total += VALUE[p.type];
  }
  return total <= 14;
}

const STEP = (a, b) => Math.sign(b - a);
const fileOf = (sq) => sq.charCodeAt(0) - 97;
const rankOf = (sq) => +sq[1];
const aligned = (a, b) => fileOf(a) === fileOf(b) || rankOf(a) === rankOf(b)
  || Math.abs(fileOf(a) - fileOf(b)) === Math.abs(rankOf(a) - rankOf(b));

// Direction dans laquelle la pièce en sq est clouée sur son propre roi (clouage absolu), ou null.
function absolutePin(chess, sq) {
  const p = chess.get(sq);
  if (!p || p.type === 'k') return null;
  const king = pieces(chess, p.color).find((x) => x.type === 'k');
  if (!king || !aligned(king.square, sq)) return null;
  const df = STEP(fileOf(king.square), fileOf(sq));
  const dr = STEP(rankOf(king.square), rankOf(sq));
  let f = fileOf(king.square) + df;
  let r = rankOf(king.square) + dr;
  let passed = false;
  for (; f >= 0 && f < 8 && r >= 1 && r <= 8; f += df, r += dr) {
    const s = String.fromCharCode(97 + f) + r;
    if (s === sq) { passed = true; continue; }
    const x = chess.get(s);
    if (!x) continue;
    if (!passed) return null;   // une autre pièce entre le roi et elle
    const slider = x.color !== p.color && (x.type === 'q' || x.type === (df && dr ? 'b' : 'r'));
    return slider ? [df, dr] : null;
  }
  return null;
}

// Pièces de `color` qui peuvent vraiment prendre en sq : une pièce clouée sur son roi n'attaque (et ne défend)
// que le long de la ligne du clouage.
export function attackersOf(chess, sq, color) {
  return chess.attackers(sq, color).filter((a) => {
    const pin = absolutePin(chess, a);
    if (!pin) return true;
    if (!aligned(a, sq)) return false;
    const df = STEP(fileOf(a), fileOf(sq));
    const dr = STEP(rankOf(a), rankOf(sq));
    return (df === pin[0] && dr === pin[1]) || (df === -pin[0] && dr === -pin[1]);
  });
}

// Une pièce (pion compris) est-elle en prise : attaquée, et soit sans défense, soit attaquée par moins cher ?
export function enPrise(chess, p) {
  const att = attackersOf(chess, p.square, other(p.color));
  if (!att.length) return false;
  if (!attackersOf(chess, p.square, p.color).length) return true;
  return Math.min(...att.map((sq) => VALUE[chess.get(sq).type])) < VALUE[p.type];
}

// Pièces (hors pions et roi) attaquées et pas assez défendues.
function hanging(chess, color) {
  return pieces(chess, color).filter((p) => p.type !== 'p' && p.type !== 'k' && enPrise(chess, p));
}

// La pièce posée en sq peut-elle y rester ? Non si elle est en prise, ou si une pièce adverse qui ne vaut
// pas plus qu'elle peut la prendre : un coup « tactique » dont la pièce est aussitôt reprise n'est qu'un
// échange, ou un sacrifice.
export function safeOn(chess, sq) {
  const a = chess.get(sq);
  if (!a) return false;
  if (enPrise(chess, { ...a, square: sq })) return false;
  return !attackersOf(chess, sq, other(a.color)).some((s) => chess.get(s).type !== 'k' && VALUE[chess.get(s).type] <= VALUE[a.type]);
}

// Double attaque : cibles de la pièce posée en sq (roi, pièce plus chère qu'elle, ou pièce en prise).
// Renvoie les deux cibles les plus précieuses, ou une liste vide s'il n'y a pas de fourchette
// (y compris quand la pièce qui attaque peut simplement être prise).
export function forkTargets(chess, sq) {
  const a = chess.get(sq);
  if (!a || !safeOn(chess, sq)) return [];
  const targets = pieces(chess, other(a.color)).filter((p) => chess.attackers(p.square, a.color).includes(sq)
    && (p.type === 'k' || VALUE[p.type] > VALUE[a.type] || enPrise(chess, p)));
  if (targets.length < 2 || !targets.some((p) => p.type !== 'p')) return [];
  // Un roi et un pion ne font pas une fourchette : le pion est rarement à prendre une fois l'échec paré.
  if (!targets.some((p) => p.type !== 'p' && p.type !== 'k')) return [];
  return targets.sort((x, y) => VALUE[y.type] - VALUE[x.type]).slice(0, 2);
}

// « ton roi et ta tour en a8 » (mine) ou « le roi et la tour en a8 ».
export function nameTargets(targets, mine) {
  return targets.map((p) => {
    const P = pieceInfo(p.type);
    const head = mine ? P.poss : P.art;
    return p.type === 'k' ? t`${head} ${P.name}` : t`${head} ${P.name} en ${p.square}`;
  }).join(t` et `);
}

const DIRS = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
};
DIRS.q = [...DIRS.b, ...DIRS.r];

// Pièces de `color` clouées : sur la ligne d'un fou, d'une tour ou d'une dame adverse, avec le roi
// (ou la dame, si l'attaquant vaut moins qu'elle) juste derrière. Une pièce qui peut simplement prendre
// celle qui la « cloue » sans y perdre (fou contre fou, tour contre tour, attaquant non défendu) n'est pas clouée.
export function pins(chess, color) {
  const out = [];
  for (const s of pieces(chess, other(color))) {
    if (!DIRS[s.type]) continue;
    for (const [df, dr] of DIRS[s.type]) {
      let f = s.square.charCodeAt(0) - 97 + df;
      let r = +s.square[1] + dr;
      let front = null;
      for (; f >= 0 && f < 8 && r >= 1 && r <= 8; f += df, r += dr) {
        const sq = String.fromCharCode(97 + f) + r;
        const p = chess.get(sq);
        if (!p) continue;
        if (p.color !== color) break;
        if (!front) {
          if (p.type === 'k') break;
          front = { ...p, square: sq };
          continue;
        }
        const takesBack = chess.attackers(s.square, color).includes(front.square)
          && (VALUE[front.type] <= VALUE[s.type] || !chess.attackers(s.square, other(color)).length);
        if (!takesBack && (p.type === 'k' || (p.type === 'q' && s.type !== 'q' && front.type !== 'q'))) {
          out.push({ square: front.square, type: front.type, by: s.square, byType: s.type, behind: p.type });
        }
        break;
      }
    }
  }
  return out;
}

// Même position, mais avec `color` au trait (null si la position devient impossible).
function withTurn(chess, color) {
  if (chess.turn() === color) return chess;
  if (chess.inCheck()) return null;
  const p = chess.fen().split(' ');
  p[1] = color;
  p[3] = '-';
  try { return new Chess(p.join(' ')); } catch { return null; }
}

// Pièces de `color` enfermées : en prise, sans aucune case où se réfugier, et qu'aucun autre coup ne sauve
// (prendre l'attaquant, s'interposer, défendre). Une pièce seulement clouée n'est pas « enfermée ».
export function trapped(chess, color) {
  const c = withTurn(chess, color);
  if (!c || c.inCheck()) return [];
  const all = c.moves({ verbose: true });
  return pieces(c, color).filter((p) => 'nbrq'.includes(p.type) && enPrise(c, p)
    && all.every((m) => {
      const next = new Chess(m.after);
      // Un autre coup ne la sauve que si la pièce qui le joue n'est pas perdue à sa place.
      if (m.from !== p.square) {
        if (enPrise(next, p)) return true;
        const evenTake = m.captured && VALUE[m.captured] >= VALUE[m.piece];
        return !evenTake && enPrise(next, { square: m.to, type: m.promotion || m.piece, color });
      }
      if (m.captured && VALUE[m.captured] >= VALUE[p.type]) return false;
      return enPrise(next, { square: m.to, type: p.type, color });
    }));
}

// Le camp au trait a-t-il un mat en 1, ou un échec qui mène au mat quoi que réponde l'adversaire ?
export function quickMate(chess) {
  const moves = chess.moves({ verbose: true });
  const m1 = moves.find((m) => m.san.includes('#'));
  if (m1) return { san: m1.san, to: m1.to, from: m1.from, n: 1 };
  for (const m of moves) {
    if (!m.san.includes('+')) continue;
    const replies = new Chess(m.after).moves({ verbose: true });
    if (replies.length && replies.every((r) => new Chess(r.after).moves().some((s) => s.includes('#')))) {
      return { san: m.san, to: m.to, from: m.from, n: 2 };
    }
  }
  return null;
}

// Menace de mat rapide qui pèse sur le camp au trait (s'il passait son tour).
export function mateThreat(fen) {
  const chess = new Chess(fen);
  const c = withTurn(chess, other(chess.turn()));
  return c ? quickMate(c) : null;
}

// Nom du mat, quand c'est un schéma classique. chess : position finale ; last : coup qui mate.
export function matePattern(chess, last) {
  const loser = chess.turn();
  const king = pieces(chess, loser).find((p) => p.type === 'k');
  if (!king || !last) return '';
  const home = loser === 'w' ? 1 : 8;
  const rank = +king.square[1];
  if ('rq'.includes(last.piece) && rank === home && +last.to[1] === home) {
    const fwd = home + (loser === 'w' ? 1 : -1);
    const kf = king.square.charCodeAt(0);
    const front = [kf - 1, kf, kf + 1].filter((f) => f >= 97 && f <= 104).map((f) => chess.get(String.fromCharCode(f) + fwd));
    if (front.every((p) => p && p.color === loser)) return 'couloir';
  }
  if (last.piece === 'q' && last.to === (loser === 'w' ? 'f2' : 'f7') && king.square[0] === 'e' && rank === home
    && chess.moveNumber() <= 10) return 'berger';
  return '';
}

// Le roi en `from` (au trait, en échec) a-t-il un coup après lequel la pièce en `target` reste défendue ?
function kingKeepsGuard(chess, from, target) {
  const king = chess.get(from);
  if (!king || chess.turn() !== king.color) return false;
  return chess.moves({ square: from, verbose: true }).some((m) => {
    if (m.to === target) return false;
    const next = new Chess(chess.fen());
    next.move(m.san);
    return next.attackers(target, king.color).length > 0;
  });
}

// Enfilade : la pièce posée en sq attaque une pièce de valeur (roi, ou pièce plus chère qu'elle), et une
// autre pièce adverse, juste derrière sur la même ligne, sera à prendre quand la première s'écartera.
export function skewer(chess, sq) {
  const a = chess.get(sq);
  if (!a || !DIRS[a.type] || !safeOn(chess, sq)) return null;
  const opp = other(a.color);
  for (const [df, dr] of DIRS[a.type]) {
    let f = sq.charCodeAt(0) - 97 + df;
    let r = +sq[1] + dr;
    let front = null;
    for (; f >= 0 && f < 8 && r >= 1 && r <= 8; f += df, r += dr) {
      const s = String.fromCharCode(97 + f) + r;
      const p = chess.get(s);
      if (!p) continue;
      if (p.color !== opp) break;
      if (!front) {
        if (p.type !== 'k' && VALUE[p.type] <= VALUE[a.type]) break;
        // Un échec qui se pare en interposant une pièce ou en prenant n'oblige pas le roi à s'écarter.
        if (p.type === 'k' && chess.turn() === opp && chess.moves({ verbose: true }).some((m) => m.piece !== 'k')) break;
        front = { ...p, square: s };
        continue;
      }
      if (p.type === 'p' || p.type === 'k') break;
      const guards = chess.attackers(s, opp).filter((x) => x !== front.square);
      if (VALUE[p.type] > VALUE[a.type]) return { front, back: { ...p, square: s } };
      // Un roi qui s'écarte d'une case peut encore défendre la pièce derrière lui : pas d'enfilade dans ce cas.
      if (!guards.length && !(front.type === 'k' && kingKeepsGuard(chess, front.square, s))) return { front, back: { ...p, square: s } };
      break;
    }
  }
  return null;
}

// Attaque à la découverte : le coup m (before → after) dégage la ligne d'un fou, d'une tour ou d'une dame
// du même camp, qui met en prise une pièce adverse. Renvoie la cible et la pièce dégagée.
export function discovery(before, after, m) {
  const opp = other(m.color);
  for (const p of pieces(after, opp)) {
    if (p.type === 'p' || p.type === 'k' || !enPrise(after, p)) continue;
    const was = before.get(p.square);
    if (!was || was.type !== p.type || was.color !== opp || enPrise(before, p)) continue;
    const old = before.attackers(p.square, m.color);
    const by = after.attackers(p.square, m.color).find((s) => s !== m.to && DIRS[after.get(s).type] && !old.includes(s));
    // (Une pièce qui peut prendre la pièce dégagée, plus chère qu'elle, n'est pas menacée : elle se sert.)
    if (by && after.attackers(by, opp).includes(p.square) && VALUE[after.get(by).type] > VALUE[p.type]) continue;
    if (by) return { target: p, by, byType: after.get(by).type };
  }
  return null;
}

// Clouage créé par le coup m : une pièce adverse (pas un pion) ne peut plus bouger sans exposer son roi ou sa dame.
export function newPin(before, after, m) {
  const victim = other(m.color);
  const old = new Set(pins(before, victim).map((x) => x.square + x.by));
  return pins(after, victim).find((x) => x.by === m.to && x.type !== 'p' && !old.has(x.square + x.by)) || null;
}

const kingDist = (a, b) => Math.max(Math.abs(fileOf(a) - fileOf(b)), Math.abs(rankOf(a) - rankOf(b)));

// Nombre de cases que le roi de `color` peut atteindre sans traverser une case contrôlée par l'adversaire.
function kingRoom(chess, color) {
  const king = pieces(chess, color).find((p) => p.type === 'k');
  const seen = new Set([king.square]);
  const todo = [king.square];
  while (todo.length) {
    const sq = todo.pop();
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        const f = fileOf(sq) + df;
        const r = rankOf(sq) + dr;
        if (f < 0 || f > 7 || r < 1 || r > 8) continue;
        const s = String.fromCharCode(97 + f) + r;
        if (seen.has(s)) continue;
        const x = chess.get(s);
        if ((x && x.color === color) || chess.attackers(s, other(color)).length) continue;
        seen.add(s);
        todo.push(s);
      }
    }
  }
  return seen.size;
}

// Finale de pions : il ne reste que les rois et des pions.
export const pawnOnly = (chess) => pawnEnding(chess);
function pawnEnding(chess) {
  return chess.board().flat().every((p) => !p || p.type === 'p' || p.type === 'k');
}

// On est dans l'ouverture tant qu'il reste des pièces à sortir (le numéro du coup ne suffit pas :
// un exercice peut commencer au coup 1 dans une position de milieu de partie).
function isOpening(chess) {
  return chess.moveNumber() <= 12 && !isEndgame(chess) && undeveloped(chess, 'w') + undeveloped(chess, 'b') >= 3;
}

function isPassed(chess, sq, color) {
  const file = sq.charCodeAt(0);
  const rank = +sq[1];
  return !pieces(chess, other(color)).some((p) => p.type === 'p'
    && Math.abs(p.square.charCodeAt(0) - file) <= 1
    && (color === 'w' ? +p.square[1] > rank : +p.square[1] < rank));
}

// Nombre de pions par colonne (a..h) pour une couleur.
function pawnFiles(chess, color) {
  const files = {};
  for (const p of pieces(chess, color)) if (p.type === 'p') files[p.square[0]] = (files[p.square[0]] || 0) + 1;
  return files;
}
const isolatedFile = (files, f) => {
  const c = f.charCodeAt(0);
  return !files[String.fromCharCode(c - 1)] && !files[String.fromCharCode(c + 1)];
};

// Coups jusqu'au dernier moment calme : les prises de fin de suite sont écartées, pour ne pas
// juger une structure au milieu d'un échange.
function quiet(moves) {
  let n = moves.length;
  while (n > 0 && moves[n - 1].captured) n--;
  return moves.slice(0, n);
}

// Structure de pions abîmée au bout de la suite jouée (pions doublés ou isolés), alors que la suite
// du meilleur coup l'évitait.
// Une pièce rejouée parce qu'elle était attaquée, ou pour donner échec ou attaquer quelque chose, a une raison.
function replayForReason(fenBefore, move) {
  const me = move.color;
  const before = new Chess(fenBefore);
  if (enPrise(before, { square: move.from, type: move.piece, color: me })) return true;
  if (move.san.includes('+')) return true;
  const after = new Chess(move.after);
  return pieces(after, other(me)).some((p) => after.attackers(p.square, me).includes(move.to)
    && (enPrise(after, p) || VALUE[p.type] > VALUE[move.piece]
      || after.attackers(p.square, me).length > after.attackers(p.square, other(me)).length));
}

function structureDamage(fenBefore, move, line, best) {
  const me = move.color;
  const start = pawnFiles(new Chess(fenBefore), me);
  const bestEnd = new Chess(fenBefore);
  for (const m of quiet(best.slice(0, 5))) bestEnd.move(m.san);
  const bestFiles = pawnFiles(bestEnd, me);
  const played = quiet([move, ...line.slice(0, 4)]);
  const chess = new Chess(fenBefore);
  for (const m of played) chess.move(m.san);
  const files = pawnFiles(chess, me);
  for (const f of Object.keys(files)) {
    const n = files[f];
    if (n >= 2 && n > (start[f] || 0) && n > (bestFiles[f] || 0)) {
      const i = played.findIndex((m) => m.color === me && m.piece === 'p' && m.captured && m.to[0] === f);
      const by = played[i];
      const retake = i > 0 && played[i - 1].captured && played[i - 1].to === by.to;
      // Une prise que tu choisirais plus loin dans la suite n'est pas une conséquence du coup joué.
      if (by && i > 0 && !retake) continue;
      // Pions voisins comptés au moment de la prise : ceux qui tombent plus loin dans la suite sont une autre histoire.
      const then = new Chess(fenBefore);
      for (const m of played.slice(0, i + 1)) then.move(m.san);
      const filesThen = by ? pawnFiles(then, me) : files;
      const how = !by ? t`Dans cette suite, tu` : retake ? t`En reprenant par <b>${frSan(by.san)}</b>, tu` : t`En prenant par <b>${frSan(by.san)}</b>, tu`;
      return t`${how} te retrouves avec des pions ${n >= 3 ? t`triplés` : t`doublés`} sur la colonne ${f}`
        + (isolatedFile(filesThen, f) ? t`, sans pion voisin pour les soutenir` : '')
        + t` : ils ne peuvent pas se défendre entre eux et deviennent des cibles.`;
    }
  }
  for (const f of Object.keys(files)) {
    if (isolatedFile(files, f) && !isolatedFile(start, f) && start[f] && bestFiles[f] && !isolatedFile(bestFiles, f)) {
      return t`Dans cette suite, ton pion ${f} se retrouve isolé : aucun pion voisin ne peut plus le défendre.`;
    }
  }
  return null;
}

// Premier coup de la suite où un pion g ou h (a ou b côté dame) placé devant le roi du joueur prend
// et quitte sa colonne, tant que la dame adverse est là pour en profiter.
function shelterCapture(fenBefore, moves, me) {
  const chess = new Chess(fenBefore);
  for (const m of moves) {
    if (m.color === me && m.piece === 'p' && m.captured && !isEndgame(chess)) {
      const king = pieces(chess, me).find((p) => p.type === 'k');
      const home = me === 'w' ? '1' : '8';
      const near = Math.abs(king.square.charCodeAt(0) - m.from.charCodeAt(0)) <= 1;
      const wing = ('gh'.includes(m.from[0]) && 'gh'.includes(king.square[0])) || ('ab'.includes(m.from[0]) && 'abc'.includes(king.square[0]));
      if (king.square[1] === home && near && wing && m.from[1] === (me === 'w' ? '2' : '7')
        && pieces(chess, other(me)).some((p) => p.type === 'q')) return m;
    }
    chess.move(m.san);
  }
  return null;
}

function shelterBroken(fenBefore, move, line, best) {
  const me = move.color;
  const m = shelterCapture(fenBefore, [move, ...line.slice(0, 7)], me);
  if (!m || shelterCapture(fenBefore, best.slice(0, 7), me)) return null;
  return m === move
    ? t`En prenant par <b>${frSan(m.san)}</b>, le pion ${m.from[0]} quitte sa place devant ton roi : son abri est abîmé.`
    : t`Dans cette suite, tu dois reprendre par <b>${frSan(m.san)}</b> : le pion ${m.from[0]} quitte sa place devant ton roi, et son abri est abîmé.`;
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const fem = (p) => p.e;
const mine = (type) => { const p = pieceInfo(type); return t`${p.poss} ${p.name}`; };

// Rappel général selon la phase de la partie. bestMove : coup recommandé, pour ne pas le contredire.
// plain : pour les joueurs confirmés, pas de rappel de principe (une phrase générale n'explique pas le coup).
export function phaseTip(fen, bestMove = null, plain = false) {
  if (plain) return '';
  const chess = new Chess(fen);
  if (isEndgame(chess)) {
    const me = chess.turn();
    const mine = pieces(chess, me);
    if (mine.some((p) => p.type === 'p' && isPassed(chess, p.square, me))) return t`En finale, pense à activer ton roi et à pousser tes pions passés.`;
    // Roi adverse seul : c'est un mat élémentaire, où le roi doit venir aider.
    if (pieces(chess, other(me)).length === 1 && !mine.some((p) => p.type === 'p')) return t`En finale, rapproche ton roi : tes pièces ont besoin de lui.`;
    return t`En finale, ton roi doit participer.`;
  }
  if (chess.inCheck()) return t`Tu es en échec : il faut d'abord parer.`;
  const kingWalk = bestMove && bestMove.piece === 'k' && !bestMove.san.startsWith('O-O');
  if (isOpening(chess) && !kingWalk) {
    const me = chess.turn();
    const rights = chess.getCastlingRights(me);
    const canCastle = rights.k || rights.q;
    if (undeveloped(chess, me) >= 1) {
      return canCastle
        ? t`Dans l'ouverture, les priorités sont : contrôler le centre, sortir tes cavaliers et tes fous, puis roquer.`
        : t`Dans l'ouverture, les priorités sont : contrôler le centre et sortir tes cavaliers et tes fous.`;
    }
    if (canCastle) return t`Tes pièces sont sorties : pense à roquer pour mettre ton roi à l'abri.`;
  }
  return t`Cherche les coups qui activent tes pièces ou qui créent une menace.`;
}

// Colonne ouverte sur le roi : la prise (move) permet à un pion adverse de reprendre (reply) en dégageant
// sa colonne, où une tour ou une dame adverse vise alors le roi du joueur.
export function openedFile(move, reply) {
  if (!move.captured || !reply || !reply.captured || reply.piece !== 'p' || reply.to !== move.to) return null;
  const me = move.color;
  const opp = other(me);
  const c = new Chess(reply.after);
  if (isEndgame(c)) return null;
  const file = reply.from[0];
  const myKing = pieces(c, me).find((p) => p.type === 'k');
  const heavy = pieces(c, opp).find((p) => 'rq'.includes(p.type) && p.square[0] === file);
  const clear = ![...pieces(c, me), ...pieces(c, opp)].some((p) => p.type === 'p' && p.square[0] === file);
  if (!heavy || !clear || Math.abs(myKing.square.charCodeAt(0) - file.charCodeAt(0)) > 1) return null;
  const H = pieceInfo(heavy.type);
  return t`En prenant en ${move.to}, tu laisses l'adversaire reprendre par <b>${frSan(reply.san)}</b> : la colonne ${file} s'ouvre, et ${H.art} ${H.name} adverse vise directement ton roi.`;
}

// Ce qui cloche dans le coup joué. line : coups qui suivent (réponse adverse en premier).
//   severe : le coup coûte cher ; un simple défaut de structure ne suffit pas à l'expliquer.
//   soft   : seulement les remarques de principe (pour nuancer un coup par ailleurs correct).
//   toDraw : le coup transforme une position gagnante en nulle.
//   dogma  : rappels de principe de l'ouverture (dame sortie tôt, pièce rejouée, pion du bord). Utiles à qui
//            apprend ; pour un joueur confirmé, ils contredisent trop souvent la théorie.
export function critiques({ fenBefore, move, line = [], best = [], severe = false, soft = false, toDraw = false, dogma = true }) {
  const before = new Chess(fenBefore);
  const after = new Chess(move.after);
  const me = move.color;
  const opp = other(me);
  const out = [];
  const endgame = isEndgame(before);
  const opening = isOpening(before);
  const undev = undeveloped(before, me);
  const rights = before.getCastlingRights(me);
  const canCastle = rights.k || rights.q;
  const castling = move.san.startsWith('O-O');
  const reply = line[0];
  const myNext = line[1];
  const P = pieceInfo(move.piece);
  const homeRank = me === 'w' ? '2' : '7';
  const king = pieces(before, me).find((p) => p.type === 'k');

  // Finale de pions : le pion poussé avant que le roi ne soit passé devant
  if (toDraw && pawnEnding(before) && move.piece === 'p') {
    const ahead = me === 'w' ? +king.square[1] > +move.to[1] : +king.square[1] < +move.to[1];
    if (!ahead) out.push(t`Tu pousses le pion trop tôt : en finale roi et pion, ton roi doit d'abord passer devant son pion pour lui ouvrir la route.`);
  }

  // Sécurité du roi
  if (move.piece === 'k' && !castling && canCastle && !endgame && !before.inCheck()) {
    out.push(t`En bougeant ton roi, tu perds le droit de roquer : il restera exposé au centre.`);
  } else if (!soft && reply && reply.captured && reply.piece !== 'p' && !endgame && myNext && myNext.piece === 'k'
    && myNext.captured && myNext.to === reply.to) {
    out.push('cdef'.includes(reply.to[0])
      ? t`Après le sacrifice <b>${frSan(reply.san)}</b>, ton roi doit reprendre et se retrouve exposé au milieu de l'échiquier.`
      : t`Après le sacrifice <b>${frSan(reply.san)}</b>, ton roi doit reprendre : son abri est démoli.`);
  } else if (!soft && reply && reply.san.includes('+') && myNext && myNext.piece === 'k'
    && !myNext.san.startsWith('O-O') && canCastle) {
    out.push(t`Après <b>${frSan(reply.san)}</b>, ton roi doit bouger et tu ne pourras plus roquer.`);
  }
  if (move.piece === 'p' && !move.captured && move.from[1] === homeRank && !endgame) {
    const kf = king.square[0];
    // (Seulement si l'adversaire peut aussitôt en profiter par un échec : la Hollandaise ou f3 dans l'Est-indienne ne risquent rien.)
    if (move.from[0] === 'f' && kf === 'e' && opening && dogma && new Chess(move.after).moves().some((x) => x.includes('+'))) {
      out.push(t`Avancer le pion f ouvre des lignes vers ton roi, qui n'a pas encore roqué.`);
    } else if (dogma && 'gh'.includes(kf) && 'gh'.includes(move.from[0])) {
      out.push(t`Avancer les pions devant ton roi affaiblit son abri.`);
    } else if (dogma && 'abc'.includes(kf) && 'abc'.includes(move.from[0])) {
      out.push(t`Avancer les pions devant ton roi affaiblit son abri.`);
    }
  }

  // Colonne ouverte sur le roi
  const opened = soft ? null : openedFile(move, reply);
  if (opened) out.unshift(opened);

  // Développement
  // (Si le coup recommandé sort lui aussi la dame, ou rejoue lui aussi une pièce, la règle ne vaut pas ici.)
  const top = best[0];
  if (dogma && opening && move.piece === 'q' && move.from === (me === 'w' ? 'd1' : 'd8') && undev >= 2 && !move.captured
    && !(top && top.piece === 'q')) {
    out.push(t`Sortir la dame aussi tôt l'expose aux attaques. Développe d'abord tes cavaliers et tes fous.`);
  }
  if (dogma && opening && 'nb'.includes(move.piece) && !isHome(move.from, move.piece, me) && undev >= 2 && !move.captured
    && !(top && 'nb'.includes(top.piece) && !isHome(top.from, top.piece, me)) && !replayForReason(fenBefore, move)) {
    out.push(t`Tu rejoues une pièce déjà sortie alors que d'autres attendent encore sur leur case de départ.`);
  }

  // Temps perdu : la pièce jouée est chassée par la réponse adverse
  let chased = false;
  if (!soft && reply && myNext && !'pk'.includes(move.piece) && myNext.from === move.to) {
    const c = new Chess(move.after);
    c.move(reply.san);
    if (c.attackers(move.to, opp).includes(reply.to)) {
      chased = true;
      const develops = isHome(reply.from, reply.piece, opp) || (reply.piece === 'p' && CENTER.includes(reply.to));
      out.push(t`Après <b>${frSan(reply.san)}</b>, ${P.poss} ${P.name} est attaqué${fem(P)} et doit rebouger : tu perds un temps`
        + (develops ? t` pendant que l'adversaire améliore sa position.` : t`.`));
    }
  }

  // Pièce qui gêne son propre camp
  const blockRank = me === 'w' ? '3' : '6';
  if (opening && 'bqn'.includes(move.piece) && 'de'.includes(move.to[0]) && move.to[1] === blockRank) {
    const pawn = before.get(move.to[0] + homeRank);
    if (pawn && pawn.type === 'p' && pawn.color === me) {
      out.push(t`${cap(P.poss)} ${P.name} en ${move.to} bloque ton pion ${move.to[0]}, ce qui gêne la sortie de tes autres pièces.`);
    }
  }

  // Pièce laissée sans défense
  if (!soft) {
    const already = new Set(hanging(before, me).map((p) => p.square));
    // Une pièce qui vient de prendre une pièce de même valeur n'est pas « en prise » : c'est un échange.
    const traded = move.captured && VALUE[move.captured] >= VALUE[move.piece];
    // Si le coup donne échec, une pièce n'est « en prise » que si la prendre pare l'échec : sinon l'adversaire
    // doit d'abord s'occuper de son roi (échec à la découverte, par exemple), et la pièce pourra repartir.
    const takeable = after.isCheck() ? new Set(after.moves({ verbose: true }).filter((m) => m.captured).map((m) => m.to)) : null;
    const loose = hanging(after, me).find((p) => !already.has(p.square) && !(chased && p.square === move.to)
      && !(traded && p.square === move.to) && !(takeable && !takeable.has(p.square)));
    if (loose) {
      const L = pieceInfo(loose.type);
      out.push(t`${cap(L.poss)} ${L.name} en ${loose.square} est attaqué${fem(L)} et pas assez défendu${fem(L)}.`);
    }
  }

  // Coups sans rapport avec les priorités de l'ouverture (un pion b ou g d'un pas prépare un fianchetto)
  const fianchetto = move.piece === 'p' && 'bg'.includes(move.from[0]) && Math.abs(+move.to[1] - +move.from[1]) === 1;
  if (dogma && opening && move.piece === 'p' && 'ah'.includes(move.from[0]) && !move.captured && undev >= 2) {
    out.push(t`Ce coup de pion au bord de l'échiquier n'aide ni ton développement ni le contrôle du centre.`);
  } else if (dogma && !out.length && opening && undev >= 3 && !castling && !fianchetto
    && !('nb'.includes(move.piece) && isHome(move.from, move.piece, me))
    && !(move.piece === 'p' && 'cdef'.includes(move.from[0])) && !move.captured) {
    out.push(t`Tu as encore ${undev} pièces sur leur case de départ : dans l'ouverture, chaque coup devrait t'aider à les sortir.`);
  }

  // Abri du roi abîmé : un pion du roque doit reprendre et quitte sa colonne.
  if (!soft) {
    const broken = shelterBroken(fenBefore, move, line, best);
    if (broken) out.push(broken);
  }

  // Structure de pions : un défaut durable, mais jamais la raison d'une grosse erreur.
  if (!soft && !severe) {
    const damage = structureDamage(fenBefore, move, line, best);
    if (damage) out.push(damage);
  }
  return out;
}

// Ce que le meilleur coup apporte. Chaque élément :
//   kind : nature de l'idée ; text : phrase au passé qui nomme le coup ; hint : au passé, sans le nommer ;
//   tip : indice au présent, sans le nommer ; why : but du coup (« pour ... ») ; now : au présent, quand
//   c'est le coup que tu viens de jouer.
// prev : dernier coup de l'adversaire (pour reconnaître une reprise).
export function merits({ fenBefore, bestMove, prev = null }) {
  const before = new Chess(fenBefore);
  const after = new Chess(bestMove.after);
  const me = bestMove.color;
  const opp = other(me);
  const san = `<b>${frSan(bestMove.san)}</b>`;
  const out = [];
  const endgame = isEndgame(before);
  const opening = isOpening(before);
  const M = pieceInfo(bestMove.piece);

  // Parer un mat
  const mate = mateThreat(fenBefore);
  if (mate && !quickMate(after)) {
    const threat = `<b>${frSan(mate.san)}</b>`;
    out.push({ kind: 'parry', text: t`${san} parait la menace de mat (${threat}).`, hint: t`Attention : ton adversaire menaçait de te mater.`, tip: t`Attention : ton adversaire menace de te mater.`, why: t`pour parer la menace de mat (${threat})`, now: t`Tu pares la menace de mat.` });
  }

  // Promotion
  if (bestMove.promotion) {
    const Q = pieceInfo(bestMove.promotion);
    out.push(bestMove.promotion === 'q'
      ? { kind: 'promote', text: t`${san} faisait dame : ton pion devient la pièce la plus forte.`, hint: t`Tu pouvais promouvoir ton pion.`, tip: t`Tu peux promouvoir ton pion.`, why: t`pour faire dame`, now: t`Ton pion devient une dame !` }
      : { kind: 'promote', text: t`${san} promouvait ton pion en ${Q.name}.`, hint: t`Tu pouvais promouvoir ton pion.`, tip: t`Tu peux promouvoir ton pion.`, why: t`pour promouvoir ton pion en ${Q.name}`, now: t`Ton pion devient ${Q.un} ${Q.name}.` });
  }

  // Mats élémentaires : roi adverse seul contre une dame ou une tour
  const lone = pieces(before, opp).length === 1 && pieces(before, me).some((p) => 'qr'.includes(p.type))
    && !after.isCheckmate() && 'kqr'.includes(bestMove.piece);
  const oppK = pieces(before, opp).find((p) => p.type === 'k');
  const boxed = lone && (bestMove.piece === 'k'
    ? kingDist(bestMove.to, oppK.square) < kingDist(bestMove.from, oppK.square)
    : !enPrise(after, { square: bestMove.to, type: bestMove.piece, color: me }) && kingRoom(after, opp) < kingRoom(before, opp));
  if (boxed) {
    out.push(bestMove.piece === 'k'
      ? { kind: 'box', text: t`${san} rapprochait ton roi : tes pièces ont besoin de lui pour mater.`, hint: t`Approche ton roi : tes pièces ont besoin de lui pour mater.`, tip: t`Approche ton roi : tes pièces ont besoin de lui pour mater.`, why: t`pour rapprocher ton roi du roi adverse`, now: t`Ton roi se rapproche : il va aider à mater.` }
      : { kind: 'box', text: t`${san} réduisait l'espace du roi adverse : repousse-le vers le bord, c'est là qu'on mate.`, hint: t`Réduis l'espace du roi adverse pour le repousser vers le bord.`, tip: t`Réduis l'espace du roi adverse pour le repousser vers le bord.`, why: t`pour réduire l'espace du roi adverse`, now: t`Tu réduis l'espace du roi adverse.` });
  }

  // Attaque à la découverte
  const disc = discovery(before, after, bestMove);
  if (disc) {
    const B = pieceInfo(disc.byType);
    const aim = nameTargets([disc.target], false);
    out.push({ kind: 'discovery', text: t`${san} était une attaque à la découverte : en bougeant, ${M.poss} ${M.name} dégageait ${B.poss} ${B.name}, qui attaquait ${aim}.`, hint: t`Tu avais une attaque à la découverte : une pièce qui bouge en libère une autre.`, tip: t`Cherche une attaque à la découverte : une de tes pièces en cache une autre.`, why: t`: c'est une attaque à la découverte sur ${aim}`, now: t`C'est une attaque à la découverte : ${B.poss} ${B.name} attaque maintenant ${aim}.` });
  }

  // Échec à la découverte : l'échec vient d'une pièce que le coup a dégagée (échec double si les deux donnent échec).
  const oppKing = pieces(after, opp).find((p) => p.type === 'k');
  const checkers = after.inCheck() && oppKing ? after.attackers(oppKing.square, me) : [];
  const unveiled = checkers.find((s) => s !== bestMove.to);
  // Un roque qui donne échec par la tour, ou une prise en passant, ne sont pas présentés comme une découverte.
  const discCheck = !!unveiled && !bestMove.san.startsWith('O-O') && !after.isCheckmate();
  if (discCheck) {
    const B = pieceInfo(after.get(unveiled).type);
    const double = checkers.length > 1;
    // Pendant que le roi pare l'échec, la pièce qui a bougé peut attaquer autre chose.
    // (L'adversaire doit d'abord parer l'échec : la pièce qui a bougé ne risque rien si aucune parade ne la prend.)
    const immune = double || !after.moves({ verbose: true }).some((m) => m.captured && m.to === bestMove.to);
    const prey = immune ? pieces(after, opp)
      .filter((p) => p.type !== 'k' && after.attackers(p.square, me).includes(bestMove.to)
        && (VALUE[p.type] > VALUE[bestMove.piece] || enPrise(after, p)))
      .sort((x, y) => VALUE[y.type] - VALUE[x.type])[0] : null;
    const aim = prey ? nameTargets([prey], false) : '';
    out.push(double
      ? { kind: 'discovery', text: t`${san} était un échec double : ${M.poss} ${M.name} et ${B.poss} ${B.name} donnaient échec en même temps, et le roi était obligé de bouger.`, hint: t`Tu avais un échec à la découverte : une pièce qui bouge en libère une autre.`, tip: t`Cherche un échec à la découverte : une de tes pièces en cache une autre.`, why: t`: c'est un échec double, le roi est obligé de bouger`, now: t`C'est un échec double : ${M.poss} ${M.name} et ${B.poss} ${B.name} donnent échec en même temps, et le roi est obligé de bouger.` }
      : prey
        ? { kind: 'discovery', text: t`${san} était un échec à la découverte : ${M.poss} ${M.name} dégageait ${B.poss} ${B.name}, qui donnait échec, et attaquait en même temps ${aim}.`, hint: t`Tu avais un échec à la découverte : une pièce qui bouge en libère une autre.`, tip: t`Cherche un échec à la découverte : une de tes pièces en cache une autre.`, why: t`: c'est un échec à la découverte, et ${M.poss} ${M.name} attaque en même temps ${aim}`, now: t`C'est un échec à la découverte : ${B.poss} ${B.name} donne échec, et ${M.poss} ${M.name} attaque en même temps ${aim}.` }
        : { kind: 'discovery', text: t`${san} était un échec à la découverte : en bougeant, ${M.poss} ${M.name} dégageait ${B.poss} ${B.name}, qui donnait échec.`, hint: t`Tu avais un échec à la découverte : une pièce qui bouge en libère une autre.`, tip: t`Cherche un échec à la découverte : une de tes pièces en cache une autre.`, why: t`: c'est un échec à la découverte`, now: t`C'est un échec à la découverte : en bougeant, ${M.poss} ${M.name} dégage ${B.poss} ${B.name}, qui donne échec.` });
  }

  // Enfilade
  const sk = skewer(after, bestMove.to);
  if (sk) {
    const F = nameTargets([sk.front], false);
    const B = nameTargets([sk.back], false);
    out.push({ kind: 'skewer', text: t`${san} était une enfilade : ${F} doit s'écarter, et ${B} juste derrière est à prendre.`, hint: t`Tu avais une enfilade : deux pièces adverses sur la même ligne.`, tip: t`Cherche une enfilade : deux pièces adverses sont sur la même ligne.`, why: t`: c'est une enfilade, ${F} doit s'écarter et ${B} est à prendre`, now: t`C'est une enfilade : ${F} doit s'écarter, et ${B} est à prendre.` });
  }

  // Fourchette
  const fork = forkTargets(after, bestMove.to);
  if (fork.length) {
    const both = nameTargets(fork, false);
    out.push({ kind: 'fork', stake: Math.max(...fork.filter((p) => p.type !== 'k').map((p) => VALUE[p.type])), text: t`${san} était une fourchette : ${M.poss} ${M.name} attaquait à la fois ${both}.`, hint: t`Tu avais un coup qui attaque deux pièces à la fois.`, tip: t`Tu peux attaquer deux pièces à la fois.`, why: t`: c'est une fourchette sur ${both}`, now: t`C'est une fourchette : tu attaques à la fois ${both}.` });
  }

  // Sauver une pièce attaquée
  const stillHanging = new Set(hanging(after, me).map((p) => p.square));
  const saved = hanging(before, me).find((p) => !stillHanging.has(p.square === bestMove.from ? bestMove.to : p.square));
  // (Si le coup ne défend pas la pièce mais cloue celle qui l'attaquait, c'est le clouage qu'il faut nommer.)
  const pinSaves = saved && saved.square !== bestMove.from && !after.attackers(saved.square, me).includes(bestMove.to)
    ? after.attackers(saved.square, opp).map((sq) => ({ ...after.get(sq), square: sq, behind: 'k' })).find((a) => absolutePin(after, a.square))
    : null;
  if (saved && !pinSaves) {
    const S = pieceInfo(saved.type);
    const moved = saved.square === bestMove.from;
    out.push({
      kind: 'save', square: saved.square, moved,
      text: moved
        ? t`${san} mettait à l'abri ${S.poss} ${S.name}, qui était attaqué${fem(S)}.`
        : t`${san} protégeait ${S.poss} ${S.name} en ${saved.square}, qui était attaqué${fem(S)}.`,
      hint: t`Regarde bien : ${S.poss} ${S.name} en ${saved.square} était attaqué${fem(S)}.`,
      tip: t`Attention, ${S.poss} ${S.name} en ${saved.square} est attaqué${fem(S)}.`,
      why: moved ? t`pour mettre ${S.poss} ${S.name} à l'abri` : t`pour protéger ${S.poss} ${S.name} en ${saved.square}`,
      now: moved ? t`Tu mets ${S.poss} ${S.name} à l'abri.` : t`Tu protèges ${S.poss} ${S.name} en ${saved.square}.`,
    });
  }

  // Prendre, ou reprendre
  if (bestMove.captured) {
    const C = pieceInfo(bestMove.captured);
    const what = bestMove.flags.includes('e')
      ? t`${C.art} ${C.name} en ${capturedSquare(bestMove)}, en passant`
      : t`${C.art} ${C.name} en ${capturedSquare(bestMove)}`;
    if (prev && prev.captured && prev.to === bestMove.to) {
      out.push({ kind: 'capture', text: t`${san} reprenait ${what}.`, hint: t`Tu pouvais reprendre la pièce qui venait de capturer.`, tip: t`Tu peux reprendre.`, why: t`pour reprendre ${what}`, now: t`Tu reprends ${C.art} ${C.name}.` });
    } else if (bestMove.piece !== 'p' && VALUE[bestMove.captured] === VALUE[bestMove.piece] && attackersOf(after, bestMove.to, opp).length) {
      // Même valeur, et la pièce qui prend sera reprise : c'est un échange, pas un gain.
      out.push({ kind: 'capture', text: t`${san} échangeait ${M.poss} ${M.name} contre ${what}.`, hint: t`Tu avais un échange intéressant.`, tip: t`Tu peux faire un échange.`, why: t`pour échanger ${M.poss} ${M.name} contre ${what}`, now: t`Tu échanges ${M.poss} ${M.name} contre ${what}.` });
    } else {
      out.push({ kind: 'capture', text: t`${san} prenait ${what}.`, hint: t`Tu avais une prise intéressante.`, tip: t`Tu peux capturer quelque chose.`, why: t`pour capturer ${what}`, now: t`Tu prends ${what}.` });
    }
  }

  // Clouer une pièce adverse
  const pinned = newPin(before, after, bestMove) || pinSaves;
  if (pinned) {
    const X = pieceInfo(pinned.type);
    const behind = pinned.behind === 'k' ? t`son roi` : t`sa dame`;
    out.push({ kind: 'pin', text: t`${san} clouait ${X.art} ${X.name} adverse en ${pinned.square} : cette pièce ne peut plus bouger sans exposer ${behind}.`, hint: t`Tu avais un clouage : une pièce adverse est alignée avec une pièce plus précieuse.`, tip: t`Cherche un clouage : une pièce adverse est alignée avec une pièce plus précieuse.`, why: t`pour clouer ${X.art} ${X.name} adverse en ${pinned.square}`, now: t`Tu cloues ${X.art} ${X.name} adverse en ${pinned.square} : cette pièce ne peut plus bouger sans exposer ${behind}.` });
  }

  // Créer une menace
  const oppAlready = new Set(hanging(before, opp).map((p) => p.square));
  const target = hanging(after, opp).find((p) => !oppAlready.has(p.square) && after.attackers(p.square, me).includes(bestMove.to));
  if (target && !fork.length && !discCheck && !enPrise(after, { square: bestMove.to, type: bestMove.piece, color: me })) {
    const T = pieceInfo(target.type);
    out.push({ kind: 'threat', text: t`${san} attaquait ${T.art} ${T.name} adverse en ${target.square} et te donnait l'initiative.`, hint: t`Tu avais un coup qui crée une menace.`, tip: t`Tu peux créer une menace.`, why: t`pour attaquer ${T.art} ${T.name} adverse en ${target.square}`, now: t`Tu attaques ${T.art} ${T.name} adverse en ${target.square}.` });
  }

  if (bestMove.san.includes('+') && !fork.length && !disc && !discCheck && !sk && !boxed && !endgame) {
    out.push({ kind: 'check', text: t`${san} donnait échec et te gardait l'initiative.`, hint: t`Tu avais un échec utile.`, tip: t`Tu as un échec utile.`, why: t`pour donner échec et garder l'initiative`, now: t`Tu donnes échec et tu gardes l'initiative.` });
  }
  // Empêcher le roque adverse
  const oppTurn = withTurn(before, opp);
  const rights = after.getCastlingRights(opp);
  if (oppTurn && (rights.k || rights.q) && !after.inCheck()
    && oppTurn.moves().some((s) => s.startsWith('O-O')) && !after.moves().some((s) => s.startsWith('O-O'))) {
    out.push({ kind: 'nocastle', text: t`${san} empêchait le roi adverse de roquer : il reste coincé au centre.`, hint: t`Tu avais un coup qui empêche le roi adverse de roquer.`, tip: t`Tu peux empêcher le roi adverse de roquer.`, why: t`pour empêcher le roi adverse de roquer`, now: t`Tu empêches le roi adverse de roquer : il reste coincé au centre.` });
  }
  if (bestMove.san.startsWith('O-O')) {
    out.push({ kind: 'castle', text: t`Le roque (${san}) mettait ton roi à l'abri et activait ta tour.`, hint: t`Pense à la sécurité de ton roi.`, tip: t`Pense à la sécurité de ton roi.`, why: t`pour mettre ton roi à l'abri`, now: t`Ton roi est à l'abri et ta tour entre en jeu.` });
  }

  // Écarter une pièce attaquée par une pièce de même valeur (ou moins chère)
  if ('nbrq'.includes(bestMove.piece) && !bestMove.captured && !(saved && saved.square === bestMove.from)) {
    const chasers = before.attackers(bestMove.from, opp)
      .filter((sq) => VALUE[before.get(sq).type] < VALUE[bestMove.piece])
      .sort((a, b) => VALUE[before.get(a).type] - VALUE[before.get(b).type]);
    if (chasers.length && !after.attackers(bestMove.to, opp).length) {
      const A = pieceInfo(before.get(chasers[0]).type);
      const by = t`${A.art} ${A.name} en ${chasers[0]}`;
      out.push({ kind: 'dodge', text: t`${san} écartait ${M.poss} ${M.name}, attaqué${fem(M)} par ${by}.`, hint: t`Regarde bien : ${M.poss} ${M.name} en ${bestMove.from} était attaqué${fem(M)}.`, tip: t`Attention, ${M.poss} ${M.name} en ${bestMove.from} est attaqué${fem(M)}.`, why: t`pour écarter ${M.poss} ${M.name}, attaqué${fem(M)} par ${by}`, now: t`Tu mets ${M.poss} ${M.name} à l'abri.` });
    }
  }

  if ('nb'.includes(bestMove.piece) && isHome(bestMove.from, bestMove.piece, me)) {
    out.push({ kind: 'develop', text: t`${san} développait ${mine(bestMove.piece)} : chaque pièce sortie compte dans l'ouverture.`, hint: t`Il te reste des pièces à développer.`, tip: t`Développe tes pièces : il en reste sur leur case de départ.`, why: t`pour développer ${mine(bestMove.piece)}`, now: t`Tu développes ${mine(bestMove.piece)}.` });
  }
  if (bestMove.piece === 'p' && !bestMove.captured && CENTER.includes(bestMove.to) && !endgame) {
    out.push({ kind: 'center', text: t`${san} occupait le centre avec un pion et donnait de l'espace à tes pièces.`, hint: t`Regarde du côté du centre.`, tip: t`Tu peux prendre de l'espace au centre.`, why: t`pour occuper le centre`, now: t`Tu occupes le centre et tu donnes de l'espace à tes pièces.` });
  }
  const openFile = (f) => ![...pieces(after, me), ...pieces(after, opp)].some((p) => p.type === 'p' && p.square[0] === f);
  if (bestMove.piece === 'r' && bestMove.from[0] !== bestMove.to[0] && openFile(bestMove.to[0]) && !openFile(bestMove.from[0])) {
    out.push({ kind: 'file', text: t`${san} plaçait ta tour sur une colonne ouverte, où elle est bien plus active.`, hint: t`Tes tours sont plus fortes sur les colonnes ouvertes.`, tip: t`Tes tours sont plus fortes sur les colonnes ouvertes.`, why: t`pour placer ta tour sur une colonne ouverte`, now: t`Ta tour prend une colonne ouverte.` });
  }
  if (endgame && bestMove.piece === 'p' && !bestMove.promotion && isPassed(after, bestMove.to, me)) {
    out.push({ kind: 'passed', text: t`${san} faisait avancer ton pion passé vers la promotion.`, hint: t`En finale, pousse tes pions passés.`, tip: t`En finale, pousse tes pions passés.`, why: t`pour faire avancer ton pion passé`, now: t`Ton pion passé se rapproche de la promotion.` });
  }
  const centre = (sq) => Math.min(fileOf(sq), 7 - fileOf(sq)) + Math.min(rankOf(sq) - 1, 8 - rankOf(sq));
  const nearer = kingDist(bestMove.to, oppK.square) < kingDist(bestMove.from, oppK.square) || centre(bestMove.to) > centre(bestMove.from);
  if (endgame && bestMove.piece === 'k' && !boxed && !lone) {
    const df = Math.abs(oppKing.square.charCodeAt(0) - bestMove.to.charCodeAt(0));
    const dr = Math.abs(+oppKing.square[1] - +bestMove.to[1]);
    const pawns = pawnEnding(after);
    const leads = pawns && pieces(after, me).some((p) => p.type === 'p'
      && !after.get(p.square[0] + (+p.square[1] + (me === 'w' ? 1 : -1)))
      && Math.abs(p.square.charCodeAt(0) - bestMove.to.charCodeAt(0)) <= 1
      && (me === 'w' ? +p.square[1] < +bestMove.to[1] : +p.square[1] > +bestMove.to[1]));
    // (L'adversaire qui a plusieurs coups de pion en réserve peut passer son tour : l'opposition ne lui coûte rien.)
    const spare = pieces(after, opp).filter((p) => p.type === 'p').reduce((n, p) => n + after.moves({ square: p.square }).length, 0) >= 2;
    if (pawns && !spare && ((df === 0 && dr === 2) || (dr === 0 && df === 2))) {
      out.push({ kind: 'opposition', text: t`${san} prenait l'opposition : les deux rois se font face, et c'est à l'adversaire de céder le passage.`, hint: t`En finale de pions, pense à l'opposition : place ton roi en face du roi adverse.`, tip: t`En finale de pions, pense à l'opposition : place ton roi en face du roi adverse.`, why: t`pour prendre l'opposition`, now: t`Tu prends l'opposition : c'est à l'adversaire de céder le passage.` });
    } else if (leads) {
      out.push({ kind: 'lead', text: t`${san} plaçait ton roi devant ton pion : c'est lui qui doit ouvrir la route.`, hint: t`En finale de pions, ton roi doit marcher devant son pion.`, tip: t`En finale de pions, ton roi doit marcher devant son pion.`, why: t`pour placer ton roi devant ton pion`, now: t`Ton roi passe devant son pion pour lui ouvrir la route.` });
    } else if (nearer) {
      out.push({ kind: 'king', text: t`${san} activait ton roi : en finale, le roi devient une pièce d'attaque.`, hint: t`En finale, ton roi doit participer.`, tip: t`En finale, ton roi doit participer.`, why: t`pour activer ton roi`, now: t`Ton roi entre en jeu : en finale, c'est une pièce d'attaque.` });
    }
  }

  // Mettre une pièce adverse sous pression
  if (!bestMove.captured && !fork.length && !target && !enPrise(after, { square: bestMove.to, type: bestMove.piece, color: me })) {
    const hit = pieces(after, opp).find((p) => 'nbrq'.includes(p.type) && VALUE[p.type] >= VALUE[bestMove.piece]
      && after.attackers(p.square, me).includes(bestMove.to));
    if (hit && bestMove.piece !== 'k') {
      const T = pieceInfo(hit.type);
      out.push({ kind: 'pressure', text: t`${san} attaquait ${T.art} ${T.name} adverse en ${hit.square} et l'obligeait à réagir.`, hint: t`Tu avais un coup qui attaque une pièce adverse.`, tip: t`Tu peux attaquer une pièce adverse.`, why: t`pour attaquer ${T.art} ${T.name} adverse en ${hit.square}`, now: t`Tu attaques ${T.art} ${T.name} adverse en ${hit.square}.` });
    }
  }
  // Levier de pion
  if (bestMove.piece === 'p' && !bestMove.captured && !endgame) {
    const lever = pieces(after, opp).find((p) => p.type === 'p' && after.attackers(p.square, me).includes(bestMove.to));
    if (lever) {
      out.push({ kind: 'lever', text: t`${san} attaquait le pion adverse en ${lever.square} pour ouvrir le jeu.`, hint: t`Un de tes pions pouvait attaquer un pion adverse.`, tip: t`Un de tes pions peut attaquer un pion adverse.`, why: t`pour attaquer le pion adverse en ${lever.square}`, now: t`Tu attaques le pion adverse en ${lever.square} pour ouvrir le jeu.` });
    }
  }
  if (!out.length && opening && bestMove.piece === 'p' && !bestMove.captured && 'cdef'.includes(bestMove.from[0])) {
    out.push({ kind: 'support', text: t`${san} soutenait ton centre et ouvrait des lignes pour tes pièces.`, hint: t`Regarde du côté du centre.`, tip: t`Renforce ton centre.`, why: t`pour soutenir ton centre`, now: t`Tu soutiens ton centre et tu ouvres des lignes pour tes pièces.` });
  }
  return out;
}
