import { turingSteps } from '../../diagrams/turing.js';
import { yieldTask } from '../../diagrams/yield-task.js';
import { compute } from '../raster/worker-pool.js';

// The Turing patterns take a second or two to compute, so they grow in stages, away from the main
// thread, and can be watched while they do.
const tiles = new Map();
const flat = { width: 1, height: 1, data: new Float32Array(4) };

async function grow(kind, tile) {
  try {
    let state;
    while (tile.growing) {
      const stage = await compute('turingTile', kind, state);
      ({ state } = stage);
      tile.surface = stage.surface;
      tile.growing = state.steps < turingSteps;
      for (const listener of tile.listeners) listener();
      // Without workers, the stages run on this thread.
      await yieldTask();
    }
  } catch (error) {
    // The pattern stays as it is.
    console.error(error);
    tile.growing = false;
  }
  tile.listeners.clear();
}

// What there is of a kind so far: its surface, flat at first, and whether it is still growing.
// Calls onGrowth whenever there is more to see.
export function turingTileOf(kind, onGrowth) {
  let tile = tiles.get(kind);
  if (!tile) {
    tile = { surface: flat, growing: true, listeners: new Set() };
    tiles.set(kind, tile);
    grow(kind, tile);
  }
  if (onGrowth && tile.growing) tile.listeners.add(onGrowth);
  return tile;
}
