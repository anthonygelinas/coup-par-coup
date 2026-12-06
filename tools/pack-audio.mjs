// Prépare les enregistrements du coach pour la version en ligne : au lieu de publier un fichier par
// phrase (près d'un millier), on les regroupe en 16 paquets selon le premier caractère de leur clé.
// Lancer : npm run paquets (après chaque « npm run voix », avant de republier la version en ligne).
//
// Résultat dans online/audio/ : pack-<c>.mp3 (les sons mis bout à bout) et manifest.json, et leurs équivalents
// anglais pack-en-<c>.mp3 et manifest-en.json. Chaque manifeste indique
// pour chaque phrase où elle se trouve dans son paquet (« packed » : clé -> [début, longueur]).
// La page ne télécharge un paquet que lorsqu'elle a besoin d'une de ses phrases.

import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const src = join(root, 'audio');
const out = join(root, 'online', 'audio');

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

// Un jeu de paquets par langue : pack-<c>.mp3 et manifest.json (français), pack-en-<c>.mp3 et manifest-en.json (anglais).
for (const [file, prefix] of [['manifest.json', 'pack-'], ...['en', 'es', 'de', 'zh', 'ja'].map((l) => [`manifest-${l}.json`, `pack-${l}-`])]) {
  let manifest;
  try { manifest = JSON.parse(await readFile(join(src, file), 'utf8')); } catch { continue; }   // langue pas encore enregistrée
  const groups = {};
  for (const key of Object.keys(manifest.clips).sort()) (groups[key[0]] ||= []).push(key);

  const packed = {};
  let total = 0;
  for (const [id, keys] of Object.entries(groups)) {
    const parts = [];
    let at = 0;
    for (const key of keys) {
      const data = await readFile(join(src, `${key}.mp3`));
      packed[key] = [at, data.length];
      parts.push(data);
      at += data.length;
    }
    await writeFile(join(out, `${prefix}${id}.mp3`), Buffer.concat(parts));
    total += at;
  }
  await writeFile(join(out, file), `${JSON.stringify({ ...manifest, packed })}\n`);
  console.log(`${file} : ${Object.keys(packed).length} phrases dans ${Object.keys(groups).length} paquets (${(total / 1e6).toFixed(1)} Mo)`);
}
