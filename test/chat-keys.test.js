import test from 'node:test';
import assert from 'node:assert/strict';
import { json } from './chat-stream.js';
import { KEY, choose, claudes, list, openChat } from './open-chat.js';
import { until } from './until.js';

test('A key is only ever where it belongs', async () => {
  const { e, page, saved, requests, messages, downloads, begin, ask, run } = await openChat(),
    leaks = (key) => Object.entries(saved).filter(([, text]) => text.includes(key)).map(([name]) => name);
  await begin();
  await ask('你好');
  // Everything that leaves the page or stays for the next visit.
  e.chatPersona.value = '愛吃甜點。';
  e.chatPersona.oninput();
  e.backupProject.onclick();
  e.save.onclick();
  const files = await Promise.all(downloads.map((file) => file.text()));
  assert.equal(files.length, 2);
  const viewer = { postMessage: (sent) => messages.push(sent) };
  page.message({ source: viewer, origin: 'https://example.com', data: { type: 'mochi-output', fresh: true } });
  await run(0.5);
  assert.ok(messages.length > 5);
  assert.ok(!(files.join() + JSON.stringify(messages)).includes(KEY));
  assert.deepEqual(leaks(KEY), []);
  for (const { url, body, options } of requests) {
    assert.ok(!(url + JSON.stringify(body)).includes(KEY));
    assert.deepEqual([options.redirect, options.credentials], ['error', 'omit']);
  }
  // Only this keeps it, in a place that nothing else reads.
  e.chatKeeps.checked = true;
  e.chatKeeps.onchange();
  assert.deepEqual(leaks(KEY), ['mochi-chat-keys-v1']);
  e.chatKeeps.checked = false;
  e.chatKeeps.onchange();
  assert.deepEqual(leaks(KEY), []);
});

test('Without a key the page asks for one, and the question stays where it was typed', async () => {
  const { e, document, requests, log, type } = await openChat();
  e.sayChat.onclick();
  assert.equal(e.chatMessage.textContent, '請先填入 Claude 的金鑰。');
  type('你好');
  await until(() => e.sayText.value === '你好');
  assert.equal(e.sayMessage.textContent, '請先填入 Claude 的金鑰。');
  assert.equal(document.activeElement, e.chatKey);
  assert.deepEqual([requests.length, log()], [0, []]);
  choose(e.chatKey, `  ${KEY}\n`);
  assert.equal(e.sayMessage.textContent, '');
  await until(() => /可以聊天了/.test(e.chatMessage.textContent));
});

test('An AI on the own computer needs no key, and answers with the model that is chosen', async () => {
  const { e, requests, questions, saved, ask } = await openChat({
    reply: () => completion(['好。']), models: () => list('qwen', 'llama'),
  });
  choose(e.chatService, 'own');
  assert.deepEqual([e.chatAddressRow.hidden, e.chatKeyPage.hidden, e.chatAboutOwn.hidden], [false, true, false]);
  assert.match(e.chatAboutOllama.textContent, /OLLAMA_ORIGINS 設成 https:\/\/example\.com/);
  choose(e.chatAddress, 'localhost:1234');
  assert.equal(e.chatAddress.value, 'http://localhost:1234/v1');
  assert.equal(requests.length, 0);
  e.sayChat.onclick();
  assert.equal(e.sayVoice.textContent, 'AI：…');
  await until(() => /有 2 個模型/.test(e.chatMessage.textContent));
  assert.deepEqual([requests[0].url, requests[0].headers.authorization], ['http://localhost:1234/v1/models', undefined]);
  assert.equal(e.sayVoice.textContent, 'AI：qwen');
  choose(e.chatModel, 'llama');
  await ask('你好');
  assert.equal(questions()[0].body.model, 'llama');
  assert.deepEqual(JSON.parse(saved['mochi-chat-v1']), {
    isOn: true, service: 'own', models: { own: 'llama' }, address: 'http://localhost:1234/v1', keeps: false,
  });
});

test('A wrong address is told, and never asked', async () => {
  const { e, requests, type } = await openChat({ models: () => list('qwen') });
  choose(e.chatService, 'own');
  e.sayChat.onclick();
  await until(() => requests.length === 1);
  choose(e.chatAddress, 'my computer');
  assert.match(e.chatMessage.textContent, /這個網址不對/);
  assert.equal(e.chatAddress.value, 'my computer', 'nobody has to type all of it again');
  type('你好');
  await until(() => /這個網址不對/.test(e.sayMessage.textContent));
  assert.equal(requests.length, 1);
});

