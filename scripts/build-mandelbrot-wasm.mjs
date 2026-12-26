import { spawnSync } from 'node:child_process';

const root = new URL('../', import.meta.url);
const result = spawnSync('rustc', [
  '--edition', '2021',
  '--crate-type', 'cdylib',
  '--target', 'wasm32-unknown-unknown',
  '-C', 'opt-level=3',
  '-C', 'lto=fat',
  '-C', 'codegen-units=1',
  '-C', 'panic=abort',
  '-C', 'strip=symbols',
  // Without bulk memory, small copies stay plain loads and stores instead of slow calls.
  '-C', 'target-feature=+simd128,-bulk-memory',
  'native/mandelbrot.rs',
  '-o', 'native/mandelbrot.wasm',
], { cwd: root, stdio: 'inherit' });

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
