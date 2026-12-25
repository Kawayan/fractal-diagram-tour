import { diagrams } from '../diagrams/diagram-catalog.js';
import { el, icon, setIcon } from './elements.js';
import { magnification } from './magnitude.js';

// The highlights of an exhibit. A click travels there; another click on the way pauses.
export function setupSightList(list, onVisit) {
  let buttons = [];
  let shown = {};

  return {
    select(name) {
      shown = {};
      buttons = diagrams[name].highlights.map(({ label, zoom }, index) => el('button', {
        type: 'button', 'data-highlight': index, 'aria-pressed': 'false', onclick: () => onVisit(index),
      }, el('span', {}, label), el('small', {}, diagrams[name].solid && zoom <= 1 ? '' : magnification(zoom, diagrams[name].startZoom))));
      list.replaceChildren(...buttons.map((button) => el('li', {}, button)));
    },
    // Shows the way to a highlight: its index, the share that is done, and whether it rests.
    update(index, share, paused) {
      if (index !== shown.index || paused !== shown.paused) {
        for (const [place, button] of buttons.entries()) {
          const here = place === index;
          button.setAttribute('aria-pressed', String(here));
          if (!here) button.style.removeProperty('--way');
          button.querySelector('svg')?.remove();
          if (here) {
            const svg = icon('pause');
            setIcon(svg, paused ? 'play' : 'pause');
            button.append(svg);
          }
        }
        shown = { index, paused };
      }
      if (index !== undefined) buttons[index]?.style.setProperty('--way', share.toFixed(3));
    },
  };
}
