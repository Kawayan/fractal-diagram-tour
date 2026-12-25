import { diagrams } from '../diagrams/diagram-catalog.js';
import { exhibitNotes } from '../diagrams/exhibit-notes.js';
import { el, setText } from './elements.js';

// Formulas break between their parts, and within a part only if it is too long for a line.
const partsOf = (formula) => formula.split(/, (?![^()]*\))/)
  .flatMap((part, index, { length }) => [el('span', {}, index < length - 1 ? `${part},` : part), ' ']);

// The label of the exhibit on show: its names, what it is, where it comes from, and where
// to go next. onOpen(name) opens a related exhibit.
export function setupLabel(onOpen) {
  const part = (id) => document.querySelector(`#diagram-${id}`);
  const facts = part('facts'), related = part('related');

  const fact = (term, ...value) => [el('dt', {}, term), el('dd', {}, ...value)];

  return {
    show(name) {
      const { label, english, detail } = diagrams[name];
      const { by, year, formula, dimension, story, look, related: names } = exhibitNotes[name];
      setText(part('name'), label);
      setText(document.querySelector('#nameplate'), label);
      setText(part('english'), english);
      setText(part('detail'), detail);
      facts.replaceChildren(
        ...formula ? fact('式', el('span', { class: 'formula' }, ...partsOf(formula))) : [],
        ...by ? fact('考案', [by, year].filter(Boolean).join('、')) : [],
        ...dimension ? fact('次元', dimension[0], ' ', el('small', {}, dimension[1])) : [],
      );
      setText(part('story'), story);
      setText(part('look'), look);
      related.replaceChildren(...names.map((name) => el('button', {
        type: 'button', class: 'button', 'data-related': name, onclick: () => onOpen(name),
      }, diagrams[name].label)));
    },
  };
}
