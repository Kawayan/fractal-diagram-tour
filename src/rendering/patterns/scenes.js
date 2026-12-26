import { turingPattern } from '../../diagrams/turing.js';
import { asanohaSource } from './asanoha.js';
import { bloomSource } from './bloom.js';
import { commonSource } from './common.js';
import { kikkoSource } from './kikko.js';
import { labyrinthSource } from './labyrinth.js';
import { ripplesSource } from './ripples.js';
import { rosetteSource } from './rosette.js';
import { seigaihaSource } from './seigaiha.js';
import { shippoSource } from './shippo.js';
import { turingSource } from './turing.js';

// In the order of the pattern indices in diagram-catalog.js. The kinds of Turing patterns come
// last and share one shader.
const sources = [bloomSource, rosetteSource, labyrinthSource, ripplesSource, shippoSource, seigaihaSource,
  asanohaSource, kikkoSource, turingSource];

export const shaderIndex = (pattern) => Math.min(pattern, turingPattern);

// The shader of a pattern: vec3 paint(vec2 screen) gives the linear light at a point of the screen,
// measured from its center. The shorter side of the screen is the unit, so that the main motif
// fits every shape of the picture. The shader expects a uniform vec2 uResolution, the size of the picture in pixels.
export const patternSource = (pattern) => commonSource + sources[shaderIndex(pattern)];

// The phase and the offsets of a pattern view count in heights of the screen. On a narrow one the
// zoom counts from its width, and the octaves move along with it.
export function patternUniforms(aspect, phase, offsets) {
  const zoom = phase - Math.log2(Math.min(1, aspect)), whole = Math.floor(zoom);
  const place = (octave) => {
    if (octave < offsets.length) return offsets[octave];
    const { x, y } = place(octave - 1);
    return { x: 2 * x % 1, y: 2 * y % 1 };
  };
  return { uPhase: zoom - whole, uOffsets: offsets.flatMap((_, octave) => Object.values(place(octave + whole))) };
}
