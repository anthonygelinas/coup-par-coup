// Enveloppe UCI minimale autour du worker Stockfish (WASM).
// Une seule recherche à la fois par moteur : les recherches sont mises en file.

function parseInfo(line) {
  const t = line.split(' ');
  const info = { depth: 0, score: null, pv: [], bound: false, multipv: 1 };
  for (let i = 1; i < t.length; i++) {
    switch (t[i]) {
      case 'depth': info.depth = +t[++i]; break;
      case 'multipv': info.multipv = +t[++i]; break;
      case 'score': {
        const kind = t[++i];
        const val = +t[++i];
        info.score = kind === 'mate' ? { mate: val } : { cp: val };
        break;
      }
      case 'lowerbound':
      case 'upperbound': info.bound = true; break;
      case 'pv': info.pv = t.slice(i + 1); i = t.length; break;
    }
  }
  return info;
}

const LOCAL_ENGINE = 'vendor/stockfish-19-lite-single.js';
const LOCAL_WASM = 'vendor/stockfish-19-lite-single.wasm';
// Version JavaScript pure de Stockfish, plus lente, pour la version en ligne du jeu
// (le fichier WASM n'y est pas hébergé).
const CDN_ENGINE = 'https://unpkg.com/stockfish@19.0.1/bin/stockfish-19-asm.js';

// Choisit le moteur disponible. Renvoie { create(), fast }.
export async function pickEngine() {
  let local = false;
  if (location.hash !== '#cdn') {
    try {
      const res = await fetch(LOCAL_WASM, { method: 'HEAD' });
      local = res.ok;
    } catch { /* pas de moteur local */ }
  }
  // Dans l'app (Capacitor), le moteur est toujours celui de l'app : rien n'est jamais chargé d'un autre site.
  const cap = globalThis.Capacitor;
  const native = !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  if (local || native) return { fast: true, create: () => new Engine(() => new Worker(LOCAL_ENGINE)) };
  const blob = new Blob([`importScripts(${JSON.stringify(CDN_ENGINE)});`], { type: 'text/javascript' });
  const url = URL.createObjectURL(blob);
  return { fast: false, create: () => new Engine(() => new Worker(url)) };
}

export class Engine {
  // make : fonction qui crée le « worker » du moteur. Elle sert de nouveau si le moteur plante en cours de route.
  constructor(make) {
    this.make = make;
    this.current = null;
    this.chain = Promise.resolve();
    this.failed = false;     // moteur perdu pour de bon : les recherches renvoient null
    this.restarts = 0;
    this.setup = [];         // réglages permanents (configure), renvoyés après un redémarrage
    this.ready = this._boot();
  }

  _boot() {
    return new Promise((resolve, reject) => {
      this.worker = this.make();
      this.worker.onmessage = (e) => this._onLine(String(e.data));
      this._onReady = resolve;
      this.worker.onerror = (e) => {
        if (this._onReady) { this._onReady = null; this.failed = true; reject(e); } else this._crashed();
      };
      this._send('uci');
      for (const cmd of this.setup) this._send(cmd);
      this._send('isready');
    });
  }

  // Le moteur a planté après son démarrage (mémoire, par exemple) : on le relance, et la recherche en cours
  // est reprise une fois. Sans cela, elle ne finirait jamais et toutes les suivantes attendraient derrière elle.
  _crashed() {
    const job = this.current;
    this.current = null;
    try { this.worker.terminate(); } catch { /* déjà arrêté */ }
    const giveUp = () => { if (job && !job.done) { job.done = true; job._resolve(null); } };
    if (this.restarts >= 3) { this.failed = true; giveUp(); return; }
    this.restarts++;
    this.ready = this._boot().then(() => {
      if (!job) return;
      if (job.cancelled || job.retried) { giveUp(); return; }
      job.retried = true;
      this._start(job);
    }, () => { this.failed = true; giveUp(); });
  }

