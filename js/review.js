// Suivi de l'apprentissage : répétition espacée, erreurs de partie à revoir, thèmes à travailler.
// Tout reste sur l'appareil (localStorage).

import { t } from './lang.js';
import { storeKey } from './profile.js';

const DAY = 24 * 3600 * 1000;
// Répétition espacée : après chaque réussite, la révision suivante est plus lointaine.
export const INTERVALS = [1, 3, 7, 21];
// Date de la prochaine révision après la n-ième réussite (n à partir de 1), ou null quand c'est acquis.
export const dueAfter = (n, now = Date.now()) => (n > INTERVALS.length ? null : now + INTERVALS[n - 1] * DAY);
export const isDue = (item, now = Date.now()) => !!item && item.due != null && item.due <= now;

// « dans quelques minutes » (position ratée, reposée dans la même séance), « demain », « dans 3 jours »
export function whenText(due, now = Date.now()) {
  if (due - now < 3600 * 1000) return t`dans quelques minutes`;
  const days = Math.max(1, Math.round((due - now) / DAY));
  return days <= 1 ? t`demain` : t`dans ${days} jours`;
}

// Une valeur abîmée (autre chose qu'un objet) est ignorée : on repart d'un suivi vide.
function load(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
function persist(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* stockage indisponible */ }
}

// ---------- Thèmes ----------

// Thèmes d'erreur relevés par le coach. train : où s'exercer (mode, et thème de problèmes s'il y en a un).
export const ERROR_THEMES = {
  hanging: { name: t`Pièces en prise`, tip: t`Avant chaque coup, vérifie que la pièce que tu joues et celles que tu laisses sont défendues.`, train: ['tactics', 'hangingPiece'] },
  fork: { name: t`Fourchettes`, tip: t`Repère les cases d'où une pièce adverse attaquerait deux des tiennes à la fois.`, train: ['tactics', 'fork'] },
  pin: { name: t`Clouages`, tip: t`Une pièce alignée avec ton roi ou ta dame peut se faire clouer : elle ne défend alors plus rien.`, train: ['tactics', 'pin'] },
  skewer: { name: t`Enfilades`, tip: t`Évite de laisser deux pièces sur la même ligne devant une tour, un fou ou une dame adverse.`, train: ['tactics', 'skewer'] },
  discovery: { name: t`Attaques à la découverte`, tip: t`Regarde ce qui se cache derrière chaque pièce adverse : en bougeant, elle peut libérer une autre attaque.`, train: ['tactics', 'discoveredAttack'] },
  mate: { name: t`Mats`, tip: t`Passe en revue tous les échecs, les tiens et ceux de l'adversaire, avant de jouer.`, train: ['tactics', 'mateIn1'] },
  trap: { name: t`Pièces enfermées`, tip: t`Avant d'avancer une pièce loin dans le camp adverse, vérifie qu'elle a une case pour revenir.`, train: ['traps'] },
  missed: { name: t`Gains manqués`, tip: t`Regarde toutes les prises possibles avant de jouer : une pièce adverse est peut-être mal défendue.`, train: ['tactics', 'hangingPiece'] },
  opening: { name: t`Principes d'ouverture`, tip: t`Dans l'ouverture : un pion au centre, les cavaliers et les fous dehors, puis le roque.`, train: ['traps'] },
  endgame: { name: t`Finales`, tip: t`En finale, active ton roi et pousse tes pions passés.`, train: ['endgame'] },
  position: { name: t`Jeu de position`, tip: t`Cherche les coups qui activent tes pièces et gardent ton roi en sécurité.`, train: ['lesson'] },
};

// ---------- Erreurs de partie à revoir ----------

const KEY = storeKey('echecs-progres');
const store = load(KEY);
store.mistakes = Array.isArray(store.mistakes) ? store.mistakes : [];
store.themes = store.themes || {};
const MAX_MISTAKES = 60;
const saveStore = () => persist(KEY, store);

// Enregistre une erreur ou une gaffe : la position, le bon coup et la suite, pour la retrouver plus tard.
export function recordMistake({ fen, played, best, pv, cp, theme, cls }) {
  const th = store.themes[theme] || (store.themes[theme] = { n: 0, last: 0 });
  th.n++;
  th.last = Date.now();
  if (!store.mistakes.some((m) => m.fen === fen)) {
    store.mistakes.push({ id: `${Date.now()}`, fen, played, best, pv: (pv || [best]).slice(0, 6), cp, theme, cls, n: 0, due: Date.now() });
    // Les plus anciennes laissent la place.
    if (store.mistakes.length > MAX_MISTAKES) store.mistakes.splice(0, store.mistakes.length - MAX_MISTAKES);
  }
  saveStore();
}

