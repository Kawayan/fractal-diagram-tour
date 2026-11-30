import { createCanvasRenderer } from './canvas-renderer.js';
import { createClassicRenderer, diagrams, worldSpan } from './classic-renderer.js';

const stage = document.querySelector('#stage');
let canvas = document.querySelector('#view');
const classicCanvas = document.querySelector('#classic-view');
const diagramPicker = document.querySelector('#diagram');
const message = document.querySelector('#message');
const zoomReadout = document.querySelector('#zoom');
const buttons = [...document.querySelectorAll('button')];

const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  uniform vec2 uAspect;
  uniform float uPhase;
  uniform vec2 uOffsets[11];
  uniform int uPalette;

  // Each layer is a periodic grid of folded triangular motifs.
  vec2 motif(vec2 point) {
    vec2 tile = abs(fract(point + 0.5) - 0.5);
    vec2 fold = vec2(tile.x + tile.y, abs(tile.x - tile.y));
    float petal = abs(fold.x - 0.36) + 0.65 * fold.y;
    float petalLight = exp(-25.0 * abs(petal - 0.138));
    float ring = exp(-38.0 * abs(length(tile) - 0.285));
    float veins = 0.5 + 0.5 * cos(30.0 * (fold.x - 0.5 * fold.y));
    return vec2(0.66 * petalLight + 0.23 * ring + 0.11 * veins, smoothstep(0.31, 0.78, fold.x));
  }

  vec3 paint(float hue, float light) {
    vec3 dark = vec3(0.065, 0.045, 0.18);
    vec3 a = vec3(0.39, 0.20, 0.93);
    vec3 b = vec3(0.97, 0.30, 0.66);
    vec3 c = vec3(0.30, 0.93, 0.94);
    if (uPalette == 1) {
      dark = vec3(0.15, 0.045, 0.14);
      a = vec3(0.65, 0.17, 0.52);
      b = vec3(1.00, 0.31, 0.30);
      c = vec3(1.00, 0.79, 0.37);
    } else if (uPalette == 2) {
      dark = vec3(0.025, 0.085, 0.20);
      a = vec3(0.17, 0.34, 0.94);
      b = vec3(0.12, 0.82, 0.77);
      c = vec3(0.76, 1.00, 0.60);
    }
    vec3 color = mix(mix(a, b, smoothstep(0.12, 0.55, hue)), c, smoothstep(0.53, 0.9, hue));
    return mix(dark, color, smoothstep(0.04, 0.69, light));
  }

  void main() {
    vec2 screen = (vUv - 0.5) * uAspect;
    vec2 view = screen * exp2(-uPhase);
    vec2 field = vec2(0.0);
    float total = 0.0;
    for (int i = 0; i < 11; i++) {
      float octave = float(i - 5);
      float distanceFromView = abs(octave - uPhase);
      float weight = 1.0 - smoothstep(0.0, 4.0, distanceFromView);
      if (weight > 0.0) {
        vec2 layer = motif(uOffsets[i] + view * exp2(octave));
        field += vec2(pow(layer.x, 1.35), layer.y) * weight;
        total += weight;
      }
    }
    field /= total;
    float hue = 0.5 + 0.5 * sin(20.0 * field.y + 8.0 * field.x);
    vec3 color = paint(hue, 1.45 * field.x + 0.05);
    float highlights = smoothstep(0.22, 0.53, field.x);
    color = mix(color, vec3(0.92, 0.95, 1.0), 0.55 * highlights);
    color *= 1.02 - 0.32 * smoothstep(0.16, 0.70, length(vUv - 0.5));
    gl_FragColor = vec4(color, 1.0);
  }
