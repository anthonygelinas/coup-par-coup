// Icônes et écran de démarrage de l'app Android, dessinés à partir de l'icône de l'app (pieces/app-icon.svg).
// Le projet android/ est généré par Capacitor et n'est pas dans git : ce script y remet ces images après
// « cap add android » ou un projet recréé. Lancé par npm run android ; demande rsvg-convert (brew install librsvg).
//
// - Icône classique (ic_launcher) et ronde (ic_launcher_round), pour les anciens Android.
// - Icône adaptative (Android 8+) : le dessin, un peu réduit, sur un fond de la couleur des cases foncées.
//   Le lanceur découpe le centre (environ 72 dp sur 108) : à 84 dp, le cavalier et la bulle restent visibles.
// - Écran de démarrage : l'icône au centre, sur le fond sombre de l'app (capacitor.config.json).
import { readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const root = fileURLToPath(new URL('..', import.meta.url));
const res = join(root, 'android', 'app', 'src', 'main', 'res');
const config = JSON.parse(await readFile(join(root, 'capacitor.config.json'), 'utf8'));
const DARK = config.backgroundColor || '#1f1d1a';
const ICON_BG = '#ae8a68';   // case foncée de l'icône

// Le dessin de l'icône, sans sa balise racine : il est placé dans d'autres SVG (marges, cercle, fond).
const icon = (await readFile(join(root, 'pieces', 'app-icon.svg'), 'utf8'))
  .replace(/<\?xml[^>]*>/, '').replace(/<!--[\s\S]*?-->/g, '')
  .replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const place = (x, y, size) => `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 1024 1024">${icon}</svg>`;

let n = 0;
function render(svg, file, width, height = width) {
  const tmp = join(tmpdir(), `android-res-${process.pid}-${n++}.svg`);
  execFileSync('sh', ['-c', `cat > "${tmp}"`], { input: svg });
  execFileSync('rsvg-convert', ['-w', String(width), '-h', String(height), '-o', file, tmp]);
  return rm(tmp);
}

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [name, k] of Object.entries(DENSITIES)) {
  const dir = join(res, `mipmap-${name}`);
  const square = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${icon}</svg>`;
  await render(square, join(dir, 'ic_launcher.png'), 48 * k);
  const round = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs><clipPath id="c"><circle cx="512" cy="512" r="512"/></clipPath></defs><g clip-path="url(#c)">${icon}</g></svg>`;
  await render(round, join(dir, 'ic_launcher_round.png'), 48 * k);
  // Premier plan de l'icône adaptative : 108 dp, le dessin sur 84 dp au centre.
  const fg = `<svg xmlns="http://www.w3.org/2000/svg" width="108" height="108" viewBox="0 0 108 108">${place(12, 12, 84)}</svg>`;
  await render(fg, join(dir, 'ic_launcher_foreground.png'), 108 * k);
}
await writeFile(join(res, 'values', 'ic_launcher_background.xml'), `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">${ICON_BG}</color>
</resources>
`);

// Fond de la fenêtre : la couleur sombre de l'app. Sur Android 15 et plus, l'app s'étend sous la barre d'état et
// la barre de navigation ; Capacitor décale la page sous ces barres, et c'est ce fond qu'on y voit (blanc par
// défaut, sous des icônes claires : la barre d'état devenait illisible).
await writeFile(join(res, 'values', 'app_background.xml'), `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="app_background">${DARK}</color>
</resources>
`);
const stylesFile = join(res, 'values', 'styles.xml');
const styles = await readFile(stylesFile, 'utf8');
if (!styles.includes('@color/app_background')) {
  const marker = /(<style name="AppTheme\.NoActionBar"[^>]*>)/;
  if (!marker.test(styles)) throw new Error('styles.xml : thème AppTheme.NoActionBar introuvable');
  await writeFile(stylesFile, styles.replace(marker, '$1\n        <item name="android:windowBackground">@color/app_background</item>'));
}

// Écrans de démarrage : mêmes tailles que ceux du modèle de Capacitor, l'icône sur un quart de la largeur
// (ou de la hauteur en paysage), aux coins arrondis comme sur l'écran d'accueil.
const splashes = (await readdir(res)).filter((d) => d.startsWith('drawable'));
for (const dir of splashes) {
  const file = join(res, dir, 'splash.png');
  if (!existsSync(file)) continue;   // pas d'image de démarrage dans ce dossier (drawable-v24 : premier plan vectoriel)
  let size;
  try { size = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { encoding: 'utf8' }); } catch { continue; }
  const [w, h] = [...size.matchAll(/pixel(?:Width|Height): (\d+)/g)].map((m) => +m[1]);
  if (!w || !h) continue;   // pas d'image de démarrage dans ce dossier (drawable-v24 : premier plan vectoriel)
  const s = Math.round(Math.min(w, h) * 0.28);
  const splash = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<rect width="${w}" height="${h}" fill="${DARK}"/>
<defs><clipPath id="r"><rect x="${(w - s) / 2}" y="${(h - s) / 2}" width="${s}" height="${s}" rx="${s * 0.22}"/></clipPath></defs>
<g clip-path="url(#r)">${place((w - s) / 2, (h - s) / 2, s)}</g></svg>`;
  await render(splash, file, w, h);
}
console.log(`Icônes et écrans de démarrage Android dessinés dans ${res.replace(root, '')}.`);
