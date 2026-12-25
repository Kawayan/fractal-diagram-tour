import { turingTile } from '../../diagrams/turing.js';

// Computations that take too long for the main thread, by name. Arguments and results are
// copied between threads.
export const computations = { turingTile };
