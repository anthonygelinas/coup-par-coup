// Liste les textes passés à t (t`…` ou t('…')) qui n'ont pas de traduction anglaise, et les traductions
// qui ne servent plus. Lancer : node tools/check-i18n.mjs [fichier.js …]   (sans fichier : tout js/)
// Les textes de index.html sont vérifiés aussi : tout texte visible (contenu, infobulles, textes d'aide, data-empty)
// doit avoir une traduction. Un texte affiché par le CSS (content: "…") ne peut pas être traduit : la vérification
// échoue s'il y en a un dans style.css.

import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
// Langue vérifiée : COACH_LANG (anglais par défaut). Ex. : COACH_LANG=es node tools/check-i18n.mjs
const lang = process.env.COACH_LANG || 'en';
const PARTS = ['html', 'data', 'about', 'coach', 'app'];
const loadPart = async (l, part) => (await import(join(root, 'js/i18n', `${l}-${part}.js`))).default;
const dicts = {};
for (const part of PARTS) Object.assign(dicts, await loadPart(lang, part));

// Autre langue que l'anglais : chaque fichier doit avoir les mêmes clés que le fichier anglais, les mêmes
// valeurs variables ({0}, {1}…) et les mêmes balises.
let broken = 0;
if (lang !== 'en') {
  const marks = (v) => [...v.matchAll(/\{(\d+)(?::\w+)?\}/g)].map((m) => m[1]).sort().join(',');
  const tags = (v) => [...v.matchAll(/<\/?[a-z]+[^>]*>/g)].map((m) => m[0].replace(/\s.*>/, '>')).sort().join('');
  for (const part of PARTS) {
    const en = await loadPart('en', part);
    const mine = await loadPart(lang, part);
    const report = (what, k) => { broken++; console.log(`${lang}-${part}.js : ${what} ${JSON.stringify(k)}`); };
    for (const k of Object.keys(en)) {
      if (mine[k] == null) { report('clé absente', k); continue; }
      if (typeof mine[k] !== 'string' || !mine[k].trim()) { report('traduction vide', k); continue; }
      // Une langue peut utiliser une valeur que l'anglais laisse de côté (accord, pronom), jamais une valeur qui n'existe pas.
      const slots = k.split('{}').length - 1;
      const mineMarks = marks(mine[k]).split(',').filter(Boolean);
      if (mineMarks.some((x) => Number(x) >= slots)) report('valeur variable inexistante', k);
      if (tags(mine[k]) !== tags(en[k])) report('balises différentes', k);
    }
    for (const k of Object.keys(mine)) if (en[k] == null) report('clé en trop', k);
  }
  console.log(`Cohérence avec l'anglais : ${broken} problème(s)`);
}

const files = process.argv.slice(2).length ? process.argv.slice(2)
  : (await readdir(join(root, 'js'))).filter((f) => f.endsWith('.js') && f !== 'lang.js').map((f) => `js/${f}`);

// Lit le gabarit qui commence après « t` » : renvoie la clé (valeurs remplacées par {}) et la position de fin.
function readTemplate(src, i) {
  let key = '';
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') { key += JSON.parse(`"${src.slice(i, i + 2).replace('"', '\\"').replace("\\'", "'").replace('\\`', '`').replace('\\$', '$')}"`); i++; continue; }
    if (c === '`') return [key, i];
    if (c === '$' && src[i + 1] === '{') {
      let depth = 1;
      for (i += 2; i < src.length && depth; i++) {
        if (src[i] === '{') depth++;
        else if (src[i] === '}') depth--;
        else if (src[i] === '`') { const [, end] = readTemplate(src, i + 1); i = end; }
      }
      i--;
      key += '{}';
      continue;
    }
    key += c;
  }
  return [key, i];
}

const used = new Set();
let missing = 0;
for (const file of files) {
  const src = await readFile(join(root, file), 'utf8');
  const keys = [];
  for (const m of src.matchAll(/(?<![\w$.])t`/g)) keys.push(readTemplate(src, m.index + 2)[0]);
  for (const m of src.matchAll(/(?<![\w$.])t\((['"])((?:\\.|(?!\1).)*)\1\)/g)) keys.push(JSON.parse(`"${m[2].replace(/\\'/g, "'").replace(/(?<!\\)"/g, '\\"')}"`));
  const lacking = [...new Set(keys)].filter((k) => { used.add(k); return dicts[k] == null; });
  missing += lacking.length;
  console.log(`${file} : ${new Set(keys).size} textes, ${lacking.length} sans traduction`);
  for (const k of lacking) console.log(`   · ${JSON.stringify(k)}`);
}
if (!process.argv.slice(2).length) {
  // index.html : les mêmes textes et attributs que translatePage (js/lang.js) traduit dans la page.
  const SAME = new Set(['Chouki Chess', 'Chouki']);   // nom de l'app : identique dans toutes les langues
  const body = (await readFile(join(root, 'index.html'), 'utf8')).replace(/^[\s\S]*?<body/, '<body')
    .replace(/<(svg|script|style)[\s\S]*?<\/\1>/g, '');
  const texts = new Set();
  for (const m of body.matchAll(/>([^<]+)</g)) texts.add(m[1].trim());
  for (const m of body.matchAll(/\s(?:title|placeholder|aria-label|data-empty)="([^"]+)"/g)) texts.add(m[1].trim());
  const lackingHtml = [...texts].filter((s) => /\p{L}{2}/u.test(s) && !SAME.has(s)).filter((s) => { used.add(s); return dicts[s] == null; });
  missing += lackingHtml.length;
  console.log(`index.html : ${texts.size} textes, ${lackingHtml.length} sans traduction`);
  for (const k of lackingHtml) console.log(`   · ${JSON.stringify(k)}`);
  const css = (await readFile(join(root, 'style.css'), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
  const cssTexts = [...css.matchAll(/content:\s*"([^"]*\p{L}{2}[^"]*)"/gu)].map((m) => m[1]);
  missing += cssTexts.length;
  for (const k of cssTexts) console.log(`style.css : texte affiché par le CSS, impossible à traduire (le mettre dans index.html, attribut data-empty) : ${JSON.stringify(k)}`);
  const unused = Object.keys(dicts).filter((k) => !used.has(k));
  console.log(`Traductions qui ne servent plus (ni dans js/, ni dans index.html) : ${unused.length}`);
  if (process.env.LIST_UNUSED) for (const k of unused) console.log(`   · ${JSON.stringify(k)}`);
}
process.exit(missing || broken ? 1 : 0);
