// Banc de mesure du coach : rejoue le vrai code du coach (js/coach.js, js/principles.js) sur tout le corpus
// (tools/bench/corpus, produit par corpus.mjs), sans moteur (recherches gardées dans le corpus), puis compte
// les problèmes repérés par les métriques de tools/bench/checks.mjs. En quelques secondes : à relancer après
// chaque changement du coach, et à comparer à la référence.
//
//   node tools/bench/run.mjs                    rapport, comparé à la référence (tools/bench/reference.json)
//   node tools/bench/run.mjs --save-ref         enregistre ce résultat comme nouvelle référence
//   node tools/bench/run.mjs --show F2          exemples d'une métrique (--limit 20, --all pour tous)
//   node tools/bench/run.mjs --new F2           seulement les cas apparus depuis la référence
//   node tools/bench/run.mjs --only reel        seulement les parties dont le nom contient ce mot
//   node tools/bench/run.mjs --levels all       juge chaque coup à tous les niveaux (débutant à fort), pas
//                                               seulement au niveau de la partie
//   node tools/bench/run.mjs --dump <dossier>   écrit la transcription lisible de chaque partie
//   node tools/bench/run.mjs --coach 2          juge avec la version 2 du coach (js/coach2.js)
//   node tools/bench/run.mjs --dir <dossier>    autre corpus (ex. tools/bench/corpus-large) ; la référence
//                                               est alors <dossier>/../reference-<nom du dossier>.json
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { root, CachedEngine } from './engine.mjs';
import { Chess, before, after, says, LEVELS } from './coach-turn.mjs';
import { CHECKS, repeats } from './checks.mjs';
import { CORPUS_DIR, scenarioOf } from './scenarios.mjs';

const { scoreToCp, fmtScore } = await import(new URL('../../js/coach.js', import.meta.url));

const args = process.argv.slice(2);
const opt = (name, dflt = null) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const flag = (name) => args.includes(`--${name}`);
const REF = opt('dir') ? join(CORPUS_DIR, '..', `reference-${CORPUS_DIR.split('/').pop()}.json`) : join(root, 'tools/bench/reference.json');
const VERSION = +opt('coach', 1);

