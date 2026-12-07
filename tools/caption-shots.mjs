// Ajoute une légende au-dessus de chaque capture d'écran de la fiche App Store.
// Lancer : npm run legendes   (après npm run captures)
//
// Source : appstore/captures/<langue>/<appareil>-<n>-<scène>.png (captures brutes, inchangées).
// Résultat : appstore/captures-legendes/<langue>/<appareil>-<n>-<scène>.png, aux mêmes dimensions,
// renumérotées dans l'ordre conseillé pour la fiche : le coach d'abord, l'accueil en dernier.

import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const root = fileURLToPath(new URL('..', import.meta.url));
const inDir = join(root, 'appstore', 'captures');
const outDir = join(root, 'appstore', 'captures-legendes');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const only = process.argv.slice(2);   // ex. : npm run legendes -- fr iphone

const SIZES = { iphone: [1206, 2622], ipad: [2064, 2752] };
const ORDER = ['coach', 'tactiques', 'ouvertures', 'pieges', 'accueil'];

const TEXTS = {
  fr: { html: 'fr', coach: 'Un coach explique chaque coup', tactiques: '410 problèmes tactiques', ouvertures: 'Apprends les grandes ouvertures', pieges: 'Déjoue les pièges classiques', accueil: 'Six façons de progresser' },
  en: { html: 'en', coach: 'A coach explains every move', tactiques: '410 tactics puzzles', ouvertures: 'Learn the major openings', pieges: 'Beat the classic traps', accueil: 'Six ways to improve' },
  es: { html: 'es', coach: 'Un entrenador explica cada jugada', tactiques: '410 problemas de táctica', ouvertures: 'Aprende las grandes aperturas', pieges: 'Evita las trampas clásicas', accueil: 'Seis maneras de mejorar' },
  de: { html: 'de', coach: 'Ein Coach erklärt jeden Zug', tactiques: '410 Taktikaufgaben', ouvertures: 'Lerne die großen Eröffnungen', pieges: 'Durchschaue klassische Fallen', accueil: 'Sechs Wege, besser zu werden' },
  zh: { html: 'zh-Hans', coach: '教练讲解每一步棋', tactiques: '410 道战术习题', ouvertures: '学习各大开局', pieges: '识破经典陷阱', accueil: '六种提高方式' },
  ja: { html: 'ja', coach: 'コーチが一手ずつ解説', tactiques: '410問のタクティクス', ouvertures: '有名なオープニングを学ぶ', pieges: '定番のトラップを見破る', accueil: '6つの上達法' },
};

function page(w, h, shot, text, lang) {
  const band = h * 0.155;        // hauteur réservée à la légende
  const shotW = w * 0.86;        // la capture, réduite ; le bas déborde un peu du cadre
  return `<!doctype html><html lang="${lang}"><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
html,body{width:${w}px;height:${h}px;overflow:hidden;background:#1f1d1a}
body{font-family:-apple-system,"SF Pro Display","Helvetica Neue","PingFang SC","Hiragino Sans",sans-serif;color:#ece7df;position:relative;
  background:radial-gradient(ellipse at 50% 0,#33302a 0,#1f1d1a 60%)}
.cap{position:absolute;left:0;top:0;width:100%;height:${band}px;display:flex;align-items:center;justify-content:center;padding:${h * 0.012}px ${w * 0.07}px 0}
h1{font-size:${w * 0.068}px;line-height:1.1;font-weight:800;letter-spacing:-.02em;text-align:center;text-wrap:balance}
.shot{position:absolute;left:${(w - shotW) / 2}px;top:${band}px;width:${shotW}px;border-radius:${w * 0.045}px;overflow:hidden;
  box-shadow:0 0 0 ${w * 0.006}px #4a453f,0 ${w * 0.02}px ${w * 0.06}px rgba(0,0,0,.6)}
.shot img{display:block;width:100%}
</style><body>
<div class="cap"><h1>${text}</h1></div>
<div class="shot"><img src="${pathToFileURL(shot).href}"></div>
<script>
// Réduit la légende si elle dépasse sa bande (deux lignes au plus).
const cap=document.querySelector('.cap'),h=document.querySelector('h1');let size=parseFloat(getComputedStyle(h).fontSize);
while((h.offsetHeight>cap.clientHeight*0.82||h.offsetHeight>size*2.4)&&size>20){size*=.96;h.style.fontSize=size+'px';}
</script></body></html>`;
}

const tmp = await mkdtemp(join(tmpdir(), 'legendes-'));
let count = 0;
try {
  for (const [lang, t] of Object.entries(TEXTS)) {
    if (only.some((a) => TEXTS[a]) && !only.includes(lang)) continue;
    const files = await readdir(join(inDir, lang));
    await mkdir(join(outDir, lang), { recursive: true });
    for (const [device, [w, h]] of Object.entries(SIZES)) {
      if (only.some((a) => SIZES[a]) && !only.includes(device)) continue;
      for (const [i, scene] of ORDER.entries()) {
        const src = files.find((f) => f.startsWith(`${device}-`) && f.endsWith(`-${scene}.png`));
        if (!src) throw new Error(`Capture absente : ${lang}/${device}-*-${scene}.png (lancer npm run captures)`);
        const html = join(tmp, `${lang}-${device}-${scene}.html`);
        const out = join(outDir, lang, `${device}-${i + 1}-${scene}.png`);
        await writeFile(html, page(w, h, join(inDir, lang, src), t[scene], t.html));
        execFileSync(CHROME, ['--headless=new', `--user-data-dir=${join(tmp, 'profil')}`, '--no-first-run', '--hide-scrollbars',
          '--allow-file-access-from-files', '--force-device-scale-factor=1', `--window-size=${w},${h}`, `--screenshot=${out}`,
          pathToFileURL(html).href], { stdio: 'ignore' });
        count++;
      }
    }
    console.log(`${lang} : fait`);
  }
} finally {
  await rm(tmp, { recursive: true, force: true });
}
console.log(`${count} captures légendées dans appstore/captures-legendes`);
