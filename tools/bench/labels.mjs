// Étiquettes pédagogiques : un jeu d'évaluation du sélecteur du coach v2 (select dans js/coach2.js).
//
// Pour un échantillon de coups imprécis ou faux du corpus, on écrit la position, les deux suites du moteur et
// les affirmations vérifiées (facts) entre lesquelles le coach choisit. Une IA (ou une personne) indique la plus
// utile à dire à un élève de ce niveau, juge le texte du coach et nomme ce qui manque. Ensuite, à chaque
// changement du coach, on mesure si son choix rejoint ces étiquettes. Les étiquettes ne servent qu'à mesurer ;
// un modèle appris ne viendrait qu'ensuite, et resterait obligé de choisir parmi des affirmations vérifiées.
//
//   node tools/bench/labels.mjs export --n 150 --out tools/bench/labels/lot-1.json
//   node tools/bench/labels.mjs score tools/bench/labels/lot-1.json [autres lots…]
//
// Fichier d'étiquettes : à côté du lot, même nom en .labels.json : [{ id, best, text, missing, note }]
//   best : la clé (k) de l'affirmation à dire en premier, ou null si aucune ne convient ;
//   text : 'bon', 'trop long', 'trop technique', 'flou' ou 'faux' (le texte du coach au moment de l'export) ;
//   missing : ce qui manque, en un mot-clé (voir MISSING), ou null.
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { CachedEngine } from './engine.mjs';
import { Chess, before, after, says } from './coach-turn.mjs';
import { CORPUS_DIR } from './scenarios.mjs';

const { fmtScore, playLine, frSan, scoreToCp } = await import(new URL('../../js/coach.js', import.meta.url));

export const MISSING = ['menace', 'plan', 'roi', 'structure', 'activite', 'finale', 'ouverture', 'tactique', 'rien'];
const [mode, ...rest] = process.argv.slice(2);
const opt = (name, dflt = null) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : dflt; };

