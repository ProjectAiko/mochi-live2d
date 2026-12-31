// Makes the program: node build.js, or on a Mac with the file to download as well: node build.js zip
// It then lies beside this file, on Windows as its installer. The first time takes a few minutes, after that about one.
import { execFileSync } from 'node:child_process';
import { copyFileSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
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

function makeInstaller() {
  const place = nameFor('windows', '-setup.exe');
  tauri('build', '--bundles', 'nsis');
  checkPlaces(join(RELEASE, 'mochi-live2d.exe'));
  copyFileSync(join(RELEASE, 'bundle/nsis', `${productName}_${version}_${process.arch}-setup.exe`), place);
  console.log(`Made ${place}`);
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
if (ON_WINDOWS) makeInstaller();
else makeApp(process.argv[2] === 'zip');
