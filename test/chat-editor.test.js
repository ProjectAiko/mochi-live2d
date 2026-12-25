import test from 'node:test';
import assert from 'node:assert/strict';
import { EXPRESSIONS } from '../src/expressions.js';
import { LONGEST_PERSONA } from '../src/persona.js';
import { BUILTIN_CHARACTER_NAME as AIKO } from '../src/storage.js';
import { completion, json, message, openCompletion } from './chat-stream.js';
import { VOICES } from './fake-speech.js';
import { OlderRegExp } from './older-regexp.js';
import { KEY, choose, list, openChat } from './open-chat.js';
import { until } from './until.js';

test('Nothing goes to an AI before somebody chooses to chat', async () => {
  const { e, requests, speech, type } = await openChat();
  assert.deepEqual([e.sayPlain, e.sayChat].map(({ attributes }) => attributes['aria-pressed']), ['true', 'false']);
  assert.ok(!e.chatCard.open);
  choose(e.chatKey, KEY);
  choose(e.chatService, 'own');
  type('大家好！');
  assert.equal(speech.said[0].text, '大家好！');
  assert.equal(requests.length, 0);
});

test('An AI answers as the character, whose voice and face act what it says', async () => {
  const reply = () => message(['[sad] 今天', '下雨了，', '不能出去玩。[hap', 'py] 我們聊天', '吧！']),
    { e, questions, speech, begin, type, log, run, pose } = await openChat({ reply });
  await begin();
  assert.deepEqual(
    [e.chatCard.open, e.sayGo.textContent, e.sayVoice.textContent, e.sayText.placeholder],
    [true, '送出', 'AI：Claude Opus 5.6', '跟角色說話，按 Enter'],
  );
  assert.match(e.chatMessage.textContent, /有 2 個模型/);
  type('  你好嗎？ ');
  assert.deepEqual([e.sayText.value, e.sayGo.textContent, e.sayMessage.textContent], ['', '■ 停止', '正在想怎麼回答…']);
  assert.deepEqual(log(), ['你：你好嗎？']);
  await until(() => log()[1]?.endsWith('聊天吧！'));
  assert.deepEqual(log(), ['你：你好嗎？', AIKO + '：今天下雨了，不能出去玩。我們聊天吧！']);

  const [{ body, headers }] = questions();
  assert.deepEqual(body.messages, [{ role: 'user', content: '你好嗎？' }]);
  assert.ok(body.system.startsWith(`You are ${AIKO}, `));
  assert.match(body.system, /Always answer in Traditional Chinese/);
  assert.ok(Object.values(headers).some((value) => value.endsWith(KEY)));

  assert.deepEqual(speech.said.map(({ text }) => text), ['今天下雨了，不能出去玩。']);
  speech.start();
  await run(1);
  assert.ok(Math.abs(pose().brow - EXPRESSIONS.sad.brow) < 0.05, String(pose().brow));
  speech.end();
  speech.start();
  assert.equal(speech.said[1].text, '我們聊天吧！');
  assert.equal(e.sayGo.textContent, '■ 停止');
  speech.end();
  assert.equal(e.sayGo.textContent, '送出');
});

test('The AI remembers the conversation until somebody clears it', async () => {
  let n = 0;
  const { e, questions, begin, ask, log } = await openChat({ reply: () => message([`回答${++n}。`]) });
  assert.equal(e.chatTalk.hidden, true);
  await begin();
  await ask('一');
  await ask('二');
  assert.deepEqual(questions()[1].body.messages.map(({ content }) => content), ['一', '回答1。', '二']);
  assert.equal(e.chatTalk.hidden, false);
  e.chatClear.onclick();
  assert.deepEqual([log(), e.chatTalk.hidden], [[], true]);
  await ask('三');
  assert.deepEqual(questions()[2].body.messages.map(({ content }) => content), ['三']);
});

test('A question that got no answer comes back, but not over something else', async () => {
  const replies = [json({ error: {} }, 429), json({ error: {} }, 429), completion(['好了。'])],
    reply = () => replies.shift(),
    { e, begin, type, log } = await openChat({ reply, models: () => list('gpt-6') });
  choose(e.chatService, 'openai');
  await begin();
  type('你好');
  await until(() => e.sayText.value === '你好');
  assert.match(e.sayMessage.textContent, /免費額度用完了/);
  assert.deepEqual([log(), e.sayGo.textContent], [[], '送出']);
  type('你好');
  assert.equal(e.sayMessage.textContent, '正在想怎麼回答…');
  e.sayText.value = '我想到別的';
  await until(() => /免費額度/.test(e.sayMessage.textContent));
  assert.equal(e.sayText.value, '我想到別的');
  type('你好');
  await until(() => log().length === 2);
  assert.equal(e.sayMessage.textContent, '');
});