`;

async function createWebGLRenderer(canvas) {
  const three = await import('./vendor/three.module.min.js');
  const context = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!context) throw new Error('WebGL 2 unavailable');
  const renderer = new three.WebGLRenderer({ canvas, context });
  const scene = new three.Scene();
  const camera = new three.Camera();
  const uniforms = {
    uAspect: { value: new three.Vector2(1, 1) },
    uPhase: { value: 0 },
    uOffsets: { value: Array.from({ length: 11 }, () => new three.Vector2()) },
    uPalette: { value: 0 },
  };
  const material = new three.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
  const plane = new three.Mesh(new three.PlaneGeometry(2, 2), material);
  plane.frustumCulled = false;
  scene.add(plane);

  let shaderError;
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    shaderError = new Error([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].join('\n'));
  };
  try {
    renderer.setSize(1, 1, false);
    renderer.render(scene, camera);
    if (shaderError) throw shaderError;
    if (context.isContextLost()) throw new Error('WebGL context lost during startup');
  } catch (error) {
    renderer.dispose();
    throw error;
  }

  return {
    resize(width, height) {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.8, Math.sqrt(1400000 / (width * height)));
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
    },
    draw(aspect, phase, offsets, palette) {
      uniforms.uAspect.value.set(aspect, 1);
      uniforms.uPhase.value = phase;
      uniforms.uPalette.value = palette;
      for (let i = 0; i < offsets.length; i++) uniforms.uOffsets.value[i].set(offsets[i].x, offsets[i].y);
      renderer.render(scene, camera);
      if (shaderError) throw shaderError;
    },
  };
}

async function start() {
  // Keep the interactive canvas free for Canvas 2D if WebGL initialization fails.
  const gpuCanvas = canvas.cloneNode();
  let renderer;
  try {
    renderer = await createWebGLRenderer(gpuCanvas);
    canvas.replaceWith(gpuCanvas);
    canvas = gpuCanvas;
  } catch (error) {
    console.warn('Using Canvas 2D after WebGL initialization failed.', error);
    renderer = createCanvasRenderer(canvas);
  }

  // Store the center in fixed point relative to the current power of two.
  // The GPU receives only offsets modulo each layer's tile width.
  const unit = 2n ** 44n;
  const asFixed = (value) => BigInt(Math.round(value * Number(unit)));
  const initialX = asFixed(0.17);
  const initialY = asFixed(-0.11);
  let x = initialX;
  let y = initialY;
  let level = 0n;
  let phase = 0;
  let width = 1;
  let height = 1;
  let frame = 0;
  let lastTime = 0;
  let automatic = false;
  let contextLost = false;
  let palette = 0;
  let diagram = 'bloom';
  let classicRenderer;
  let classicView;
  let autoAnchor = [0, 0];
  const offsets = Array.from({ length: 11 }, () => ({ x: 0, y: 0 }));

  const offset = (coordinate, period) => Number((coordinate % period + period) % period) / Number(period);

  function draw(now) {
    frame = 0;
    if (contextLost) return;
    if (automatic && lastTime) zoomAt(Math.min(50, now - lastTime) * 0.001, ...autoAnchor);
    lastTime = automatic ? now : 0;
    if (diagram === 'bloom') {
      for (let index = 0; index < offsets.length; index++) {
        const period = unit << BigInt(5 - index);
        offsets[index].x = offset(x, period);
        offsets[index].y = offset(y, period);
      }
      renderer.draw(width / height, phase, offsets, palette);
    } else {
      classicRenderer.draw(diagram, { ...classicView, automatic }, palette);
    }
    const multiplier = 2 ** phase;
    zoomReadout.textContent = level > -10n && level < 10n
      ? `${(multiplier * 2 ** Number(level)).toLocaleString('ja-JP', { maximumSignificantDigits: 4 })}×`
      : `${phase === 0 ? '' : `${multiplier.toFixed(3)} × `}2^${level}`;
    if (diagram !== 'bloom') {
      zoomReadout.textContent = `${(2 ** classicView.zoom).toLocaleString('ja-JP', { maximumSignificantDigits: 4 })}×`;
    }
    if (automatic) requestDraw();
  }

  function requestDraw() {
    if (!frame && !contextLost) frame = requestAnimationFrame(draw);
  }

  function resize() {
    width = Math.max(1, stage.clientWidth);
    height = Math.max(1, stage.clientHeight);
    if (diagram === 'bloom') renderer.resize(width, height);
    else classicRenderer.resize(width, height);
    requestDraw();
  }

  function screenPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return [(clientX - rect.left - width / 2) / height, (rect.top + height / 2 - clientY) / height];
  }

  function moveBy(screenX, screenY) {
    if (diagram !== 'bloom') {
      const scale = worldSpan(diagram, width / height) * 2 ** -classicView.zoom;
      classicView.x += screenX * scale;
      classicView.y += screenY * scale;
      requestDraw();
      return;
    }
    const scale = 2 ** -phase;
    x += asFixed(screenX * scale);
    y += asFixed(screenY * scale);
    requestDraw();
  }

  function zoomAt(delta, screenX, screenY) {
    if (diagram !== 'bloom') {
      const zoom = Math.max(-4, Math.min(diagrams[diagram].max, classicView.zoom + delta));
      const shift = worldSpan(diagram, width / height) * (2 ** -classicView.zoom - 2 ** -zoom);
      classicView.x += screenX * shift;
      classicView.y += screenY * shift;
      classicView.zoom = zoom;
      if (automatic && zoom === diagrams[diagram].max) setAuto(false);
      requestDraw();
      return;
    }
    const shift = 2 ** -phase - 2 ** -(phase + delta);
    x += asFixed(screenX * shift);
    y += asFixed(screenY * shift);
    phase += delta;
    const whole = Math.floor(phase);
    x <<= BigInt(whole);
    y <<= BigInt(whole);
    level += BigInt(whole);
    phase -= whole;
    requestDraw();
  }

  const autoButton = document.querySelector('[data-action="auto"]');
  function setAuto(value) {
    automatic = value;
    lastTime = 0;
    autoAnchor = [0, 0];
    if (value && diagram !== 'bloom' && classicView.zoom <= 0) {
      const [focusX, focusY] = diagrams[diagram].focus;
      const scale = worldSpan(diagram, width / height) * 2 ** -classicView.zoom;
      autoAnchor = [(focusX - classicView.x) / scale, (focusY - classicView.y) / scale];
    }
    autoButton.setAttribute('aria-pressed', String(value));
    requestDraw();
  }

  function reset() {
    x = initialX;
    y = initialY;
    level = 0n;
    phase = 0;
    const { x: centerX, y: centerY } = diagrams[diagram];
    classicView = { x: centerX, y: centerY, zoom: 0 };
    setAuto(false);
  }

  function manualZoom(delta, [anchorX, anchorY] = [0, 0]) {
    if (automatic) setAuto(false);
    zoomAt(delta, anchorX, anchorY);
  }

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    if (contextLost) return;
    const unitSize = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
    const delta = Math.max(-1.4, Math.min(1.4, -event.deltaY * unitSize / 380));
    manualZoom(delta, screenPoint(event.clientX, event.clientY));
  }, { passive: false });

  const pointers = new Map();
  function gesture() {
    const [first, second] = pointers.values();
    if (!second) return { x: first.clientX, y: first.clientY, distance: 0 };
    return {
      x: (first.clientX + second.clientX) / 2,
      y: (first.clientY + second.clientY) / 2,
      distance: Math.max(1, Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY)),
    };
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || pointers.size >= 2 || contextLost) return;
    if (automatic) setAuto(false);
    pointers.set(event.pointerId, event);
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!pointers.has(event.pointerId)) return;
    const before = gesture();
    pointers.set(event.pointerId, event);
    const after = gesture();
    moveBy((before.x - after.x) / height, (after.y - before.y) / height);
    if (after.distance) {
      const delta = Math.max(-4, Math.min(4, Math.log2(after.distance / before.distance)));
      zoomAt(delta, ...screenPoint(after.x, after.y));
    }
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (event) => {
      pointers.delete(event.pointerId);
      if (!pointers.size) canvas.classList.remove('dragging');
    });
  }

  canvas.addEventListener('keydown', (event) => {
    if (contextLost) return;
    const direction = { ArrowLeft: [-0.09, 0], ArrowRight: [0.09, 0], ArrowUp: [0, 0.09], ArrowDown: [0, -0.09] }[event.key];
    if (Array.isArray(direction)) {
      if (automatic) setAuto(false);
      moveBy(...direction);
    } else if (event.key === '+' || event.key === '=') manualZoom(0.5);
    else if (event.key === '-') manualZoom(-0.5);
    else if (event.key === '0') reset();
    else return;
    event.preventDefault();
  });

  document.querySelector('[data-action="in"]').onclick = () => manualZoom(0.5);
  document.querySelector('[data-action="out"]').onclick = () => manualZoom(-0.5);
  document.querySelector('[data-action="reset"]').onclick = reset;
  autoButton.onclick = () => setAuto(!automatic);
  diagramPicker.onchange = () => {
    diagram = diagramPicker.value;
    if (diagram !== 'bloom' && !classicRenderer) classicRenderer = createClassicRenderer(classicCanvas);
    classicCanvas.hidden = diagram === 'bloom';
    const { label, english, detail } = diagrams[diagram];
    document.querySelector('#diagram-name').textContent = label;
    document.querySelector('#diagram-english').textContent = english;
    document.querySelector('#diagram-detail').textContent = detail;
    reset();
    resize();
  };

  const paletteButtons = buttons.filter((button) => button.dataset.palette !== undefined);
  for (const selected of paletteButtons) {
    selected.onclick = () => {
      palette = Number(selected.dataset.palette);
      for (const button of paletteButtons) button.setAttribute('aria-pressed', String(button === selected));
      requestDraw();
    };
  }

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    contextLost = true;
    setAuto(false);
    message.textContent = '描画が一時停止しました。復旧を待っています…';
    message.hidden = false;
    for (const button of buttons) button.disabled = true;
    diagramPicker.disabled = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    message.hidden = true;
    for (const button of buttons) button.disabled = false;
    diagramPicker.disabled = false;
    resize();
  });

  new ResizeObserver(resize).observe(stage);
  resize();
  message.hidden = true;
  for (const button of buttons) button.disabled = false;
  diagramPicker.disabled = false;
}

start().catch((error) => {
  message.textContent = 'フラクタルの描画を開始できませんでした。';
  message.hidden = false;
  console.error(error);
});
