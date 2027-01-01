import test from 'node:test';
import assert from 'node:assert/strict';
import { all, answering, middleOf, painting, settle, textOf, until } from './ai-desktop.js';
import { completion, json } from './chat-stream.js';
import { KEY, choose, claudes, list, openChat } from './open-chat.js';
import { openTab } from './open-editor.js';

const OPENAI = 'sk-openai-secret';
const KEPT = 'mochi-chat-keys-v1';
const wanted = answering([{ field: 'layer.bangs.y', value: 40 }], [], '好了。', [{ layer: 'skirt', wish: 'green' }]);

// The page without the desktop program, and with services that answer what a test wants.
async function openWeb(more = {}) {
  const files = [], models = ({ url, headers }) => (url.includes('anthropic') ? claudes() : headers.authorization === 'Bearer ' + OPENAI ? list('gpt-6.3-astra') : json({ error: { message: 'no' } }, 401)),
    reply = async ({ url, body }) => (url.endsWith('/images/edits')
      ? json({ data: [{ b64_json: await painting()({ pictures: body.images.map(({ image_url: image }) => image.split(',')[1]) }) }] })
      : completion([wanted()])),
    page = await openChat({ models, reply, ...more }), { e } = page;
  e.aiWish.value = '';
  e.charGrid.replaceChildren = (...cards) => { e.charGrid.children = cards; };
  const answer = () => e.aiTurns.children.at(-1);
  return {
    ...page, files, answer,
    async open() { if (e.ai.hidden) e.aiBtn.onclick(); await settle(); },
    async say(text) { e.aiWish.value = text; e.aiWish.oninput(); e.aiSend.onclick(); await until(() => e.aiSend.textContent === '↑'); },
    async project() { e.backupProject.onclick(); await settle(); return JSON.parse(await page.downloads.at(-1).text()); },
  };
}

test('In a browser the panel asks for a key, and for one only', async () => {
  const { e, requests, open } = await openWeb();
  await open();
  assert.equal(requests.length, 0, 'nobody is asked without a key');
  assert.match(e.aiStateText.textContent, /Claude · 需要 API 金鑰/);
  assert.deepEqual([e.aiWho.open, e.aiKeys.hidden, e.aiKeyRow.hidden, e.aiPaintKeyRow.hidden, e.aiModelRow.hidden], [true, false, false, true, true]);
  assert.equal(e.aiKeyPage.href, 'https://platform.claude.com/settings/keys');
  assert.match(e.aiMoreSent.textContent, /從瀏覽器直接送到/);
  e.aiWish.value = 'x';
  e.aiWish.oninput();
  assert.equal(e.aiSend.disabled, true);

  choose(e.aiKey, KEY);
  await settle();
  assert.equal(e.aiStateText.textContent, 'Claude · Claude Opus 5.6');
  assert.deepEqual([e.aiPaintKeyRow.hidden, e.aiModelRow.hidden], [false, false], 'Claude does not draw');
  assert.match(textOf(e.aiSetup), /還需要 OpenAI 的 API 金鑰/);
  assert.equal(e.aiSend.disabled, false);
});

test('With a key for OpenAI settings change and layers are drawn, and the key stays out of everything', async () => {
  const { e, saved, questions, open, say, answer, project } = await openWeb();
  await open();
  choose(e.aiProgram, 'openai');
  choose(e.aiKey, 'sk-wrong');
  await settle();
  assert.match(e.aiStateText.textContent, /OpenAI · 金鑰不能用/);
  assert.match(textOf(e.aiSetup), /不接受這把金鑰/);
  choose(e.aiKey, ` ${OPENAI} `);
  await settle();
  assert.equal(e.aiStateText.textContent, 'OpenAI · gpt-6.3-astra');
  assert.equal(e.aiPaintKeyRow.hidden, true, 'one key does both');

  await say('a green skirt');
  assert.deepEqual(questions().map(({ url }) => url), ['https://api.openai.com/v1/chat/completions', 'https://api.openai.com/v1/images/edits']);
  assert.match(questions()[0].body.messages[0].content[1].text, /"drawings" holds the layers/);
  assert.match(questions()[1].body.prompt, /^Edit attached image 1/, 'only Codex has to be told how to draw');
  assert.equal(all(answer(), 'ai-thumbs').length, 1);
  all(answer(), 'primary')[0].onclick();
  await until(() => /另存成/.test(textOf(answer())));
  const file = await project(), [r, g] = await middleOf(file.parts.find(({ id }) => id === 'skirt').url);
  assert.ok(g > 150 && r < 60);
  assert.equal(file.settings.layers.bangs.y, 40);
  assert.ok(!JSON.stringify(file).includes(OPENAI));
  assert.ok(!JSON.stringify(saved).includes(OPENAI), 'nobody has asked to keep it');
});

test('A key is kept only where somebody wants it, and is gone again', async () => {
  const { e, saved, open } = await openWeb();
  await open();
  choose(e.aiKey, KEY);
  await settle();
  assert.equal(saved[KEPT], undefined);
  e.aiKeeps.checked = true;
  e.aiKeeps.onchange();
  assert.deepEqual(JSON.parse(saved[KEPT]), { claude: KEY });
  assert.equal(e.chatKeeps.checked, true);

  const next = await openWeb({ saved: { ...saved } });
  await next.open();
  assert.equal(next.e.aiKey.value, KEY);
  assert.equal(next.e.aiStateText.textContent, 'Claude · Claude Opus 5.6');

  choose(e.aiKey, '');
  await settle();
  assert.equal(saved[KEPT], undefined);
  assert.match(e.aiStateText.textContent, /需要 API 金鑰/);
});

test('The talk with the character uses the same keys, whichever side they were entered on', async () => {
  const { e, requests, open } = await openWeb();
  await open();
  choose(e.aiKey, KEY);
  await settle();
  assert.equal(e.chatKey.value, KEY);
  openTab(e, 'speech');
  choose(e.chatKey, 'sk-ant-another');
  const before = requests.length;
  await open();
  assert.equal(e.aiKey.value, 'sk-ant-another');
  assert.equal(requests.length, before + 1, 'the new one is tried');
});

test('A page from a file keeps no key', async () => {
  const location = new URL('file:///x/index.html'), { e, open } = await openWeb({ globals: { location } });
  await open();
  assert.equal(e.aiKeepsRow.hidden, true);
  assert.equal(e.aiAboutKey.textContent, e.chatAboutKey.textContent);
});

test('What a service says about a problem is there to read, and a drawing that fails leaves the settings', async () => {
  let drawn = json({ error: { message: `Your organization must be verified. ${OPENAI}` } }, 403);
  const { e, open, say, answer } = await openWeb({ reply: ({ url }) => (url.endsWith('/edits') ? drawn : completion([wanted()])) });
  await open();
  choose(e.aiProgram, 'openai');
  choose(e.aiKey, OPENAI);
  await settle();
  await say('a green skirt');
  assert.match(textOf(answer()), /OpenAI.*Your organization must be verified\. …/);
  assert.equal(all(answer(), 'primary').length, 1, 'the settings can still be taken');
  drawn = json({ error: { message: 'x' } }, 404);
  await say('a green skirt');
  assert.match(textOf(answer()), /gpt-image-2\.6-sunburst/);
});
