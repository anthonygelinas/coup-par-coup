// Suite de tests jouée DANS l'app iOS (simulateur iPhone et iPad). Lancer : npm run test:ios
//
// Version simplifiée : npm run test:ios:rapide (iPhone seulement, français et anglais, un seul mode).
//
// tools/test-ios.mjs ajoute ce fichier à une copie de test de l'app, la lance dans chaque simulateur et lit les
// lignes « [TEST] » que la suite écrit dans la console. Le fichier n'est jamais livré : la copie de test est
// remplacée par le contenu normal à la fin.
//
// La suite se déroule en étapes ; changer de langue recharge la page, donc l'avancement est gardé dans le
// stockage local (clé « test-suite »). Chaque étape vérifie ce qu'un joueur verrait : l'accueil dans chaque
// langue, une partie où le coach commente une gaffe, chaque mode, la voix enregistrée, la mise en page.

(() => {
  const KEY = 'test-suite';
  // Version simplifiée (npm run test:ios:rapide) : deux langues et un seul mode, pour un contrôle en deux minutes.
  const QUICK = !!window.TEST_RAPIDE;
  const LANGS = QUICK ? ['fr', 'en'] : ['fr', 'en', 'es', 'de', 'zh', 'ja'];
  const run = JSON.parse(localStorage.getItem(KEY) || '{"step":0,"pass":0,"fail":0}');
  const save = () => localStorage.setItem(KEY, JSON.stringify(run));
  const errors = [];
  addEventListener('error', (e) => errors.push(`${e.message} (${String(e.filename).split('/').pop()}:${e.lineno})`));
  addEventListener('unhandledrejection', (e) => errors.push(`promesse rejetée : ${e.reason && e.reason.message ? e.reason.message : e.reason}`));

  const $ = (id) => document.getElementById(id);
  const q = (sel) => document.querySelector(sel);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, ms = 20000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      try { const v = fn(); if (v) return v; } catch { /* pas encore prêt */ }
      await wait(150);
    }
    return null;
  }
  function check(name, ok, detail = '') {
    run[ok ? 'pass' : 'fail']++;
    save();
    console.log(`[TEST] ${ok ? 'ok  ' : 'ÉCHEC'} ${name}${detail ? ` :: ${detail}` : ''}`);
  }
  const visible = (el) => !!el && !el.hidden && el.getClientRects().length > 0;
  const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

  // Toucher une case de l'échiquier, comme un doigt (l'échiquier écoute « pointerdown »).
  function tapSquare(sq) {
    const el = q(`[data-sq="${sq}"]`);
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 };
    el.dispatchEvent(new PointerEvent('pointerdown', at));
    el.dispatchEvent(new PointerEvent('pointerup', at));
    return true;
  }
  const pieceOn = (sq) => { const img = q(`[data-sq="${sq}"] img.piece`); return img ? img.getAttribute('src') : null; };
  async function move(from, to) {
    tapSquare(from);
    await wait(200);
    tapSquare(to);
    return until(() => pieceOn(to) && !pieceOn(from), 4000);
  }
  // Ouvre un mode depuis l'accueil et valide l'assistant avec les choix proposés.
  async function startMode(index) {
    const card = await until(() => q(`#modeGrid .mode-card:nth-child(${index})`));
    if (!card) return false;
    card.click();
    for (let i = 0; i < 10; i++) {
      await wait(400);
      if ($('home').hidden) break;
      if (visible($('wizNext'))) $('wizNext').click();
    }
    return !!(await until(() => $('home').hidden && !q('main').hidden, 8000));
  }
  const noOverflow = () => document.documentElement.scrollWidth <= innerWidth + 1;
  const next = (lang) => {   // étape suivante, avec rechargement (et changement de langue au besoin)
    run.step++;
    save();
    if (lang) localStorage.setItem('coup-langue', lang);
    location.reload();
  };
  const tag = () => `[${document.documentElement.lang}]`;

  // Une étape par langue : l'accueil, puis une partie contre le coach avec une gaffe à commenter.
  async function languageStep(lang) {
    await until(() => q('#modeGrid .mode-card'), 15000);
    check(`${tag()} la page s'affiche dans la bonne langue`, document.documentElement.lang.slice(0, 2) === lang, document.documentElement.lang);
    const cards = document.querySelectorAll('#modeGrid .mode-card');
    check(`${tag()} accueil : six modes`, cards.length === 6, `${cards.length} cartes`);
    const title = text(q('#home h1'));
    check(`${tag()} accueil : titre traduit`, title.length > 3 && (lang === 'fr') === /Que veux-tu faire/.test(title), title);
    check(`${tag()} accueil : pas de défilement horizontal`, noOverflow(), `${document.documentElement.scrollWidth} / ${innerWidth}`);
    check(`${tag()} choix de la langue : six boutons`, document.querySelectorAll('#homeLangs button').length === 6);

    check(`${tag()} partie : démarrage`, await startMode(1));
    await wait(2500);
    check(`${tag()} partie : 1. e4 se joue au doigt`, !!(await move('e2', 'e4')));
    // Le coach commente, puis l'adversaire (Stockfish) répond : la main revient quand le fou peut bouger.
    let played = null;
    for (let i = 0; i < 40 && !played; i++) { await wait(700); played = await move('f1', 'a6'); }
    check(`${tag()} partie : le moteur répond, puis Fa6 se joue`, !!played);
    const comment = await until(() => { const m = text($('coachMsg')); return /a6/.test(m) && m.length > 30 ? m : null; }, 30000);
    check(`${tag()} coach : la gaffe est expliquée`, !!comment, (comment || text($('coachMsg'))).slice(0, 90));
    check(`${tag()} coach : verdict affiché`, text($('coachBadge')).length > 1, text($('coachBadge')));
    check(`${tag()} coach : boutons proposés`, document.querySelectorAll('#coachActions button').length >= 2);
    check(`${tag()} coach : aucun texte français oublié`, lang === 'fr' || !/\b(ton|ta|tes|adversaire|pièce|coup)\b/i.test(text($('coachMsg'))), text($('coachMsg')).slice(0, 60));
    check(`${tag()} partie : pas de défilement horizontal`, noOverflow());
    const board = $('board').getBoundingClientRect();
    check(`${tag()} partie : l'échiquier tient dans l'écran`, board.left >= 0 && board.right <= innerWidth + 1 && board.width > 250, `${Math.round(board.width)} px`);
    const manifest = await fetch(lang === 'fr' ? 'audio/manifest.json' : `audio/manifest-${lang}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const keys = manifest ? Object.keys(manifest.clips || {}) : [];
    check(`${tag()} voix : enregistrements présents`, keys.length > 900, `${keys.length} phrases`);
    if (keys.length) {
      // Le lecteur audio de l'appareil doit reconnaître le fichier et en donner la durée.
      const [seconds, why] = await new Promise((resolve) => {
        const audio = new Audio();
        const timer = setTimeout(() => resolve([0, 'aucune réponse du lecteur']), 8000);
        audio.onloadedmetadata = () => { clearTimeout(timer); resolve([audio.duration, '']); };
        audio.onerror = () => { clearTimeout(timer); resolve([0, `erreur ${audio.error && audio.error.code}`]); };
        audio.preload = 'auto';
        audio.src = `audio/${keys[0]}.mp3`;
        audio.load();
      });
      check(`${tag()} voix : un enregistrement se décode`, seconds > 0.2, why || `${seconds.toFixed(1)} s`);
    }
    check(`${tag()} aucune erreur JavaScript`, errors.length === 0, errors.join(' | '));
  }

  const MODES = QUICK ? [[3, 'tactiques']] : [[2, 'ouvertures'], [3, 'tactiques'], [4, 'pièges'], [5, 'finales'], [6, 'leçons']];
  async function modeStep(index, name) {
    await until(() => q('#modeGrid .mode-card'), 15000);
    check(`mode ${name} : démarrage`, await startMode(index));
    await wait(2500);
    check(`mode ${name} : titre dans l'entête`, text($('modeTitle')).length > 2, text($('modeTitle')));
    check(`mode ${name} : le coach parle`, text($('coachMsg')).length > 15, text($('coachMsg')).slice(0, 70));
    check(`mode ${name} : des pièces sur l'échiquier`, document.querySelectorAll('#board img.piece').length >= 2, `${document.querySelectorAll('#board img.piece').length} pièces`);
    check(`mode ${name} : pas de défilement horizontal`, noOverflow());
    check(`mode ${name} : aucune erreur JavaScript`, errors.length === 0, errors.join(' | '));
  }

  async function generalStep() {
    await until(() => q('#modeGrid .mode-card'), 15000);
    const viewport = q('meta[name="viewport"]').content;
    check('zoom : pincement et double toucher désactivés', /user-scalable=no/.test(viewport) && getComputedStyle(document.documentElement).touchAction === 'manipulation', viewport);
    const head = q('.site-head').getBoundingClientRect();
    const safe = parseFloat(getComputedStyle(q('.site-head')).paddingTop);
    check("entête : sous la barre d'état", safe >= 20 && head.height >= 52 + safe - 1, `marge ${safe} px`);
    const outside = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => !u.startsWith(location.origin) && !u.startsWith('data:') && !u.startsWith('blob:'));
    check('hors ligne : aucun fichier demandé à Internet', outside.length === 0, outside.slice(0, 3).join(' '));
    // Thèmes : chaque bouton change l'habillage.
    const picks = [...document.querySelectorAll('#homeThemes button')];
    check('thèmes : quatre choix', picks.length === 4, `${picks.length}`);
    for (const [i, b] of picks.entries()) {
      b.click();
      await wait(300);
      const theme = document.documentElement.dataset.theme || 'classique';
      check(`thème ${theme} : s'applique sans déborder`, (i === 0 ? theme === 'classique' : b.dataset.theme === theme) && noOverflow());
    }
    picks[0].click();
    // Profils : le menu s'ouvre et nomme la session.
    $('btnProfile').click();
    await wait(300);
    check('profils : le menu s\'ouvre', visible($('profilePanel')) && $('profilePanel').querySelectorAll('button').length >= 1);
    $('btnProfile').click();
    // À propos : mention de la voix générée par IA et de la licence.
    const about = [...document.querySelectorAll('#home a, #home button')].find((el) => /propos/i.test(el.textContent));
    if (about) about.click();
    await wait(400);
    check('à propos : voix par IA et licence GPLv3', /intelligence artificielle/i.test(document.body.textContent) && /GPLv3/.test(document.body.textContent));
    check('général : aucune erreur JavaScript', errors.length === 0, errors.join(' | '));
  }

  async function main() {
    const s = run.step;
    try {
      if (s === 0) { console.log(`[TEST] début · ${navigator.userAgent.replace(/.*\((.*?)\).*/, '$1')} · ${innerWidth}x${innerHeight}`); return next('fr'); }
      if (s <= LANGS.length) { await languageStep(LANGS[s - 1]); return next(LANGS[s] || 'fr'); }
      const m = s - LANGS.length - 1;
      if (m < MODES.length) { await modeStep(...MODES[m]); return next(); }
      if (m === MODES.length) { await generalStep(); run.step++; save(); }
    } catch (err) {
      check(`étape ${s} : exception dans la suite`, false, err && err.stack ? err.stack.split('\n').slice(0, 2).join(' ') : String(err));
      if (s <= LANGS.length + MODES.length) return next(s < LANGS.length ? LANGS[s] : 'fr');
    }
    console.log(`[TEST-FIN] réussis=${run.pass} échecs=${run.fail}`);
  }
  addEventListener('load', () => setTimeout(main, 1200));
})();
