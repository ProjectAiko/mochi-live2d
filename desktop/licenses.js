// Gathers the licenses that go with the program, because their authors want them to be wherever their work is.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { HERE, ask } from './cargo.js';

const FOLDER = join(HERE, 'licenses');
const OWN = ['LICENSE', 'LICENSE-CODE', 'LICENSE-ASSETS'];
const NAMES = /^(licen[cs]e|copying|copyright|notice|unlicense)/i;
const LINE = `\n\n${'-'.repeat(79)}\n\n`;
// Some libraries come without a text. These have the same one as another library, or as the place that they come from.
const SAME = { 'alloc-stdlib': 'alloc-no-stdlib', selectors: 'cssparser' };
const PLACES = {
  'https://github.com/madsmtm/objc2': ['objc2.txt'],
  'https://github.com/wravery/webview2-rs': ['webview2-rs.txt', 'webview2.txt'], // the second is for the part by Microsoft that it brings along
};
const TARGETS = { 'darwin-arm64': 'aarch64-apple-darwin', 'darwin-x64': 'x86_64-apple-darwin', 'win32-x64': 'x86_64-pc-windows-msvc' };

/** The libraries that end up in the program, without those that only help to make it. */
export function librariesIn({ packages, resolve: { root, nodes } }) {
  const packageOf = new Map(packages.map((one) => [one.id, one])), nodeOf = new Map(nodes.map((one) => [one.id, one]));
  const isMacro = (id) => packageOf.get(id).targets.some(({ kind }) => kind.includes('proc-macro'));
  const found = new Set([root]);
  for (const id of found)
    for (const { pkg, dep_kinds: kinds } of nodeOf.get(id).deps)
      if (kinds.some(({ kind }) => kind === null) && !isMacro(pkg)) found.add(pkg);
  found.delete(root);
  return [...found].map((id) => packageOf.get(id)).sort((a, b) => a.name.localeCompare(b.name));
}

function textsOf(library, libraries) {
  const folder = dirname(library.manifest_path), files = readdirSync(folder, { withFileTypes: true }).filter((file) => file.isFile() && NAMES.test(file.name));
  if (files.length) return files.map(({ name }) => readFileSync(join(folder, name), 'utf8').trim());
  const other = libraries.find(({ name }) => name === SAME[library.name]);
  if (other && other.license === library.license) return textsOf(other, libraries);
  if (PLACES[library.repository]) return PLACES[library.repository].map((name) => readFileSync(join(HERE, 'notices', name), 'utf8').trim());
  throw Error(`${library.name} ${library.version} (${library.license}) comes without the text of its license: add it to licenses.js`);
}

/** Each text once, below the names of all the libraries that it is for. */
export function describe(libraries) {
  const users = new Map();
  for (const library of libraries)
    for (const text of new Set(textsOf(library, libraries))) users.set(text, [...(users.get(text) ?? []), library]);
  const list = libraries.map(({ name, version, license }) => `${name} ${version} — ${license} — https://crates.io/crates/${name}/${version}`),
    texts = [...users].map(([text, those]) => `For ${those.map(({ name }) => name).join(', ')}:\n\n${text}`);
  return `This program contains the following libraries. Their source code is at the addresses beside them.\n\n${list.join('\n')}${LINE}${texts.join(LINE)}\n`;
}

/** Puts everything into `licenses/`, which becomes a part of the program. `page` is the file that it shows. */
export function gatherLicenses(page) {
  rmSync(FOLDER, { recursive: true, force: true });
  mkdirSync(FOLDER);
  for (const name of OWN) copyFileSync(resolve(HERE, '..', name), join(FOLDER, `${name}.txt`));
  const inPage = /<script type="text\/plain" id="licenses">([^]*?)<\/script>/.exec(readFileSync(page, 'utf8'));
  if (!inPage) throw Error(`${page} does not contain its licenses`);
  writeFileSync(join(FOLDER, 'Page.txt'), inPage[1]);
  const metadata = ask('cargo', 'metadata', '--format-version', '1', '--locked', '--filter-platform', TARGETS[`${process.platform}-${process.arch}`]);
  writeFileSync(join(FOLDER, 'Libraries.txt'), describe(librariesIn(JSON.parse(metadata))));
  copyFileSync(join(ask('rustc', '--print', 'sysroot').trim(), 'share/doc/rust/COPYRIGHT-library.html'), join(FOLDER, 'Rust.html'));
}
