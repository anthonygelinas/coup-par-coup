// Fenêtre « À propos » : mention de la voix générée par IA, licence du logiciel, accès au code source
// et composants tiers. Elle s'ouvre par un lien en bas de l'accueil. Ce module s'installe tout seul.

import { t } from './lang.js';

// Adresse du code source publié (obligation de la licence GPLv3).
export const SOURCE_URL = 'https://github.com/anthonygelinas/coup-par-coup';
const VERSION = '1.0';

const PARTS = [
  ['Stockfish', t`moteur d'échecs`, 'GPLv3', 'https://github.com/nmrugg/stockfish.js'],
  ['chess.js', t`règles du jeu`, 'BSD 2-Clause', 'https://github.com/jhlywa/chess.js'],
  ['cburnett', t`dessin des pièces, par Colin M.L. Burnett`, 'GPLv2+', 'https://github.com/lichess-org/lila/tree/master/public/piece/cburnett'],
  ['Lichess', t`problèmes tactiques`, 'CC0', 'https://database.lichess.org/#puzzles'],
  ['Fredoka', t`police de caractères`, 'OFL 1.1', 'https://github.com/hafontia/Fredoka-One'],
  ['Capacitor', t`enveloppe des apps iOS et Android`, 'MIT', 'https://capacitorjs.com'],
  ['Capacitor App', t`bouton Retour dans l'app Android`, 'MIT', 'https://capacitorjs.com'],
  ['Capacitor Text to Speech', t`voix de l'appareil dans l'app Android`, 'MIT', 'https://github.com/capacitor-community/text-to-speech'],
];

let modal = null;

function build() {
  modal = document.createElement('div');
  modal.id = 'aboutModal';
  modal.className = 'about-modal';
  modal.hidden = true;
  const link = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
  modal.innerHTML = `
    <div class="modal-box about-box" role="dialog" aria-modal="true" aria-labelledby="aboutTitle">
      <div class="modal-head">
        <h2 id="aboutTitle">${t`À propos`}</h2>
        <button id="aboutClose" class="ghost" aria-label="${t`Fermer`}">✕</button>
      </div>
      <div class="about-body">
        <p><b>Chouki Chess</b> · ${t`version ${VERSION}`}</p>
        <h3>${t`Voix du coach`}</h3>
        <p>${t`La voix du coach est une voix de synthèse, générée par intelligence artificielle (OpenAI). Ce n'est pas la voix d'une personne.`}</p>
        <h3>${t`Tes données`}</h3>
        <p>${t`Tes parties, tes réglages et ta progression sont enregistrés uniquement sur cet appareil.`}</p>
        <h3>${t`Logiciel libre`}</h3>
        <p>${t`Chouki Chess est un logiciel libre, distribué sous la licence publique générale GNU, version 3 (GPLv3). Tu as le droit de l'utiliser, de l'étudier, de le modifier et de le redistribuer aux conditions de cette licence. Il est fourni sans aucune garantie.`}</p>
        <p>${t`Code source :`} ${link(SOURCE_URL, SOURCE_URL.replace('https://', ''))}</p>
        <h3>${t`Composants`}</h3>
        <ul>${PARTS.map(([name, role, licence, url]) => `<li>${link(url, name)} : ${role} (${licence})</li>`).join('')}</ul>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.querySelector('#aboutClose').onclick = closeAbout;
  modal.addEventListener('click', (e) => { if (e.target === modal) closeAbout(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) closeAbout(); });
}

export function openAbout() {
  if (!modal) build();
  modal.hidden = false;
}

export function closeAbout() {
  if (modal) modal.hidden = true;
}

// Lien discret tout en bas de l'accueil.
const home = document.getElementById('homeMenu');
if (home) {
  const b = document.createElement('button');
  b.id = 'btnAbout';
  b.className = 'about-link';
  b.textContent = t`À propos et licences`;
  b.onclick = openAbout;
  home.appendChild(b);
}
