// Direction is the direction of travel in screen space. Zero alternates.
export const windPresets = {
  calm: { strength: 0, direction: 1, gust: 0, turbulence: 0 },
  breeze: { strength: 0.55, direction: 1, gust: 0.24, turbulence: 0.22 },
  gusts: { strength: 1.2, direction: 0, gust: 0.9, turbulence: 0.4 },
  strong: { strength: 1.7, direction: 1, gust: 0.38, turbulence: 0.45 },
};

export function readWind(value) {
  const { strength, direction, gust, turbulence } = value ?? {};
  if (
    ![-1, 0, 1].includes(direction) ||
    !Number.isFinite(strength) ||
    strength < 0 ||
    strength > 2 ||
    ![gust, turbulence].every((v) => Number.isFinite(v) && v >= 0 && v <= 1)
  )
    throw Error('error.physics');
  return { strength, direction, gust, turbulence };
}

// Noise is indexed by simulation time, never wall time or frame count.
// Smooth interpolation keeps the force continuous between samples.
function noise(t) {
  const i = Math.floor(t);
  const u = t - i;
  const sample = (n) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return 2 * (x - Math.floor(x)) - 1;
  };
  const a = sample(i);
  return a + (sample(i + 1) - a) * u * u * (3 - 2 * u);
}

export function windAt(t, poseWind, settings) {
  if (!settings)
    return (
      poseWind * (0.75 * Math.sin(t * 2.3) + 0.4 * Math.sin(t * 3.7 + 0.6))
    );
  const { strength, direction, gust, turbulence } = settings;
  if (!strength) return 0;
  const heading = direction || Math.sin(t * 1.75 + 0.55 * Math.sin(0.83 * t));
  const pulse = (0.5 + 0.5 * Math.sin(2.6 * t + noise(t * 0.55))) ** 3;
  const ripple = 0.65 * noise(3.2 * t) + 0.35 * noise(7.1 * t);
  const speed =
    strength * (1 + gust * (1.35 * pulse - 0.55) + turbulence * 0.65 * ripple);
  return heading * Math.min(2.3, Math.max(0, speed));
}
