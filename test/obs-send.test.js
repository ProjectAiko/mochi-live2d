import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand, send } from '../tools/obs-send.js';

const parse = (line) => {
  const message = parseCommand(line.split(' ').filter(Boolean));
  return message && JSON.parse(JSON.stringify(message));
};

test('A command line becomes a message, and anything unknown is refused', () => {
  assert.deepEqual(parse('expression smile'), { type: 'expression', name: 'smile', toggle: false });
  assert.deepEqual(parse('expression happy 3'), { type: 'expression', name: 'happy', toggle: false, seconds: 3 });
  assert.deepEqual(parse('expression none'), { type: 'expression', name: 'none', toggle: false });
  // A character can have faces that nobody knows here.
  assert.deepEqual(parse('expression 哭哭'), { type: 'expression', name: '哭哭', toggle: false });
  assert.deepEqual(parse('action wind loop'), { type: 'action', name: 'wind', loop: true });
  assert.deepEqual(parse('view face'), { type: 'view', name: 'face' });
  assert.deepEqual(parse('params yaw=20 open=0.5 seconds=2'), { type: 'params', values: { yaw: 20, open: 0.5 }, seconds: 2 });
  assert.deepEqual(parse('stop'), { type: 'stop' });
  assert.deepEqual(parse('calibrate'), { type: 'calibrate' });
  for (const line of ['', 'smile', 'expression', 'view', 'view crown', 'params', 'params yaw', 'params yaw=left', 'part', 'pose', 'options', 'toString'])
    assert.equal(parse(line), null, line);
});

// Runs send() against a client that answers at once.
async function sendTo({ outcome = ['ready'] }, message) {
  const calls = [];
  const createClient = ({ onState }) => ({
    connect(...args) {
      calls.push(['connect', ...args]);
      queueMicrotask(() => onState(...outcome));
    },
    disconnect: () => calls.push(['disconnect']),
    request: async (...args) => void calls.push(args),
  });
  await send(message, { address: 'localhost', password: 'secret', createClient });
  return calls;
}

test('Commands go to the pages in OBS, except the one that only the editor can carry out', async () => {
  assert.deepEqual(await sendTo({}, { type: 'stop' }), [
    ['connect', 'localhost', 'secret'],
    ['CallVendorRequest', {
      vendorName: 'obs-browser',
      requestType: 'emit_event',
      requestData: { event_name: 'mochi', event_data: { type: 'stop' } },
    }],
    ['disconnect'],
  ]);
  const [, request] = await sendTo({}, { type: 'calibrate' });
  assert.deepEqual(request, ['BroadcastCustomEvent', { eventData: { mochi: { type: 'calibrate' } } }]);
  await assert.rejects(sendTo({ outcome: ['off', 'auth'] }, { type: 'stop' }), /password/i);
  await assert.rejects(sendTo({ outcome: ['off', 'unreachable'] }, { type: 'stop' }), /OBS/);
});
