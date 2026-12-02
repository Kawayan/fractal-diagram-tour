import { curvePlaybackModes } from '../diagrams/diagram-catalog.js';

export function advanceCurvePlayback(options, generation, elapsed) {
  if (options.progress === 1) {
    if (options.playback === curvePlaybackModes.once) return false;
    if (options.playback === curvePlaybackModes.generations) {
      options.generation = options.generation < generation.max ? options.generation + 1 : generation.min;
    }
    options.progress = 0;
  }

  // A hidden tab can suspend animation frames. Resume the trace from where it stopped.
  options.progress = Math.min(1, options.progress + Math.min(100, Math.max(0, elapsed)) / 4500);
  return options.progress < 1 || options.playback !== curvePlaybackModes.once;
}
