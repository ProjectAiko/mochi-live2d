import { duration, hasKeys, sampleTracks } from './keyframes.js';
import { DEMO_DURATION, neutral, performancePose } from './motion.js';

// Four-second scenes of the demo and where each one starts.
export const SCENE_LENGTH = 4;
export const SCENES = { breath: 0, sway: 4, shy: 8, wind: 12, talk: 16, happy: 20 };

// A timeline that plays once ends at its last key. The rest of its ten seconds
// is only needed to repeat it in time.
function timelineLength(tracks, loop) {
  const last = Math.max(...Object.values(tracks).flatMap((points) => points.map(([at]) => at)));
  return loop ? duration : Math.max(0.5, last / 100);
}

export function clipFor(name, tracks, loop = false) {
  if (Object.hasOwn(SCENES, name))
    return { duration: SCENE_LENGTH, sample: (t) => performancePose(SCENES[name] + t) };
  if (name === 'demo') return { duration: DEMO_DURATION, sample: performancePose };
  if (name === 'timeline' && hasKeys(tracks))
    return {
      duration: timelineLength(tracks, loop),
      sample: (t) => sampleTracks(tracks, t, neutral),
      moves: (key) => !!tracks[key]?.length,
    };
  return null;
}
