import { diagrams } from '../diagrams/diagram-catalog.js';
import { thumbnailStyle } from './thumbnails.js';
import { matchesQuery, rememberRecent } from './diagram-search.js';
import { el, isShown, setText } from './elements.js';
import { readPreference, writePreference } from './preferences.js';

const recentKey = 'recent';
export const groups = {
  complex: '複素平面', geometry: '線・円・平面図形', growth: '成長・数理', solid: '立体', patterns: '画面模様',
};

// The room with all exhibits, a shelf for each of their groups and one for those that were
// seen last. onPick(name) gets the chosen one.
export function setupCatalogue(dialog, onPick) {
  const search = dialog.querySelector('#diagram-search');
  const filter = dialog.querySelector('#diagram-filter');
  const shelves = dialog.querySelector('#shelves');
  const empty = dialog.querySelector('#diagram-empty');
  const count = dialog.querySelector('#diagram-count');
  let recent = [readPreference(recentKey, [])].flat().filter((name) => Object.hasOwn(diagrams, name));
  let group = 'all';
  let selected;
  let filled = false;
  let countTimer = 0;

  function plate(name) {
    const { label, english } = diagrams[name];
    return el('button', { type: 'button', class: 'plate', 'data-diagram': name, 'aria-pressed': String(name === selected) },
      el('i', { style: thumbnailStyle(name) }), el('span', {}, label), el('small', { lang: 'en' }, english));
  }

  function shelf(key, title, names) {
    return el('section', { class: 'shelf', 'data-group': key },
      el('h3', {}, title, el('small')),
      el('div', { class: 'plates' }, ...names.map(plate)));
  }

  const fillRecent = () => shelf('recent', '最近見た図形', recent.filter((name) => name !== selected));

  // The thumbnails are one large picture, so nothing is loaded before the first visit.
  function fill() {
    if (filled) {
      shelves.querySelector('[data-group="recent"]').replaceWith(fillRecent());
      return;
    }
    filled = true;
    shelves.replaceChildren(fillRecent(), ...Object.entries(groups).map(([key, title]) =>
      shelf(key, title, Object.keys(diagrams).filter((name) => diagrams[name].group === key))));
  }

  function refresh() {
    const query = search.value.trim();
    let shown = 0;
    for (const section of shelves.children) {
      const { group: key } = section.dataset, own = key === 'recent';
      let inside = 0;
      for (const button of section.querySelectorAll('.plate')) {
        button.hidden = !matchesQuery(diagrams[button.dataset.diagram], query);
        if (!button.hidden) inside++;
      }
      // The exhibits seen last are listed again on their own shelves.
      section.hidden = !inside || (group === 'all' ? own && Boolean(query) : key !== group);
      if (section.hidden) continue;
      shown += inside;
      if (!own) setText(section.querySelector('small'), `${inside}点`);
    }
    // Told to screen readers once the typing rests.
    clearTimeout(countTimer);
    count.textContent = '';
    if (query && shown) countTimer = setTimeout(() => { count.textContent = `${shown}点あります。`; }, 500);
    empty.textContent = shown ? '' : group !== 'all' ? `「${groups[group]}」に「${query}」に合う図形はありません。「すべて」でも探せます。` : `「${query}」に合う図形はありません。短い言葉か、英語の名前でも探せます。`;
  }

  const plates = () => [...shelves.querySelectorAll('.plate')].filter(isShown);

  for (const [key, title] of Object.entries({ all: 'すべて', ...groups })) {
    filter.append(el('button', { type: 'button', 'data-filter': key, onclick() {
      choose(key);
      refresh();
      dialog.scrollTop = 0;
    } }, title));
  }
  // On a phone the row of filters is wider than the screen.
  filter.addEventListener('focusin', ({ target }) => target.scrollIntoView({ inline: 'center', block: 'nearest' }));

  function choose(key) {
    group = key;
    for (const button of filter.children) button.setAttribute('aria-pressed', String(button.dataset.filter === group));
  }

  function pick(name) {
    dialog.close();
    onPick(name);
  }

  shelves.addEventListener('click', ({ target }) => {
    const name = target.closest('.plate')?.dataset.diagram;
    if (name) pick(name);
  });
  search.addEventListener('input', () => {
    // A name is looked for everywhere.
    if (search.value.trim()) choose('all');
    refresh();
    dialog.scrollTop = 0;
  });
  search.addEventListener('keydown', (event) => {
    // Safari ends the composition of a word before it reports the key that did it.
    if (event.isComposing || event.keyCode === 229) return;
    const [first] = plates();
    if (event.key === 'Enter' && search.value.trim() && first) pick(first.dataset.diagram);
    else if (event.key === 'ArrowDown' && first) first.focus();
    else return;
    event.preventDefault();
  });

  // The arrow keys go to the neighbors as they are seen, also from shelf to shelf.
  shelves.addEventListener('keydown', (event) => {
    const here = event.target.closest('.plate');
    if (!here || !event.key.startsWith('Arrow')) return;
    const all = plates(), index = all.indexOf(here);
    let next;
    if (event.key === 'ArrowLeft') next = all[index - 1];
    else if (event.key === 'ArrowRight') next = all[index + 1];
    else {
      const down = event.key === 'ArrowDown', { left, top } = here.getBoundingClientRect();
      const row = all.map((button) => ({ button, box: button.getBoundingClientRect() }))
        .filter(({ box }) => down ? box.top > top + 4 : box.top < top - 4);
      const line = row.length && (down ? row[0] : row.at(-1)).box.top;
      next = row.filter(({ box }) => Math.abs(box.top - line) < 4)
        .sort((a, b) => Math.abs(a.box.left - left) - Math.abs(b.box.left - left))[0]?.button;
      if (!next && !down) next = search;
    }
    event.preventDefault();
    next?.focus();
    next?.scrollIntoView({ block: 'nearest' });
  });

  return {
    open() {
      search.value = '';
      choose('all');
      fill();
      refresh();
      dialog.showModal();
      // What gets the focus must not end up behind the header.
      dialog.style.setProperty('--header', `${dialog.querySelector('header').offsetHeight}px`);
      const present = shelves.querySelector(`.shelf:not([data-group="recent"]) [data-diagram="${selected}"]`);
      present?.scrollIntoView({ block: 'center' });
      // A phone would open its keyboard for the search.
      if (matchMedia('(hover: hover)').matches) search.focus({ preventScroll: true });
      else present?.focus({ preventScroll: true });
    },
    // Marks the exhibit on show and puts it first among those seen last.
    show(name) {
      for (const button of shelves.querySelectorAll('.plate')) button.setAttribute('aria-pressed', String(button.dataset.diagram === name));
      selected = name;
      recent = rememberRecent(recent, name);
      writePreference(recentKey, recent);
    },
  };
}
