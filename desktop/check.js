// Checks the program: node check.js, or only some of it: node check.js page
// First the parts in Rust by themselves. Then it opens the real window outside the screen, once for each part and all at the same time. Files are chosen without a window, a picture stands in for
// the camera, and every part has a home folder of its own, so that the user's settings stay as they are. Pictures of the windows end up in the folder that PICTURES names.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { APP, HERE, ON_WINDOWS, cargo, tauri } from './cargo.js';
import { PAGE, gather } from './web.js';

const LONGEST = 100000; // milliseconds that one part may take
const NAME = 'Mochi Check';
const PROGRAM = join(APP, 'target/release', ON_WINDOWS ? 'mochi-live2d.exe' : `bundle/macos/${NAME}.app/Contents/MacOS/mochi-live2d`);
const MATERIAL = process.env.MATERIAL; // a folder with face.jpg, a picture of somebody
const AIKO = '伏見アイコ(Aiko)'; // what the page calls her, and her files
const SLOWEST = 20; // poses in a second that the output needs at least while nobody sees the editor
const SLOWEST_SEEN = 5; // while both are drawn that depends on what else the computer has to do
const KEPT = process.env.NO_GRAPHICS ? 0.7 : 0; // a computer without a graphics card never gets that far. There it has to keep this part of its pace.

/** Has the program keep everything for one part of the check in `home`. */
const surroundings = (home) => (ON_WINDOWS ? { WEBVIEW2_USER_DATA_FOLDER: home } : { HOME: home, CFFIXED_USER_HOME: home });

/** Takes `folder` away again. On Windows the processes of the web view go on in it for a moment after the program has ended. */
async function remove(folder) {
  for (let left = 20; ; left--) {
    try {
      return rmSync(folder, { recursive: true, force: true });
    } catch (error) {
      if (!left) return console.log(`     ${folder} is still there: ${error.message}`);
      await sleep(500);
    }
  }
}

/** Opens the program for one part of the check and gives what it reports. `more` is for its surroundings. */
async function open(part, folder, more = {}) {
  const home = join(folder, 'home'), report = join(folder, 'report.json');
  mkdirSync(home, { recursive: true });
  rmSync(report, { force: true });
  const program = spawn(PROGRAM, { env: { ...process.env, ...surroundings(home), ...more, MOCHI_CHECK: folder, MOCHI_PART: part }, timeout: LONGEST });
  let words = '';
  program.stderr.on('data', (text) => (words += text));
  const [status, signal] = await new Promise((done) => program.on('close', (...how) => done(how)));
  assert.equal(signal ?? status, 0, `${part}: the program did not end by itself. ${words}`);
  if (process.env.WORDS) console.log(part, words);
  const found = JSON.parse(readFileSync(report, 'utf8'));
  assert.equal(found.failed, undefined, part);
  assert.deepEqual(found.errors, [], part);
  return found;
}

const isPicture = (name) => name.startsWith('picture-');

/** The menus that a Mac has at the top of its screen speak as the page does. On Windows there are none, as they would be in the output window as well. */
function checkMenu(words, ...some) {
  if (ON_WINDOWS) assert.deepEqual(words, []);
  else for (const word of some) assert(words.includes(word), `${word} is not in the menus, which begin with ${words[0]}`);
}

