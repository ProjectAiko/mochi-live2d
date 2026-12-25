import test from 'node:test';
import assert from 'node:assert/strict';
import { createVoiceLevel } from '../src/voice-level.js';

const ROOM = -65;
const VOICE = -25;
const VOWEL = { spoken: 1, rest: 0 };
const NOBODY = { spoken: 0, rest: 1 };

// Follows the same sound for some seconds, and gives what it was in the end.
function follow(voice, seconds, level, heard = VOWEL, sensitivity = 1) {
  let last;
  for (let n = 0; n < seconds * 100; n++) last = voice.follow(level, heard, sensitivity);
  return last;
}
function inRoom(level = ROOM) {
  const voice = createVoiceLevel();
  follow(voice, 1, level, NOBODY);
  return voice;
}

test('A voice stands out from the room, and the room is nobody', () => {
  const voice = inRoom();
  assert.equal(voice.follow(ROOM, NOBODY, 1).presence, 0);
  assert.equal(voice.follow(VOICE, VOWEL, 1).presence, 1);
});

test('A cable that hums is a part of the room, even if it sounds like a vowel', () => {
  // There is nothing at all before the sound of a microphone comes in, and some take longer than others.
  for (const wait of [0, 0.1, 0.6]) {
    const voice = createVoiceLevel();
    follow(voice, wait, -140, NOBODY);
    assert.equal(follow(voice, 0.2, -45).presence, 0, `after ${wait} s`);
    assert.equal(follow(voice, 20, -45).presence, 0, `after ${wait} s`);
    assert.equal(voice.follow(VOICE, VOWEL, 1).presence, 1);
  }
});

test('A hum that begins later becomes a part of the room, and a long note does not', () => {
  const hum = inRoom();
  assert.ok(follow(hum, 1, -45).presence > 0.9);
  assert.ok(follow(hum, 14, -45).presence < 0.2);
  assert.ok(follow(inRoom(), 7, VOICE).presence > 0.9);
});

test('The first vowel is heard, even if the browser has made the room perfectly silent', () => {
  for (const [wait, silence] of [[1.5, -140], [0.4, -90]]) {
    const voice = createVoiceLevel();
    follow(voice, wait, silence, NOBODY);
    assert.equal(follow(voice, 0.3, VOICE).presence, 1, `after ${wait} s of ${silence} dB`);
  }
});

test('A microphone that gives nothing for a moment does not change the room', () => {
  const voice = createVoiceLevel();
  follow(voice, 1, -45);
  follow(voice, 1, -140, NOBODY);
  assert.equal(follow(voice, 0.1, -45).presence, 0);
});

test('Quiet words are heard after somebody has shouted', () => {
  const voice = inRoom();
  follow(voice, 0.3, -12);
  follow(voice, 0.5, ROOM, NOBODY);
  assert.ok(voice.follow(-46, VOWEL, 1).presence > 0.3);
});

test('Somebody who is much quieter than usual is somebody else, unless it stays like that', () => {
  const voice = inRoom(-78);
  follow(voice, 1, VOICE);
  // Words of somebody else, with a pause after each.
  const listen = (seconds) => {
    let most = 0;
    for (let n = 0; n < seconds; n++) {
      most = Math.max(most, follow(voice, 0.6, VOICE - 36).presence);
      follow(voice, 0.4, -78, NOBODY);
    }
    return most;
  };
  assert.equal(listen(2), 0);
  listen(30);
  assert.ok(listen(1) > 0.3);
});

test('Loud syllables have more force than quiet ones, and the sensitivity adds to it', () => {
  const forceOf = (level, sensitivity) => {
    const voice = inRoom();
    follow(voice, 2, VOICE);
    return voice.follow(level, VOWEL, sensitivity).force;
  };
  assert.ok(forceOf(VOICE + 6, 1) > forceOf(VOICE, 1) && forceOf(VOICE, 1) > forceOf(VOICE - 8, 1));
  assert.ok(forceOf(VOICE, 2) > forceOf(VOICE, 1) && forceOf(VOICE, 1) > forceOf(VOICE, 0.5));
  assert.ok(forceOf(0, 1) < 1.2 && forceOf(-60, 1) > 0.7);
});
