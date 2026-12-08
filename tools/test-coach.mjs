// Banc d'essai du coach : montre ce que l'app dit pour un coup, à chaque niveau, avec le vrai code du coach
// (js/coach.js, js/principles.js) et le Stockfish de l'app. Sert à vérifier une explication sur l'échiquier,
// et à rejouer les cas de référence de tools/coach-cases.mjs après un changement.
//
//   node tools/test-coach.mjs --moves "e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5"          un coup, à tous les niveaux
//   node tools/test-coach.mjs --level novice --fen "<FEN>" --moves "h3 h6 Qxd8+"
//   node tools/test-coach.mjs --cases                                      tous les cas de référence (npm run test:coach)
//   node tools/test-coach.mjs --cases --only fourchette                    les cas dont le nom contient ce mot
//   node tools/test-coach.mjs --cases --show                               avec le texte du coach pour chaque cas
//
// Le DERNIER coup de --moves est le coup de l'élève qui est jugé ; ceux d'avant amènent la position. Les coups
// sont en notation anglaise (Nf3, O-O) ou UCI (g1f3). Comme dans l'app, les menaces ne sont cherchées qu'à
// partir du deuxième coup de la suite. Niveaux : debutant, novice, club, fort, maitre, gm, max, ou all.
// Autres options : --lang en (langue du coach), --depth 22 (profondeur d'analyse, 18 dans l'app), --json.
import { spawn } from 'node:child_process';
import { mkdtemp, cp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, dflt = null) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const flag = (name) => args.includes(`--${name}`);
if (opt('lang')) process.env.COACH_LANG = opt('lang');   // lu par js/lang.js au chargement

const root = fileURLToPath(new URL('..', import.meta.url));
const load = (file) => import(pathToFileURL(join(root, file)).href);
const { Chess } = await load('vendor/chess.js');
const { Engine } = await load('js/engine.js');
const { judge, brief, teaches, extraDepth, LEVEL_HELP, hintFor, nullMoveFen, findThreat, attackNotice, fmtScore } = await load('js/coach.js');
const { t } = await load('js/lang.js');

const NAMES = ['debutant', 'novice', 'club', 'fort', 'maitre', 'gm', 'max'];
const LEVELS = Object.fromEntries(NAMES.map((name, i) => [name, LEVEL_HELP[i]]));
const PRE_DEPTH = +opt('depth', 18);   // comme PRE_DEPTH et THREAT_DEPTH dans js/app.js
const THREAT_DEPTH = 10;

// Le moteur de l'app est un script CommonJS, et ce projet est en « type: module » : il tourne donc depuis
// une copie dans un dossier temporaire, derrière la même interface qu'un Worker du navigateur.
const engineDir = await mkdtemp(join(tmpdir(), 'coach-sf-'));
for (const f of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) await cp(join(root, 'vendor', f), join(engineDir, f));
const procs = [];
function makeWorker() {
  const p = spawn(process.execPath, [join(engineDir, 'stockfish-19-lite-single.js')], { stdio: ['pipe', 'pipe', 'ignore'] });
  procs.push(p);
  const w = { onmessage: null, onerror: null, postMessage: (c) => p.stdin.write(`${c}\n`), terminate: () => p.kill() };
  let buf = '';
  p.stdout.on('data', (d) => {
    buf += d;
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const l of lines) if (w.onmessage) w.onmessage({ data: l.trim() });
  });
  return w;
}
const engine = new Engine(makeWorker);
await engine.ready;
async function quit(code) {
  for (const p of procs) p.kill();
  await rm(engineDir, { recursive: true, force: true });
  process.exit(code);
}

