import { curvePlaybackModes } from '../diagrams/diagram-catalog.js';

export function advanceCurvePlayback(options, generation, elapsed, duration = 4500) {
  const mode = options.playback ?? curvePlaybackModes.once;
  if (options.progress === 1) {
    if (mode === curvePlaybackModes.once) return false;
    if (mode === curvePlaybackModes.generations) {
      options.generation = options.generation < generation.max ? options.generation + 1 : generation.min;
    }
    options.progress = 0;
  }

  // A hidden tab can suspend animation frames. Resume the trace from where it stopped.
  options.progress = Math.min(1, options.progress + Math.min(100, Math.max(0, elapsed)) / duration);
  return options.progress < 1 || mode !== curvePlaybackModes.once;
}
