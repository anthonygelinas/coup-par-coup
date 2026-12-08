# Chouki Chess

Nom de code du projet : Coup par coup.

Un jeu d'échecs avec un coach qui commente chaque coup : parties contre le moteur, ouvertures,
problèmes tactiques, pièges d'ouverture, finales et leçons.
Interface en français, anglais, espagnol, allemand, chinois et japonais. Version web et app iOS (iPhone et iPad).

## Pourquoi ce projet

L'objectif de Chouki Chess est de faciliter l'apprentissage des échecs, chez les enfants comme chez
les adultes.

## Licence

Chouki Chess est un logiciel libre : tu peux le redistribuer et le modifier selon les termes de la
licence publique générale GNU, version 3 (GPLv3), telle que publiée par la Free Software Foundation.
Il est distribué dans l'espoir qu'il sera utile, mais SANS AUCUNE GARANTIE. Le texte complet de la
licence est dans le fichier [LICENSE](LICENSE).

Copyright © 2026 Anthony Gelinas

### Composants tiers

| Composant | Rôle | Licence |
|---|---|---|
| [Stockfish.js](https://github.com/nmrugg/stockfish.js) | moteur d'échecs (dossier `vendor/`) | GPLv3 |
| [chess.js](https://github.com/jhlywa/chess.js) | règles du jeu (dossier `vendor/`) | BSD 2-Clause |
| [Pièces « cburnett »](https://github.com/lichess-org/lila/tree/master/public/piece/cburnett) de Colin M.L. Burnett | dessin des pièces (dossier `pieces/`) | GPLv2 ou ultérieure |
| [Base de problèmes Lichess](https://database.lichess.org/#puzzles) | problèmes tactiques (`js/puzzles.js`) | CC0 |
| [Capacitor](https://capacitorjs.com) | enveloppe de l'app iOS | MIT |

Les pièces des thèmes (dossiers `pieces/licorne`, `pieces/sorcier`, `pieces/hockey`), l'icône et l'écran
de lancement sont des dessins originaux ou dérivés des pièces cburnett, sous la même licence que le projet.

La voix du coach est une voix de synthèse générée par intelligence artificielle (OpenAI). Les enregistrements
ne sont pas dans le dépôt : sans eux, le coach parle avec la voix de l'appareil. `npm run voix` les produit
dans le dossier `audio/` (il faut une clé OpenAI ou ElevenLabs dans `.env`).

## Lancer la version web

Il faut [Node.js](https://nodejs.org) 22.9 ou plus récent.

```
npm install
npm start
```

Puis ouvre http://localhost:5173. Le jeu fonctionne sans aucune clé. Deux fonctions facultatives
demandent une clé d'API, à mettre dans un fichier `.env` (voir `.env.example`) :

- la discussion avec le coach (clé Anthropic) ;
- la voix du coach pour les phrases qui ne sont pas préenregistrées (clé OpenAI ou ElevenLabs).

## Construire l'app iOS

Il faut un Mac avec Xcode.

```
npm install
npx cap add ios      # crée le projet Xcode (dossier ios/), une seule fois
npm run ios          # prépare le contenu (dossier www/) et le copie dans le projet Xcode
npm run ios:ouvrir   # ouvre le projet dans Xcode
npm run test:ios     # joue la suite de tests dans les simulateurs iPhone et iPad
npm run test:ios:rapide   # version simplifiée : iPhone, deux langues, deux minutes
```

Le projet Xcode n'est pas dans le dépôt : Capacitor le crée à partir de `capacitor.config.json`. L'icône et
l'écran de lancement se refont à partir de `pieces/app-icon.svg` (aussi affichée dans l'app) et `tools/app-splash.svg`. Dans Xcode, choisis
ton équipe de signature (cible « App », onglet « Signing & Capabilities »), puis lance l'app sur un simulateur
ou un appareil. L'app fonctionne entièrement hors ligne.

## Organisation du code

- `index.html`, `style.css`, `js/` : la page et le jeu (modules JavaScript, sans étape de compilation).
- `js/i18n/` : traductions et grammaire de chaque langue ; le code source est écrit en français (voir `js/lang.js`).
- `vendor/` : Stockfish et chess.js.
- `pieces/` : images des pièces.
- `server.mjs` : petit serveur local (fichiers, relais vers les services d'IA).
- `tools/` : enregistrement de la voix, préparation de l'app, vérification des traductions, captures d'écran.
  `npm run test:coach` rejoue les cas de référence du coach (`tools/coach-cases.mjs`) : pour chaque position, ce qu'il
  doit dire et ne plus dire à un niveau donné. `node tools/test-coach.mjs --moves "e4 e5 Qh5"` montre ce qu'il dit
  pour un coup, à chaque niveau.
- `tests/` : suite de tests jouée dans l'app iOS.