test('A service that refuses in secret is not called unreachable', async () => {
  const reply = () => Promise.reject(new TypeError('Failed to fetch')),
    { e, begin, ask } = await openChat({ reply, models: () => list('gpt-6') });
  choose(e.chatService, 'openai');
  await begin();
  await ask('你好');
  assert.match(e.sayMessage.textContent, /^OpenAI 沒有回答，.+權限和餘額/);
  // A program at home knows neither, but it may not let a page ask it.
  choose(e.chatService, 'own');
  await begin('');
  await ask('你好');
  assert.match(e.sayMessage.textContent, /^連不到 http:\/\/localhost:11434\/v1。.+允許這個頁面連線/);
});

test('The button ends the answer and the voice, and a new question interrupts both', async () => {
  const replies = [openCompletion(), openCompletion()],
    waiting = [...replies],
    reply = () => waiting.shift().response,
    { e, questions, speech, begin, type, log } = await openChat({ reply, models: () => list('gpt-6') });
  choose(e.chatService, 'openai');
  await begin();
  type('說個故事');
  await until(() => questions().length === 1);
  replies[0].write('從前從前。有一隻狐狸');
  await until(() => speech.said.length === 1);
  speech.start();
  type('換一個');
  assert.equal(speech.speechSynthesis.cancelled, 1);
  assert.equal(questions()[0].options.signal.aborted, true);
  await until(() => questions().length === 2);
  assert.deepEqual(questions()[1].body.messages.slice(1).map(({ content }) => content), ['說個故事', '從前從前。有一隻狐狸', '換一個']);
  replies[1].write('好。');
  await until(() => log().at(-1) === AIKO + '：好。');
  e.sayGo.onclick();
  assert.deepEqual([questions()[1].options.signal.aborted, e.sayGo.textContent, e.sayMessage.textContent], [true, '送出', '']);
  assert.deepEqual(log(), ['你：說個故事', AIKO + '：從前從前。有一隻狐狸', '你：換一個', AIKO + '：好。']);
});

test('Somebody who goes back to lines hears no more of an answer than there is', async () => {
  const open = openCompletion(),
    { e, questions, speech, begin, type } = await openChat({ reply: () => open.response, models: () => list('gpt-6') });
  choose(e.chatService, 'openai');
  await begin();
  type('你好');
  await until(() => questions().length === 1);
  open.write('你好。今天');
  await until(() => speech.said.length === 1);
  e.sayPlain.onclick();
  assert.equal(questions()[0].options.signal.aborted, true);
  assert.equal(speech.speechSynthesis.cancelled, 0);
  assert.equal(e.sayText.placeholder, '輸入要說的話，按 Enter');
  speech.start();
  speech.end();
  type('台詞。');
  assert.equal(speech.said[1].text, '台詞。');
  assert.equal(questions().length, 1);
});

test('What an AI writes is only a text, and marks that mean nothing stay', async () => {
  const replies = ['<img src=x onerror=alert(1)>好。[註1]', '[smile]'],
    { begin, ask, log } = await openChat({ reply: () => message([replies.shift()]) });
  await begin();
  await ask('一');
  await ask('二');
  assert.deepEqual(log(), ['你：一', AIKO + '：<img src=x onerror=alert(1)>好。[註1]', '你：二', AIKO + '：[smile]']);
});

test('The personality belongs to the character: it is saved, backed up and undone with it, and never shown to viewers', async () => {
  const { e, saved, downloads, messages, questions, begin, ask, run } = await openChat();
  await begin();
  for (const text of ['愛', '愛吃甜點']) {
    e.chatPersona.value = text;
    e.chatPersona.oninput();
  }
  await ask('你好');
  assert.match(questions()[0].body.system, /<character>\n愛吃甜點\n<\/character>/);
  e.backupProject.onclick();
  assert.equal(JSON.parse(await downloads.pop().text()).settings.persona, '愛吃甜點');
  await run(1);
  assert.ok(!JSON.stringify(messages).includes('愛吃甜點'));
  const again = await openChat({ saved: { ...saved } });
  assert.equal(again.e.chatPersona.value, '愛吃甜點');
  e.editUndo.onclick();
  assert.equal(e.chatPersona.value, '');
  e.editRedo.onclick();
  assert.equal(e.chatPersona.value, '愛吃甜點');
});

