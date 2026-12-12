// Banc des niveaux de l'adversaire : fait jouer les niveaux bas (800 à 1300, js/opponent.js) entre eux et
// contre le réglage UCI_Elo de Stockfish (1400, 1500), exactement comme dans l'app, puis calcule l'Elo de
// chaque niveau (modèle de Bradley-Terry, Stockfish 1400 fixé à 1400).
//
// Ce que ça mesure : la place de chaque niveau sur l'échelle de Stockfish, donc si la courbe monte bien de
// 100 en 100 et se raccorde à 1400. Ce n'est pas un Elo humain : seules des parties contre des humains
// diraient à quel classement en ligne correspond chaque niveau.
//
//   node tools/bench/levels.mjs                       la table actuelle de js/opponent.js
//   node tools/bench/levels.mjs --old                 l'ancien réglage (800 à 1300 : profondeur seule ; 1400 et
//                                                     plus : UCI_Elo tel quel), à combiner avec --all
//   node tools/bench/levels.mjs --table '{"800":{"depth":1,"slip":0.3}}'   essaie d'autres valeurs
//   node tools/bench/levels.mjs --all                 tous les niveaux, de 800 au maximum (3200)
//   --games 60   parties par paire        --games-sf 30   parties par paire Stockfish contre Stockfish
//   --games-mixed 50   parties par paire bas niveau contre Stockfish
//   --jobs 12   parties en parallèle (pas plus que de cœurs : le temps par coup compte pour Stockfish)
//
// Parties où Stockfish joue : gagnées d'office quand son éval dépasse +10 pendant 4 de ses coups, et nulles
// après 120 demi-coups quand les deux sont des Stockfish qui voient ±0,15 depuis 20 demi-coups.
import { newEngine, closeEngines, load } from './engine.mjs';

const { Chess } = await load('vendor/chess.js');
const OPP = await load('js/opponent.js');

const args = process.argv.slice(2);
const opt = (name, dflt = null) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const GAMES = +opt('games', 60);
const GAMES_SF = +opt('games-sf', GAMES);
const GAMES_MIXED = +opt('games-mixed', GAMES);
const JOBS = +opt('jobs', 12);
const MAX_PLIES = 300;

const OLD = args.includes('--old');
let table = { ...OPP.TABLE };
if (OLD) {
  // L'ancien réglage, du curseur de 800 à 1300 : profondeur seule, sans coup distrait ni mat rapide.
  table = Object.fromEntries([800, 900, 1000, 1100, 1200, 1300].map((e) => [e, { depth: Math.max(1, Math.round((e - 700) / 100)) }]));
}
// L'ancien réglage à partir de 1400 : UCI_Elo tel quel.
function oldParams(elo) {
  if (elo >= 3200) return { options: { UCI_LimitStrength: false, 'Skill Level': 20 }, go: 'movetime 1500' };
  return { options: { UCI_LimitStrength: true, UCI_Elo: Math.min(elo, 3190), 'Skill Level': 20 }, go: 'movetime 700' };
}
if (opt('table')) table = { ...table, ...JSON.parse(opt('table')) };

const LOW = Object.keys(table).map(Number).sort((a, b) => a - b);
let players = {};
let ANCHOR = 'S1400';
let ANCHOR_ELO = 1400;
if (opt('players')) {
  // Réglages libres, pour sonder le moteur : --players '[{"name":"…","go":"…","options":{…}}]' --anchor 0=2627
  // (joueur 0 fixé à 2627). Les joueurs sont rangés du plus faible au plus fort.
  // {"level": 3100} : le réglage de l'app pour ce niveau, tiré à chaque coup (avec son hasard éventuel).
  JSON.parse(opt('players')).forEach((x, i) => {
    players[`P${i}`] = x.level ? { name: x.name || `${x.level}`, level: x.level, params: true, sf: 1 } : { name: x.name, params: { go: x.go, options: x.options }, sf: 1 };
  });
  const [i, elo] = (opt('anchor') || '0=1400').split('=');
  ANCHOR = `P${i}`;
  ANCHOR_ELO = +elo;
} else {
  for (const e of LOW) players[`L${e}`] = { name: `${e}`, low: table[e] };
  const SF = args.includes('--all') ? Array.from({ length: 19 }, (_, i) => 1400 + 100 * i) : [1400, 1500];
  for (const e of SF) players[`S${e}`] = { name: e >= 3200 ? `${e} (maximum)` : `${e} (Stockfish)`, sf: e };
}

