// Prépare le contenu de l'app iOS : copie dans www/ uniquement ce que l'app embarque (la page, le moteur
// d'échecs, les pièces et les enregistrements de la voix), sans le serveur, les outils ni les clés.
// Lancer : npm run app
//
// L'app fonctionne hors ligne : Stockfish (WASM) et les enregistrements sont dans www/. La discussion
// avec le coach et la génération de voix à la demande passent par le serveur local, absent de l'app :
// la page s'en passe d'elle-même (pas de discussion ; voix de l'appareil pour les phrases non enregistrées).

import { cp, rm, mkdir, readdir, stat, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'www');
const items = ['index.html', 'style.css', 'js', 'pieces', 'vendor', 'audio'];

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const item of items) await cp(join(root, item), join(out, item), { recursive: true });
// Même liste de composants que la version en ligne, mais ici tout est embarqué : rien n'est chargé d'un CDN.
const licences = (await readFile(join(root, 'online', 'LICENCES.txt'), 'utf8')).replace(/, chargé depuis [\w.]+/g, ', inclus dans l\'app');
await writeFile(join(out, 'LICENCES.txt'), licences);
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
