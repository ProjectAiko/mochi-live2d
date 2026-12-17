// Orthographic projection in the head's local frame. X is screen-right,
// Y is down and positive Z points at the viewer. Return displacements so
// the same rotation can be blended with the painted poses at the silhouette.
// Roll is applied once, in the head bone.
export function skullRotation(p) {
  const radians = Math.PI / 180;
  const yaw = p.yaw * radians,
    pitch = p.pitch * radians;
  const sy = Math.sin(yaw),
    cy = Math.cos(yaw);
  const sp = Math.sin(pitch),
    cp = Math.cos(pitch);
  return (x, y, z) => [
    (cy - 1) * x + sy * z,
    (cp - 1) * y - sp * (cy * z - sy * x),
  ];
}

// A rounded cap through the painted parting. Regularise the depth near
// the silhouette, where an exact sphere would have a vertical tangent.
export function scalpProjection(p, rig) {
  const rotate = skullRotation(p);
  const yaw = Math.sin((p.yaw * Math.PI) / 180);
  const t = Math.max(0, Math.min(1, p.pitch / 30));
  const lift = 5 * t * t * (3 - 2 * t) * (rig.crownCover ?? 1);
  return (x, y) => {
    const dx = x - 867;
    const h = Math.max(0, Math.min(164, y - 184));
    const radius = Math.sqrt(120 * 120 + h * (328 - h)) - 120;
    const side = Math.min(1, Math.abs(dx) / 165);
    const z = (0.58 * radius - 12) * (1 - 0.55 * side * side);
    const [u, v] = rotate(dx, y - 212, z);
    // Concentrate the slant around the part, fading into the temples.
    const slope = dx * (1 - side * side) * Math.min(1, h / 28);
    return [rig.depth * u, 0.22 * v - 0.07 * rig.depth * yaw * slope - lift];
  };
}

// Keep crownReveal exported for compatibility; pitch no longer stretches hair
// vertically across y (the lower crown shift in head-turns.json reveals the
// crown naturally without rubber-stretching the bangs or side locks).
export const CROWN_REVEAL = 0;
export const EAR_REVEAL = 0;
export function crownReveal() {
  return 0;
}
