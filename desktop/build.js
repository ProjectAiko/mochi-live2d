// Makes the program: node build.js, or with the file to download as well: node build.js zip
// They then lie beside this file. The first time takes a few minutes, after that about one.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { APP, HERE, tauri } from './cargo.js';
import { gather } from './web.js';

const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const { productName } = read(join(APP, 'tauri.conf.json')), { version } = read(resolve(HERE, '../package.json'));
const name = `${productName}.app`,
  made = join(APP, 'target/release/bundle/macos', name),
  place = join(HERE, name);

gather();
tauri('build', '--bundles', 'app');
if (readFileSync(join(made, 'Contents/MacOS/mochi-live2d')).includes(homedir())) throw Error(`The program contains ${homedir()}: see PLACES in cargo.js`);
rmSync(place, { recursive: true, force: true });
execFileSync('ditto', [made, place]); // keeps the signature whole
execFileSync('codesign', ['--verify', '--deep', '--strict', place]);
console.log(`Made ${place}`);

if (process.argv[2] === 'zip') {
  const file = join(HERE, `${productName.replace(' ', '-')}-${version}-mac-${process.arch}.zip`);
  rmSync(file, { force: true });
  execFileSync('ditto', ['-c', '-k', '--norsrc', '--noextattr', '--noqtn', '--keepParent', place, file]);
  console.log(`Made ${file}`);
}
