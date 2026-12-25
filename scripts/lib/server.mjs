import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../', import.meta.url));
// The same path as on GitHub Pages, so that a link to the root of the host would fail here too.
const base = '/fractal-diagram-tour/';

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm',
  '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json',
};

// Serves a directory without caching, only for this computer, on any free port or a given one.
export async function startServer(directory = root, port = 0) {
  const folder = resolve(directory);
  const requests = [];
  // Without time limits, which would cut off a busy browser.
  const server = createServer({ keepAliveTimeout: 0, headersTimeout: 0, requestTimeout: 0 }, async (request, response) => {
    try {
      const { pathname } = new URL(request.url, 'http://localhost');
      requests.push(pathname);
      if (!pathname.startsWith(base)) throw new Error('Outside the page');
      const file = normalize(resolve(folder, decodeURIComponent(pathname.slice(base.length)) || 'index.html'));
      if (!file.startsWith(folder + sep) && file !== folder) throw new Error('Outside the directory');
      const body = await readFile(file);
      response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((done, fail) => { server.once('error', fail).listen(port, '127.0.0.1', done); });
  return {
    url: `http://127.0.0.1:${server.address().port}${base}`,
    requests,
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
