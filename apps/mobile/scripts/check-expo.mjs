// CI guard for the Expo app. Fails only on real problems:
//  - more than one installed copy of expo, expo-modules-core or react-native
//    (the cause of the TestFlight build 7 launch crash: dyld symbol not found);
//  - any expo-doctor check failing, except the SDK version-match check.
// Newer SDK patch versions published online (expo install --check, and the same
// check inside expo-doctor) only print a warning in the CI log.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(appDir, '../..');
const SINGLE = ['expo', 'expo-modules-core', 'react-native'];
const VERSION_CHECK = 'Check that packages match versions required by installed Expo SDK';
const warn = (msg) => console.log(`::warning title=Expo::${msg.replaceAll('\n', '%0A')}`);
let failed = false;

// 1. One installed copy of each native-critical package.
const found = Object.fromEntries(SINGLE.map((n) => [n, new Set()]));
function scan(dir) {
  const nm = join(dir, 'node_modules');
  if (!existsSync(nm)) return;
  for (const entry of readdirSync(nm)) {
    if (entry.startsWith('.')) continue;
    const pkgs = entry.startsWith('@') ? readdirSync(join(nm, entry)).map((s) => `${entry}/${s}`) : [entry];
    for (const name of pkgs) {
      const pkgDir = join(nm, name);
      const manifest = join(pkgDir, 'package.json');
      if (found[name] && existsSync(manifest)) {
        found[name].add(`${JSON.parse(readFileSync(manifest, 'utf8')).version} (${pkgDir.slice(repoRoot.length + 1)})`);
      }
      scan(pkgDir);
    }
  }
}
scan(repoRoot);
scan(appDir);
for (const [name, copies] of Object.entries(found)) {
  if (copies.size === 0) {
    console.error(`✖ ${name} is not installed`);
    failed = true;
  } else if (copies.size > 1) {
    console.error(`✖ ${copies.size} installed copies of ${name}:\n  ${[...copies].join('\n  ')}`);
    failed = true;
  } else {
    console.log(`✔ one copy of ${name}: ${[...copies][0]}`);
  }
}

// 2. Newer patches published online: warning only.
const check = spawnSync('npx', ['expo', 'install', '--check'], { cwd: appDir, encoding: 'utf8' });
const checkOut = `${check.stdout}${check.stderr}`.trim();
console.log(checkOut);
if (check.status !== 0) warn(`Newer Expo SDK patch versions are available (expo install --check):\n${checkOut}`);

// 3. expo-doctor: any failed check fails CI, except the online version-match check.
const doctor = spawnSync('npx', ['--yes', 'expo-doctor@1.21.9'], { cwd: appDir, encoding: 'utf8' });
const doctorOut = `${doctor.stdout}${doctor.stderr}`;
console.log(doctorOut);
const failedChecks = doctorOut
  .split('\n')
  .filter((l) => l.startsWith('✖'))
  .map((l) => l.slice(1).trim());
const realFailures = failedChecks.filter((c) => c !== VERSION_CHECK);
if (failedChecks.includes(VERSION_CHECK)) warn(`expo-doctor: ${VERSION_CHECK} (newer patch versions only)`);
if (realFailures.length > 0) {
  console.error(`✖ expo-doctor failed: ${realFailures.join('; ')}`);
  failed = true;
} else if (doctor.status !== 0 && failedChecks.length === 0) {
  console.error(`✖ expo-doctor exited with ${doctor.status}`);
  failed = true;
}

process.exit(failed ? 1 : 0);