// Hasard reproductible (comme run.mjs) : félicitations tirées au hasard, et échantillon.
function seed(n) {
  let s = (n * 2654435761) >>> 0 || 1;
  Math.random = () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const hash = (str) => { let h = 0; for (const c of str) h = (h * 31 + c.charCodeAt(0)) | 0; return h; };

// Description neutre d'une affirmation (pas le texte du coach), pour que l'étiqueteur juge le fond.
const NAMES = { p: 'pion', n: 'cavalier', b: 'fou', r: 'tour', q: 'dame', k: 'roi' };
function describe(c) {
  const at = (i) => `demi-coup ${i + 1} de la suite jouée`;
  switch (c.type) {
    case 'mate_allowed': return `le coup permet un mat en ${c.n} (premier coup adverse : ${frSan(c.first.san)})`;
    case 'mate_missed': return `le joueur avait un mat en ${c.n} (${frSan(c.best.san)})`;
    case 'piece_lost': return `le joueur perd son ${NAMES[c.piece]} (${frSan(c.by.san)}, ${at(c.at)}) ; cause : ${c.cause}${c.key ? `, coup clé ${frSan(c.key.san)}` : ''}${c.back ? ` ; il récupère un ${NAMES[c.back]}` : ''}`;
    case 'recapture_missed': return `le joueur pouvait reprendre le ${NAMES[c.piece]} en ${c.square} (${frSan(c.best.san)})`;
    case 'missed_motif': return `le meilleur coup ${frSan(c.best.san)} était un motif (${c.kind}) qui gagnait du matériel`;
    case 'missed_capture': return `le joueur pouvait prendre le ${NAMES[c.piece]} adverse en ${c.square}${c.free ? ' (non défendu)' : ''} avec ${frSan(c.best.san)}`;
    case 'missed_gain': return `${frSan(c.best.san)} gagnait du matériel${c.top ? ` (un ${NAMES[c.top]})` : ''}`;
    case 'position_worse': return `pas de perte de matériel mais la position se dégrade${c.pos ? ` (${c.pos.kind})` : ''}`;
    case 'threat_ignored': return `la menace adverse ${c.san ? frSan(c.san) : ''} existait avant le coup${c.announced ? ' et le coach l\'avait signalée' : ''}`;
    case 'opportunity_missed': return 'l\'adversaire venait de se tromper (occasion signalée par le coach)';
    case 'promotion_allowed': return `un pion adverse va à dame en ${c.square} (${frSan(c.by.san)}, ${at(c.at)})`;
    case 'fork_allowed': return `fourchette adverse permise : ${frSan(c.by.san)} attaque ${c.targets.join(' et ')} (${at(c.at)})`;
    case 'opening_fault': return `faute d'ouverture du coup joué (${c.fault})`;
    case 'best_idea': return `idée du meilleur coup (${c.kind}) : ${c.text.replace(/<[^>]+>/g, '')}`;
    default: return c.type;
  }
}
const CANDIDATE = new Set(['mate_allowed', 'mate_missed', 'piece_lost', 'recapture_missed', 'missed_motif', 'missed_capture', 'missed_gain', 'position_worse', 'threat_ignored', 'opportunity_missed', 'promotion_allowed', 'best_idea', 'fork_allowed', 'opening_fault']);

// Rejoue le corpus avec le coach v2 et appelle visit(item) pour chaque coup imprécis ou faux qui a au moins une
// affirmation candidate. only : ensemble d'identifiants à garder (score), ou null.
async function replay(visit, only = null) {
  const files = (await readdir(CORPUS_DIR)).filter((f) => f.endsWith('.json')).sort();
  for (const f of files) {
    const g = JSON.parse(await readFile(join(CORPUS_DIR, f), 'utf8'));
    if (only && ![...only].some((id) => id.startsWith(`${g.id}|`))) continue;
    const engine = new CachedEngine(null, g.cache);
    const chess = new Chess();
    let expected = null;
    const memory = {};
    for (const uci of g.moves) {
      const ply = chess.history().length;
      if (chess.turn() !== g.color) { chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); continue; }
      const hist = chess.history({ verbose: true });
      const { threatRes, pre } = await before(engine, chess);
      const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      const post = await after(engine, chess, pre, uci);
      seed(hash(`${g.id}:${ply}:${g.level}`));
      const out = says({ hist, move, chessAfter: chess, threatRes, pre, post }, g.level, expected, 2, memory);
      const v = out.verdict;
      expected = v ? scoreToCp(v.playedScore) : null;
      const id = `${g.id}|${ply}|${g.level}`;
      if (!v || v.cls === 'best' || v.cls === 'good' || (only && !only.has(id))) continue;
      const cands = (v.claims || []).filter((c) => CANDIDATE.has(c.type));
      if (!cands.length) continue;
      visit({ id, g, ply, move, pre, post, v, out, cands });
    }
  }
}