// Hasard reproductible : les félicitations du coach sont tirées au hasard.
function seed(n) {
  let s = (n * 2654435761) >>> 0 || 1;
  Math.random = () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
function hash(str) { let h = 0; for (const c of str) h = (h * 31 + c.charCodeAt(0)) | 0; return h; }

export function bucket(score) {
  if (!score) return '?';
  if (score.mate != null) return score.mate > 0 ? '1 mat pour toi' : '9 mat contre toi';
  const p = score.cp / 100;
  return p >= 5 ? '2 écrasant (≥ +5)' : p >= 2 ? '3 gagnant (+2 à +5)' : p >= 0.7 ? '4 mieux (+0,7 à +2)'
    : p > -0.7 ? '5 égal' : p > -2 ? '6 moins bien (−0,7 à −2)' : p > -5 ? '7 perdant (−2 à −5)' : '8 écrasé (≤ −5)';
}

const files = (await readdir(CORPUS_DIR)).filter((f) => f.endsWith('.json')).sort();
const games = [];
for (const f of files) {
  if (opt('only') && !f.includes(opt('only'))) continue;
  games.push(JSON.parse(await readFile(join(CORPUS_DIR, f), 'utf8')));
}
if (!games.length) { console.error('Corpus vide : lancer d\'abord node tools/bench/corpus.mjs'); process.exit(1); }

const issues = [];        // { key, id, game, ply, level, detail }
const perGroup = {};      // groupe (scénario ou tranche) -> compteurs
const perBucket = {};
const classes = {};
let moves = 0;
const repeatStats = { same: 0, runs: 0, distinct: 0, total: 0 };
const dumps = {};

const groupOf = (g) => scenarioOf(g).group;
const bump = (o, k, f, n = 1) => { o[k] = o[k] || { moves: 0, F: 0, I: 0, E: 0 }; o[k][f] = (o[k][f] || 0) + n; };

for (const g of games) {
  const levels = flag('levels') && opt('levels') === 'all' ? ['debutant', 'novice', 'club', 'fort'] : [g.level];
  const engine = new CachedEngine(null, g.cache);
  const chess = new Chess();
  const expected = Object.fromEntries(levels.map((l) => [l, null]));
  const shown = Object.fromEntries(levels.map((l) => [l, []]));
  const memory = Object.fromEntries(levels.map((l) => [l, {}]));
  const lines = [];
  for (const uci of g.moves) {
    const ply = chess.history().length;
    if (chess.turn() !== g.color) { chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); lines.push(`   adversaire : ${chess.history().pop()}`); continue; }
    const hist = chess.history({ verbose: true });
    const { threatRes, pre } = await before(engine, chess);
    const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const post = await after(engine, chess, pre, uci);
    for (const level of levels) {
      seed(hash(`${g.id}:${ply}:${level}`));
      const out = says({ hist, move, chessAfter: chess, threatRes, pre, post }, level, expected[level], VERSION, memory[level]);
      const v = out.verdict || null;
      expected[level] = v ? scoreToCp(v.playedScore) : null;
      shown[level].push(v ? v.text : null);
      moves++;
      const b = bucket(pre && pre.score);
      const grp = groupOf(g);
      bump(perGroup, grp, 'moves');
      bump(perBucket, b, 'moves');
      if (v) classes[v.cls] = (classes[v.cls] || 0) + 1;
      if (!pre || !pre.score) continue;
      const x = {
        game: g.id, ply, level, L: LEVELS[level], move, played: uci, pre, post, threatRes,
        threat: out.threat || null, occasion: out.occasion || null, hint: out.hint || null, v,
        vtext: v ? `${v.text}\n${v.full}` : '', evalBefore: fmtScore(pre.score),
      };
      for (const c of CHECKS) {
        let d = null;
        try { d = c.f(x); } catch (e) { d = `erreur de la métrique : ${e.message}`; }
        if (!d) continue;
        issues.push({ key: `${c.id}|${g.id}|${ply}|${level}`, id: c.id, game: g.id, ply, level, detail: d, fen: move.before, san: move.san, x });
        bump(perGroup, grp, c.id[0]);
        bump(perBucket, b, c.id[0]);
      }
      if (flag('dump') && level === g.level) {
        lines.push(`\n#${ply} (coup ${Math.floor(ply / 2) + 1}) ${move.before}`);
        if (out.occasion) lines.push(`  [occasion] ${out.occasion}`);
        if (out.threat) lines.push(`  [menace] ${out.threat.text}`);
        if (out.hint) lines.push(`  [indice] ${out.hint.join(' / ').replace(/\n/g, ' ')}`);
        lines.push(`  ÉLÈVE : ${move.san}${g.kinds && g.kinds[ply] ? ` (${g.kinds[ply]})` : ''} · moteur ${pre.best} · ${fmtScore(pre.score)} → ${v ? fmtScore(v.playedScore) : '?'} · ${v ? `${v.cls} perte ${v.loss?.toFixed(1)}` : out.mate ? 'mat' : ''}`);
        if (v) lines.push(`  [verdict] ${v.text.replace(/\n/g, ' ⏎ ')}`);
        if (v && v.full !== v.text) lines.push(`  [détail] ${v.full.replace(/\n/g, ' ⏎ ')}`);
      }
    }
  }
  for (const level of levels) {
    const r = repeats(shown[level]);
    for (const k of Object.keys(repeatStats)) repeatStats[k] += r[k];
  }
  if (flag('dump')) dumps[g.id] = `${g.id} · ${scenarioOf(g).label} · niveau ${g.level} · ${g.color === 'w' ? 'blancs' : 'noirs'} · ${g.result}\n${lines.join('\n')}\n`;
}

// ---------- Rapport ----------
// La référence est restreinte aux parties jugées ici (avec --only, la comparaison porte sur les mêmes parties).
const ref = existsSync(REF) ? JSON.parse(await readFile(REF, 'utf8')) : null;
if (ref) {
  const ids = new Set(games.map((g) => g.id));
  ref.keys = ref.keys.filter((k) => ids.has(k.split('|')[1]));
  ref.count = Object.fromEntries(CHECKS.map((c) => [c.id, ref.keys.filter((k) => k.startsWith(`${c.id}|`)).length]));
}
const count = Object.fromEntries(CHECKS.map((c) => [c.id, issues.filter((i) => i.id === c.id).length]));
const per100 = (n) => (100 * n / moves).toFixed(2);
const delta = (id, n) => { if (!ref || ref.count[id] == null) return ''; const d = n - ref.count[id]; return d === 0 ? '   =' : d > 0 ? `  +${d}` : `  ${d}`; };
const FAM = { F: 'Faits faux', I: 'Incohérences', E: 'Explications creuses ou hors de propos', L: 'Lisibilité (débutant, novice)' };