export const allMistakes = () => store.mistakes;
export const dueMistakes = (now = Date.now()) => store.mistakes.filter((m) => m.due <= now).sort((a, b) => a.due - b.due);
export function nextMistakeDue() {
  return store.mistakes.length ? Math.min(...store.mistakes.map((m) => m.due)) : null;
}

// Résultat d'une révision : réussie sans aide, elle s'éloigne ; sinon elle revient vite.
export function reviewMistake(m, clean) {
  if (clean) {
    m.n++;
    const due = dueAfter(m.n);
    if (due == null) store.mistakes = store.mistakes.filter((x) => x !== m);   // acquise
    else m.due = due;
  } else {
    m.n = 0;
    m.due = Date.now() + 10 * 60 * 1000;   // de nouveau dans cette séance, après quelques autres
  }
  saveStore();
}

// ---------- Journal des parties : les progrès se lisent thème par thème, d'une partie à l'autre ----------

store.games = Array.isArray(store.games) ? store.games : [];
store.help = store.help || { clean: 0, rough: 0 };
const MAX_GAMES = 40;

// Enregistre une partie terminée : son résultat, le nombre de coups joués et le thème de chaque erreur.
// habits : bons réflexes relevés par le coach dans la partie ({ save, parry, take }, voir js/coach2.js) ; null
// quand le coach ne les comptait pas (niveau club et plus, aide coupée) : la partie ne compte pas dans la moyenne.
export function recordGame({ result, moves, themes, habits = null }) {
  const errors = {};
  for (const th of themes) errors[th] = (errors[th] || 0) + 1;
  store.games.push({ t: Date.now(), result, moves, errors, habits: habits ? { ...habits } : null });
  if (store.games.length > MAX_GAMES) store.games.splice(0, store.games.length - MAX_GAMES);
  saveStore();
}

const average = (games, theme) => games.reduce((sum, g) => sum + (g.errors[theme] || 0), 0) / games.length;

// Moyenne d'erreurs par partie sur un thème dans les dernières parties (null : pas encore assez de parties).
export function previousAverage(theme) {
  const games = store.games.slice(-5);
  return games.length >= 3 ? average(games, theme) : null;
}

// Bons réflexes par partie (tous types confondus) dans les dernières parties où le coach les comptait
// (null : pas encore assez de parties).
export function previousHabits() {
  const games = store.games.filter((g) => g.habits).slice(-5);
  if (games.length < 3) return null;
  return games.reduce((sum, g) => sum + Object.values(g.habits).reduce((a, n) => a + n, 0), 0) / games.length;
}

// Erreurs par partie, thème par thème : les k dernières parties comparées aux k précédentes.
export function themeTrends() {
  const k = Math.min(5, Math.floor(store.games.length / 2));
  if (k < 3) return null;
  const recent = store.games.slice(-k);
  const before = store.games.slice(-2 * k, -k);
  const rows = Object.entries(ERROR_THEMES)
    .map(([id, th]) => ({ id, name: th.name, recent: average(recent, id), before: average(before, id) }))
    .filter((r) => r.recent || r.before)
    .sort((a, b) => b.before - a.before);
  return { k, rows };
}

// Aide du coach qui suit les progrès. n : oublis de vérification (pièce en prise, gain ou mat manqué)
// dans la partie. Trois parties de suite sans oubli : 'less' (alléger l'aide) ; deux parties de suite
// avec trois oublis ou plus : 'more' (la renforcer) ; sinon null.
export function helpStreak(n) {
  const h = store.help;
  if (n === 0) { h.clean++; h.rough = 0; } else if (n >= 3) { h.rough++; h.clean = 0; } else { h.clean = 0; h.rough = 0; }
  let out = null;
  if (h.clean >= 3) { out = 'less'; h.clean = 0; } else if (h.rough >= 2) { out = 'more'; h.rough = 0; }
  saveStore();
  return out;
}

// Thème le plus souvent en cause dans une liste de thèmes (ceux d'une partie), ou dans tout l'historique.
export function weakestTheme(list = null) {
  const count = {};
  if (list) for (const th of list) count[th] = (count[th] || 0) + 1;
  else for (const [th, v] of Object.entries(store.themes)) count[th] = v.n;
  const top = Object.entries(count).filter(([th]) => ERROR_THEMES[th]).sort((a, b) => b[1] - a[1])[0];
  return top ? { id: top[0], n: top[1], ...ERROR_THEMES[top[0]] } : null;
}
