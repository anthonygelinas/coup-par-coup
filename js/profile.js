// Profils : sur un appareil partagé, chaque joueur a ses réglages, sa partie en cours et sa progression.
// Facultatif : tant qu'aucun profil n'est créé, rien ne change et les données restent sous leurs clés d'origine.
// Le premier profil (id '') garde ces données d'origine ; les suivants rangent les leurs sous « clé@id ».
// La langue de l'interface reste commune à l'appareil.

const KEY = 'echecs-profils';

const data = (() => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.list)) {
      if (!d.list.some((p) => p.id === d.current)) d.current = d.list.length ? d.list[0].id : '';
      return d;
    }
  } catch { /* stockage indisponible */ }
  return { list: [], current: '' };
})();

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* stockage indisponible */ }
}

export const profiles = () => data.list;
export const currentProfile = () => data.list.find((p) => p.id === data.current) || null;

// Clé de stockage du profil actif pour une donnée (réglages, progression…).
export const storeKey = (key) => (data.current ? `${key}@${data.current}` : key);

const clean = (name) => name.trim().replace(/\s+/g, ' ').slice(0, 30);

// Crée un profil vierge et y passe. Au tout premier ajout, les données déjà présentes deviennent
// le premier profil, pour ne rien perdre. Il n'a pas de nom (null) tant qu'on ne le renomme pas : la page
// affiche alors « Joueur 1 » dans la langue du moment. La page se recharge avec le nouveau profil.
export function addProfile(name) {
  name = clean(name);
  if (!name) return;
  if (!data.list.length) data.list.push({ id: '', name: null });
  const id = Date.now().toString(36);
  data.list.push({ id, name });
  data.current = id;
  persist();
  location.reload();
}

// Donne un nom aux données déjà présentes, sans rien créer d'autre : elles deviennent le premier profil.
export function nameSession(name) {
  name = clean(name);
  if (!name || data.list.length) return;
  data.list.push({ id: '', name });
  data.current = '';
  persist();
}

export function switchProfile(id) {
  if (id === data.current || !data.list.some((p) => p.id === id)) return;
  data.current = id;
  persist();
  location.reload();
}

export function renameProfile(name) {
  const p = currentProfile();
  name = clean(name);
  if (!p || !name) return;
  p.name = name;
  persist();
}

// Supprime le profil actif avec toutes ses données, puis passe au premier profil restant.
export function removeProfile() {
  const p = currentProfile();
  if (!p) return;
  try {
    const mine = (k) => (p.id ? k.endsWith(`@${p.id}`)
      : !k.includes('@') && k !== KEY && k.startsWith('echecs-'));
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
    for (const k of keys) if (mine(k)) localStorage.removeItem(k);
  } catch { /* stockage indisponible */ }
  data.list = data.list.filter((x) => x !== p);
  // S'il ne reste que les données d'origine, on revient au fonctionnement sans profil.
  if (data.list.length === 1 && data.list[0].id === '') data.list = [];
  data.current = data.list.length ? data.list[0].id : '';
  persist();
  location.reload();
}
