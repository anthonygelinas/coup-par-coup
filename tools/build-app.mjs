// Prépare le contenu des apps iOS et Android : copie dans www/ uniquement ce que l'app embarque (la page, le moteur
// d'échecs, les pièces et les enregistrements de la voix), sans le serveur, les outils ni les clés.
// Lancer : npm run app
//
// L'app fonctionne hors ligne : Stockfish (WASM) et les enregistrements sont dans www/. La discussion
// avec le coach et la génération de voix à la demande passent par le serveur local, absent de l'app :
// la page s'en passe d'elle-même (pas de discussion ; voix de l'appareil pour les phrases non enregistrées).

import { cp, rm, mkdir, readdir, stat, readFile, writeFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'www');
const items = ['index.html', 'style.css', 'js', 'pieces', 'vendor', 'audio'];

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const item of items) {
  // Sans enregistrements (dossier audio/ absent, après un clone du dépôt par exemple), l'app se construit
  // quand même : le coach parle alors avec la voix de l'appareil.
  if (item === 'audio' && !(await access(join(root, item)).then(() => true, () => false))) {
    console.log("Pas de dossier audio/ : l'app est préparée sans la voix enregistrée (npm run voix pour l'enregistrer).");
    continue;
  }
  await cp(join(root, item), join(out, item), { recursive: true });
}
// Même liste de composants que la version en ligne, mais ici tout est embarqué : rien n'est chargé d'un CDN.
const licences = (await readFile(join(root, 'online', 'LICENCES.txt'), 'utf8')).replace(/, chargé depuis [\w.]+/g, ', inclus dans l\'app');
// Les apps embarquent en plus Capacitor et sa couche Cordova (et, sur Android, le plugin de voix) : leurs licences demandent d'en livrer le texte
// (vendor/capacitor-LICENSE.txt et vendor/cordova-LICENSE.txt, copiés avec le dossier vendor).
const shell = `- Capacitor 9 (enveloppe des apps iOS et Android), © Drifty Co. : licence MIT, texte dans vendor/capacitor-LICENSE.txt.
  https://capacitorjs.com
- Capacitor App (bouton Retour dans l'app Android), © Drifty Co. : licence MIT, même texte que Capacitor.
- Capacitor Text to Speech (voix de l'appareil dans l'app Android), © Robin Genz : licence MIT, texte dans
  vendor/capacitor-text-to-speech-LICENSE.txt.
  https://github.com/capacitor-community/text-to-speech
- Apache Cordova (couche de compatibilité incluse dans Capacitor) : licence Apache 2.0, texte dans vendor/cordova-LICENSE.txt.
  https://cordova.apache.org
`;
await writeFile(join(out, 'LICENCES.txt'), licences.trimEnd() + '\n' + shell + '\nTextes des autres licences : LICENSE.txt (GPLv3), vendor/stockfish-LICENSE.txt, vendor/chess.js-LICENSE.txt, vendor/fredoka-LICENSE.txt.\n');
await cp(join(root, 'LICENSE'), join(out, 'LICENSE.txt'));   // texte de la GPLv3, livré avec l'app

async function size(dir) {
  let total = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    total += entry.isDirectory() ? await size(path) : (await stat(path)).size;
  }
  return total;
}
console.log(`Contenu de l'app prêt dans www/ (${((await size(out)) / 1e6).toFixed(1)} Mo).`);
