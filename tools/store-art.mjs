// Produit les visuels « Header » et « Search Results » de la fiche App Store, dans les six langues,
// en pilotant Chrome sans fenêtre. Lancer : npm run visuels
//
// Résultat : appstore/visuels/<langue>/header.png (3840 x 1646) et search.png (3840 x 2560).
// La zone sûre publiée par Apple (safe) est très petite : s'y limiter donne un visuel minuscule sur
// iPhone. Le contenu occupe donc une zone plus large (box), mesurée dans l'outil Preview d'App Store
// Connect : c'est ce qui reste visible sur iPhone et iPad, en portrait et en paysage, hors boutons.
// Ajouter « zone » pour dessiner les deux zones : npm run visuels -- zone

import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = join(root, 'appstore', 'visuels');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const args = process.argv.slice(2);
const showSafe = args.includes('zone');
const only = args.filter((a) => a !== 'zone');

// Tailles et zones sûres : « Creative assets specifications » d'App Store Connect.
const FORMATS = [
  // En-tête : l'iPhone montre environ 3220 px de large, l'iPad en paysage environ 1150 px de haut,
  // et le haut de l'image passe sous les boutons de navigation.
  { id: 'header', w: 3840, h: 1646, safe: { x: 1097, y: 493, w: 1646, h: 661 }, box: { x: 520, y: 430, w: 2800, h: 870 }, board: 870, gap: 130, u: 8.7 },
  // Résultats de recherche : l'image entière est visible, avec des coins arrondis.
  { id: 'search', w: 3840, h: 2560, safe: { x: 836, y: 765, w: 2168, h: 1030 }, box: { x: 250, y: 330, w: 3340, h: 1900 }, board: 1560, gap: 170, u: 15.5 },
];

const TEXTS = {
  fr: { html: 'fr', title: 'Un coach explique chaque coup', good: 'Bon coup', why: 'Le fou vise f7 et prépare le roque.' },
  en: { html: 'en', title: 'A coach explains every move', good: 'Good move', why: 'The bishop eyes f7 and gets you ready to castle.' },
  es: { html: 'es', title: 'Un entrenador explica cada jugada', good: 'Buena jugada', why: 'El alfil apunta a f7 y prepara el enroque.' },
  de: { html: 'de', title: 'Ein Coach erklärt jeden Zug', good: 'Guter Zug', why: 'Der Läufer zielt auf f7 und bereitet die Rochade vor.' },
  zh: { html: 'zh-Hans', title: '教练讲解<br>每一步棋', good: '好棋', why: '象瞄准 f7，并为王车易位做好准备。' },
  ja: { html: 'ja', title: 'コーチが<br>一手ずつ解説', good: 'いい手', why: 'ビショップが f7 をねらい、キャスリングの準備もできます。' },
};

// Partie italienne après 3. Fc4 : le dernier coup (f1-c4) est surligné.
const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R';
const LAST = ['f1', 'c4'];

const piece = (c) => pathToFileURL(join(root, 'pieces', `${c === c.toUpperCase() ? 'w' : 'b'}${c.toUpperCase()}.svg`)).href;

function board() {
  let html = '';
  FEN.split('/').forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      const n = Number(ch);
      for (let i = 0; i < (n || 1); i++, f++) {
        const name = 'abcdefgh'[f] + (8 - r);
        const cls = `sq ${(r + f) % 2 ? 'dark' : 'light'}${LAST.includes(name) ? ' last' : ''}`;
        html += `<div class="${cls}">${n ? '' : `<img src="${piece(ch)}">`}</div>`;
      }
    }
  });
  return html;
}

const icon = (await readFile(join(root, 'pieces', 'app-icon.svg'), 'utf8')).replace(/<\?xml[^>]*>/, '');

