// Somebody in front of the camera, the way the pose model of MediaPipe has them:
// 33 points from the top left corner of a picture that is not mirrored. Left and
// right are those of the person, so the left arm is on the right.
const SIDES = {
  Left: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, ear: 7, eye: 2, mouth: 9, out: 1 },
  Right: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, ear: 8, eye: 5, mouth: 10, out: -1 },
};
// Lengths by the width of the shoulders, about as people have them.
const TORSO = 1.25,
  UPPER_ARM = 0.75,
  FOREARM = 0.65,
  HIPS = 0.55,
  NECK = 0.62;
const RADIANS = Math.PI / 180;

// The angle of an arm that hangs down.
export const HANGING = 12;

/**
 * Angles are in degrees. An arm hangs down at 0, points to the side at 90 and up
 * at 180, and a straight one needs no `fore`. A lean goes to the right of the
 * person. A shrug and a nod count by the width of the shoulders.
 */
export function bodySeen({
  lean = 0, arms = {}, shrug = {}, nod = 0, unseen = [], hasHips = true,
  size = 0.24, x = 0.5, y = 0.8, aspect = 0.75,
} = {}) {
  const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0 }));
  const put = (id, [px, py], visibility = 1) => (points[id] = { x: px, y: py / aspect, z: 0, visibility });
  const [s, c] = [Math.sin(lean * RADIANS), Math.cos(lean * RADIANS)];
  // From the middle of the hips, to the left of the person and up along the body.
  const at = (across, up) => [x + (across * c - up * s) * size, y * aspect - (across * s + up * c) * size];
  const along = ([px, py], degrees, length, out) => [
    px + out * Math.sin(degrees * RADIANS) * length * size,
    py + Math.cos(degrees * RADIANS) * length * size,
  ];
  for (const [side, { shoulder, elbow, wrist, hip, ear, eye, mouth, out }] of Object.entries(SIDES)) {
    const { upper = HANGING, fore = upper } = arms[side] ?? {},
      top = at(out / 2, TORSO + (shrug[side] ?? 0)),
      middle = along(top, upper, UPPER_ARM, out);
    put(shoulder, top);
    put(elbow, middle);
    put(wrist, along(middle, fore, FOREARM, out));
    put(hip, at((out * HIPS) / 2, 0), hasHips ? 1 : 0.1);
    put(ear, at(out * 0.18, TORSO + NECK));
    put(eye, at(out * 0.08, TORSO + NECK + 0.05 - nod));
    put(mouth, at(out * 0.06, TORSO + NECK - 0.15 - nod));
  }
  put(0, at(0, TORSO + NECK - 0.05 - nod));
  for (const [side, joint] of unseen.map((name) => name.split(' '))) points[SIDES[side][joint]].visibility = 0.1;
  return points;
}
