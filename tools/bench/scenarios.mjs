// Scénarios du corpus du banc : parties simulées (élève simulé contre l'adversaire de l'app) et parties réelles
// (base publique de Lichess, importées par corpus.mjs --import), classées par force et par écart de force.
import { join, resolve } from 'node:path';
import { root } from './engine.mjs';

// Dossier du corpus : tools/bench/corpus (versionné), ou un autre avec --dir (ex. tools/bench/corpus-large, ignoré par git).
const dirArg = process.argv.indexOf('--dir');
export const CORPUS_DIR = dirArg >= 0 ? resolve(process.argv[dirArg + 1]) : join(root, 'tools/bench/corpus');

// student : force de l'élève simulé ; level : niveau choisi dans l'app (force de l'adversaire et aides du coach).
// Niveaux : debutant ~800, novice ~1200, club ~1600, fort ~2000, maitre ~2300.
export const SCENARIOS = [
  { id: 'faible-contre-faible', student: 800, level: 'debutant', note: 'débutant contre débutant : erreurs des deux côtés' },
  { id: 'faible-contre-moyen', student: 750, level: 'novice', note: 'légèrement à nettement perdant' },
  { id: 'faible-contre-fort', student: 700, level: 'club', note: 'fortement perdant' },
  { id: 'moyen-contre-faible', student: 1250, level: 'debutant', note: 'gagnant' },
  { id: 'moyen-contre-moyen', student: 1200, level: 'novice', note: 'équilibré' },
  { id: 'moyen-contre-fort', student: 1250, level: 'club', note: 'perdant' },
  { id: 'fort-contre-faible', student: 2000, level: 'debutant', note: 'fortement gagnant' },
  { id: 'fort-contre-moyen', student: 1800, level: 'novice', note: 'nettement gagnant' },
  { id: 'club-contre-club', student: 1600, level: 'club', note: 'équilibré, niveau club' },
  { id: 'club-contre-fort', student: 1700, level: 'fort', note: 'légèrement perdant' },
  { id: 'fort-contre-fort', student: 2000, level: 'fort', note: 'équilibré, fort niveau' },
  { id: 'expert-contre-fort', student: 2400, level: 'fort', note: 'légèrement gagnant' },
  { id: 'fort-contre-maitre', student: 2000, level: 'maitre', note: 'perdant, coach sans aide' },
];

// Parties réelles : tranche de classement du joueur suivi (l'« élève ») et écart avec son adversaire.
export const BANDS = [[400, 800], [800, 1100], [1100, 1400], [1400, 1700], [1700, 2000], [2000, 2300], [2300, 2600], [2600, 3400]];
export const MATCHUPS = [
  { id: 'egal', label: 'à force égale', test: (d) => Math.abs(d) <= 100 },
  { id: 'plus-fort', label: 'contre plus fort', test: (d) => d >= 250 },
  { id: 'plus-faible', label: 'contre plus faible', test: (d) => d <= -250 },
];
// Niveau du coach qu'aurait choisi un joueur de ce classement.
export const levelFor = (elo) => (elo < 1000 ? 'debutant' : elo < 1400 ? 'novice' : elo < 1800 ? 'club' : elo < 2200 ? 'fort' : 'maitre');

export function scenarioOf(g) {
  if (g.kind === 'reel') {
    const m = MATCHUPS.find((x) => x.id === g.matchup);
    return { group: `réel ${String(g.band[0]).padStart(4)}-${g.band[1]} ${m.id}`, label: `partie réelle, joueur ${g.student} ${m.label} (${g.opponent})` };
  }
  const s = SCENARIOS.find((x) => x.id === g.scenario);
  return { group: `simulé ${g.scenario}`, label: `simulée, élève ~${g.student} contre niveau ${g.level} : ${s ? s.note : ''}` };
}
