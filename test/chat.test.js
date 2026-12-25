import test from 'node:test';
import assert from 'node:assert/strict';
import { ChatError } from '../src/chat-problem.js';
import { createChat } from '../src/chat.js';

// An AI that a test answers for. Time only passes when a test says so.
function openChat() {
  const asked = [],
    said = [],
    timers = new Map();
  let changes = 0,
    timer = 0;
  const ask = ({ messages, signal, onText }) =>
    new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason));
      asked.push({ messages, signal, onText, end: resolve, fail: reject });
    });
  const chat = createChat({
    ask,
    onChange: () => changes++,
    browser: {
      setTimeout: (act, ms) => (timers.set(++timer, { act, ms }), timer),
      clearTimeout: (id) => timers.delete(id),
    },
  });
  return {
    chat, asked, said, timers,
    send: (text) => chat.send(text, (sentence) => said.push(sentence)),
    log: () => chat.messages.map(({ role, text }) => `${role === 'user' ? '>' : '<'} ${text}`),
    get changes() {
      return changes;
    },
  };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('A reply is said sentence by sentence while it arrives', async () => {
  const { chat, asked, said, send, log } = openChat(),
    sent = send('你好');
  assert.deepEqual([chat.isBusy, chat.isWaiting, log()], [true, true, ['> 你好']]);
  assert.deepEqual(asked[0].messages, [{ role: 'user', text: '你好' }]);
  asked[0].onText('你好！');
  assert.deepEqual([chat.isWaiting, said, log()], [false, [], ['> 你好', '< 你好！']]);
  asked[0].onText('今天');
  assert.deepEqual(said, ['你好！']);
  asked[0].onText('好嗎？');
  asked[0].end('done');
  assert.equal(await sent, null);
  assert.deepEqual([chat.isBusy, said, log()], [false, ['你好！', '今天好嗎？'], ['> 你好', '< 你好！今天好嗎？']]);
});

test('The AI remembers what was said before', async () => {
  const { asked, send } = openChat();
  for (const [i, [question, reply]] of [['一', '二。'], ['三', '四。']].entries()) {
    const sent = send(question);
    asked[i].onText(reply);
    asked[i].end('done');
    await sent;
  }
  send('五');
  assert.deepEqual(asked[2].messages.map(({ role, text }) => role[0] + text), ['u一', 'a二。', 'u三', 'a四。', 'u五']);
});

test('Somebody who talks again interrupts the reply, and the AI knows how far it got', async () => {
  const { chat, asked, said, send, log } = openChat(),
    first = send('說個故事');
  asked[0].onText('從前從前。有一隻');
  const second = send('等一下');
  assert.equal(asked[0].signal.aborted, true);
  asked[0].onText('狐狸。');
  assert.equal(await first, null, 'an interruption is no problem');
  assert.deepEqual([said, chat.isBusy], [['從前從前。'], true]);
  assert.deepEqual(asked[1].messages.map(({ text }) => text), ['說個故事', '從前從前。有一隻', '等一下']);
  asked[1].onText('好。');
  asked[1].end('done');
  await second;
  assert.deepEqual(log(), ['> 說個故事', '< 從前從前。有一隻', '> 等一下', '< 好。']);
});

test('Two questions in a row are one turn for the AI', () => {
  const { asked, send, log } = openChat();
  send('在嗎');
  send('哈囉');
  assert.deepEqual(asked[1].messages, [{ role: 'user', text: '在嗎\n哈囉' }]);
  assert.deepEqual(log(), ['> 在嗎', '> 哈囉']);
});

test('Stopping keeps what is there', async () => {
  const { chat, asked, said, send, log } = openChat(),
    sent = send('你好');
  asked[0].onText('你好！今天');
  chat.stop();
  assert.deepEqual([await sent, chat.isBusy, said, log()], [null, false, ['你好！'], ['> 你好', '< 你好！今天']]);
  chat.stop();
  assert.equal(chat.isBusy, false);
});

test('A question that got no answer is taken back, so that it can be asked again', async () => {
  const { chat, asked, send, log } = openChat(),
    sent = send('你好');
  asked[0].fail(new ChatError('too-often'));
  assert.equal((await sent).reason, 'too-often');
  assert.deepEqual([chat.isBusy, log()], [false, []]);
  const again = send('你好');
  assert.equal(asked[1].messages.length, 1);
  asked[1].end('refused');
  assert.equal((await again).reason, 'refused');
  const empty = send('你好');
  asked[2].onText(' \n');
  asked[2].end('done');
  assert.equal((await empty).reason, 'empty');
  assert.deepEqual(log(), []);
});

