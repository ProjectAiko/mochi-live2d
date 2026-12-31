// Makes the program: node build.js
// It then lies beside this file, as Mochi Live2D.app. The first time takes a few minutes, after that about one.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { APP, HERE, tauri } from './cargo.js';
import { gather } from './web.js';

const { productName } = JSON.parse(readFileSync(join(APP, 'tauri.conf.json'), 'utf8'));
const name = `${productName}.app`,
  made = join(APP, 'target/release/bundle/macos', name),
  place = join(HERE, name);

gather();
tauri('build', '--bundles', 'app');
rmSync(place, { recursive: true, force: true });
execFileSync('ditto', [made, place]); // keeps the signature whole
execFileSync('codesign', ['--verify', '--deep', '--strict', place]);
console.log(`Made ${place}`);
