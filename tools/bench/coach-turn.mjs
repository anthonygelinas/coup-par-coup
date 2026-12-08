// Un tour du coach, comme dans js/app.js (playerTurn, playerMove) : mêmes recherches, mêmes profondeurs, mêmes
// fonctions de js/coach.js. Les recherches passent par un CachedEngine (tools/bench/engine.mjs).
import { load } from './engine.mjs';

const { Chess } = await load('vendor/chess.js');
const C = await load('js/coach.js');
const { judge, brief, teaches, extraDepth, LEVEL_HELP, hintFor, nullMoveFen, findThreat, attackNotice, opportunityNote, winPct, scoreToCp } = C;
const C2 = await load('js/coach2.js');

export { Chess };
export const LEVEL_NAMES = ['debutant', 'novice', 'club', 'fort', 'maitre', 'gm', 'max'];
export const LEVELS = Object.fromEntries(LEVEL_NAMES.map((n, i) => [n, LEVEL_HELP[i]]));
const PRE_DEPTH = 18;     // js/app.js : PRE_DEPTH, THREAT_DEPTH (moteur rapide, celui de l'app iOS)
const THREAT_DEPTH = 10;
// Lignes demandées au moteur avant et après le coup : la 2e et la 3e meilleure servent à la version 2 du coach
// (coup unique, perte qui tombe dans toutes les défenses raisonnables).
export const MULTIPV = 3;

export const text = (html) => (html || '').replace(/<\/p>\s*<p[^>]*>/g, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();

export function positionCmd(chess) {
  const u = chess.history({ verbose: true }).map((m) => m.from + m.to + (m.promotion || ''));
  return u.length ? `startpos moves ${u.join(' ')}` : 'startpos';
}

// Recherches faites avant le coup de l'élève. La menace est toujours cherchée (le niveau décide ensuite
// s'il l'affiche), pour pouvoir juger une même position à plusieurs niveaux.
export async function before(engine, chess) {
  const hist = chess.history({ verbose: true });
  let threatRes = null;
  if (!chess.inCheck() && hist.length >= 2) {
    threatRes = await engine.search({ position: `fen ${nullMoveFen(chess.fen())}`, go: `depth ${THREAT_DEPTH}` });
  }
  const pre = await engine.search({ position: positionCmd(chess), go: `depth ${PRE_DEPTH + extraDepth(chess.fen())}`, options: { MultiPV: MULTIPV } });
  return { threatRes, pre };
}

// Recherche faite après le coup (chess : position après le coup).
export async function after(engine, chess, pre, uci) {
  if (!pre || uci === pre.best || chess.isGameOver()) return null;
  return engine.search({ position: positionCmd(chess), go: `depth ${Math.max(10, pre.depth - 1)}`, options: { MultiPV: MULTIPV } });
}

// Ce que le coach affiche pour ce coup, à un niveau donné.
// hist : coups joués avant (verbose), move : coup de l'élève (verbose), chessAfter : position après le coup.
// expected : éval attendue après le coup précédent de l'élève (pour la note « ton adversaire vient de se tromper »).
// version : 1 (js/coach.js) ou 2 (js/coach2.js) ; memory : mémoire de la partie pour la version 2.
export function says({ hist, move, chessAfter, threatRes, pre, post }, levelName, expected, version = 1, memory = {}) {
  const v2 = version === 2;
  const threatOf = v2 ? C2.findThreat2 : findThreat;
  const L = LEVELS[levelName];
  const fenBefore = move.before;
  const last = hist[hist.length - 1] || null;
  const out = { level: levelName };
  // Menace montrée avant le coup (comme startPlayerTurn) ; la version 2 y renvoie dans son verdict.
  let announced;
  if (threatRes && L.help !== 'off') {
    const threat = threatOf(nullMoveFen(fenBefore), threatRes)
      || (L.help === 'warn' || L.help === 'ask' ? attackNotice(fenBefore, last, hist[hist.length - 2].before, threatRes) : null);
    announced = threat || null;
    if (threat) out.threat = { text: text(threat.text), uci: threat.uci || null, simple: !!threat.simple, mode: L.help };
  }
  if (!pre || !pre.score) return out;
  if (expected != null && winPct(scoreToCp(pre.score)) - winPct(expected) >= 15) out.occasion = text(v2 ? C2.opportunityNote2(fenBefore, pre.best, pre.score) : opportunityNote(fenBefore, pre.best));
  const hint = v2 ? C2.hintFor2(fenBefore, pre.best, last, pre.pv, pre.score, threatRes, L.explain || 'full') : hintFor(fenBefore, pre.best, last, pre.pv, pre.score);
  if (hint) out.hint = [text(hint.first), text(hint.second)];
  if (chessAfter.isCheckmate()) { out.mate = true; return out; }
  const uci = move.from + move.to + (move.promotion || '');
  const over = chessAfter.isGameOver();
  if (uci !== pre.best && !over && !post) return out;
  const drawReason = !over ? null : chessAfter.isStalemate() ? 'stalemate' : chessAfter.isThreefoldRepetition() ? 'repetition'
    : chessAfter.isInsufficientMaterial() ? 'material' : 'fifty';
  const args = { fenBefore, move, pre, post, drawnAfter: over, drawReason, maxLine: L.maxLine, prev: last, encourage: !!L.encourage, dogma: teaches(L.elo) };
  const full = v2 ? C2.judge2(args, { threatRes, occasion: !!out.occasion, help: L.help, memory, explain: L.explain || 'full', announced }) : judge(args);
  const shown = v2 ? C2.brief2(full, L.detail) : brief(full, L.detail);
  out.verdict = {
    cls: full.cls, shownCls: shown.shownCls || shown.cls, loss: full.loss ?? null, cpLoss: full.cpLoss ?? null,
    theme: full.theme || null, label: shown.label || null, quiet: !!shown.quiet,
    playedScore: full.playedScore || null, bestUci: full.bestUci || null, threatUci: full.threatUci || null,
    text: text(shown.html), full: text(shown.htmlFull || full.html), said: full.said || null, claims: full.claims || null,
    horizon: full.horizon ?? null, explain: L.explain || 'full',
  };
  return out;
}