/** The three buttons that the page draws on Windows. */
function checkCaptions({ buttons, row, reached, widths, states, screenSize, words, isOverQuestion, isBack, ends: [end, begin], regions, isMinimized, width }) {
  const [[left], , [, , right]] = buttons;
  assert.equal(right, row[2], 'the buttons end at the right edge');
  assert.equal(right, widths[0]);
  for (const [at, [from, top, to, bottom]] of buttons.entries()) assert.deepEqual([from, top, to - from, bottom], [left + at * 46, 0, 46, 47], 'each is as wide as those of Windows');
  assert(end <= begin, `the last button of the row can be scrolled out from under them: ${end} and ${begin}`);
  assert.deepEqual(reached, [true, true, true], 'they can be pressed also while the row is covered');
  assert(isOverQuestion && isBack, 'and while a question is asked');
  const [small, large, again] = states;
  assert.deepEqual([small.isMaximized, large.isMaximized, again.isMaximized], [false, true, false]);
  assert.deepEqual([small.shown, large.shown, again.shown], [[true, false], [false, true], [true, false]], 'the button shows what it does');
  assert.deepEqual([small.label, large.label, again.label], ['Maximize', 'Restore Down', 'Maximize']);
  assert.deepEqual(again.size, small.size);
  // One dot stays free for a taskbar that hides itself
  for (const [at, length] of large.size.entries()) assert(Math.abs(length - screenSize[at]) <= 2, `the large window covers what the taskbar leaves, not more: ${large.size} and ${screenSize}`);
  const said = { en: ['Minimize', 'Maximize', 'Close'], 'zh-TW': ['最小化', '最大化', '關閉'], 'zh-CN': ['最小化', '最大化', '关闭'], ja: ['最小化', '最大化', '閉じる'] };
  for (const [language, names] of Object.entries(said)) assert.deepEqual(words[language], names.map((name) => [name, name]), language);
  assert.deepEqual(regions, ['drag', 'no-drag', 'no-drag', 'no-drag']);
  assert(isMinimized, 'the first button puts the window away');
  assert.equal(width, again.size[0], 'and it comes back as it was');
  return `the buttons begin at ${left} and the large window is ${large.size.join(' x ')}`;
}

/** Programs that only pretend to be an AI. They write down how they were called. */
const PRETENDED = {
  claude: `
    if (words[0] === 'auth') { console.log(JSON.stringify({ loggedIn: true, subscriptionType: 'max' })); process.exit(); }
    const { content } = JSON.parse(fs.readFileSync(0, 'utf8')).message, text = content.find(({ type }) => type === 'text').text;
    note({ pid: process.pid, words, text, hasPicture: content.some(({ type }) => type === 'image'), names: Object.keys(process.env) });
    if (text.endsWith('wait')) setInterval(() => {}, 1000);
    else {
      const answer = text.endsWith('skirt') ? { reply: 'Drawing.', changes: [], drawings: [{ layer: 'skirt', wish: 'the same' }] } : { reply: 'Lower.', changes: [{ field: 'layer.bangs.y', value: 40 }], drawings: [] };
      console.log(JSON.stringify({ type: 'result', structured_output: { ...answer, faces: [] } }));
    }`,
  codex: `
    if (words[0] === 'login') { console.log('Logged in using ChatGPT'); process.exit(); }
    if (words[0] === 'debug') { console.log(JSON.stringify({ models: [{ slug: 'gpt', display_name: 'GPT', visibility: 'list', priority: 1 }] })); process.exit(); }
    const pictures = words.filter((word, at) => words[at - 1] === '--image'), thread = '01a2cf62-443a-7ae1-aa2c-8194987e934a';
    note({ words, text: fs.readFileSync(0, 'utf8'), names: Object.keys(process.env) });
    const folder = process.env.CODEX_HOME + '/generated_images/' + thread;
    fs.mkdirSync(folder, { recursive: true });
    fs.copyFileSync(pictures[0], folder + '/drawn.png');
    console.log(JSON.stringify({ type: 'thread.started', thread_id: thread }));`,
  agy: 'process.exit(1);',
  opencode: 'process.exit(1);',
};
function pretend(folder) {
  const place = join(folder, 'programs'), notes = join(folder, 'calls.txt');
  mkdirSync(place);
  for (const [name, does] of Object.entries(PRETENDED)) {
    const begin = `#!${process.execPath}\nconst fs = require('node:fs'), words = process.argv.slice(2), note = (call) => fs.appendFileSync(${JSON.stringify(notes)}, JSON.stringify({ name: '${name}', ...call }) + '\\n');`;
    writeFileSync(join(place, name), begin + does);
    chmodSync(join(place, name), 0o755);
  }
  return { place, calls: () => readFileSync(notes, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) };
}
const isRunning = (pid) => { try { return process.kill(pid, 0); } catch { return false; } };

