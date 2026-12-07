// Langue de l'interface : français (langue d'origine du code), anglais, espagnol, allemand, chinois ou japonais.
// Le choix se fait dans l'app (accueil ou réglages) et ne dépend pas de la langue de l'appareil ;
// sans choix, on prend la langue de l'appareil si elle est offerte, sinon l'anglais.
// Changer de langue recharge la page : tous les textes sont alors produits dans la nouvelle langue.
//
// Dans le code, les textes restent écrits en français et passent par t :
//   t`Nouvelle partie`                 -> « New game » en anglais
//   t`Finale · ${nom}`                 -> clé « Finale · {} », traduite par « Endgame · {0} »
// Les traductions d'une langue sont dans js/i18n/<langue>-*.js, et sa grammaire (noms des pièces, lettres de
// la notation, accords) dans js/i18n/<langue>-grammar.js. Seuls les fichiers de la langue choisie sont chargés.
// Un texte sans traduction reste en français (tools/check-i18n.mjs liste ceux qui manquent).

const KEY = 'coup-langue';
export const LANGS = { fr: 'Français', en: 'English', es: 'Español', de: 'Deutsch', zh: '中文', ja: '日本語' };
const PARTS = ['html', 'data', 'about', 'coach', 'app'];   // les derniers l'emportent

function pick() {
  const g = globalThis;
  // Outils lancés avec node (enregistrement de la voix, vérifications) : la langue vient de COACH_LANG.
  if (typeof g.window === 'undefined') return (g.process && g.process.env.COACH_LANG) || 'fr';
  try {
    const saved = g.localStorage && g.localStorage.getItem(KEY);
    if (saved && LANGS[saved]) return saved;
  } catch { /* stockage indisponible */ }
  const device = String((g.navigator && g.navigator.language) || '').slice(0, 2).toLowerCase();
  return LANGS[device] ? device : 'en';
}
export const lang = LANGS[pick()] ? pick() : 'fr';
export const isEn = lang === 'en';

const load = (part) => import(`./i18n/${lang}-${part}.js`).then((m) => m.default);
// Grammaire de la langue : voir js/i18n/fr-grammar.js pour le détail des champs.
export const grammar = await load('grammar');
const DICT = lang === 'fr' ? null : Object.assign({}, ...(await Promise.all(PARTS.map(load))));

// Met en minuscules un nom repris au milieu d'une phrase, sauf dans les langues où les noms gardent leur majuscule.
export const lower = (text) => (grammar.keepCase ? text : text.toLowerCase());

export function setLang(next) {
  if (!LANGS[next] || next === lang) return;
  try { localStorage.setItem(KEY, next); } catch { /* stockage indisponible */ }
  location.reload();
}

// Traduit un texte. S'utilise comme étiquette de gabarit (t`…${x}…`) ou comme fonction (t('…')).
export function t(strings, ...values) {
  const parts = typeof strings === 'string' ? [strings] : strings;
  if (DICT) {
    const found = DICT[parts.join('{}')];
    // {0} : la valeur telle quelle ; {0:acc} : sa forme fléchie, si la grammaire de la langue en donne une.
    if (found != null) return found.replace(/\{(\d+)(?::(\w+))?\}/g, (m, i, form) => {
      if (i >= values.length) return m;
      const v = values[i];
      return form ? ((grammar.forms[form] || {})[v] ?? v) : v;
    });
  }
  let out = parts[0];
  for (let i = 0; i < values.length; i++) out += values[i] + parts[i + 1];
  return out;
}

// Traduit les textes écrits en dur dans la page (index.html) : contenu, infobulles, textes d'aide, et
// data-empty (texte qu'une règle CSS affiche dans une liste vide : le CSS lui-même ne peut pas être traduit).
export function translatePage(root = document) {
  root.documentElement.lang = grammar.html;
  if (!DICT) return;
  const swap = (text) => {
    const key = text.trim();
    return key && DICT[key] != null ? text.replace(key, DICT[key]) : null;
  };
  const walker = root.createTreeWalker(root.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const next = swap(node.nodeValue);
    if (next != null) node.nodeValue = next;
  }
  for (const el of root.querySelectorAll('[title], [placeholder], [aria-label], [data-empty]')) {
    for (const attr of ['title', 'placeholder', 'aria-label', 'data-empty']) {
      const next = el.hasAttribute(attr) ? swap(el.getAttribute(attr)) : null;
      if (next != null) el.setAttribute(attr, next);
    }
  }
}