test('Another character knows nothing of the conversation', async () => {
  const { e, downloads, questions, begin, ask, log, speech } = await openChat();
  await begin();
  await ask('你好');
  e.chatPersona.value = '愛吃甜點';
  e.chatPersona.oninput();
  assert.equal(log().length, 2, 'the character is still the same');
  e.backupProject.onclick();
  const { cancelled } = speech.speechSynthesis,
    backup = JSON.parse(await downloads.pop().text()),
    file = new Blob([JSON.stringify({ ...backup, name: 'Momo', settings: { ...backup.settings, persona: 'x'.repeat(5000) } })]);
  await e.projectFile.onchange({ target: { files: [Object.assign(file, { name: 'Momo.mochi.json' })] } });
  assert.deepEqual([log(), speech.speechSynthesis.cancelled], [[], cancelled + 1], e.filesFeedback.textContent);
  assert.equal(e.chatPersona.value.length, LONGEST_PERSONA);
  await ask('你是誰？');
  assert.match(questions()[1].body.system, /^You are Momo, /);
  assert.equal(questions()[1].body.messages.length, 1);
  assert.match(log()[1], /^Momo：/);
});

test('The answer is in the language of the voice, also while the browser is still looking for one', async () => {
  const { e, questions, speech, begin, ask } = await openChat({ voices: [] }),
    languages = () => questions().map(({ body }) => body.system.match(/Always answer in ([^,.]+)/)[1]);
  await begin();
  await ask('你好');
  speech.bring(VOICES);
  assert.equal(speech.said[0].voice.name, '美佳');
  choose(e.speechVoice, 'Samantha');
  await ask('Hi');
  assert.deepEqual(languages(), ['Traditional Chinese', 'American English']);
});

test('Another language is everywhere in the card, and in the message that is there', async () => {
  const { e, type } = await openChat();
  e.sayChat.onclick();
  type('你好');
  await until(() => /金鑰/.test(e.sayMessage.textContent));
  e.langSelect.value = 'en';
  e.langSelect.onchange();
  assert.deepEqual(
    [e.sayMessage.textContent, e.chatMessage.textContent],
    ['Please enter your key for Claude first.', 'Please enter your key for Claude first.'],
  );
  assert.deepEqual([e.sayGo.textContent, e.sayVoice.textContent], ['Send', 'AI: Claude Opus 5.6']);
  const services = e.chatService.children.map(({ textContent }) => textContent);
  assert.deepEqual(services, ['Claude', 'OpenAI', 'Gemini', 'Another one (such as Ollama)']);
  assert.equal(e.chatKeyPage.textContent, 'Get a key from Claude ↗');
});

test('Somebody who waits for the voice sees how far its download is', async () => {
  let finish;
  const heard = { loading: new Promise((resolve) => (finish = resolve)) },
    { e, begin, ask, load } = await openChat({ heard, reply: () => message(['はい。']) });
  choose(e.speechVoice, 'chibi:mio');
  await begin();
  await ask('元気？');
  await load();
  assert.match(e.sayMessage.textContent, /Hugging Face/);
  assert.match(e.sayMessage.dataset.progress, /^\d+%$/);
  finish();
  await load();
  assert.deepEqual([e.sayMessage.textContent, e.sayMessage.dataset.progress], ['', '']);
});

test('Claude also answers in a browser that cannot look behind', async () => {
  const { begin, ask, log } = await openChat({ globals: { RegExp: OlderRegExp } });
  await begin();
  await ask('你好');
  assert.equal(log()[1], AIKO + '：好。');
});

test('Nobody hums a tune while an AI thinks about its answer', async () => {
  const open = openCompletion(),
    { e, begin, type, run, pose } = await openChat({ reply: () => open.response, models: () => list('gpt-6') });
  e.idleStyle.value = 'lively';
  e.idleStyle.onchange();
  choose(e.chatService, 'openai');
  await begin();
  type('你好');
  let laughs = 0;
  for (let i = 0; i < 100; i++) {
    await run(0.3);
    laughs += pose().happyEye;
  }
  assert.equal(laughs, 0);
});
