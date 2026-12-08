// Images de la page de présentation du site, dans chaque langue, à partir de celles de la fiche App Store :
//  - trois captures d'écran iPhone allégées (WebP, 600 px de large) ;
//  - l'image de partage pour les réseaux sociaux (partage.jpg, 1200 x 630), découpée au centre du visuel
//    « header ».
// Lancer : npm run site:images, après « npm run captures » ou « npm run visuels » quand l'apparence change.
// Il faut cwebp (brew install webp) et sips (fourni avec macOS).

import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const SHOTS = { coach: 'iphone-2-coach', accueil: 'iphone-1-accueil', tactiques: 'iphone-3-tactiques' };

for (const lang of ['fr', 'en', 'es', 'de', 'zh', 'ja']) {
  const dir = join(root, 'site', 'img', lang);
  mkdirSync(dir, { recursive: true });
  for (const [name, source] of Object.entries(SHOTS)) {
    execFileSync('cwebp', ['-quiet', '-q', '82', '-resize', '600', '0',
      join(root, 'appstore', 'captures', lang, `${source}.png`), '-o', join(dir, `${name}.webp`)]);
  }
  // Deux passes : sips découpe d'abord au centre (3135 x 1646, le rapport 1200:630), puis réduit.
  const share = join(dir, 'partage.jpg');
  execFileSync('sips', ['-c', '1646', '3135', '-s', 'format', 'jpeg', '-s', 'formatOptions', '100',
    join(root, 'appstore', 'visuels', lang, 'header.png'), '--out', share], { stdio: 'ignore' });
  execFileSync('sips', ['-z', '630', '1200', '-s', 'formatOptions', '82', share], { stdio: 'ignore' });
}
console.log('Images du site prêtes dans site/img/.');
