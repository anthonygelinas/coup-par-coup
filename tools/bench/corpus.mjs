// Corpus du banc de mesure du coach. Deux sortes de parties :
//   - simulées : l'élève simulé (tools/bench/student.mjs) contre l'adversaire de l'app, dans les scénarios de
//     tools/bench/scenarios.mjs (faible contre fort, fort contre faible, égaux…) ;
//   - réelles : parties de la base publique de Lichess (database.lichess.org), choisies par tranche de classement
//     et par écart de force ; le joueur suivi tient le rôle de l'élève.
// Pour chaque coup de l'élève, les recherches du coach sont gardées dans la partie : le banc (run.mjs) rejoue
// ensuite le coach sans moteur. À refaire seulement pour changer de parties, ou si l'app change ses recherches.
//
//   node tools/bench/corpus.mjs                     parties simulées manquantes (reprend là où il s'est arrêté)
//   node tools/bench/corpus.mjs --games 2           nombre de parties par scénario (6 par défaut)
//   node tools/bench/corpus.mjs --only fort         seulement les scénarios dont le nom contient ce mot
//   node tools/bench/corpus.mjs --import a.pgn,b.pgn [--per 3]
//                                                   parties réelles tirées de fichiers PGN de Lichess :
//                                                   --per parties par tranche de classement et par écart
//   node tools/bench/corpus.mjs --fresh             efface d'abord le corpus de cette sorte (simulé ou réel)
//   node tools/bench/corpus.mjs --jobs 8            parties traitées en parallèle (par défaut : cœurs - 2)
//   node tools/bench/corpus.mjs --dir tools/bench/corpus-large ...   autre dossier (gros corpus, non versionné)
//
// Les parties réelles ne gardent que les coups, les classements, la cadence et le résultat (pas les noms).
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { newEngine, CachedEngine, closeEngines } from './engine.mjs';
import { CORPUS_DIR, SCENARIOS, BANDS, MATCHUPS, levelFor } from './scenarios.mjs';

const ELO = { debutant: 800, novice: 1200, club: 1600, fort: 2000, maitre: 2300 };
const MAX_PLIES = 180;

// Adversaire : mêmes réglages que opponentParams dans js/app.js.
function opponentParams(elo) {
  if (elo >= 3200) return { options: { UCI_LimitStrength: false, 'Skill Level': 20 }, go: 'movetime 1500' };
  if (elo >= 1400) return { options: { UCI_LimitStrength: true, UCI_Elo: Math.min(elo, 3190), 'Skill Level': 20 }, go: 'movetime 700' };
  return { options: { UCI_LimitStrength: false, 'Skill Level': 0 }, go: `depth ${Math.max(1, Math.round((elo - 700) / 100))}` };
}

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

const move = (chess, uci) => chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

// Partie simulée : l'élève simulé contre l'adversaire de l'app.
async function playGame(job) {
  const { Chess, before, after, positionCmd } = await import('./coach-turn.mjs');
  const { studentMove } = await import('./student.mjs');
  const S = SCENARIOS.find((s) => s.id === job.scenario);
  const rnd = rng(job.seed);
  const cache = {};
  const coach = new CachedEngine(await newEngine(), cache);
  const opp = await newEngine();
  const chess = new Chess();
  const kinds = {};
  while (!chess.isGameOver() && chess.history().length < MAX_PLIES) {
    if (chess.turn() !== job.color) {
      const { options, go } = opponentParams(ELO[S.level]);
      const res = await opp.search({ position: positionCmd(chess), go, options }).promise;
      move(chess, res.best);
      continue;
    }
    const { pre } = await before(coach, chess);
    const { uci, kind } = await studentMove(chess, S.student, rnd);
    if (kind !== 'normal') kinds[chess.history().length] = kind;
    move(chess, uci);
    await after(coach, chess, pre, uci);
  }
  const result = chess.isCheckmate() ? (chess.turn() === job.color ? 'perdue' : 'gagnée') : chess.isGameOver() ? 'nulle' : 'arrêtée';
  const moves = chess.history({ verbose: true }).map((m) => m.from + m.to + (m.promotion || ''));
  await writeFile(join(job.dir, `${job.id}.json`), JSON.stringify({
    id: job.id, kind: 'simule', scenario: job.scenario, student: S.student, level: S.level, color: job.color, seed: job.seed, result, moves, kinds, cache,
  }));
  return `${job.id} : ${result} en ${moves.length} demi-coups`;
}

// Partie réelle : les coups sont donnés, seules les recherches du coach sont faites.
async function analyseGame(job) {
  const { Chess, before, after } = await import('./coach-turn.mjs');
  const cache = {};
  const coach = new CachedEngine(await newEngine(), cache);
  const chess = new Chess();
  for (const uci of job.moves) {
    if (chess.turn() !== job.color) { move(chess, uci); continue; }
    const { pre } = await before(coach, chess);
    move(chess, uci);
    await after(coach, chess, pre, uci);
  }
  const { dir, ...rest } = job;
  await writeFile(join(dir, `${job.id}.json`), JSON.stringify({ ...rest, cache }));
  return `${job.id} : ${job.moves.length} demi-coups analysés`;
}

// ---------- Import de parties réelles (PGN de Lichess) ----------

const TAG = /^\[(\w+) "(.*)"\]$/;
// Lit les parties d'un PGN, une à une (les fichiers de Lichess sont trop gros pour tenir en mémoire).
async function* pgnGames(file) {
  const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  let tags = {};
  let body = [];
  for await (const line of rl) {
    const t = line.match(TAG);
    if (t) {
      if (body.length) { yield { tags, text: body.join(' ') }; tags = {}; body = []; }
      tags[t[1]] = t[2];
    } else if (line.trim()) body.push(line);
  }
  if (body.length) yield { tags, text: body.join(' ') };
}

