// Sends one command to the character in OBS, as an example for other programs:
//
//   node tools/obs-send.js expression smile
//   node tools/obs-send.js expression happy 3
//   node tools/obs-send.js action wind loop
//   node tools/obs-send.js params yaw=20 open=0.5 seconds=2
//
// OBS_ADDRESS and OBS_PASSWORD hold the address and the password of the
// WebSocket server in OBS.
import { pathToFileURL } from 'node:url';
import { NO_EXPRESSION } from '../src/expressions.js';
import {
  ACTIONS,
  EXPRESSION_NAMES,
  VIEWS,
  broadcastRequest,
  pageRequest,
  readMessage,
} from '../src/live-protocol.js';
import { createObsClient } from '../src/obs-client.js';

const USAGE = `Usage: node tools/obs-send.js <command>

  expression <name> [seconds]   ${[...EXPRESSION_NAMES, NO_EXPRESSION].join(' ')}
                                or the name of a face that you have made
  action <name> [loop]          ${ACTIONS.join(' ')}
  view <name>                   ${VIEWS.join(' ')}
  params <key>=<value>…         such as yaw=20 open=0.5 seconds=2
  stop                          ends all of these
  calibrate                     calibrates the camera of the connected editor`;
const REASONS = {
  auth: 'The password is wrong. Set OBS_PASSWORD.',
  address: 'The address is not valid. Set OBS_ADDRESS.',
  version: 'This OBS is too old. OBS 28 or newer is needed.',
};

const readers = {
  expression: ([name, seconds]) => ({ name, seconds: Number(seconds) }),
  action: ([name, loop]) => ({ name, loop: loop === 'loop' }),
  view: ([name]) => ({ name }),
  params(pairs) {
    const numbers = pairs.map((pair) => pair.split('=')).map(([key, value]) => [key, Number(value)]);
    const { seconds, ...values } = Object.fromEntries(numbers);
    return { values, seconds };
  },
  stop: () => ({}),
  calibrate: () => ({}),
};

// Returns the message for the words of a command line, or null.
export function parseCommand([type, ...words]) {
  return Object.hasOwn(readers, type) ? readMessage({ type, ...readers[type](words) }) : null;
}

export async function send(message, { address, password, createClient = createObsClient }) {
  let client;
  await new Promise((resolve, reject) => {
    client = createClient({
      onState(state, error) {
        if (state === 'ready') resolve();
        else if (error) reject(new Error(REASONS[error] ?? 'OBS does not answer. Is its WebSocket server on?'));
      },
    });
    client.connect(address, password);
  });
  // Only the editor has a camera. It listens to broadcasts while it is connected.
  const request = message.type === 'calibrate' ? broadcastRequest : pageRequest;
  try {
    await client.request(...request(message));
  } finally {
    client.disconnect();
  }
}

async function run() {
  const message = parseCommand(process.argv.slice(2));
  if (!message) throw new Error(USAGE);
  const { OBS_ADDRESS: address = '127.0.0.1:4455', OBS_PASSWORD: password = '' } = process.env;
  await send(message, { address, password });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  run().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
