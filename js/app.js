import { Chess } from '../vendor/chess.js';
import { pickEngine } from './engine.js';
import { opponentParams, humanMove, pickCheese, cheeseMove } from './opponent.js';
import { OPENINGS, matchingLines, nextMoves, ideaFor, openingName } from './openings.js';
import { initVoices, setVoice, speak, speakAfter, shout, stopSpeaking, htmlToSpeech, voiceSupported, setTts, sayMove, setUseClips, recordedReady } from './voice.js';
import { judge2, brief2, hintFor2, findThreat2, opportunityNote2 } from './coach2.js';
import { gameAccuracy, teaches, extraDepth, LEVEL_HELP, classLabel, frSan, winPct, scoreToCp, uciToMove, pieceInfo, playLine, nullMoveFen, attackNotice, negate, fmtScore, evalWord } from './coach.js';
import { PUZZLES } from './puzzles.js';
import { ENDGAMES } from './endgames.js';
import { LESSONS } from './lessons.js';
import { THEMES } from './themes.js';
import { TRAPS } from './traps.js';
import { storeKey, profiles, currentProfile, addProfile, switchProfile, renameProfile, removeProfile, nameSession } from './profile.js';
import { ERROR_THEMES, dueAfter, isDue, whenText, recordMistake, allMistakes, dueMistakes, nextMistakeDue, reviewMistake, weakestTheme, recordGame, previousAverage, previousHabits, themeTrends, helpStreak } from './review.js';
import { PATH } from './path.js';
import { t, lang, grammar, LANGS, setLang, translatePage, lower } from './lang.js';

const STORE_KEY = storeKey('echecs-coach');   // chaque profil a ses réglages et sa partie
let PRE_DEPTH = 18;      // profondeur d'analyse du coach avant ton coup
let MIN_PRE_DEPTH = 12;  // minimum garanti si tu joues très vite
let THREAT_DEPTH = 10;   // profondeur de la recherche des menaces adverses
const COACH_LINES = 3;   // lignes (MultiPV) des recherches du coach avant et après le coup du joueur (js/coach2.js)
const FILES = 'abcdefgh';

const $ = (id) => document.getElementById(id);
const boardEl = $('board');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- État ----------

const saved = (() => {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; }
})();

const settings = {
  elo: saved.elo ?? 1500,
  color: saved.color ?? 'w',
  pause: saved.pause ?? true,
  showEval: saved.showEval ?? true,
  voice: saved.voice ?? true,
  maxLine: saved.maxLine ?? 3,
  detail: saved.detail ?? 'mistakes',   // all | mistakes | blunders : à partir de quel écart le coach détaille
  // null = pas encore choisi (la voix enregistrée du coach s'il y en a une, sinon Google français ou la première voix) ;
  // '' = la voix enregistrée du coach ; sinon le nom d'une voix du navigateur, qui lit alors tout.
  voiceName: saved.voiceV3 ? (saved.voiceName ?? null) : null,
  voiceV3: true,   // les choix faits avant cette règle ne comptent plus
  opening: saved.opening ?? '',
  // Aide sur les menaces adverses : warn (avertir de toute pièce attaquée), ask (la faire chercher),
  // serious (questionner seulement sur un mat ou une grosse perte), off.
  threatHelp: ['warn', 'ask', 'serious', 'off'].includes(saved.threatHelp) ? saved.threatHelp
    : saved.askThreat === false ? 'off' : 'serious',
  profile: saved.profile === 'custom' ? 'custom' : null,   // 'custom' : réglages faits à la main dans l'assistant
  routine: saved.routine ?? false,       // rappel avant chaque coup : échecs, prises, menaces
  // Profondeur des explications (LEVEL_HELP.explain) : simple (débutant), medium (novice), full.
  explain: ['simple', 'medium', 'full'].includes(saved.explain) ? saved.explain
    : (saved.elo ?? 1500) < 1000 ? 'simple' : (saved.elo ?? 1500) < 1400 ? 'medium' : 'full',
  encourage: saved.encourage ?? (saved.elo ?? 1500) < 1400,   // féliciter les bons réflexes en nommant le principe suivi
  // Bilan de partie chiffré (précision, compte des coups par qualité). Sans lui, le bilan reste court et
  // encourageant : c'est le choix par défaut pour ceux qui apprennent.
  stats: saved.stats ?? (saved.elo ?? 1500) >= 1400,
  autoLevel: saved.autoLevel ?? true,    // la force de l'adversaire suit tes résultats
  autoHelp: saved.autoHelp ?? true,      // l'aide du coach (rappel, menaces) s'allège ou se renforce selon tes parties
  // Un niveau a déjà été choisi (sinon la séance du jour le demande avant la première partie).
  levelSet: saved.levelSet ?? ((saved.moves || []).length > 0 || saved.profile === 'custom' || (saved.elo != null && saved.elo !== 1500)),
  theme: ['licorne', 'sorcier', 'hockey'].includes(saved.theme) ? saved.theme : 'classic',   // classic | licorne | sorcier | hockey
};

// Thèmes : chacun a ses couleurs (style.css), son emblème, et quelques pièces redessinées (pieces/<thème>/).
//   licorne : rose et mauve ; les cavaliers sont des licornes, les dames des princesses et les rois des rois à cape.
//   sorcier : bleu nuit et or ; les cavaliers sont des dragons (cornes dorées, crête, flamme), les fous portent
//             un chapeau pointu, les tours un toit de tour de magicien et les dames une couronne dorée.
//   hockey : glace et bleu marine ; seuls les pions changent, ce sont de petits joueurs avec casque et bâton.
const THEME_LIST = {
  classic: { name: t`Classique`, emblem: '♞', icon: 'pieces/app-icon.svg', pieces: '' },   // icon : l'icône de l'app, dans les bulles
  licorne: { name: t`Licornes`, emblem: '🦄', pieces: 'nqk' },
  sorcier: { name: t`Sorciers`, emblem: '🧙', pieces: 'nbrq' },
  hockey: { name: t`Hockey`, emblem: '🏒', pieces: 'p' },
};
function pieceSrc(color, type) {
  const dir = THEME_LIST[settings.theme].pieces.includes(type) ? `pieces/${settings.theme}` : 'pieces';
  return `${dir}/${color}${type.toUpperCase()}.svg`;
}

// Applique le thème à la page : couleurs (style.css), emblème et avatar du coach, pièces déjà affichées.
function applyTheme() {
  const theme = THEME_LIST[settings.theme];
  if (settings.theme === 'classic') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = settings.theme;
  for (const el of document.querySelectorAll('.brand-logo, .avatar')) {
    if (theme.icon) el.innerHTML = `<img src="${theme.icon}" alt="">`;
    else el.textContent = theme.emblem;
  }
  if ($('theme')) $('theme').value = settings.theme;
  // À l'accueil : un bouton par thème, celui en cours est mis en évidence.
  for (const b of document.querySelectorAll('#homeThemes button')) {
    const on = b.dataset.theme === settings.theme;
    b.classList.toggle('selected', on);
    b.setAttribute('aria-pressed', on);
  }
}
applyTheme();

const game = new Chess();
const state = {
  player: saved.player ?? 'w',
  phase: 'thinking',   // player | thinking | review | over
  gen: 0,              // incrémenté à chaque annulation ou nouvelle partie
  selected: null,
  targets: [],
  drag: null,
  arrows: [],
  hintSquare: null,
  hintStep: 0,
  mark: null,          // case mise en évidence : destination du coup recommandé par le coach
  notes: [],           // classement des coups du joueur, par index de demi-coup
  losses: [],          // chances de gain perdues par chaque coup du joueur (sur 100), par index de demi-coup
  pre: null,           // analyse en cours de la position où le joueur doit jouer
  // Ce que le coach a vu et dit avant le coup du joueur (une seule analyse par tour) : la recherche de menace,
  // la menace montrée (null : aucune), et l'occasion signalée. Le verdict y renvoie (js/coach2.js).
  turn: { threatRes: null, announced: undefined, occasion: false },
  coachMemory: {},     // mémoire du coach pour la partie (annonces déjà faites, bons réflexes comptés)
  oppJob: null,
  reviewResolve: null,
  expectedCp: null,    // évaluation attendue (point de vue du joueur) avant la réponse adverse
  redo: [],            // groupes de coups annulés, pour pouvoir avancer de nouveau
  preview: null,       // démonstration en cours : { chess, arrows }
  verdict: null,       // dernier verdict du coach (pour rejouer ses suites de coups)
  evalNow: null,       // évaluation actuelle, du point de vue du joueur
  evalPrev: null,      // évaluation avant son dernier coup (pour montrer avant → après)
  evalCls: '',
  lastMove: null,      // dernier coup du joueur et son analyse, pour le bouton « Explique-moi »
  demoToken: 0,
  mode: 'coach',       // coach | opening | tactics | endgame | lesson
  baseFen: null,       // position de départ si ce n'est pas la position initiale
  cheese: null,        // plan de mat rapide de l'adversaire dans cette partie (js/opponent.js), ou null
  ask: null,           // question en cours : « que menace l'adversaire ? »
  tac: null,           // état du mode Tactiques
  eg: null,            // état du mode Finales
  les: null,           // état du mode Leçons
  settingsOpen: false, // réglages affichés pendant le jeu (roue dentée)
  // Partie du mode coach mise de côté (à l'accueil ou pendant un exercice) ; on peut la reprendre.
  stash: {
    player: saved.player ?? 'w',
    moves: Array.isArray(saved.moves) ? saved.moves : [],
    notes: Array.isArray(saved.notes) ? saved.notes : [],
    losses: Array.isArray(saved.losses) ? saved.losses : [],
    errors: Array.isArray(saved.errors) ? saved.errors : [],
  },
  op: null,            // état du mode Ouvertures
  trap: null,          // état du mode Pièges d'ouverture
  gameErrors: [],      // erreurs et gaffes de la partie en cours (pour le bilan de fin de partie)
  leveled: false,      // la force de l'adversaire a déjà été ajustée pour cette partie
  logged: false,       // la partie est déjà inscrite au journal des progrès
  retry: null,         // coup repris après une erreur : { fen, hints }, pour saluer celui qui trouve mieux seul
};

let coach;
let opponent;
// Réglages tels qu'ils étaient à l'ouverture de la fenêtre des réglages (pour « Annuler »), sinon null.
let settingsBefore = null;
// Un réglage que le coach vient d'ajuster lui-même (force, aide) n'est pas défait par « Annuler ».
const keepAuto = (...keys) => { if (settingsBefore) for (const k of keys) settingsBefore[k] = settings[k]; };

// La partie du mode coach telle qu'on la met de côté ou qu'on la sauvegarde : coups, notes et erreurs relevées.
const gameSnap = () => ({ player: state.player, moves: game.history(), notes: state.notes.slice(), losses: state.losses.slice(), errors: state.gameErrors.slice() });

function save() {
  try {
    // En mode Ouvertures, c'est la partie du mode coach (mise de côté) qui reste sauvegardée.
    const snap = state.stash || gameSnap();
    localStorage.setItem(STORE_KEY, JSON.stringify({ ...settings, ...snap }));
  } catch { /* stockage indisponible : la partie ne sera pas conservée */ }
}

// ---------- Force de l'adversaire ----------

function eloName(elo) {
  if (elo >= 3200) return t`Maximum`;
  const name = elo < 1000 ? t`Débutant` : elo < 1400 ? t`Novice` : elo < 1800 ? t`Joueur de club`
    : elo < 2200 ? t`Fort joueur` : elo < 2500 ? t`Maître` : t`Grand maître`;
  return `${name} · ~${elo}`;
}

// ---------- Aides ----------

function positionCmd() {
  const moves = game.history({ verbose: true }).map((m) => m.from + m.to + (m.promotion || ''));
  const base = state.baseFen ? `fen ${state.baseFen}` : 'startpos';
  return moves.length ? `${base} moves ${moves.join(' ')}` : base;
}

const flipped = () => state.player === 'b';
// Modes où l'on joue une vraie partie contre le moteur (avec verdicts, reculer, avancer).
const engineMode = () => state.mode === 'coach' || state.mode === 'endgame';

// Installe une position de départ (null : position initiale) et le camp du joueur.
function setPosition(fen, player) {
  if (fen) game.load(fen); else game.reset();
  state.baseFen = fen || null;
  state.notes = [];
  state.losses = [];
  state.redo = [];
  state.player = player;
  $('evalbar').classList.toggle('flipped', flipped());
}

function squareAt(x, y) {
  const r = boardEl.getBoundingClientRect();
  const c = Math.floor(((x - r.left) / r.width) * 8);
  const l = Math.floor(((y - r.top) / r.height) * 8);
  if (c < 0 || c > 7 || l < 0 || l > 7) return null;
  return flipped() ? FILES[7 - c] + (l + 1) : FILES[c] + (8 - l);
}

function center(sq) {
  const f = FILES.indexOf(sq[0]);
  const r = +sq[1];
  return flipped() ? [7 - f + 0.5, r - 0.5] : [f + 0.5, 8 - r + 0.5];
}

// ---------- Rendu ----------

function renderBoard() {
  const view = state.preview ? state.preview.chess : game;
  const hist = view.history({ verbose: true });
  const last = hist[hist.length - 1];
  let checkSq = null;
  if (view.inCheck()) {
    for (const row of view.board()) {
      for (const p of row) if (p && p.type === 'k' && p.color === view.turn()) checkSq = p.square;
    }
  }
  const targetMap = new Map(state.preview ? [] : state.targets.map((m) => [m.to, m]));
  const frag = document.createDocumentFragment();
  for (let l = 0; l < 8; l++) {
    for (let c = 0; c < 8; c++) {
      const file = flipped() ? 7 - c : c;
      const rank = flipped() ? l + 1 : 8 - l;
      const sq = FILES[file] + rank;
      const el = document.createElement('div');
      el.className = 'sq ' + ((file + rank) % 2 ? 'dark' : 'light');
      el.dataset.sq = sq;
      if (last && (last.from === sq || last.to === sq)) el.classList.add('last');
      if (!state.preview && state.selected === sq) el.classList.add('sel');
      if (!state.preview && state.hintSquare === sq) el.classList.add('hint');
      if (!state.preview && state.mark === sq) el.classList.add('mark');
      if (checkSq === sq) el.classList.add('check');
      if (l === 7) el.insertAdjacentHTML('beforeend', `<span class="coord file">${FILES[file]}</span>`);
      if (c === 0) el.insertAdjacentHTML('beforeend', `<span class="coord rank">${rank}</span>`);
      const p = view.get(sq);
      if (p) {
        const img = document.createElement('img');
        img.className = 'piece';
        img.draggable = false;
        img.alt = '';
        img.src = pieceSrc(p.color, p.type);
        el.appendChild(img);
      }
      if (targetMap.has(sq)) {
        const dot = document.createElement('div');
        dot.className = 'target' + (p || targetMap.get(sq).flags.includes('e') ? ' cap' : '');
        el.appendChild(dot);
      }
      frag.appendChild(el);
    }
  }
  boardEl.replaceChildren(frag);
  boardEl.classList.toggle('interactive', state.phase === 'player' && !state.preview);
  boardEl.classList.toggle('preview', !!state.preview);
  renderArrows();
}

const ARROW_COLORS = { green: '#4f9d3a', red: '#d9463d', blue: '#3f8fc4' };

function renderArrows() {
  const old = $('arrows');
  if (old) old.remove();
  const arrows = state.preview ? state.preview.arrows : state.arrows;
  if (!arrows.length) return;
  let svg = '<svg id="arrows" viewBox="0 0 8 8"><defs>';
  for (const [name, color] of Object.entries(ARROW_COLORS)) {
    svg += `<marker id="head-${name}" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="3" markerHeight="3" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="${color}"/></marker>`;
  }
  svg += '</defs>';
  for (const a of arrows) {
    const [x1, y1] = center(a.from);
    const [x2, y2] = center(a.to);
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const ex = x2 - ((x2 - x1) / len) * 0.3;
    const ey = y2 - ((y2 - y1) / len) * 0.3;
    svg += `<line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="${ARROW_COLORS[a.color]}" stroke-width="0.17" stroke-linecap="round" opacity="0.85" marker-end="url(#head-${a.color})"/>`;
  }
  svg += '</svg>';
  boardEl.insertAdjacentHTML('beforeend', svg);
}

function renderMoves() {
  const hist = game.history();
  let html = '';
  const parts = state.baseFen ? state.baseFen.split(' ') : null;
  const off = parts && parts[1] === 'b' ? 1 : 0;
  const first = parts ? +parts[5] || 1 : 1;
  for (let i = 0; i < hist.length; i++) {
    if ((i + off) % 2 === 0) html += `<span class="num">${first + (i + off) / 2}.</span>`;
    else if (i === 0) html += `<span class="num">${first}.</span><span class="mv">…</span>`;
    const cls = state.notes[i] || '';
    const mark = { blunder: '??', mistake: '?', inaccuracy: '?!' }[cls] || '';
    html += `<span class="mv ${cls}">${frSan(hist[i])}${mark}</span>`;
  }
  const el = $('moves');
  const name = state.baseFen ? '' : openingName(hist);
  $('openingName').textContent = name ? t`Ouverture : ${name}` : '';
  el.innerHTML = html;
  el.parentElement.scrollTop = el.parentElement.scrollHeight;
}

function renderTags() {
  const thinking = state.phase === 'thinking' ? '<span class="dot"></span>' : '';
  const white = state.player === 'w';
  let top = white ? t`Adversaire (Noirs) · ${eloName(settings.elo)}` : t`Adversaire (Blancs) · ${eloName(settings.elo)}`;
  if (state.mode === 'opening') top = t`Ouverture · ${state.op.opening.name}`;
  if (state.mode === 'tactics') {
    top = state.tac.theme === 'mine' ? t`Tes erreurs à revoir` : t`Tactique · difficulté ${state.tac.puzzle ? state.tac.puzzle.rating : ''}`;
  }
  if (state.mode === 'traps') top = state.trap.hidden ? t`Piège · au hasard` : t`Piège · ${state.trap.item.name}`;
  if (state.mode === 'endgame') top = t`Finale · ${state.eg.item.name}`;
  if (state.mode === 'lesson') top = t`Leçon · ${state.les.lesson.title}`;
  $('topTag').innerHTML = `${top} ${thinking}`;
  $('bottomTag').textContent = white ? t`Toi (Blancs)` : t`Toi (Noirs)`;
}

