// Préenregistre les textes fixes du coach avec le service de voix en ligne, pour que la page
// n'ait pas à l'appeler pour eux. Lancer : npm run voix
//
//   npm run voix -- --dry-run   montre ce qui serait enregistré, sans appeler le service (--list : tout)
//   npm run voix                enregistre seulement les phrases qui manquent
//   npm run voix -- --force     réenregistre tout (après un changement de voix, par exemple)
//   npm run voix -- --prune     supprime aussi les fichiers des phrases qui n'existent plus
//   npm run voix -- --local     enregistre avec une voix de ce Mac (commande « say »), sans service en ligne ni
//                               frais : pratique pendant le développement. Voix au choix : --local=Thomas
//
//   npm run voix:en             la même chose pour les textes anglais (toutes les options valent aussi)
//
// Résultat : audio/<clé>.mp3 pour chaque phrase, et audio/manifest.json (français) ou audio/manifest-en.json
// (anglais) qui les répertorie. La langue vient de la variable COACH_LANG (fr par défaut).
// La page lit chaque message phrase par phrase : une phrase fixe est donc retrouvée même au milieu
// d'un message dont le reste change à chaque coup. Ce script n'a pas besoin d'être exact : une phrase
// oubliée passe simplement par le service en ligne, une phrase en trop coûte quelques caractères.

