// Prépare le site web (chouki-chess.com) dans _site/ : la page de présentation dans chaque langue
// (l'anglais à la racine, les autres dans /fr/, /es/, /de/, /zh/, /ja/), et le jeu dans play/.
// Lancer : npm run site
// Le déploiement (.github/workflows/pages.yml) lance ce même script, puis ajoute la voix enregistrée.
//
// Pour voir le résultat sur cet ordinateur : npm run site, puis
//   python3 -m http.server 5180 --directory _site      et ouvrir http://localhost:5180
// Comme en ligne, il n'y a pas de serveur local : pas de discussion avec le coach ni de voix à la demande.
//
// Pour les moteurs de recherche, chaque page a son adresse, son titre et sa description, des liens vers
// les autres langues (hreflang), une image de partage et une description structurée du jeu (schema.org) ;
// le site a un sitemap.xml et un robots.txt.

import { cp, rm, mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import TEXTS from '../site/texts.mjs';

const ORIGIN = 'https://chouki-chess.com';
const NAMES = { fr: 'Français', en: 'English', es: 'Español', de: 'Deutsch', zh: '中文', ja: '日本語' };
const DEFAULT = 'en';   // langue de la page d'accueil (racine du site), aussi proposée aux visiteurs dont la langue n'est pas offerte (hreflang x-default)

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, '_site');
const game = join(out, 'play');
const exists = (path) => access(path).then(() => true, () => false);
const escape = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const folder = (lang) => (lang === DEFAULT ? '' : `${lang}/`);
const address = (lang) => `${ORIGIN}/${folder(lang)}`;

await rm(out, { recursive: true, force: true });
await mkdir(game, { recursive: true });

// ---------- Page de présentation, une par langue ----------
for (const file of ['site.css', 'site.js', 'img']) {
  await cp(join(root, 'site', file), join(out, file), { recursive: true, filter: (src) => !src.endsWith('.DS_Store') });
}
const template = await readFile(join(root, 'site', 'page.html'), 'utf8');
// Empreinte du style et du script, ajoutée à leur adresse (site.js?v=...) : le navigateur et Cloudflare les
// gardent en cache plusieurs heures, et sans elle une page neuve tournerait avec un ancien script.
const version = createHash('sha1')
  .update(await readFile(join(root, 'site', 'site.css'))).update(await readFile(join(root, 'site', 'site.js')))
  .digest('hex').slice(0, 8);
const langs = Object.keys(TEXTS);
const alternates = [...langs.map((l) => [TEXTS[l].htmlLang, address(l)]), ['x-default', address(DEFAULT)]];

for (const lang of langs) {
  const text = TEXTS[lang];
  const base = lang === DEFAULT ? '' : '../';
  // Description du jeu pour les moteurs de recherche (schema.org)
  const jsonld = {
    '@context': 'https://schema.org',
    '@type': ['WebApplication', 'VideoGame'],
    name: 'Chouki Chess',
    description: text.desc,
    url: `${ORIGIN}/play/`,
    image: `${ORIGIN}/img/${lang}/partage.jpg`,
    applicationCategory: 'GameApplication',
    genre: 'Chess',
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript',
    inLanguage: langs.map((l) => TEXTS[l].htmlLang),
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    license: 'https://www.gnu.org/licenses/gpl-3.0.html',
    author: { '@type': 'Person', name: 'Anthony Gelinas' },
  };
  // Valeurs calculées (déjà du HTML), puis textes de la langue (échappés)
  const built = {
    lang,
    root: DEFAULT,
    v: version,
    base,
    home: base || './',
    origin: ORIGIN,
    url: address(lang),
    alternates: alternates.map(([code, href]) => `  <link rel="alternate" hreflang="${code}" href="${href}">`).join('\n'),
    options: langs.map((l) => `        <option value="${l}"${l === lang ? ' selected' : ''}>${NAMES[l]}</option>`).join('\n'),
    langLinks: langs.map((l) => `      <a href="${base}${folder(l)}" lang="${TEXTS[l].htmlLang}" hreflang="${TEXTS[l].htmlLang}">${NAMES[l]}</a>`).join('\n'),
    jsonld: JSON.stringify(jsonld).replace(/</g, '\\u003c'),
  };
  const page = template.replace(/\{\{(\w+)\}\}/g, (mark, key) => {
    if (key in built) return built[key];
    if (key in text) return escape(text[key]);
    throw new Error(`site/page.html : pas de texte « ${key} » en ${lang} (site/texts.mjs)`);
  });
  await mkdir(join(out, folder(lang)), { recursive: true });
  await writeFile(join(out, folder(lang), 'index.html'), page);
}

// ---------- Jeu, dans play/ ----------
for (const item of ['style.css', 'js', 'pieces', 'vendor']) {
  await cp(join(root, item), join(game, item), { recursive: true });
}
// La page du jeu sert aussi à l'app iOS : son adresse, sa description pour les moteurs de recherche et son
// aperçu de partage (titre, texte et image, dans la langue de la page d'accueil) ne sont ajoutés qu'ici,
// dans la copie du site.
const gamePage = await readFile(join(root, 'index.html'), 'utf8');
const gameHead = `  <meta name="description" content="${escape(TEXTS[DEFAULT].desc)}">
  <link rel="canonical" href="${ORIGIN}/play/">
  <meta property="og:site_name" content="Chouki Chess">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${escape(TEXTS[DEFAULT].title)}">
  <meta property="og:description" content="${escape(TEXTS[DEFAULT].desc)}">
  <meta property="og:url" content="${ORIGIN}/play/">
  <meta property="og:image" content="${ORIGIN}/img/${DEFAULT}/partage.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" type="image/svg+xml" href="pieces/app-icon.svg">
`;
if (!gamePage.includes('</head>')) throw new Error('index.html : balise </head> introuvable');
await writeFile(join(game, 'index.html'), gamePage.replace('</head>', `${gameHead}</head>`));

// Voix enregistrée : les paquets (npm run paquets) ne sont pas dans le dépôt. Sur cet ordinateur on les copie
// s'ils existent ; en ligne, le déploiement les prend dans la « release » nommée « voix ».
if (await exists(join(root, 'online', 'audio', 'manifest.json'))) {
  await cp(join(root, 'online', 'audio'), join(game, 'audio'), { recursive: true });
} else {
  console.log("Pas de paquets audio (online/audio) : le site est préparé sans la voix enregistrée.");
}

// Même liste de composants que la version en ligne d'origine, mais ici tout est servi par le site.
const licences = (await readFile(join(root, 'online', 'LICENCES.txt'), 'utf8')).replace(/, chargé depuis [\w.]+/g, ', inclus dans le site');
await writeFile(join(game, 'LICENCES.txt'), licences.trimEnd()
  + '\n\nTextes des licences : LICENSE.txt (GPLv3), vendor/stockfish-LICENSE.txt, vendor/chess.js-LICENSE.txt, vendor/fredoka-LICENSE.txt.\n');
await cp(join(root, 'LICENSE'), join(game, 'LICENSE.txt'));

// ---------- Plan du site et consignes pour les moteurs de recherche ----------
const links = alternates.map(([code, href]) => `    <xhtml:link rel="alternate" hreflang="${code}" href="${href}"/>`).join('\n');
await writeFile(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${langs.map((l) => `  <url>\n    <loc>${address(l)}</loc>\n${links}\n  </url>`).join('\n')}
  <url>
    <loc>${ORIGIN}/play/</loc>
  </url>
</urlset>
`);
await writeFile(join(out, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);

console.log(`Site prêt dans _site/ : présentation en ${langs.length} langues, jeu dans play/.`);