const sanList = (text) => text.replace(/\{[^}]*\}/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/\$\d+/g, ' ')
  .replace(/\d+\.(\.\.)?/g, ' ').replace(/(1-0|0-1|1\/2-1\/2|\*)\s*$/, ' ').replace(/[?!]+/g, '').split(/\s+/).filter(Boolean);

async function importJobs(files, per) {
  const { Chess } = await import('./coach-turn.mjs');
  const rnd = rng(20261207);
  // Réservoir par tranche et par écart, cadences lentes d'abord (rapide, classique), blitz en appoint.
  const slots = {};
  for (const b of BANDS) for (const m of MATCHUPS) slots[`${b[0]}|${m.id}`] = { slow: [], blitz: [], seen: { slow: 0, blitz: 0 } };
  for (const file of files) {
    for await (const g of pgnGames(file)) {
      const ev = g.tags.Event || '';
      const speed = /Rapid|Classical/.test(ev) ? 'slow' : /Blitz/.test(ev) ? 'blitz' : null;
      if (!speed || !['1-0', '0-1', '1/2-1/2'].includes(g.tags.Result) || g.tags.Variant) continue;
      const we = +g.tags.WhiteElo;
      const be = +g.tags.BlackElo;
      if (!we || !be) continue;
      // Le joueur suivi : un camp tiré au hasard.
      const color = rnd() < 0.5 ? 'w' : 'b';
      const me = color === 'w' ? we : be;
      const them = color === 'w' ? be : we;
      const band = BANDS.find((b) => me >= b[0] && me < b[1]);
      const mu = MATCHUPS.find((m) => m.test(them - me));
      if (!band || !mu) continue;
      const slot = slots[`${band[0]}|${mu.id}`];
      // Échantillonnage par réservoir : chaque partie admissible a la même chance d'être gardée.
      const n = ++slot.seen[speed];
      const keep = slot[speed].length < per ? slot[speed].length : (rnd() < per / n ? Math.floor(rnd() * per) : -1);
      if (keep < 0) continue;
      slot[speed][keep] = { tags: g.tags, text: g.text, color, me, them, band, mu };
    }
  }
  const jobs = [];
  for (const [key, slot] of Object.entries(slots)) {
    const chosen = [...slot.slow, ...slot.blitz].slice(0, per);
    chosen.forEach((g, i) => {
      const chess = new Chess();
      try { for (const san of sanList(g.text)) chess.move(san); } catch { return; }
      const moves = chess.history({ verbose: true }).map((m) => m.from + m.to + (m.promotion || ''));
      if (moves.length < 30) return;
      const r = g.tags.Result;
      const result = r === '1/2-1/2' ? 'nulle' : (r === '1-0') === (g.color === 'w') ? 'gagnée' : 'perdue';
      jobs.push({
        id: `reel-${g.band[0]}-${g.mu.id}-${i + 1}`, kind: 'reel', band: g.band, matchup: g.mu.id, student: g.me, opponent: g.them,
        level: levelFor(g.me), color: g.color, cadence: g.tags.TimeControl, event: g.tags.Event.replace(/ https?:\S+/, ''), result,
        fin: g.tags.Termination, moves,
      });
    });
    if (chosen.length < per) console.log(`  tranche ${key.replace('|', ', ')} : ${chosen.length} partie(s) sur ${per}`);
  }
  return jobs;
}

// ---------- Lancement ----------

const args = process.argv.slice(2);
const opt = (name, dflt = null) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };

if (args[0] === '--worker') {
  const job = JSON.parse(args[1]);
  try { console.log(await (job.kind === 'reel' ? analyseGame(job) : playGame(job))); } catch (e) { console.error(`${job.id} : ${e.stack}`); process.exitCode = 1; }
  await closeEngines();
  process.exit();
}

await mkdir(CORPUS_DIR, { recursive: true });
const real = !!opt('import');
if (args.includes('--fresh')) {
  for (const f of await readdir(CORPUS_DIR)) if (f.startsWith('reel-') === real) await rm(join(CORPUS_DIR, f));
}
const have = new Set((await readdir(CORPUS_DIR)).map((f) => f.replace(/\.json$/, '')));
let jobs = [];
if (real) {
  console.log('Lecture des parties…');
  jobs = (await importJobs(opt('import').split(','), +opt('per', 3))).filter((j) => !have.has(j.id));
} else {
  const n = +opt('games', 6);
  for (const [si, s] of SCENARIOS.entries()) {
    if (opt('only') && !s.id.includes(opt('only'))) continue;
    for (let g = 1; g <= n; g++) {
      const id = `${s.id}-${g}`;
      if (!have.has(id)) jobs.push({ id, kind: 'simule', scenario: s.id, color: g % 2 ? 'w' : 'b', seed: (si + 1) * 1000 + g });
    }
  }
}
for (const j of jobs) j.dir = CORPUS_DIR;
const width = +opt('jobs', Math.max(1, cpus().length - 2));
console.log(`${jobs.length} parties à traiter, ${width} à la fois.`);
let next = 0;
let failed = 0;
await Promise.all(Array.from({ length: width }, async () => {
  while (next < jobs.length) {
    const job = jobs[next++];
    await new Promise((resolve) => {
      const p = spawn(process.execPath, [new URL(import.meta.url).pathname, '--worker', JSON.stringify(job)], { stdio: ['ignore', 'inherit', 'inherit'] });
      p.on('exit', (code) => { if (code) failed++; resolve(); });
    });
  }
}));
console.log(failed ? `${failed} parties en échec.` : 'Corpus complet.');
process.exit(failed ? 1 : 0);
