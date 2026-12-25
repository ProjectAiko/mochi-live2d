/**
 * Does something, and tells how many milliseconds the processor has worked on it. A clock would also count what other programs
 * do at the same time, and a test would fail now and then on a busy computer.
 *
 * @template T
 * @param {() => T} act
 * @returns {{ result: T, ms: number }}
 */
export function measure(act) {
  const before = process.cpuUsage(),
    result = act(),
    { user, system } = process.cpuUsage(before);
  return { result, ms: (user + system) / 1000 };
}