// Chaque niveau contre ses voisins à 100 et 200 Elo : assez de liens pour que l'échelle tienne.
const ids = Object.keys(players);
const pairs = [];
for (let i = 0; i < ids.length; i++) for (const d of [1, 2]) if (ids[i + d]) pairs.push([ids[i], ids[i + d]]);

async function chooseMove(engine, p, game, position, plan) {
  if (p.low) {
    const c = OPP.cheeseMove(game, plan);
    if (c) return c.san;
    const m = OPP.humanMoveFor(game, p.low);
    if (m) return m.san;
    const res = await engine.search({ position, ...OPP.lowParams(p.low) }).promise;
    return res && res.best;
  }
  // Le réglage de l'app, tel quel.
  const res = await engine.search({ position, ...(p.level ? OPP.opponentParams(p.level) : p.params || (OLD ? oldParams(p.sf) : OPP.opponentParams(p.sf))) }).promise;
  if (!res) return null;
  const sc = res.score;
  return { mv: res.best, cp: !sc ? 0 : 'mate' in sc ? (sc.mate > 0 ? 100000 : -100000) : sc.cp };
}

// Ouvertures de départ : sans elles, deux réglages sans hasard (pleine force) rejoueraient toujours la même
// partie. Les deux parties d'une paire de couleurs partent de la même ouverture.
const BOOK = [
  'e2e4 e7e5 g1f3 b8c6', 'e2e4 c7c5 g1f3 d7d6', 'e2e4 e7e6 d2d4 d7d5', 'e2e4 c7c6 d2d4 d7d5',
  'd2d4 d7d5 c2c4 e7e6', 'd2d4 g8f6 c2c4 g7g6', 'd2d4 g8f6 c2c4 e7e6', 'c2c4 e7e5 b1c3 g8f6',
  'g1f3 d7d5 g2g3 g8f6', 'e2e4 e7e5 f1c4 g8f6', 'e2e4 d7d5 e4d5 d8d5', 'd2d4 d7d5 c1f4 g8f6',
  'e2e4 c7c5 b1c3 b8c6', 'e2e4 g7g6 d2d4 f8g7', 'd2d4 f7f5 g2g3 g8f6', 'c2c4 c7c5 g1f3 g8f6',
  '', '', '', '',   // et parfois la position initiale, comme dans l'app
];

const uci = (s) => ({ from: s.slice(0, 2), to: s.slice(2, 4), promotion: s[4] });

// Une partie : renvoie le score des Blancs (1, 0.5, 0).
async function play(engines, white, black, opening) {
  const game = new Chess();
  const moves = [];
  for (const u of opening ? opening.split(' ') : []) { game.move(uci(u)); moves.push(u); }
  for (const e of engines) e.newGame();
  const plans = [white, black].map((id, i) => (players[id].low && Math.random() < (players[id].low.cheese || 0)
    ? OPP.CHEESE[i ? 'b' : 'w'][Math.floor(Math.random() * OPP.CHEESE[i ? 'b' : 'w'].length)] : null));
  const bothSf = players[white].sf && players[black].sf;
  const winning = [0, 0];   // coups de suite où ce camp (Stockfish) se voit à plus de +10
  let quiet = 0;            // demi-coups de suite à ±0,15
  while (!game.isGameOver() && moves.length < MAX_PLIES) {
    const side = game.turn() === 'w' ? 0 : 1;
    const position = moves.length ? `startpos moves ${moves.join(' ')}` : 'startpos';
    let mv = await chooseMove(engines[side], players[side ? black : white], game, position, plans[side]);
    if (mv && typeof mv === 'object') {
      winning[side] = mv.cp >= 1000 ? winning[side] + 1 : 0;
      if (winning[side] >= 4) return side ? 0 : 1;
      quiet = Math.abs(mv.cp) <= 15 ? quiet + 1 : 0;
      if (bothSf && moves.length >= 120 && quiet >= 20) return 0.5;
      mv = mv.mv;
    }
    if (!mv) break;
    const m = game.move(/^[a-h][1-8][a-h][1-8]/.test(mv) ? uci(mv) : mv);
    moves.push(m.from + m.to + (m.promotion || ''));
  }
  if (game.isCheckmate()) return game.turn() === 'w' ? 0 : 1;
  return 0.5;
}