const SOUND_ICONS = {
  on: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.500 8.500a5 5 0 0 1 0 7"/><path d="M18.500 5.500a9 9 0 0 1 0 13"/>',
  off: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/>',
};
function renderSound() {
  const on = settings.voice;
  $('btnSoundIcon').innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${on ? SOUND_ICONS.on : SOUND_ICONS.off}</svg>`;
  $('btnSoundLabel').textContent = on ? t`Son` : t`Muet`;
  $('btnSound').title = on ? t`Le son est activé : cliquer pour le couper` : t`Le son est coupé : cliquer pour le remettre`;
  $('btnSound').setAttribute('aria-pressed', on);
}

function renderControls() {
  const minMoves = state.player === 'w' ? 1 : 2;
  const op = !engineMode();
  $('btnUndo').disabled = op || game.history().length < minMoves;
  $('btnRedo').disabled = op || !state.redo.length;
  const newLabel = state.mode === 'coach' ? t`Nouvelle partie` : t`Recommencer`;
  $('btnNewLabel').textContent = newLabel;
  $('btnNew').title = newLabel; // le texte est masqué sur petit écran
  $('btnHint').disabled = state.phase !== 'player';
}

// Pendant le jeu, la roue dentée ouvre les réglages dans une fenêtre par-dessus l'échiquier.
// À l'accueil, ils sont affichés dans l'assistant (options avancées).
function renderSettings() {
  if (!$('home').hidden) return;
  $('settingsModal').hidden = !state.settingsOpen;
}

// Quand un coup donne échec, le coach le crie (« Échec ! »). Pour un mat, trois notes graves :
// c'est le message du coach qui l'annonce.
let audioCtx = null;
let lastCheckFen = '';
function checkSound() {
  if (!game.inCheck()) { lastCheckFen = ''; return; }
  const fen = game.fen();
  if (fen === lastCheckFen) return;
  lastCheckFen = fen;
  if (!settings.voice) return;   // son coupé : ni annonce ni notes
  if (!game.isCheckmate()) { shout(t`Échec !`); return; }
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const notes = [440, 330, 220];
    // Un limiteur en sortie : le signal peut être fort sans saturer quand les notes se chevauchent.
    const out = audioCtx.createDynamicsCompressor();
    out.threshold.value = -6;
    out.ratio.value = 12;
    out.connect(audioCtx.destination);
    notes.forEach((freq, i) => {
      const at = audioCtx.currentTime + i * 0.16;
      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(1, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.4);
      gain.connect(out);
      // Deux timbres superposés : le carré ajoute des harmoniques, ce qui s'entend bien plus fort.
      for (const [type, level] of [['triangle', 1], ['square', 0.35]]) {
        const osc = audioCtx.createOscillator();
        const mix = audioCtx.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        mix.gain.value = level;
        osc.connect(mix).connect(gain);
        osc.start(at);
        osc.stop(at + 0.45);
      }
    });
  } catch { /* pas de son disponible */ }
}

// Routine du débutant : avant chaque coup, passer en revue les échecs, les prises et les menaces.
function renderRoutine() {
  const el = $('routine');
  const on = settings.routine && state.mode === 'coach' && state.phase === 'player' && game.history().length >= 2;
  el.hidden = !on;
  if (!on) return;
  const moves = game.moves({ verbose: true });
  const checks = moves.filter((m) => /[+#]/.test(m.san)).length;
  const takes = moves.filter((m) => m.captured).length;
  el.textContent = t`Avant de jouer : ${plural(checks, t`échec possible`, t`échecs possibles`)}, ${plural(takes, t`prise possible`, t`prises possibles`)}. Et que menace ton adversaire ?`;
}

function render() {
  checkSound();
  renderSettings();
  renderRoutine();
  renderBoard();
  renderMoves();
  renderTags();
  renderControls();
}

function setEval(score, sideToMove) {
  // score : du point de vue du camp au trait ; la barre est du point de vue des Blancs.
  const sign = sideToMove === 'w' ? 1 : -1;
  const cp = scoreToCp(score) * sign;
  $('evalfill').style.height = `${Math.max(3, Math.min(97, winPct(cp)))}%`;
  let text;
  if (score.mate != null) text = `M${Math.abs(score.mate)}`;
  else {
    text = Math.abs(score.cp / 100).toFixed(1);
    text = text.replace('.', grammar.decimal);   // virgule décimale en français
  }
  $('evaltext').textContent = text;
  state.evalNow = sideToMove === state.player ? score : negate(score);
  renderEvalCard();
}

// Carte « Ta position », toujours au même endroit (en bas de la colonne) : l'évaluation de ton point
// de vue, en mots et en pions. Après ton coup, elle montre aussi d'où tu viens (avant → après).
function renderEvalCard() {
  const now = state.evalNow;
  if (!now) return;
  const prev = state.evalPrev;
  const fmt = (sc) => (sc.mate != null ? `M${Math.abs(sc.mate)}` : fmtScore(sc).replace('-', '−'));
  const pct = (sc) => Math.max(2, Math.min(98, winPct(scoreToCp(sc))));
  const [word, tone] = evalWord(now);
  $('ecWord').textContent = word;
  $('ecWord').className = tone;
  $('ecValues').innerHTML = (prev ? `<span>${fmt(prev)}</span><i>→</i>` : '') + `<b>${fmt(now)}</b>`;
  const b = pct(now);
  const a = prev ? pct(prev) : b;
  $('ecSeg').style.left = `${Math.min(a, b)}%`;
  $('ecSeg').style.width = `${Math.abs(a - b)}%`;
  $('ecFrom').hidden = !prev;
  $('ecFrom').style.left = `${a}%`;
  $('ecTo').style.left = `${b}%`;
  $('evalCard').dataset.cls = prev ? state.evalCls || '' : '';
  $('evalCard').title = t`Évaluation de ton point de vue, en pions. Chances de gain : ${Math.round(b)} %.`;
}

function setActions(actions) {
  const box = $('coachActions');
  box.replaceChildren();
  for (const a of actions) {
    const b = document.createElement('button');
    b.textContent = a.label;
    if (a.primary) b.className = 'primary';
    b.onclick = a.onClick;
    box.appendChild(b);
  }
}

function setCoach(cls, html, actions = [], { silent = false, label = null } = {}) {
  stopDemo();
  if (settings.voice && !silent) {
    const spoken = label || (['inaccuracy', 'mistake', 'blunder'].includes(cls) ? classLabel(cls) : '');
    speak((spoken ? spoken + '. ' : '') + htmlToSpeech(html));
  } else {
    stopSpeaking();
  }
  const card = $('coach');
  card.className = 'card coach ' + (cls || '');
  $('coachBadge').textContent = label || classLabel(cls) || '';
  $('coachMsg').innerHTML = html;
  setActions(actions);
}

// ---------- Démonstration d'une suite de coups sur l'échiquier ----------

function stopDemo() {
  state.demoToken++;
  $('demo').hidden = true;
  if (!state.preview) return;
  state.preview = null;
  renderBoard();
}

async function runDemo(demo) {
  stopDemo();
  const token = state.demoToken;
  const alive = () => token === state.demoToken;
  const box = $('demo');
  const show = (n, done) => {
    const line = playLine(demo.fen, demo.moves, n);
    const next = !done && demo.moves[n];
    const arrows = [];
    if (next) {
      const mine = line.chess.turn() === demo.player;
      const color = mine ? (demo.kind === 'bad' && n === 0 ? 'red' : 'green') : 'blue';
      arrows.push({ from: next.slice(0, 2), to: next.slice(2, 4), color });
    }
    state.preview = { chess: line.chess, arrows };
    // Débutant : les coups se voient sur l'échiquier ; la notation n'est pas écrite.
    const plain = state.mode === 'coach' && settings.explain === 'simple';
    box.innerHTML = `<p class="line"><span>${demo.title}</span>${plain ? '' : ` ${line.text}`}</p>`
      + (done ? `<p>${demo.summary}</p>` : '');
    const back = document.createElement('button');
    back.textContent = t`Retour à la partie`;
    back.onclick = stopDemo;
    box.appendChild(back);
    box.hidden = false;
    renderBoard();
  };
  if (settings.voice) speak(demo.intro);
  show(0, false);
  await sleep(1300);
  for (let i = 1; i <= demo.moves.length; i++) {
    if (!alive()) return;
    show(i, i === demo.moves.length);
    await sleep(1300);
  }
  if (alive() && settings.voice) speak(htmlToSpeech(`<p>${demo.summary}</p>`));
}

// Les rappels de principe ne s'adressent qu'à ceux qui apprennent (voir teaches dans coach.js).
const learner = () => teaches(settings.elo);

// Sous le seuil choisi, le coach reste bref (voir brief dans coach.js).
const soften = (verdict) => brief2(verdict, settings.detail);

function revealBest(verdict) {
  if (!verdict.bestUci) return;
  const best = { from: verdict.bestUci.slice(0, 2), to: verdict.bestUci.slice(2, 4), color: 'green' };
  state.arrows = [...state.arrows.filter((a) => a.color !== 'green'), best];
  state.mark = best.to;
}

function verdictActions(verdict, review) {
  const actions = [];
  if (review) {
    actions.push({ label: t`Reprendre mon coup`, primary: true, onClick: () => undo(true) });
    actions.push({ label: t`Continuer`, onClick: review });
  }
  // Le meilleur coup et les suites ne sont donnés que sur demande : chercher d'abord, c'est mieux retenir.
  if (verdict.htmlFull && !verdict.revealed) {
    actions.push({ label: verdict.quiet ? t`Voir le détail` : t`Voir la réponse`, onClick: () => revealAnswer(verdict, review) });
  }
  return actions;
}

// Explication complète d'un coup, à la demande. La flèche du meilleur coup n'est tracée que si
// la position est encore celle d'après ce coup.
function revealAnswer(verdict, review) {
  verdict.revealed = true;
  // Le déroulement de la partie remplace les boutons à la reprise : on relit donc l'état au moment du clic.
  const paused = state.phase === 'review' ? review : null;
  const ask = state.ask;
  setCoach(verdict.cls, verdict.htmlFull, verdictActions(verdict, paused), { label: verdict.label });
  if (ask) askThreat(ask);   // le message vient d'être remplacé : la question en cours est reposée
  if (state.lastMove && state.lastMove.verdict === verdict && game.history().length - 1 === state.lastMove.ply) revealBest(verdict);
  renderBoard();
}

function addCoachNote(html) {
  if (settings.voice) speakAfter(htmlToSpeech(html));
  $('coachMsg').insertAdjacentHTML('beforeend', `<p class="note">${html}</p>`);
}

// ---------- Déroulement de la partie ----------

function abortAsync() {
  state.gen++;
  if (state.oppJob) state.oppJob.cancel();
  if (state.pre) state.pre.job.cancel();
  state.oppJob = null;
  state.pre = null;
  if (state.reviewResolve) state.reviewResolve('abort');
  state.reviewResolve = null;
  clearSelection();
  state.arrows = [];
  state.mark = null;
  state.expectedCp = null;
  state.evalPrev = null;
  state.ask = null;
  state.retry = null;
  const skip = $('askSkip');
  if (skip) skip.remove();
}

function clearSelection() {
  state.selected = null;
  state.targets = [];
  state.drag = null;
  state.hintSquare = null;
  state.hintStep = 0;
}

function proceed() {
  save();
  if (game.isGameOver()) return finish();
  if (game.turn() === state.player) startPlayerTurn();
  else opponentTurn();
}

function finish() {
  if (state.mode === 'endgame') return endgameEnd(game.isCheckmate() && game.turn() !== state.player);
  state.phase = 'over';
  render();
  let msg;
  if (game.isCheckmate()) {
    msg = game.turn() === state.player
      ? t`Échec et mat. Chaque partie perdue apprend quelque chose : tu peux reculer pour chercher mieux, ou lancer une nouvelle partie.`
      : t`Échec et mat ! Bravo, tu as gagné la partie.`;
  } else if (game.isStalemate()) msg = t`Pat : la partie est nulle.`;
  else if (game.isThreefoldRepetition()) msg = t`Nulle par triple répétition de la position.`;
  else if (game.isInsufficientMaterial()) msg = t`Nulle : il ne reste pas assez de matériel pour mater.`;
  else msg = t`Nulle par la règle des 50 coups.`;
  addCoachNote(`<b>${msg}</b>`);
  if (state.mode === 'coach') {
    gameSummary(!game.isCheckmate() ? 'draw' : game.turn() === state.player ? 'loss' : 'win');
    sessionEvent('game');
  }
}

// Quitte la partie du mode coach (elle reste disponible à l'accueil) pour aller s'exercer.
function trainOn(mode, choice = {}) {
  abortAsync();
  stopDemo();
  stopSpeaking();
  if (state.mode === 'coach') state.stash = gameSnap();
  launch(mode, choice);
}

// Un chiffre après la virgule, à la française (2,4) ou à l'anglaise (2.4).
const num1 = (x) => x.toFixed(1).replace('.', grammar.decimal);

// Oublis de vérification : ce que la routine « échecs, prises, menaces » sert à éviter.
const CHECK_THEMES = ['hanging', 'missed', 'mate'];

// L'aide du coach suit les progrès : elle s'allège après trois parties sans oubli, et revient si les
// oublis reviennent. Renvoie la phrase qui l'annonce, ou '' si rien ne change.
function adjustHelp(way) {
  const head = way === 'less' ? t`Trois parties de suite sans laisser de pièce en prise.`
    : t`Plusieurs pièces laissées en prise dans tes dernières parties.`;
  let text = '';
  if (way === 'less') {
    if (settings.routine) {
      settings.routine = false;
      text = t`Tu as pris l'habitude de vérifier avant de jouer : je n'affiche plus le rappel. Garde le réflexe !`;
    } else if (settings.threatHelp === 'warn') {
      settings.threatHelp = 'ask';
      text = t`Je ne te montre plus les pièces attaquées : je te les fais chercher.`;
    } else if (settings.threatHelp === 'ask') {
      settings.threatHelp = 'serious';
      text = t`Je ne te questionnerai plus que sur les menaces graves.`;
    }
  } else if (settings.threatHelp === 'serious') {
    settings.threatHelp = 'ask';
    text = t`Je vais te faire chercher les pièces attaquées avant chaque coup, le temps de reprendre l'habitude.`;
  } else if (settings.threatHelp === 'ask') {
    settings.threatHelp = 'warn';
    text = t`Je vais t'avertir de chaque pièce attaquée, le temps de reprendre l'habitude.`;
  } else if (settings.threatHelp === 'warn' && !settings.routine) {
    settings.routine = true;
    text = t`Je remets le rappel avant chaque coup : échecs, prises, menaces.`;
  }
  if (!text) return '';
  $('routineOn').checked = settings.routine;
  $('threatHelp').value = settings.threatHelp;
  save();
  return `${head} ${text} ${t`Tu peux changer ce réglage avec la roue dentée.`}`;
}

// Bilan de fin de partie : le compte des coups, le moment clé, un seul thème à travailler, et les
// progrès par rapport aux parties précédentes.
function gameSummary(result) {
  const white = state.player === 'w';
  const isMine = (cls, i) => cls && (i % 2 === 0) === white;
  const mine = state.notes.filter(isMine);
  if (mine.length < 5) return;
  // Précision : seulement si la perte de chaque coup jugé est connue (pas une partie sauvegardée avant ce suivi).
  const losses = state.notes.map((cls, i) => (isMine(cls, i) ? state.losses[i] : undefined)).filter((x) => typeof x === 'number');
  const accuracy = losses.length === mine.length ? Math.round(gameAccuracy(losses)) : null;
  const count = (cls) => mine.filter((x) => x === cls).length;
  const parts = [plural(mine.length, t`coup joué`, t`coups joués`), plural(count('best'), t`meilleur coup`, t`meilleurs coups`),
    plural(count('inaccuracy'), t`imprécision`, t`imprécisions`), plural(count('mistake'), t`erreur`, t`erreurs`), plural(count('blunder'), t`gaffe`, t`gaffes`)];
  // Bilan court et encourageant (débutants, enfants) : ni note ni compte d'erreurs. Le moment clé et le thème
  // restent proposés par les boutons ; le texte ne retient que ce qui a bien marché et une piste pour la suite.
  const cheer = !settings.stats;
  const goodMoves = count('best') + count('good');
  const head = result === 'win' ? t`Quelle belle victoire !` : result === 'draw' ? t`Belle partie !` : t`Bravo d'avoir joué jusqu'au bout !`;
  const goodLine = goodMoves >= 3 ? t`Tu as joué <b>${goodMoves}</b> bons coups.` : '';
  let html = cheer ? `<p class="note">${head}${goodLine ? ` ${goodLine}` : ''}</p>`
    : `<p class="note">${t`<b>Bilan de la partie</b> : ${parts.join(t`, `)}.`}</p>`;
  if (!cheer && accuracy != null) html += `<p class="note">${t`Précision de tes coups : <b>${accuracy} sur 100</b>. À 100, tu joues à chaque fois le meilleur coup.`}</p>`;
  const errors = state.gameErrors.filter((e) => e.ply < game.history().length);
  // Un seul moment clé : l'erreur qui a coûté le plus cher. Une longue liste ne se retient pas.
  const key = [...errors].sort((a, b) => (b.loss || 0) - (a.loss || 0) || a.ply - b.ply)[0];
  if (key && !cheer) {
    const move = `${Math.floor(key.ply / 2) + 1}${key.ply % 2 ? '...' : '.'} ${frSan(key.san)}`;
    html += `<p class="note">${t`Le moment clé : <b>${move}</b> (${lower(classLabel(key.cls))}). C'est la position à retravailler en premier.`}</p>`;
  }
  const weak = weakestTheme(errors.map((e) => e.theme));
  if (weak) html += `<p class="note">${cheer ? t`Pour progresser encore : <b>${weak.name}</b>. ${weak.tip}` : t`À travailler : <b>${weak.name}</b>. ${weak.tip}`}</p>`;
  // Jusqu'ici, le texte sert à la voix : à l'écran, ces chiffres sont montrés par le tableau (summaryCard).
  // La suite (félicitations, progrès, réglages ajustés) s'affiche telle quelle sous le tableau.
  const cut = html.length;
  if (!weak && !count('mistake') && !count('blunder')) html += `<p class="note">${t`Aucune erreur sérieuse : belle partie !`}</p>`;
  // Bons réflexes relevés par le coach pendant la partie (pièce mise à l'abri, menace parée, prise gratuite vue),
  // gardés sur l'appareil avec la partie pour montrer les progrès d'une partie à l'autre.
  const counted = state.coachMemory && state.coachMemory.habits;   // undefined : le coach ne les comptait pas
  const habits = counted || {};
  const habitTotal = Object.values(habits).reduce((a, n) => a + n, 0);
  if (habitTotal) {
    const list = [
      habits.save && plural(habits.save, t`pièce mise à l'abri`, t`pièces mises à l'abri`),
      habits.parry && plural(habits.parry, t`menace parée`, t`menaces parées`),
      habits.take && plural(habits.take, t`prise gratuite repérée`, t`prises gratuites repérées`),
    ].filter(Boolean).join(t`, `);
    const before = previousHabits();
    html += `<p class="note">${t`Bons réflexes dans cette partie : ${list}.`}${before != null && habitTotal >= before + 1 ? ` ${t`C'est plus que dans tes parties précédentes : tu progresses !`}` : ''}</p>`;
  }
  // Progrès : les pièces laissées en prise, comparées aux parties précédentes (seulement quand c'est mieux).
  if (!state.logged && mine.length >= 15) {
    state.logged = true;
    const hung = errors.filter((e) => e.theme === 'hanging').length;
    const missed = errors.filter((e) => CHECK_THEMES.includes(e.theme)).length;   // oublis de vérification
    const before = previousAverage('hanging');
    if (before != null && before >= 1 && missed === 0) {
      html += `<p class="note">${t`Aucune pièce laissée en prise dans cette partie, contre ${num1(before)} en moyenne dans tes parties précédentes : ta vérification avant chaque coup paie.`}</p>`;
    } else if (before != null && hung <= before - 1) {
      html += `<p class="note">${t`Pièces laissées en prise : ${hung} dans cette partie, contre ${num1(before)} en moyenne dans tes parties précédentes. Tu progresses.`}</p>`;
    }
    recordGame({ result, moves: mine.length, themes: errors.map((e) => e.theme), habits: counted || null });
    const way = helpStreak(missed);
    const change = way && settings.autoHelp ? adjustHelp(way) : '';
    keepAuto('threatHelp', 'routine');
    if (change) html += `<p class="note">${change}</p>`;
  }
  // La force de l'adversaire suit le résultat, pour viser des parties serrées.
  if (settings.autoLevel && !state.leveled && result !== 'draw' && game.history().length >= 20) {
    const elo = Math.max(500, Math.min(3200, settings.elo + (result === 'win' ? 100 : -100)));
    if (elo !== settings.elo) {
      state.leveled = true;
      setElo(elo);
      keepAuto('elo');
      html += `<p class="note">${result === 'win'
        ? t`Tu as gagné : ton prochain adversaire sera un peu plus fort (${eloName(elo)}).`
        : t`Ton prochain adversaire sera un peu moins fort (${eloName(elo)}), pour des parties plus serrées.`}</p>`;
    }
  }
  $('coachMsg').insertAdjacentHTML('beforeend', cheer ? cheerCard({ head, goodLine, weak, more: html.slice(cut) })
    : summaryCard({ total: mine.length, count, accuracy, key, weak, more: html.slice(cut) }));
  if (settings.voice) speakAfter(htmlToSpeech(html));
  const actions = [];
  if (key && allMistakes().some((m) => m.fen === key.fen)) {
    actions.push({ label: t`Rejouer le moment clé`, primary: true, onClick: () => trainOn('tactics', { theme: 'mine', fen: key.fen }) });
  } else if (dueMistakes().length) {
    actions.push({ label: t`Revoir mes erreurs`, primary: true, onClick: () => trainOn('tactics', { theme: 'mine' }) });
  }
  if (weak) {
    const [mode, theme] = weak.train;
    actions.push({ label: t`S'exercer : ${weak.name}`, onClick: () => trainOn(mode, theme ? { theme } : {}) });
  }
  actions.push({ label: t`Nouvelle partie`, onClick: newGame });
  setActions(actions);
}

// Le bilan court des débutants : un bravo, les bons coups joués, une seule piste pour la suite.
function cheerCard({ head, goodLine, weak, more }) {
  const star = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/></svg>';
  const good = goodLine ? `<p class="cheer-good">${star}<span>${goodLine}</span></p>` : '';
  const next = weak ? `<div class="sum-fact"><span>${t`Pour progresser encore`}</span><div><b>${weak.name}</b><small>${weak.tip}</small></div></div>` : '';
  return `<div class="summary cheer"><p class="cheer-head">${head}</p>${good}${next}${more}</div>`;
}

// Le bilan à l'écran : la précision dans un anneau, la répartition des coups par qualité, puis le moment clé
// et le thème à travailler.
function summaryCard({ total, count, accuracy, key, weak, more }) {
  const classes = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];
  const moves = plural(total, t`coup joué`, t`coups joués`);
  const ring = accuracy == null ? '' : `<svg class="sum-ring" viewBox="0 0 64 64" role="img" aria-label="${accuracy}">
    <circle cx="32" cy="32" r="27"/><circle class="fill" cx="32" cy="32" r="27" pathLength="100" stroke-dasharray="${accuracy} 100" transform="rotate(-90 32 32)"/>
    <text x="32" y="33" text-anchor="middle" dominant-baseline="middle">${accuracy}</text></svg>`;
  const top = accuracy == null ? `<div class="sum-top"><div><b>${moves}</b></div></div>`
    : `<div class="sum-top">${ring}<div><b>${t`Précision`}</b><span>${moves}</span></div></div>`;
  const bar = classes.filter((c) => count(c)).map((c) => `<i class="${c}" style="flex:${count(c)}"></i>`).join('');
  const rows = classes.map((c) => `<li class="${c}${count(c) ? '' : ' none'}"><span>${classLabel(c)}</span><b>${count(c)}</b></li>`).join('');
  let facts = '';
  if (key) {
    const move = `${Math.floor(key.ply / 2) + 1}${key.ply % 2 ? '...' : '.'} ${frSan(key.san)}`;
    facts += `<div class="sum-fact"><span>${t`Moment clé`}</span><div><b>${move}</b> <em class="${key.cls}">${classLabel(key.cls)}</em></div></div>`;
  }
  if (weak) facts += `<div class="sum-fact"><span>${t`À travailler`}</span><div><b>${weak.name}</b><small>${weak.tip}</small></div></div>`;
  return `<div class="summary"><h3>${t`Bilan de la partie`}</h3>${top}<div class="sum-bar">${bar}</div><ul class="sum-counts">${rows}</ul>${facts}${more}</div>`;
}

function startPlayerTurn() {
  if (state.mode === 'endgame' && state.eg.item.goal === 'promote'
    && game.board().flat().some((p) => p && p.type === 'q' && p.color === state.player)) {
    return endgameEnd(true);
  }
  state.phase = 'player';
  clearSelection();
  render();
  const gen = state.gen;
  const expected = state.expectedCp;
  const side = game.turn();
  let holder = null;
  const turn = { threatRes: null, announced: undefined, occasion: false };
  state.turn = turn;
  // Le coach cherche d'abord si l'adversaire menace quelque chose : selon le réglage, il avertit ou pose la question.
  // Sans aide sur les menaces, la recherche sert quand même au verdict (« demande-toi ce que menace l'adversaire »).
  const help = settings.threatHelp;
  if (state.mode === 'coach' && !game.inCheck() && game.history().length >= 2) {
    const fen = game.fen();
    const nullFen = nullMoveFen(fen);
    const hist = game.history({ verbose: true });
    const last = hist[hist.length - 1];
    const ref = hist.length >= 2 ? hist[hist.length - 2].before : null;   // position de ton tour précédent
    coach.search({ position: `fen ${nullFen}`, go: `depth ${THREAT_DEPTH}` }).promise.then((res) => {
      if (!res || gen !== state.gen || state.pre !== holder || state.phase !== 'player') return;
      turn.threatRes = res;
      if (help === 'off') return;
      // Une menace sérieuse (mat, grosse perte) d'abord ; sinon, pour les débutants, toute pièce attaquée.
      const threat = findThreat2(nullFen, res) || (help === 'warn' || help === 'ask' ? attackNotice(fen, last, ref, res) : null);
      turn.announced = threat || null;
      if (!threat) return;
      if (help === 'warn') warnThreat(threat);
      else askThreat(threat);
    });
  }
  // Finales de pions et positions à très peu de pièces : tout se joue à un temps près, et la recherche
  // y est rapide. Le coach regarde donc plus loin, pour ne pas féliciter un coup qui laisse filer le gain.
  const job = coach.search({
    position: positionCmd(),
    go: `depth ${PRE_DEPTH + extraDepth(game.fen())}`,
    // Trois lignes en mode coach : le coach v2 s'en sert (seul bon coup, perte qui tient dans toutes les défenses).
    options: state.mode === 'coach' ? { MultiPV: COACH_LINES } : {},
    onInfo: (info) => { if (gen === state.gen) setEval(info.score, side); },
  });
  holder = { job, complete: false };
  state.pre = holder;
  job.promise.then((res) => {
    if (!res || gen !== state.gen || state.pre !== holder || state.phase !== 'player') return;
    holder.complete = true;
    // L'adversaire vient-il de se tromper ?
    if (state.mode === 'coach' && expected != null && res.score && winPct(scoreToCp(res.score)) - winPct(expected) >= 15) {
      turn.occasion = true;
      addCoachNote(opportunityNote2(game.fen(), res.best, res.score));
    }
  });
}