test('A reply that breaks off is kept and said as far as it got', async () => {
  const { asked, said, send, log } = openChat(),
    sent = send('你好');
  asked[0].onText('你好！今天是');
  asked[0].fail(new ChatError('offline'));
  assert.equal((await sent).reason, 'offline');
  assert.deepEqual([said, log()], [['你好！'], ['> 你好', '< 你好！']]);
});

test('A program that breaks is a problem with a text as well', async () => {
  const { asked, send } = openChat(),
    sent = send('你好');
  asked[0].fail(new Error('x is not a function'));
  const { reason, detail } = await sent;
  assert.deepEqual([reason, detail], ['other', 'x is not a function']);
});

test('A reply that was cut short ends at a whole sentence', async () => {
  const { asked, said, send, log } = openChat(),
    sent = send('你好');
  asked[0].onText('一。二。三三');
  asked[0].end('cut');
  assert.equal(await sent, null);
  assert.deepEqual([said.join(''), log()], ['一。二。', ['> 你好', '< 一。二。']]);
  const long = send('再說');
  asked[1].onText('沒有句號');
  asked[1].end('cut');
  await long;
  assert.equal(said.at(-1), '沒有句號', 'half a sentence is better than none');
});

test('A reply that does not want to end is stopped after about two minutes', async () => {
  const { chat, asked, said, send } = openChat(),
    sent = send('說個很長的故事');
  for (let i = 0; i < 200 && !asked[0].signal.aborted; i++) asked[0].onText('從前從前有一隻狐狸。');
  assert.equal(await sent, null);
  assert.deepEqual([asked[0].signal.aborted, chat.isBusy], [true, false]);
  const length = said.join('').length;
  assert.ok(length > 500 && length < 700, String(length));
  assert.equal(chat.messages.at(-1).text, said.join(''));
});

test('A long reply without the end of a sentence is said as well', async () => {
  const { asked, said, send, log } = openChat(),
    sent = send('เล่านิทาน');
  for (let i = 0; i < 300 && !asked[0].signal.aborted; i++) asked[0].onText('สวัสดีครับ ');
  assert.equal(await sent, null);
  assert.equal(asked[0].signal.aborted, true);
  assert.ok(said.join('').length > 1000);
  assert.deepEqual(log().slice(1), ['< ' + said.join('')]);
});

test('An AI that says nothing for too long is given up', async () => {
  const { chat, asked, send, timers } = openChat(),
    sent = send('你好');
  assert.equal(timers.size, 1);
  asked[0].onText('你好！');
  assert.equal(timers.size, 1, 'each word gives it time again');
  const [early] = timers.keys();
  asked[0].onText('');
  assert.ok(!timers.has(early) && timers.size === 1, 'and so does a thought');
  const [{ act, ms }] = timers.values();
  assert.ok(ms >= 60000);
  act();
  assert.equal((await sent).reason, 'silent');
  assert.deepEqual([chat.isBusy, timers.size, asked[0].signal.aborted], [false, 0, true]);
});

test('No timer is left behind', async () => {
  const { chat, asked, send, timers } = openChat(),
    sent = send('一');
  asked[0].onText('好。');
  asked[0].end('done');
  await sent;
  send('二');
  chat.stop();
  await settle();
  assert.equal(timers.size, 0);
});

test('A long conversation loses its beginning, a large piece at a time', async () => {
  const { asked, send, chat } = openChat(),
    starts = [];
  for (let i = 0; i < 120; i++) {
    const sent = send(`問題 ${i} ` + '很長'.repeat(50));
    asked[i].onText(`回答 ${i} ` + '也很長'.repeat(30) + '。');
    asked[i].end('done');
    await sent;
    starts.push(asked[i].messages[0].text);
    assert.equal(asked[i].messages[0].role, 'user');
    assert.ok(asked[i].messages.map(({ text }) => text).join('').length < 13000);
  }
  const changes = starts.filter((text, i) => i && text !== starts[i - 1]).length;
  assert.ok(changes >= 1 && changes <= 5, `the beginning changed ${changes} times`);
  assert.equal(chat.messages.length, 240, 'the user can still read all of it');
});

test('Clearing begins a new conversation', async () => {
  const { chat, asked, send, log } = openChat();
  send('一');
  asked[0].onText('二。');
  chat.clear();
  assert.deepEqual([chat.isBusy, asked[0].signal.aborted, log()], [false, true, []]);
  send('三');
  assert.deepEqual(asked[1].messages, [{ role: 'user', text: '三' }]);
});

test('The page is told about every change', async () => {
  const page = openChat(),
    sent = page.send('一');
  assert.equal(page.changes, 1);
  page.asked[0].onText('好');
  assert.equal(page.changes, 2);
  page.asked[0].end('done');
  await sent;
  assert.ok(page.changes >= 3);
});
