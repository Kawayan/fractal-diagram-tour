import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { matchesQuery, normalizeQuery, recentLimit, rememberRecent } from '../src/ui/diagram-search.js';

const find = (query) => Object.keys(diagrams).filter((name) => matchesQuery(diagrams[name], query));

test('searching folds kana, width and case', () => {
  assert.equal(normalizeQuery('  ｺｯﾎ　Koch  '), 'こっほ koch');
  assert.deepEqual(find('こっほ'), find('コッホ'));
  assert.deepEqual(find('JULIA'), ['julia', 'quatjulia']);
  assert(find('こっほ').includes('koch'));
});

test('every word of a query must appear in the Japanese or English name', () => {
  assert.deepEqual(find('コッホ 曲線'), ['kochline']);
  assert.deepEqual(find('koch curve'), ['kochline']);
  assert.deepEqual(find('zzz'), []);
  assert.equal(find('').length, Object.keys(diagrams).length);
  // Every exhibit can be found by its full Japanese and English names.
  for (const [name, { label, english }] of Object.entries(diagrams)) {
    assert(find(label).includes(name), label);
    assert(find(english).includes(name), english);
  }
});

test('the recently viewed list keeps the newest exhibits first without repeats', () => {
  let recent = [];
  for (const name of ['koch', 'julia', 'koch', 'fern']) recent = rememberRecent(recent, name);
  assert.deepEqual(recent, ['fern', 'koch', 'julia']);
  for (const name of Object.keys(diagrams).slice(0, 10)) recent = rememberRecent(recent, name);
  assert.equal(recent.length, recentLimit);
  assert.equal(recent[0], Object.keys(diagrams)[9]);
});
