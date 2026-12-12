// Force de l'adversaire selon l'Elo choisi.
//
// À partir de 1400, c'est le réglage UCI_Elo de Stockfish. En dessous (son minimum est 1320), Stockfish à
// profondeur limitée ne suffit pas : il voit toujours les captures (recherche de quiescence), donc il ne laisse
// presque jamais une pièce en prise, alors que c'est l'erreur la plus courante d'un débutant. Aux bas niveaux,
// l'adversaire joue donc de temps en temps un coup « distrait » : il regarde ce que son coup gagne, sans
// regarder la réponse. Il prend une pièce défendue, laisse une pièce attaquée, ne voit pas la menace.
//
// Les valeurs de TABLE sont mesurées par tools/bench/levels.mjs : chaque niveau doit se placer environ
// 100 Elo sous le suivant, et 1300 juste sous le réglage UCI_Elo 1400 de Stockfish.
// Mesure du 2026-12-11 (150 parties par paire, Stockfish 1400 fixé à 1400) : 500 → 572, 600 → 626, 700 → 732,
// 800 → 887, 900 → 957, 1000 → 1026, 1100 → 1119, 1200 → 1145, 1300 → 1282. L'ancien réglage (profondeur
// seule) mettait 800 à ~1076 et tassait 800 à 1300 dans 200 Elo.

// depth : profondeur de Stockfish (niveau 0) pour les coups normaux, ou uci : son réglage UCI_Elo ;
// slip : part des coups distraits ; wild : part des coups joués au hasard (sous 800, un coup distrait prend encore
// toute pièce offerte : ça ne suffit pas pour descendre sous ~770) ; cheese : part des parties où il tente un mat
// rapide en ouverture.
// Stockfish au niveau 0 plafonne vers 1270 sur cette échelle, quelle que soit la profondeur : 1300 prend donc
// le plus bas réglage UCI_Elo (1320).
export const TABLE = {
  500: { depth: 1, slip: 0.50, wild: 0.40, cheese: 0.25 },
  600: { depth: 1, slip: 0.50, wild: 0.25, cheese: 0.20 },
  700: { depth: 1, slip: 0.45, wild: 0.12, cheese: 0.15 },
  800: { depth: 1, slip: 0.34, cheese: 0.10 },
  900: { depth: 1, slip: 0.18 },
  1000: { depth: 2, slip: 0.12 },
  1100: { depth: 3, slip: 0.05 },
  1200: { depth: 6, slip: 0.03 },
  1300: { uci: 1320, slip: 0.04 },
};

function lowLevel(elo) {
  const key = Math.max(500, Math.min(1300, Math.round(elo / 100) * 100));
  return TABLE[key];
}

// À partir de 1400 : la valeur UCI_Elo envoyée à Stockfish pour chaque niveau affiché. PROVISOIRE : une première
// mesure (sans ouvertures variées) trouvait UCI_Elo tassé dans l'app (version « lite » du moteur, 700 ms par
// coup) ; cette table corrige ce tassement, mais la mesure suivante l'a trouvée trop forte (2500 mesuré vers
// 2700). Au-dessus de 1400, l'erreur du banc s'additionne de cran en cran (environ ±200 vers 2500) : il faut
// une mesure plus longue pour trancher. UCI_Elo plafonne vers 2950 (à 3190) : 3100 est donc la pleine force,
// limitée en nœuds plutôt qu'en temps pour jouer pareil sur un téléphone lent ou dans la version en ligne.
export const HIGH = {
  1400: { uci: 1400 }, 1500: { uci: 1460 }, 1600: { uci: 1520 }, 1700: { uci: 1580 }, 1800: { uci: 1720 },
  1900: { uci: 1890 }, 2000: { uci: 2070 }, 2100: { uci: 2270 }, 2200: { uci: 2390 }, 2300: { uci: 2530 },
  2400: { uci: 2670 }, 2500: { uci: 2770 }, 2600: { uci: 2860 }, 2700: { uci: 2920 }, 2800: { uci: 2990 },
  2900: { uci: 3030 }, 3000: { uci: 3090 }, 3100: { nodes: 30000 },
};

export function opponentParams(elo) {
  if (elo >= 3200) {
    return { options: { UCI_LimitStrength: false, 'Skill Level': 20 }, go: 'movetime 1500' };
  }
  if (elo >= 1400) {
    const h = HIGH[Math.min(3100, Math.round(elo / 100) * 100)];
    // ±20 % au hasard : sans hasard, la pleine force rejouerait toujours la même partie.
    if (h.nodes) return { options: { UCI_LimitStrength: false, 'Skill Level': 20 }, go: `nodes ${Math.round(h.nodes * (0.8 + 0.4 * Math.random()))}` };
    return { options: { UCI_LimitStrength: true, UCI_Elo: h.uci, 'Skill Level': 20 }, go: 'movetime 700' };
  }
  return lowParams(lowLevel(elo));
}

// Réglage du moteur pour une ligne de TABLE.
export function lowParams(l) {
  if (l.uci) return { options: { UCI_LimitStrength: true, UCI_Elo: l.uci, 'Skill Level': 20 }, go: 'movetime 700' };
  return { options: { UCI_LimitStrength: false, 'Skill Level': 0 }, go: `depth ${l.depth}` };
}

