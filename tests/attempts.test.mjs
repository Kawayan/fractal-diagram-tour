import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAttempts } from '../scripts/lib/attempts.mjs';
import { Stall } from '../scripts/lib/chrome.mjs';
import { describeChrome, summarize, within } from '../scripts/lib/diagnosis.mjs';

const create = async (options) => {
  const lines = [];
  const attempts = await createAttempts({ log: (line) => lines.push(line), speed: async () => ({}), examine: async () => ['page: at rest'], onGitHub: false, ...options });
  return { attempts, lines };
};

test('a check that stalls is tried again three times, and a wrong result never', async () => {
  const { attempts, lines } = await create();
  assert.equal(await attempts.isRepeated('maskit', new Error('wrong')), false);
  assert.equal(lines.length, 0);
  const answers = [];
  for (let attempt = 0; attempt < 4; attempt++) answers.push(await attempts.isRepeated('maskit', new Stall('slow')));
  assert.deepEqual(answers, [true, true, true, false]);
  assert.equal(lines.filter((line) => line.includes('page: at rest')).length, 4);
});

test('a check that stalls after the page has reported a problem fails, with a report', async () => {
  const { attempts, lines } = await create();
  assert.equal(await attempts.isRepeated('maskit', new Stall('slow'), undefined, ['TypeError']), false);
  assert.deepEqual(lines, ['    page: at rest']);
});

test('only two checks of a run are tried again', async () => {
  const { attempts } = await create();
  assert.equal(await attempts.isRepeated('one', new Stall('slow')), true);
  assert.equal(await attempts.isRepeated('two', new Stall('slow')), true);
  assert.equal(await attempts.isRepeated('three', new Stall('slow')), false);
  assert.equal(await attempts.isRepeated('one', new Stall('slow')), true);
});

test('a check that passes later is told with what has been found out', async () => {
  const { attempts, lines } = await create({ onGitHub: true });
  assert.equal(attempts.pass('koch'), '');
  assert.equal(attempts.summary, '');
  await attempts.isRepeated('a: b, c', new Stall('100 % slow'));
  await attempts.isRepeated('a: b, c', new Stall('slow'));
  assert.equal(attempts.pass('a: b, c'), ', attempt 3');
  assert.equal(lines.at(-1), '::warning title=a%3A b%2C c passed only at attempt 3::Attempt 1: 100 %25 slow%0Apage: at rest%0AAttempt 2: slow%0Apage: at rest');
  assert.equal(attempts.summary, ', but not at once: a: b, c (attempt 3)');
});

test('a question that is never answered does not hold up the report', async () => {
  await assert.rejects(within(new Promise(() => {}), 20), /no answer/);
  assert.equal(await within(Promise.resolve(3), 20), 3);
  assert.deepEqual(await describeChrome({ exitCode: () => 7 }), ['Chrome has ended with the code 7']);
});

test('a profile is told as shares of the time', () => {
  const node = (id, functionName, url = '') => ({ id, callFrame: { functionName, url, lineNumber: 9 } });
  const nodes = [node(1, '(idle)'), node(2, 'draw', 'http://localhost/src/draw.js'), node(3, '', 'blob:x')];
  assert.equal(summarize({ nodes, samples: [1, 2, 3, 2], timeDeltas: [500, 250, 50, 200] }), 'idle 50 %, draw@draw.js:10 45 %, anonymous@worker:10 5 %');
  assert.equal(summarize({ nodes }), 'idle 0 %');
});
