// Voix du coach. Chaque message est lu phrase par phrase, avec pour chaque phrase :
//   1. son fichier préenregistré (audio/<clé>.mp3), pour les textes fixes : aucun appel ;
//   2. sinon le service de voix en ligne, par le relais du serveur (api/tts), gardé ensuite en cache ;
//   3. sinon la synthèse vocale du navigateur (hors ligne, ou si le service ne répond pas).
// Dans la version en ligne (artefact), la voix de Claude remplace celle du navigateur à l'étape 3.

import { htmlToSpeech, sayMove, sentences, voiceKey } from './speech-text.js';
import { lang, grammar } from './lang.js';

export { htmlToSpeech, sayMove };

const synth = window.speechSynthesis;
// App Android : la WebView n'a pas de voix (speechSynthesis absent). La voix de l'appareil passe alors par le
// plugin natif de synthèse vocale (@capacitor-community/text-to-speech), enregistré par l'app. Sur iOS et
// dans un navigateur, speechSynthesis existe et le plugin n'est pas utilisé.
const native = !synth && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TextToSpeech || null;
let voices = [];
let chosen = null;
const FALLBACK_LANG = grammar.speech;   // sans voix trouvée : langue demandée au navigateur

function loadVoices() {
  if (!synth) return;
  // Seulement les voix de la langue de l'interface.
  const norm = (code) => String(code).toLowerCase().replace('_', '-');
  const locale = norm(navigator.language || lang);
  const usual = norm(grammar.speech);
  voices = synth.getVoices().filter((v) => norm(v.lang).startsWith(lang));
  // Voix de la même région que le navigateur en premier, puis celles de la variante habituelle de la langue
  // (le mandarin de Chine avant le cantonais, par exemple), puis les voix de meilleure qualité.
  const rank = (v) => (norm(v.lang) === locale ? 0 : norm(v.lang) === usual ? 2 : 4)
    + (/premium|enhanced|améliorée|natural|google/i.test(v.name) ? 0 : 1);
  voices.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

export const voiceSupported = () => !!(synth || native);

export function initVoices(onChange) {
  if (!synth) return;
  loadVoices();
  onChange(voices);
  synth.addEventListener('voiceschanged', () => { loadVoices(); onChange(voices); });
}

export function setVoice(name) {
  chosen = voices.find((v) => v.name === name) || null;
}

// Voix de Claude (capacité « tts » de la page en ligne), si elle est disponible.
let tts = null;
export function setTts(t) { tts = t; }

// Dans la page en ligne, la voix de Claude lit ce qui n'est pas préenregistré. Si elle refuse (désactivée
// par le lecteur, limite atteinte), la voix du navigateur prend le relais pour ce texte.
function claudeSay(text) {
  return new Promise((resolve) => {
    let over = false;
    const end = () => { if (!over) { over = true; resolve(); } };
    current = { stop: () => { try { Promise.resolve(tts && tts.stop()).catch(() => {}); } catch { /* rien à arrêter */ } end(); } };
    tts.speak(text.slice(0, 1900), { language: lang }).then(end, (err) => {
      if (over) return;
      if (err && err.code === 'not_granted') tts = null;
      browserSay(text).then(end);
    });
  });
}

// ---------- Suivi de la lecture (pour le bouton « arrêter la lecture ») ----------

let onSpeakingChange = () => {};
let speaking = false;
export function onSpeaking(cb) { onSpeakingChange = cb; }
function setSpeaking(on) {
  if (on === speaking) return;
  speaking = on;
  onSpeakingChange(on);
}

// ---------- Sources audio : fichiers préenregistrés et service en ligne ----------

let clips = {};       // clé -> texte : phrases préenregistrées (audio/manifest.json, ou audio/manifest-en.json en anglais)
let packed = null;    // version en ligne : clé -> [début, longueur] dans le paquet audio/pack-<c>.mp3, ou pack-en-<c>.mp3 en anglais (c = 1er caractère de la clé)
const packs = new Map();   // paquets déjà demandés : c -> promesse de leur contenu
let relay = false;    // le serveur peut-il interroger le service de voix en ligne ?
const fetched = new Map();   // clé -> promesse d'adresse audio, pour ne jamais demander deux fois la même phrase
const CACHE = 'voix-coach';

const sourcesReady = (async () => {
  const json = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [manifest, status] = await Promise.all([json(lang === 'fr' ? 'audio/manifest.json' : `audio/manifest-${lang}.json`), json('api/tts/status')]);
  if (manifest && manifest.clips) clips = manifest.clips;
  if (manifest && manifest.packed) packed = manifest.packed;
  relay = !!(status && status.available);
})();

// Phrase absente des fichiers : on la demande au service en ligne, une seule fois par appareil.
async function fetchOnline(key, text) {
  try {
    const store = window.caches ? await caches.open(CACHE) : null;
    const id = `/voix/${key}`;
    let res = store && await store.match(id);
    if (!res) {
      res = await fetch('api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang }),
      });
      if (!res.ok) return null;
      if (store) await store.put(id, res.clone());
    }
    return URL.createObjectURL(await res.blob());
  } catch {
    return null;
  }
}

