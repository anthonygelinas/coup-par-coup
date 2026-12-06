// Répertoire d'ouvertures pour le mode « Ouvertures ».
// Chaque variante est une suite de coups (notation anglaise, lue par chess.js).
// Un coup peut être accompagné d'un texte : pour tes coups, c'est l'idée à retenir ;
// pour ceux de l'adversaire, un bref commentaire.

import { t } from './lang.js';

export const OPENINGS = [
  {
    id: 'italienne',
    name: t`Partie italienne`,
    color: 'w',
    intro: t`Une ouverture naturelle : un pion au centre, les pièces sorties vite, le roi à l'abri.`,
    plan: t`Tes pièces sont sorties et ton roi est à l'abri. Ensuite : amène le cavalier b1 par d2 et f1 vers g3, puis prépare la poussée d4 au bon moment.`,
    lines: [
      {
        name: t`Ligne calme (Giuoco Piano)`,
        moves: [
          ['e4', t`Occupe le centre et ouvre la voie à ton fou et à ta dame.`],
          'e5',
          ['Nf3', t`Sors ton cavalier en attaquant le pion e5 : tu te développes avec une menace.`],
          ['Nc6', t`Les Noirs défendent leur pion.`],
          ['Bc4', t`Place ton fou sur la diagonale qui vise f7, le point le plus fragile des Noirs en début de partie.`],
          'Bc5',
          ['c3', t`Prépare la poussée d4 pour bâtir un grand centre avec l'appui d'un pion.`],
          ['Nf6', t`Les Noirs attaquent ton pion e4.`],
          ['d3', t`Défends e4 solidement. On construit calmement avant d'attaquer.`],
          'd6',
          ['O-O', t`Mets ton roi à l'abri et amène ta tour vers le centre.`],
          'O-O',
          ['Re1', t`La tour soutient e4 et libère la case f1 pour ton cavalier, qui ira de b1 à d2 puis f1.`],
        ],
      },
      {
        name: t`Défense des deux cavaliers`,
        moves: [
          'e4', 'e5', 'Nf3', 'Nc6', 'Bc4',
          ['Nf6', t`Les Noirs contre-attaquent e4 au lieu de sortir leur fou.`],
          ['d3', t`Défends e4. Sauter en g5 est tentant, mais mène à des complications : garde ça pour plus tard.`],
          'Be7',
          ['O-O', t`Roque sans attendre : ton roi est en sécurité et ta tour entre en jeu.`],
          'O-O',
          ['Re1', t`Renforce e4 et libère la case f1 pour ton cavalier.`],
          'd6',
          ['c3', t`Prépare d4 et donne une case de retraite à ton fou en c2.`],
        ],
      },
      {
        name: t`Le piège du cavalier en d4`,
        moves: [
          'e4', 'e5', 'Nf3', 'Nc6', 'Bc4',
          ['Nd4', t`Un piège ! Les Noirs offrent le pion e5.`],
          ['Nxd4', t`Échange simplement les cavaliers. Prendre e5 perdrait : la dame noire sortirait en g5 avec une double attaque.`],
          'exd4',
          ['O-O', t`Roque. Les Noirs ont joué deux fois la même pièce, tu es en avance de développement.`],
        ],
      },
      {
        name: t`Contre un coup passif (h6)`,
        moves: [
          'e4', 'e5', 'Nf3', 'Nc6', 'Bc4',
          ['h6', t`Un coup de pion inutile : les Noirs perdent un temps.`],
          ['d4', t`Ouvre le centre tout de suite pour profiter de ton avance de développement.`],
          'exd4',
          ['Nxd4', t`Reprends avec le cavalier, qui s'installe au centre.`],
        ],
      },
    ],
  },
  {
    id: 'londres',
    name: t`Système de Londres`,
    color: 'w',
    intro: t`Un système facile à retenir : tu joues presque les mêmes coups quoi que fassent les Noirs.`,
    plan: t`Tu as ton triangle de pions c3, d4, e3 et tes pièces sont dehors. Ensuite : roque, installe un cavalier en e5 et cherche l'attaque sur l'aile roi.`,
    lines: [
      {
        name: t`Ligne principale`,
        moves: [
          ['d4', t`Occupe le centre. Le pion d4 est déjà protégé par ta dame.`],
          'd5',
          ['Bf4', t`Sors ton fou avant de jouer e3, sinon il resterait enfermé derrière tes pions.`],
          'Nf6',
          ['e3', t`Soutiens d4 et ouvre la diagonale de ton autre fou.`],
          'e6',
          ['Nf3', t`Développe ton cavalier, qui contrôle la case e5.`],
          ['Bd6', t`Les Noirs proposent l'échange de ton bon fou.`],
          ['Bg3', t`Garde ton fou. Si les Noirs l'échangent, tu reprends avec le pion h et ta tour gagne une colonne ouverte.`],
          'O-O',
          ['Bd3', t`Ton fou vise le roque adverse sur la diagonale b1-h7.`],
          ['c5', t`Les Noirs attaquent ton centre.`],
          ['c3', t`Renforce d4. Tes pions c3, d4 et e3 forment un triangle très solide.`],
          'Nc6',
          ['Nbd2', t`Sors ton dernier cavalier sans bloquer ton pion c. Il soutient la poussée e4 ou le saut en e5.`],
        ],
      },
      {
        name: t`Les Noirs attaquent tôt avec c5`,
        moves: [
          'd4', 'd5', 'Bf4',
          ['c5', t`Les Noirs attaquent d4 tout de suite.`],
          ['e3', t`Ne prends pas en c5 : garde ton centre et soutiens d4.`],
          'Nc6',
          ['c3', t`Consolide d4, que les Noirs attaquent maintenant deux fois.`],
          'Nf6',
          ['Nd2', t`Développe ce cavalier par d2 pour laisser ton pion c3 soutenir le centre.`],
          'e6',
          ['Ngf3', t`Sors ton second cavalier : il contrôle e5, la case clé du système de Londres.`],
          'Bd6',
          ['Bg3', t`Comme toujours, garde ton fou : un échange en g3 t'ouvrirait la colonne h.`],
        ],
      },
      {
        name: t`La dame noire attaque b2`,
        moves: [
          'd4', 'd5', 'Bf4', 'c5', 'e3', 'Nc6', 'c3',
          ['Qb6', t`La dame noire vise ton pion b2, que le fou ne défend plus.`],
          ['Qb3', t`Défends b2 en proposant l'échange des dames. Si les Noirs échangent, ta tour gagne la colonne a.`],
          ['c4', t`Les Noirs chassent ta dame et ferment le jeu.`],
          ['Qc2', t`Recule en gardant l'œil sur la diagonale. Le centre est fermé : tu pourras préparer la poussée e4.`],
        ],
      },
      {
        name: t`Contre le fianchetto (g6)`,
        moves: [
          'd4',
          'Nf6',
          ['Bf4', t`Même plan contre presque tout : le fou sort d'abord en f4.`],
          'g6',
          ['e3', t`Soutiens d4 et prépare la sortie de ton autre fou.`],
          'Bg7',
          ['Nf3', t`Développe ton cavalier et contrôle e5.`],
          'O-O',
          ['Be2', t`Contre le fianchetto, le fou est mieux en e2 : en d3, il buterait sur le pion g6.`],
          'd6',
          ['h3', t`Donne une case de retraite en h2 à ton fou, au cas où un cavalier viendrait l'attaquer.`],
          'Nbd7',
          ['O-O', t`Roque. Ta position n'a aucune faiblesse.`],
        ],
      },
    ],
  },
  {
    id: 'e5',
    name: t`Avec les Noirs contre 1. e4 : jouer e5`,
    color: 'b',
    intro: t`La réponse la plus classique : tu prends ta part du centre et tu te développes aussi vite que les Blancs.`,
    plan: t`Tu as un pion au centre, tes pièces sont sorties et ton roi est à l'abri. Ensuite : place tes tours sur les colonnes centrales et cherche la poussée d5 quand elle est possible.`,
    lines: [
      {
        name: t`Contre la Partie italienne`,
        moves: [
          'e4',
          ['e5', t`Réponds au centre par le centre : tu prends ta part d'espace et tu ouvres tes pièces.`],
          ['Nf3', t`Les Blancs attaquent ton pion e5.`],
          ['Nc6', t`Défends ton pion e5 en développant un cavalier.`],
          'Bc4',
          ['Bc5', t`Sors ton fou sur sa meilleure diagonale, face au point f2.`],
          'c3',
          ['Nf6', t`Développe-toi en attaquant e4 : les Blancs doivent s'occuper de leur pion.`],
          'd3',
          ['d6', t`Soutiens e5 et ouvre la diagonale de ton fou c8.`],
          'O-O',
          ['O-O', t`Roque à ton tour. La position est équilibrée et saine.`],
        ],
      },
      {
        name: t`Contre la Partie espagnole`,
        moves: [
          'e4', 'e5', 'Nf3', 'Nc6',
          ['Bb5', t`Le fou attaque le cavalier qui défend e5.`],
          ['a6', t`Demande au fou ce qu'il veut faire. Il ne gagne pas e5 : s'il prend en c6 puis en e5, ta dame en d4 récupère le pion.`],
          'Ba4',
          ['Nf6', t`Développe-toi en attaquant e4.`],
          'O-O',
          ['Be7', t`Prépare ton roque. Le fou en e7 protège aussi ton roi sur la colonne e.`],
          ['Re1', t`Les Blancs défendent e4 : la menace sur e5 devient réelle.`],
          ['b5', t`Chasse le fou pour libérer ton cavalier c6 de la pression.`],
          'Bb3',
          ['d6', t`Soutiens e5 et ouvre ton fou c8.`],
          'c3',
          ['O-O', t`Roque. Tu as atteint la position principale de l'Espagnole.`],
        ],
      },
      {
        name: t`Contre la Partie écossaise`,
        moves: [
          'e4', 'e5', 'Nf3', 'Nc6',
          ['d4', t`Les Blancs ouvrent le centre tout de suite.`],
          ['exd4', t`Prends : sinon tu perdrais e5 ou du terrain.`],
          'Nxd4',
          ['Nf6', t`Développe-toi en attaquant e4.`],
          'Nc3',
          ['Bb4', t`Cloue le cavalier qui défend e4 : la pression sur ce pion augmente.`],
          'Nxc6',
          ['bxc6', t`Reprends vers le centre : ton pion c6 soutiendra la poussée d5.`],
          'Bd3',
          ['d5', t`Frappe au centre. Tu as égalisé et tes pièces sont actives.`],
        ],
      },
      {
        name: t`Contre la tentative de mat du berger`,
        moves: [
          'e4', 'e5',
          ['Qh5', t`La dame sort très tôt et attaque e5.`],
          ['Nc6', t`Défends e5 en te développant. La dame blanche est sortie trop tôt, tu vas gagner du temps sur elle.`],
          ['Bc4', t`Attention : les Blancs menacent mat en f7 !`],
          ['g6', t`Bloque la dame avec ce pion, qui prépare aussi la sortie de ton fou en g7.`],
          ['Qf3', t`La menace de mat en f7 revient.`],
          ['Nf6', t`Pare le mat en sortant ton cavalier.`],
          'Ne2',
          ['Bg7', t`Termine ton fianchetto. Tu es mieux développé et tu vas pouvoir roquer.`],
        ],
      },
    ],
  },
  {
    id: 'gdr',
    name: t`Avec les Noirs contre 1. d4 : Gambit dame refusé`,
    color: 'b',
    intro: t`Une défense très solide : tu tiens le centre avec tes pions et tu développes tes pièces derrière.`,
    plan: t`Ton centre tient bon et ton roi est à l'abri. Ensuite : libère ton jeu avec la poussée c5, et trouve une bonne case pour ton fou c8, souvent par b6 puis b7.`,
    lines: [
      {
        name: t`Ligne principale`,
        moves: [
          'd4',
          ['d5', t`Prends ta part du centre et empêche la poussée e4.`],
          ['c4', t`Les Blancs offrent un pion pour détourner ton pion d5.`],
          ['e6', t`Soutiens d5 avec un pion. Prendre c4 abandonnerait le centre aux Blancs.`],
          'Nc3',
          ['Nf6', t`Développe ton cavalier, qui défend d5 une fois de plus.`],
          ['Bg5', t`Le fou cloue ton cavalier sur ta dame.`],
          ['Be7', t`Décloue ton cavalier et prépare le roque.`],
          'e3',
          ['O-O', t`Roque : ton roi est en sécurité avant que le centre ne s'ouvre.`],
          'Nf3',
          ['Nbd7', t`Sors ton second cavalier, qui soutient f6. Il reste derrière le pion c, qui pourra encore avancer.`],
          'Rc1',
          ['c6', t`Consolide d5. Tu obtiens une position très solide, sans faiblesse.`],
        ],
      },
      {
        name: t`Variante d'échange`,
        moves: [
          'd4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6',
          ['cxd5', t`Les Blancs échangent au centre.`],
          ['exd5', t`Reprends avec le pion e : tu gardes un pion au centre et tu libères ton fou c8.`],
          'Bg5',
          ['Be7', t`Décloue ton cavalier f6 et prépare le roque.`],
          'e3',
          ['O-O', t`Roque sans attendre.`],
          'Bd3',
          ['Nbd7', t`Sors ton cavalier en d7, d'où il pourra aller en f8 pour protéger ton roi.`],
          'Qc2',
          ['Re8', t`La tour prend la colonne e à moitié ouverte et libère f8 pour ton cavalier.`],
        ],
      },
      {
        name: t`Contre le système de Londres`,
        moves: [
          'd4', 'd5',
          ['Bf4', t`Les Blancs choisissent le système de Londres.`],
          ['Nf6', t`Développe-toi normalement : ce système ne crée pas de menace immédiate.`],
          'e3',
          ['c5', t`Attaque le centre blanc tout de suite et gagne de l'espace à l'aile dame.`],
          'c3',
          ['Nc6', t`Ajoute de la pression sur d4.`],
          'Nd2',
          ['e6', t`Ouvre la diagonale de ton fou f8.`],
          'Ngf3',
          ['Bd6', t`Propose l'échange du fou f4, la meilleure pièce des Blancs.`],
        ],
      },
      {
        name: t`Les Blancs commencent par le cavalier`,
        moves: [
          'd4', 'd5',
          ['Nf3', t`Les Blancs retardent c4.`],
          ['Nf6', t`Développe ton cavalier et garde toutes tes options.`],
          'c4',
          ['e6', t`Soutiens d5, comme dans la ligne principale.`],
          'Nc3',
          ['Be7', t`Sors ton fou et prépare le roque.`],
          'Bg5',
          ['O-O', t`Roque. Tu retrouves la position principale par un autre ordre de coups.`],
          'e3',
          ['Nbd7', t`Sors ton second cavalier, qui soutient f6.`],
        ],
      },
    ],
  },
  {
    id: 'gambit-dame',
    name: t`Gambit dame`,
    color: 'w',
    intro: t`Tu attaques le centre noir de côté avec le pion c. Ce n'est pas un vrai sacrifice : le pion se récupère presque toujours.`,
    plan: t`Tes pièces sont sorties et tu as plus d'espace au centre. Ensuite : roque, mets tes tours sur les colonnes c et d, et prépare la poussée e4.`,
    lines: [
      {
        name: t`Gambit dame refusé`,
        moves: [
          ['d4', t`Occupe le centre. Ce pion est déjà protégé par ta dame.`],
          'd5',
          ['c4', t`Attaque le pion d5 de côté. Si les Noirs prennent, tu auras deux pions au centre contre un seul.`],
          ['e6', t`Les Noirs soutiennent d5, mais enferment leur fou c8.`],
          ['Nc3', t`Développe ton cavalier en ajoutant de la pression sur d5.`],
          'Nf6',
          ['Bg5', t`Cloue le cavalier qui défend d5. Ton fou sort avant que tu joues e3.`],
          'Be7',
          ['e3', t`Soutiens d4 et ouvre ton fou f1. Ton autre fou est déjà dehors, il ne sera pas enfermé.`],
          'O-O',
          ['Nf3', t`Sors ton second cavalier, qui surveille e5.`],
          'Nbd7',
          ['Rc1', t`Place ta tour sur la colonne c, qui va s'ouvrir dès que les pions s'échangeront.`],
        ],
      },
      {
        name: t`Gambit dame accepté`,
        moves: [
          'd4', 'd5', 'c4',
          ['dxc4', t`Les Noirs prennent le pion et abandonnent le centre.`],
          ['e3', t`Ouvre ton fou f1, qui attaque déjà le pion c4. Rien ne presse : les Noirs ne peuvent pas le garder.`],
          'Nf6',
          ['Bxc4', t`Reprends le pion en développant ton fou sur une belle diagonale.`],
          'e6',
          ['Nf3', t`Développe ton cavalier et prépare le roque.`],
          ['c5', t`Les Noirs attaquent ton centre.`],
          ['O-O', t`Roque. Tu as récupéré ton pion et tu es mieux développé.`],
        ],
      },
      {
        name: t`Le piège : les Noirs s'accrochent au pion`,
        moves: [
          'd4', 'd5', 'c4', 'dxc4', 'e3',
          ['b5', t`Les Noirs veulent garder le pion c4. C'est une erreur connue.`],
          ['a4', t`Attaque tout de suite la chaîne de pions qui protège c4.`],
          'c6',
          ['axb5', t`Échange : le pion c6 va devoir reprendre et ouvrir la grande diagonale.`],
          'cxb5',
          ['Qf3', t`Ta dame attaque la tour a8 sur la diagonale, et rien ne peut s'interposer sans perdre une pièce. Tu gagnes du matériel.`],
        ],
      },
      {
        name: t`Défense slave`,
        moves: [
          'd4', 'd5', 'c4',
          ['c6', t`Les Noirs soutiennent d5 sans enfermer leur fou c8.`],
          ['Nf3', t`Développe-toi. Contre la Slave, on sort d'abord ce cavalier.`],
          'Nf6',
          ['Nc3', t`Ajoute de la pression sur d5.`],
          ['dxc4', t`Les Noirs prennent maintenant, et menacent de garder le pion avec b5.`],
          ['a4', t`Empêche b5. Le pion c4 ne pourra plus être défendu, tu le reprendras tranquillement.`],
          'Bf5',
          ['e3', t`Ouvre ton fou f1, qui vise c4.`],
          'e6',
          ['Bxc4', t`Récupère le pion en te développant. Il ne reste qu'à roquer.`],
        ],
      },
    ],
  },
  {
    id: 'espagnole',
    name: t`Partie espagnole`,
    color: 'w',
    intro: t`L'ouverture la plus jouée par les champions : ton fou met la pression sur le cavalier qui défend e5.`,
    plan: t`Ton roi est à l'abri et ton centre est solide. Ensuite : pousse d4 avec l'appui de c3, et amène le cavalier b1 par d2 et f1 vers g3.`,
    lines: [
      {
        name: t`Ligne principale`,
        moves: [
          ['e4', t`Occupe le centre et ouvre ton fou et ta dame.`],
          'e5',
          ['Nf3', t`Sors ton cavalier en attaquant e5.`],
          'Nc6',
          ['Bb5', t`Attaque le cavalier qui défend e5. La menace n'est pas immédiate, mais la pression va durer.`],
          ['a6', t`Les Noirs demandent à ton fou de choisir.`],
          ['Ba4', t`Recule en gardant la pression sur le cavalier. Prendre en c6 donnerait la paire de fous aux Noirs.`],
          'Nf6',
          ['O-O', t`Roque. Ton pion e4 n'est pas vraiment en danger : s'il est pris, ta tour viendra en e1.`],
          'Be7',
          ['Re1', t`Défends e4 pour de bon. Maintenant, tu menaces vraiment de gagner e5.`],
          ['b5', t`Les Noirs chassent ton fou pour soulager leur cavalier.`],
          ['Bb3', t`Ton fou se retrouve sur la diagonale qui vise f7.`],
          'd6',
          ['c3', t`Prépare d4 et offre la case c2 à ton fou s'il est attaqué par un cavalier.`],
          'O-O',
          ['h3', t`Empêche le fou noir de venir clouer ton cavalier en g4 avant que tu pousses d4.`],
        ],
      },
      {
        name: t`Les Noirs chassent le fou tout de suite`,
        moves: [
          'e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4',
          ['b5', t`Les Noirs chassent encore ton fou.`],
          ['Bb3', t`Recule sur la diagonale qui vise f7 : ton fou y est très bien.`],
          'Nf6',
          ['O-O', t`Roque sans t'occuper du pion e4, comme dans la ligne principale.`],
          'Be7',
          ['Re1', t`Protège e4 et place ta tour face au roi noir.`],
          'd6',
          ['c3', t`Prépare la poussée d4 et garde une retraite pour ton fou.`],
        ],
      },
      {
        name: t`Défense berlinoise (version calme)`,
        moves: [
          'e4', 'e5', 'Nf3', 'Nc6', 'Bb5',
          ['Nf6', t`Les Noirs contre-attaquent e4 sans chasser ton fou.`],
          ['d3', t`Défends e4 simplement. Tu évites les longues variantes de la Berlinoise.`],
          'Bc5',
          ['c3', t`Prépare d4 et enlève la case d4 au cavalier noir.`],
          'O-O',
          ['O-O', t`Roque à ton tour.`],
          'd6',
          ['Nbd2', t`Développe ton cavalier sans bloquer le pion c3. Il ira vers f1 puis g3.`],
        ],
      },
      {
        name: t`Les Noirs défendent avec d6`,
        moves: [
          'e4', 'e5', 'Nf3', 'Nc6', 'Bb5',
          ['d6', t`Les Noirs défendent e5, mais leur cavalier c6 est maintenant cloué.`],
          ['d4', t`Frappe au centre tout de suite : le cavalier cloué ne défend plus vraiment e5.`],
          'Bd7',
          ['Nc3', t`Développe ton cavalier et garde la tension au centre.`],
          'Nf6',
          ['O-O', t`Roque. Tu as plus d'espace et toutes tes pièces sortent facilement.`],
        ],
      },
    ],
  },
  {
    id: 'caro-kann',
    name: t`Avec les Noirs contre 1. e4 : Caro-Kann`,
    color: 'b',
    intro: t`Une défense très solide : tu prépares d5 avec c6, et ton fou c8 sort avant que tu joues e6.`,
    plan: t`Ta position n'a aucune faiblesse. Ensuite : joue e6, sors tes pièces de l'aile roi, roque, et attaque le centre blanc avec c5.`,
    lines: [
      {
        name: t`Variante classique`,
        moves: [
          'e4',
          ['c6', t`Prépare la poussée d5 : si les Blancs prennent, tu reprendras avec un pion.`],
          'd4',
          ['d5', t`Attaque le pion e4 et prends ta part du centre.`],
          'Nc3',
          ['dxe4', t`Échange au centre pour libérer ton jeu.`],
          'Nxe4',
          ['Bf5', t`Sors ton fou avec gain de temps : il attaque le cavalier. C'est tout l'intérêt de la Caro-Kann.`],
          'Ng3',
          ['Bg6', t`Recule ton fou, il reste sur sa bonne diagonale.`],
          ['h4', t`Les Blancs menacent h5 pour piéger ton fou.`],
          ['h6', t`Donne une case de fuite en h7 à ton fou.`],
          'Nf3',
          ['Nd7', t`Développe ton cavalier et empêche le cavalier blanc de s'installer en e5.`],
        ],
      },
      {
        name: t`Variante d'avance`,
        moves: [
          'e4', 'c6', 'd4', 'd5',
          ['e5', t`Les Blancs avancent et gagnent de l'espace.`],
          ['Bf5', t`Sors ton fou avant de jouer e6, sinon il resterait enfermé.`],
          'Nf3',
          ['e6', t`Maintenant que le fou est dehors, soutiens d5 et ouvre ton fou f8.`],
          'Be2',
          ['c5', t`Attaque la base de la chaîne de pions blancs, en d4.`],
          'O-O',
          ['Nc6', t`Ajoute de la pression sur d4.`],
        ],
      },
      {
        name: t`Variante d'échange`,
        moves: [
          'e4', 'c6', 'd4', 'd5',
          ['exd5', t`Les Blancs échangent au centre.`],
          ['cxd5', t`Reprends avec le pion c : tu gardes un pion au centre.`],
          'Bd3',
          ['Nc6', t`Développe ton cavalier en attaquant d4.`],
          'c3',
          ['Nf6', t`Sors ton second cavalier.`],
          'Bf4',
          ['Bg4', t`Sors ton fou avant de jouer e6. Il gêne la dame blanche.`],
        ],
      },
      {
        name: t`Les Blancs sortent les deux cavaliers`,
        moves: [
          'e4', 'c6',
          ['Nf3', t`Les Blancs se développent sans jouer d4.`],
          ['d5', t`Joue ton coup thématique quand même.`],
          'Nc3',
          ['Bg4', t`Cloue le cavalier f3. Ici, ton fou sort de ce côté.`],
          'h3',
          ['Bxf3', t`Échange ton fou : tes pions iront sur les cases blanches et feront son travail.`],
          'Qxf3',
          ['e6', t`Construis ton centre solide. Tu n'as plus de mauvais fou.`],
        ],
      },
    ],
  },
  {
    id: 'est-indienne',
    name: t`Avec les Noirs contre 1. d4 : Est-indienne`,
    color: 'b',
    intro: t`Un système à retenir une fois pour toutes : cavalier f6, fianchetto, roque, puis tu attaques le centre avec e5.`,
    plan: t`Ton roi est en sécurité derrière ton fou g7. Ensuite : quand le centre est fermé, recule le cavalier f6 et pousse f5 pour attaquer à l'aile roi.`,
    lines: [
      {
        name: t`Ligne principale`,
        moves: [
          'd4',
          ['Nf6', t`Développe ton cavalier et empêche e4 pour l'instant.`],
          'c4',
          ['g6', t`Prépare le fianchetto : ton fou ira en g7, sur la grande diagonale.`],
          'Nc3',
          ['Bg7', t`Ton fou vise le centre blanc de loin.`],
          ['e4', t`Les Blancs construisent un grand centre. Tu l'attaqueras plus tard.`],
          ['d6', t`Contrôle e5 et empêche les pions blancs d'avancer.`],
          'Nf3',
          ['O-O', t`Roque d'abord. Ton roi est en sécurité avant que le combat commence.`],
          'Be2',
          ['e5', t`Voilà le coup clé : tu attaques le centre. Le pion n'est pas perdu, tu le récupérerais.`],
          'O-O',
          ['Nc6', t`Augmente la pression sur d4 pour forcer les Blancs à choisir.`],
          ['d5', t`Les Blancs ferment le centre en gagnant un temps sur ton cavalier.`],
          ['Ne7', t`Le cavalier part vers l'aile roi, où tu vas attaquer.`],
        ],
      },
      {
        name: t`Les Blancs échangent au centre`,
        moves: [
          'd4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O', 'Be2', 'e5',
          ['dxe5', t`Les Blancs échangent les pions.`],
          ['dxe5', t`Reprends. Ton pion e5 n'est pas vraiment en prise.`],
          'Qxd8',
          ['Rxd8', t`Reprends avec la tour, qui prend la colonne ouverte. Si le cavalier blanc prend e5, ton cavalier prend e4 : tout est égal.`],
        ],
      },
      {
        name: t`Variante Sämisch (f3)`,
        moves: [
          'd4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6',
          ['f3', t`Les Blancs soutiennent e4 avec un pion.`],
          ['O-O', t`Même plan : roque d'abord.`],
          'Be3',
          ['e5', t`Attaque le centre, comme toujours.`],
          'd5',
          ['Nh5', t`Libère ton pion f : tu prépares la poussée f5.`],
        ],
      },
      {
        name: t`Les Blancs ne jouent pas c4`,
        moves: [
          'd4', 'Nf6',
          ['Nf3', t`Les Blancs jouent plus calmement.`],
          ['g6', t`Ton système marche contre presque tout : même fianchetto.`],
          'Bf4',
          ['Bg7', t`Installe ton fou sur la grande diagonale.`],
          'e3',
          ['O-O', t`Roque.`],
          'Be2',
          ['d6', t`Contrôle e5 et prépare la sortie de ton cavalier.`],
          'h3',
          ['Nbd7', t`Développe ton cavalier, qui soutiendra la poussée e5.`],
        ],
      },
    ],
  },
];