const text = (html) => (html || '').replace(/<\/p>\s*<p[^>]*>/g, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

// Analyse d'un coup par le moteur, comme le fait l'app : menace adverse, position avant, position après.
async function analyse({ fen = null, moves }) {
  const game = fen ? new Chess(fen) : new Chess();
  const list = moves.trim().split(/\s+/).filter(Boolean);
  if (!list.length) throw new Error('aucun coup');
  const play = (m) => {
    try { return game.move(m); } catch { /* essai en UCI */ }
    return game.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
  };
  for (const m of list.slice(0, -1)) play(m);
  const fenBefore = game.fen();
  const hist = game.history({ verbose: true });
  const last = hist[hist.length - 1] || null;
  const ref = hist.length >= 2 ? hist[hist.length - 2].before : null;
  const position = (h) => {
    const uci = h.map((m) => m.from + m.to + (m.promotion || ''));
    const base = fen ? `fen ${fen}` : 'startpos';
    return uci.length ? `${base} moves ${uci.join(' ')}` : base;
  };
  engine.newGame();
  const legal = game.moves({ verbose: true });
  const routine = t`Avant de jouer : ${plural(legal.filter((m) => /[+#]/.test(m.san)).length, t`échec possible`, t`échecs possibles`)}, ${plural(legal.filter((m) => m.captured).length, t`prise possible`, t`prises possibles`)}. Et que menace ton adversaire ?`;
  let serious = null;
  let simple = null;
  if (!game.inCheck() && hist.length >= 2) {
    const nullFen = nullMoveFen(fenBefore);
    const res = await engine.search({ position: `fen ${nullFen}`, go: `depth ${THREAT_DEPTH}` }).promise;
    serious = findThreat(nullFen, res);
    simple = attackNotice(fenBefore, last, ref, res);
  }
  const pre = await engine.search({ position: position(hist), go: `depth ${PRE_DEPTH + extraDepth(fenBefore)}` }).promise;
  const hint = hintFor(fenBefore, pre.best, last, pre.pv, pre.score);
  const move = play(list[list.length - 1]);
  const uci = move.from + move.to + (move.promotion || '');
  const over = game.isGameOver();
  let post = null;
  if (uci !== pre.best && !over) {
    post = await engine.search({ position: position(game.history({ verbose: true })), go: `depth ${Math.max(10, pre.depth - 1)}` }).promise;
  }
  const drawReason = !over ? null : game.isStalemate() ? 'stalemate' : game.isThreefoldRepetition() ? 'repetition'
    : game.isInsufficientMaterial() ? 'material' : 'fifty';
  return { fenBefore, move, pre, post, last, over, drawReason, mate: game.isCheckmate(), routine: hist.length >= 2 ? routine : null, serious, simple, hint };
}

// Ce que le coach affiche à un niveau donné, à partir de l'analyse.
function says(a, name) {
  const L = LEVELS[name];
  const threat = L.help === 'off' ? null : a.serious || (L.help === 'warn' || L.help === 'ask' ? a.simple : null);
  const verdict = a.mate ? { cls: 'mate', html: '(échec et mat : pas de verdict, message de fin de partie)' }
    : brief(judge({ fenBefore: a.fenBefore, move: a.move, pre: a.pre, post: a.post, drawnAfter: a.over, drawReason: a.drawReason,
      maxLine: L.maxLine, prev: a.last, encourage: !!L.encourage, dogma: teaches(L.elo) }), L.detail);
  const full = verdict.htmlFull && verdict.htmlFull !== verdict.html ? text(verdict.htmlFull) : null;
  const demos = verdict.demos || {};
  const out = {
    routine: L.routine ? a.routine : null,
    menace: threat ? `${L.help === 'warn' ? 'avertissement' : 'question'} : ${text(threat.text)}` : null,
    indice1: text(a.hint && a.hint.first),
    indice2: text(a.hint && a.hint.second),
    classe: verdict.cls,
    verdict: text(verdict.html),
    detail: full,
    bilans: [demos.bad && `après ton coup : ${text(demos.bad.summary)}`, demos.best && `meilleur coup : ${text(demos.best.summary)}`].filter(Boolean),
    infos: `classe=${verdict.cls}${verdict.label ? ` étiquette=${verdict.label}` : ''}${verdict.theme ? ` thème=${verdict.theme}` : ''}`
      + `${verdict.loss != null ? ` perte=${verdict.loss.toFixed(1)}` : ''}${verdict.quiet ? ' (version brève)' : ''}${verdict.praised ? ' (félicitations)' : ''}`,
  };
  // Texte complet, avec une étiquette par partie, pour les vérifications des cas de référence.
  out.texte = [
    out.routine && `[routine] ${out.routine}`,
    `[menace] ${out.menace || '(rien)'}`,
    `[indice 1] ${out.indice1}`,
    `[indice 2] ${out.indice2}`,
    `[verdict] ${out.infos}\n${out.verdict}`,
    out.detail && `[sur demande]\n${out.detail}`,
    ...out.bilans.map((b) => `[bilan] ${b}`),
  ].filter(Boolean).join('\n');
  return out;
}

function header(a) {
  let s = `Position avant le coup : ${a.fenBefore}\nCoup joué : ${a.move.san}   | moteur : meilleur ${a.pre.best}, éval avant ${fmtScore(a.pre.score)}, suite ${a.pre.pv.join(' ')}`;
  if (a.post) s += `\nAprès le coup joué : éval ${fmtScore(a.post.score)} (vue du camp au trait), réponse ${a.post.best}, suite ${a.post.pv.join(' ')}`;
  return s;
}

if (flag('cases')) {
  const cases = (await load('tools/coach-cases.mjs')).default;
  const only = opt('only');
  const todo = cases.filter((c) => !only || c.nom.includes(only));
  let failed = 0;
  for (const c of todo) {
    let out;
    const problems = [];
    try {
      out = says(await analyse({ fen: c.fen, moves: c.coups }), c.niveau);
      for (const re of c.oui || []) if (!re.test(out.texte)) problems.push(`attendu : ${re}`);
      for (const re of c.non || []) if (re.test(out.texte)) problems.push(`à ne pas dire : ${re}`);
    } catch (e) {
      problems.push(`erreur : ${e.message}`);
    }
    if (problems.length) failed++;
    console.log(`${problems.length ? 'ÉCHEC' : 'ok   '}  ${c.nom} (${c.niveau})${c.note ? ` : ${c.note}` : ''}`);
    for (const p of problems) console.log(`         ${p}`);
    if (out && (problems.length || flag('show'))) console.log(out.texte.replace(/^/gm, '         | '));
  }
  console.log(`\n${todo.length - failed} cas sur ${todo.length} sont conformes.`);
  await quit(failed ? 1 : 0);
}

if (!opt('moves')) {
  console.error('Usage : node tools/test-coach.mjs [--level <niveau>] [--fen "<FEN>"] --moves "<coups>"   ou   --cases');
  await quit(1);
}
const names = opt('level', 'all') === 'all' ? ['debutant', 'novice', 'club', 'fort', 'maitre'] : [opt('level')];
for (const n of names) if (!LEVELS[n]) { console.error(`Niveau inconnu : ${n} (${NAMES.join(', ')}, all)`); await quit(1); }
const a = await analyse({ fen: opt('fen'), moves: opt('moves') });
if (flag('json')) {
  console.log(JSON.stringify({ fenBefore: a.fenBefore, played: a.move.san, pre: a.pre, post: a.post, levels: Object.fromEntries(names.map((n) => [n, says(a, n)])) }, null, 2));
} else {
  console.log(header(a));
  for (const n of names) console.log(`\n===== ${n.toUpperCase()} (${JSON.stringify(LEVELS[n])}) =====\n${says(a, n).texte}`);
}
await quit(0);
