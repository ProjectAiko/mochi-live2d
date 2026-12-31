// Runs the tools that make the program, on a part of the computer only, so that it stays usable meanwhile.
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';

const JOBS = process.env.CARGO_BUILD_JOBS ?? '4';
export const HERE = import.meta.dirname;
export const APP = join(HERE, 'src-tauri');
const env = { ...process.env, CARGO_BUILD_JOBS: JOBS, PATH: `${join(homedir(), '.cargo/bin')}:${process.env.PATH}` };

/** Runs `program` in the folder of the program's source, and stops everything where it fails. */
export function run(program, ...args) {
  const { status, error } = spawnSync(program, args, { cwd: APP, env, stdio: 'inherit' });
  if (error) throw error;
  if (status !== 0) throw Error(`${basename(program)} ${args.join(' ')} ended with ${status}`);
}
export const cargo = (...args) => run('cargo', ...args);
export const tauri = (...args) => run(join(HERE, 'node_modules/.bin/tauri'), ...args);
