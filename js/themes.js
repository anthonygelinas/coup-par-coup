// Thèmes des problèmes tactiques : nom, indice donné pendant l'exercice, explication donnée à la fin.

import { t } from './lang.js';

export const THEMES = {
  hangingPiece: {
    name: t`Pièce en prise`,
    hint: t`une pièce adverse n'est pas défendue, ou pas assez. Laquelle peux-tu prendre sans rien perdre ?`,
    explain: t`une pièce non défendue se prend gratuitement. Avant chaque coup, regarde ce qui n'est pas protégé, chez toi comme chez l'adversaire.`,
  },
  fork: {
    name: t`Fourchette`,
    hint: t`cherche un coup qui attaque deux cibles à la fois.`,
    explain: t`une seule pièce attaque deux cibles en même temps. L'adversaire ne peut en sauver qu'une.`,
  },
  pin: {
    name: t`Clouage`,
    hint: t`une pièce adverse ne peut pas bouger sans exposer une pièce plus précieuse placée derrière elle. Profites-en.`,
    explain: t`une pièce clouée ne peut pas bouger sans exposer ce qui est derrière elle. On peut l'attaquer encore, ou profiter du fait qu'elle ne défend plus rien.`,
  },
  skewer: {
    name: t`Enfilade`,
    hint: t`attaque une pièce de grande valeur : quand elle s'écartera, tu prendras celle qui est derrière.`,
    explain: t`c'est l'inverse du clouage : la pièce la plus précieuse est devant. Elle doit s'écarter et laisse prendre celle qui est derrière.`,
  },
  discoveredAttack: {
    name: t`Attaque à la découverte`,
    hint: t`déplace une pièce pour dégager la ligne d'une autre pièce placée derrière elle.`,
    explain: t`en bougeant une pièce, tu ouvres la ligne d'une autre. Cela fait deux menaces en un seul coup.`,
  },
  mateIn1: {
    name: t`Mat en 1`,
    hint: t`il y a un échec et mat en un seul coup. Passe en revue tous tes échecs.`,
    explain: t`regarde toujours tous les échecs possibles : l'un d'eux est peut-être mat.`,
  },
  mateIn2: {
    name: t`Mat en 2`,
    hint: t`tu peux mater en deux coups. Commence par un échec qui ne laisse qu'une réponse.`,
    explain: t`un échec qui force la réponse adverse, puis le mat. Les coups forcés (échecs, prises) se calculent en premier.`,
  },
};
