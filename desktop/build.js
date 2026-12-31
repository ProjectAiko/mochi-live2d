// Makes the program: node build.js, or on a Mac with the file to download as well: node build.js zip
// It then lies beside this file, on Windows as its installer and as a zip file with the program that needs none. The first time takes a few minutes, after that about one.
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { APP, HERE, ON_WINDOWS, tauri } from './cargo.js';
import { gather } from './web.js';

const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const { productName } = read(join(APP, 'tauri.conf.json')), { version } = read(resolve(HERE, '../package.json'));
const RELEASE = join(APP, 'target/release');
const nameFor = (system, end) => join(HERE, `${productName.replace(' ', '-')}-${version}-${system}-${process.arch}${end}`);

function checkPlaces(program) {
  if (readFileSync(program).includes(homedir())) throw Error(`The program contains ${homedir()}: see PLACES in cargo.js`);
}

function makeForWindows() {
  const program = join(RELEASE, 'mochi-live2d.exe'), installer = nameFor('windows', '-setup.exe'), zip = nameFor('windows', '.zip');
  tauri('build', '--bundles', 'nsis');
  checkPlaces(program);
  copyFileSync(join(RELEASE, 'bundle/nsis', `${productName}_${version}_${process.arch}-setup.exe`), installer);
  console.log(`Made ${installer}`);

  // The page is inside the program, which runs from any folder. Only the licenses lie beside it.
  const folder = mkdtempSync(join(tmpdir(), 'mochi-zip-')), name = `${productName}.exe`;
  try {
    copyFileSync(program, join(folder, name));
    cpSync(join(HERE, 'licenses'), join(folder, 'licenses'), { recursive: true });
    rmSync(zip, { force: true });
    execFileSync(join(process.env.SystemRoot, 'System32/tar.exe'), ['-a', '-cf', zip, '-C', folder, name, 'licenses']); // the one of Git makes no zip files
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  console.log(`Made ${zip}`);
}

function makeApp(isForDownload) {
  const name = `${productName}.app`, made = join(RELEASE, 'bundle/macos', name), place = join(HERE, name);
  tauri('build', '--bundles', 'app');
  checkPlaces(join(made, 'Contents/MacOS/mochi-live2d'));
  rmSync(place, { recursive: true, force: true });
  execFileSync('ditto', [made, place]); // keeps the signature whole
  execFileSync('codesign', ['--verify', '--deep', '--strict', place]);
  console.log(`Made ${place}`);
  if (!isForDownload) return;
  const file = nameFor('mac', '.zip');
  rmSync(file, { force: true });
  execFileSync('ditto', ['-c', '-k', '--norsrc', '--noextattr', '--noqtn', '--keepParent', place, file]);
  console.log(`Made ${file}`);
}

gather();
if (ON_WINDOWS) makeForWindows();
else makeApp(process.argv[2] === 'zip');
