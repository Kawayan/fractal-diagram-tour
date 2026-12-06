import { diagrams, initialClassicView, initialExhibitOptions, patternIndex, worldSpan } from '../diagrams/diagram-catalog.js';
import { createCanvasRenderer } from '../rendering/canvas-renderer.js';
import { createClassicRenderer } from '../rendering/classic-renderer.js';
import { palettes } from '../rendering/palettes.js';
import { createRasterRenderer } from '../rendering/raster/raster-renderer.js';
import { initialPatternView, patternOffsets } from '../view/pattern-view.js';
import { matchesQuery, rememberRecent } from './diagram-search.js';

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
    const renderer = createRasterRenderer((_, image) => {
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

const recentKey = 'fractal-explorer:recent';

// Storage can be unavailable, for example for a file opened from disk in some browsers.
function loadRecent() {
  try {
    const names = JSON.parse(localStorage.getItem(recentKey) ?? '[]');
    return Array.isArray(names) ? names.filter((name) => Object.hasOwn(diagrams, name)) : [];
  } catch {
    return [];
  }
}

function saveRecent(names) {
  try {
    localStorage.setItem(recentKey, JSON.stringify(names));
  } catch {
    // The list then lasts until the page is closed.
  }
}

// Fills the picker with one button per exhibit. The thumbnails are drawn when the picker
// first opens. onPick receives the name of a clicked exhibit. Returns the buttons and
// remember(name), which puts an exhibit first among the recently viewed ones.
export function setupDiagramPicker(picker, filter, selected, onPick) {
  const list = picker.querySelector('.diagram-list');
  const search = picker.querySelector('#diagram-search');
  const empty = picker.querySelector('#diagram-empty');
  let recent = loadRecent();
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
      remember(name);
      onPick(name);
    };
    list.append(button);
    return button;
  });

  function showMatches() {
    const group = filter.value;
    let shown = 0;
    for (const button of buttons) {
      const name = button.dataset.diagram;
      const order = recent.indexOf(name);
      const inGroup = group === 'all' || (group === 'recent' ? order >= 0 : diagrams[name].group === group);
      button.hidden = !inGroup || !matchesQuery(diagrams[name], search.value);
      // The recently viewed exhibits are listed newest first.
      button.style.order = group === 'recent' ? String(order) : '';
      if (!button.hidden) shown++;
    }
    empty.textContent = shown ? '' : group === 'recent' && !recent.length
      ? 'まだ図形を選んでいません。' : '該当する図形はありません。';
  }

  function remember(name) {
    recent = rememberRecent(recent, name);
    saveRecent(recent);
    showMatches();
  }

  filter.onchange = () => {
    showMatches();
    list.scrollTop = 0;
  };
  search.oninput = () => {
    showMatches();
    list.scrollTop = 0;
  };
  // Enter opens the only remaining exhibit.
  search.onkeydown = (event) => {
    if (event.key !== 'Enter') return;
    const shown = buttons.filter((button) => !button.hidden);
    if (shown.length === 1 && !shown[0].disabled) {
      event.preventDefault();
      shown[0].click();
    }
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

  return { buttons, remember };
}
