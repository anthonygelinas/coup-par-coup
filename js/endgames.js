// Exercices du mode « Finales » : mats de base et finales essentielles.
// goal : 'mate' (mater le roi adverse) ou 'promote' (amener un pion à dame).

import { t } from './lang.js';

export const ENDGAMES = [
  {
    id: 'escalier',
    name: t`Mat avec deux tours (l'escalier)`,
    fen: '8/8/8/4k3/8/8/8/R3K2R w - - 0 1',
    goal: 'mate',
    intro: t`Tes deux tours travaillent en équipe. L'une garde une rangée pour empêcher le roi de revenir, l'autre donne échec sur la rangée suivante. Marche après marche, le roi est repoussé jusqu'au bord, où il est mat.`,
    tip: t`Si le roi adverse s'approche d'une tour, éloigne-la à l'autre bout de la rangée.`,
  },
  {
    id: 'dame',
    name: t`Mat avec roi et dame`,
    fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1',
    goal: 'mate',
    intro: t`La dame seule ne peut pas mater : elle enferme le roi adverse dans une boîte de plus en plus petite, puis ton roi vient l'aider. Le mat se donne toujours sur le bord.`,
    tip: t`Place ta dame à un saut de cavalier du roi adverse pour réduire sa boîte. Quand il est sur le bord, laisse-lui toujours une case et approche ton roi.`,
  },
  {
    id: 'pat',
    name: t`Attention au pat`,
    fen: '7k/5Q2/8/6K1/8/8/8/8 w - - 0 1',
    goal: 'mate',
    intro: t`Le roi noir est dans le coin. S'il n'a plus aucun coup et qu'il n'est pas en échec, c'est pat : partie nulle malgré ta dame ! Ici, approcher ton roi tout de suite ferait pat.`,
    tip: t`Recule d'abord ta dame pour laisser une case au roi noir, puis approche ton roi.`,
  },
  {
    id: 'tour',
    name: t`Mat avec roi et tour`,
    fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1',
    goal: 'mate',
    intro: t`La tour coupe le roi adverse sur une rangée ou une colonne, mais elle a besoin de ton roi. Amène ton roi en face du roi adverse : quand les deux rois se font face, la tour donne échec et le roi doit reculer.`,
    tip: t`Rapproche ton roi. Quand les rois sont face à face avec une case entre eux, donne échec avec la tour.`,
  },
  {
    id: 'carre',
    name: t`Course du pion : la règle du carré`,
    fen: '8/8/8/8/P7/8/7K/5k2 w - - 0 1',
    goal: 'promote',
    intro: t`Ton pion peut-il arriver à dame sans aide ? Trace un carré entre le pion et sa case de promotion (ici de a4 à a8, jusqu'à la colonne e). Si le roi adverse ne peut pas entrer dans ce carré, il n'arrivera jamais à temps.`,
    tip: t`Le roi noir est hors du carré : pousse le pion sans perdre de temps.`,
  },
  {
    id: 'opposition',
    name: t`Roi et pion contre roi`,
    fen: '8/4k3/8/8/4K3/4P3/8/8 w - - 0 1',
    goal: 'promote',
    intro: t`Ici, le pion a besoin de son roi. La règle : ton roi doit marcher devant le pion, pas derrière. Quand les deux rois se font face avec une case entre eux, celui qui doit jouer cède le passage : c'est l'opposition.`,
    tip: t`Avance ton roi devant le pion et place-le juste en face du roi noir. Ne pousse le pion que lorsque ton roi contrôle les cases devant lui.`,
  },
];
