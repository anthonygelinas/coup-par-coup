// Produit les captures d'écran de la fiche App Store, aux tailles demandées par Apple, en pilotant
// Chrome sans fenêtre. Lancer : npm run captures
//
// Résultat : appstore/captures/<langue>/<appareil>-<n>-<scène>.png, pour le français et l'anglais,
// en iPhone 6,3 pouces (1206 x 2622) et iPad 13 pouces (2064 x 2752).
// Le jeu est servi par le serveur local sans clé d'API : comme dans l'app, il n'y a pas de discussion
// avec le coach. Les parties jouées ici utilisent un stockage temporaire, pas tes données.

import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = join(root, 'appstore', 'captures');
const PORT = 5198;
const DEBUG_PORT = 9333;
const URL_APP = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const DEVICES = [
  { id: 'iphone', width: 402, height: 874, scale: 3 },    // 1206 x 2622 (6,3 pouces)
  { id: 'ipad', width: 1032, height: 1376, scale: 2 },    // 2064 x 2752
];
const LANGS = ['fr', 'en', 'es', 'de', 'zh', 'ja'];
const only = process.argv.slice(2);   // ex. : npm run captures -- fr iphone

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Serveur du jeu et Chrome ----------

const server = spawn(process.execPath, [join(root, 'server.mjs')], { env: { PATH: process.env.PATH, PORT: String(PORT) }, stdio: 'ignore' });
const profile = await mkdtemp(join(tmpdir(), 'captures-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--mute-audio', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const stop = async () => {
  chrome.kill();
  server.kill();
  await sleep(300);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
};

let wsUrl = null;
for (let i = 0; i < 50 && !wsUrl; i++) {
  await sleep(200);
  wsUrl = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`).then((r) => r.json()).then((j) => j.webSocketDebuggerUrl).catch(() => null);
}
if (!wsUrl) { await stop(); throw new Error('Chrome ne répond pas'); }

const ws = new WebSocket(wsUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let nextId = 1;
const waiting = new Map();
ws.onmessage = (e) => {
  const msg = JSON.parse(e.data);
  const w = waiting.get(msg.id);
  if (!w) return;
  waiting.delete(msg.id);
  if (msg.error) w.reject(new Error(msg.error.message)); else w.resolve(msg.result);
};
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = nextId++;
  waiting.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});

// ---------- Une page par appareil et par langue ----------

async function openPage(device, lang) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const cdp = (method, params) => send(method, params, sessionId);
  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: device.width, height: device.height, deviceScaleFactor: device.scale, mobile: true });
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
  const js = async (expression) => {
    const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const goHome = async () => {
    await cdp('Page.navigate', { url: URL_APP });
    await sleep(1500);
  };
  await goHome();
  await js(`localStorage.setItem('coup-langue', ${JSON.stringify(lang)})`);
  await goHome();
  // Clic réel au centre d'un élément (l'échiquier écoute « pointerdown »).
  const click = async (selector) => {
    const box = await js(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null;
      el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    if (!box) throw new Error(`Élément introuvable : ${selector}`);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await cdp('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', clickCount: 1 });
    }
    await sleep(250);
  };
  const move = async (from, to) => {
    await click(`[data-sq="${from}"]`);
    await click(`[data-sq="${to}"]`);
  };
  // Ouvre un mode depuis l'accueil et valide l'assistant avec les choix proposés par défaut.
  const startMode = async (index) => {
    await click(`#modeGrid .mode-card:nth-child(${index})`);
    for (let i = 0; i < 8; i++) {
      await sleep(500);
      const inWizard = await js(`!document.getElementById('home').hidden && !document.getElementById('wizard').hidden`);
      if (!inWizard) break;
      await click('#wizNext');
    }
    await sleep(1500);
  };
  const theme = async (index) => { await click(`#homeThemes button:nth-child(${index})`); };
  let n = 0;
  const shot = async (name) => {
    await js(`window.scrollTo(0, 0)`);
    await sleep(400);
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
    const dir = join(outDir, lang);
    await mkdir(dir, { recursive: true });
    const file = join(dir, `${device.id}-${++n}-${name}.png`);
    await writeFile(file, Buffer.from(data, 'base64'));
    console.log(`  ${file.slice(root.length)}`);
  };
  return { js, click, move, startMode, theme, shot, goHome, close: () => send('Target.disposeBrowserContext', { browserContextId }) };
}

// ---------- Les scènes ----------

async function scenes(page) {
  // 1. L'accueil
  await page.shot('accueil');

  // 2. Une partie contre le coach : un coup naturel, puis un fou donné, que le coach explique.
  await page.startMode(1);
  await sleep(2500);   // le moteur finit de se charger
  await page.move('e2', 'e4');
  await sleep(7000);   // commentaire, puis réponse de l'adversaire
  await page.move('f1', 'a6');
  await sleep(9000);
  await page.shot('coach');

  // 3. Les tactiques, avec le thème des licornes
  await page.goHome();
  await page.theme(2);
  await page.startMode(3);
  await sleep(1500);
  await page.shot('tactiques');

  // 4. Les pièges d'ouverture, avec le thème des sorciers
  await page.goHome();
  await page.theme(3);
  await page.startMode(4);
  await sleep(2500);
  await page.shot('pieges');

  // 5. Les ouvertures, avec le thème classique
  await page.goHome();
  await page.theme(1);
  await page.startMode(2);
  await sleep(2500);
  await page.shot('ouvertures');
}

try {
  for (const lang of LANGS) {
    for (const device of DEVICES) {
      if (only.length && !(only.includes(lang) || only.includes(device.id))) continue;
      if (only.some((o) => LANGS.includes(o)) && !only.includes(lang)) continue;
      if (only.some((o) => DEVICES.some((d) => d.id === o)) && !only.includes(device.id)) continue;
      console.log(`${lang} · ${device.id}`);
      const page = await openPage(device, lang);
      try { await scenes(page); } finally { await page.close(); }
    }
  }
} finally {
  ws.close();
  await stop();
}
