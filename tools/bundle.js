import { access, readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const PACKAGE = /^node_modules\/(?:@[^/]+\/)?[^/]+/;
// What the license of a package does not say about the programs of others in it, by the name of the package.
const NOTICES = 'tools/notices/';

/**
 * Puts a program into one script, with everything that it uses.
 *
 * @param {string} entry
 * @param {import('esbuild').BuildOptions} [options]
 * @returns {Promise<{ text: string, packages: string[] }>} `packages` are the folders of all the packages that are in it
 */
export async function bundle(entry, options = {}) {
  const { outputFiles, metafile } = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    minify: true,
    platform: 'browser',
    metafile: true,
    ...options,
  });
  const [{ inputs }] = Object.values(metafile.outputs),
    files = Object.keys(inputs).filter((file) => inputs[file].bytesInOutput);
  return { text: outputFiles[0].text, packages: [...new Set(files.flatMap((file) => PACKAGE.exec(file)?.[0] ?? []))] };
}

async function licenseOf(folder) {
  const { name, version, license } = JSON.parse(await readFile(folder + '/package.json', 'utf8')),
    notice = NOTICES + name + '.txt',
    files = [folder + '/LICENSE', ...(await access(notice).then(() => [notice], () => []))],
    texts = await Promise.all(files.map((file) => readFile(file, 'utf8')));
  return [`${name} ${version} — ${license}`, ...texts.map((text) => text.trim())].join('\n\n');
}

/**
 * The licenses of packages, whose authors want them to go wherever their programs do, and the recordings that others have made
 * for the microphone to learn from.
 */
export async function licensesOf(packages) {
  const texts = await Promise.all([...packages.map(licenseOf), readFile(NOTICES + 'recordings.txt', 'utf8')]);
  return `This page contains the following programs.\n\n${texts.map((text) => text.trim()).join(`\n\n${'-'.repeat(79)}\n\n`)}\n`;
}

/** Makes sure that a text can stand in a <script> of a page. */
export function inScript(text) {
  if (/<\/script|<!--/i.test(text)) throw Error('This text would end its script too early');
  return text;
}
