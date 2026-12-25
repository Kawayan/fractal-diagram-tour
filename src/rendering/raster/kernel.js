// Fetches and compiles the WebAssembly kernel. In the standalone file only the worker has it:
// on the page its address is missing.
export async function loadKernel() {
  const { mandelbrotWasmUrl } = await import('./raster-worker-assets.js');
  const response = mandelbrotWasmUrl && await fetch(mandelbrotWasmUrl);
  if (!response?.ok) throw new Error('WebAssembly unavailable');
  return WebAssembly.compile(await response.arrayBuffer());
}
