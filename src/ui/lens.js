import { initialClassicView } from '../diagrams/diagram-catalog.js';
import { createClassicRenderer } from '../rendering/classic-renderer.js';
import { setText } from './elements.js';

const clearance = 40; // CSS pixels that the window keeps from the pointer
const restTime = 120; // ms without a change until the figure is finished in full

// The small window in a corner of the stage that shows, while a point is picked, the figure
// that would open there: at the pointer of a mouse, which it avoids, otherwise in the middle
// of the stage, where a mark appears. Points are in heights of the stage, to the right and up from its center.
//   find(point)    returns { name, options, palette, text } for a point, or nothing where none is
//   onPick(point)  the window has been pressed
export function setupLens(stage, { find, onPick }) {
  const lens = stage.querySelector('#lens'), canvas = lens.querySelector('canvas'), text = lens.querySelector('span');
  const mark = stage.querySelector('#lens-mark');
  let renderer;
  let pointer; // the point under the mouse
  let shown;
  let restTimer = 0;

  function draw(moving) {
    const { name, options, palette } = shown;
    renderer.draw(name, initialClassicView(name), palette, options, { moving });
  }

  function update() {
    if (!renderer) return;
    const found = find(pointer ?? [0, 0]), last = shown;
    mark.hidden = Boolean(pointer);
    lens.disabled = !found;
    setText(text, found?.text ?? '描ける範囲の外です');
    if (!found || found.text + found.palette === last?.text + last?.palette) return;
    shown = found;
    clearTimeout(restTimer);
    restTimer = setTimeout(draw, restTime, false);
    draw(true);
  }

  function open() {
    if (renderer) return;
    lens.hidden = false;
    renderer = createClassicRenderer(canvas, { onError: (error) => console.error(error) });
    renderer.resize(canvas.clientWidth, canvas.clientHeight);
    update();
  }

  function close() {
    if (!renderer) return;
    clearTimeout(restTimer);
    renderer.dispose();
    renderer = shown = pointer = undefined;
    canvas.width = canvas.height = 0;
    lens.hidden = mark.hidden = true;
  }

  stage.addEventListener('pointermove', ({ clientX, clientY, pointerType }) => {
    if (!renderer || pointerType !== 'mouse') return;
    const { left, top, width, height } = stage.getBoundingClientRect();
    pointer = [(clientX - left - width / 2) / height, (top + height / 2 - clientY) / height];
    const box = lens.getBoundingClientRect();
    if (clientX > box.left - clearance && clientX < box.right + clearance && clientY < box.bottom + clearance) {
      lens.classList.toggle('right', clientX - left < width / 2);
    }
    update();
  });
  lens.addEventListener('click', () => onPick(pointer ?? [0, 0]));

  return {
    open,
    close,
    // Looks again at what is under the pointer, after the view has moved.
    update,
    // Goes back to the middle of the stage, for the keyboard.
    center() {
      if (!pointer) return;
      pointer = undefined;
      update();
    },
    get point() { return pointer ?? [0, 0]; },
  };
}
