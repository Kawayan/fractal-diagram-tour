import { diagrams, initialClassicView, initialExhibitOptions, patternIndex, worldSpan } from '../diagrams/diagram-catalog.js';
import { createCanvasRenderer } from '../rendering/canvas-renderer.js';
import { createClassicRenderer } from '../rendering/classic-renderer.js';
import { palettes } from '../rendering/palettes.js';
import { createMandelbrotRenderer } from '../rendering/raster/raster-renderer.js';
import { initialPatternView, patternOffsets } from '../view/pattern-view.js';

const thumbnailWidth = 128;
const thumbnailHeight = 72;

function drawThumbnail(thumbnail, name) {
  const width = thumbnailWidth;
  const height = thumbnailHeight;
  const view = initialClassicView(name);
  if (diagrams[name].pattern !== undefined) {
    const renderer = createCanvasRenderer(thumbnail);
    renderer.resize(width, height);
    renderer.draw(width / height, 0, patternOffsets(initialPatternView()), 0, patternIndex(name, initialExhibitOptions(name)));
  } else if (diagrams[name].raster) {
    thumbnail.width = width;
    thumbnail.height = height;
    // Raster thumbnails arrive from the worker later; mark them until then.
    thumbnail.classList.add('drawing');
    const renderer = createMandelbrotRenderer((_, image) => {
      thumbnail.getContext('2d').putImageData(image, 0, 0);
      thumbnail.classList.remove('drawing');
      renderer.dispose();
    }, (error) => {
      thumbnail.classList.remove('drawing');
      renderer.dispose();
      console.warn('Fractal thumbnail could not be drawn.', error);
    });
    const options = initialExhibitOptions(name);
    if (name === 'dla') options.particles = 450;
    renderer.draw({ name, options, preview: name !== 'mandelbrot', thumbnail: true,
      view, width, height, scale: worldSpan(name, width / height),
      palette: palettes[0][diagrams[name].rasterPalette ?? 'escape'] });
  } else if (diagrams[name].solid) {
    const renderer = createClassicRenderer(thumbnail, console.warn);
    try {
      renderer.resize(width, height);
      renderer.draw(name, view, 0, true);
    } catch {
      // Keep the labeled tile available so selection can explain the WebGL requirement.
    } finally {
      renderer.dispose();
    }
  } else {
    const renderer = createClassicRenderer(thumbnail, console.warn);
    renderer.resize(width, height);
    renderer.draw(name, view, 0);
  }
}

// Fills the picker with one button per exhibit and returns the buttons. The thumbnails
// are drawn when the picker first opens. onPick receives the name of a clicked exhibit.
export function setupDiagramPicker(picker, filter, selected, onPick) {
  const list = picker.querySelector('.diagram-list');
  const buttons = Object.entries(diagrams).map(([name, { label }]) => {
    const button = document.createElement('button');
    const thumbnail = document.createElement('canvas');
    const title = document.createElement('span');
    title.textContent = label;
    thumbnail.setAttribute('aria-hidden', 'true');
    button.type = 'button';
    button.dataset.diagram = name;
    button.disabled = true;
    button.setAttribute('aria-pressed', String(name === selected));
    button.append(thumbnail, title);
    button.onclick = () => {
      picker.open = false;
      picker.querySelector('summary').focus();
      onPick(name);
    };
    list.append(button);
    return button;
  });

  filter.onchange = () => {
    const group = filter.value;
    for (const button of buttons) button.hidden = group !== 'all' && diagrams[button.dataset.diagram].group !== group;
    list.scrollTop = 0;
  };

  let thumbnailsDrawn = false;
  function drawThumbnails() {
    if (thumbnailsDrawn || !picker.open) return;
    thumbnailsDrawn = true;
    picker.removeEventListener('toggle', drawThumbnails);
    for (const button of buttons) drawThumbnail(button.querySelector('canvas'), button.dataset.diagram);
  }
  picker.addEventListener('toggle', drawThumbnails);
  requestAnimationFrame(drawThumbnails);

  return buttons;
}