// Le coup « humain » de l'adversaire à ce niveau : un coup au hasard, un coup distrait, ou null (le moteur joue).
export function humanMove(game, elo, rng = Math.random) {
  if (elo >= 1400) return null;
  const l = lowLevel(elo);
  return humanMoveFor(game, l, rng);
}

// Même chose pour une ligne de TABLE (le banc de mesure essaie d'autres valeurs).
export function humanMoveFor(game, l, rng = Math.random) {
  const r = rng();
  if (r < (l.wild || 0)) {
    // Un coup sans but, mais pas une promenade du roi : même un débutant ne sort pas son roi sans raison.
    const all = game.moves({ verbose: true });
    const calm = all.filter((m) => m.piece !== 'k' || m.flags.includes('k') || m.flags.includes('q'));
    const moves = calm.length ? calm : all;
    return moves.length ? moves[Math.floor(rng() * moves.length)] : null;
  }
  return r < (l.wild || 0) + (l.slip || 0) ? carelessMove(game, rng) : null;
}

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const CENTER = (sq) => {
  const f = sq.charCodeAt(0) - 97;
  const r = +sq[1] - 1;
  return 3.5 - Math.max(Math.abs(f - 3.5), Math.abs(r - 3.5));   // 0 au bord, 3 au centre
};

// Le coup distrait : celui qui semble bon quand on ne regarde que son propre coup. game : partie chess.js
// (non modifiée). Renvoie un coup chess.js, ou null s'il n'y a aucun coup légal.
export function carelessMove(game, rng = Math.random) {
  const moves = game.moves({ verbose: true });
  if (!moves.length) return null;
  const opening = game.history().length < 20;
  let best = null;
  let bestScore = -Infinity;
  for (const m of moves) {
    let s = 0;
    if (m.captured) s += VALUE[m.captured] * 1.5;                 // on prend, sans regarder qui reprend
    if (m.promotion) s += VALUE[m.promotion];
    if (m.san.includes('#')) s += 50;                            // un mat en un se voit, même distrait
    else if (m.san.includes('+')) s += 0.6;
    if (m.flags.includes('k') || m.flags.includes('q')) s += 1.2;
    if (m.piece === 'n' || m.piece === 'b') {
      s += 0.25 * (CENTER(m.to) - CENTER(m.from));
      if (opening && (m.from[1] === '1' || m.from[1] === '8')) s += 0.5;   // sortir les pièces
    }
    if (m.piece === 'p') s += 0.2 * CENTER(m.to);
    if (m.piece === 'k' && !m.flags.includes('k') && !m.flags.includes('q')) s -= 1;
    if (m.piece === 'q' && opening) s -= 0.3;
    s += rng() * 2;                                              // l'humeur du moment
    if (s > bestScore) { bestScore = s; best = m; }
  }
  return best;
}

// Les mats rapides qu'essaient les débutants : la dame et le fou visent f7 (ou f2), le pion que seul le roi
// défend. Coups visés dans l'ordre (notation anglaise) ; le mat lui-même est trouvé par cheeseMove.
export const CHEESE = {
  w: [['e4', 'Bc4', 'Qh5'], ['e4', 'Qh5', 'Bc4'], ['e4', 'Bc4', 'Qf3']],
  b: [['e5', 'Bc5', 'Qh4'], ['e5', 'Bc5', 'Qf6']],
};

// Le plan de mat rapide de cette partie, ou null. color : le camp de l'adversaire.
export function pickCheese(elo, color, rng = Math.random) {
  const p = elo >= 1400 ? 0 : lowLevel(elo).cheese || 0;
  if (rng() >= p) return null;
  const plans = CHEESE[color];
  return plans[Math.floor(rng() * plans.length)];
}

// Le coup suivant du plan, ou null quand le plan ne s'applique plus : le moteur joue alors normalement.
// Sans mémoire : un coup du plan est fait si la pièce est déjà sur sa case (reculer dans la partie ne gêne pas).
export function cheeseMove(game, plan) {
  if (!plan || game.history().length > 16) return null;
  const moves = game.moves({ verbose: true });
  const mate = moves.find((m) => m.san.endsWith('#'));
  if (mate) return mate;
  const me = game.turn();
  const them = me === 'w' ? 'b' : 'w';
  // Dame attaquée : le débutant la sauve (c'est le moteur qui choisit où).
  for (const row of game.board()) for (const sq of row) {
    if (sq && sq.color === me && sq.type === 'q' && game.isAttacked(sq.square, them)) return null;
  }
  for (const step of plan) {
    const to = step.match(/[a-h][1-8]/g).pop();
    const type = /^[NBRQK]/.test(step) ? step[0].toLowerCase() : 'p';
    const there = game.get(to);
    if (there && there.color === me && there.type === type) continue;          // déjà fait
    const m = moves.find((x) => x.san.replace(/[+#]/, '') === step);
    // Coup impossible, ou case gardée par l'adversaire : même un débutant voit que la pièce y serait prise.
    if (!m || game.isAttacked(to, them)) return null;
    return m;
  }
  return null;   // tout est en place mais pas de mat : f7 est défendu, la tentative est finie
}
