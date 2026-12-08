// L'élève simulé : un joueur humain d'une force donnée (Elo), pas un Stockfish affaibli au hasard.
//
// Chaque coup est d'abord un coup « normal » : l'élève regarde les meilleurs candidats à une profondeur qui
// grandit avec son niveau (un débutant voit un coup et demi, un fort joueur bien plus), puis en choisit un, avec
// une préférence pour les meilleurs (choix doux : plus il est faible, plus il se contente d'un coup moyen).
// S'y ajoutent les fautes humaines typiques, plus fréquentes chez les faibles :
//   - « coup d'espoir » : il prend ce qui se présente ou donne un échec sans regarder la réponse (pièce
//     défendue prise, menace adverse ignorée) ;
//   - « oubli » : il joue un coup raisonnable dans l'absolu, mais comme si l'adversaire n'avait rien menacé
//     (la menace du dernier coup adverse passe inaperçue) ;
//   - « distraction » : un coup quelconque, rare.
import { multipv, load } from './engine.mjs';

const { Chess } = await load('vendor/chess.js');
const { nullMoveFen } = await load('js/coach.js');
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

//            Elo   profondeur  tolérance (cp)  espoir  oubli  distraction
const TABLE = [[600, 1, 220, 0.22, 0.18, 0.04],
  [800, 2, 160, 0.16, 0.15, 0.025],
  [1200, 4, 100, 0.09, 0.10, 0.01],
  [1600, 7, 55, 0.04, 0.05, 0.003],
  [2000, 10, 28, 0.015, 0.02, 0],
  [2400, 13, 12, 0.004, 0.005, 0],
  [2800, 16, 5, 0, 0, 0]];

export function profile(elo) {
  const i = Math.max(0, TABLE.findIndex((r) => r[0] >= elo) - 1);
  const a = TABLE[i];
  const b = TABLE[Math.min(i + 1, TABLE.length - 1)];
  const k = b[0] === a[0] ? 0 : Math.min(1, Math.max(0, (elo - a[0]) / (b[0] - a[0])));
  const mix = (j) => a[j] + (b[j] - a[j]) * k;
  return { depth: Math.round(mix(1)), tol: mix(2), hope: mix(3), oversight: mix(4), random: mix(5) };
}

const uciOf = (m) => m.from + m.to + (m.promotion || '');

// Choix doux parmi les candidats [{uci, cp}] : poids exp(-(écart au meilleur) / tolérance).
function soft(cands, tol, rnd) {
  const top = cands[0].cp;
  const w = cands.map((c) => Math.exp(-Math.min(3000, top - c.cp) / tol));
  let x = rnd() * w.reduce((s, v) => s + v, 0);
  for (let i = 0; i < cands.length; i++) { x -= w[i]; if (x <= 0) return cands[i].uci; }
  return cands[0].uci;
}

// rnd : générateur pseudo-aléatoire (0..1). Renvoie { uci, kind } (kind : normal, espoir, oubli, distraction).
export async function studentMove(chess, elo, rnd) {
  const P = profile(elo);
  const legal = chess.moves({ verbose: true });
  if (legal.length === 1) return { uci: uciOf(legal[0]), kind: 'normal' };
  const r = rnd();
  if (r < P.random) return { uci: uciOf(legal[Math.floor(rnd() * legal.length)]), kind: 'distraction' };
  if (r < P.random + P.hope) {
    // Ce qui saute aux yeux : la plus grosse prise, un échec, sans regarder la réponse.
    const greedy = legal.map((m) => ({ m, v: (m.captured ? VALUE[m.captured] : 0) + (m.san.includes('+') ? 0.6 : 0) + rnd() * 0.5 }))
      .filter((x) => x.v >= 0.6).sort((a, b) => b.v - a.v);
    if (greedy.length) return { uci: uciOf(greedy[0].m), kind: 'espoir' };
  }
  if (r < P.random + P.hope + P.oversight && !chess.inCheck() && chess.history().length >= 2) {
    // Il réfléchit sur la position d'avant le dernier coup adverse, comme s'il n'avait pas vu ce qui a changé :
    // la menace de ce coup lui échappe. Seuls ses candidats encore légaux maintenant sont gardés.
    const last = chess.history({ verbose: true }).pop();
    try {
      const old = new Chess(nullMoveFen(last.before));
      const me = old.turn();
      const theirKing = old.board().flat().find((p) => p && p.type === 'k' && p.color !== me);
      if (!old.isGameOver() && !old.inCheck() && !old.isAttacked(theirKing.square, me)) {
        const cands = (await multipv(old.fen(), 6, P.depth)).filter((c) => legal.some((m) => uciOf(m) === c.uci));
        if (cands.length) return { uci: soft(cands, P.tol, rnd), kind: 'oubli' };
      }
    } catch { /* position impossible (roi en échec du mauvais camp) : coup normal */ }
  }
  const cands = await multipv(chess.fen(), 8, P.depth);
  const ok = cands.filter((c) => legal.some((m) => uciOf(m) === c.uci));
  if (!ok.length) return { uci: uciOf(legal[0]), kind: 'normal' };
  return { uci: soft(ok, P.tol, rnd), kind: 'normal' };
}
