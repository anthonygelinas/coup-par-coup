// Parcours d'apprentissage : les étapes à suivre dans l'ordre, du plus utile au plus avancé.
// Chaque élément renvoie à un exercice qui existe déjà (leçon, finale, thème tactique, pièges, ouverture) ;
// js/app.js sait dire s'il est fait et comment le lancer (pathInfo).
//   lesson, endgame : id de la leçon ou de la finale
//   tactics : thème, et nombre de problèmes à résoudre pour valider
//   traps : nombre de pièges à déjouer en tout
//   opening : une ouverture de cette couleur, toutes variantes maîtrisées
// Les ouvertures viennent en dernier : avant le niveau club, les principes, les tactiques et les
// finales élémentaires rapportent bien plus que la mémorisation.

import { t } from './lang.js';

export const PATH = [
  {
    name: t`Étape 1 : les bases`,
    goal: t`Compter le matériel, ne rien laisser en prise et donner les mats les plus simples.`,
    items: [
      { kind: 'lesson', id: 'valeur' },
      { kind: 'tactics', theme: 'hangingPiece', n: 10 },
      { kind: 'lesson', id: 'compter' },
      { kind: 'tactics', theme: 'mateIn1', n: 10 },
      { kind: 'endgame', id: 'escalier' },
      { kind: 'endgame', id: 'dame' },
      { kind: 'endgame', id: 'pat' },
    ],
  },
  {
    name: t`Étape 2 : les tactiques simples`,
    goal: t`Reconnaître les motifs qui gagnent du matériel, et parer les attaques rapides.`,
    items: [
      { kind: 'tactics', theme: 'fork', n: 10 },
      { kind: 'tactics', theme: 'pin', n: 10 },
      { kind: 'traps', n: 3 },
      { kind: 'tactics', theme: 'skewer', n: 10 },
      { kind: 'endgame', id: 'tour' },
      { kind: 'lesson', id: 'tours' },
    ],
  },
  {
    name: t`Étape 3 : calculer plus loin`,
    goal: t`Les coups forcés, les finales de pions et les idées de position.`,
    items: [
      { kind: 'tactics', theme: 'discoveredAttack', n: 10 },
      { kind: 'tactics', theme: 'mateIn2', n: 10 },
      { kind: 'endgame', id: 'carre' },
      { kind: 'endgame', id: 'opposition' },
      { kind: 'lesson', id: 'fous' },
      { kind: 'lesson', id: 'passe' },
      { kind: 'traps', n: 10 },
      { kind: 'tactics', theme: 'mix', n: 150 },
    ],
  },
  {
    name: t`Étape 4 : un répertoire d'ouvertures`,
    goal: t`Une ouverture avec chaque couleur, apprise puis retrouvée de mémoire.`,
    items: [
      { kind: 'opening', color: 'w' },
      { kind: 'opening', color: 'b' },
    ],
  },
];