// Y a-t-il une voix enregistrée à proposer (fichiers préenregistrés ou service en ligne) ?
export const recordedReady = sourcesReady.then(() => relay || Object.keys(clips).length > 0);

// Choix de l'utilisateur : la voix enregistrée du coach, ou une voix du navigateur pour tout lire.
let useClips = true;
export function setUseClips(on) { useClips = on; }

// Version en ligne : la phrase est découpée dans son paquet, téléchargé une seule fois.
// Taille attendue de chaque paquet, d'après le manifeste : la somme de ses phrases.
let packSizes = null;
function packSize(id) {
  if (!packSizes) {
    packSizes = {};
    for (const [key, [, length]] of Object.entries(packed)) packSizes[key[0]] = (packSizes[key[0]] || 0) + length;
  }
  return packSizes[id];
}

// Un paquet et le manifeste doivent venir du même enregistrement : les phrases y sont rangées bout à bout, et
// une seule phrase ajoutée décale toutes les suivantes. Un paquet resté en cache (navigateur, CDN) avec un
// manifeste plus récent ferait dire au coach la phrase voisine, à la place de la bonne. On vérifie donc la
// taille du paquet : s'il ne correspond pas, il est redemandé sans passer par le cache ; s'il ne correspond
// toujours pas, il n'est pas utilisé (la voix de l'appareil lit la phrase).
async function loadPack(id) {
  const url = `audio/pack-${lang === 'fr' ? '' : lang + '-'}${id}.mp3`;
  const get = (cache) => fetch(url, { cache }).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  const fits = (data) => !!data && data.byteLength === packSize(id);
  let data = await get('default');
  if (data && !fits(data)) data = await get('reload');
  return fits(data) ? data : null;
}

function fromPack(key) {
  const where = packed[key];
  if (!where) return Promise.resolve(null);
  const id = key[0];
  if (!packs.has(id)) {
    packs.set(id, loadPack(id));
    packs.get(id).then((data) => { if (!data) packs.delete(id); });   // échec passager : on réessaiera
  }
  return packs.get(id).then((data) => (data
    ? URL.createObjectURL(new Blob([data.slice(where[0], where[0] + where[1])], { type: 'audio/mpeg' }))
    : null));
}

function sourceFor(text) {
  if (!useClips) return Promise.resolve(null);
  const key = voiceKey(text);
  if (clips[key] && !packed) return Promise.resolve(`audio/${key}.mp3`);
  if (!clips[key] && !relay) return Promise.resolve(null);
  if (!fetched.has(key)) {
    const src = clips[key] ? fromPack(key) : fetchOnline(key, text);
    fetched.set(key, src);
    // Un échec (réseau, service saturé) n'est pas gardé : la phrase sera redemandée la prochaine fois.
    src.then((url) => { if (!url) fetched.delete(key); });
  }
  return fetched.get(key);
}

// ---------- File de lecture ----------

let queue = [];        // { text, src } : src est une promesse d'adresse audio, ou null pour la voix du navigateur
let playGen = 0;       // incrémenté à chaque arrêt : ce qui était en cours s'abandonne
let pumpGen = -1;      // génération pour laquelle la lecture tourne déjà
let current = null;    // lecture en cours : { stop() }

