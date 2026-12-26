import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { version } from '../src/ui/help.js';

const read = (name) => readFile(new URL(`../${name}`, import.meta.url), 'utf8');

test('the version is the same everywhere', async () => {
  const { version: packaged } = JSON.parse(await read('package.json'));
  const lock = JSON.parse(await read('package-lock.json'));
  const [, logged] = (await read('CHANGELOG.md')).match(/^## v([\d.]+)$/m);
  assert.deepEqual([packaged, lock.version, lock.packages[''].version, logged], Array(4).fill(version));
});