// Mise en forme : pour chaque ouverture, liste des coups par variante et idées par chemin.
for (const o of OPENINGS) {
  o.ideas = {};
  for (const line of o.lines) {
    line.sans = line.moves.map((m) => (Array.isArray(m) ? m[0] : m));
    line.moves.forEach((m, i) => {
      const key = line.sans.slice(0, i + 1).join(' ');
      if (Array.isArray(m) && !o.ideas[key]) o.ideas[key] = m[1];
    });
  }
}

const startsWith = (sans, path) => path.every((m, i) => sans[i] === m);

// Variantes encore compatibles avec les coups joués.
export function matchingLines(opening, path) {
  return opening.lines.map((line, index) => ({ line, index }))
    .filter(({ line }) => line.sans.length >= path.length && startsWith(line.sans, path));
}

// Coups suivants possibles (un seul pour le joueur, plusieurs pour l'adversaire).
export function nextMoves(opening, path, only = null) {
  const out = new Map();
  for (const { line, index } of matchingLines(opening, path)) {
    if (only != null && index !== only) continue;
    const san = line.sans[path.length];
    if (!san) continue;
    if (!out.has(san)) out.set(san, []);
    out.get(san).push(index);
  }
  return out;
}

export const ideaFor = (opening, path) => opening.ideas[path.join(' ')] || '';

