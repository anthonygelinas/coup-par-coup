// Pièges et attaques rapides pour le mode « Pièges d'ouverture » : le coach joue l'attaque, à toi de la parer.
// Chaque piège :
//   color : ton camp ; setup : coups joués d'office jusqu'au moment critique (notation anglaise) ;
//   steps : les moments où tu dois trouver le bon coup. Pour chacun :
//     move  : le coup à jouer ; idea : pourquoi ;
//     bad   : les coups tentants qui tombent dans le piège, avec l'explication et la punition (suite de coups) ;
//     reply : la réponse de l'adversaire après le bon coup (s'il y a une étape suivante).
//   lesson : ce qu'il faut retenir.

import { t } from './lang.js';

export const TRAPS = [
  {
    id: 'berger',
    name: t`Le mat du berger`,
    color: 'b',
    intro: t`Ton adversaire sort sa dame et son fou très tôt pour viser f7, le pion que seul ton roi protège. S'il n'est pas défendu, c'est mat en quatre coups.`,
    lesson: t`Contre une dame sortie trop tôt : pare la menace, puis développe tes pièces en l'attaquant. Elle devra reculer et tu gagneras du temps.`,
    setup: 'e4 e5 Qh5',
    steps: [
      {
        move: 'Nc6',
        idea: t`La dame attaque ton pion e5 : défends-le en sortant un cavalier.`,
        bad: {
          g6: [t`Chasser la dame tout de suite laisse le pion e5 sans défense : la dame le prend avec échec et attaque ta tour.`, 'Qxe5+ Qe7 Qxh8'],
          Ke7: [t`Le roi n'a rien à faire là : la dame prend e5 et c'est mat.`, 'Qxe5#'],
        },
        reply: 'Bc4',
      },
      {
        move: 'g6',
        idea: t`La dame et le fou visent f7 : c'est la menace de mat. Ferme la route de la dame avec ton pion g.`,
        bad: {
          Nf6: [t`Ce coup attaque la dame, mais il ne pare pas le mat : la dame prend f7, soutenue par le fou.`, 'Qxf7#'],
          Bc5: [t`Tu développes une pièce, mais tu oublies la menace : la dame prend f7 et c'est mat.`, 'Qxf7#'],
        },
        reply: 'Qf3',
      },
      {
        move: 'Nf6',
        idea: t`La dame vise de nouveau f7. Ton cavalier coupe sa route et se développe en même temps.`,
        bad: {
          Bg7: [t`La menace est revenue par un autre chemin : la dame prend f7 et c'est encore mat.`, 'Qxf7#'],
          Nd4: [t`Attaquer la dame ne suffit pas : elle prend f7 avec mat.`, 'Qxf7#'],
        },
      },
    ],
  },
  {
    id: 'foie-frit',
    name: t`L'attaque du foie frit`,
    color: 'b',
    intro: t`Le cavalier blanc saute en g5 et, avec le fou c4, attaque deux fois ton pion f7. Il faut couper la diagonale du fou.`,
    lesson: t`Quand f7 est attaqué deux fois, ferme la diagonale du fou avec d5. Et après l'échange en d5, ne reprends pas avec le cavalier : écarte-le en a5 pour chasser le fou.`,
    setup: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5',
    steps: [
      {
        move: 'd5',
        idea: t`Ton pion ferme la diagonale du fou c4 : f7 n'est plus attaqué qu'une fois.`,
        bad: {
          h6: [t`Chasser le cavalier arrive trop tard : il prend f7 et attaque à la fois ta dame et ta tour.`, 'Nxf7 Qe7 Nxh8'],
          Bc5: [t`Tu développes ton fou, mais f7 tombe avec échec et ton roi ne pourra plus roquer.`, 'Bxf7+ Ke7 Bb3'],
        },
        reply: 'exd5',
      },
      {
        move: 'Na5',
        idea: t`Ne reprends pas le pion tout de suite. Ton cavalier attaque le fou c4, qui doit quitter sa belle diagonale.`,
        bad: {
          Nxd5: [t`C'est le coup naturel, et c'est le piège : le cavalier se sacrifie en f7, ton roi doit reprendre et se retrouve attaqué au milieu de l'échiquier.`, 'Nxf7 Kxf7 Qf3+ Ke6 Nc3'],
        },
      },
    ],
  },
  {
    id: 'legal',
    name: t`Le mat de Légal`,
    color: 'b',
    intro: t`Ton fou g4 cloue le cavalier blanc sur sa dame. Pourtant le cavalier vient de prendre en e5 et offre la dame. Cadeau, ou piège ?`,
    lesson: t`Un clouage sur la dame n'est pas absolu : le cavalier peut bouger s'il crée une menace plus forte. Avant de prendre une dame offerte, regarde tous les échecs de l'adversaire.`,
    setup: 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5',
    steps: [
      {
        move: 'dxe5',
        idea: t`Prends le cavalier. Tu perds un pion après la reprise de la dame en g4, mais tu évites le mat.`,
        bad: {
          Bxd1: [t`La dame était empoisonnée : le fou prend f7 avec échec, ton roi n'a qu'une case, et le second cavalier donne mat.`, 'Bxf7+ Ke7 Nd5#'],
        },
      },
    ],
  },
  {
    id: 'blackburne',
    name: t`Le piège du cavalier en d4`,
    color: 'w',
    intro: t`Les Noirs viennent de jouer leur cavalier en d4 et laissent le pion e5 sans défense. Il a l'air gratuit.`,
    lesson: t`Un pion offert dans l'ouverture cache souvent quelque chose. Demande-toi ce que l'adversaire jouera si tu le prends.`,
    setup: 'e4 e5 Nf3 Nc6 Bc4 Nd4',
    steps: [
      {
        move: 'Nxd4',
        idea: t`Échange simplement les cavaliers : les Noirs ont joué deux fois la même pièce et tu restes en avance de développement.`,
        bad: {
          Nxe5: [t`Le pion était un appât : la dame noire sort en g5 et attaque à la fois ton cavalier et le pion g2. Si tu prends alors en f7, la suite finit par un mat.`, 'Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#'],
        },
      },
    ],
  },
  {
    id: 'englund',
    name: t`Le piège du gambit Englund`,
    color: 'w',
    intro: t`Les Noirs ont donné un pion et leur dame vient de donner échec en b4, en attaquant aussi ton fou f4 et le pion b2.`,
    lesson: t`Quand la dame adverse vient chercher le pion b2, développe tes pièces en la menaçant. Et attention aux clouages sur la diagonale de ton roi.`,
    setup: 'd4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+',
    steps: [
      {
        move: 'Bd2',
        idea: t`Le fou pare l'échec et se met à l'abri du même coup.`,
        bad: {
          Qd2: [t`La dame pare l'échec, mais le pion b2 tombe et ta tour a1 est attaquée. Si tu la défends avec la dame, le fou noir vient la clouer.`, 'Qxb2 Qc3 Bb4'],
        },
        reply: 'Qxb2',
      },
      {
        move: 'Nc3',
        idea: t`Le cavalier protège la tour a1 et menace d'enfermer la dame noire. Tu as rendu le pion, mais toutes tes pièces sortent.`,
        bad: {
          Bc3: [t`Le fou défend la tour, mais il se fait clouer sur ton roi : la suite se termine par un mat sur la première rangée.`, 'Bb4 Qd2 Bxc3 Qxc3 Qc1#'],
        },
      },
    ],
  },
  {
    id: 'elephant',
    name: t`Le piège de l'éléphant`,
    color: 'w',
    intro: t`Ton fou g5 cloue le cavalier f6 sur la dame noire. Le pion d5 semble donc mal défendu : peux-tu le prendre avec ton cavalier ?`,
    lesson: t`Une pièce clouée sur la dame peut quand même bouger. Avant de compter sur un clouage, vérifie ce qui se passe si la pièce clouée s'en va.`,
    setup: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5',
    steps: [
      {
        move: 'e3',
        idea: t`Continue ton développement : le pion soutient ton centre et ouvre la route de ton fou.`,
        bad: {
          Nxd5: [t`Le cavalier noir reprend quand même ! Tu prends la dame, mais un échec du fou en b4 t'oblige à rendre la tienne, et il te manque une pièce à la fin.`, 'Nxd5 Bxd8 Bb4+ Qd2 Bxd2+ Kxd2 Kxd8'],
        },
      },
    ],
  },
  {
    id: 'canne',
    name: t`La canne à pêche`,
    color: 'w',
    intro: t`Le cavalier noir s'est installé en g4, soutenu par le pion h5. Ton pion h3 peut le prendre : une pièce gratuite ?`,
    lesson: t`Avant de prendre une pièce offerte devant ton roque, regarde quelle colonne s'ouvre. Une tour adverse sur une colonne ouverte face à ton roi vaut plus qu'un cavalier.`,
    setup: 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Ng4 h3 h5',
    steps: [
      {
        move: 'c3',
        idea: t`Laisse le cavalier où il est et prépare d4 : il ne menace rien tant que la colonne h reste fermée.`,
        bad: {
          hxg4: [t`En prenant, tu ouvres la colonne h pour la tour noire. La dame arrive en h4 et ton roi n'a plus de défense.`, 'hxg4 Ne1 Qh4 f3 g3'],
        },
      },
    ],
  },
  {
    id: 'arche',
    name: t`L'arche de Noé`,
    color: 'w',
    intro: t`Après une série d'échanges au centre, un pion noir est en d4. Ta dame peut le reprendre tout de suite.`,
    lesson: t`Un fou entouré de pions adverses qui avancent peut se faire enfermer. Garde-lui toujours une case de retraite.`,
    setup: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 d6 d4 b5 Bb3 Nxd4 Nxd4 exd4',
    steps: [
      {
        move: 'c3',
        idea: t`Offre un pion pour ouvrir le jeu, et surtout libère la case c2 pour ton fou.`,
        bad: {
          Qxd4: [t`La dame reprend le pion, mais les pions noirs avancent en la chassant et finissent par enfermer ton fou b3.`, 'c5 Qd5 Be6 Qc6+ Bd7 Qd5 c4'],
        },
      },
    ],
  },
  {
    id: 'stafford',
    name: t`Le piège du gambit Stafford`,
    color: 'w',
    intro: t`Les Noirs ont donné un pion pour sortir leurs pièces très vite. Leur fou c5 vise f2 et leur cavalier f6 est prêt à bondir. Tu aimerais clouer ce cavalier avec ton fou.`,
    lesson: t`Quand l'adversaire a donné du matériel pour attaquer, ne cherche pas à attaquer toi aussi : finis ton développement et mets ton roi à l'abri.`,
    setup: 'e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6 d3 Bc5',
    steps: [
      {
        move: 'Be2',
        idea: t`Un coup modeste, mais solide : le fou couvre la case g4 et prépare le roque.`,
        bad: {
          Bg5: [t`Le clouage ne tient pas : le cavalier prend e4 en offrant la dame. Si tu la prends, le fou donne échec en f2 et l'autre fou donne mat.`, 'Nxe4 Bxd8 Bxf2+ Ke2 Bg4#'],
        },
      },
    ],
  },
  {
    id: 'c7',
    name: t`La fourchette en c7`,
    color: 'b',
    intro: t`Le cavalier blanc vient de sauter en b5. Avec le fou f4, il vise la case c7, d'où il attaquerait à la fois ton roi et ta tour.`,
    lesson: t`Quand un cavalier adverse s'approche de c7 (ou de c2 chez toi), demande-toi tout de suite si la case est défendue.`,
    setup: 'd4 d5 Nc3 Nf6 Bf4 e6 Nb5',
    steps: [
      {
        move: 'Na6',
        idea: t`Ton cavalier défend la case c7. Il est au bord, mais il empêche la fourchette.`,
        bad: {
          Nbd7: [t`Tu développes un cavalier, mais c7 n'est pas défendu : le cavalier blanc y donne échec et prend ta tour.`, 'Nxc7+ Ke7 Nxa8'],
          Be7: [t`Tu prépares le roque, mais la fourchette arrive avant : échec au roi et la tour a8 est perdue.`, 'Nxc7+ Kf8 Nxa8'],
        },
      },
    ],
  },
];
