import assert from 'node:assert/strict';
import { Image, createCanvas, loadImage } from '@napi-rs/canvas';
import { TextUrl, createWindow, openEditor, openTab } from './open-editor.js';

// The page with AI programs on the computer that answer what a test wants.
globalThis.Image = Image;
const MODELS = [{ id: 'm1', label: 'Model 1' }, { id: 'm2', label: 'Model 2' }];
export const program = (id, name, more) => ({
  id, name, maker: 'Maker', install: 'install ' + id, signIn: '', state: 'ready', plan: null, models: MODELS, usual: 'm1', sees: true, draws: false, ...more,
});
const BOTH = [program('claude', 'Claude Code'), program('codex', 'Codex', { draws: true })];
export const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((resolve) => setImmediate(resolve)); };
export const until = async (isDone) => { for (let i = 0; i < 400 && !isDone(); i++) await new Promise((resolve) => setTimeout(resolve, 5)); assert.ok(isDone()); };

/** All nodes below one that have a class. */
export const all = (node, name) => node.children.flatMap((child) => [...(child.className?.split(' ').includes(name) ? [child] : []), ...all(child, name)]);
export const textOf = (node) => [node.textContent, ...node.children.map(textOf)].filter(Boolean).join('\n');
const buttons = (node) => node.children.flatMap((child) => [...(child.onclick && child.type === 'button' ? [child] : []), ...buttons(child)]);

export async function openWith({ programs = BOTH, ask, draw, saved = {} } = {}) {
  const calls = { ask: [], draw: [], stop: [], signIn: [], programs: 0 };
  const ai = {
    programs: async () => { calls.programs++; return programs; },
    ask: async (question) => { calls.ask.push(question); return ask(question); },
    draw: async (order) => { calls.draw.push(order); return draw(order); },
    stop: async (number) => void calls.stop.push(number),
    signIn: async (id) => void calls.signIn.push(id),
  };
  const files = [], window = {
    ...createWindow({}, saved), mochiDesktop: { page: 'file:///x/index.html', ai, save: async (blob, name) => { files.push([name, blob]); return true; } },
  };
  const editor = await openEditor({ window, localStorage: window.localStorage, URL: TextUrl, setInterval: () => 1, clearInterval() {} }), { elements: e } = editor;
  e.aiWish.value = '';
  const settings = async () => { e.save.onclick(); await settle(); return JSON.parse(await files.at(-1)[1].text()); };
  const project = async () => { e.backupProject.onclick(); await settle(); return JSON.parse(await files.at(-1)[1].text()); };
  const isQuiet = () => e.aiSend.textContent === '↑';
  e.charGrid.replaceChildren = (...cards) => { e.charGrid.children = cards; };
  /** Opens the panel and waits for the programs. */
  const open = async () => { if (e.ai.hidden) e.aiBtn.onclick(); await settle(); };
  const leaveFor = (name) => openTab(e, name);
  /** Sends a wish, and waits for what becomes of it unless a test has something else to do meanwhile. */
  const say = async (wish, isOver = isQuiet) => { e.aiWish.value = wish; e.aiWish.oninput(); e.aiSend.onclick(); await until(isOver); };
  const answer = (at = -1) => e.aiTurns.children.filter(({ className }) => className === 'ai-answer').at(at);
  /** Presses a button of an answer by its name. */
  const press = async (name, at) => { buttons(answer(at)).find(({ textContent }) => name.test(textContent)).onclick(); await settle(); };
  const offers = (name, at) => buttons(answer(at)).some(({ textContent }) => name.test(textContent));
  let time = 1000;
  const show = () => { editor.tick(time += 20); return e.screen.getContext('2d').getImageData(0, 0, e.screen.width, e.screen.height).data; };
  return { ...editor, e, leaveFor, calls, files, settings, project, open, say, answer, press, offers, show };
}
export const change = (field, value) => ({ field, value });
export const answering = (changes, faces = [], reply = 'Here you are.', drawings = []) => () => JSON.stringify({ reply, changes, faces, drawings });
/** An AI that wants some layers drawn again. */
export const ordering = (...layers) => answering([], [], 'Drawing it.', layers.map((layer) => ({ layer, wish: 'green' })));
export const isSame = (a, b) => a.every((value, i) => value === b[i]);

/** Gives back the sheet with everything on it in another colour. */
export const painting = (color = '#00c800') => async ({ pictures: [sheet] }) => {
  const image = await loadImage(Buffer.from(sheet, 'base64')), canvas = createCanvas(image.width, image.height), c = canvas.getContext('2d');
  c.drawImage(image, 0, 0);
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = color;
  c.fillRect(0, 0, canvas.width, canvas.height);
  return canvas.toBuffer('image/png').toString('base64');
};
/** The colour of the middle of a picture. */
export async function middleOf(base64) {
  const image = await loadImage(Buffer.from(base64.split(',').at(-1), 'base64')), canvas = createCanvas(image.width, image.height), c = canvas.getContext('2d');
  c.drawImage(image, 0, 0);
  return [...c.getImageData(image.width >> 1, image.height >> 1, 1, 1).data.slice(0, 3)];
}
