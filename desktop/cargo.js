// Runs the tools that make the program, on a part of the computer only, so that it stays usable meanwhile.
import { execFileSync, spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { basename, delimiter, join, resolve } from 'node:path';

const JOBS = process.env.CARGO_BUILD_JOBS ?? '4';
export const ON_WINDOWS = process.platform === 'win32';
export const HERE = import.meta.dirname;
export const APP = join(HERE, 'src-tauri');
const CARGO = process.env.CARGO_HOME ?? join(homedir(), '.cargo');
// Rust writes down where each piece of source code lies, for its messages. The name of whoever makes the program is in there, and
// must not go to everybody who has it. The last one that fits counts.
const PLACES = { [homedir()]: 'home', [resolve(HERE, '..')]: 'mochi-live2d', [CARGO]: 'cargo' };
const FLAGS = Object.entries(PLACES).map(([place, name]) => `--remap-path-prefix=${place}=${name}`);
const env = { ...process.env, CARGO_BUILD_JOBS: JOBS, CARGO_ENCODED_RUSTFLAGS: FLAGS.join('\x1f'), PATH: join(CARGO, 'bin') + delimiter + process.env.PATH };

/** Runs `program` in the folder of the program's source, and stops everything where it fails. */
export function run(program, ...args) {
  const { status, error } = spawnSync(program, args, { cwd: APP, env, stdio: 'inherit' });
  if (error) throw error;
  if (status !== 0) throw Error(`${basename(program)} ${args.join(' ')} ended with ${status}`);
}
/** What `program` answers. */
export const ask = (program, ...args) => execFileSync(program, args, { cwd: APP, env, encoding: 'utf8', maxBuffer: 2 ** 28 });
export const cargo = (...args) => run('cargo', ...args);
export const tauri = (...args) => run(process.execPath, join(HERE, 'node_modules/@tauri-apps/cli/tauri.js'), ...args);
