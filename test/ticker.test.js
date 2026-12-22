import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { createTicker } from '../src/ticker.js';

// Runs the code of the worker against timers that only move by hand.
function createBrowser() {
  const workers = [];
  class Worker {
    constructor([text]) {
      this.timers = new Map();
      this.sent = 0;
      this.scope = {
        setTimeout: (act) => this.timers.set(++this.sent, act) && this.sent,
        clearTimeout: (id) => this.timers.delete(id),
        postMessage: (data) => this.queue.push(data),
      };
      this.queue = [];
      runInNewContext(text, this.scope);
      workers.push(this);
    }
    postMessage(data) {
      this.scope.onmessage({ data });
    }
    // The time of every timer that is set has come.
    wait() {
      const due = [...this.timers.values()];
      this.timers.clear();
      for (const act of due) act();
    }
    deliver() {
      this.onmessage({ data: this.queue.shift() });
    }
  }
  return {
    workers,
    globals: { Worker, URL: { createObjectURL: (blob) => blob.parts }, Blob: class { constructor(parts) { this.parts = parts; } } },
  };
}

test('The worker starts once it is needed, ticks, and stops at zero', () => {
  const { workers, globals } = createBrowser();
  let ticks = 0;
  const ticker = createTicker(() => ticks++, globals);
  ticker.run(0);
  assert.equal(workers.length, 0);
  ticker.run(33);
  ticker.run(33);
  assert.equal(workers.length, 1);
  const [worker] = workers;
  for (let i = 0; i < 3; i++) {
    worker.wait();
    worker.deliver();
  }
  assert.equal(ticks, 3);
  ticker.run(0);
  worker.wait();
  assert.equal(worker.queue.length, 0);
});

test('Ticks do not pile up in front of a busy page', () => {
  const { workers, globals } = createBrowser();
  const ticker = createTicker(() => {}, globals);
  ticker.run(33);
  const [worker] = workers;
  for (let i = 0; i < 50; i++) worker.wait();
  assert.equal(worker.queue.length, 1);
  worker.deliver();
  for (let i = 0; i < 50; i++) worker.wait();
  assert.equal(worker.queue.length, 1);
});

test('Stopping and starting around a tick on its way leaves one timer', () => {
  const { workers, globals } = createBrowser();
  const ticker = createTicker(() => {}, globals);
  ticker.run(33);
  const [worker] = workers;
  worker.wait();
  ticker.run(0);
  worker.deliver();
  assert.equal(worker.timers.size, 0);
  ticker.run(33);
  worker.wait();
  ticker.run(0);
  ticker.run(33);
  worker.deliver();
  assert.equal(worker.timers.size, 1);
});

test('A tick that fails is followed by the next one', () => {
  const { workers, globals } = createBrowser();
  const ticker = createTicker(() => {
    throw new Error('broken');
  }, globals);
  ticker.run(33);
  const [worker] = workers;
  worker.wait();
  assert.throws(() => worker.deliver(), /broken/);
  worker.wait();
  assert.equal(worker.queue.length, 1);
});

test('A browser without workers in local files keeps working', () => {
  const ticker = createTicker(() => {}, {
    Worker: class {
      constructor() {
        throw new Error('SecurityError');
      }
    },
    URL: { createObjectURL: () => '' },
    Blob,
  });
  assert.doesNotThrow(() => ticker.run(33));
});
