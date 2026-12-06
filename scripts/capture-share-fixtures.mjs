// Capture one share link per exhibit from a released version, to keep old links opening.
// Usage: node scripts/capture-share-fixtures.mjs v1.5.2 [548825a:v1.5.17 ...]
// Writes tests/fixtures/share-links-<version>.json from the catalog and encoder of each
// release; give <commit>:<version> for a release without a tag.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const releases = process.argv.slice(2).map((arg) => arg.split(':'));
assert(releases.length, 'Name at least one release');

for (const [tag, version = tag] of releases) {
  const directory = await mkdtemp(join(tmpdir(), 'share-fixtures-'));
  try {
    const archive = execFileSync('git', ['archive', '--format=tar', tag, 'src'], { cwd: root, maxBuffer: 1 << 28 });
    execFileSync('tar', ['-x', '-C', directory], { input: archive });
    const load = (path) => import(pathToFileURL(join(directory, path)).href);
    const { diagrams } = await load('src/diagrams/diagram-catalog.js');
    const { palettes } = await load('src/rendering/palettes.js');
    const { encodeSharedView, decodeSharedView } = await load('src/view/shared-view.js');
    const { toViewFixed } = await load('src/view/classic-view.js');
    const links = {};
    for (const [name, exhibit] of Object.entries(diagrams)) {
      // Releases up to v1.5.18 list highlights as [label, x, y, zoom].
      const highlight = exhibit.highlights?.[0] ?? {};
      const { x = 0, y = 0, zoom: level = 0 } = Array.isArray(highlight)
        ? { x: highlight[1], y: highlight[2], zoom: highlight[3] } : highlight;
      const camera = {
        x: typeof x === 'number' ? toViewFixed(x) : 0n,
        y: typeof y === 'number' ? toViewFixed(y) : 0n,
        level: Number.isInteger(level) ? BigInt(level) : 0n,
        phase: 0.25,
      };
      let options;
      if (name === 'julia') options = { x: toViewFixed(-0.8), y: toViewFixed(0.156), level: 0n };
      else if (exhibit.options) {
        options = Object.fromEntries(Object.entries(exhibit.options).map(([key, { initial }]) => [key, initial]));
      }
      const hash = encodeSharedView(name, 2 % palettes.length, camera, options);
      // Keep only links that the released version itself could open.
      if (decodeSharedView(hash, diagrams, palettes.length)) links[name] = hash;
    }
    const output = new URL(`tests/fixtures/share-links-${version}.json`, root);
    await mkdir(new URL('.', output), { recursive: true });
    await writeFile(output, `${JSON.stringify(links, null, 2)}\n`);
    console.log(`${version}: ${Object.keys(links).length} of ${Object.keys(diagrams).length} exhibits`);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