// File des parties : chaque paire, couleurs alternées.
const queue = [];
for (const [a, b] of pairs) {
  const sf = !!players[a].sf + !!players[b].sf;
  const n = sf === 2 ? GAMES_SF : sf === 1 ? GAMES_MIXED : GAMES;
  for (let g = 0; g < n; g++) queue.push(g % 2 ? [b, a, BOOK[(g >> 1) % BOOK.length]] : [a, b, BOOK[(g >> 1) % BOOK.length]]);
}
// Les longues parties d'abord, pour que les dernières minutes ne tournent pas sur un seul cœur.
queue.sort((x, y) => (players[y[0]].sf || 0) + (players[y[1]].sf || 0) - (players[x[0]].sf || 0) - (players[x[1]].sf || 0));
const results = {};   // "a|b" -> { score de a, parties }
const total = queue.length;
let done = 0;
const t0 = Date.now();

async function worker() {
  const engines = [await newEngine(), await newEngine()];
  while (queue.length) {
    const [w, b, opening] = queue.shift();
    const s = await play(engines, w, b, opening);
    const [a, c, sa] = ids.indexOf(w) < ids.indexOf(b) ? [w, b, s] : [b, w, 1 - s];
    const r = (results[`${a}|${c}`] ||= { a, b: c, score: 0, n: 0 });
    r.score += sa;
    r.n++;
    done++;
    if (done % 20 === 0) process.stderr.write(`  ${done}/${total} parties (${Math.round((Date.now() - t0) / 1000)} s)\n`);
  }
}
await Promise.all(Array.from({ length: JOBS }, worker));
await closeEngines();

// Bradley-Terry : les Elo qui expliquent le mieux les scores, le point d'ancrage fixé.
const R = Object.fromEntries(ids.map((id) => [id, ANCHOR_ELO]));
const expect = (ra, rb) => 1 / (1 + 10 ** ((rb - ra) / 400));
for (let it = 0; it < 2000; it++) {
  for (const id of ids) {
    if (id === ANCHOR) continue;
    let grad = 0;
    let hess = 0;
    for (const r of Object.values(results)) {
      if (r.a !== id && r.b !== id) continue;
      const [me, other, score] = r.a === id ? [r.a, r.b, r.score] : [r.b, r.a, r.n - r.score];
      const e = expect(R[me], R[other]);
      grad += score - r.n * e;
      hess += r.n * e * (1 - e);
    }
    if (hess > 0) R[id] += Math.max(-50, Math.min(50, (grad / hess) * 400 / Math.LN10));
  }
}

console.log(`\nNiveaux (${GAMES} parties par paire, ${GAMES_SF} entre Stockfish, ${Math.round((Date.now() - t0) / 1000)} s)`);
console.log(OLD ? 'Réglage : ancien' : `Réglage : ${JSON.stringify(table)}`);
console.log('\nNiveau affiché   Elo mesuré   écart');
for (const id of ids) {
  const m = Math.round(R[id]);
  if (players[id].params) { console.log(`${players[id].name.padEnd(16)} ${String(m).padStart(10)}`); continue; }
  const shown = players[id].low ? +players[id].name : players[id].sf;
  console.log(`${players[id].name.padEnd(16)} ${String(m).padStart(10)}   ${(m - shown >= 0 ? '+' : '') + (m - shown)}`);
}
console.log('\nScores par paire');
for (const r of Object.values(results).sort((x, y) => ids.indexOf(x.a) - ids.indexOf(y.a) || ids.indexOf(x.b) - ids.indexOf(y.b))) {
  const s = r.score / r.n;
  console.log(`  ${players[r.a].name.padEnd(16)} contre ${players[r.b].name.padEnd(16)} ${(100 * s).toFixed(0).padStart(3)} % (${r.n} parties)`);
}
