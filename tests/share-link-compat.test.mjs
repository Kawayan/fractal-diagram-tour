import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { palettes } from '../src/rendering/palettes.js';
import { decodeSharedView, encodeSharedView } from '../src/view/shared-view.js';

// Links captured from released versions by scripts/capture-share-fixtures.mjs.
const fixtures = new URL('fixtures/', import.meta.url);
const releases = readdirSync(fixtures)
  .map((file) => file.match(/^share-links-(v[\d.]+)\.json$/)?.[1])
  .filter(Boolean);

test('share links captured from released versions are present', () => {
  assert(releases.length >= 4, `Expected the captured releases: ${releases}`);
});

for (const version of releases) {
  test(`every share link from ${version} opens the same view and settings`, () => {
    const links = JSON.parse(readFileSync(new URL(`share-links-${version}.json`, fixtures), 'utf8'));
    assert(Object.keys(links).length > 0);
    for (const [name, hash] of Object.entries(links)) {
      const shared = decodeSharedView(hash, diagrams, palettes.length);
      assert(shared, `${version} ${name}: the link no longer opens`);
      const params = new URLSearchParams(hash.slice(1));
      assert.equal(shared.diagram, name);
      assert.equal(shared.palette, Number(params.get('palette')));
      assert.deepEqual(shared.camera, {
        x: BigInt(params.get('x')), y: BigInt(params.get('y')),
        level: BigInt(params.get('level')), phase: Number(params.get('phase')),
      }, `${version} ${name}: the camera changed`);
      // Sharing the restored view again keeps every field the old link carried.
      const again = new URLSearchParams(encodeSharedView(name, shared.palette, shared.camera, shared.options).slice(1));
      for (const [key, value] of params) {
        assert.equal(again.get(key), value, `${version} ${name}: ${key} changed`);
      }
    }
  });
}