async function opponentTurn(job) {
  const gen = state.gen;
  state.phase = 'thinking';
  render();
  if (!job) job = startOpponentSearch();
  const [res] = await Promise.all([job.promise, sleep(400)]);
  if (gen !== state.gen || !res) return;
  state.oppJob = null;
  state.arrows = state.arrows.filter((a) => a.color === 'green'); // la menace n'est plus d'actualité
  // Aux bas niveaux, l'adversaire est parfois distrait, comme un vrai débutant (js/opponent.js).
  // Aux plus bas niveaux, il tente parfois un mat rapide en ouverture (le coup du berger) : à l'élève de le parer.
  const cheese = state.mode === 'coach' ? cheeseMove(game, state.cheese) : null;
  const slip = !cheese && state.mode !== 'endgame' ? humanMove(game, settings.elo) : null;
  game.move(cheese ? cheese.san : slip ? slip.san : uciToMove(res.best));
  proceed();
}

function startOpponentSearch() {
  // En finale, l'adversaire défend toujours au mieux.
  const { options, go } = state.mode === 'endgame'
    ? { options: { UCI_LimitStrength: false, 'Skill Level': 20 }, go: 'movetime 300' }
    : opponentParams(settings.elo);
  const job = opponent.search({ position: positionCmd(), go, options });
  state.oppJob = job;
  return job;
}

async function playerMove(moveSpec) {
  const gen = state.gen;
  const pre = state.pre;
  const turn = state.turn;
  const fenBefore = game.fen();
  const retry = state.retry && state.retry.fen === fenBefore ? state.retry : null;   // coup repris après une erreur
  state.retry = null;
  const prev = game.history({ verbose: true }).pop() || null; // dernier coup adverse
  const move = game.move(moveSpec);
  const ply = game.history().length - 1;
  state.redo = [];
  state.phase = 'thinking';
  clearSelection();
  state.arrows = [];
  state.mark = null;
  state.expectedCp = null;
  state.evalPrev = null;
  save();
  render();

  const over = game.isGameOver();
  const oppJob = over ? null : startOpponentSearch();
  const posAfter = positionCmd();

  // Verdict du coach
  let verdict = null;
  const preRes = pre ? await pre.job.finish(MIN_PRE_DEPTH) : null;
  if (gen !== state.gen) return;
  if (preRes && preRes.score && !game.isCheckmate()) {
    const uci = move.from + move.to + (move.promotion || '');
    let post = null;
    if (uci !== preRes.best && !over) {
      const side = game.turn();
      post = await coach.search({
        position: posAfter,
        go: `depth ${Math.max(10, preRes.depth - 1)}`,
        options: state.mode === 'coach' ? { MultiPV: COACH_LINES } : {},
        onInfo: (info) => { if (gen === state.gen) setEval(info.score, side); },
      }).promise;
      if (gen !== state.gen) return;
    }
    if (uci === preRes.best || post || over) {
      const drawReason = !over ? null : game.isStalemate() ? 'stalemate' : game.isThreefoldRepetition() ? 'repetition'
        : game.isInsufficientMaterial() ? 'material' : 'fifty';
      const args = { fenBefore, move, pre: preRes, post, drawnAfter: over, drawReason, maxLine: settings.maxLine, prev, encourage: settings.encourage, dogma: learner() };
      verdict = soften(judge2(args, {
        threatRes: turn.threatRes, announced: turn.announced, occasion: turn.occasion, help: settings.threatHelp,
        memory: state.coachMemory, explain: settings.explain, focus: (weakestTheme() || {}).id || null,
      }));
    }
  }
  // Après une erreur, tu as repris ton coup et trouvé mieux : c'est l'effort de recherche qu'on salue.
  if (retry && verdict && (verdict.cls === 'best' || verdict.cls === 'good')) {
    const found = retry.hints ? t`Bravo, tu as trouvé un meilleur coup !` : t`Tu as trouvé mieux en cherchant par toi-même : c'est comme ça qu'on retient.`;
    verdict = { ...verdict, html: `<p>${found}</p>${verdict.html}` };
  }

  state.lastMove = { fenBefore, san: move.san, ply, verdict, pv: preRes ? preRes.pv : null };
  // Un coup joué ici remplace ceux qui avaient été repris : leurs erreurs ne comptent plus. (Reculer les garde,
  // pour qu'« avancer » les retrouve ; le bilan ne lit que celles des coups encore sur l'échiquier.)
  state.gameErrors = state.gameErrors.filter((e) => e.ply < ply);
  if (verdict) {
    state.verdict = verdict;
    state.notes[ply] = verdict.cls;
    state.losses[ply] = Math.max(0, verdict.loss || 0);
    // Erreur ou gaffe : elle compte pour le bilan de la partie et reviendra en exercice (sauf si tout était déjà perdu).
    if (state.mode === 'coach' && (verdict.cls === 'mistake' || verdict.cls === 'blunder') && verdict.bestUci
      && winPct(scoreToCp(preRes.score)) >= 15) {
      state.gameErrors.push({ ply, san: move.san, cls: verdict.cls, theme: verdict.theme, fen: fenBefore, loss: verdict.loss });
      recordMistake({ fen: fenBefore, played: move.san, best: verdict.bestUci, pv: preRes.pv, cp: scoreToCp(preRes.score), theme: verdict.theme, cls: verdict.cls });
    }
    state.expectedCp = scoreToCp(verdict.playedScore);
    // Carte « Ta position » : avant ton coup → après (rien à comparer si c'était le meilleur coup).
    state.evalPrev = verdict.cls === 'best' ? null : preRes.score;
    state.evalCls = verdict.cls;
    state.evalNow = verdict.playedScore;
    renderEvalCard();
    const bad = !verdict.quiet && (verdict.cls === 'mistake' || verdict.cls === 'blunder');
    const shown = verdict.shownCls || verdict.cls;
    // Montre les coups dont parle le coach : flèche rouge pour la réponse adverse à craindre,
    // flèche verte et case encadrée pour le meilleur coup (sauf s'il est gardé secret).
    const threat = verdict.threatUci;
    state.arrows = threat ? [{ from: threat.slice(0, 2), to: threat.slice(2, 4), color: 'red' }] : [];
    if (verdict.showBest) revealBest(verdict);
    renderBoard();
    if (bad && settings.pause && !over) {
      state.phase = 'review';
      render();
      const choice = await new Promise((resolve) => {
        state.reviewResolve = resolve;
        setCoach(shown, verdict.html, verdictActions(verdict, () => resolve('continue')), { label: verdict.label });
      });
      if (choice !== 'continue' || gen !== state.gen) return;
      state.reviewResolve = null;
      stopDemo();
      setActions(verdictActions(verdict, null));
    } else if (state.mode === 'endgame' && (verdict.cls === 'best' || verdict.cls === 'good')) {
      const mate = verdict.playedScore && verdict.playedScore.mate;
      const left = !(mate > 0) ? t`Bon coup.`
        : mate > 1 ? t`Bon coup. Il reste un mat en ${mate} coups.` : t`Bon coup. Il reste un mat en ${mate} coup.`;
      setCoach('good', `<p>${left}</p>`, [], { silent: true });
    } else {
      setCoach(shown, verdict.html, verdictActions(verdict, null), { label: verdict.quiet ? null : verdict.label });
    }
    save();
  } else if (!game.isCheckmate()) {
    setCoach('', t`<p>Coup joué.</p>`, [], { silent: true });
  } else {
    setCoach('best', t`<p>Joli mat !</p>`);
  }

  if (over) return finish();
  opponentTurn(oppJob);
}

// retry : true quand le coup est repris depuis le verdict d'une erreur (le coach invite alors à chercher seul).
function undo(retry) {
  if (!engineMode()) return;
  const minMoves = state.player === 'w' ? 1 : 2;
  if (game.history().length < minMoves) return;
  const search = retry === true && !!(state.verdict && state.verdict.bestUci);
  abortAsync();
  const group = [];
  const pop = () => {
    const m = game.undo();
    group.unshift({ san: m.san, note: state.notes[game.history().length], loss: state.losses[game.history().length] });
  };
  pop();
  if (game.turn() !== state.player) pop();
  state.redo.push(group);
  state.notes.length = Math.min(state.notes.length, game.history().length);
  state.losses.length = Math.min(state.losses.length, game.history().length);
  if (search) {
    state.retry = { fen: game.fen(), hints: 0 };
    setCoach('', t`<p>Bonne idée de reprendre ton coup. Cherche d'abord par toi-même : quel coup évite le problème ? Je te donne un indice quand tu veux.</p>`,
      [{ label: t`Un indice`, onClick: hint }]);
  } else {
    setCoach('', t`<p>Coup repris. Prends ton temps et cherche un meilleur coup.</p>`);
  }
  proceed();
}

function redo() {
  if (!engineMode()) return;
  const group = state.redo.pop();
  if (!group) return;
  abortAsync();
  for (const m of group) {
    game.move(m.san);
    if (m.note) state.notes[game.history().length - 1] = m.note;
    if (m.loss != null) state.losses[game.history().length - 1] = m.loss;
  }
  setCoach('', t`<p>Coup rétabli.</p>`, [], { silent: true });
  proceed();
}

function newGame() {
  abortAsync();
  state.gameErrors = [];
  state.leveled = false;
  state.logged = false;
  state.coachMemory = {};
  setPosition(null, settings.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : settings.color);
  state.cheese = pickCheese(settings.elo, state.player === 'w' ? 'b' : 'w');
  coach.newGame();
  opponent.newGame();
  $('evalbar').classList.toggle('flipped', flipped());
  setEval({ cp: 20 }, 'w');
  setCoach('', state.player === 'w'
    ? t`<p>Nouvelle partie ! Tu joues les Blancs. Je commente tes coups et je te préviens quand il y avait mieux.</p>`
    : t`<p>Nouvelle partie ! Tu joues les Noirs. Je commente tes coups et je te préviens quand il y avait mieux.</p>`);
  proceed();
}

// Indice : toujours calculé sur l'appareil (coup du moteur et règles du coach), sans appel à l'IA.
// Immédiat, hors ligne, et dans les mêmes mots que les commentaires du coach.
function hint() {
  if (state.mode === 'opening') { openingHelp(false); return; }
  if (state.mode === 'tactics') { tacticHelp(false); return; }
  if (state.mode === 'traps') { trapHelp(false); return; }
  if (state.mode === 'lesson') { lessonHelp(false); return; }
  if (state.ask) { resolveAsk(false); return; }
  if (state.phase !== 'player' || !state.pre) return;
  const job = state.pre.job;
  const best = (job.result && job.result.best) || (job.info && job.info.pv[0]);
  if (!best) {
    addCoachNote(t`Je réfléchis encore, redemande-moi dans une seconde.`);
    return;
  }
  const h = hintFor2(game.fen(), best, game.history({ verbose: true }).pop() || null,
    (job.result && job.result.pv) || (job.info && job.info.pv) || null,
    (job.result && job.result.score) || (job.info && job.info.score) || null,
    state.turn.threatRes, state.mode === 'coach' ? settings.explain : 'full');
  if (!h) return;
  if (state.retry) state.retry.hints++;
  state.hintStep++;
  if (state.hintStep === 1) {
    state.hintSquare = h.from;
    setCoach('', h.first + t`<p class="eval">Clique encore sur Indice pour voir le coup.</p>`);
  } else {
    state.arrows = [{ from: h.from, to: h.to, color: 'blue' }];
    state.mark = h.to;
    setCoach('', h.second);
  }
  renderBoard();
}

// ---------- Mode Ouvertures ----------

const OP_KEY = storeKey('echecs-ouvertures');
const opProgress = (() => {
  try { return JSON.parse(localStorage.getItem(OP_KEY)) || {}; } catch { return {}; }
})();

function lineProgress(opening, index) {
  const o = opProgress[opening.id] || (opProgress[opening.id] = {});
  return o[index] || (o[index] = { status: 'new', streak: 0 });
}

function saveProgress() {
  try { localStorage.setItem(OP_KEY, JSON.stringify(opProgress)); } catch { /* stockage indisponible */ }
}

const STATUS_LABEL = { new: t`À apprendre`, learning: t`En cours`, mastered: t`Maîtrisée`, review: t`À revoir` };
// Une variante maîtrisée redevient « à revoir » quand sa date de révision est passée.
const lineStatus = (p) => (p.status === 'mastered' && isDue(p) ? 'review' : p.status);

function renderOpeningPanel() {
  const op = state.op;
  $('stageLearn').classList.toggle('active', op.stage === 'learn');
  $('stagePractice').classList.toggle('active', op.stage === 'practice');
  const list = $('lineList');
  list.replaceChildren();
  op.opening.lines.forEach((line, i) => {
    const p = lineProgress(op.opening, i);
    const b = document.createElement('button');
    b.className = 'line-item' + (op.stage === 'learn' && op.line === i ? ' current' : '');
    b.innerHTML = `<span>${line.name}</span><span class="status ${lineStatus(p)}">${STATUS_LABEL[lineStatus(p)]}</span>`;
    b.title = t`Apprendre cette variante`;
    b.onclick = () => { op.stage = 'learn'; startOpening(i); };
    list.appendChild(b);
  });
}

// ---------- Changement de mode ----------

const PANELS = { opening: 'openingPanel', tactics: 'tacticsPanel', traps: 'trapsPanel', endgame: 'endgamePanel', lesson: 'lessonPanel' };

function applyMode(mode) {
  state.mode = mode;
  document.body.classList.toggle('exercise', mode !== 'coach');
  $('modeTitle').textContent = MODES.find((m) => m.id === mode).name;
  for (const [m, id] of Object.entries(PANELS)) $(id).hidden = m !== mode;
}

function restoreCoach() {
  const stash = state.stash;
  state.stash = null;
  setPosition(null, stash.player);
  try { for (const san of stash.moves) game.move(san); } catch { game.reset(); }
  state.notes = stash.notes;
  state.losses = Array.isArray(stash.losses) ? stash.losses : [];
  state.gameErrors = Array.isArray(stash.errors) ? stash.errors : [];
  state.leveled = game.isGameOver();   // une partie déjà finie ne compte pas deux fois
  state.logged = state.leveled;
  setCoach('', t`<p>On reprend la partie où tu l'avais laissée.</p>`);
  proceed();
}

// Poursuit la position de l'ouverture comme une partie normale contre le coach.
function continueWithCoach() {
  abortAsync();
  state.stash = null;
  state.notes = [];
  state.losses = [];
  state.redo = [];
  state.gameErrors = [];
  state.leveled = false;
  state.logged = false;
  applyMode('coach');
  coach.newGame();
  opponent.newGame();
  setCoach('', t`<p>À toi de jouer la suite. Je reprends mon rôle de coach.</p>`);
  proceed();
}

// Lance une variante. forced : index de la variante à apprendre (sinon la prochaine à apprendre).
function startOpening(forced = null) {
  abortAsync();
  const op = state.op;
  const o = op.opening;
  setPosition(null, o.color);
  op.errors = 0;
  op.tries = 0;
  if (op.stage === 'learn') {
    if (forced != null) op.line = forced;
    else {
      const next = o.lines.findIndex((_, i) => lineProgress(o, i).status === 'new');
      op.line = next >= 0 ? next : (op.line == null ? 0 : op.line);
    }
    op.prefix = `<p>${t`<b>${o.name}</b>. ${o.intro}`}</p><p class="eval">${t`Variante : ${o.lines[op.line].name}. Suis la flèche, je t'explique chaque coup.`}</p>`;
  } else {
    op.line = null;
    op.prefix = t`<p><b>${o.name}</b> : à toi de retrouver les coups. Je choisis les réponses adverses parmi les variantes.</p>`;
    setCoach('', op.prefix);
    op.prefix = '';
  }
  renderOpeningPanel();
  openingStep();
}

function expectedMove() {
  const op = state.op;
  const path = game.history();
  const san = [...nextMoves(op.opening, path, op.line).keys()][0];
  if (!san) return null;
  const m = new Chess(game.fen()).move(san);
  return { san, from: m.from, to: m.to, idea: ideaFor(op.opening, [...path, san]) };
}

async function openingStep() {
  const gen = state.gen;
  const op = state.op;
  const o = op.opening;
  const path = game.history();
  clearSelection();
  state.arrows = [];
  state.mark = null;

  if (game.turn() === state.player) {
    const exp = expectedMove();
    if (!exp) return openingEnd();
    state.phase = 'player';
    if (op.stage === 'learn') {
      state.arrows = [{ from: exp.from, to: exp.to, color: 'blue' }];
      setCoach('', `${op.prefix}<p>${t`Joue <b>${frSan(exp.san)}</b>.`} ${exp.idea}</p>`);
      op.prefix = '';
    }
    render();
    return;
  }

  // Réponse de l'adversaire, tirée du répertoire
  const options = nextMoves(o, path, op.line);
  if (!options.size) return openingEnd();
  let pool = [];
  for (const [san, lines] of options) {
    // Les variantes pas encore maîtrisées reviennent plus souvent.
    const weight = lines.reduce((sum, i) => sum + ({ mastered: 1, review: 4 }[lineStatus(lineProgress(o, i))] || 3), 0);
    pool = pool.concat(Array(weight).fill(san));
  }
  const san = pool[Math.floor(Math.random() * pool.length)];
  state.phase = 'thinking';
  render();
  await sleep(op.stage === 'learn' ? 1500 : 700);
  if (gen !== state.gen) return;
  game.move(san);
  const comment = ideaFor(o, game.history());
  if (comment) {
    const text = t`${frSan(san)} : ${comment}`;
    if (op.stage === 'learn') op.prefix = `<p class="eval">${text}</p>`;
    else addCoachNote(text);
  }
  openingStep();
}

function openingMove(spec) {
  const op = state.op;
  const exp = expectedMove();
  if (!exp) return;
  const played = game.move(spec);
  if (played.san === exp.san) {
    op.tries = 0;
    state.phase = 'thinking';
    if (op.stage === 'practice') setCoach('good', `<p>${t`Exact !`} ${exp.idea}</p>`);
    openingStep();
    return;
  }
  // Mauvais coup : on le reprend et on aide, un cran à la fois.
  game.undo();
  openingHelp(true);
}

// Aide graduée : d'abord l'idée, puis le coup. wrong : après un coup erroné (sinon : bouton Indice).
function openingHelp(wrong) {
  const op = state.op;
  if (state.phase !== 'player' && !wrong) return;
  const exp = expectedMove();
  if (!exp) return;
  state.phase = 'player';
  clearSelection();
  if (op.stage === 'learn') {
    state.arrows = [{ from: exp.from, to: exp.to, color: 'blue' }];
    setCoach('', `<p>${wrong ? `${t`Ce n'est pas le coup de cette ouverture.`} ` : ''}${t`Joue <b>${frSan(exp.san)}</b>.`} ${exp.idea}</p>`);
  } else {
    op.errors++;
    op.tries++;
    if (op.tries === 1) {
      setCoach('ok', `<p>${wrong ? `${t`Pas tout à fait.`} ` : ''}${t`Un indice : ${exp.idea}`}</p>`);
      $('coachBadge').textContent = '';
    } else {
      state.arrows = [{ from: exp.from, to: exp.to, color: 'blue' }];
      setCoach('', `<p>${t`Le coup est <b>${frSan(exp.san)}</b>.`} ${exp.idea}</p>`);
    }
  }
  render();
}

function openingEnd() {
  const op = state.op;
  const o = op.opening;
  state.phase = 'over';
  const done = matchingLines(o, game.history()).find(({ line }) => line.sans.length === game.history().length);
  const index = done ? done.index : op.line;
  const p = lineProgress(o, index);
  const name = o.lines[index].name;
  const actions = [];
  let html;
  if (op.stage === 'learn') {
    if (p.status === 'new') p.status = 'learning';
    html = `<p>${t`Variante terminée : ${name}.`}</p><p>${o.plan}</p>`;
    const next = (index + 1) % o.lines.length;
    actions.push({ label: t`Variante suivante`, primary: true, onClick: () => startOpening(next) });
    actions.push({ label: t`Pratiquer`, onClick: () => { op.stage = 'practice'; startOpening(); } });
  } else {
    if (op.errors === 0) {
      p.streak++;
      p.status = p.streak >= 2 ? 'mastered' : 'learning';
      html = `<p>${t`Sans faute ! (${name})`}</p>`
        + (p.status === 'mastered' ? t`<p>Deux fois de suite sans erreur : cette variante est maîtrisée.</p>` : t`<p>Encore une fois sans erreur et elle sera maîtrisée.</p>`);
      if (p.status === 'mastered') {
        // Répétition espacée : la variante reviendra, de plus en plus tard.
        p.n = (p.n || 0) + 1;
        p.due = dueAfter(p.n);
        if (p.due) html += `<p class="eval">${t`Je te la redemanderai ${whenText(p.due)}, pour vérifier qu'elle est bien retenue.`}</p>`;
      }
    } else {
      p.n = 0;
      p.due = null;
      p.streak = 0;
      p.status = 'learning';
      html = t`<p>Variante terminée : ${name}. Bravo d'être allé au bout ! Refais-la une fois pour bien l'ancrer.</p>`;
    }
    html += `<p>${o.plan}</p>`;
    actions.push({ label: t`Encore`, primary: true, onClick: () => startOpening() });
  }
  actions.push({ label: t`Continuer contre le coach`, onClick: continueWithCoach });
  saveProgress();
  setCoach(op.stage === 'practice' && op.errors === 0 ? 'good' : '', html, actions);
  $('coachBadge').textContent = '';
  renderOpeningPanel();
  render();
  sessionEvent('opening');
}