// Noms des ouvertures courantes, pour l'affichage pendant une partie.
const NAMES = [
  ['e4 e5 Nf3 Nc6 Bc4', t`Partie italienne`],
  ['e4 e5 Nf3 Nc6 Bb5', t`Partie espagnole`],
  ['e4 e5 Nf3 Nc6 d4', t`Partie écossaise`],
  ['e4 e5 Nf3 Nc6 Nc3', t`Partie des trois cavaliers`],
  ['e4 e5 Nf3 Nf6', t`Défense Petrov`],
  ['e4 e5 Nf3 d6', t`Défense Philidor`],
  ['e4 e5 f4', t`Gambit du roi`],
  ['e4 e5 Nc3', t`Partie viennoise`],
  ['e4 e5 Qh5', t`Sortie de dame précoce`],
  ['e4 e5', t`Début ouvert`],
  ['e4 c5', t`Défense sicilienne`],
  ['e4 e6', t`Défense française`],
  ['e4 c6', t`Défense Caro-Kann`],
  ['e4 d5', t`Défense scandinave`],
  ['e4 d6', t`Défense Pirc`],
  ['e4 Nf6', t`Défense Alekhine`],
  ['e4 g6', t`Défense moderne`],
  ['d4 d5 c4 e6', t`Gambit dame refusé`],
  ['d4 d5 c4 dxc4', t`Gambit dame accepté`],
  ['d4 d5 c4 c6', t`Défense slave`],
  ['d4 d5 c4', t`Gambit dame`],
  ['d4 d5 Bf4', t`Système de Londres`],
  ['d4 Nf6 Bf4', t`Système de Londres`],
  ['d4 Nf6 c4 g6 Nc3 d5', t`Défense Grünfeld`],
  ['d4 Nf6 c4 g6', t`Défense est-indienne`],
  ['d4 Nf6 c4 e6 Nc3 Bb4', t`Défense nimzo-indienne`],
  ['d4 Nf6 c4 e6 Nf3 b6', t`Défense ouest-indienne`],
  ['d4 Nf6 c4 c5', t`Défense Benoni`],
  ['d4 f5', t`Défense hollandaise`],
  ['d4 d5', t`Jeu du pion dame`],
  ['d4 Nf6', t`Défense indienne`],
  ['c4', t`Ouverture anglaise`],
  ['Nf3', t`Ouverture Réti`],
  ['f4', t`Ouverture Bird`],
  ['b3', t`Ouverture Larsen`],
  ['e4', t`Ouverture du pion roi`],
  ['d4', t`Ouverture du pion dame`],
].map(([moves, name]) => [moves.split(' '), name]);

// Nom de l'ouverture jouée (préfixe le plus long reconnu), ou chaîne vide.
export function openingName(path) {
  let best = null;
  for (const [moves, name] of NAMES) {
    if (moves.length <= path.length && startsWith(path, moves) && (!best || moves.length > best[0].length)) {
      best = [moves, name];
    }
  }
  return best ? best[1] : '';
}