function page(f, t) {
  const s = f.box;
  const u = f.u;         // unité des textes
  const b = f.board / 92; // unité de l'échiquier
  return `<!doctype html><html lang="${t.html}"><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
html,body{width:${f.w}px;height:${f.h}px;overflow:hidden;background:#1f1d1a}
@font-face{font-family:Fredoka;font-weight:300 700;src:url(file://${join(root,'vendor','fredoka-latin.woff2')}) format('woff2')}
body{font-family:-apple-system,"SF Pro Display","Helvetica Neue","PingFang SC","Hiragino Sans",sans-serif;color:#ece7df;position:relative}
.decor{position:absolute;left:50%;top:50%;width:${f.w * 1.5}px;height:${f.w * 1.5}px;transform:translate(-50%,-50%) rotate(-14deg);
  background:conic-gradient(#2b2824 25%,#24211e 0 50%,#2b2824 0 75%,#24211e 0) 0 0/${f.h * 0.22}px ${f.h * 0.22}px}
.voile{position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(31,29,26,.55) 0,rgba(31,29,26,.25) 45%,rgba(20,18,16,.9) 100%)}
.safe{position:absolute;left:${s.x}px;top:${s.y}px;width:${s.w}px;height:${s.h}px;display:flex;align-items:center;gap:${f.gap}px;
  ${showSafe ? 'outline:6px dashed #5fa8d3;' : ''}}
.apple{position:absolute;left:${f.safe.x}px;top:${f.safe.y}px;width:${f.safe.w}px;height:${f.safe.h}px;outline:6px dashed #e5534b}
.board{flex:none;width:${f.board}px;height:${f.board}px;display:grid;grid-template-columns:repeat(8,1fr);border-radius:${b * 2.4}px;overflow:hidden;
  box-shadow:0 ${b * 3}px ${b * 10}px rgba(0,0,0,.6),0 0 0 ${b * 0.9}px #3a3631}
.sq.light{background:#ecd9b9}.sq.dark{background:#ae8a68}
.sq.last.light{background:#cfd98a}.sq.last.dark{background:#a9a850}
.sq{position:relative}.sq img{position:absolute;inset:4%;width:92%;height:92%}
.side{flex:1;min-width:0;display:flex;flex-direction:column;gap:${u * 5.5}px}
.brand{font-family:Fredoka,-apple-system,sans-serif;display:flex;align-items:center;gap:${u * 3}px;font-size:${u * 6.6}px;font-weight:600;color:#a39c90;letter-spacing:.01em}
.brand svg{width:${u * 11}px;height:${u * 11}px;border-radius:${u * 2.5}px;flex:none}
h1{font-size:${u * 17}px;line-height:1.08;font-weight:800;letter-spacing:-.02em;text-wrap:balance}
.bulle{background:#2b2824;border:${u * 0.5}px solid #4f5f45;border-radius:${u * 3.6}px;padding:${u * 4}px ${u * 4.6}px;display:flex;flex-direction:column;gap:${u * 2}px;
  box-shadow:0 ${u * 2}px ${u * 6}px rgba(0,0,0,.45)}
.tag{display:flex;align-items:center;gap:${u * 2}px;font-size:${u * 6.4}px;font-weight:700;color:#7fb069}
.dot{width:${u * 3.6}px;height:${u * 3.6}px;border-radius:50%;background:#7fb069}
.why{font-size:${u * 5.8}px;line-height:1.3;color:#ece7df;text-wrap:pretty}
</style><body>
<div class="decor"></div><div class="voile"></div>
<div class="safe">
  <div class="board">${board()}</div>
  <div class="side">
    <div class="brand">${icon}<span>Chouki Chess</span></div>
    <h1>${t.title}</h1>
    <div class="bulle"><div class="tag"><span class="dot"></span>${t.good}</div><div class="why">${t.why}</div></div>
  </div>
</div>
${showSafe ? '<div class="apple"></div>' : ''}
<script>
// Réduit le titre tant que la colonne dépasse la zone, en hauteur ou en largeur.
const side=document.querySelector('.side'),h=document.querySelector('h1'),max=${s.h};
let size=parseFloat(getComputedStyle(h).fontSize);
while((side.scrollHeight>max||h.scrollWidth>h.clientWidth)&&size>20){size*=.96;h.style.fontSize=size+'px';}
</script></body></html>`;
}

const tmp = await mkdtemp(join(tmpdir(), 'visuels-'));
try {
  for (const [lang, t] of Object.entries(TEXTS)) {
    if (only.length && !only.includes(lang)) continue;
    await mkdir(join(outDir, lang), { recursive: true });
    for (const f of FORMATS) {
      const html = join(tmp, `${lang}-${f.id}.html`);
      const out = join(outDir, lang, `${f.id}.png`);
      await writeFile(html, page(f, t));
      execFileSync(CHROME, ['--headless=new', `--user-data-dir=${join(tmp, 'profil')}`, '--no-first-run', '--hide-scrollbars',
        '--allow-file-access-from-files', '--force-device-scale-factor=1', `--window-size=${f.w},${f.h}`, `--screenshot=${out}`,
        pathToFileURL(html).href], { stdio: 'ignore' });
      // Apple refuse la transparence : on retire le canal alpha.
      execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '100', out, '--out', join(tmp, 'a.jpg')], { stdio: 'ignore' });
      execFileSync('sips', ['-s', 'format', 'png', join(tmp, 'a.jpg'), '--out', out], { stdio: 'ignore' });
      console.log(`${lang}/${f.id}.png`);
    }
  }
} finally {
  await rm(tmp, { recursive: true, force: true });
}