function initOpeningControls() {
  const sel = $('openingSelect');
  sel.replaceChildren(...OPENINGS.map((o) => new Option(o.name, o.id)));
  sel.onchange = () => {
    state.op.opening = OPENINGS.find((o) => o.id === sel.value);
    state.op.line = null;
    settings.opening = sel.value;
    save();
    startOpening();
  };
  $('stageLearn').onclick = () => { state.op.stage = 'learn'; startOpening(); };
  $('stagePractice').onclick = () => { state.op.stage = 'practice'; startOpening(); };
}

function loadStore(key) {
  try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; }
}
function saveStore(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* stockage indisponible */ }
}

// Remplit une liste d'exercices cliquables avec leur état.
function renderList(id, items, current, label, onPick) {
  const list = $(id);
  list.replaceChildren();
  for (const item of items) {
    const [status, text] = label(item);
    const b = document.createElement('button');
    b.className = 'line-item' + (item === current ? ' current' : '');
    b.innerHTML = `<span>${item.name || item.title}</span><span class="status ${status}">${text}</span>`;
    b.onclick = () => onPick(item);
    list.appendChild(b);
  }
}

// ---------- Question : « que menace l'adversaire ? » ----------

function askThreat(threat) {
  state.ask = { ...threat, tries: 0 };
  clearSelection();
  addCoachNote(threat.simple
    ? t`Avant de jouer : ton adversaire attaque une de tes pièces. Clique sur la pièce visée.`
    : t`Avant de jouer : ton adversaire a une menace. Clique sur la pièce qu'il vise.`);
  const b = document.createElement('button');
  b.id = 'askSkip';
  b.textContent = t`Je ne vois pas`;
  b.onclick = () => resolveAsk(false);
  $('coachActions').appendChild(b);
  renderBoard();
}

// Avertissement direct, sans question (réglage « avertir »).
function warnThreat(threat) {
  state.arrows = [...state.arrows.filter((a) => a.color === 'green'), { from: threat.from, to: threat.to, color: 'red' }];
  addCoachNote(`${t`Attention :`} ${threat.text}`);
  renderBoard();
}

function resolveAsk(found) {
  const ask = state.ask;
  if (!ask) return;
  state.ask = null;
  const skip = $('askSkip');
  if (skip) skip.remove();
  state.arrows = [...state.arrows.filter((a) => a.color === 'green'), { from: ask.from, to: ask.to, color: 'red' }];
  addCoachNote(`${found ? `${t`Bien vu !`} ` : ''}${ask.text} ${t`À toi de jouer.`}`);
  renderBoard();
}

function askClick(sq) {
  const ask = state.ask;
  if (ask.targets.includes(sq)) return resolveAsk(true);
  ask.tries++;
  if (ask.tries >= 2) return resolveAsk(false);
  addCoachNote(t`Pas tout à fait. Cherche une de tes pièces qui est attaquée et mal défendue.`);
}

// ---------- Mode Tactiques ----------

const TAC_KEY = storeKey('echecs-tactiques');
const tacStore = loadStore(TAC_KEY);
tacStore.solved = tacStore.solved || {};
tacStore.retry = tacStore.retry || [];
tacStore.rev = tacStore.rev || {};   // répétition espacée : { n : réussites, due : prochaine révision }

const TAC_BY_THEME = {};
const TAC_BY_ID = new Map();
for (const [theme, list] of Object.entries(PUZZLES)) {
  TAC_BY_THEME[theme] = list.map((row) => {
    const [id, fen, moves, rating] = row.split(',');
    const p = { id, fen, moves: moves.split(' '), rating: +rating, theme };
    TAC_BY_ID.set(id, p);
    return p;
  });
}
const TAC_ALL = Object.values(TAC_BY_THEME).flat().sort((a, b) => a.rating - b.rating);
const tacPool = (theme) => (theme === 'mix' ? TAC_ALL : TAC_BY_THEME[theme]);

function renderTacticsPanel() {
  if (state.tac.theme === 'mine') {
    $('tacProgress').textContent = t`${dueMistakes().length} à revoir maintenant · ${allMistakes().length} en tout`;
    return;
  }
  const pool = tacPool(state.tac.theme);
  const solved = pool.filter((p) => tacStore.solved[p.id]).length;
  const retry = pool.filter((p) => tacStore.retry.includes(p.id)).length;
  const due = pool.filter((p) => isDue(tacStore.rev[p.id])).length;
  // Réussite récente : la difficulté vise environ quatre problèmes sur cinq trouvés du premier coup.
  const recent = tacStore.recent || [];
  $('tacProgress').textContent = t`${solved} résolus sur ${pool.length}` + (retry + due ? ` · ${t`${retry + due} à revoir`}` : '')
    + (recent.length >= 5 ? ` · ${t`réussite récente : ${recent.filter(Boolean).length} sur ${recent.length}`}` : '');
}