test('A key goes to the service that it is for', async () => {
  const { e, requests, begin } = await openChat({ models: ({ url }) => (/anthropic/.test(url) ? claudes() : list('gpt-6')) });
  await begin();
  choose(e.chatService, 'openai');
  assert.equal(e.chatKey.value, '');
  assert.equal(e.chatKeyPage.href, 'https://platform.openai.com/api-keys');
  assert.equal(e.chatMessage.textContent, '請先填入 OpenAI 的金鑰。');
  choose(e.chatKey, 'sk-other');
  await until(() => requests.length === 2);
  assert.ok(!JSON.stringify(requests[1].headers).includes(KEY));
  assert.equal(requests[1].headers.authorization, 'Bearer sk-other');
  choose(e.chatService, 'claude');
  assert.equal(e.chatKey.value, KEY);
});

test('A chat that was on is on again after a reload', async () => {
  const first = await openChat();
  await first.begin();
  first.e.chatKeeps.checked = true;
  first.e.chatKeeps.onchange();
  const { e, requests } = await openChat({ saved: first.saved });
  assert.deepEqual([e.chatCard.open, e.chatKey.value, e.chatKeeps.checked, e.sayGo.textContent], [true, KEY, true, '送出']);
  await until(() => /可以聊天了/.test(e.chatMessage.textContent));
  assert.equal(requests.length, 1);
});

test('A key that is typed before its address is right waits for it', async () => {
  const { e, saved, requests, begin } = await openChat({ models: () => list('qwen') }),
    sent = () => requests.filter(({ headers }) => headers.authorization)
      .map(({ url, headers }) => [new URL(url).host, headers.authorization]);
  choose(e.chatService, 'own');
  choose(e.chatAddress, 'https://old.example/v1');
  e.chatKeeps.checked = true;
  e.chatKeeps.onchange();
  await begin('for-old');
  // Whoever looks for something else in between finds the last address with its own key.
  choose(e.chatAddress, 'https://new.example /v1');
  choose(e.chatKey, 'for-new');
  assert.match(e.chatMessage.textContent, /這個網址不對/);
  assert.ok(!JSON.stringify(saved).includes('for-new'));
  choose(e.chatService, 'claude');
  choose(e.chatService, 'own');
  assert.deepEqual([e.chatAddress.value, e.chatKey.value], ['https://old.example/v1', 'for-old']);

  choose(e.chatAddress, 'https://new.example /v1');
  choose(e.chatKey, 'for-new');
  choose(e.chatAddress, 'https://new.example/v1');
  assert.equal(e.chatKey.value, 'for-new');
  await until(() => /可以聊天了/.test(e.chatMessage.textContent));
  assert.ok(sent().every(([host, key]) => host.startsWith(key.replace('Bearer for-', ''))), JSON.stringify(sent()));
  assert.deepEqual(sent().at(-1), ['new.example', 'Bearer for-new']);
  assert.ok(!JSON.stringify(saved).includes('for-old'));
});

test('An address without a service behind it is not a problem of the key', async () => {
  const { e } = await openChat({ models: () => json({ error: 'not found' }, 404) });
  choose(e.chatService, 'own');
  choose(e.chatAddress, 'localhost:11434/api');
  e.sayChat.onclick();
  await until(() => e.chatMessage.textContent === '這個網址沒有可以用的 AI 服務。');
});

test('A problem is told about the service that had it', async () => {
  let fail;
  const reply = () => new Promise((resolve) => (fail = () => resolve(json({}, 401)))),
    models = ({ url }) => (/anthropic/.test(url) ? claudes() : list('gpt-6')),
    { e, begin, type } = await openChat({ reply, models });
  choose(e.chatService, 'openai');
  await begin();
  type('你好');
  await until(() => fail);
  choose(e.chatService, 'claude');
  fail();
  await until(() => e.sayText.value === '你好');
  assert.match(e.sayMessage.textContent, /^OpenAI 不接受這把金鑰/);
  assert.equal(e.chatMessage.textContent, '請先填入 Claude 的金鑰。');
});

test('A page that was opened from a file keeps no key, because other files could read it', async () => {
  const { e } = await openChat({ globals: { location: new URL('file:///mochi/index.html') } });
  assert.equal(e.chatKeepsRow.hidden, true);
  assert.match(e.chatAboutKey.textContent, /其他檔案也讀得到/);
  const { e: website } = await openChat();
  assert.ok(!website.chatKeepsRow.hidden);
  assert.match(website.chatAboutKey.textContent, /沒有勾選「記住」/);
});
