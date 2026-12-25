import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { commandOf, shortcuts } from '../src/ui/shortcuts.js';

const press = (key, more) => commandOf({ key, ...more });

test('keys lead to their commands', () => {
  assert.deepEqual(press('ArrowLeft'), { command: 'move', value: [-1, 0], place: true, far: undefined });
  assert.equal(press('ArrowUp', { shiftKey: true }).far, true);
  // The plus key without Shift, on American and on Japanese keyboards.
  for (const key of ['+', '=', ';']) assert.deepEqual(press(key), { command: 'zoom', value: 1, sign: true });
  assert.deepEqual(press('-'), { command: 'zoom', value: -1, sign: true });
  assert.equal(press('0').command, 'reset');
  assert.deepEqual(press('2'), { command: 'sight', value: 1, sign: true });
  assert.equal(press(' ').command, 'pause');
  assert.equal(press('[').command, 'previous');
  assert.equal(press(']').command, 'next');
  assert.equal(press('?', { shiftKey: true }).command, 'help');
  assert.deepEqual(press('g'), { command: 'catalogue', letter: true });
  assert.deepEqual(press('G', { shiftKey: true }), { command: 'catalogue', letter: true });
});

test('keys that belong to the browser, to a word being typed or to nobody do nothing', () => {
  for (const more of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }]) {
    for (const key of ['s', 'r', 'l', '0', 'ArrowLeft']) assert.equal(press(key, more), undefined);
  }
  for (const key of ['z', 'Enter', 'Escape', 'Tab', 'F5', 'Dead', 'Unidentified', 'ａ']) assert.equal(press(key), undefined);
});

test('the list in the help is complete and free of doubles', () => {
  const keys = shortcuts.flatMap(([keys]) => keys);
  assert.equal(new Set(keys).size, keys.length);
  for (const [keys, text, command] of shortcuts) {
    assert(text);
    if (command && /^[A-Z]$/.test(keys[0])) assert.deepEqual(press(keys[0].toLowerCase()), { command, letter: true });
  }
});

test('the page has every command', () => {
  const source = readFileSync(new URL('../src/explorer.js', import.meta.url), 'utf8');
  const table = source.slice(source.indexOf('const commands = {'));
  const names = [...new Set([...shortcuts.flatMap(([, , command]) => command ? [command] : []), 'move', 'zoom', 'sight', 'previous', 'next'])];
  for (const name of names) assert.match(table, new RegExp(`^    '?${name}'?[:(,]`, 'm'), `${name} is missing`);
});