  _send(cmd) { this.worker.postMessage(cmd); }

  // Réglage permanent du moteur (ex. « setoption name Hash value 64 »).
  configure(cmd) {
    this.setup.push(cmd);
    this._send(cmd);
  }

  _start(job) {
    job.info = null;
    job.multi = null;
    this.current = job;
    for (const [name, value] of Object.entries(job.options)) {
      this._send(`setoption name ${name} value ${value}`);
    }
    // MultiPV reste réglé d'une recherche à l'autre : une recherche qui ne le demande pas revient à une ligne.
    const multipv = job.options.MultiPV || 1;
    if (multipv !== (this.multipv || 1) && !('MultiPV' in job.options)) this._send('setoption name MultiPV value 1');
    this.multipv = multipv;
    this._send(`position ${job.position}`);
    this._send(`go ${job.go}`);
  }

  _onLine(line) {
    if (this._onReady && line.startsWith('readyok')) {
      const r = this._onReady;
      this._onReady = null;
      r();
      return;
    }
    const job = this.current;
    if (!job) return;
    if (line.startsWith('info ') && line.includes(' pv ')) {
      const info = parseInfo(line);
      if (!info.score || info.bound) return;
      // Avec l'option MultiPV, les autres lignes (2e, 3e meilleur coup…) sont gardées à part.
      if (info.multipv !== 1) { (job.multi = job.multi || {})[info.multipv] = info; return; }
      job.info = info;
      if (job.onInfo && !job.cancelled) job.onInfo(info);
      if (job.stopAtDepth && info.depth >= job.stopAtDepth) this._send('stop');
    } else if (line.startsWith('bestmove')) {
      const best = line.split(' ')[1];
      this.current = null;
      job.done = true;
      let result = null;
      if (best && best !== '(none)' && job.info) {
        const pv = job.info.pv[0] === best ? job.info.pv : [best];
        result = { best, score: job.info.score, depth: job.info.depth, pv };
        // Autres lignes demandées (MultiPV), à la même profondeur que la première, dans l'ordre.
        if (job.multi) {
          const lines = Object.entries(job.multi).filter(([, x]) => x.depth >= job.info.depth - 1)
            .sort((a, b) => a[0] - b[0]).map(([, x]) => ({ score: x.score, pv: x.pv, depth: x.depth }));
          if (lines.length) result.lines = [{ score: job.info.score, pv, depth: job.info.depth }, ...lines];
        }
      } else if (best && best !== '(none)') {
        result = { best, score: null, depth: 0, pv: [best] };
      }
      job.result = result;
      job._resolve(job.cancelled ? null : result);
    }
  }

  newGame() {
    this.chain = this.chain.then(() => this.ready).then(() => { this._send('ucinewgame'); }).catch(() => {});
  }

  // position : chaîne UCI après "position " (ex. "startpos moves e2e4")
  // go : chaîne UCI après "go " (ex. "depth 16")
  search({ position, go, options = {}, onInfo }) {
    const job = {
      cancelled: false, started: false, done: false,
      info: null, result: null, onInfo, stopAtDepth: 0, position, go, options,
    };
    job.promise = this.chain.then(() => this.ready).then(() => new Promise((resolve) => {
      if (job.cancelled || this.failed) { job.done = true; resolve(null); return; }
      job.started = true;
      job._resolve = resolve;
      this._start(job);
    }));
    this.chain = job.promise.catch(() => {});

    // Abandonne la recherche : le résultat sera null.
    job.cancel = () => {
      if (job.done) return;
      job.cancelled = true;
      if (job.started) this._send('stop');
    };
    // Termine au plus vite, mais seulement une fois la profondeur minimale atteinte.
    job.finish = (minDepth) => {
      if (job.done) return job.promise;
      if (job.started && job.info && job.info.depth >= minDepth) this._send('stop');
      else job.stopAtDepth = minDepth;
      return job.promise;
    };
    return job;
  }
}
