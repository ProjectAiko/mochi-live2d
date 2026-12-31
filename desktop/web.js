// Gathers what the program needs: in `web/` the page for browsers, as `npm run build` has made it, and in `licenses/` its licenses.
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { HERE } from './cargo.js';
import { gatherLicenses } from './licenses.js';

export const PAGE = resolve(HERE, '../dist/index.html');

export function gather() {
  if (!existsSync(PAGE)) throw Error(`${PAGE} is missing: run npm run build in the folder above first`);
  const web = join(HERE, 'web');
  rmSync(web, { recursive: true, force: true });
  mkdirSync(web);
  copyFileSync(PAGE, join(web, 'index.html'));
  gatherLicenses(PAGE);
}
