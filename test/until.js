// Waits until something has happened. A fixed time would be too short on a busy
// computer, and the test would fail there now and then.
export async function until(isDone, limit = 10000) {
  const end = Date.now() + limit;
  while (!isDone()) {
    if (Date.now() > end) throw new Error('This never happened: ' + isDone);
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}
