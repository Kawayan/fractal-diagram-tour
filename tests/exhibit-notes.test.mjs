import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { exhibitNotes } from '../src/diagrams/exhibit-notes.js';

const names = Object.keys(diagrams);
const eachNote = (check) => { for (const [name, note] of Object.entries(exhibitNotes)) check(note, name); };
const length = (text) => [...text].length;

test('every exhibit has a label, in the order of the catalog', () => {
  assert.deepEqual(Object.keys(exhibitNotes), names);
});

test('a label has only the known fields, and years and dimensions as they are shown', () => {
  const known = ['by', 'year', 'formula', 'dimension', 'story', 'look', 'related'];
  eachNote((note, name) => {
    assert.deepEqual(Object.keys(note).filter((field) => !known.includes(field)), [], name);
    for (const field of ['by', 'year', 'formula'].filter((field) => field in note)) assert.ok(note[field].trim(), `${name} ${field}`);
    if (note.year) {
      assert.ok(note.by, `${name}: the page shows the year only beside a name`);
      assert.match(note.year, /^(\d{4}年代?(前半|半ば|後半)?(ごろ)?(、|$))+$/, name);
    }
    if (note.dimension) {
      assert.equal(note.dimension.length, 2, name);
      assert.match(note.dimension[1], /次元$/, name);
    }
  });
});

test('stories have two or three sentences and tell what to look for in one', () => {
  const sentences = (text) => text.split('。').length - 1;
  eachNote(({ story, look }, name) => {
    assert.ok(length(story) >= 90 && length(story) <= 170, `${name}: story of ${length(story)} characters`);
    assert.ok(length(look) >= 30 && length(look) <= 70, `${name}: look of ${length(look)} characters`);
    assert.ok([2, 3].includes(sentences(story)), `${name}: story of ${sentences(story)} sentences`);
    assert.equal(sentences(look), 1, name);
    for (const text of [story, look]) assert.match(text, /(す|せん|した|でした|ください)。$/, name);
  });
});

test('the texts are plain: no praise, no exclamation marks, half-width digits, real minus signs', () => {
  eachNote((note, name) => {
    const text = [note.by, note.year, note.formula, ...note.dimension ?? [], note.story, note.look].filter(Boolean).join('\n');
    assert.doesNotMatch(text, /美し|神秘|不思議|驚くべき|魅力|[！!]/, name);
    assert.doesNotMatch(text, /[０-９Ａ-Ｚａ-ｚ＋－＝]/, name);
    assert.doesNotMatch(text, /-\d|\d-|[*]/, name);
    assert.doesNotMatch(note.formula ?? '', /-/, name);
  });
});

test('story and look do not repeat what the catalog already says', () => {
  const sentences = (text) => text.split('。').filter(Boolean);
  eachNote(({ story, look }, name) => {
    const all = [diagrams[name].detail, story, look].flatMap(sentences);
    assert.equal(new Set(all).size, all.length, name);
  });
});

test('related exhibits exist, and every exhibit can be reached from the Mandelbrot set', () => {
  eachNote(({ related }, name) => {
    assert.ok(related.length >= 1 && related.length <= 3, name);
    assert.equal(new Set(related).size, related.length, name);
    assert.ok(related.every((other) => other !== name && names.includes(other)), `${name}: ${related}`);
  });
  const reached = new Set(['mandelbrot']);
  for (const name of reached) for (const other of exhibitNotes[name].related) reached.add(other);
  assert.deepEqual(names.filter((name) => !reached.has(name)), []);
});

test('the sources of every label are listed', async () => {
  const text = await readFile(new URL('../docs/exhibit-sources.md', import.meta.url), 'utf8');
  const sections = text.split(/^### /m).slice(1);
  const listed = sections.map((section) => section.match(/（(\w+)）/)?.[1]);
  assert.deepEqual([...listed].sort(), [...names].sort());
  sections.forEach((section, index) => assert.match(section, /^- \[.+\]\(https?:\/\/\S+\)/m, listed[index]));
});
