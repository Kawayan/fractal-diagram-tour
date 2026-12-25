// Serves the page for development, at the same path as on GitHub Pages:
//
//   node scripts/serve.mjs [port]
import { root, startServer } from './lib/server.mjs';

const { url } = await startServer(root, Number(process.argv[2] ?? 8000));
console.log(`${url}\nCtrl+C で終了します。`);
