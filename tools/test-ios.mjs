// Lance la suite de tests de l'app iOS dans les simulateurs. Lancer : npm run test:ios
//
//   npm run test:ios                 iPhone et iPad
//   npm run test:ios -- "iPhone 17"  un seul simulateur, par son nom
//   npm run test:ios:rapide          version simplifiée : iPhone seulement, deux langues, un mode (deux minutes)
//
// Déroulement : prépare le contenu de l'app (npm run ios), y ajoute la suite (tests/ios-suite.js), construit
// l'app pour le simulateur, puis pour chaque appareil : installe une app neuve, la lance et lit les lignes
// « [TEST] » que la suite écrit dans la console. Une capture de l'écran final est gardée dans tests/resultats/.
// À la fin, le contenu normal (sans la suite) est remis dans le projet Xcode.
// Il faut Xcode ; rien n'est signé ni envoyé.

import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const run = promisify(execFile);
const env = { ...process.env, DEVELOPER_DIR: process.env.DEVELOPER_DIR || '/Applications/Xcode.app/Contents/Developer' };
const sh = (cmd, args, opts = {}) => run(cmd, args, { cwd: root, env, maxBuffer: 64 * 1024 * 1024, ...opts });
const BUNDLE = JSON.parse(await readFile(join(root, 'capacitor.config.json'), 'utf8')).appId;
const quick = process.argv.includes('--rapide');
const named = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const DEVICES = named.length ? named : quick ? ['iPhone 17 Pro'] : ['iPhone 17 Pro', 'iPad (A16)'];
const TIMEOUT = 8 * 60 * 1000;   // par appareil
const publicDir = join(root, 'ios/App/App/public');
const derived = join(root, 'ios/build-tests');
const outDir = join(root, 'tests/resultats');

async function deviceId(name) {
  const { stdout } = await sh('xcrun', ['simctl', 'list', 'devices', 'available', '-j']);
  for (const list of Object.values(JSON.parse(stdout).devices)) {
    const found = list.find((d) => d.name === name);
    if (found) return found.udid;
  }
  throw new Error(`Simulateur introuvable : ${name}`);
}

// Lance l'app et suit sa console jusqu'à la ligne de fin de la suite.
function runSuite(udid) {
  return new Promise((resolve) => {
    const lines = [];
    const child = spawn('xcrun', ['simctl', 'launch', '--console-pty', '--terminate-running-process', udid, BUNDLE], { env });
    let buffer = '';
    const finish = (reason) => { clearTimeout(timer); child.kill(); resolve({ lines, reason }); };
    const timer = setTimeout(() => finish('délai dépassé'), TIMEOUT);
    const onData = (chunk) => {
      buffer += chunk;
      const parts = buffer.split(/\r?\n/);
      buffer = parts.pop();
      for (const line of parts) {
        const at = line.indexOf('[TEST');
        if (at < 0) continue;
        const msg = line.slice(at);
        lines.push(msg);
        console.log(`   ${msg}`);
        if (msg.startsWith('[TEST-FIN]')) finish('terminé');
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', () => finish("l'app s'est arrêtée"));
  });
}

// Interrompu (Ctrl-C) : le « finally » ci-dessous doit quand même retirer la suite de tests du projet Xcode,
// sinon une app construite ensuite depuis Xcode se piloterait toute seule au lancement.
// Le projet Xcode retrouve le contenu normal, sans la suite de tests.
const restore = () => sh('npx', ['cap', 'copy', 'ios']).catch((err) => console.error(`Remise en état impossible : ${err.message}`));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    console.log('\nInterrompu : remise en état du projet Xcode…');
    await restore();
    process.exit(130);
  });
}

let failed = 0;
try {
  console.log('Préparation du contenu de l\'app…');
  await sh('npm', ['run', '-s', 'ios']);
  await mkdir(join(publicDir, 'tests'), { recursive: true });
  await cp(join(root, 'tests/ios-suite.js'), join(publicDir, 'tests/ios-suite.js'));
  const page = await readFile(join(publicDir, 'index.html'), 'utf8');
  await writeFile(join(publicDir, 'index.html'), page.replace('<head>', `<head>\n  ${quick ? '<script>window.TEST_RAPIDE = true;</script>' : ''}<script src="tests/ios-suite.js"></script>`));

  console.log('Construction de l\'app pour le simulateur…');
  await sh('xcodebuild', ['-project', 'ios/App/App.xcodeproj', '-scheme', 'App', '-configuration', 'Debug', '-sdk', 'iphonesimulator',
    '-derivedDataPath', derived, 'CODE_SIGNING_ALLOWED=NO', 'build']);
  const app = join(derived, 'Build/Products/Debug-iphonesimulator/App.app');
  await mkdir(outDir, { recursive: true });

  for (const name of DEVICES) {
    console.log(`\n${name}`);
    const udid = await deviceId(name);
    await sh('xcrun', ['simctl', 'boot', udid]).catch(() => {});   // déjà démarré : sans importance
    await sh('xcrun', ['simctl', 'bootstatus', udid]);
    await sh('xcrun', ['simctl', 'uninstall', udid, BUNDLE]).catch(() => {});   // app neuve : aucun réglage gardé
    await sh('xcrun', ['simctl', 'install', udid, app]);
    const { lines, reason } = await runSuite(udid);
    await sh('xcrun', ['simctl', 'io', udid, 'screenshot', join(outDir, `${name.replace(/[^\w]+/g, '-')}.png`)]).catch(() => {});
    const end = lines.find((l) => l.startsWith('[TEST-FIN]'));
    const fails = lines.filter((l) => l.startsWith('[TEST] ÉCHEC')).length;
    if (!end || fails) failed++;
    console.log(end ? `   → ${end.slice(11)}` : `   → suite interrompue (${reason}) après ${lines.length} lignes`);
  }
} finally {
  await restore();
}
console.log(failed ? `\n${failed} appareil(s) en échec.` : '\nTous les tests passent.');
process.exit(failed ? 1 : 0);