console.log(`Banc du coach (version ${VERSION}) : ${games.length} parties, ${moves} coups jugés${ref ? ` (référence : ${ref.date}, ${ref.moves} coups)` : ''}\n`);
for (const fam of Object.keys(FAM)) {
  const tot = CHECKS.filter((c) => c.fam === fam).reduce((s, c) => s + count[c.id], 0);
  const refTot = ref ? CHECKS.filter((c) => c.fam === fam).reduce((s, c) => s + (ref.count[c.id] || 0), 0) : null;
  console.log(`${FAM[fam]} : ${tot} (${per100(tot)} pour 100 coups)${ref ? `, référence ${refTot}` : ''}`);
  for (const c of CHECKS.filter((k) => k.fam === fam)) {
    console.log(`  ${c.id.padEnd(4)} ${String(count[c.id]).padStart(5)}${delta(c.id, count[c.id]).padEnd(7)} ${c.nom}`);
  }
  console.log('');
}
const rr = (100 * repeatStats.same / Math.max(1, repeatStats.total)).toFixed(1);
console.log(`Répétitions : ${rr} % des verdicts identiques au précédent (1re phrase), ${repeatStats.runs} séries de 4 ou plus,`
  + ` ${repeatStats.distinct} premières phrases différentes sur ${repeatStats.total}${ref ? ` (référence : ${ref.repeat.pct} %, ${ref.repeat.runs} séries)` : ''}`);
console.log(`Classes : ${Object.entries(classes).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}\n`);

const table = (title, obj) => {
  console.log(`${title.padEnd(34)} coups   faux  incoh. explic. lisib.  (pour 100 coups)`);
  for (const k of Object.keys(obj).sort()) {
    const o = obj[k];
    const r = (n) => (100 * (n || 0) / o.moves).toFixed(1).padStart(6);
    console.log(`  ${k.padEnd(32)} ${String(o.moves).padStart(5)} ${r(o.F)} ${r(o.I)} ${r(o.E)} ${r(o.L)}`);
  }
  console.log('');
};
table('Par scénario', perGroup);
table('Par évaluation avant le coup', perBucket);

const show = opt('show') || opt('new');
if (show) {
  const refKeys = new Set(ref ? ref.keys : []);
  const list = issues.filter((i) => i.id === show && (!opt('new') || !refKeys.has(i.key)));
  const lim = flag('all') ? list.length : +opt('limit', 12);
  console.log(`=== ${show} : ${list.length} cas${opt('new') ? ' nouveaux' : ''} (${Math.min(lim, list.length)} montrés)`);
  for (const i of list.slice(0, lim)) {
    const x = i.x;
    console.log(`\n${i.game} #${i.ply} [${i.level}] ${i.san} · ${x.evalBefore} → ${x.v ? fmtScore(x.v.playedScore) : '?'} · ${x.v ? `${x.v.cls} perte ${x.v.loss?.toFixed(1)}` : ''}\n  ${i.fen}\n  → ${i.detail}`);
    if (x.occasion) console.log(`  [occasion] ${x.occasion}`);
    if (x.threat) console.log(`  [menace] ${x.threat.text}`);
    if (x.hint) console.log(`  [indice] ${x.hint.join(' / ').replace(/\n/g, ' ')}`);
    if (x.v) console.log(`  [verdict] ${x.v.text.replace(/\n/g, ' ⏎ ')}`);
    if (x.v && x.v.full !== x.v.text) console.log(`  [détail] ${x.v.full.replace(/\n/g, ' ⏎ ')}`);
  }
}
if (ref && !show) {
  const refKeys = new Set(ref.keys);
  const now = new Set(issues.map((i) => i.key));
  const added = issues.filter((i) => !refKeys.has(i.key));
  const fixed = ref.keys.filter((k) => !now.has(k));
  console.log(`Depuis la référence : ${fixed.length} cas disparus, ${added.length} nouveaux${added.length ? ` (${[...new Set(added.map((i) => i.id))].join(', ')} ; détail : --new <id>)` : ''}.`);
}

const summary = {
  date: new Date().toISOString().slice(0, 16), version: VERSION, games: games.length, moves, count,
  repeat: { pct: rr, runs: repeatStats.runs }, classes, keys: issues.map((i) => i.key),
};
if (flag('save-ref')) { await writeFile(REF, `${JSON.stringify(summary, null, 1)}\n`); console.log(`\nRéférence enregistrée : ${REF}`); }
if (flag('dump')) {
  const dir = opt('dump');
  await mkdir(dir, { recursive: true });
  for (const [id, s] of Object.entries(dumps)) await writeFile(join(dir, `${id}.txt`), s);
  console.log(`\nTranscriptions écrites dans ${dir}`);
}
