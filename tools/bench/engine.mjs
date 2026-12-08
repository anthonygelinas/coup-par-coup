// Moteur pour le banc de mesure : le Stockfish de l'app, lancé avec node, derrière la même interface qu'un
// Worker du navigateur (comme tools/test-coach.mjs). Deux usages :
//   - CachedEngine : les recherches du coach, gardées dans un cache (clé : position + go). Le banc rejoue
//     ensuite le coach sans moteur, en quelques secondes, et toujours avec les mêmes résultats.
//   - multipv : les N meilleurs coups d'une position, pour l'élève simulé.
import { spawn } from 'node:child_process';
import { mkdtemp, cp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

export const root = fileURLToPath(new URL('../..', import.meta.url));
export const load = (file) => import(pathToFileURL(join(root, file)).href);
const { Engine } = await load('js/engine.js');

let dir = null;
const procs = [];
async function engineDir() {
  if (dir) return dir;
  dir = await mkdtemp(join(tmpdir(), 'bench-sf-'));
  for (const f of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) await cp(join(root, 'vendor', f), join(dir, f));
  return dir;
}

function spawnSf() {
  const p = spawn(process.execPath, [join(dir, 'stockfish-19-lite-single.js')], { stdio: ['pipe', 'pipe', 'ignore'] });
  procs.push(p);
  return p;
}

function makeWorker() {
  const p = spawnSf();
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

export async function newEngine() {
  await engineDir();
  const e = new Engine(makeWorker);
  await e.ready;
  return e;
}

// Recherches du coach avec cache. cache : objet { clé: résultat } partagé, rempli au fil des recherches.
// Sans moteur (engine null), une recherche absente du cache est une erreur : le corpus est incomplet.
export class CachedEngine {
  constructor(engine, cache) { this.engine = engine; this.cache = cache; this.misses = 0; }
  // options : réglages UCI de cette recherche (MultiPV). Ils font partie de la clé du cache.
  async search({ position, go, options = {} }) {
    const key = `${position}|${go}${options.MultiPV > 1 ? `|multipv ${options.MultiPV}` : ''}`;
    if (key in this.cache) return this.cache[key];
    if (!this.engine) throw new Error(`recherche absente du corpus : ${key}`);
    this.misses++;
    const res = await this.engine.search({ position, go, options: { MultiPV: options.MultiPV || 1 } }).promise;
    this.cache[key] = res;
    return res;
  }
}

// Les N meilleurs coups (MultiPV) à une profondeur donnée : [{ uci, cp }] du point de vue du camp au trait,
// le mat compté comme ±(100000 - distance).
export async function multipv(fen, n, depth) {
  await engineDir();
  if (!multipv.p) {
    const p = spawnSf();
    multipv.p = p;
    multipv.buf = '';
    multipv.waiters = [];
    p.stdout.on('data', (d) => {
      multipv.buf += d;
      const lines = multipv.buf.split('\n');
      multipv.buf = lines.pop();
      for (const l of lines) for (const w of [...multipv.waiters]) w(l.trim());
    });
    p.stdin.write('uci\nsetoption name UCI_LimitStrength value false\nsetoption name Skill Level value 20\n');
  }
  const p = multipv.p;
  return new Promise((resolve) => {
    const lines = new Map();
    const w = (l) => {
      if (l.startsWith('info ') && l.includes(' multipv ') && l.includes(' pv ')) {
        const k = +l.match(/ multipv (\d+)/)[1];
        const mate = l.match(/ score mate (-?\d+)/);
        const cpm = l.match(/ score cp (-?\d+)/);
        if (/ (upper|lower)bound/.test(l)) return;
        const cpv = mate ? (+mate[1] > 0 ? 100000 - +mate[1] : -100000 - +mate[1]) : +cpm[1];
        lines.set(k, { uci: l.split(' pv ')[1].split(' ')[0], cp: cpv });
      } else if (l.startsWith('bestmove')) {
        multipv.waiters = multipv.waiters.filter((x) => x !== w);
        const out = [...lines.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
        if (!out.length && l.split(' ')[1] !== '(none)') out.push({ uci: l.split(' ')[1], cp: 0 });
        resolve(out);
      }
    };
    multipv.waiters.push(w);
    p.stdin.write(`setoption name MultiPV value ${n}\nposition fen ${fen}\ngo depth ${depth}\n`);
  });
}

export async function closeEngines() {
  for (const p of procs) p.kill();
  if (dir) await rm(dir, { recursive: true, force: true });
}