// Prochain problème : à ta mesure (voir TAC_LEVEL) ; les problèmes ratés reviennent régulièrement.
function pickPuzzle() {
  const tac = state.tac;
  const last = tac.puzzle && tac.puzzle.id;
  const pool = tacPool(tac.theme).filter((p) => p.id !== last);
  const retry = pool.filter((p) => tacStore.retry.includes(p.id))
    .sort((a, b) => tacStore.retry.indexOf(a.id) - tacStore.retry.indexOf(b.id));
  const fresh = pool.filter((p) => !tacStore.solved[p.id] && !tacStore.retry.includes(p.id));
  // Révision de la séance du jour : d'abord tout ce qui est à revoir.
  if (tac.reviewFirst) {
    const again = retry[0] || pool.filter((p) => isDue(tacStore.rev[p.id])).sort((a, b) => tacStore.rev[a.id].due - tacStore.rev[b.id].due)[0];
    if (again) return again;
  }
  if (retry.length && (!fresh.length || tac.sinceRetry >= 3)) {
    tac.sinceRetry = 0;
    return retry[0];
  }
  tac.sinceRetry++;
  // Répétition espacée : un problème déjà résolu revient quand sa date de révision est passée.
  const due = pool.filter((p) => isDue(tacStore.rev[p.id])).sort((a, b) => tacStore.rev[a.id].due - tacStore.rev[b.id].due);
  if (due.length && (!fresh.length || (tac.sinceDue || 0) >= 4)) {
    tac.sinceDue = 0;
    return due[0];
  }
  tac.sinceDue = (tac.sinceDue || 0) + 1;
  if (fresh.length) {
    // Parmi les problèmes jamais vus, les plus proches de ton niveau du moment.
    const level = tacStore.level || TAC_LEVEL.start;
    const near = [...fresh].sort((a, b) => Math.abs(a.rating - level) - Math.abs(b.rating - level));
    return near[Math.floor(Math.random() * Math.min(tac.theme === 'mix' ? 5 : 2, near.length))];
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

// Difficulté adaptée : le niveau monte un peu à chaque problème trouvé du premier coup, et redescend
// quatre fois plus vite après un échec. Il se stabilise donc là où tu réussis environ quatre fois sur cinq :
// assez facile pour ancrer les motifs, assez dur pour progresser.
const TAC_LEVEL = { start: 600, min: 500, max: 1500, up: 20, down: 80 };

// choice : choix de l'assistant ou de la séance du jour (reviewFirst : les révisions d'abord ;
// fen : commencer par cette erreur de partie).
function enterTactics(choice = {}) {
  if (!state.tac) {
    const theme = ['mix', 'mine'].includes(tacStore.theme) || THEMES[tacStore.theme] ? tacStore.theme : 'mix';
    state.tac = { theme, puzzle: null, idx: 1, errors: 0, tries: 0, sinceRetry: 0, token: 0 };
    $('tacTheme').value = theme;
  }
  state.tac.reviewFirst = !!choice.reviewFirst;
  const first = choice.fen && state.tac.theme === 'mine' ? allMistakes().find((m) => m.fen === choice.fen) : null;
  if (first) startMistake(first);
  else startTactic();
}

async function startTactic(puzzle) {
  if (state.tac.theme === 'mine') return startMistake();
  abortAsync();
  const tac = state.tac;
  tac.mistake = null;
  const p = puzzle || pickPuzzle();
  tac.puzzle = p;
  tac.idx = 1;
  tac.errors = 0;
  tac.tries = 0;
  tac.token++;
  setPosition(p.fen, p.fen.split(' ')[1] === 'w' ? 'b' : 'w');
  state.phase = 'thinking';
  const white = state.player === 'w';
  const theme = THEMES[p.theme].name;
  const intro = tac.theme === 'mix'
    ? (white ? t`Trouve le meilleur coup pour les Blancs.` : t`Trouve le meilleur coup pour les Noirs.`)
    : (white ? t`${theme} : trouve le meilleur coup pour les Blancs.` : t`${theme} : trouve le meilleur coup pour les Noirs.`);
  setCoach('', `<p>${intro}</p>`);
  renderTacticsPanel();
  render();
  const gen = state.gen;
  await sleep(900);
  if (gen !== state.gen) return;
  game.move(uciToMove(p.moves[0]));
  state.phase = 'player';
  render();
}

async function tacticMove(spec) {
  if (state.tac.mistake) return mistakeMove(spec);
  const tac = state.tac;
  const p = tac.puzzle;
  const token = ++tac.token;
  const gen = state.gen;
  const m = game.move(spec);
  const uci = m.from + m.to + (m.promotion || '');
  clearSelection();
  state.arrows = [];
  state.mark = null;
  // Comme sur Lichess, n'importe quel coup qui donne mat est accepté.
  if (uci === p.moves[tac.idx] || game.isCheckmate()) {
    tac.idx++;
    tac.tries = 0;
    if (tac.idx >= p.moves.length || game.isCheckmate()) return tacticSolved();
    state.phase = 'thinking';
    setCoach('good', t`<p>Bien ! Ce n'est pas fini, continue.</p>`);
    $('coachBadge').textContent = '';
    render();
    await sleep(700);
    if (gen !== state.gen || token !== tac.token) return;
    game.move(uciToMove(p.moves[tac.idx]));
    tac.idx++;
    state.phase = 'player';
    render();
    return;
  }
  // Mauvais coup : on le reprend, on aide, et on montre la réponse adverse à craindre.
  const fenAfter = game.fen();
  const over = game.isGameOver();
  game.undo();
  tacticHelp(true);
  if (over) return;
  const res = await coach.search({ position: `fen ${fenAfter}`, go: 'depth 10' }).promise;
  if (!res || gen !== state.gen || token !== tac.token || state.phase !== 'player') return;
  const reply = playLine(fenAfter, [res.best], 1).moves[0];
  if (!reply) return;
  addCoachNote(t`Après ton coup, l'adversaire répondrait <b>${frSan(reply.san)}</b>.`);
  state.arrows = [...state.arrows, { from: reply.from, to: reply.to, color: 'red' }];
  renderBoard();
}

// Aide graduée : le thème, puis la pièce à jouer, puis le coup.
function tacticHelp(wrong) {
  if (state.tac.mistake) return mistakeHelp(wrong, false);
  if (!state.tac.puzzle) return;
  const tac = state.tac;
  const p = tac.puzzle;
  if (!wrong && state.phase !== 'player') return;
  state.phase = 'player';
  tac.errors++;
  tac.tries++;
  const uci = p.moves[tac.idx];
  const exp = playLine(game.fen(), [uci], 1).moves[0];
  const prefix = wrong ? `${t`Bien tenté, mais il y a plus fort.`} ` : '';
  clearSelection();
  if (tac.tries === 1) {
    setCoach('ok', `<p>${prefix}${t`Indice : ${THEMES[p.theme].hint}`}</p>`);
  } else if (tac.tries === 2) {
    const piece = pieceInfo(exp.piece);
    state.hintSquare = exp.from;
    setCoach('ok', `<p>${prefix}${t`Regarde ce que peut faire ${piece.poss} ${piece.name} en ${exp.from}.`}</p>`);
  } else {
    state.arrows = [{ from: exp.from, to: exp.to, color: 'blue' }];
    state.mark = exp.to;
    setCoach('ok', `<p>${prefix}${t`Le coup est <b>${frSan(exp.san)}</b>.`}</p>`);
  }
  $('coachBadge').textContent = '';
  render();
}

function tacticSolved() {
  const tac = state.tac;
  const p = tac.puzzle;
  const th = THEMES[p.theme];
  const clean = tac.errors === 0;
  state.phase = 'over';
  tacStore.retry = tacStore.retry.filter((id) => id !== p.id);
  let again = null;
  if (clean) {
    tacStore.solved[p.id] = 1;
    const n = ((tacStore.rev[p.id] || {}).n || 0) + 1;
    again = dueAfter(n);
    tacStore.rev[p.id] = { n, due: again };
  } else {
    delete tacStore.rev[p.id];
    tacStore.retry.push(p.id);
  }
  tacStore.level = Math.max(TAC_LEVEL.min, Math.min(TAC_LEVEL.max, (tacStore.level || TAC_LEVEL.start) + (clean ? TAC_LEVEL.up : -TAC_LEVEL.down)));
  tacStore.recent = [...(tacStore.recent || []), clean ? 1 : 0].slice(-10);
  // Thème reconnu (cinq réussites de suite) : il est temps de passer au mélange, où rien n'annonce le motif.
  const streaks = tacStore.streaks || (tacStore.streaks = {});
  if (tac.theme !== 'mix') streaks[p.theme] = clean ? (streaks[p.theme] || 0) + 1 : 0;
  const toMix = tac.theme !== 'mix' && streaks[p.theme] === 5;
  saveStore(TAC_KEY, tacStore);
  const first = new Chess(p.fen);
  first.move(uciToMove(p.moves[0]));
  const demo = {
    kind: 'best', fen: first.fen(), moves: p.moves.slice(1), player: state.player,
    title: t`Solution :`, intro: t`Voici la solution.`, summary: t`${th.name} : ${th.explain}`,
  };
  setCoach(clean ? 'best' : 'good',
    `<p>${clean ? t`Résolu du premier coup !` : t`Résolu ! Je te le reposerai plus tard, pour bien l'ancrer.`}</p><p>${t`<b>${th.name}</b> : ${th.explain}`}</p>`
      + (again ? `<p class="eval">${t`Je te le reposerai ${whenText(again)}, pour vérifier que c'est retenu.`}</p>` : '')
      + (toMix ? `<p class="note">${t`Cinq problèmes de suite réussis sur ce thème : tu le reconnais bien. Passe au mélange, où rien n'annonce le thème, comme en partie.`}</p>` : ''),
    [
      { label: t`Problème suivant`, primary: true, onClick: () => startTactic() },
      ...(toMix ? [{ label: t`Passer au mélange`, onClick: () => setTacTheme('mix') }] : []),
      { label: t`Revoir la solution`, onClick: () => runDemo(demo) },
    ]);
  $('coachBadge').textContent = '';
  renderTacticsPanel();
  render();
  sessionEvent('tactic');
}

function setTacTheme(theme) {
  state.tac.theme = theme;
  state.tac.puzzle = null;
  state.tac.reviewFirst = false;
  tacStore.theme = theme;
  saveStore(TAC_KEY, tacStore);
  $('tacTheme').value = theme;
  startTactic();
}

// ----- Tes erreurs de partie, reposées comme des problèmes -----

function startMistake(item) {
  abortAsync();
  const tac = state.tac;
  const due = dueMistakes();
  const m = item || due.find((x) => x !== tac.mistake) || due[0] || null;
  tac.puzzle = null;
  tac.mistake = m;
  tac.errors = 0;
  tac.tries = 0;
  tac.token++;
  renderTacticsPanel();
  if (!m) {
    setPosition(null, 'w');
    state.phase = 'over';
    const next = nextMistakeDue();
    const soonest = () => startMistake([...allMistakes()].sort((a, b) => a.due - b.due)[0]);
    setCoach('', next
      ? `<p>${t`Rien à revoir pour l'instant. Prochaine révision : ${whenText(next)}.`}</p>`
      : `<p>${t`Aucune erreur à revoir. Joue une partie contre le coach : tes erreurs et tes gaffes viendront ici, pour que tu les retravailles.`}</p>`,
    next ? [{ label: t`Revoir quand même`, onClick: soonest }] : []);
    render();
    sessionEvent('none');
    return;
  }
  setPosition(m.fen, m.fen.split(' ')[1]);
  state.phase = 'player';
  setCoach('', `<p>${t`Dans une de tes parties, tu avais joué <b>${frSan(m.played)}</b> ici. Trouve un meilleur coup.`}</p>`);
  $('coachBadge').textContent = '';
  render();
}

async function mistakeMove(spec) {
  const tac = state.tac;
  const m = tac.mistake;
  const token = ++tac.token;
  const gen = state.gen;
  const mv = game.move(spec);
  const uci = mv.from + mv.to + (mv.promotion || '');
  clearSelection();
  state.arrows = [];
  state.mark = null;
  let ok = uci === m.best || game.isCheckmate();
  let reply = null;
  if (!ok && !game.isGameOver()) {
    // Un autre coup peut être aussi bon : le moteur tranche.
    state.phase = 'thinking';
    render();
    const fenAfter = game.fen();
    const res = await coach.search({ position: `fen ${fenAfter}`, go: 'depth 12' }).promise;
    if (!res || gen !== state.gen || token !== tac.token) return;
    ok = !!res.score && winPct(m.cp) - winPct(-scoreToCp(res.score)) < 5;
    reply = playLine(fenAfter, [res.best], 1).moves[0];
  }
  if (ok) return mistakeSolved(uci === m.best);
  game.undo();
  mistakeHelp(true, mv.san === m.played);
  if (!reply) return;
  addCoachNote(t`Après ton coup, l'adversaire répondrait <b>${frSan(reply.san)}</b>.`);
  state.arrows = [...state.arrows, { from: reply.from, to: reply.to, color: 'red' }];
  renderBoard();
}

// Aide graduée : l'idée et la pièce, puis le coup. same : le joueur a rejoué son coup de la partie.
function mistakeHelp(wrong, same) {
  const tac = state.tac;
  const m = tac.mistake;
  if (!m || (!wrong && state.phase !== 'player')) return;
  state.phase = 'player';
  tac.errors++;
  tac.tries++;
  const h = hintFor2(game.fen(), m.best, null, m.pv);
  if (!h) return;
  const prefix = !wrong ? '' : `<p>${same ? t`C'est le coup que tu avais joué dans la partie. Cherche une autre idée.` : t`Pas encore, mais continue : on y arrive.`}</p>`;
  clearSelection();
  if (tac.tries === 1) {
    state.hintSquare = h.from;
    setCoach('ok', prefix + h.first);
  } else {
    state.arrows = [{ from: h.from, to: h.to, color: 'blue' }];
    state.mark = h.to;
    setCoach('ok', prefix + h.second);
  }
  $('coachBadge').textContent = '';
  render();
}

function mistakeSolved(exact) {
  const tac = state.tac;
  const m = tac.mistake;
  const clean = tac.errors === 0;
  state.phase = 'over';
  reviewMistake(m, clean);
  const th = ERROR_THEMES[m.theme] || ERROR_THEMES.position;
  const best = playLine(m.fen, [m.best], 1).moves[0];
  const demo = {
    kind: 'best', fen: m.fen, moves: m.pv, player: state.player,
    title: t`Meilleure suite :`, intro: t`Voici la meilleure suite.`, summary: t`${th.name} : ${th.tip}`,
  };
  const learned = clean && !allMistakes().includes(m);
  setCoach(clean ? 'best' : 'good',
    `<p>${clean ? t`Bien vu ! Cette fois, tu as trouvé.` : t`Trouvé ! Je te reposerai cette position bientôt, pour bien l'ancrer.`}</p>`
      + (!exact && best ? `<p>${t`Ton coup marche aussi. Je jouais <b>${frSan(best.san)}</b>.`}</p>` : '')
      + `<p>${t`<b>${th.name}</b> : ${th.tip}`}</p>`
      + (learned ? `<p class="eval">${t`Tu l'as réussie plusieurs fois de suite : cette position est acquise.`}</p>`
        : clean ? `<p class="eval">${t`Je te la reposerai ${whenText(m.due)}.`}</p>` : ''),
    [
      { label: t`Position suivante`, primary: true, onClick: () => startMistake() },
      { label: t`Voir la suite`, onClick: () => runDemo(demo) },
    ]);
  $('coachBadge').textContent = '';
  renderTacticsPanel();
  render();
  sessionEvent('mistake');
}

// ---------- Mode Pièges d'ouverture : le coach joue l'attaque, à toi de la parer ----------

const TRAP_KEY = storeKey('echecs-pieges');
const trapStore = loadStore(TRAP_KEY);

function trapStatus(tr) {
  const s = trapStore[tr.id];
  if (!s || !s.done) return ['new', t`À faire`];
  return isDue(s) ? ['review', t`À revoir`] : ['mastered', t`Déjoué`];
}
const nextTrap = (after = null) => TRAPS.find((x) => x !== after && trapStatus(x)[0] !== 'mastered')
  || TRAPS[(TRAPS.indexOf(after) + 1) % TRAPS.length];

// Piège tiré au sort : ceux qui ne sont pas encore déjoués (ou qui sont à revoir) sortent plus souvent.
function randomTrap(after = null) {
  let pool = [];
  for (const x of TRAPS) if (x !== after) pool = pool.concat(Array(trapStatus(x)[0] === 'mastered' ? 1 : 3).fill(x));
  return pool[Math.floor(Math.random() * pool.length)];
}

function renderTrapPanel() {
  // Au hasard, le piège en cours n'est pas montré dans la liste tant qu'il n'est pas terminé.
  renderList('trapList', TRAPS, state.trap.hidden ? null : state.trap.item, trapStatus, (x) => startTrap(x, false));
}

// random : mode « au hasard », où le piège est tiré au sort et son nom caché jusqu'à la fin.
// fresh : tirer un nouveau piège (sinon on rejoue celui en cours, déjà dévoilé).
async function startTrap(item, random = !!(state.trap && state.trap.random), fresh = false) {
  abortAsync();
  const draw = random && (fresh || !item);
  const tr = draw ? randomTrap(state.trap && state.trap.item) : item || (state.trap && state.trap.item) || nextTrap();
  // Recommencer un piège tiré au sort avant de l'avoir fini ne dévoile pas son nom.
  const hidden = draw || !!(random && state.trap && state.trap.hidden && state.trap.item === tr);
  state.trap = { item: tr, step: 0, errors: 0, tries: 0, token: ((state.trap && state.trap.token) || 0) + 1, random, hidden };
  setPosition(null, tr.color);
  state.phase = 'thinking';
  setCoach('', hidden
    ? `<p><b>${t`Piège au hasard`}</b></p><p>${t`Une ouverture commence. Reste attentif : une attaque ou un piège se prépare, et je ne te dis pas lequel.`}</p>`
    : `<p><b>${tr.name}</b></p><p>${tr.intro}</p>`);
  renderTrapPanel();
  render();
  const gen = state.gen;
  for (const san of tr.setup.split(' ')) {
    await sleep(500);
    if (gen !== state.gen) return;
    game.move(san);
    render();
  }
  state.phase = 'player';
  addCoachNote(tr.color === 'w' ? t`À toi : trouve le bon coup pour les Blancs.` : t`À toi : trouve le bon coup pour les Noirs.`);
  render();
}

async function trapMove(spec) {
  const tp = state.trap;
  const tr = tp.item;
  const st = tr.steps[tp.step];
  const token = ++tp.token;
  const gen = state.gen;
  const fen = game.fen();
  const m = game.move(spec);
  const last = tp.step === tr.steps.length - 1;
  clearSelection();
  state.arrows = [];
  state.mark = null;
  if (m.san === st.move) {
    tp.tries = 0;
    if (last) return trapDone(null);
    state.phase = 'thinking';
    setCoach('good', `<p>${t`Exact !`} ${st.idea}</p>`);
    $('coachBadge').textContent = '';
    render();
    await sleep(1200);
    if (gen !== state.gen || token !== tp.token) return;
    game.move(st.reply);
    tp.step++;
    state.phase = 'player';
    addCoachNote(t`L'attaque continue. Que joues-tu ?`);
    render();
    return;
  }
  const bad = st.bad && st.bad[m.san.replace(/[+#]/g, '')];
  if (bad) {
    // Le coup tentant : on montre la punition sur l'échiquier, puis on reprend.
    const [text, line] = bad;
    const c = new Chess(fen);
    const moves = [m.san, ...line.split(' ')].map((san) => { const x = c.move(san); return x.from + x.to + (x.promotion || ''); });
    game.undo();
    tp.errors++;
    state.phase = 'player';
    setCoach('blunder', `<p>${t`C'est le piège !`} ${text}</p>`, [], { silent: true });
    $('coachBadge').textContent = '';
    render();
    runDemo({
      kind: 'bad', fen, moves, player: tr.color,
      title: t`Le piège :`, intro: htmlToSpeech(`<p>${t`C'est le piège !`} ${text}</p>`), summary: t`Maintenant tu le connais. Reprends ton coup et cherche comment l'éviter.`,
    });
    return;
  }
  // Coup imprévu : le moteur dit s'il tient la route.
  state.phase = 'thinking';
  render();
  let ok = game.isCheckmate();
  let reply = null;
  if (!ok && !game.isGameOver()) {
    const fenAfter = game.fen();
    const before = await coach.search({ position: `fen ${fen}`, go: 'depth 12' }).promise;
    if (!before || gen !== state.gen || token !== tp.token) return;
    const after = await coach.search({ position: `fen ${fenAfter}`, go: 'depth 12' }).promise;
    if (!after || gen !== state.gen || token !== tp.token) return;
    ok = !!before.score && !!after.score && winPct(scoreToCp(before.score)) - winPct(-scoreToCp(after.score)) < 6;
    reply = playLine(fenAfter, [after.best], 1).moves[0];
  }
  if (ok) return trapDone(st.move);
  game.undo();
  trapHelp(true);
  if (!reply) return;
  addCoachNote(t`Après ton coup, l'adversaire répondrait <b>${frSan(reply.san)}</b>.`);
  state.arrows = [...state.arrows, { from: reply.from, to: reply.to, color: 'red' }];
  renderBoard();
}

// Aide graduée : l'idée, puis le coup.
function trapHelp(wrong) {
  const tp = state.trap;
  if (!wrong && state.phase !== 'player') return;
  const st = tp.item.steps[tp.step];
  const exp = new Chess(game.fen()).move(st.move);
  state.phase = 'player';
  tp.errors++;
  tp.tries++;
  clearSelection();
  const prefix = wrong ? `${t`Bien tenté, mais ce coup ne suffit pas.`} ` : '';
  if (tp.tries === 1) {
    setCoach('ok', `<p>${prefix}${t`Un indice : ${st.idea}`}</p>`);
  } else {
    state.arrows = [{ from: exp.from, to: exp.to, color: 'blue' }];
    state.mark = exp.to;
    setCoach('ok', `<p>${prefix}${t`Le coup est <b>${frSan(exp.san)}</b>.`} ${st.idea}</p>`);
  }
  $('coachBadge').textContent = '';
  render();
}

// other : coup habituel, quand le joueur a évité le piège par un autre bon coup.
function trapDone(other) {
  const tp = state.trap;
  const tr = tp.item;
  const clean = tp.errors === 0;
  state.phase = 'over';
  const s = trapStore[tr.id] || (trapStore[tr.id] = { n: 0 });
  if (clean) {
    s.done = 1;
    s.n++;
    s.due = dueAfter(s.n);
  } else {
    s.n = 0;
    if (s.done) s.due = Date.now();
  }
  saveStore(TRAP_KEY, trapStore);
  const named = tp.hidden ? `<p><b>${tr.name}</b></p>` : '';
  tp.hidden = false;   // le nom du piège est dévoilé
  const html = named + `<p>${clean ? t`Piège déjoué sans faute, bravo !` : t`Piège déjoué ! Refais-le une fois pour bien l'ancrer.`}</p>`
    + (other ? `<p>${t`Ton coup évite le piège lui aussi. Le coup habituel est <b>${frSan(other)}</b>.`}</p>` : '')
    + `<p>${t`<b>À retenir</b> : ${tr.lesson}`}</p>`
    + (clean && s.due ? `<p class="eval">${t`Je te le reposerai ${whenText(s.due)}, pour vérifier que c'est retenu.`}</p>` : '');
  setCoach(clean ? 'best' : 'good', html, [
    { label: t`Piège suivant`, primary: true, onClick: () => (tp.random ? startTrap(null, true, true) : startTrap(nextTrap(tr))) },
    { label: t`Refaire`, onClick: () => startTrap(tr) },
    { label: t`Continuer contre le coach`, onClick: continueWithCoach },
  ]);
  $('coachBadge').textContent = '';
  renderTrapPanel();
  render();
  sessionEvent('trap');
}

function initTacticsControls() {
  const sel = $('tacTheme');
  sel.replaceChildren(new Option(t`Mélange de tous les thèmes`, 'mix'), new Option(t`Mes erreurs à revoir`, 'mine'),
    ...Object.entries(THEMES).map(([id, th]) => new Option(th.name, id)));
  sel.onchange = () => setTacTheme(sel.value);
  $('tacSkip').onclick = () => startTactic();
}

// ---------- Mode Finales ----------

const EG_KEY = storeKey('echecs-finales');
const egStore = loadStore(EG_KEY);

function renderEndgamePanel() {
  renderList('endgameList', ENDGAMES, state.eg.item,
    (e) => (egStore[e.id] ? ['mastered', t`Réussie`] : ['new', t`À faire`]),
    (e) => startEndgame(e));
}

function startEndgame(item) {
  abortAsync();
  if (!state.eg) state.eg = { item: ENDGAMES.find((e) => !egStore[e.id]) || ENDGAMES[0] };
  if (item) state.eg.item = item;
  const e = state.eg.item;
  setPosition(e.fen, 'w');
  coach.newGame();
  opponent.newGame();
  const goal = e.goal === 'mate' ? t`Objectif : mater le roi noir. Je défends du mieux possible.`
    : t`Objectif : amener ton pion à dame. Je défends du mieux possible.`;
  setCoach('', `<p><b>${e.name}</b></p><p>${e.intro}</p><p class="eval">${goal}</p>`);
  renderEndgamePanel();
  proceed();
}

function endgameEnd(win) {
  const e = state.eg.item;
  state.phase = 'over';
  if (win) {
    egStore[e.id] = 1;
    saveStore(EG_KEY, egStore);
    const next = ENDGAMES[(ENDGAMES.indexOf(e) + 1) % ENDGAMES.length];
    setCoach('best', `<p>${e.goal === 'mate' ? t`Échec et mat ! Bravo.` : t`Ton pion est devenu une dame : la partie est gagnée. Bravo !`}</p><p>${t`Refais l'exercice de temps en temps : il doit devenir automatique.`}</p>`, [
      { label: t`Exercice suivant`, primary: true, onClick: () => startEndgame(next) },
      { label: t`Refaire`, onClick: () => startEndgame(e) },
    ]);
  } else {
    const why = game.isStalemate() ? t`Pat ! Le roi noir n'est pas en échec, mais il n'a plus aucun coup : la partie est nulle.`
      : game.isCheckmate() ? t`Tu es mat. Ça arrive à tout le monde : on reprend.`
        : t`Partie nulle : il n'y a plus moyen de gagner.`;
    setCoach('blunder', `<p>${why}</p><p>${e.tip}</p>`, [
      { label: t`Reprendre mon coup`, primary: true, onClick: () => undo() },
      { label: t`Recommencer`, onClick: () => startEndgame(e) },
    ]);
  }
  $('coachBadge').textContent = '';
  renderEndgamePanel();
  render();
  if (win) sessionEvent('endgame');
}

// ---------- Mode Leçons ----------

const LES_KEY = storeKey('echecs-lecons');
const lesStore = loadStore(LES_KEY);

function renderLessonPanel() {
  renderList('lessonList', LESSONS, state.les.lesson,
    (l) => (lesStore[l.id] ? ['mastered', t`Terminée`] : ['new', t`À faire`]),
    (l) => startLesson(l));
}

function startLesson(lesson) {
  if (!state.les) state.les = { lesson: LESSONS.find((l) => !lesStore[l.id]) || LESSONS[0], step: 0, tries: 0 };
  if (lesson) state.les.lesson = lesson;
  state.les.step = 0;
  renderLessonPanel();
  showLessonStep();
}

const lessonContinue = () => ({ label: t`Continuer`, primary: true, onClick: nextLessonStep });

function quizActions(step) {
  return step.options.map((o) => ({
    label: o.label,
    onClick: () => {
      if (o.correct) setCoach('good', `<p>${o.feedback}</p>`, [lessonContinue()]);
      else setCoach('ok', `<p>${o.feedback}</p><p>${t`Essaie encore.`}</p>`, quizActions(step));
      $('coachBadge').textContent = '';
    },
  }));
}

function showLessonStep() {
  abortAsync();
  const les = state.les;
  const steps = les.lesson.steps;
  const s = steps[les.step];
  if (s.fen) setPosition(s.fen, 'w');
  state.arrows = (s.arrows || []).map(([from, to, color]) => ({ from, to, color }));
  les.tries = 0;
  const head = `<p class="eval">${les.lesson.title} · ${les.step + 1}/${steps.length}</p>`;
  state.phase = s.type === 'move' ? 'player' : 'over';
  if (s.type === 'info') {
    const last = les.step === steps.length - 1;
    setCoach('', head + s.text, [{ ...lessonContinue(), label: last ? t`Terminer la leçon` : t`Continuer` }]);
  } else if (s.type === 'quiz') {
    setCoach('', head + s.text, quizActions(s));
  } else {
    setCoach('', head + s.text);
  }
  render();
}

function nextLessonStep() {
  const les = state.les;
  les.step++;
  if (les.step < les.lesson.steps.length) return showLessonStep();
  lesStore[les.lesson.id] = 1;
  saveStore(LES_KEY, lesStore);
  const next = LESSONS[(LESSONS.indexOf(les.lesson) + 1) % LESSONS.length];
  state.phase = 'over';
  setCoach('good', t`<p>Leçon terminée : ${les.lesson.title}.</p><p>Essaie d'appliquer cette idée dans ta prochaine partie contre le coach.</p>`, [
    { label: t`Leçon suivante`, primary: true, onClick: () => startLesson(next) },
    { label: t`Revoir cette leçon`, onClick: () => startLesson(les.lesson) },
  ]);
  $('coachBadge').textContent = '';
  renderLessonPanel();
  render();
  sessionEvent('lesson');
}

function lessonMove(spec) {
  const s = state.les.lesson.steps[state.les.step];
  const m = game.move(spec);
  clearSelection();
  state.arrows = [];
  if (s.accept.includes(m.san)) {
    state.phase = 'over';
    setCoach('good', s.ok, [lessonContinue()]);
    $('coachBadge').textContent = '';
    render();
    return;
  }
  game.undo();
  lessonHelp(true);
}

function lessonHelp(wrong) {
  const les = state.les;
  const s = les.lesson.steps[les.step];
  if (s.type !== 'move' || state.phase !== 'player') return;
  les.tries++;
  clearSelection();
  const prefix = wrong ? `${t`Pas tout à fait.`} ` : '';
  if (les.tries === 1) {
    setCoach('ok', `<p>${prefix}${s.hint}</p>`);
  } else {
    const m = new Chess(game.fen()).move(s.accept[0]);
    state.arrows = [{ from: m.from, to: m.to, color: 'blue' }];
    setCoach('ok', `<p>${prefix}${t`Le coup est <b>${frSan(m.san)}</b>.`} ${s.hint}</p>`);
  }
  $('coachBadge').textContent = '';
  render();
}

// Recommence l'exercice en cours (bouton « Recommencer »).
function restartExercise() {
  if (state.mode === 'opening') startOpening();
  else if (state.mode === 'tactics') { if (state.tac.mistake) startMistake(state.tac.mistake); else startTactic(state.tac.puzzle); }
  else if (state.mode === 'traps') startTrap(state.trap.item);
  else if (state.mode === 'endgame') startEndgame();
  else if (state.mode === 'lesson') showLessonStep();
  else newGame();
}

// ---------- Discussion avec le coach (version en ligne : Claude répond) ----------

let sampler = null;      // fonction qui interroge Claude, fournie par la page en ligne
let chatBusy = false;
const chatLog = [];      // derniers échanges, pour que le coach garde le fil

const MODE_TEXT = {
  coach: t`une partie contre le moteur d'échecs`,
  opening: t`un exercice d'apprentissage d'une ouverture`,
  tactics: t`un problème tactique à résoudre`,
  traps: t`un exercice sur un piège d'ouverture`,
  endgame: t`un exercice de finale contre le moteur`,
  lesson: t`une leçon guidée`,
};

// Noms de l'outil et de ses champs, échangés avec Claude dans la langue de la discussion.
const TOOL = lang === 'fr'
  ? { name: 'evaluer_coup', move: 'coup', legalMoves: 'coups_legaux', result: 'resultat', evaluation: 'evaluation', after: 'evaluation_apres_ce_coup', line: 'suite_probable' }
  : { name: 'evaluate_move', move: 'move', legalMoves: 'legal_moves', result: 'result', evaluation: 'evaluation', after: 'evaluation_after_this_move', line: 'likely_continuation' };

// Consignes données à Claude (en anglais, elles demandent des réponses en anglais et la notation anglaise).
const chatRules = () => [
  t`Tu es un coach d'échecs bienveillant qui parle à son élève, en français, en le tutoyant.`,
  t`Niveau de l'élève : ${levelOf(settings.elo)} (environ ${settings.elo} Elo). Adapte ton vocabulaire et la profondeur de tes explications à ce niveau : des principes simples pour un débutant, des raisons concrètes et positionnelles pour un joueur confirmé.`,
  t`Règles :`,
  t`- Réponds en 2 à 4 phrases courtes, en texte simple, sans mise en forme, sans liste et sans tiret long.`,
  t`- Écris les coups en notation française (R roi, D dame, T tour, F fou, C cavalier), par exemple Cf3 ou Fxc6.`,
  t`- Appuie-toi sur l'analyse du moteur fournie ci-dessous. N'invente jamais un coup ou une variante : si l'élève parle d'un coup précis, vérifie-le avec l'outil ${TOOL.name} avant de répondre.`,
  t`- Explique avec des principes concrets (centre, développement, sécurité du roi, pièces en prise, structure de pions) plutôt qu'avec des chiffres.`,
  t`- Si l'élève est en train de résoudre un exercice, donne d'abord un indice plutôt que le coup, sauf s'il demande clairement la réponse.`,
  t`- Si la question ne concerne pas les échecs, ramène gentiment la discussion à la partie.`,
].join('\n');

// Lettres des pièces dans la notation affichée : françaises (R D T F C) ou anglaises (K Q R B N).
const PIECE_LETTERS = 'KQRBN'.replace(/./g, (c) => grammar.letters[c]);
const PROMO_LETTERS = 'QRBN'.replace(/./g, (c) => grammar.letters[c]);
const TO_ENGINE = Object.fromEntries(Object.entries(grammar.letters).map(([engine, shown]) => [shown, engine]));

function tryMove(chess, text) {
  const san = String(text || '').trim().replace(/[!?]/g, '').replace(/0/g, 'O');
  // En anglais, le coup est déjà dans la notation du moteur ; en français, on convertit d'abord les lettres.
  for (const candidate of [san.replace(/[A-Z]/g, (c) => (c === 'O' ? c : TO_ENGINE[c] || c)), san]) {
    try { return chess.move(candidate); } catch { /* notation non reconnue : essai suivant */ }
  }
  return null;
}

// Évaluation lisible, du point de vue de l'élève (sign : 1 si le score est déjà de son point de vue).
function scoreText(score, sign) {
  if (!score) return t`inconnue`;
  if (score.mate != null) return score.mate * sign > 0 ? t`mat en ${Math.abs(score.mate)} pour l'élève` : t`mat en ${Math.abs(score.mate)} contre l'élève`;
  const v = (score.cp * sign) / 100;
  return t`${(v > 0 ? '+' : '') + v.toFixed(1)} pion(s) pour l'élève`;
}

async function chatContext(fen, lastCoach) {
  const chess = new Chess(fen);
  const sign = chess.turn() === state.player ? 1 : -1;
  let analysis = t`La partie est terminée.`;
  if (!chess.isGameOver()) {
    let res = state.pre && state.phase === 'player' && (state.pre.job.result || state.pre.job.info);
    if (!res || !res.pv || !res.pv.length) res = await coach.search({ position: `fen ${fen}`, go: 'depth 12' }).promise;
    if (res && res.pv && res.pv.length) {
      analysis = t`Meilleure suite selon le moteur : ${playLine(fen, res.pv, 5).text}. Évaluation : ${scoreText(res.score, sign)}.`;
    } else analysis = t`Analyse du moteur indisponible.`;
  }
  const hist = game.history().map(frSan).join(' ');
  return [
    t`Contexte : ${MODE_TEXT[state.mode]}.`,
    `${state.player === 'w' ? t`L'élève joue les Blancs.` : t`L'élève joue les Noirs.`} ${chess.turn() === 'w' ? t`C'est aux Blancs de jouer.` : t`C'est aux Noirs de jouer.`}`,
    t`Position (FEN) : ${fen}`,
    !hist ? t`Aucun coup joué pour l'instant.`
      : state.baseFen ? t`Coups joués depuis la position de départ de l'exercice : ${hist}` : t`Coups joués : ${hist}`,
    analysis,
    lastCoach ? t`Dernier message affiché par le coach : « ${lastCoach} »` : '',
  ].filter(Boolean).join('\n');
}

function chatTools(fen) {
  return [{
    name: TOOL.name,
    description: t`Évalue un coup candidat du camp au trait dans la position actuelle, avec le moteur d'échecs. Donne le coup en notation française (ex. Cf3, Fxc6, O-O, e4). Renvoie si le coup est légal, son évaluation et la suite probable.`,
    inputSchema: { type: 'object', properties: { [TOOL.move]: { type: 'string' } }, required: [TOOL.move] },
    execute: async (input) => {
      const chess = new Chess(fen);
      const sign = chess.turn() === state.player ? 1 : -1;
      const m = tryMove(chess, input[TOOL.move]);
      if (!m) return { legal: false, [TOOL.legalMoves]: new Chess(fen).moves().map(frSan).join(' ') };
      if (chess.isCheckmate()) return { legal: true, [TOOL.move]: frSan(m.san), [TOOL.result]: t`échec et mat` };
      if (chess.isGameOver()) return { legal: true, [TOOL.move]: frSan(m.san), [TOOL.result]: t`partie nulle (pat ou matériel insuffisant)` };
      const res = await coach.search({ position: `fen ${chess.fen()}`, go: 'depth 12' }).promise;
      if (!res) return { legal: true, [TOOL.move]: frSan(m.san), [TOOL.evaluation]: t`inconnue` };
      return {
        legal: true,
        [TOOL.move]: frSan(m.san),
        [TOOL.after]: scoreText(res.score, -sign),
        [TOOL.line]: playLine(chess.fen(), res.pv, 4).text,
      };
    },
  }];
}

// Texte à prononcer : les coups en notation deviennent des mots.
const SAN_MOVE = `(?:[${PIECE_LETTERS}][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|O-O(?:-O)?)`;
const SPOKEN_MOVE = new RegExp(`\\b${SAN_MOVE}(?:=[${PIECE_LETTERS}])?[+#]?`, 'g');
function chatSpeech(text) {
  return text.replace(SPOKEN_MOVE, (m) => sayMove(m));
}

const cleanAnswer = (text) => text.replace(/\s*—\s*/g, ', ').replace(/[*_`]/g, '').replace(/^#+\s*/gm, '').trim();

// Bouton « Explique-moi », toujours disponible : Claude explique le dernier coup du joueur
// s'il vient d'être joué, sinon la position en cours.
function explainNow() {
  const last = state.lastMove;
  const n = game.history().length;
  const recent = engineMode() && last && (n === last.ply + 1 || n === last.ply + 2)
    && game.history()[last.ply] === last.san;
  if (!recent) {
    const extra = ['tactics', 'opening', 'lesson', 'traps'].includes(state.mode)
      ? t`L'élève est dans un exercice et demande de l'aide pour comprendre la position. Explique l'idée à chercher (quelles pièces regarder, quel principe appliquer) sans donner directement le coup.`
      : t`L'élève demande une explication de la position actuelle. Dis-lui ce qui se passe : qui est mieux et pourquoi, ce que l'adversaire menace, et quel plan simple suivre maintenant.`;
    askCoach(t`Explique-moi la position.`, false, extra);
    return;
  }
  const v = last.verdict;
  const fen = last.fenBefore;
  const bad = v && v.demos && v.demos.bad;
  const isBest = v && v.cls === 'best';
  const secret = v && !v.quiet && (v.cls === 'mistake' || v.cls === 'blunder');
  const extra = [
    t`L'élève demande une explication claire du coup qu'il vient de jouer.`,
    t`Position avant son coup (FEN) : ${fen}`,
    t`Coup joué : ${frSan(last.san)}.`,
    bad ? t`Suite probable après ce coup selon le moteur : ${playLine(fen, bad.moves, 6).text}.` : '',
    !isBest && last.pv ? t`Meilleure suite selon le moteur : ${playLine(fen, last.pv, 6).text}.` : '',
    !v ? ''
      : v.loss ? t`Jugement du moteur sur le coup joué : ${classLabel(v.cls)} (perte d'environ ${Math.round(v.loss)} points de chances de gain sur 100).`
        : t`Jugement du moteur sur le coup joué : ${classLabel(v.cls)}.`,
    isBest || (v && v.cls === 'good')
      ? t`Le coup est bon : explique concrètement pourquoi (ce qu'il contrôle, développe, menace ou protège), pour que l'élève retienne l'idée.`
      : secret
        ? t`Explique concrètement pourquoi le coup joué pose problème et quel principe il fallait suivre, SANS nommer le meilleur coup : l'élève veut le chercher lui-même.`
        : t`Explique concrètement ce que le meilleur coup apporte de plus que le coup joué. Si l'écart est faible, dis-le simplement.`,
    t`Ne répète pas le message déjà affiché : apporte une explication nouvelle, précise, avec les cases et les pièces concernées.`,
  ].filter(Boolean).join('\n');
  askCoach(t`Explique-moi ce coup.`, false, extra, fen);
}

// Repère les coups cités dans une réponse de Claude et retrouve leurs cases de départ et d'arrivée.
// Les coups peuvent appartenir à plusieurs variantes : on suit le fil d'une suite tant que les coups
// s'enchaînent, sinon on repart d'une des positions de référence (avant le dernier coup, position actuelle).
const MOVE_NUM = '\\d+\\.\\s*(?:\\.\\.\\.?\\s*)?';
const CHAT_MOVE = new RegExp(`(${MOVE_NUM})?(${SAN_MOVE}(?:=[${PROMO_LETTERS}])?[+#]?)|(${MOVE_NUM})([a-h][1-8](?:=[${PROMO_LETTERS}])?[+#]?)`, 'g');

function findCitedMoves(text, bases) {
  const found = [];
  let cursor = null;
  for (const match of text.matchAll(CHAT_MOVE)) {
    const san = match[2] || match[4];
    const starts = [cursor, cursor && nullMoveFen(cursor), ...bases, ...bases.map(nullMoveFen)].filter(Boolean);
    for (const fen of starts) {
      let chess;
      try { chess = new Chess(fen); } catch { continue; }
      const m = tryMove(chess, san);
      if (!m) continue;
      cursor = chess.fen();
      found.push({ index: match.index + (match[1] || match[3] || '').length, length: san.length, from: m.from, to: m.to, color: m.color === state.player ? 'blue' : 'red' });
      break;
    }
  }
  return found;
}

// Affiche la réponse avec ses coups cliquables, et dessine leurs flèches sur l'échiquier
// (bleu : tes coups, rouge : ceux de l'adversaire).
function showAnswer(el, text, bases) {
  const moves = findCitedMoves(text, bases);
  el.replaceChildren();
  let pos = 0;
  for (const m of moves) {
    el.append(text.slice(pos, m.index));
    const b = document.createElement('b');
    b.textContent = text.slice(m.index, m.index + m.length);
    b.className = `cited ${m.color}`;
    b.title = t`Clique pour ne voir que ce coup`;
    b.onclick = () => {
      state.arrows = [{ from: m.from, to: m.to, color: m.color }];
      renderBoard();
    };
    el.append(b);
    pos = m.index + m.length;
  }
  el.append(text.slice(pos));
  if (!moves.length) return;
  const seen = new Set();
  state.arrows = moves.filter((m) => !seen.has(m.from + m.to) && seen.add(m.from + m.to)).slice(0, 6)
    .map((m) => ({ from: m.from, to: m.to, color: m.color }));
  state.mark = null;
  renderBoard();
}

async function askCoach(question, spoken, extra = '', baseFen = null) {
  question = question.trim();
  if (!sampler || chatBusy || !question || !coach) return;
  chatBusy = true;
  $('chatSend').disabled = true;
  stopSpeaking();
  const box = $('coachMsg');
  const lastCoach = box.innerText.replace(/\s+/g, ' ').trim().slice(0, 600);
  const q = document.createElement('p');
  q.className = 'chat-q';
  q.textContent = question;
  const a = document.createElement('p');
  a.className = 'chat-a';
  a.textContent = '…';
  box.append(q, a);
  // Un message du coach a pu remplacer la discussion pendant l'attente : la question et sa réponse y reviennent.
  const reattach = () => { if (!a.isConnected) box.append(q, a); };
  const fen = game.fen();
  try {
    const context = await chatContext(fen, lastCoach);
    const messages = [...chatLog.slice(-6), { role: 'user', content: `${chatRules()}\n\n${context}${extra ? `\n\n${extra}` : ''}\n\n${t`Question de l'élève : ${question}`}` }];
    const res = await sampler(messages, {
      onText: ({ text }) => { a.textContent = cleanAnswer(text) || '…'; },
      tools: chatTools(fen),
      cache: false,
    });
    const answer = cleanAnswer(res.text) || t`Je n'ai pas de réponse à ça.`;
    chatLog.push({ role: 'user', content: question }, { role: 'assistant', content: answer });
    if (!$('home').hidden) return;   // retour à l'accueil entre-temps : plus rien à afficher ni à lire
    reattach();
    // La position a changé pendant la réponse (coup joué, coup repris, autre exercice) : la réponse reste
    // lisible, mais ses coups ne sont plus tracés sur l'échiquier et elle ne coupe pas la parole au coach.
    if (game.fen() !== fen) { a.textContent = answer; return; }
    showAnswer(a, answer, [baseFen, fen].filter(Boolean));
    if (settings.voice || spoken) speak(chatSpeech(answer));
  } catch (err) {
    reattach();
    const code = err && err.code;
    if (code === 'not_granted') {
      a.textContent = t`Je ne peux pas répondre : l'accès à Claude a été refusé pour cette page.`;
      $('chat').hidden = true;
      $('chatExplain').hidden = true;
    } else if (code === 'rate_limited') {
      a.textContent = t`Trop de questions à la suite. Réessaie dans un instant.`;
    } else {
      a.textContent = t`Je n'ai pas réussi à répondre. Réessaie.`;
    }
  } finally {
    chatBusy = false;
    $('chatSend').disabled = false;
  }
}

// Micro : dictée fournie par la page en ligne, sinon reconnaissance vocale du navigateur.
function initMic(dictation) {
  const mic = $('chatMic');
  const input = $('chatInput');
  let listening = false;
  let viaMic = false;
  let base = '';
  const setListening = (on) => { listening = on; mic.classList.toggle('on', on); };
  const sendSpoken = () => {
    if (!viaMic) return;
    viaMic = false;
    if (chatBusy) return;   // une réponse est en cours : la question dictée reste dans le champ, à envoyer ensuite
    const text = input.value;
    input.value = '';
    askCoach(text, true);
  };
  if (dictation) {
    dictation.onPartial(({ text }) => { input.value = base + text; });
    dictation.onFinal(({ text }) => { base += `${text} `; input.value = base; });
    dictation.onState(({ state: s }) => {
      setListening(s === 'listening');
      if (s === 'idle') sendSpoken();
    });
    mic.onclick = () => {
      if (listening) { dictation.stop().catch(() => {}); return; }
      const started = dictation.start();
      base = '';
      input.value = '';
      viaMic = true;
      stopSpeaking();
      started.catch((err) => {
        viaMic = false;
        if (err && err.code === 'not_granted') mic.hidden = true;
      });
    };
    mic.hidden = false;
    return;
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;
  const rec = new SR();
  // La dictée écoute dans la langue de l'app, avec l'accent de l'appareil s'il est dans cette langue.
  rec.lang = (navigator.language || '').toLowerCase().startsWith(lang) ? navigator.language : grammar.speech;
  rec.interimResults = true;
  rec.onresult = (e) => { input.value = [...e.results].map((r) => r[0].transcript).join(''); };
  rec.onend = () => { setListening(false); sendSpoken(); };
  rec.onerror = (e) => {
    viaMic = false;
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') mic.hidden = true;
  };
  mic.onclick = () => {
    if (listening) { rec.stop(); return; }
    try {
      rec.start();
      input.value = '';
      viaMic = true;
      setListening(true);
      stopSpeaking();
    } catch { /* déjà en écoute */ }
  };
  mic.hidden = false;
}

// En local : même interface que la version en ligne, mais les questions passent par le relais
// du serveur local (server.mjs), qui détient la clé d'API. Les outils s'exécutent ici, dans la page.
async function localSampler(input, { onText, tools = [] } = {}) {
  const messages = typeof input === 'string' ? [{ role: 'user', content: input }] : input.map((m) => ({ ...m }));
  const defs = tools.map((tool) => ({
    name: tool.name, description: tool.description, input_schema: tool.inputSchema || { type: 'object', properties: {} },
  }));
  for (let turn = 0; turn < 6; turn++) {
    const r = await fetch('api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, tools: defs }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw { code: data.error === 'rate_limited' ? 'rate_limited' : 'failed', message: data.error };
    const text = data.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    const uses = data.content.filter((b) => b.type === 'tool_use');
    if (data.stop_reason !== 'tool_use' || !uses.length) {
      if (onText) onText({ text, delta: text });
      return { text, truncated: data.stop_reason === 'max_tokens' };
    }
    // Claude veut vérifier un coup : on lance l'outil, puis on lui renvoie le résultat.
    messages.push({ role: 'assistant', content: data.content });
    const results = [];
    for (const use of uses) {
      const tool = tools.find((x) => x.name === use.name);
      let out;
      let failed = !tool;
      try { out = tool ? await tool.execute(use.input) : t`Outil inconnu.`; } catch (err) { out = String((err && err.message) || err); failed = true; }
      results.push({ type: 'tool_result', tool_use_id: use.id, content: typeof out === 'string' ? out : JSON.stringify(out), is_error: failed });
    }
    messages.push({ role: 'user', content: results });
  }
  throw { code: 'failed' };
}

// La discussion existe là où la page peut interroger Claude : en ligne (par la plateforme),
// ou en local si le serveur a une clé d'API.
async function initChat() {
  const claude = window.claude;
  let sample = null;
  let dictation = null;
  if (claude && typeof claude.use === 'function') {
    const get = (name) => Promise.resolve().then(() => claude.use(name)).catch(() => null);
    let tts;
    [sample, dictation, tts] = await Promise.all([get('sample'), get('dictation'), get('tts')]);
    if (tts) setTts(tts);
  } else {
    try {
      const status = await fetch('api/chat/status').then((r) => (r.ok ? r.json() : null));
      if (status && status.available) sample = localSampler;
    } catch { /* pas de relais : pas de discussion */ }
  }
  if (!sample) return;
  sampler = sample;
  $('chat').hidden = false;
  $('chat').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('chatInput').value;
    $('chatInput').value = '';
    askCoach(text, false);
  });
  $('chatExplain').hidden = false;
  $('chatExplain').onclick = explainNow;
  initMic(dictation);
}

// ---------- Interaction avec l'échiquier ----------

function select(sq) {
  state.selected = sq;
  state.targets = sq ? game.moves({ square: sq, verbose: true }) : [];
}

async function attempt(from, to) {
  const candidates = state.targets.filter((m) => m.to === to);
  if (!candidates.length || from !== state.selected) return false;
  let promotion;
  if (candidates[0].promotion) {
    state.phase = 'thinking'; // bloque l'échiquier pendant le choix
    promotion = await askPromotion(state.player);
  }
  const handler = { opening: openingMove, tactics: tacticMove, traps: trapMove, lesson: lessonMove }[state.mode] || playerMove;
  handler({ from, to, promotion });
  return true;
}

function askPromotion(color) {
  return new Promise((resolve) => {
    const box = $('promoBox');
    box.replaceChildren();
    for (const type of ['q', 'r', 'b', 'n']) {
      const b = document.createElement('button');
      b.innerHTML = `<img src="${pieceSrc(color, type)}" alt="${pieceInfo(type).name}">`;
      b.onclick = () => { $('promo').hidden = true; resolve(type); };
      box.appendChild(b);
    }
    $('promo').hidden = false;
  });
}

boardEl.addEventListener('pointerdown', (e) => {
  if (state.phase !== 'player' || state.preview || e.button > 0) return;
  const sq = squareAt(e.clientX, e.clientY);
  if (!sq) return;
  if (state.ask) { askClick(sq); return; }
  // Les indications du coach disparaissent dès que tu touches l'échiquier.
  state.arrows = [];
  state.mark = null;
  state.hintSquare = null;
  if (state.selected && state.targets.some((m) => m.to === sq)) {
    attempt(state.selected, sq);
    return;
  }
  const p = game.get(sq);
  if (p && p.color === state.player) {
    select(sq);
    renderBoard();
    state.drag = { from: sq, x: e.clientX, y: e.clientY, moved: false };
    try { boardEl.setPointerCapture(e.pointerId); } catch { /* pointeur non capturable */ }
  } else {
    select(null);
    renderBoard();
  }
});

boardEl.addEventListener('pointermove', (e) => {
  const d = state.drag;
  if (!d) return;
  const dx = e.clientX - d.x;
  const dy = e.clientY - d.y;
  if (!d.moved && Math.hypot(dx, dy) < 5) return;
  d.moved = true;
  const img = boardEl.querySelector(`[data-sq="${d.from}"] .piece`);
  if (img) {
    img.classList.add('dragging');
    img.parentElement.style.zIndex = 20;
    img.style.transform = `translate(${dx}px, ${dy}px) scale(1.1)`;
  }
});

function endDrag(e) {
  const d = state.drag;
  if (!d) return;
  state.drag = null;
  if (!d.moved) return;
  const sq = e.type === 'pointerup' ? squareAt(e.clientX, e.clientY) : null;
  if (sq && sq !== d.from && state.phase === 'player' && state.targets.some((m) => m.to === sq)) {
    attempt(d.from, sq);
  } else {
    renderBoard();
  }
}
boardEl.addEventListener('pointerup', endDrag);
boardEl.addEventListener('pointercancel', endDrag);

// ---------- Réglages et boutons ----------

let closeSettings = () => {};

function initControls() {
  const elo = $('elo');
  elo.value = settings.elo;
  $('eloLabel').textContent = eloName(settings.elo);
  elo.oninput = () => {
    setElo(+elo.value);
    if (wiz) renderWizard();
  };
  const maxLine = $('maxLine');
  const lineLabel = () => { $('maxLineLabel').textContent = plural(settings.maxLine, t`coup`, t`coups`); };
  maxLine.value = settings.maxLine;
  lineLabel();
  maxLine.oninput = () => { settings.maxLine = +maxLine.value; lineLabel(); save(); };
  $('detail').value = settings.detail;
  $('detail').onchange = (e) => { settings.detail = e.target.value; save(); };
  $('color').value = settings.color;
  $('color').onchange = (e) => { settings.color = e.target.value; save(); };
  $('pause').checked = settings.pause;
  $('pause').onchange = (e) => { settings.pause = e.target.checked; save(); };
  $('showEval').checked = settings.showEval;
  $('evalbar').classList.toggle('hidden', !settings.showEval);
  $('showEval').onchange = (e) => {
    settings.showEval = e.target.checked;
    $('evalbar').classList.toggle('hidden', !settings.showEval);
    save();
  };
  $('voice').checked = settings.voice;
  $('voice').onchange = (e) => {
    settings.voice = e.target.checked;
    if (settings.voice) speak(t`D'accord, je te parle.`); else stopSpeaking();
    renderSound();
    save();
  };
  // Bouton du son, avec les outils du coach, toujours visible en partie : coupe ou remet tout le son
  // (voix du coach et annonces).
  // Le choix est gardé d'une visite à l'autre ; c'est le même réglage que « Le coach parle ».
  $('btnSound').onclick = () => {
    settings.voice = !settings.voice;
    $('voice').checked = settings.voice;
    if (settings.voice) speak(t`D'accord, je te parle.`); else stopSpeaking();
    renderSound();
    save();
  };
  const voiceSel = $('voiceName');
  if (!voiceSupported()) {
    $('voice').disabled = true;
    settings.voice = false;
    $('voice').checked = false;
  }
  // Premier choix : la voix enregistrée du coach (les phrases qui changent à chaque coup passent alors
  // par la voix par défaut du navigateur). Les autres choix : une voix du navigateur, qui lit tout.
  let browserVoices = [];
  let recorded = false;
  const applyVoice = () => { setUseClips(voiceSel.value === ''); setVoice(voiceSel.value); };
  const fillVoices = () => {
    const options = browserVoices.map((v) => new Option(`${v.name} (${v.lang})`, v.name));
    if (recorded) options.unshift(new Option(t`Voix du coach (enregistrée)`, ''));
    voiceSel.replaceChildren(...options);
    $('voiceRow').hidden = !options.length;
    // Sans choix de ta part : la voix du coach (enregistrée) ; s'il n'y en a pas, « Google français » quand
    // le navigateur l'offre (Chrome), sinon la première voix française.
    // (En anglais : « Google US English ».)
    const preferred = (browserVoices.find((v) => new RegExp(grammar.googleVoice, 'i').test(v.name)) || {}).name;
    const wanted = settings.voiceName ?? (recorded ? '' : preferred ?? '');
    if (options.some((o) => o.value === wanted)) voiceSel.value = wanted;
    applyVoice();
  };
  initVoices((voices) => { browserVoices = voices; fillVoices(); });
  recordedReady.then((yes) => { recorded = yes; fillVoices(); });
  voiceSel.onchange = () => {
    settings.voiceName = voiceSel.value;
    applyVoice();
    save();
    if (settings.voice) speak(t`Voici ma nouvelle voix.`);
  };
  $('btnNew').onclick = () => restartExercise();
  initOpeningControls();
  initTacticsControls();
  $('threatHelp').value = settings.threatHelp;
  $('threatHelp').onchange = (e) => { settings.threatHelp = e.target.value; save(); };
  $('routineOn').checked = settings.routine;
  $('routineOn').onchange = (e) => { settings.routine = e.target.checked; save(); renderRoutine(); };
  $('encourage').checked = settings.encourage;
  $('encourage').onchange = (e) => { settings.encourage = e.target.checked; save(); };
  $('stats').checked = settings.stats;
  $('stats').onchange = (e) => { settings.stats = e.target.checked; save(); };
  $('autoLevel').checked = settings.autoLevel;
  $('autoLevel').onchange = (e) => { settings.autoLevel = e.target.checked; save(); };
  $('autoHelp').checked = settings.autoHelp;
  $('autoHelp').onchange = (e) => { settings.autoHelp = e.target.checked; save(); };
  const setTheme = (theme) => { settings.theme = theme; applyTheme(); renderBoard(); save(); };
  $('theme').onchange = (e) => setTheme(e.target.value);
  for (const [id, theme] of Object.entries(THEME_LIST)) {
    const b = document.createElement('button');
    b.className = 'theme-pick';
    b.dataset.theme = id;
    b.textContent = `${theme.emblem} ${theme.name}`;
    b.onclick = () => setTheme(id);
    $('homeThemes').appendChild(b);
  }
  applyTheme();
  // Langue : un choix dans les réglages (dernière ligne) et un groupe de boutons à l'accueil, sous les thèmes.
  // Elle ne dépend pas de la langue de l'appareil ; en changer recharge la page (setLang).
  const langRow = document.createElement('label');
  langRow.className = 'row keep';
  const langText = document.createElement('span');
  langText.textContent = t`Langue`;
  const langSel = document.createElement('select');
  langSel.id = 'langSelect';
  langSel.replaceChildren(...Object.entries(LANGS).map(([id, name]) => new Option(name, id)));
  langSel.value = lang;
  langSel.onchange = () => setLang(langSel.value);
  langRow.append(langText, langSel);
  $('settings').appendChild(langRow);
  const langPicks = document.createElement('div');
  langPicks.className = 'theme-picks';
  langPicks.id = 'homeLangs';
  langPicks.setAttribute('role', 'group');
  langPicks.setAttribute('aria-label', t`Langue`);
  for (const [id, name] of Object.entries(LANGS)) {
    const b = document.createElement('button');
    b.className = 'theme-pick' + (id === lang ? ' selected' : '');
    b.setAttribute('aria-pressed', id === lang);
    b.lang = id;
    b.textContent = name;
    b.onclick = () => setLang(id);
    langPicks.appendChild(b);
  }
  $('homeThemes').after(langPicks);
  // Fenêtre des réglages : les changements s'essaient tout de suite ; « Annuler » remet ceux d'avant.
  const syncControls = () => {
    elo.value = settings.elo;
    $('eloLabel').textContent = eloName(settings.elo);
    maxLine.value = settings.maxLine;
    lineLabel();
    $('detail').value = settings.detail;
    $('color').value = settings.color;
    $('pause').checked = settings.pause;
    $('threatHelp').value = settings.threatHelp;
    $('routineOn').checked = settings.routine;
    $('autoLevel').checked = settings.autoLevel;
    $('autoHelp').checked = settings.autoHelp;
    $('encourage').checked = settings.encourage;
    $('stats').checked = settings.stats;
    applyTheme();
    renderBoard();
    $('showEval').checked = settings.showEval;
    $('evalbar').classList.toggle('hidden', !settings.showEval);
    $('voice').checked = settings.voice;
    renderSound();
    fillVoices();   // la voix des réglages, ou celle par défaut si aucune n'avait été choisie
    renderTags();
  };
  closeSettings = (apply) => {
    if (!state.settingsOpen) return;
    if (!apply && settingsBefore) {
      Object.assign(settings, settingsBefore);
      syncControls();
      stopSpeaking();
      save();
    }
    settingsBefore = null;
    state.settingsOpen = false;
    renderSettings();
  };
  $('btnSettings').onclick = () => {
    settingsBefore = { ...settings };
    state.settingsOpen = true;
    renderSettings();
  };
  $('settingsApply').onclick = () => closeSettings(true);
  $('settingsCancel').onclick = () => closeSettings(false);
  $('settingsClose').onclick = () => closeSettings(false);
  // Un clic à côté de la fenêtre annule aussi.
  $('settingsModal').onclick = (e) => { if (e.target === e.currentTarget) closeSettings(false); };
  $('btnBrand').onclick = goHome;
  $('btnHome').onclick = goHome;
  // Survoler un coup cité par le coach met sa case en évidence.
  const hoverSquare = (e, on) => {
    const b = e.target.closest && e.target.closest('#coachMsg b');
    const m = b && b.textContent.match(/[a-h][1-8](?!.*[a-h][1-8])/);
    const el = m && boardEl.querySelector(`[data-sq="${m[0]}"]`);
    if (el) el.classList.toggle('mark-hover', on);
  };
  $('coachMsg').addEventListener('mouseover', (e) => hoverSquare(e, true));
  $('coachMsg').addEventListener('mouseout', (e) => hoverSquare(e, false));
  // Cliquer sur une suite de coups citée par le coach la rejoue sur l'échiquier.
  $('coachMsg').addEventListener('click', (e) => {
    const el = e.target.closest('[data-demo]');
    const demos = state.verdict && state.verdict.demos;
    if (el && demos && demos[el.dataset.demo]) runDemo(demos[el.dataset.demo]);
  });
  $('btnUndo').onclick = undo;
  $('btnRedo').onclick = redo;
  document.addEventListener('keydown', (e) => {
    if (!$('home').hidden) { wizardKey(e); return; }
    if (state.settingsOpen) {
      if (e.key === 'Escape') closeSettings(false);
      return;
    }
    if (e.target.closest('input, select, textarea') || !$('promo').hidden) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); undo(); }
    if (e.key === 'ArrowRight') { e.preventDefault(); redo(); }
  });
  $('btnHint').onclick = hint;
  renderSound();
}

// ---------- Accueil et assistant de démarrage ----------

// Icônes des modes : tracés au trait, dans la couleur du mode.
const icon = (paths) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const MODES = [
  { id: 'coach', color: 'var(--accent)', name: t`Partie contre le coach`, start: t`Commencer la partie`,
    // un cavalier : l'adversaire, et l'avatar du coach
    icon: icon('<path d="M7 20.5h11"/><path d="M8.5 20.5c0-3.2 2.6-4.4 2.6-7.4l-2.9 1.3-2-2.4L10.4 7l.5-3.6 2.6 1.9c3.2 1.1 5 4.200 5 8.2 0 2.700-.9 4.900-1 7"/><path d="M11.300 8.800h.01"/><path class="horn" d="M10.600 5.500 6.800 1.800"/>'),
    desc: t`Joue une partie complète. Le coach commente tes coups et te prévient quand il y avait mieux.` },
  { id: 'opening', color: 'var(--best)', name: t`Ouvertures`, start: t`Commencer`,
    // un départ qui se ramifie en variantes
    icon: icon('<circle cx="12" cy="19" r="2"/><path d="M12 17v-4"/><path d="M12 13c0-3-6-2.500-6-7"/><path d="M12 13c0-3 6-2.500 6-7"/><path d="M12 13V5"/><path d="M4 8l2-2.200L8 8"/><path d="M10 7l2-2.200L14 7"/><path d="M16 8l2-2.200L20 8"/>'),
    desc: t`Apprends les premiers coups des grandes ouvertures, puis retrouve-les de mémoire.` },
  { id: 'tactics', color: 'var(--mistake)', name: t`Tactiques`, start: t`Commencer`,
    // une cible : le coup précis à trouver
    icon: icon('<circle cx="12" cy="12" r="7.500"/><circle cx="12" cy="12" r="2.200"/><path d="M12 2v4"/><path d="M12 18v4"/><path d="M2 12h4"/><path d="M18 12h4"/>'),
    desc: t`Résous des problèmes : pièces en prise, fourchettes, clouages, mats en un ou deux coups.` },
  { id: 'traps', color: 'var(--blunder)', name: t`Pièges d'ouverture`, start: t`Commencer`,
    // un bouclier : parer l'attaque
    icon: icon('<path d="M12 3l7.500 3v5.500c0 4.500-3.200 8-7.500 9.500-4.300-1.500-7.500-5-7.500-9.500V6z"/><path d="M9 12l2.200 2.200L15.200 10"/>'),
    desc: t`Le coach joue les attaques rapides et les pièges classiques : mat du berger, foie frit, canne à pêche. À toi de les parer.` },
  { id: 'endgame', color: 'var(--inaccuracy)', name: t`Finales`, start: t`Commencer`,
    // un drapeau d'arrivée
    icon: icon('<path d="M5 21.500V3.500"/><path d="M5 4.500h13.500l-2.700 4.500 2.700 4.500H5"/><path d="M9.500 4.500v9"/><path d="M5 9h10.800"/>'),
    desc: t`Entraîne-toi aux mats de base et aux finales de pions essentielles.` },
  { id: 'lesson', color: '#b497d6', name: t`Leçons`, start: t`Commencer`,
    // une toque de diplômé
    icon: icon('<path d="M2 9.500l10-5 10 5-10 5z"/><path d="M6.500 11.800v4.200c0 1.500 2.500 2.800 5.500 2.800s5.500-1.300 5.500-2.800v-4.200"/><path d="M22 9.500v5.500"/>'),
    desc: t`De courtes leçons guidées sur les principes du jeu.` },
];

// Niveaux proposés au départ : chacun règle la force de l'adversaire et l'aide du coach.
//   help : aide sur les menaces ; routine : rappel avant chaque coup ; detail : ce que le coach détaille ;
//   maxLine : longueur des suites montrées. « Personnalisé » laisse tout régler à la main.
const LEVEL_TEXT = [
  { name: t`Débutant`, desc: t`Je découvre le jeu. Le coach m'avertit de chaque pièce attaquée et me rappelle quoi regarder avant de jouer.` },
  { name: t`Novice`, desc: t`Je connais les règles et quelques principes. Le coach me fait chercher les pièces attaquées.` },
  { name: t`Joueur de club`, desc: t`Je joue régulièrement. Le coach ne me questionne que sur les menaces graves.` },
  { name: t`Fort joueur`, desc: t`Je veux un adversaire solide, sans aide sur les menaces.` },
  { name: t`Maître`, desc: t`Très peu d'erreurs à exploiter. Le coach détaille même les petits écarts.` },
  { name: t`Grand maître`, desc: t`Presque imbattable.` },
  { name: t`Maximum`, desc: t`Le moteur à pleine puissance.` },
];
// Les réglages d'aide de chaque niveau sont dans coach.js (LEVEL_HELP), où l'outil de test les relit.
const LEVELS = LEVEL_HELP.map((help, i) => ({ ...help, ...LEVEL_TEXT[i] }));

// Applique un niveau : la force de l'adversaire et les réglages d'aide qui vont avec.
function applyLevel(l) {
  settings.profile = null;
  settings.levelSet = true;
  settings.threatHelp = l.help;
  settings.routine = l.routine;
  settings.detail = l.detail;
  settings.maxLine = l.maxLine;
  $('threatHelp').value = l.help;
  $('routineOn').checked = l.routine;
  settings.encourage = !!l.encourage;
  $('encourage').checked = settings.encourage;
  settings.explain = l.explain || 'full';
  settings.stats = !!l.stats;
  $('stats').checked = settings.stats;
  $('detail').value = l.detail;
  $('maxLine').value = l.maxLine;
  $('maxLine').oninput();   // met à jour le libellé et enregistre
  setElo(l.elo);
}
const levelOf = (elo) => eloName(elo).split(' · ')[0];

function setElo(elo) {
  settings.elo = elo;
  $('elo').value = elo;
  $('eloLabel').textContent = eloName(elo);
  renderTags();
  save();
}

// En anglais, zéro prend le pluriel (« 0 puzzles ») ; en français, le singulier.
const plural = (n, one, many) => t`${n} ${n > 1 || (grammar.zeroPlural && n === 0) ? many : one}`;
const capital = (text) => text[0].toUpperCase() + text.slice(1);
const masteredLines = (o) => o.lines.filter((_, i) => ((opProgress[o.id] || {})[i] || {}).status === 'mastered').length;
const solvedIn = (pool) => pool.filter((p) => tacStore.solved[p.id]).length;

function modeProgress(id) {
  if (id === 'coach') {
    const weak = weakestTheme();
    return t`Adversaire : ${eloName(settings.elo)}` + (weak ? ` · ${t`à travailler : ${lower(weak.name)}`}` : '');
  }
  if (id === 'traps') {
    return t`${plural(TRAPS.filter((x) => (trapStore[x.id] || {}).done).length, t`piège déjoué`, t`pièges déjoués`)} sur ${TRAPS.length}`;
  }
  if (id === 'opening') {
    const total = OPENINGS.reduce((sum, o) => sum + o.lines.length, 0);
    const n = OPENINGS.reduce((sum, o) => sum + masteredLines(o), 0);
    // Débutants : les ouvertures passent après les principes, les tactiques et les pièges.
    if (beginner() && !n) return t`Pour plus tard : d'abord les leçons, les tactiques et les pièges`;
    return t`${plural(n, t`variante maîtrisée`, t`variantes maîtrisées`)} sur ${total}`;
  }
  if (id === 'tactics') {
    const due = dueMistakes().length;
    return t`${plural(solvedIn(TAC_ALL), t`problème résolu`, t`problèmes résolus`)} sur ${TAC_ALL.length}`
      + (due ? ` · ${plural(due, t`erreur à revoir`, t`erreurs à revoir`)}` : '');
  }
  if (id === 'endgame') return t`${plural(ENDGAMES.filter((e) => egStore[e.id]).length, t`finale réussie`, t`finales réussies`)} sur ${ENDGAMES.length}`;
  return t`${plural(LESSONS.filter((l) => lesStore[l.id]).length, t`leçon terminée`, t`leçons terminées`)} sur ${LESSONS.length}`;
}

function renderHome() {
  const stash = state.stash;
  const resume = $('homeResume');
  const n = stash ? stash.moves.length : 0;
  resume.hidden = !n;
  if (n) {
    const played = plural(Math.ceil(n / 2), t`coup joué`, t`coups joués`);
    resume.innerHTML = `<span><b>${t`Reprendre ma partie`}</b><small>${stash.player === 'w' ? t`${played} · tu as les Blancs` : t`${played} · tu as les Noirs`}</small></span><span class="go">▶</span>`;
  }
  renderSessionCard();
  const grid = $('modeGrid');
  grid.replaceChildren();
  // Débutants : les modes sont rangés dans l'ordre du parcours, les ouvertures en dernier.
  const order = beginner() ? ['coach', 'lesson', 'tactics', 'endgame', 'traps', 'opening'] : MODES.map((m) => m.id);
  for (const m of order.map((id) => MODES.find((x) => x.id === id))) {
    const b = document.createElement('button');
    b.className = 'mode-card';
    b.innerHTML = `<span class="mode-icon" style="color:${m.color}">${m.icon}</span><span><b>${m.name}</b><span class="desc">${m.desc}</span><small>${modeProgress(m.id)}</small></span>`;
    b.onclick = () => openWizard(m.id);
    grid.appendChild(b);
  }
}

// Affiche l'accueil (ou le jeu). Les réglages suivent : dans l'assistant à l'accueil, à côté de l'échiquier en jeu.
function showHome(on) {
  $('home').hidden = !on;
  document.querySelector('main').hidden = on;
  // L'entête reste en place ; ses outils (accueil, recommencer, réglages) ne servent qu'en jeu.
  $('headTools').classList.toggle('at-home', on);
  $('modeTitle').hidden = on;
  if (on) {
    closeWizard();
    renderHome();
    window.scrollTo(0, 0);
  } else {
    wiz = null;
    $('settingsSlot').appendChild($('settings'));
  }
  renderSession();
}

function goHome() {
  // Déjà à l'accueil : le lien ramène simplement au choix du mode.
  if (!$('home').hidden) { closeWizard(); return; }
  abortAsync();
  stopDemo();
  stopSpeaking();
  if (state.mode === 'coach') state.stash = gameSnap();
  state.phase = 'over';
  state.settingsOpen = false;
  showHome(true);
}

// ---------- Parcours et séance du jour ----------

// Débutant ou novice : le parcours passe avant le choix libre, et les ouvertures viennent en dernier.
const beginner = () => settings.levelSet && settings.elo < 1400;
const trapsDone = () => TRAPS.filter((x) => (trapStore[x.id] || {}).done).length;

// Ouverture du parcours pour une couleur : celle qui est choisie si elle convient, sinon la plus avancée.
function pathOpening(color) {
  const list = OPENINGS.filter((o) => o.color === color);
  const ratio = (o) => masteredLines(o) / o.lines.length;
  return list.find((o) => o.id === settings.opening && ratio(o) < 1) || [...list].sort((a, b) => ratio(b) - ratio(a))[0];
}

// Pour un élément du parcours (js/path.js) : son libellé, où il en est, et comment le lancer.
function pathInfo(it) {
  if (it.kind === 'lesson') {
    const l = LESSONS.find((x) => x.id === it.id);
    return { label: t`Leçon : ${l.title}`, done: !!lesStore[l.id], go: ['lesson', { item: l }] };
  }
  if (it.kind === 'endgame') {
    const e = ENDGAMES.find((x) => x.id === it.id);
    return { label: t`Finale : ${e.name}`, done: !!egStore[e.id], go: ['endgame', { item: e }] };
  }
  if (it.kind === 'tactics') {
    const n = Math.min(it.n, solvedIn(tacPool(it.theme)));
    const name = it.theme === 'mix' ? t`mélange de tous les thèmes` : lower(THEMES[it.theme].name);
    return { label: t`Tactique : ${name}`, done: n >= it.n, count: [n, it.n], go: ['tactics', { theme: it.theme }] };
  }
  if (it.kind === 'traps') {
    const total = Math.min(it.n, TRAPS.length);
    const n = Math.min(total, trapsDone());
    return { label: t`Pièges d'ouverture : ${total} à déjouer`, done: n >= total, count: [n, total], go: ['traps', { item: nextTrap() }] };
  }
  const o = pathOpening(it.color);
  const n = masteredLines(o);
  return {
    label: t`Ouverture : ${o.name}`,
    done: n >= o.lines.length, count: [n, o.lines.length],
    go: ['opening', { opening: o.id, stage: o.lines.every((_, i) => ((opProgress[o.id] || {})[i] || {}).status) ? 'practice' : 'learn' }],
  };
}

// Prochain élément du parcours qui n'est pas encore fait (null : tout est fait).
function nextPathItem() {
  for (let s = 0; s < PATH.length; s++) {
    for (let i = 0; i < PATH[s].items.length; i++) {
      if (!pathInfo(PATH[s].items[i]).done) return { s, i };
    }
  }
  return null;
}

// Séance du jour : trois temps courts. On retrouve de mémoire ce qui est à revoir, on apprend une
// seule chose nouvelle (la suivante du parcours), puis on joue une partie pour l'appliquer.
const SES_KEY = storeKey('echecs-seance');
const session = loadStore(SES_KEY);   // { day, on, at, steps: [{ kind, done, count, target, src, id, ref }] }
const SESSION_REVIEWS = 5;            // révisions par séance, au plus
const SESSION_PUZZLES = 5;            // problèmes d'un thème nouveau par séance

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

// Ce qu'il y a à revoir, par ordre de priorité : tes erreurs de partie, les problèmes, un piège, une ouverture.
function reviewSource() {
  const mistakes = dueMistakes().length;
  if (mistakes) return { src: 'mistakes', n: mistakes };
  const puzzles = TAC_ALL.filter((p) => tacStore.retry.includes(p.id) || isDue(tacStore.rev[p.id])).length;
  if (puzzles) return { src: 'tactics', n: puzzles };
  const trap = TRAPS.find((x) => trapStatus(x)[0] === 'review');
  if (trap) return { src: 'trap', n: 1, id: trap.id };
  const opening = OPENINGS.find((o) => o.lines.some((_, i) => {
    const p = (opProgress[o.id] || {})[i];
    return !!p && lineStatus(p) === 'review';
  }));
  return opening ? { src: 'opening', n: 1, id: opening.id } : null;
}

function todaySession() {
  if (session.day === today() && Array.isArray(session.steps)) return session;
  const review = reviewSource();
  const next = nextPathItem();
  const steps = [];
  if (review) steps.push({ kind: 'review', src: review.src, id: review.id || null, target: Math.min(SESSION_REVIEWS, review.n), count: 0, done: false });
  // Rien à revoir : quelques problèmes mélangés pour se mettre en route (sauf la toute première fois).
  else if (solvedIn(TAC_ALL) || allMistakes().length) steps.push({ kind: 'warmup', target: 3, count: 0, done: false });
  steps.push({ kind: 'new', ref: next ? [next.s, next.i] : null, count: 0, done: false });
  steps.push({ kind: 'game', done: false });
  session.day = today();
  session.on = false;
  session.at = 0;
  session.steps = steps;
  saveStore(SES_KEY, session);
  return session;
}

const stepItem = (step) => (step.ref ? PATH[step.ref[0]].items[step.ref[1]] : null);

function stepLabel(step) {
  if (step.kind === 'review') {
    if (step.src === 'mistakes') return t`Révision : ${plural(step.target, t`erreur de partie à revoir`, t`erreurs de partie à revoir`)}`;
    if (step.src === 'tactics') return t`Révision : ${plural(step.target, t`problème à revoir`, t`problèmes à revoir`)}`;
    return step.src === 'trap' ? t`Révision : un piège à déjouer de nouveau` : t`Révision : une ouverture à retrouver de mémoire`;
  }
  if (step.kind === 'warmup') return t`Échauffement : ${step.target} problèmes mélangés`;
  if (step.kind === 'game') return t`Une partie contre le coach, pour appliquer`;
  const it = stepItem(step);
  return it ? t`Nouveau · ${pathInfo(it).label}` : t`Entraînement : ${SESSION_PUZZLES} problèmes mélangés`;
}

// Quitte l'activité en cours (la partie contre le coach est mise de côté) et lance un mode.
function switchTo(mode, choice = {}, resume = false) {
  if ($('home').hidden) {
    abortAsync();
    stopDemo();
    stopSpeaking();
    if (state.mode === 'coach') state.stash = gameSnap();
  }
  launch(mode, choice, resume);
}

// Vrai entre le choix d'une étape de la séance et son lancement : toute autre activité lancée sort de la séance.
let sessionLaunch = false;

function launchStep(step) {
  sessionLaunch = true;
  session.on = true;
  session.at = session.steps.indexOf(step);
  saveStore(SES_KEY, session);
  if (step.kind === 'game') {
    // Pas encore de niveau choisi : l'assistant le demande, puis lance la partie.
    if (!settings.levelSet) { if ($('home').hidden) goHome(); openWizard('coach'); sessionLaunch = true; return; }
    const stash = state.stash;
    let resume = false;
    if (stash && stash.moves.length) {
      const c = new Chess();
      try { for (const san of stash.moves) c.move(san); resume = !c.isGameOver(); } catch { resume = false; }
    }
    return switchTo('coach', {}, resume);
  }
  if (step.kind === 'warmup') return switchTo('tactics', { theme: 'mix' });
  if (step.kind === 'review') {
    if (step.src === 'mistakes') return switchTo('tactics', { theme: 'mine' });
    if (step.src === 'tactics') return switchTo('tactics', { theme: 'mix', reviewFirst: true });
    if (step.src === 'trap') return switchTo('traps', { item: TRAPS.find((x) => x.id === step.id) || nextTrap() });
    return switchTo('opening', { opening: step.id, stage: 'practice' });
  }
  const it = stepItem(step);
  const [mode, choice] = it ? pathInfo(it).go : ['tactics', { theme: 'mix' }];
  switchTo(mode, choice);
}

// Commence ou poursuit la séance : la première étape qui reste à faire.
function sessionNext() {
  const step = todaySession().steps.find((x) => !x.done);
  if (step) launchStep(step);
  else goHome();
}

// Un exercice vient de se terminer : l'étape en cours de la séance avance.
// type : mistake, tactic, trap, opening, endgame, lesson, game ; none : plus rien à revoir.
function sessionEvent(type) {
  if (!session.on || session.day !== today()) return;
  const step = session.steps[session.at];
  if (!step || step.done) return;
  if (step.kind === 'review') {
    if (['mistake', 'tactic', 'trap', 'opening'].includes(type)) step.count++;
    step.done = step.count >= step.target || type === 'none';
  } else if (step.kind === 'warmup') {
    if (type === 'tactic') step.count++;
    step.done = step.count >= step.target;
  } else if (step.kind === 'new') {
    const it = stepItem(step);
    if (!it || it.kind === 'tactics') {
      if (type === 'tactic') step.count++;
      step.done = step.count >= SESSION_PUZZLES || (!!it && pathInfo(it).done);
    } else if (it.kind === 'opening') step.done = type === 'opening';
    else step.done = pathInfo(it).done;
  } else {
    step.done = type === 'game';
  }
  saveStore(SES_KEY, session);
  renderSession();
}

// Bandeau de la séance, sous les messages du coach : l'étape en cours, puis le bouton pour passer à la suivante.
function renderSession() {
  const el = $('sessionBar');
  const on = !!session.on && session.day === today() && $('home').hidden;
  el.hidden = !on;
  if (!on) return;
  const steps = session.steps;
  const step = steps[session.at];
  const left = steps.some((x) => !x.done);
  const text = document.createElement('span');
  const b = document.createElement('button');
  if (!step.done) {
    const count = step.target ? ` (${t`${step.count} sur ${step.target}`})` : '';
    text.textContent = t`Séance du jour · étape ${session.at + 1} sur ${steps.length} · ${stepLabel(step)}` + count;
    b.textContent = t`Passer`;
    b.className = 'ghost';
    b.title = t`Passer cette étape de la séance`;
    b.onclick = () => { step.done = true; saveStore(SES_KEY, session); sessionNext(); };
  } else if (left) {
    text.textContent = t`Étape ${session.at + 1} sur ${steps.length} terminée.`;
    b.textContent = t`Suite de la séance`;
    b.className = 'primary';
    b.onclick = sessionNext;
  } else {
    text.textContent = t`Séance du jour terminée. Bravo, à demain !`;
    b.textContent = t`Accueil`;
    b.onclick = () => { session.on = false; saveStore(SES_KEY, session); goHome(); };
  }
  el.replaceChildren(text, b);
}

// Carte de la séance du jour, en haut de l'accueil.
function renderSessionCard() {
  const s = todaySession();
  const box = $('homeSession');
  const idx = s.steps.findIndex((x) => !x.done);
  const started = s.steps.some((x) => x.done || x.count);
  box.innerHTML = `<div class="session-head"><b>${t`Séance du jour`}</b><small>${t`Environ 15 minutes : on révise, on apprend une chose, puis on joue.`}</small></div>`
    + `<ol class="session-steps">${s.steps.map((x, i) => `<li class="${x.done ? 'done' : i === idx ? 'current' : ''}">${stepLabel(x)}</li>`).join('')}</ol>`
    + (idx < 0 ? `<p class="session-done">${t`Séance terminée pour aujourd'hui. Bravo, à demain !`}</p>` : '');
  const row = document.createElement('div');
  row.className = 'session-actions';
  if (idx >= 0) {
    const go = document.createElement('button');
    go.className = 'primary';
    go.textContent = started ? t`Continuer la séance` : t`Commencer la séance`;
    go.onclick = sessionNext;
    row.appendChild(go);
  }
  const path = document.createElement('button');
  path.textContent = t`Mon parcours et mes progrès`;
  path.onclick = openPath;
  row.appendChild(path);
  box.appendChild(row);
}

// Parcours : les étapes dans l'ordre, avec ce qui est fait, et les progrès thème par thème.
function openPath() {
  $('homeMenu').hidden = true;
  $('pathBox').hidden = false;
  renderPath();
  window.scrollTo(0, 0);
}

function renderPath() {
  const box = $('pathBody');
  box.replaceChildren();
  const next = nextPathItem();
  const add = (tag, cls, html) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    el.innerHTML = html;
    box.appendChild(el);
    return el;
  };
  PATH.forEach((stage, s) => {
    const infos = stage.items.map(pathInfo);
    const done = infos.filter((x) => x.done).length;
    add('h3', 'path-stage', `<span>${stage.name}</span><span class="tag-pill${done === infos.length ? ' done' : ''}">${done}/${infos.length}</span>`);
    add('p', 'wiz-sub', stage.goal);
    const list = add('div', 'list', '');
    infos.forEach((info, i) => {
      const here = !!next && next.s === s && next.i === i;
      const status = info.done ? t`Fait` : info.count && info.count[0] ? `${info.count[0]}/${info.count[1]}` : here ? t`Tu es ici` : t`À faire`;
      const b = document.createElement('button');
      b.className = 'line-item' + (here ? ' current' : '');
      b.innerHTML = `<span>${info.label}</span><span class="status ${info.done ? 'mastered' : here || (info.count && info.count[0]) ? 'learning' : 'new'}">${status}</span>`;
      b.onclick = () => launch(...info.go);
      list.appendChild(b);
    });
  });
  add('h3', 'path-stage', `<span>${t`Mes progrès`}</span>`);
  const trends = themeTrends();
  if (!trends) {
    add('p', 'wiz-sub', t`Joue encore quelques parties contre le coach : je comparerai ici tes erreurs d'une partie à l'autre, thème par thème.`);
    return;
  }
  add('p', 'wiz-sub', t`Erreurs par partie dans tes ${trends.k} dernières parties, comparées aux ${trends.k} précédentes. Moins il y en a, mieux c'est.`);
  const list = add('div', 'list trends', '');
  for (const r of trends.rows) {
    const cls = r.recent < r.before - 0.15 ? 'better' : r.recent > r.before + 0.15 ? 'worse' : '';
    const row = document.createElement('div');
    row.className = `trend ${cls}`;
    row.innerHTML = `<span>${r.name}</span><span><b>${num1(r.recent)}</b> <small>${t`avant : ${num1(r.before)}`}</small>${cls === 'better' ? ` <i>${t`en progrès`}</i>` : ''}</span>`;
    list.appendChild(row);
  }
}

// Étapes de l'assistant : seulement les choix indispensables pour démarrer chaque mode.
let wiz = null;

function wizardSteps(mode, c) {
  if (mode === 'coach') {
    return [
      {
        title: t`Quel est ton niveau ?`,
        sub: t`Le niveau règle la force de ton adversaire et l'aide du coach. Tu pourras tout changer en cours de partie avec la roue dentée.`,
        options: () => [
          ...LEVELS.map((l) => ({ value: l.elo, label: l.name, desc: l.desc, tag: l.elo < 3200 ? `~${l.elo}` : '' })),
          { value: 'custom', label: t`Personnalisé`, desc: t`Je règle tout moi-même : force de l'adversaire, aide sur les menaces, détail des explications.`, stay: true },
        ],
        get: () => (settings.profile === 'custom' ? 'custom' : (LEVELS.find((l) => levelOf(l.elo) === levelOf(settings.elo)) || {}).elo),
        set: (v) => {
          if (v === 'custom') {
            // Tous les réglages s'affichent sous les choix ; « Suivant » continue.
            settings.profile = 'custom';
            settings.levelSet = true;
            $('wizAdvanced').hidden = false;
            save();
          } else {
            applyLevel(LEVELS.find((l) => l.elo === v));
          }
        },
      },
      {
        title: t`Avec quelle couleur veux-tu jouer ?`,
        sub: t`Les Blancs jouent toujours le premier coup.`,
        options: () => [
          { value: 'w', label: t`Blancs`, desc: t`Tu commences la partie.` },
          { value: 'b', label: t`Noirs`, desc: t`Ton adversaire commence.` },
          { value: 'r', label: t`Au hasard`, desc: t`Le sort décide.` },
        ],
        get: () => settings.color,
        set: (v) => { settings.color = v; $('color').value = v; save(); },
      },
    ];
  }
  if (mode === 'opening') {
    c.opening = (OPENINGS.find((o) => o.id === settings.opening) || OPENINGS[0]).id;
    c.stage = state.op ? state.op.stage : 'learn';
    return [
      {
        title: t`Quelle ouverture veux-tu travailler ?`,
        sub: t`Chaque ouverture se joue avec une couleur précise.`
          + (beginner() ? ` ${t`Conseil du coach : à ton niveau, les leçons, les tactiques et les pièges rapportent plus que la mémorisation. Les ouvertures viendront ensuite.`}` : ''),
        options: () => OPENINGS.map((o) => ({
          value: o.id, label: o.name, desc: o.color === 'w' ? t`Avec les Blancs` : t`Avec les Noirs`,
          tag: `${masteredLines(o)}/${o.lines.length}`, done: masteredLines(o) === o.lines.length,
        })),
        get: () => c.opening,
        set: (v) => { c.opening = v; },
      },
      {
        title: t`Comment veux-tu la travailler ?`,
        sub: t`Commence par apprendre, puis pratique jusqu'à maîtriser chaque variante.`,
        options: () => [
          { value: 'learn', label: t`Apprendre`, desc: t`Le coach montre chaque coup avec une flèche et l'explique.` },
          { value: 'practice', label: t`Pratiquer`, desc: t`À toi de retrouver les coups de mémoire, sans flèche.` },
        ],
        get: () => c.stage,
        set: (v) => { c.stage = v; },
      },
    ];
  }
  if (mode === 'traps') {
    c.item = state.trap && state.trap.random ? 'random' : (state.trap && state.trap.item) || nextTrap();
    return [{
      title: t`Quel piège veux-tu apprendre à déjouer ?`,
      sub: t`Le coach joue l'attaque. Si tu tombes dans le piège, il te montre pourquoi, puis tu reprends ton coup.`,
      options: () => [
        { value: 'random', label: t`Au hasard`, desc: t`Un piège tiré au sort, sans te dire lequel : comme en vraie partie.` },
        ...TRAPS.map((x) => ({
          value: x, label: x.name, desc: x.color === 'w' ? t`Avec les Blancs` : t`Avec les Noirs`,
          tag: trapStatus(x)[1], done: trapStatus(x)[0] === 'mastered',
        })),
      ],
      get: () => c.item,
      set: (v) => { c.item = v; },
    }];
  }
  if (mode === 'tactics') {
    c.theme = ['mix', 'mine'].includes(tacStore.theme) || THEMES[tacStore.theme] ? tacStore.theme : 'mix';
    const tag = (pool) => `${solvedIn(pool)}/${pool.length}`;
    return [{
      title: t`Quel thème veux-tu travailler ?`,
      sub: t`La difficulté suit tes résultats : elle monte quand tu trouves du premier coup, redescend quand tu bloques. Les problèmes ratés reviennent plus tard.`,
      options: () => [
        { value: 'mix', label: t`Mélange de tous les thèmes`, desc: t`Sans savoir à l'avance quoi chercher, comme en partie.`, tag: tag(TAC_ALL) },
        { value: 'mine', label: t`Mes erreurs à revoir`, desc: t`Les positions de tes parties où tu t'es trompé, reposées jusqu'à ce que tu les réussisses.`, tag: `${dueMistakes().length}` },
        ...Object.entries(THEMES).map(([id, th]) => ({ value: id, label: th.name, desc: capital(th.explain), tag: tag(TAC_BY_THEME[id] || []) })),
      ],
      get: () => c.theme,
      set: (v) => { c.theme = v; },
    }];
  }
  if (mode === 'endgame') {
    c.item = (state.eg && state.eg.item) || ENDGAMES.find((e) => !egStore[e.id]) || ENDGAMES[0];
    return [{
      title: t`Quelle finale veux-tu travailler ?`,
      sub: t`Tu joues les Blancs. Le coach défend du mieux possible.`,
      options: () => ENDGAMES.map((e) => ({
        value: e, label: e.name, desc: e.goal === 'mate' ? t`Objectif : mater le roi noir.` : t`Objectif : amener ton pion à dame.`,
        tag: egStore[e.id] ? t`Réussie` : t`À faire`, done: !!egStore[e.id],
      })),
      get: () => c.item,
      set: (v) => { c.item = v; },
    }];
  }
  c.item = (state.les && state.les.lesson) || LESSONS.find((l) => !lesStore[l.id]) || LESSONS[0];
  return [{
    title: t`Quelle leçon veux-tu suivre ?`,
    sub: t`Chaque leçon alterne explications, questions et coups à trouver.`,
    options: () => LESSONS.map((l) => ({
      value: l, label: l.title, desc: plural(l.steps.length, t`étape`, t`étapes`),
      tag: lesStore[l.id] ? t`Terminée` : t`À faire`, done: !!lesStore[l.id],
    })),
    get: () => c.item,
    set: (v) => { c.item = v; },
  }];
}

function openWizard(mode) {
  sessionLaunch = false;
  const choice = {};
  wiz = { mode, step: 0, choice, steps: wizardSteps(mode, choice), busy: false };
  // Les options avancées sont les réglages du jeu ; hors du mode coach, seules celles de la voix s'appliquent.
  const adv = $('wizAdvanced');
  const card = $('settings');
  adv.appendChild(card);
  // Avec le niveau « Personnalisé », les réglages restent affichés.
  adv.hidden = !(mode === 'coach' && settings.profile === 'custom');
  adv.classList.toggle('exercise', mode !== 'coach');
  $('homeMenu').hidden = true;
  $('wizard').hidden = false;
  renderWizard();
  window.scrollTo(0, 0);
}

function closeWizard() {
  wiz = null;
  $('wizard').hidden = true;
  $('pathBox').hidden = true;
  $('homeMenu').hidden = false;
  renderHome();
}

function renderWizard() {
  const { mode, step, steps } = wiz;
  const m = MODES.find((x) => x.id === mode);
  const s = steps[step];
  const last = step === steps.length - 1;
  $('wizSteps').textContent = m.name + (steps.length > 1 ? ` · ${t`étape ${step + 1} sur ${steps.length}`}` : '');
  $('wizTitle').textContent = s.title;
  $('wizSub').textContent = s.sub || '';
  const current = s.get();
  const box = $('wizOptions');
  box.replaceChildren();
  for (const o of s.options()) {
    const b = document.createElement('button');
    b.className = 'wiz-option' + (o.value === current ? ' selected' : '');
    b.setAttribute('aria-pressed', o.value === current);
    b.innerHTML = `<span><b>${o.label}</b>${o.desc ? `<small>${o.desc}</small>` : ''}</span>${o.tag ? `<span class="tag-pill${o.done ? ' done' : ''}">${o.tag}</span>` : ''}`;
    b.onclick = () => {
      s.set(o.value);
      if (!last && !o.stay) wiz.step++;
      renderWizard();
    };
    box.appendChild(b);
  }
  const open = !$('wizAdvanced').hidden;
  $('wizAdvToggle').textContent = open ? t`Masquer les options avancées` : t`Afficher les options avancées`;
  $('wizAdvToggle').setAttribute('aria-expanded', open);
  $('wizPrev').hidden = step === 0;
  const next = $('wizNext');
  next.textContent = wiz.busy ? t`Chargement du moteur…` : last ? m.start : t`Suivant`;
  next.disabled = wiz.busy || (last && s.get() == null);
}

function wizardNext() {
  if (!wiz || wiz.busy) return;
  if (wiz.step < wiz.steps.length - 1) { wiz.step++; renderWizard(); return; }
  launch(wiz.mode, wiz.choice);
}

function wizardPrev() {
  if (!wiz || wiz.busy) return;
  if (wiz.step === 0) { closeWizard(); return; }
  wiz.step--;
  renderWizard();
}

function wizardKey(e) {
  if (!wiz || e.target.closest('input, select, textarea, button')) {
    if (wiz && e.key === 'Escape') wizardPrev();
    return;
  }
  if (e.key === 'Enter') wizardNext();
  if (e.key === 'Escape') wizardPrev();
}

// Démarre un mode avec les choix de l'assistant (resume : reprendre la partie mise de côté).
let launching = false;
async function launch(mode, choice = {}, resume = false) {
  if (launching) return;
  // Une activité choisie hors de la séance du jour (accueil, parcours, exercice proposé par le coach) n'en fait
  // pas partie : elle ne fait pas avancer ses étapes. Exception : reprendre sa partie pendant l'étape « partie ».
  const fromSession = sessionLaunch;
  sessionLaunch = false;
  const current = Array.isArray(session.steps) ? session.steps[session.at] : null;
  const sameGame = mode === 'coach' && current && current.kind === 'game' && !current.done;
  // De même quand la séance est finie : son bandeau ne suit pas dans l'activité suivante.
  if (session.on && ((!fromSession && !sameGame) || !session.steps.some((x) => !x.done))) { session.on = false; saveStore(SES_KEY, session); }
  launching = true;
  if (wiz) { wiz.busy = true; renderWizard(); }
  const ok = await engineReady;
  launching = false;
  if (wiz) { wiz.busy = false; renderWizard(); }
  if (!ok) { showHome(true); return; }
  abortAsync();
  showHome(false);
  applyMode(mode);
  if (mode === 'coach') {
    settings.levelSet = true;
    if (resume && state.stash) restoreCoach();
    else { state.stash = null; newGame(); }
  } else if (mode === 'opening') {
    const opening = OPENINGS.find((o) => o.id === choice.opening) || OPENINGS[0];
    settings.opening = opening.id;
    save();
    state.op = { opening, stage: choice.stage || 'learn', line: null, errors: 0, tries: 0, prefix: '' };
    $('openingSelect').value = opening.id;
    startOpening();
  } else if (mode === 'tactics') {
    tacStore.theme = choice.theme || 'mix';
    saveStore(TAC_KEY, tacStore);
    if (state.tac) { state.tac.theme = tacStore.theme; state.tac.puzzle = null; }
    enterTactics(choice);
    $('tacTheme').value = tacStore.theme;
  } else if (mode === 'traps') {
    if (choice.item === 'random') startTrap(null, true, true);
    else startTrap(choice.item, false);
  } else if (mode === 'endgame') {
    startEndgame(choice.item);
  } else {
    startLesson(choice.item);
  }
}

// Nom affiché d'un profil. Le tout premier, s'il n'a jamais été nommé, s'appelle « Joueur 1 » dans la langue du moment.
const nameOf = (p) => p.name || t`Joueur 1`;

// Profils (facultatifs) : sur un appareil partagé, chacun retrouve ses réglages et sa progression.
// form : null, 'add' (nouveau profil), 'rename' ou 'remove' (confirmation).
function renderProfiles(form = null) {
  const box = $('profilePanel');
  const list = profiles();
  const me = currentProfile();
  box.replaceChildren();
  const button = (text, onClick, cls = '') => {
    const b = document.createElement('button');
    b.className = `profile-item ${cls}`;
    b.textContent = text;
    b.onclick = onClick;
    box.appendChild(b);
    return b;
  };
  const row = () => {
    const d = document.createElement('div');
    d.className = 'profile-row';
    box.appendChild(d);
    return d;
  };
  // Dans l'entête : le nom du profil actif (ou « Profil » tant qu'il n'y en a aucun).
  $('profileName').textContent = me ? nameOf(me) : t`Profil`;
  $('btnProfile').classList.toggle('anon', !me);   // sans profil, le libellé disparaît sur petit écran
  if (me) $('homeTitle').textContent = t`Bonjour ${nameOf(me)} ! Que veux-tu faire aujourd'hui ?`;
  if (form === 'add' || form === 'rename' || form === 'name') {
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 30;
    input.className = 'profile-name';
    input.autocomplete = 'off';   // ce n'est pas un formulaire d'identité : pas de remplissage automatique
    input.placeholder = t`Prénom`;
    input.setAttribute('aria-label', t`Prénom`);
    if (form === 'rename') input.value = nameOf(me);
    const ok = () => {
      if (!input.value.trim()) { input.focus(); return; }
      if (form === 'add') addProfile(input.value);   // recharge la page
      else if (form === 'name') { nameSession(input.value); renderProfiles(); }
      else { renameProfile(input.value); renderProfiles(); }
    };
    input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') ok(); if (e.key === 'Escape') renderProfiles(); };
    box.appendChild(input);
    const actions = row();
    actions.append(button(t`Annuler`, () => renderProfiles()), button(t`OK`, ok, 'primary'));
    input.focus();
    return;
  }
  if (form === 'remove') {
    const p = document.createElement('p');
    p.className = 'profile-ask';
    p.textContent = t`Supprimer le profil ${nameOf(me)}, avec ses réglages et toute sa progression ?`;
    box.appendChild(p);
    const actions = row();
    actions.append(button(t`Annuler`, () => renderProfiles()), button(t`Supprimer`, () => removeProfile(), 'danger'));   // recharge la page
    return;
  }
  if (!list.length) {
    const p = document.createElement('p');
    p.className = 'profile-ask';
    p.textContent = t`Sur un appareil partagé, chaque joueur garde ses réglages et sa progression`;
    box.appendChild(p);
    // Pas encore de profil : on peut donner un nom à la session en cours (ses données sont gardées),
    // ou ajouter un autre joueur, qui repart de zéro.
    button(t`Nommer ma session`, () => renderProfiles('name'));
    button(t`Ajouter un profil`, () => renderProfiles('add'));
    return;
  }
  for (const p of list) {
    const b = button(nameOf(p), () => (p === me ? toggleProfileMenu(false) : switchProfile(p.id)), p === me ? 'current' : '');
    b.setAttribute('aria-pressed', p === me);
  }
  box.appendChild(document.createElement('hr'));
  button(t`Ajouter un profil`, () => renderProfiles('add'));
  button(t`Renommer`, () => renderProfiles('rename'));
  button(t`Supprimer`, () => renderProfiles('remove'));
}

// Menu des profils, en haut à droite : le bouton montre le profil actif, le panneau permet d'en changer,
// d'en ajouter un, de le renommer ou de le supprimer.
function toggleProfileMenu(open = $('profilePanel').hidden) {
  if (open) renderProfiles();   // toujours rouvert sur la liste, jamais sur un formulaire resté en plan
  $('profilePanel').hidden = !open;
  $('btnProfile').setAttribute('aria-expanded', open);
}

// Sur téléphone, les outils de l'entête (accueil, nouvelle partie, réglages) se rangent dans un menu hamburger.
function toggleHeadMenu(open = !$('headTools').classList.contains('open')) {
  $('headTools').classList.toggle('open', open);
  $('btnMenu').setAttribute('aria-expanded', open);
}

// Bouton Retour d'Android (app) : il ferme d'abord la fenêtre ouverte (À propos, réglages), puis revient à
// l'accueil (en gardant la partie, comme le bouton Accueil) ; à l'accueil, il ferme l'assistant de partie,
// et seulement ensuite l'app. Sans cela, Retour quittait l'app au milieu d'une partie.
const capApp = globalThis.Capacitor && globalThis.Capacitor.Plugins && globalThis.Capacitor.Plugins.App;
if (capApp && globalThis.Capacitor.getPlatform && globalThis.Capacitor.getPlatform() === 'android') {
  capApp.addListener('backButton', () => {
    const about = document.getElementById('aboutModal');
    if (about && !about.hidden) { document.getElementById('aboutClose').click(); return; }
    if (!$('home').hidden) {
      if (wiz) { closeWizard(); return; }
      capApp.exitApp();
      return;
    }
    goHome();
  });
}

// Dans l'app iOS, pincer l'écran ne zoome pas la page : sans barre d'adresse, on ne peut pas en ressortir facilement.
for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, (e) => e.preventDefault());

function initHome() {
  renderProfiles();
  $('btnProfile').onclick = () => { toggleHeadMenu(false); toggleProfileMenu(); };
  $('btnMenu').onclick = () => { toggleProfileMenu(false); toggleHeadMenu(); };
  // Le menu se referme après un choix, ou d'un toucher ailleurs
  document.addEventListener('click', (e) => { if (!$('btnMenu').contains(e.target)) toggleHeadMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleHeadMenu(false); });
  document.addEventListener('click', (e) => { if (!$('profileMenu').contains(e.target) && e.target.isConnected) toggleProfileMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('profilePanel').hidden) toggleProfileMenu(false); });
  $('homeResume').onclick = () => launch('coach', {}, true);
  $('pathBack').onclick = closeWizard;
  $('wizBack').onclick = closeWizard;
  $('wizPrev').onclick = wizardPrev;
  $('wizNext').onclick = wizardNext;
  $('wizAdvToggle').onclick = () => {
    $('wizAdvanced').hidden = !$('wizAdvanced').hidden;
    renderWizard();
  };
}

// Le moteur se charge pendant que tu choisis quoi faire à l'accueil.
async function loadEngines() {
  try {
    const engines = await pickEngine();
    if (!engines.fast) { PRE_DEPTH = 14; MIN_PRE_DEPTH = 10; THREAT_DEPTH = 8; } // moteur JavaScript : plus lent
    coach = engines.create();
    opponent = engines.create();
    await Promise.all([coach.ready, opponent.ready]);
    coach.configure('setoption name Hash value 64');
    return true;
  } catch (err) {
    console.error(err);
    return false;
  }
}
let engineReady = null;

function start() {
  translatePage();   // textes écrits en dur dans index.html, avant le premier affichage
  initControls();
  initHome();
  $('evalbar').classList.toggle('flipped', flipped());
  state.phase = 'over';
  showHome(true);
  const status = $('homeStatus');
  status.textContent = t`Chargement du moteur d'échecs…`;
  engineReady = loadEngines();
  engineReady.then((ok) => {
    status.textContent = ok ? '' : t`Impossible de charger le moteur d'échecs. Vérifie ta connexion, puis recharge la page.`;
    status.classList.toggle('error', !ok);
  });
}

start();
initChat();