import { readFile, writeFile, mkdir, readdir, unlink, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { Chess } from '../vendor/chess.js';
import { OPENINGS, ideaFor } from '../js/openings.js';
import { LESSONS } from '../js/lessons.js';
import { ENDGAMES } from '../js/endgames.js';
import { THEMES } from '../js/themes.js';
import { TRAPS } from '../js/traps.js';
import { frSan, classLabel } from '../js/coach.js';
import { htmlToSpeech, sayMove, sentences, voiceKey } from '../js/speech-text.js';
import { t, lang, grammar } from '../js/lang.js';
import { synthesize, voiceConfig, voiceAvailable } from './voice-service.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const audioDir = join(root, 'audio');
const manifestName = lang === 'fr' ? 'manifest.json' : `manifest-${lang}.json`;
const manifestPath = join(audioDir, manifestName);
const rawArgs = process.argv.slice(2);
const args = new Set(rawArgs.map((a) => a.split('=')[0]));

// Voix locale du Mac : « say » produit le son, ffmpeg le convertit en MP3 léger au même format que le service en ligne.
const local = args.has('--local');
const localVoice = (rawArgs.find((a) => a.startsWith('--local=')) || '').split('=')[1] || grammar.macVoice;
const run = promisify(execFile);
let tmpId = 0;
async function synthesizeLocal(text) {
  const base = join(tmpdir(), `voix-${process.pid}-${tmpId++}`);
  try {
    await writeFile(`${base}.txt`, text);
    await run('say', ['-v', localVoice, '-f', `${base}.txt`, '-o', `${base}.aiff`]);
    await run('ffmpeg', ['-loglevel', 'error', '-y', '-i', `${base}.aiff`,
      '-af', 'silenceremove=start_periods=1:start_threshold=-50dB,loudnorm=I=-16:TP=-1.5',
      '-ar', '22050', '-ac', '1', '-b:a', '32k', `${base}.mp3`]);
    return await readFile(`${base}.mp3`);
  } finally {
    for (const ext of ['txt', 'aiff', 'mp3']) await unlink(`${base}.${ext}`).catch(() => {});
  }
}

// ---------- 1. Les textes fixes ----------

const corpus = new Map();   // clé -> phrase
const add = (html) => {
  if (!html) return;
  for (const s of sentences(htmlToSpeech(html))) corpus.set(voiceKey(s), s);
};
const say = (san) => sayMove(frSan(san));

// Ouvertures : mêmes tournures que dans js/app.js (mode Ouvertures), avec les mêmes clés de traduction.
const pair = (a, b) => t`${a} : ${b}`;
for (const o of OPENINGS) {
  add(`<p><b>${o.name}</b>. ${o.intro}</p>`);
  add(t`<p><b>${o.name}</b> : à toi de retrouver les coups. Je choisis les réponses adverses parmi les variantes.</p>`);
  add(`<p>${o.plan}</p>`);
  for (const line of o.lines) {
    add(`<p>${t`Variante terminée : ${line.name}.`}</p>`);
    add(`<p>${t`Sans faute ! (${line.name})`}</p>`);
    line.sans.forEach((san, i) => {
      const idea = ideaFor(o, line.sans.slice(0, i + 1));
      const mine = (i % 2 === 0) === (o.color === 'w');
      if (mine) {
        add(`<p>${t`Joue <b>${frSan(san)}</b>.`} ${idea}</p>`);
        add(`<p>${t`Le coup est <b>${frSan(san)}</b>.`} ${idea}</p>`);
        add(`<p>${t`Exact !`} ${idea}</p>`);
        add(`<p>${t`Un indice : ${idea}`}</p>`);
      } else if (idea) {
        add(pair(frSan(san), idea));
      }
    });
  }
}

// Tactiques
for (const th of Object.values(THEMES)) {
  add(`<p>${t`Indice : ${th.hint}`}</p>`);
  add(`<p>${t`<b>${th.name}</b> : ${th.explain}`}</p>`);
  add(`<p>${t`${th.name} : trouve le meilleur coup pour les Blancs.`}</p>`);
  add(`<p>${t`${th.name} : trouve le meilleur coup pour les Noirs.`}</p>`);
}

// Pièges d'ouverture : présentation, idée de chaque coup, explication des coups tentants, leçon à retenir.
for (const tr of TRAPS) {
  add(`<p><b>${tr.name}</b>. ${tr.intro}</p>`);
  add(`<p>${tr.lesson}</p>`);
  for (const step of tr.steps) {
    add(`<p>${step.idea}</p>`);
    for (const [why] of Object.values(step.bad || {})) add(`<p>${why}</p>`);
  }
}

// Finales
for (const e of ENDGAMES) {
  add(`<p><b>${e.name}</b></p><p>${e.intro}</p>`);
  add(`<p>${e.tip}</p>`);
}

// Leçons
for (const l of LESSONS) {
  add(t`<p>Leçon terminée : ${l.title}.</p><p>Essaie d'appliquer cette idée dans ta prochaine partie contre le coach.</p>`);
  let fen = null;
  for (const s of l.steps) {
    if (s.fen) fen = s.fen;
    add(s.text);
    add(s.ok);
    if (s.hint) add(`<p>${s.hint}</p>`);
    for (const opt of s.options || []) add(`<p>${opt.feedback}</p>`);
    if (s.type === 'move') {
      let san = s.accept[0];
      try { san = new Chess(fen).move(san).san; } catch { /* position inconnue : on garde le coup tel qu'écrit */ }
      add(`<p>${t`Le coup est <b>${frSan(san)}</b>.`}</p>`);
    }
  }
}

// Tournures courtes dont une partie varie, mais avec peu de variantes.
add(`<p>${t`Trouve le meilleur coup pour les Blancs.`}</p>`);
add(`<p>${t`Trouve le meilleur coup pour les Noirs.`}</p>`);
for (const cls of ['inaccuracy', 'mistake', 'blunder']) add(`${classLabel(cls)}.`);
for (let n = 1; n <= 6; n++) {
  add(`<p>${t`Tu avais un mat en ${n}. À toi de le trouver !`}</p>`);
}

// Phrases écrites directement dans le code : on relève les chaînes de caractères des fichiers,
// et on ne garde que les phrases complètes qui ne contiennent aucune partie variable.
function literals(src) {
  const out = [];
  const n = src.length;
  const VAR = '\u0000';
  const readQuoted = (i, quote) => {
    let text = '';
    for (i++; i < n && src[i] !== quote && src[i] !== '\n'; i++) {
      if (src[i] === '\\') { i++; text += src[i] === 'n' ? '\n' : src[i]; } else text += src[i];
    }
    return [text, i + 1];
  };
  const readTemplate = (i) => {
    let text = '';
    for (i++; i < n && src[i] !== '`';) {
      if (src[i] === '\\') { text += src[i + 1] === 'n' ? '\n' : src[i + 1]; i += 2; continue; }
      if (src[i] === '$' && src[i + 1] === '{') { i = skipCode(i + 2, true); text += VAR; continue; }
      text += src[i++];
    }
    return [text, i + 1];
  };
  // Parcourt du code ; inner : jusqu'à l'accolade qui ferme un ${ ... }.
  function skipCode(i, inner) {
    let depth = 0;
    while (i < n) {
      const c = src[i];
      if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') { const end = src.indexOf('*/', i + 2); i = end < 0 ? n : end + 2; continue; }
      if (c === '/' && /[(,=:[!&|?{};]\s*$/.test(src.slice(Math.max(0, i - 12), i))) {
        // expression régulière : on la saute (elle peut contenir des guillemets)
        let cls = false;
        for (i++; i < n && src[i] !== '\n' && (cls || src[i] !== '/'); i++) {
          if (src[i] === '\\') i++; else if (src[i] === '[') cls = true; else if (src[i] === ']') cls = false;
        }
        i++;
        continue;
      }
      if (c === '\'' || c === '"') { const [text, next] = readQuoted(i, c); out.push(text); i = next; continue; }
      if (c === '`') { const [text, next] = readTemplate(i); out.push(text); i = next; continue; }
      if (inner && c === '{') depth++;
      if (inner && c === '}') { if (!depth) return i + 1; depth--; }
      i++;
    }
    return i;
  }
  skipCode(0, false);
  return out.map((t) => t.split(VAR).join('\u0000'));
}

const cut = (src, from, to) => {
  const a = src.indexOf(from);
  if (a < 0) return src;
  const b = to ? src.indexOf(to, a) : src.length;
  return b < 0 ? src : src.slice(0, a) + src.slice(b);
};

// En anglais, chaque texte relevé est remplacé par sa traduction (même clé que pour t : les parties variables
// deviennent {}) ; un texte sans traduction n'est pas un texte affiché, on le laisse de côté.
const EN = {};
if (lang !== 'fr') {
  for (const f of ['html', 'data', 'about', 'coach', 'app'].map((part) => `${lang}-${part}.js`)) Object.assign(EN, (await import(join(root, 'js/i18n', f))).default);
}
function inLang(lit) {
  if (lang === 'fr') return lit;
  const found = EN[lit.split('\u0000').join('{}')];
  return found == null ? null : found.replace(/\{\d+\}/g, '\u0000');
}

// Une phrase complète : elle commence par une majuscule (ou « ¡ », « ¿ » en espagnol, ou un caractère chinois ou
// japonais) et finit par une ponctuation de fin, y compris « 。 », « ！ » et « ？ ». En chinois et en japonais,
// une phrase de deux ou trois caractères est déjà complète (« 将军！ »).
const CJK = lang === 'zh' || lang === 'ja';
const MIN_LENGTH = CJK ? 2 : 5;
const ENDS = /[.!?…。！？]/;
const ENDS_LAST = /[.!?…。！？][」』”]?$/;
const STARTS = CJK ? /^[A-Z「『“\u3040-\u30ff\u3400-\u9fff]/ : /^[A-ZÀ-Ý«¡¿]/;

async function scan(file, trim = (s) => s) {
  const src = trim(await readFile(join(root, file), 'utf8'));
  for (const french of literals(src)) {
    const lit = inLang(french);
    if (lit == null) continue;
    if (!ENDS.test(lit)) continue;
    for (const s of sentences(htmlToSpeech(lit))) {
      if (s.includes('\u0000') || s.length < MIN_LENGTH || s.length > 300) continue;
      if (!STARTS.test(s) || !ENDS_LAST.test(s) || /[<>{}=;]/.test(s)) continue;
      corpus.set(voiceKey(s), s);
    }
  }
}
// Dans app.js, les consignes données à Claude et les textes de l'accueil ne sont jamais lus à voix haute.
await scan('js/app.js', (s) => cut(
  cut(
    cut(s, '// Indice donné par Claude', 'function hint() {'),
    '// ---------- Discussion avec le coach', '// ---------- Interaction avec l\'échiquier',
  ),
  '// ---------- Accueil et assistant',
));
await scan('js/coach.js');
await scan('js/principles.js');
await scan('js/review.js');

// ---------- 2. Ce qui manque ----------

let manifest = { voice: '', model: '', clips: {} };
try { manifest = { ...manifest, ...JSON.parse(await readFile(manifestPath, 'utf8')) }; } catch { /* premier enregistrement */ }
let files = [];
try { files = (await readdir(audioDir)).filter((f) => f.endsWith('.mp3')); } catch { /* dossier absent */ }
const onDisk = new Set(files.map((f) => f.slice(0, -4)));
// Les fichiers des autres langues sont dans le même dossier : ils ne sont jamais « en trop ».
const otherClips = {};
let unreadable = null;   // manifeste d'une autre langue illisible : on ne sait plus quels fichiers sont les siens
let others = [];
try { others = (await readdir(audioDir)).filter((name) => /^manifest.*\.json$/.test(name) && name !== manifestName); } catch { /* dossier absent */ }
for (const f of others) {
  try { Object.assign(otherClips, JSON.parse(await readFile(join(audioDir, f), 'utf8')).clips); } catch { unreadable = f; }
}

const service = voiceConfig(lang);
const config = local ? { voice: `say:${localVoice}`, model: 'local' } : { voice: `${service.provider}:${service.voice}`, model: service.model };
const changedVoice = Object.keys(manifest.clips).length > 0
  && (local || voiceAvailable()) && (manifest.voice !== config.voice || manifest.model !== config.model);
const force = args.has('--force');
const todo = [...corpus].filter(([key]) => force || !manifest.clips[key] || !onDisk.has(key));
const stale = [...onDisk].filter((key) => !corpus.has(key) && !otherClips[key]);
const chars = (list) => list.reduce((t, [, s]) => t + s.length, 0);

console.log(`Langue : ${lang}.`);
console.log(`Textes fixes : ${corpus.size} phrases, ${chars([...corpus])} caractères.`);
console.log(`À enregistrer : ${todo.length} phrases, ${chars(todo)} caractères.`);
if (stale.length) console.log(`Fichiers qui ne servent plus : ${stale.length}${args.has('--prune') ? ' (supprimés)' : ' (--prune pour les supprimer)'}.`);

if (args.has('--dry-run')) {
  const shown = args.has('--list') ? todo : todo.slice(0, 15);
  for (const [, s] of shown) console.log(`  · ${s}`);
  if (todo.length > shown.length) console.log(`  … et ${todo.length - shown.length} autres (--list pour tout voir)`);
  process.exit(0);
}
if (!local && !voiceAvailable()) {
  console.error('Il manque OPENAI_API_KEY, ou ELEVENLABS_API_KEY avec ELEVENLABS_VOICE_ID, dans .env (voir .env.example).');
  process.exit(1);
}
if (changedVoice && !force) {
  console.error('La voix ou le modèle a changé depuis le dernier enregistrement. Relance avec --force pour tout réenregistrer avec la nouvelle voix.');
  process.exit(1);
}

// ---------- 3. Enregistrement ----------

await mkdir(audioDir, { recursive: true });
if (force) manifest.clips = {};
manifest.voice = config.voice;
manifest.model = config.model;
// Écrit à côté puis renommé : un arrêt en cours d'écriture ne laisse jamais un manifeste à moitié écrit.
const saveManifest = async () => {
  await writeFile(`${manifestPath}.tmp`, `${JSON.stringify(manifest, null, 1)}\n`);
  await rename(`${manifestPath}.tmp`, manifestPath);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let done = 0;
let failed = 0;
async function record([key, text]) {
  for (let attempt = 1; ; attempt++) {
    try {
      await writeFile(join(audioDir, `${key}.mp3`), await (local ? synthesizeLocal(text) : synthesize(text, { lang })));
      manifest.clips[key] = text;
      done++;
      if (done % 20 === 0) { await saveManifest(); console.log(`  ${done}/${todo.length}`); }
      return;
    } catch (err) {
      // Trop de demandes à la fois : on attend un peu et on réessaie. Autre erreur : on arrête tout de suite
      // si c'est la clé ou le forfait (inutile d'insister), sinon on passe à la phrase suivante.
      // Compte sans crédit : le service répond aussi 429, mais attendre n'y change rien.
      if (err.status === 429 && /credit|quota|billing/i.test(err.message)) throw err;
      if (err.status === 429 && attempt < 5) { await sleep(2000 * attempt); continue; }
      if (err.status === 401 || err.status === 402 || err.status === 403) throw err;
      failed++;
      console.error(`  Échec : « ${text.slice(0, 60)} » (${err.message.slice(0, 120)})`);
      return;
    }
  }
}

const pending = [...todo];
try {
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (pending.length) await record(pending.shift());
  }));
} catch (err) {
  console.error(`Arrêt : ${err.message}`);
  failed += pending.length + 1;
}

if (args.has('--prune') && unreadable) {
  console.error(`Rien n'est supprimé : audio/${unreadable} est illisible, ses enregistrements seraient pris pour des fichiers en trop.`);
} else if (args.has('--prune')) {
  for (const key of stale) { await unlink(join(audioDir, `${key}.mp3`)); delete manifest.clips[key]; }
  for (const key of Object.keys(manifest.clips)) if (!corpus.has(key)) delete manifest.clips[key];
}
await saveManifest();
console.log(`Terminé : ${done} phrases enregistrées${failed ? `, ${failed} en échec (relance la commande pour les reprendre)` : ''}.`);
process.exit(failed ? 1 : 0);