// Un seul lecteur audio pour toute la page. Sur iPhone et iPad, un son ne peut démarrer qu'à la suite
// d'un geste de l'utilisateur : on « déverrouille » donc ce lecteur au premier toucher (avec un court
// silence), après quoi il peut jouer les phrases du coach même quand elles arrivent plus tard.
const player = new Audio();
function unlockPlayer() {
  const n = 400;
  const wav = new DataView(new ArrayBuffer(44 + n));
  const put = (at, text) => { for (let i = 0; i < text.length; i++) wav.setUint8(at + i, text.charCodeAt(i)); };
  put(0, 'RIFF'); wav.setUint32(4, 36 + n, true); put(8, 'WAVEfmt ');
  wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true);
  wav.setUint32(24, 8000, true); wav.setUint32(28, 8000, true); wav.setUint16(32, 1, true); wav.setUint16(34, 8, true);
  put(36, 'data'); wav.setUint32(40, n, true);
  for (let i = 0; i < n; i++) wav.setUint8(44 + i, 128);
  if (current || queue.length) return;   // le coach parle déjà : le lecteur est donc utilisable
  player.src = URL.createObjectURL(new Blob([wav.buffer], { type: 'audio/wav' }));
  player.play().catch(() => {});
}
// Safari sur iPhone et iPad ne compte pas toujours pointerdown comme un geste : touchend et click aussi.
const GESTURES = ['pointerdown', 'touchend', 'click', 'keydown'];
for (const type of GESTURES) {
  window.addEventListener(type, unlockPlayer, { once: true, capture: true });
}

// Même règle pour la voix de l'appareil (speechSynthesis) : sur iPhone et iPad, elle reste muette tant qu'une
// première phrase n'a pas été lancée pendant un geste. Les phrases qui changent à chaque coup (la fourchette,
// la pièce en prise…) arrivent après l'analyse du moteur, donc hors geste : sans ce déverrouillage, seules les
// phrases enregistrées étaient dites. On lance donc une phrase vide et muette au premier toucher.
let synthUnlocked = false;
function unlockSynth() {
  if (synthUnlocked || !synth) return;
  synthUnlocked = true;
  for (const type of GESTURES) window.removeEventListener(type, unlockSynth, true);
  if (synth.speaking || synth.pending) return;   // le coach parle déjà : la voix est donc utilisable
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  synth.speak(u);
}
for (const type of GESTURES) window.addEventListener(type, unlockSynth, true);

function playUrl(url) {
  return new Promise((resolve) => {
    current = { stop: () => { player.pause(); resolve(true); } };
    player.onended = () => resolve(true);
    player.onerror = () => resolve(false);
    player.src = url;
    player.play().catch(() => resolve(false));
  });
}

// Voix native (Android) : speak se termine quand la phrase est dite, ou en erreur si elle est coupée.
function nativeSay(text, { rate = 1, pitch = 1 } = {}) {
  return new Promise((resolve) => {
    current = { stop: () => { Promise.resolve(native.stop()).catch(() => {}); resolve(); } };
    native.speak({ text, lang: FALLBACK_LANG, rate, pitch, volume: 1 }).then(resolve, resolve);
  });
}

function browserSay(text) {
  if (native && text) return nativeSay(text, { rate: 1.05 });
  return new Promise((resolve) => {
    if (!synth || !text) { resolve(); return; }
    const u = new SpeechSynthesisUtterance(text);
    const voice = chosen || voices[0];
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = FALLBACK_LANG;
    u.rate = 1.05;
    u.onend = resolve;
    u.onerror = resolve;
    current = { stop: () => { synth.cancel(); resolve(); } };
    // Sur iOS, la voix peut rester en pause après une autre lecture audio : on la relance avant de parler.
    if (synth.paused) synth.resume();
    synth.speak(u);
  });
}

// ---------- Annonce forte (« Échec ! ») ----------
// Elle passe devant tout le reste : rien ne la coupe, et le coach attend qu'elle soit finie pour parler.
// Un fichier audio est amplifié (puis limité, pour ne pas saturer). La voix du navigateur, elle, ne peut
// pas dépasser son volume normal : elle est seulement dite plus lentement et plus haut.

let shouting = null;   // promesse en cours tant que l'annonce se fait entendre
let loudCtx = null;
const LOUD_GAIN = 1.5;

function loudContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!loudCtx && Ctx) loudCtx = new Ctx();
  if (loudCtx && loudCtx.state === 'suspended') loudCtx.resume().catch(() => {});
  return loudCtx;
}
// Comme le lecteur, ce contexte audio ne démarre qu'à la suite d'un geste de l'utilisateur.
for (const type of GESTURES) {
  window.addEventListener(type, loudContext, { once: true, capture: true });
}