if (mode === 'export') {
  const n = +opt('n', 150);
  const outFile = opt('out', 'tools/bench/labels/lot-1.json');
  const all = [];
  await replay((x) => all.push(x));
  // Échantillon stratifié : autant que possible de chaque niveau et de chaque type d'affirmation principale.
  seed(12345);
  const groups = {};
  for (const x of all) {
    const key = `${x.v.explain}|${(x.v.said || ['?'])[0]}`;
    (groups[key] = groups[key] || []).push(x);
  }
  for (const list of Object.values(groups)) list.sort(() => Math.random() - 0.5);
  const picked = [];
  const keys = Object.keys(groups).sort();
  while (picked.length < n && keys.some((k) => groups[k].length)) {
    for (const k of keys) if (groups[k].length && picked.length < n) picked.push(groups[k].pop());
  }
  const items = picked.map((x) => {
    const best = playLine(x.move.before, x.pre.pv, 8);
    const played = x.post ? playLine(x.move.after, x.post.pv, 8) : null;
    return {
      id: x.id,
      niveau: { simple: 'débutant (environ 800 Elo, souvent un enfant)', medium: 'novice (environ 1200 Elo)', full: 'joueur de club ou plus fort' }[x.v.explain],
      fen: x.move.before,
      joue: frSan(x.move.san),
      meilleur: best.moves[0] ? frSan(best.moves[0].san) : null,
      eval: `${fmtScore(x.pre.score)} avant, ${fmtScore(x.v.playedScore)} après le coup joué`,
      classe: x.v.cls,
      suite_meilleure: best.text,
      suite_jouee: played ? `${frSan(x.move.san)} ${played.text}` : null,
      menace_signalee: x.out.threat ? x.out.threat.text : null,
      affirmations: x.cands.map((c, k) => ({ k, type: c.type, description: describe(c) })),
      choix_du_coach: x.cands.findIndex((c) => c.type === (x.v.said || [])[0]),
      texte_du_coach: x.v.text,
    };
  });
  await mkdir(dirname(outFile), { recursive: true });
  await writeFile(outFile, JSON.stringify({ date: new Date().toISOString().slice(0, 16), missing: MISSING, items }, null, 1));
  console.log(`${items.length} coups écrits dans ${outFile} (sur ${all.length} candidats).`);
} else if (mode === 'score') {
  const lots = rest.filter((a) => !a.startsWith('--'));
  let n = 0;
  let agree = 0;
  let none = 0;
  const texts = {};
  const missing = {};
  const misses = [];
  for (const lot of lots) {
    const labelsFile = lot.replace(/\.json$/, '.labels.json');
    if (!existsSync(labelsFile)) { console.error(`Pas d'étiquettes pour ${lot} (${labelsFile})`); continue; }
    const items = JSON.parse(await readFile(lot, 'utf8')).items;
    const labels = Object.fromEntries(JSON.parse(await readFile(labelsFile, 'utf8')).map((l) => [l.id, l]));
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));
    // Le choix du coach est recalculé avec le code actuel ; les étiquettes désignent une affirmation par son type.
    await replay((x) => {
      const l = labels[x.id];
      const item = byId[x.id];
      if (!l || !item) return;
      n++;
      const wanted = l.best == null ? null : item.affirmations[l.best]?.type;
      const chose = (x.v.said || [])[0];
      if (wanted == null) none++;
      else if (wanted === chose) agree++;
      else misses.push(`${x.id} : le coach dit ${chose}, l'étiquette ${wanted}${l.note ? ` (${l.note})` : ''}`);
      texts[l.text] = (texts[l.text] || 0) + 1;
      if (l.missing) missing[l.missing] = (missing[l.missing] || 0) + 1;
    }, new Set(Object.keys(labels)));
  }
  const pct = (k) => `${(100 * k / Math.max(1, n)).toFixed(0)} %`;
  console.log(`${n} coups étiquetés`);
  console.log(`Le coach choisit l'affirmation étiquetée : ${agree} (${pct(agree)}) ; aucune ne convenait selon l'étiquette : ${none} (${pct(none)})`);
  console.log(`Texte du coach (au moment de l'export) : ${Object.entries(texts).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`Ce qui manque : ${Object.entries(missing).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ') || 'rien'}`);
  if (misses.length) console.log(`\nDésaccords :\n  ${misses.slice(0, +opt('limit', 30)).join('\n  ')}`);
} else if (mode === 'show') {
  // Ce que le coach dit aujourd'hui sur les coups où, selon l'étiquette, aucune affirmation ne convenait.
  const lot = rest.find((a) => !a.startsWith('--'));
  const items = Object.fromEntries(JSON.parse(await readFile(lot, 'utf8')).items.map((i) => [i.id, i]));
  const labels = Object.fromEntries(JSON.parse(await readFile(lot.replace(/\.json$/, '.labels.json'), 'utf8')).map((l) => [l.id, l]));
  const ids = new Set(Object.keys(labels).filter((id) => labels[id].best == null && labels[id].missing && labels[id].missing !== 'rien'));
  await replay((x) => {
    const l = labels[x.id];
    console.log(`${l.missing} | ${x.id} | ${items[x.id].joue} vs ${items[x.id].meilleur}\n  coach : ${(x.v.said || []).join(',')} : ${x.v.text}\n  étiq. : ${l.note}`);
  }, ids);
} else {
  console.log('Usage : node tools/bench/labels.mjs export --n 150 --out <lot.json> | score <lot.json>…');
}
