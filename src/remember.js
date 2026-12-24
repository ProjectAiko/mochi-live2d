/** Keeps what came of the last settings, as they mostly stay the same from one frame to the next. */
export function remember(work) {
  let known = null;
  return (...settings) => {
    const key = JSON.stringify(settings);
    if (known?.key !== key) known = { key, result: work(...settings) };
    return known.result;
  };
}