async function playLoud(url) {
  try {
    const ctx = loudContext();
    if (!ctx) return false;
    const data = await (await fetch(url)).arrayBuffer();
    const buffer = await ctx.decodeAudioData(data);
    if (ctx.state !== 'running') return false;
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    const limit = ctx.createDynamicsCompressor();
    src.buffer = buffer;
    gain.gain.value = LOUD_GAIN;
    limit.threshold.value = -1;
    limit.knee.value = 0;
    limit.ratio.value = 20;
    limit.attack.value = 0.002;
    src.connect(gain).connect(limit).connect(ctx.destination);
    return await new Promise((resolve) => { src.onended = () => resolve(true); src.start(); });
  } catch {
    return false;
  }
}

function loudSay(text) {
  if (native) return native.speak({ text, lang: FALLBACK_LANG, rate: 0.9, pitch: 1.25, volume: 1 }).catch(() => {});
  return new Promise((resolve) => {
    if (!synth) { resolve(); return; }
    const u = new SpeechSynthesisUtterance(text);
    const voice = chosen || voices[0];
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = FALLBACK_LANG;
    u.volume = 1;
    u.rate = 0.9;
    u.pitch = 1.25;
    u.onend = resolve;
    u.onerror = resolve;
    synth.speak(u);
  });
}

export function shout(text) {
  if (!text) return;
  stopLocal();
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const saying = (async () => {
    await sourcesReady;
    const url = await sourceFor(text);
    if (url && await playLoud(url)) return;
    if (tts) await tts.speak(text, { language: lang }).catch(() => {});
    else await loudSay(text);
  })();
  // Quoi qu'il arrive, le coach ne reste jamais bloqué derrière l'annonce.
  const mine = Promise.race([saying, wait(4000)]).then(() => { if (shouting === mine) shouting = null; });
  shouting = mine;
}

async function pump() {
  if (pumpGen === playGen) return;
  const gen = playGen;
  pumpGen = gen;
  setSpeaking(true);
  while (queue.length && gen === playGen) {
    if (shouting) { await shouting; if (gen !== playGen) return; }
    const item = queue.shift();
    const url = item.src ? await item.src : null;
    if (gen !== playGen) return;
    const played = url ? await playUrl(url) : false;
    if (gen !== playGen) return;
    // Une voix du navigateur choisie dans les réglages passe avant la voix de Claude.
    if (!played) await (tts && useClips ? claudeSay(item.text) : browserSay(item.text));
  }
  if (gen !== playGen) return;
  current = null;
  pumpGen = -1;
  setSpeaking(false);
}

async function enqueue(text) {
  const gen = playGen;
  await sourcesReady;
  if (gen !== playGen) return;
  const parts = sentences(text);
  // Chaque phrase préenregistrée est dite par la voix enregistrée ; les autres (celles qui changent à
  // chaque coup) passent par le service en ligne s'il est là, sinon par la voix du navigateur.
  // Des phrases non enregistrées qui se suivent sont lues d'un seul trait.
  if (parts.length && useClips) {
    const items = [];
    for (const p of parts) {
      const recorded = relay || clips[voiceKey(p)];
      const last = items[items.length - 1];
      if (!recorded && last && !last.src) last.text += ` ${p}`;
      else items.push({ text: p, src: recorded ? sourceFor(p) : null });
    }
    queue.push(...items);
  } else queue.push({ text: text.replace(/\n+/g, ' '), src: null });
  pump();
}

function stopLocal() {
  playGen++;
  queue = [];
  const playing = current;
  current = null;
  if (playing) playing.stop();
  if (synth && !shouting) synth.cancel();
  if (native && !shouting) Promise.resolve(native.stop()).catch(() => {});
  setSpeaking(false);
}

export function stopSpeaking() {
  stopLocal();
  if (tts && !shouting) { try { Promise.resolve(tts.stop()).catch(() => {}); } catch { /* rien à arrêter */ } }
}

export function speak(text) {
  if (!text) return;
  stopLocal();
  enqueue(text);
}

// Ajoute une phrase à la suite de celle en cours, sans la couper.
export function speakAfter(text) {
  if (!text) return;
  enqueue(text);
}
