// Pictures of limbs for the tests, as the places where something can be seen every few pixels.
export const STEP = 6;
export const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** How far a place is from the line in the middle of a limb. */
export const offFrom = (line, [x, y]) =>
  Math.min(...line.slice(1).map(([u, v], i) => {
    const [a, b] = line[i],
      [dx, dy] = [u - a, v - b],
      along = Math.min(1, Math.max(0, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - a - along * dx, y - b - along * dy);
  }));

/** The places inside of a limb, or of one that is bent. */
export function limb(line, thickness) {
  const range = (n) => {
    const values = line.map((place) => place[n]),
      first = Math.floor((Math.min(...values) - thickness) / STEP),
      last = Math.ceil((Math.max(...values) + thickness) / STEP);
    return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * STEP);
  };
  return range(1).flatMap((y) => range(0).map((x) => [x, y]))
    .filter((place) => offFrom(line, place) <= thickness / 2);
}

/** All places of several pictures. */
export const together = (...pictures) => [...new Map(pictures.flat().map((place) => [`${place}`, place])).values()];