// Milliseconds. A busy computer gets half a second, and models on the graphics card took up to 16 seconds.
const LONGEST_STILL = 2500;
const CHECKS = {
  async page(folder) {
    copyFileSync(resolve(PAGE, '../Mochi.psd'), join(folder, 'Mochi.psd'));
    const { has, frames, menus, said, offered, names, counts, shown, stays } = await open('page', folder);
    const { voices, languages, page, first, address, ...able } = has;
    assert.deepEqual(able, { isSecure: true, hash: true, camera: true, kept: true, webgl: true });
    assert(voices > 0, 'she has a voice');
    assert.equal(stays, address);
    assert(readFileSync(fileURLToPath(page)).equals(readFileSync(PAGE)), 'OBS gets the page as it is');
    checkMenu(menus.ja, '編集');
    checkMenu(menus.en, 'Quit Mochi Live2D');
    checkMenu(menus['zh-CN'], '退出 Mochi Live2D');
    checkMenu(menus['zh-TW'], '結束 Mochi Live2D');
    const files = readdirSync(folder).filter((name) => !['home', 'report.json'].includes(name) && !isPicture(name));
    assert.deepEqual(files.sort(), [`${AIKO}.mochi.json`, `${AIKO}.png`, `${AIKO}.psd`, 'Mochi.psd', 'Mochi.settings.json', 'mochi-hotkeys.lua'].sort(), 'every file is there and nothing else');
    assert.equal(readFileSync(join(folder, `${AIKO}.psd`)).toString('latin1', 0, 4), '8BPS');
    assert.equal(readFileSync(join(folder, `${AIKO}.png`)).toString('latin1', 1, 4), 'PNG');
    for (const name of [`${AIKO}.mochi.json`, 'Mochi.settings.json']) JSON.parse(readFileSync(join(folder, name), 'utf8'));
    assert(said.exportPsd.includes(`${AIKO}.psd`));
    assert.equal(said.refused, '', 'nothing is called saved that is not');
    assert.match(said.broken, /儲存失敗/);
    assert.deepEqual(names, [offered, offered, '測試角色'], 'a new name only after OK');
    assert.deepEqual(counts, [1, 1, 0], 'nothing is deleted before the answer');
    assert.deepEqual(shown, [shown[0], 'https://example.com/keys']);
    assert.match(shown[0], /^https:\/\/github\.com\/ProjectAiko\/mochi-live2d\//);
    return `${frames} pictures a second, ${voices} voices, begins in ${first} for ${languages}, ${files.length} files`;
  },
  async output(folder) {
    const { menu, paces, states, titles, grounds, size, again } = await open('output', folder);
    for (const names of [titles, again]) assert.deepEqual(names.sort(), ['Mochi Live2D', 'Mochi Live2D Output']);
    checkMenu(menu, '結束 Mochi Live2D'); // as the editor does, not as the output window
    assert.notEqual(grounds[0], grounds[1]);
    assert.deepEqual(size, [720, 720]);
    if (!ON_WINDOWS) assert.deepEqual(states, { minimize: 'hidden', cover: 'hidden', program: 'hidden' }, 'the editor knew that nobody saw it');
    for (const [when, [poses, pictures]] of Object.entries(paces)) {
      const least = KEPT ? paces.seen[0] * KEPT : when === 'seen' ? SLOWEST_SEEN : SLOWEST;
      assert(poses > least, `${when}: only ${poses} poses in a second`);
      if (when !== 'program') assert(pictures > least, `${when}: only ${pictures} pictures in a second`); // that hides the output as well
    }
    return `poses and pictures in a second: ${JSON.stringify(paces)}${ON_WINDOWS ? `, and the editor was ${JSON.stringify(states)}` : ''}`;
  },
  async bar(folder) {
    const found = await open('bar', folder);
    const { buttons, first, row, brand, title, panel, isFull, grips, isFree, dialog, widths, hidden, modes } = found;
    assert.deepEqual(grips, [false, true, true, false], 'something moves the window while the row is covered');
    assert(isFree, 'the button that ends the preview lies above what moves the window');
    assert(dialog >= buttons[0][3], 'no window of the page lies under the buttons');
    assert(widths[1] !== widths[0] && widths[2] === widths[0] && widths[3] === widths[0], `two presses change the size of the window and the next two bring it back: ${widths}`);
    assert.deepEqual(hidden, [], 'in a narrower window the last button of the row can still be reached');
    assert.deepEqual(modes, [], 'and the workspaces are there without scrolling');
    if (ON_WINDOWS) return checkCaptions(found);
    const middle = ([, top, , bottom]) => (top + bottom) / 2;
    for (const button of buttons) assert.equal(middle(button), (row[1] + row[3]) / 2, 'the round buttons lie in the middle of the row');
    assert(Math.abs(middle(title) - middle(buttons[0])) <= 1, 'and so does the title beside them');
    assert.equal(title[0] - buttons[2][2], buttons[0][0], 'they have as much room on their right as on their left');
    assert.equal(brand[2], panel[2], 'the title ends where the panel below it does');
    assert.deepEqual([row[1], isFull], [0, false]);
    assert.deepEqual(first, [true, true, true, false, false], 'only the row takes the first press');
    return `the round buttons are at ${buttons.map(([left]) => left).join(', ')} and the title at ${title[0]}`;
  },
  async keys(folder) {
    const { steps, marked, written, undone } = await open('keys', folder);
    const [first, second, third] = steps;
    assert.equal(new Set([first, second, third]).size, 3);
    assert.deepEqual(steps.slice(3), [second, first, second, third, second, second, second], 'each key is one step, and in a field none');
    assert.equal(marked, written.length, 'all of the field is selected');
    assert.notEqual(undone, written, 'the text of the field is taken back');
    return `undo and redo go ${steps.slice(0, 8).join(' > ')}`;
  },
  async camera(folder) {
    if (!MATERIAL) return 'left out, as MATERIAL names no folder with face.jpg';
    copyFileSync(join(MATERIAL, 'face.jpg'), join(folder, 'face.jpg'));
    const { asked, labels, label, body, still, light, size } = await open('camera', folder);
    assert.deepEqual(asked[0], ['video']);
    assert(label, `the face is not followed: ${JSON.stringify([labels, light, size])}`);
    assert(body, `the body is not followed: ${JSON.stringify(labels)}`);
    assert(still < LONGEST_STILL, `the character stands still for ${still} ms while the camera starts`);
    return `${label} / ${body} / never still for more than ${still} ms`;
  },
  async mock(folder) {
    const { video, audio, size } = await open('mock', folder);
    assert.deepEqual([video[0], video[1], audio[0], audio[1]], ['video', 'live', 'audio', 'live']);
    return `${video[2]} ${size.join(' x ')}, ${audio[2]}`;
  },
  async ai(folder) {
    if (ON_WINDOWS) return 'left out, as this is only on a Mac for now';
    const { place, calls } = pretend(folder), codexHome = join(folder, 'codex');
    const { who, painter, plan, taken, parts, name, stopped, seconds } = await open('ai', folder, { PATH: `${place}:/usr/bin:/bin`, CODEX_HOME: codexHome, MOCHI_SECRET: 'x' });
    assert.equal(who, 'Claude Code · Sonnet');
    assert.equal(painter, 'Codex');
    assert.match(plan, /0 → 40/);
    assert.equal(taken, 40);
    assert.match(name, /Aiko/);
    for (const [at, [before, after]] of Object.entries(parts)) assert(Math.abs(before - after) <= 2, `the picture is not where it was: ${at} ${before} ${after}`);
    const [asked, waited, redraw, drawn] = calls();
    assert.deepEqual([asked.name, asked.hasPicture, redraw.name, drawn.name], ['claude', true, 'claude', 'codex']);
    assert.match(redraw.text, /User: lower\nYou: Lower\.\n\(The user took this/);
    assert.equal(asked.words[asked.words.indexOf('--tools') + 1], '', 'it can do nothing but answer');
    assert(drawn.words.includes('read-only'));
    for (const { names } of calls()) assert(!names.includes('MOCHI_SECRET') && !names.includes('MOCHI_CHECK'), 'it knows only what it needs');
    assert.deepEqual(stopped, [false, false, true], 'what the user has stopped is no problem, and can be asked again');
    assert(!isRunning(waited.pid), 'and it has ended');
    assert.deepEqual(readdirSync(join(codexHome, 'generated_images')), [], 'the picture is cleared away');
    return `settings and a picture after ${seconds} seconds`;
  },
  async keep(folder) {
    assert.equal((await open('keep', folder)).language, 'en');
    const again = async () => { const { language, choice } = await open('kept', folder); return [language, choice]; };
    assert.deepEqual(await again(), ['en', 'en'], 'what was changed just before the window closed is there again');
    assert.equal((await open('quit', folder)).language, 'zh-CN');
    assert.deepEqual(readdirSync(folder).sort(), ['home', 'report.json'], 'half a file is not left behind');
    assert.deepEqual(await again(), ['zh-CN', 'zh-CN'], 'and what was changed just before the program was ended');
    return 'the settings are there again';
  },
};

// Only when asked for by name. The second takes a minute, and the third needs an OBS: node check.js obs, with OBS={"address":"127.0.0.1:4455","password":"…"}
const EXTRA = {
  async speed(folder) {
    const { frames, size } = await open('speed', folder);
    return `${frames} pictures a second in ${size.join(' x ')}`;
  },
  async long(folder) {
    const { paces } = await open('long', folder);
    return `poses in a second while the program was hidden: ${paces.join(' ')}`;
  },
  async obs(folder) {
    writeFileSync(join(folder, 'obs.json'), process.env.OBS);
    const { states, message, hasPicture, url } = await open('obs', folder);
    assert(hasPicture, `${states} ${message}`);
    return `she is in OBS, from ${url}`;
  },
};

const asked = process.argv.slice(2).filter((part) => part !== 'none');
const ALL = { ...CHECKS, ...EXTRA };
assert(asked.every((part) => ALL[part]), `There are only: ${Object.keys(ALL).join(', ')}`);
if (!process.env.BUILT) {
  gather();
  cargo('test', '--release', '--features', 'selftest,tauri/custom-protocol'); // the same as below, so that nothing is made twice
  tauri('build', ...(ON_WINDOWS ? ['--no-bundle'] : ['--bundles', 'app']), '--features', 'selftest', '--config', JSON.stringify({ productName: NAME, identifier: 'io.github.projectaiko.mochi-live2d.check' }));
}
const results = await Promise.all(
  (process.argv[2] ? asked : Object.keys(CHECKS)).map(async (part) => {
    const folder = mkdtempSync(join(tmpdir(), 'mochi-desktop-'));
    try {
      console.log(`ok   ${part}: ${await ALL[part](folder)}`);
      return true;
    } catch (error) {
      console.log(`BAD  ${part}: ${error.message}`);
      if (existsSync(join(folder, 'report.json'))) console.log(readFileSync(join(folder, 'report.json'), 'utf8').slice(0, 4000));
      return false;
    } finally {
      const pictures = process.env.PICTURES;
      if (pictures) for (const name of readdirSync(folder).filter(isPicture)) cpSync(join(folder, name), join(pictures, name));
      await remove(folder);
    }
  }),
);
process.exitCode = results.every(Boolean) ? 0 : 1;
