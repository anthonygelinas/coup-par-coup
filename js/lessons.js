// Leçons guidées : une idée à la fois, avec de petites questions sur l'échiquier.
// Types d'étape : info (lire, puis continuer), quiz (choisir une réponse), move (jouer le bon coup).

import { t } from './lang.js';

export const LESSONS = [
  {
    id: 'valeur',
    title: t`La valeur des pièces`,
    steps: [
      {
        type: 'info',
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        text: t`<p>Chaque pièce a une valeur, comptée en pions : le <b>pion</b> vaut 1, le <b>cavalier</b> et le <b>fou</b> valent 3, la <b>tour</b> vaut 5 et la <b>dame</b> vaut 9. Le roi n'a pas de prix : le perdre, c'est perdre la partie.</p><p>Avant chaque prise, compare ce que tu donnes et ce que tu reçois.</p>`,
      },
      {
        type: 'move',
        fen: '6k1/p4ppp/8/4p3/3r4/5N2/PP3PPP/6K1 w - - 0 1',
        text: t`<p>Ton cavalier peut prendre la tour en d4, mais elle est défendue par le pion e5. Est-ce que ça vaut le coup ? Joue le coup que tu choisis.</p>`,
        accept: ['Nxd4'],
        hint: t`Compte : tu donnes un cavalier (3) et tu reçois une tour (5).`,
        ok: t`<p>Oui ! Même si le pion reprend ton cavalier, tu as donné 3 pour recevoir 5. C'est ce qu'on appelle gagner la qualité.</p>`,
      },
      {
        type: 'quiz',
        fen: '6k1/5ppp/3p4/4n3/8/8/4QPPP/6K1 w - - 0 1',
        arrows: [['e2', 'e5', 'blue']],
        text: t`<p>Ta dame peut prendre le cavalier en e5. Il est défendu par le pion d6. Tu prends ?</p>`,
        options: [
          { label: t`Oui, je gagne un cavalier`, feedback: t`Non : le pion d6 reprendrait ta dame. Tu donnerais 9 pour recevoir 3.` },
          { label: t`Non, il est défendu`, correct: true, feedback: t`Exact. Le pion d6 reprendrait ta dame : tu donnerais 9 pour recevoir 3. Une pièce défendue ne se prend qu'avec une pièce de valeur égale ou plus faible.` },
        ],
      },
      {
        type: 'move',
        fen: '3r2k1/5pp1/7p/8/8/8/5PPP/R2R2K1 w - - 0 1',
        text: t`<p>Tu as une tour de plus. Quand on a l'avantage matériel, on cherche à <b>échanger les pièces</b> : moins il en reste, plus ton avantage pèse lourd. Quel échange peux-tu proposer ici ?</p>`,
        accept: ['Rxd8+'],
        hint: t`Une de tes tours peut prendre la seule tour noire.`,
        ok: t`<p>Parfait. Il ne reste aux Noirs que leur roi et des pions, et toi tu gardes une tour entière : la partie est gagnée.</p>`,
      },
      {
        type: 'info',
        text: t`<p><b>À retenir</b> : pion 1, cavalier et fou 3, tour 5, dame 9. Avant de prendre, compare ce que tu donnes et ce que tu reçois. Avec du matériel en plus, échange les pièces.</p>`,
      },
    ],
  },
  {
    id: 'compter',
    title: t`Compter les attaquants et les défenseurs`,
    steps: [
      {
        type: 'quiz',
        fen: '6k1/5ppp/5n2/3p4/4P3/2N5/5PPP/6K1 w - - 0 1',
        text: t`<p>Regarde le pion noir en d5. Combien de tes pièces l'attaquent, et combien de pièces noires le défendent ?</p>`,
        options: [
          { label: t`2 attaquants, 1 défenseur`, correct: true, feedback: t`Oui : ton pion e4 et ton cavalier c3 l'attaquent, seul le cavalier f6 le défend.` },
          { label: t`1 attaquant, 1 défenseur`, feedback: t`Regarde encore : ton pion e4 l'attaque, mais ton cavalier c3 aussi.` },
          { label: t`2 attaquants, 2 défenseurs`, feedback: t`Le roi noir est trop loin. Seul le cavalier f6 défend d5.` },
        ],
      },
      {
        type: 'move',
        fen: '6k1/5ppp/5n2/3p4/4P3/2N5/5PPP/6K1 w - - 0 1',
        text: t`<p>La règle : tu peux gagner une pièce si tu as <b>plus d'attaquants qu'elle n'a de défenseurs</b>. Ici, 2 contre 1. Prends le pion, en commençant par ta pièce la moins chère.</p>`,
        accept: ['exd5'],
        hint: t`Commence par le pion : s'il est repris, tu n'auras perdu qu'un pion.`,
        ok: t`<p>Bien. Si le cavalier noir reprend en d5, ton cavalier le reprend à son tour, et les Noirs n'ont plus personne pour répondre. Tu gagnes un pion.</p>`,
      },
      {
        type: 'quiz',
        fen: '6k1/pp3ppp/4bn2/3p4/8/2N2B2/5PPP/5RK1 w - - 0 1',
        text: t`<p>Nouvelle position. Le pion d5 est attaqué par ton cavalier c3 et ton fou f3. Il est défendu par le fou e6 et le cavalier f6. Peux-tu le gagner tout de suite ?</p>`,
        options: [
          { label: t`Oui, je prends`, feedback: t`Compte : 2 attaquants contre 2 défenseurs. Tout s'échangerait et le dernier mot serait aux Noirs. Tu ne gagnerais rien.` },
          { label: t`Non, pas encore`, correct: true, feedback: t`Exact : 2 attaquants contre 2 défenseurs, ce n'est pas assez. Il te faut un attaquant de plus.` },
        ],
      },
      {
        type: 'move',
        fen: '6k1/pp3ppp/4bn2/3p4/8/2N2B2/5PPP/5RK1 w - - 0 1',
        text: t`<p>Ajoute un troisième attaquant sur le pion d5.</p>`,
        accept: ['Rd1'],
        hint: t`Ta tour ne fait rien en f1. Sur quelle colonne se trouve le pion d5 ?`,
        ok: t`<p>Voilà : 3 attaquants contre 2 défenseurs. Le pion d5 ne peut plus être tenu.</p>`,
      },
      {
        type: 'move',
        fen: '6k1/pp3pp1/4bn1p/3p4/8/2N2B2/5PPP/3R2K1 w - - 0 2',
        text: t`<p>Les Noirs n'ont pas ajouté de défenseur. Tu as 3 attaquants contre 2 : prends le pion.</p>`,
        accept: ['Nxd5', 'Bxd5'],
        hint: t`Prends en d5 avec le cavalier ou le fou, et garde la tour pour la fin.`,
        ok: t`<p>Oui. Après tous les échanges en d5, c'est ta tour qui reprend en dernier, et tu as gagné un pion.</p>`,
      },
      {
        type: 'info',
        text: t`<p><b>À retenir</b> : avant de prendre une pièce défendue, compte. Il te faut plus d'attaquants que de défenseurs. S'il en manque un, ajoute-le d'abord. Et commence toujours les échanges par ta pièce la moins chère.</p>`,
      },
    ],
  },
  {
    id: 'tours',
    title: t`Les tours et les colonnes ouvertes`,
    steps: [
      {
        type: 'move',
        fen: 'r5k1/ppp2ppp/8/8/8/8/PPP2PPP/R5K1 w - - 0 1',
        text: t`<p>Une tour derrière ses propres pions ne voit rien. Elle a besoin d'une <b>colonne ouverte</b>, c'est-à-dire sans aucun pion. Ici, les colonnes d et e sont ouvertes. Place ta tour sur l'une d'elles.</p>`,
        accept: ['Rd1', 'Re1'],
        hint: t`Regarde les colonnes où il n'y a plus de pion, ni blanc ni noir.`,
        ok: t`<p>Bien. Sur une colonne ouverte, ta tour voit jusqu'au camp adverse. Le premier qui occupe la colonne ouverte prend souvent l'avantage.</p>`,
      },
      {
        type: 'move',
        fen: 'r5k1/1pp2ppp/p7/8/8/8/PPP2PPP/3R2K1 w - - 0 2',
        text: t`<p>Ta tour tient la colonne d. Son objectif : entrer dans le camp adverse. La <b>septième rangée</b> est la meilleure case d'une tour : elle y attaque les pions qui n'ont pas bougé. Vas-y.</p>`,
        accept: ['Rd7'],
        hint: t`Avance ta tour le long de la colonne d, jusqu'à la rangée des pions noirs.`,
        ok: t`<p>Excellent. Ta tour attaque le pion c7, et la tour noire doit rester passive pour le défendre. Une tour en septième vaut souvent un pion de plus.</p>`,
      },
      {
        type: 'quiz',
        fen: '3r2k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
        text: t`<p>Attention au revers de la médaille. Ton roi est enfermé derrière ses trois pions. Si tu échanges les tours en d8, tout va bien. Mais si ta tour quitte la première rangée, que se passe-t-il ?</p>`,
        options: [
          { label: t`Rien de spécial`, feedback: t`Regarde : la tour noire descendrait en d1 avec échec, et ton roi n'aurait aucune case. C'est le mat du couloir.` },
          { label: t`La tour noire me mate en d1`, correct: true, feedback: t`Oui, c'est le mat du couloir : le roi est coincé derrière ses propres pions. Pour l'éviter, avance un pion (h3 par exemple) pour donner une case de fuite à ton roi.` },
        ],
      },
      {
        type: 'info',
        text: t`<p><b>À retenir</b> : mets tes tours sur les colonnes ouvertes, vise la septième rangée, et donne une case de fuite à ton roi pour éviter le mat du couloir.</p>`,
      },
    ],
  },
  {
    id: 'fous',
    title: t`Le bon et le mauvais fou`,
    steps: [
      {
        type: 'quiz',
        fen: '6k1/3bbppp/1n2p3/3pP3/3P4/2PBBN2/5PPP/6K1 w - - 0 1',
        text: t`<p>Un fou reste toute la partie sur la même couleur de cases. Si tes pions sont plantés sur cette couleur, ils lui bouchent le passage : c'est un <b>mauvais fou</b>. Tes pions c3, d4 et e5 sont sur des cases noires. Lequel de tes fous est le bon ?</p>`,
        options: [
          { label: t`Le fou d3 (cases blanches)`, correct: true, feedback: t`Oui. Aucun de tes pions centraux ne le gêne : il vise l'aile roi adverse par-dessus ta chaîne de pions.` },
          { label: t`Le fou e3 (cases noires)`, feedback: t`Non : il circule sur les cases noires, et tes pions c3, d4 et e5 y sont déjà. Il bute sur ses propres pions.` },
        ],
      },
      {
        type: 'quiz',
        fen: '6k1/3bbppp/1n2p3/3pP3/3P4/2PBBN2/5PPP/6K1 w - - 0 1',
        text: t`<p>Même question pour les Noirs. Leurs pions d5 et e6 sont sur des cases blanches. Quel est leur mauvais fou ?</p>`,
        options: [
          { label: t`Le fou d7`, correct: true, feedback: t`Oui : il est sur les cases blanches, enfermé derrière ses pions d5 et e6. C'est le problème classique des Noirs dans ce genre de position.` },
          { label: t`Le fou e7`, feedback: t`Non, celui-là est sur les cases noires, où les Noirs n'ont pas de pions centraux : il est libre. Le mauvais fou est en d7.` },
        ],
      },
      {
        type: 'move',
        fen: '6k1/3bbppp/1n2p3/3pP3/3P4/2PBBN2/5PPP/6K1 w - - 0 1',
        text: t`<p>Une bonne idée : <b>échanger ton mauvais fou contre le bon fou adverse</b>. Propose l'échange de ton fou e3 contre le fou e7.</p>`,
        accept: ['Bg5'],
        hint: t`Amène ton fou e3 sur la diagonale du fou e7, sur une case protégée par ton cavalier.`,
        ok: t`<p>Bien vu. Si les Noirs échangent, ton cavalier reprend : tu te débarrasses de ton mauvais fou, et il leur reste leur mauvais fou en d7.</p>`,
      },
      {
        type: 'info',
        text: t`<p><b>À retenir</b> : place tes pions sur la couleur opposée à celle de ton fou. Si tu as un mauvais fou, cherche à l'échanger. Et garde ton bon fou.</p>`,
      },
    ],
  },
  {
    id: 'passe',
    title: t`Le pion passé`,
    steps: [
      {
        type: 'quiz',
        fen: '6k1/5ppp/8/1P6/7n/8/5PPP/6K1 w - - 0 1',
        text: t`<p>Un <b>pion passé</b> n'a plus aucun pion adverse devant lui, ni sur sa colonne, ni sur les deux colonnes voisines. Rien ne peut l'arrêter, sauf une pièce. Lequel de tes pions est passé ?</p>`,
        options: [
          { label: t`Le pion b5`, correct: true, feedback: t`Oui : il n'y a aucun pion noir sur les colonnes a, b et c. Sa route vers la promotion est libre.` },
          { label: t`Le pion f2`, feedback: t`Non : il a un pion noir devant lui, en f7, et un autre en g7 sur la colonne voisine. Regarde plutôt du côté de l'aile dame.` },
        ],
      },
      {
        type: 'move',
        fen: '6k1/5ppp/8/1P6/7n/8/5PPP/6K1 w - - 0 1',
        text: t`<p>Un pion passé doit avancer : plus il approche de la promotion, plus il devient dangereux. Ici, le cavalier noir est très loin. Que fais-tu ?</p>`,
        accept: ['b6'],
        hint: t`Rien ne bloque ton pion b. Chaque coup compte : ne laisse pas le cavalier revenir.`,
        ok: t`<p>Oui. Le cavalier a besoin de trois coups pour surveiller la case b8, et ton pion y arrive avant lui. Un pion passé qu'on ne peut plus arrêter vaut une dame.</p>`,
      },
      {
        type: 'move',
        fen: '1r4k1/1P3ppp/8/8/8/8/5PPP/1R4K1 w - - 0 1',
        text: t`<p>Autre position : ton pion est en b7, bloqué par la tour noire, et ta tour le soutient <b>par derrière</b>, la meilleure place pour une tour. Il faut chasser ce bloqueur. Trouve le coup de tour qui prépare l'attaque de la tour b8.</p>`,
        accept: ['Ra1', 'Rc1'],
        hint: t`Ta tour veut arriver sur la huitième rangée, en a8 ou en c8, pour attaquer la tour noire.`,
        ok: t`<p>Bien. Au prochain coup, ta tour va sur la huitième rangée : la tour noire est attaquée et ne peut pas quitter b8 sans laisser le pion faire dame.</p>`,
      },
      {
        type: 'info',
        text: t`<p><b>À retenir</b> : un pion passé est un atout majeur, surtout en finale. Pousse-le, place ta tour derrière lui, et chasse les pièces qui le bloquent. À l'inverse, bloque les pions passés adverses le plus tôt possible.</p>`,
      },
    ],
  },
];
