import { createCanvasRenderer } from './rendering/canvas-renderer.js';
import { createClassicRenderer } from './rendering/classic-renderer.js';
import { classicMinLevel, diagrams, initialExhibitOptions, worldSpan } from './diagrams/diagram-catalog.js';
import { fromViewFixed, toViewFixed, viewUnit } from './view/classic-view.js';
import { palettes, patternHighlight } from './rendering/palettes.js';
import { createMandelbrotRenderer } from './rendering/raster/raster-renderer.js';
import { decodeSharedView, encodeSharedView } from './view/shared-view.js';
import { dlaComparing, dlaPanels } from './view/dla-layout.js';
import { setupRecording } from './ui/recording.js';
import { setupExhibitControls } from './ui/exhibit-controls.js';
import { planTour, smoothMotion } from './view/camera-motion.js';
import { kleinianScale, kleinianSliceChoice } from './diagrams/kleinian.js';
import { insideMaskitSlice, maskitCenter } from './diagrams/maskit.js';
import { turingPattern, turingTile } from './diagrams/turing.js';

const stage = document.querySelector('#stage');
let canvas = document.querySelector('#view');
let classicCanvas = document.querySelector('#classic-view');
const diagramPicker = document.querySelector('#diagram-picker');
const panelToggle = document.querySelector('.panel-toggle');
const message = document.querySelector('#message');
const messageText = document.querySelector('#message-text');
const retryButton = document.querySelector('[data-action="retry"]');
const zoomReadout = document.querySelector('#zoom');
const autoSpeedInput = document.querySelector('#auto-speed');
const autoSpeedReadout = document.querySelector('#auto-speed-value');
const highlightButtons = [...document.querySelectorAll('[data-highlight]')];
const tourButton = document.querySelector('[data-action="tour"]');
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
// Touch-only devices have no wheel, so the hint mentions only the gestures they can use.
if (window.matchMedia?.('(hover: none) and (pointer: coarse)').matches) {
  document.querySelector('#instructions').textContent = 'ピンチでズーム、ドラッグで移動';
}
const fullscreenButton = document.querySelector('[data-action="fullscreen"]');
const recordButton = document.querySelector('[data-action="record"]');
const exhibitPanel = document.querySelector('#exhibit-controls');
const buttons = [...document.querySelectorAll('button[disabled]')]
  .filter((button) => button !== recordButton && !exhibitPanel.contains(button));

// A pattern exhibit with a kind option draws the tile that many places after its own.
const patternIndex = (name, options) => diagrams[name].pattern + (options?.kind ?? 0);

const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  uniform vec2 uAspect;
  uniform float uPhase;
  uniform vec2 uOffsets[11];
  uniform vec3 uColors[4];
  uniform vec3 uHighlight;
  uniform int uPattern;
  uniform sampler2D uTuring;

  // Match these tiles to the Canvas 2D sampler.
  vec2 seigaiha(vec2 point) {
    vec2 tile = fract(point);
    for (int i = 0; i < 3; i++) {
      float line = ceil((tile.y - 0.5) / 0.25) + float(i);
      if (line > floor(tile.y / 0.25)) break;
      float shift = abs(mod(line, 2.0)) * 0.5;
      vec2 center = vec2(floor(tile.x - shift + 0.5) + shift, line * 0.25);
      float reach = length(tile - center);
      if (reach >= 0.5) continue;
      float band = 8.0 * reach;
      float arc = exp(-12.0 * abs(band - floor(band + 0.5)));
      float edge = exp(-60.0 * (0.5 - reach));
      return vec2(0.62 * arc + 0.3 * edge + 0.2 * (1.0 - 2.0 * reach), 0.25 * abs(mod(line, 2.0)) + 1.2 * reach);
    }
    return vec2(0.0);
  }

  vec2 motif(vec2 point) {
    if (uPattern == 5) return seigaiha(point);
    vec2 tile = abs(fract(point + 0.5) - 0.5);
    if (uPattern >= 6) return texture2D(uTuring, tile * 2.0).rg;
    vec2 fold = vec2(tile.x + tile.y, abs(tile.x - tile.y));
    float radius = length(tile);
    if (uPattern == 1) {
      float angle = atan(tile.y, max(tile.x, 0.00001));
      float star = 0.235 + 0.105 * cos(8.0 * angle);
      float petals = exp(-37.0 * abs(radius - star));
      float rim = exp(-54.0 * abs(radius - 0.39));
      float core = exp(-180.0 * radius * radius);
      return vec2(0.68 * petals + 0.22 * rim + 0.38 * core, smoothstep(0.07, 0.45, radius));
    }
    if (uPattern == 2) {
      float square = max(tile.x, tile.y);
      float inner = min(tile.x, tile.y);
      float corridors = exp(-60.0 * min(abs(square - 0.16), abs(square - 0.36)));
      float diagonal = exp(-48.0 * fold.y) * smoothstep(0.16, 0.41, square);
      float cross = exp(-52.0 * inner) * (1.0 - smoothstep(0.14, 0.31, square));
      return vec2(0.72 * corridors + 0.39 * diagonal + 0.34 * cross, smoothstep(0.03, 0.49, square));
    }
    if (uPattern == 4) {
      float lattice = min(radius, min(length(vec2(1.0 - tile.x, tile.y)), length(vec2(tile.x, 1.0 - tile.y))));
      float centered = min(length(0.5 - tile), min(length(vec2(0.5 - tile.x, 0.5 + tile.y)), length(vec2(0.5 + tile.x, 0.5 - tile.y))));
      float outline = exp(-70.0 * min(abs(lattice - 0.5), abs(centered - 0.5)));
      float lens = (1.0 - smoothstep(0.47, 0.5, lattice)) * (1.0 - smoothstep(0.47, 0.5, centered));
      float petal = lens * min(1.0, 40.0 * (0.5 - lattice) * (0.5 - centered));
      float middle = min(radius, length(0.5 - tile));
      float core = exp(-300.0 * middle * middle);
      float ring = exp(-60.0 * abs(middle - 0.17));
      return vec2(0.78 * outline + 0.5 * petal + 0.32 * core + 0.12 * ring, mix(smoothstep(0.05, 0.45, middle), 0.95, lens));
    }
    if (uPattern == 3) {
      float other = length(vec2(0.5) - tile);
      float wave = 0.5 + 0.25 * (cos(32.0 * radius) + cos(32.0 * other));
      float interference = 0.5 + 0.5 * cos(20.0 * (radius - other));
      return vec2(0.10 + 0.80 * wave * wave, interference);
    }
    float petal = abs(fold.x - 0.36) + 0.65 * fold.y;
    float petalLight = exp(-25.0 * abs(petal - 0.138));
    float ring = exp(-38.0 * abs(radius - 0.285));
    float veins = 0.5 + 0.5 * cos(30.0 * (fold.x - 0.5 * fold.y));
    return vec2(0.66 * petalLight + 0.23 * ring + 0.11 * veins, smoothstep(0.31, 0.78, fold.x));
  }

  vec3 paint(float hue, float light) {
    vec3 color = mix(mix(uColors[1], uColors[2], smoothstep(0.12, 0.55, hue)), uColors[3], smoothstep(0.53, 0.9, hue));
    return mix(uColors[0], color, smoothstep(0.04, 0.69, light));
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
    color = mix(color, uHighlight, 0.55 * highlights);
    color *= 1.02 - 0.32 * smoothstep(0.16, 0.70, length(vUv - 0.5));
    gl_FragColor = vec4(color, 1.0);
  }
`;

async function createWebGLRenderer(canvas) {
  const three = await import('../vendor/three.module.min.js');
  const context = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!context) throw new Error('WebGL 2 unavailable');
  const renderer = new three.WebGLRenderer({ canvas, context });
  const scene = new three.Scene();
  const camera = new three.Camera();
  const uniforms = {
    uAspect: { value: new three.Vector2(1, 1) },
    uPhase: { value: 0 },
    uOffsets: { value: Array.from({ length: 11 }, () => new three.Vector2()) },
    uColors: { value: palettes[0].pattern.map((color) => new three.Vector3(...color)) },
    uHighlight: { value: new three.Vector3(...patternHighlight) },
    uPattern: { value: 0 },
    uTuring: { value: null },
  };
  // Reaction–diffusion tiles go to the shader as textures: light in red, hue in green.
  const turingTextures = new Map();
  function turingTexture(kind) {
    let texture = turingTextures.get(kind);
    if (!texture) {
      const { size, light, hue } = turingTile(kind);
      const data = new Uint8Array(4 * size * size);
      for (let index = 0; index < light.length; index++) {
        data[4 * index] = Math.round(255 * light[index]);
        data[4 * index + 1] = Math.round(255 * hue[index]);
        data[4 * index + 3] = 255;
      }
      texture = new three.DataTexture(data, size, size, three.RGBAFormat);
      texture.magFilter = texture.minFilter = three.LinearFilter;
      texture.needsUpdate = true;
      turingTextures.set(kind, texture);
    }
    return texture;
  }
  uniforms.uTuring.value = new three.DataTexture(new Uint8Array(4), 1, 1, three.RGBAFormat);
  uniforms.uTuring.value.needsUpdate = true;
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
    plane.geometry.dispose();
    material.dispose();
    renderer.dispose();
    throw error;
  }

  let appliedPalette = 0;
  return {
    resize(width, height) {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.8, Math.sqrt(1400000 / (width * height)));
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
    },
    draw(aspect, phase, offsets, palette, pattern) {
      uniforms.uAspect.value.set(aspect, 1);
      uniforms.uPhase.value = phase;
      if (palette !== appliedPalette) {
        const { pattern: colors, highlight = patternHighlight } = palettes[palette];
        uniforms.uColors.value.forEach((color, index) => color.fromArray(colors[index]));
        uniforms.uHighlight.value.fromArray(highlight);
        appliedPalette = palette;
      }
      uniforms.uPattern.value = pattern;
      if (pattern >= turingPattern) uniforms.uTuring.value = turingTexture(pattern - turingPattern);
      for (let i = 0; i < offsets.length; i++) uniforms.uOffsets.value[i].set(offsets[i].x, offsets[i].y);
      renderer.render(scene, camera);
      if (shaderError) throw shaderError;
    },
    dispose() {
      plane.geometry.dispose();
      material.dispose();
      for (const texture of turingTextures.values()) texture.dispose();
      renderer.dispose();
    },
  };
}

function setupFullscreen() {
  const root = document.documentElement;
  const expanded = () => root.classList.contains('explorer-fullscreen');
  const native = () => document.fullscreenElement === stage;
  let pending = false;
  let previousScrollY = 0;

  function updateButton() {
    fullscreenButton.textContent = native() || expanded() ? '全画面を終了' : '全画面';
  }

  function setExpanded(value) {
    if (value) previousScrollY = window.scrollY;
    root.classList.toggle('explorer-fullscreen', value);
    if (!value) window.scrollTo(0, previousScrollY);
    updateButton();
    fullscreenButton.focus({ preventScroll: true });
  }

  fullscreenButton.onclick = async () => {
    if (pending) return;
    pending = true;
    try {
      if (native()) {
        await document.exitFullscreen();
      } else if (expanded()) {
        setExpanded(false);
      } else if (stage.requestFullscreen) {
        try {
          await stage.requestFullscreen();
        } catch {
          setExpanded(true);
        }
      } else {
        setExpanded(true);
      }
    } finally {
      pending = false;
    }
  };

  document.addEventListener('fullscreenchange', updateButton);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !expanded()) return;
    event.preventDefault();
    setExpanded(false);
  });
}

async function start() {
  let renderer;
  let useWebGL = true;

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
  let unavailable = true;
  let palette = 0;
  let diagram = 'bloom';
  const isPattern = () => diagrams[diagram].pattern !== undefined;
  const isRaster = () => Boolean(diagrams[diagram].raster);
  const isSolid = () => Boolean(diagrams[diagram].solid);
  let classicRenderer;
  let classicView;
  let rasterFrameReady = false;
  let rasterRecordingSource;
  let mandelbrotReturn;
  let previewTimer = 0;
  let dragPreview = false;
  let autoFocus;
  let tour;
  let zoomAnimation;
  const pointers = new Map();
  const offsets = Array.from({ length: 11 }, () => ({ x: 0, y: 0 }));
  const recording = setupRecording(
    recordButton, document.querySelector('#recording-download'), document.querySelector('#recording-status'),
    () => ({ width, height }),
    () => {
      if (isPattern()) drawPattern();
      else if (!isRaster()) recording.capture(classicCanvas);
      else if (rasterFrameReady) recording.capture(rasterRecordingSource ?? classicCanvas);
      requestDraw();
    },
    () => diagram === 'dla' && dlaComparing(exhibitControls.options),
  );

  const offset = (coordinate, period) => Number((coordinate % period + period) % period) / Number(period);
  function updateOffsets(centerX, centerY) {
    for (let index = 0; index < offsets.length; index++) {
      const period = unit << BigInt(5 - index);
      offsets[index].x = offset(centerX, period);
      offsets[index].y = offset(centerY, period);
    }
  }

  function initialClassicView(name) {
    const { centerX = 0n, centerY = 0n } = diagrams[name];
    return { x: centerX, y: centerY, level: 0n, phase: 0 };
  }

  function drawPattern() {
    updateOffsets(x, y);
    renderer.draw(width / height, phase, offsets, palette, patternIndex(diagram, exhibitControls.options));
    recording.capture(canvas, requestDraw);
  }

  function draw(now) {
    frame = 0;
    if (unavailable) return;
    try {
      drawView(now);
    } catch (error) {
      showFailure(error);
    }
  }

  function drawView(now) {
    exhibitControls.advancePath(now);
    if (tour && !tour.paused) {
      tour.start ??= now - tour.elapsed;
      tour.elapsed = Math.max(tour.elapsed, Math.min(tour.plan.duration, now - tour.start));
      const view = tour.plan.viewAt(tour.elapsed);
      if (isPattern()) ({ x, y, level, phase } = view);
      else classicView = view;
      if (tour.elapsed >= tour.plan.duration) {
        // This frame draws the arrival view at full resolution.
        tour = undefined;
        updateTourControls();
      }
    }
    if (zoomAnimation) {
      zoomAnimation.start ??= now;
      const progress = Math.min(1, (now - zoomAnimation.start) / 180);
      const applied = smoothMotion(progress) * zoomAnimation.delta;
      const step = applied - zoomAnimation.applied;
      zoomAnimation.applied = applied;
      if (progress === 1) zoomAnimation = undefined;
      if (step) zoomAt(step, 0, 0);
    }
    if (automatic && lastTime) {
      const elapsedSeconds = Math.min(50, now - lastTime) / 1000;
      zoomAt(elapsedSeconds * autoSpeedInput.valueAsNumber, 0, 0);
    }
    lastTime = automatic ? now : 0;
    if (isPattern()) {
      drawPattern();
    } else {
      classicRenderer.draw(diagram, { ...classicView }, palette,
        automatic || Boolean(tour && !tour.paused) || Boolean(previewTimer) || (diagram === 'lorenz' && exhibitControls.pathPlaying),
        dragPreview, exhibitControls.renderOptions);
      if (!isRaster()) recording.capture(classicCanvas);
    }
    const zoomLevel = isPattern() ? level : classicView.level;
    const zoomPhase = isPattern() ? phase : classicView.phase;
    const multiplier = 2 ** zoomPhase;
    const zoomText = zoomLevel > -10n && zoomLevel < 10n
      ? `${(multiplier * 2 ** Number(zoomLevel)).toLocaleString('ja-JP', { maximumSignificantDigits: 4 })}×`
      : `${zoomPhase === 0 ? '' : `${multiplier.toFixed(3)} × `}2^${zoomLevel}`;
    if (zoomReadout.textContent !== zoomText) zoomReadout.textContent = zoomText;
    if (automatic || zoomAnimation || (tour && !tour.paused) || exhibitControls.pathPlaying) requestDraw();
  }

  function requestDraw() {
    if (!frame && !unavailable) frame = requestAnimationFrame(draw);
  }

  function drawInput() {
    cancelAnimationFrame(frame);
    draw(performance.now());
  }

  function resize(force = false) {
    if (unavailable) return;
    const nextWidth = Math.max(1, stage.clientWidth);
    const nextHeight = Math.max(1, stage.clientHeight);
    if (!force && width === nextWidth && height === nextHeight) return;
    if (width !== nextWidth || height !== nextHeight) {
      clearPointers();
      rasterFrameReady = false;
    }
    width = nextWidth;
    height = nextHeight;
    try {
      if (isPattern()) renderer.resize(width, height);
      else classicRenderer.resize(width, height);
    } catch (error) {
      showFailure(error);
      return;
    }
    requestDraw();
  }

  function stopPreview() {
    clearTimeout(previewTimer);
    previewTimer = 0;
    dragPreview = false;
  }

  function previewMotion(dragging = false) {
    if ((!isRaster() && !isSolid() && !['apollonian', 'pythagoras', 'kleinian'].includes(diagram)) || automatic) return;
    stopPreview();
    dragPreview = dragging;
    // Allow time for the next gesture event before requesting the full image.
    previewTimer = setTimeout(() => {
      previewTimer = 0;
      dragPreview = false;
      requestDraw();
    }, diagram === 'lorenz' ? 120 : 64);
  }

  function screenPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (diagram === 'dla' && dlaComparing(exhibitControls.options)) {
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      const panels = dlaPanels(width, height);
      const panel = panels.find(({ x, y, width, height }) =>
        localX >= x && localX < x + width && localY >= y && localY < y + height) ?? panels[1];
      const basis = Math.max(1, Math.min(panel.width, panel.height));
      return [(localX - panel.x - panel.width / 2) / basis, (panel.y + panel.height / 2 - localY) / basis];
    }
    return [(clientX - rect.left - width / 2) / height, (rect.top + height / 2 - clientY) / height];
  }

  async function openJulia([screenX, screenY]) {
    const camera = { ...classicView };
    const scale = worldSpan(diagram, width / height) * 2 ** -camera.phase;
    mandelbrotReturn = { camera, palette };
    const options = { x: camera.x + toViewFixed(screenX * scale), y: camera.y + toViewFixed(screenY * scale), level: camera.level };
    await selectDiagram('julia', { camera: initialClassicView('julia'), palette, options });
  }

  // Opens the limit set of the Maskit group at the chosen μ, if μ lies inside the slice.
  async function openLimitSet([screenX, screenY]) {
    const scale = worldSpan(diagram, width / height) * 2 ** -classicView.phase;
    const zoom = 2 ** Number(classicView.level);
    const x = (fromViewFixed(classicView.x) + screenX * scale) / zoom;
    const y = (fromViewFixed(classicView.y) + screenY * scale) / zoom + maskitCenter;
    if (!insideMaskitSlice([x, y])) return false;
    // The slice repeats with period 2 in Re μ, so keep Re μ within (−1, 1].
    const re = x - 2 * Math.round(x / 2);
    const { mx, my } = diagrams.kleinian.options;
    const options = {
      preset: kleinianSliceChoice,
      mx: Math.max(mx.min, Math.min(mx.max, Math.round(re * kleinianScale))),
      my: Math.max(my.min, Math.min(my.max, Math.round(y * kleinianScale))),
    };
    await selectDiagram('kleinian', { camera: initialClassicView('kleinian'), palette, options });
    return true;
  }

  const exhibitControls = setupExhibitControls(exhibitPanel, document.querySelector('#julia-pick-hint'), {
    getCanvas: () => canvas,
    requestDraw,
    invalidateRaster() {
      classicRenderer?.cancel();
      rasterFrameReady = false;
    },
    previewMotion,
    resetView() {
      rasterFrameReady = false;
      reset();
    },
    moveToLandmark: (landmark) => startTour(null, landmark),
    prepareJuliaPicking() {
      takeControl();
      clearPointers();
    },
    openJulia,
    openLimitSet,
    returnToMandelbrot: () => selectDiagram('mandelbrot', mandelbrotReturn),
  });

  function moveBy(screenX, screenY, dragging = false) {
    if (isSolid()) {
      exhibitControls.rotateSolid(screenX, screenY);
      return;
    }
    if (!isPattern()) {
      previewMotion(dragging);
      let scale = worldSpan(diagram, width / height) * 2 ** -classicView.phase;
      if (diagram === 'dla' && dlaComparing(exhibitControls.options)) {
        const [panel] = dlaPanels(width, height);
        scale *= height / Math.max(1, Math.min(panel.width, panel.height));
      }
      classicView.x += toViewFixed(screenX * scale);
      classicView.y += toViewFixed(screenY * scale / diagrams[diagram].yScale);
      if (dragPreview && isRaster()) {
        // Start the worker while handling the drag. Its queue already coalesces busy frames.
        drawInput();
      } else {
        requestDraw();
      }
      return;
    }
    const scale = 2 ** -phase;
    x += asFixed(screenX * scale);
    y += asFixed(screenY * scale);
    requestDraw();
  }

  function zoomAt(delta, screenX, screenY) {
    if (!isPattern()) {
      const view = classicView;
      let next = view.level < 0n
        ? Math.max(Number(classicMinLevel - view.level), view.phase + delta)
        : view.phase + delta;
      const maxLevel = diagrams[diagram].maxLevel;
      if (maxLevel !== undefined) next = Math.min(Number(maxLevel - view.level), next);
      if (automatic && delta > 0 && next <= view.phase) setAuto(false);
      const whole = Math.floor(next);
      const step = BigInt(whole);
      const nextLevel = view.level + step;
      const nextPhase = next - whole;
      if (autoFocus) {
        const [focusX, focusY] = diagrams[diagram].focus;
        view.x = (focusX << nextLevel) - toViewFixed(autoFocus.x * 2 ** -nextPhase);
        view.y = (focusY << nextLevel) - toViewFixed(autoFocus.y * 2 ** -nextPhase);
      } else {
        const shift = worldSpan(diagram, width / height) * (2 ** -view.phase - 2 ** -next);
        view.x = (view.x + toViewFixed(screenX * shift)) << step;
        view.y = (view.y + toViewFixed(screenY * shift / diagrams[diagram].yScale)) << step;
      }
      view.level = nextLevel;
      view.phase = nextPhase;
      previewMotion();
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
    // Only one of the tour, automatic zoom, and manual input moves the camera.
    if (value) takeControl();
    automatic = value;
    lastTime = 0;
    autoFocus = undefined;
    if (value && !isPattern() && (classicView.level < 0n || (classicView.level === 0n && classicView.phase === 0))) {
      const [focusX, focusY] = diagrams[diagram].focus;
      const { x, y, level, phase } = classicView;
      autoFocus = {
        x: fromViewFixed((focusX << level) - x) * 2 ** phase,
        y: fromViewFixed((focusY << level) - y) * 2 ** phase,
      };
    }
    autoButton.setAttribute('aria-pressed', String(value));
    requestDraw();
  }

  function reset() {
    zoomAnimation = undefined;
    stopPreview();
    classicRenderer?.cancel();
    x = initialX;
    y = initialY;
    level = 0n;
    phase = 0;
    classicView = initialClassicView(diagram);
    stopTour();
    setAuto(false);
  }

  function resetCamera() {
    if (isSolid()) exhibitControls.resetSolidOrientation();
    reset();
  }

  function updateTourControls() {
    for (const [index, button] of highlightButtons.entries()) {
      button.textContent = diagrams[diagram].highlights[index][0];
      button.setAttribute('aria-pressed', String(tour?.index === index));
    }
    if (!tour && document.activeElement === tourButton) highlightButtons[0].focus();
    tourButton.hidden = !tour;
    tourButton.textContent = tour?.paused ? '移動を再開' : '一時停止';
  }

  function stopTour() {
    if (!tour) return;
    tour = undefined;
    // Drop an in-flight preview so the stopped view is drawn next.
    classicRenderer?.cancel();
    updateTourControls();
    requestDraw();
  }

  function startTour(index, landmark = diagrams[diagram].highlights[index]) {
    if (unavailable) return;
    takeControl();
    stopPreview();
    clearPointers();
    if (isSolid()) exhibitControls.aimSolidAtHighlight(index);
    const aspect = width / height;
    const pattern = isPattern();
    const span = pattern ? 1 : worldSpan(diagram, aspect);
    const [, targetX, targetY, zoom] = landmark;
    const fixed = pattern ? asFixed : toViewFixed;
    const yAtLandmark = typeof targetY === 'function' ? targetY(exhibitControls.options) : targetY;
    const target = { x: fixed(targetX), y: fixed(yAtLandmark), zoom };
    const view = pattern ? { x, y, level, phase } : classicView;
    const plan = planTour(view, target, span * Math.min(1, aspect), pattern ? unit : viewUnit);
    tour = { plan, index, elapsed: reducedMotion?.matches ? plan.duration : 0, paused: false };
    updateTourControls();
    requestDraw();
  }

  function takeControl() {
    zoomAnimation = undefined;
    if (automatic) setAuto(false);
    stopTour();
  }

  function manualZoom(delta, [anchorX, anchorY] = [0, 0]) {
    takeControl();
    zoomAt(delta, anchorX, anchorY);
  }

  function animateZoom(delta) {
    const remaining = zoomAnimation ? zoomAnimation.delta - zoomAnimation.applied : 0;
    takeControl();
    if (reducedMotion?.matches) zoomAt(delta + remaining, 0, 0);
    else {
      zoomAnimation = { delta: delta + remaining, applied: 0 };
      requestDraw();
    }
  }

  stage.addEventListener('wheel', (event) => {
    if (event.target !== canvas) return;
    event.preventDefault();
    if (unavailable) return;
    const unitSize = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
    const delta = Math.max(-1.4, Math.min(1.4, -event.deltaY * unitSize / 380));
    manualZoom(delta, screenPoint(event.clientX, event.clientY));
    // Start the work here so the new view can reach the next presentation frame.
    if (diagrams[diagram].directCanvasInput || diagram === 'rauzy' || diagram === 'gumowskiMira' || diagram === 'logisticBifurcation' ||
      (diagram === 'dla' && dlaComparing(exhibitControls.options))) drawInput();
  }, { passive: false });

  function clearPointers() {
    for (const id of pointers.keys()) {
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    }
    pointers.clear();
    canvas.classList.remove('dragging');
  }

  function gesture() {
    const [first, second] = pointers.values();
    if (!second) return { x: first.clientX, y: first.clientY, distance: 0 };
    return {
      x: (first.clientX + second.clientX) / 2,
      y: (first.clientY + second.clientY) / 2,
      distance: Math.max(1, Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY)),
    };
  }

  stage.addEventListener('pointerdown', (event) => {
    if (event.target !== canvas || event.button !== 0 || pointers.size >= 2 || unavailable) return;
    if (exhibitControls.pickingJulia) return;
    takeControl();
    pointers.set(event.pointerId, event);
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('dragging');
  });
  stage.addEventListener('click', (event) => {
    if (exhibitControls.pickingJulia && event.target === canvas && !unavailable) {
      exhibitControls.pickJulia(screenPoint(event.clientX, event.clientY));
    }
  });
  stage.addEventListener('pointermove', (event) => {
    if (!pointers.has(event.pointerId)) return;
    const before = gesture();
    pointers.set(event.pointerId, event);
    const after = gesture();
    const vertical = (after.y - before.y) / height;
    const invertVertical = isSolid() && event.pointerType === 'mouse' && !after.distance;
    moveBy((before.x - after.x) / height, invertVertical ? -vertical : vertical, !after.distance);
    if (after.distance) {
      const delta = Math.max(-4, Math.min(4, Math.log2(after.distance / before.distance)));
      zoomAt(delta, ...screenPoint(after.x, after.y));
    }
    // These Canvas drawings are cheap to submit once with the combined pan and pinch.
    if (diagrams[diagram].directCanvasInput) drawInput();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stage.addEventListener(type, (event) => {
      pointers.delete(event.pointerId);
      if (!pointers.size) canvas.classList.remove('dragging');
    });
  }

  stage.addEventListener('keydown', (event) => {
    if (event.target !== canvas || unavailable) return;
    if (exhibitControls.pickingJulia && (event.key === 'Enter' || event.key === 'Escape')) {
      event.preventDefault();
      if (event.key === 'Enter') exhibitControls.pickJulia([0, 0]);
      else exhibitControls.cancelJuliaPicking();
      return;
    }
    const direction = { ArrowLeft: [-0.09, 0], ArrowRight: [0.09, 0], ArrowUp: [0, 0.09], ArrowDown: [0, -0.09] }[event.key];
    if (Array.isArray(direction)) {
      takeControl();
      moveBy(...direction);
    } else if (event.key === '+' || event.key === '=') manualZoom(0.5);
    else if (event.key === '-') manualZoom(-0.5);
    else if (event.key === '0') resetCamera();
    else return;
    event.preventDefault();
  });

  document.querySelector('[data-action="in"]').onclick = () => animateZoom(0.5);
  document.querySelector('[data-action="out"]').onclick = () => animateZoom(-0.5);
  document.querySelector('[data-action="reset"]').onclick = resetCamera;
  autoButton.onclick = () => setAuto(!automatic);
  autoSpeedInput.oninput = () => {
    const speed = autoSpeedInput.value;
    autoSpeedReadout.textContent = `${speed}×`;
    autoSpeedInput.setAttribute('aria-valuetext', `標準速度の${speed}倍`);
  };
  for (const [index, button] of highlightButtons.entries()) button.onclick = () => startTour(index);
  tourButton.onclick = () => {
    if (!tour) return;
    tour.paused = !tour.paused;
    tour.start = undefined;
    if (tour.paused && !isPattern()) classicRenderer.cancel();
    updateTourControls();
    requestDraw();
  };
  async function selectDiagram(name, shared) {
    setControlsEnabled(false);
    if (name !== 'julia') mandelbrotReturn = undefined;
    diagram = name;
    classicCanvas.hidden = isPattern();
    // Let the compositor update these drawings independently of the surrounding UI.
    classicCanvas.style.willChange = diagrams[name].directCanvasInput || name === 'gumowskiMira' || name === 'logisticBifurcation' ? 'transform' : '';
    const { label, english, detail } = diagrams[diagram];
    document.querySelector('#diagram-name').textContent = label;
    document.querySelector('#diagram-english').textContent = english;
    document.querySelector('#diagram-detail').textContent = detail;
    for (const button of diagramButtons) button.setAttribute('aria-pressed', String(button.dataset.diagram === diagram));
    reset();
    rasterFrameReady = false;
    if (shared) {
      setPalette(shared.palette);
      if (isPattern()) ({ x, y, level, phase } = shared.camera);
      else classicView = shared.camera;
    }
    exhibitControls.select(name, shared?.options, Boolean(mandelbrotReturn));
    updateTourControls();
    await prepareView();
    if (['fern', 'flame', 'butterfly', 'dejong', 'clifford', 'gumowskiMira', 'lyapunov', 'rauzy'].includes(diagram)) previewMotion();
    if (!unavailable && !reducedMotion?.matches) {
      const surface = isPattern() ? canvas : classicCanvas;
      surface.animate([{ opacity: 0.65 }, { opacity: 1 }], { duration: 180, easing: 'ease-in-out' });
    }
  }

  const diagramList = diagramPicker.querySelector('.diagram-list');
  const diagramFilter = document.querySelector('#diagram-filter');
  diagramFilter.onchange = () => {
    const group = diagramFilter.value;
    for (const button of diagramButtons) button.hidden = group !== 'all' && diagrams[button.dataset.diagram].group !== group;
    diagramList.scrollTop = 0;
  };
  let thumbnailsDrawn = false;
  const diagramButtons = Object.entries(diagrams).map(([name, { label }]) => {
    const button = document.createElement('button');
    const thumbnail = document.createElement('canvas');
    const title = document.createElement('span');
    title.textContent = label;
    thumbnail.setAttribute('aria-hidden', 'true');
    button.type = 'button';
    button.dataset.diagram = name;
    button.disabled = true;
    button.setAttribute('aria-pressed', String(name === diagram));
    button.append(thumbnail, title);
    button.onclick = () => {
      diagramPicker.open = false;
      diagramPicker.querySelector('summary').focus();
      if (name !== diagram) selectDiagram(name);
    };
    diagramList.append(button);
    return button;
  });

  function drawThumbnails() {
    if (thumbnailsDrawn || !diagramPicker.open) return;
    thumbnailsDrawn = true;
    diagramPicker.removeEventListener('toggle', drawThumbnails);
    const width = 128;
    const height = 72;
    for (const button of diagramButtons) {
      const thumbnail = button.querySelector('canvas');
      const name = button.dataset.diagram;
      const view = initialClassicView(name);
      const pattern = diagrams[name].pattern;
      if (pattern !== undefined) {
        const thumbnailRenderer = createCanvasRenderer(thumbnail);
        thumbnailRenderer.resize(width, height);
        updateOffsets(initialX, initialY);
        thumbnailRenderer.draw(width / height, 0, offsets, 0, patternIndex(name, initialExhibitOptions(name)));
      } else if (diagrams[name].raster) {
        thumbnail.width = width;
        thumbnail.height = height;
        // Raster thumbnails arrive from the worker later; mark them until then.
        thumbnail.classList.add('drawing');
        const thumbnailRenderer = createMandelbrotRenderer((_, image) => {
          thumbnail.getContext('2d').putImageData(image, 0, 0);
          thumbnail.classList.remove('drawing');
          thumbnailRenderer.dispose();
        }, (error) => {
          thumbnail.classList.remove('drawing');
          thumbnailRenderer.dispose();
          console.warn('Fractal thumbnail could not be drawn.', error);
        });
        const options = initialExhibitOptions(name);
        if (name === 'dla') options.particles = 450;
        thumbnailRenderer.draw({ name, options, preview: name !== 'mandelbrot', thumbnail: true,
          view, width, height, scale: worldSpan(name, width / height),
          palette: name === 'rauzy' ? palettes[0].geometry : palettes[0].escape });
      } else if (diagrams[name].solid) {
        const thumbnailRenderer = createClassicRenderer(thumbnail, console.warn);
        try {
          thumbnailRenderer.resize(width, height);
          thumbnailRenderer.draw(name, view, 0, true);
        } catch {
          // Keep the labeled tile available so selection can explain the WebGL requirement.
        } finally {
          thumbnailRenderer.dispose();
        }
      } else {
        const thumbnailRenderer = createClassicRenderer(thumbnail, console.warn);
        thumbnailRenderer.resize(width, height);
        thumbnailRenderer.draw(name, view, 0);
      }
    }
  }

  diagramPicker.addEventListener('toggle', drawThumbnails);
  requestAnimationFrame(drawThumbnails);

  const paletteButtons = buttons.filter((button) => button.dataset.palette !== undefined);
  function setPalette(next) {
    palette = next;
    for (const button of paletteButtons) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.palette) === palette));
    }
    requestDraw();
  }

  for (const selected of paletteButtons) {
    selected.onclick = () => setPalette(Number(selected.dataset.palette));
  }

  const shareButton = document.querySelector('[data-action="share"]');
  const shareLink = document.querySelector('#share-link');
  const shareInput = shareLink.querySelector('input');
  const shareStatus = document.querySelector('#share-status');
  shareButton.onclick = () => {
    const url = location.protocol === 'file:'
      ? new URL('https://kawayan.github.io/fractal-diagram-tour/')
      : new URL(location.href);
    url.hash = encodeSharedView(diagram, palette, isPattern() ? { x, y, level, phase } : classicView, exhibitControls.options);
    if (!decodeSharedView(url.hash, diagrams, palettes.length)) {
      shareStatus.textContent = 'この倍率の構図は共有リンクにできません。';
      return;
    }
    shareInput.value = url.href;
    shareLink.hidden = false;
    shareButton.setAttribute('aria-expanded', 'true');
    shareStatus.textContent = '';
    shareInput.focus();
    shareInput.select();
  };
  document.querySelector('[data-action="copy"]').onclick = async () => {
    try {
      await navigator.clipboard.writeText(shareInput.value);
      shareStatus.textContent = 'リンクをコピーしました。';
    } catch {
      shareInput.focus();
      shareInput.select();
      shareStatus.textContent = '選択したURLを手動でコピーできます。';
    }
  };
  document.querySelector('[data-action="png"]').onclick = () => {
    if (isRaster() && (!rasterFrameReady || (diagram === 'logisticBifurcation' && !classicRenderer.hasNativePixels))) {
      shareStatus.textContent = '描画が表示されたらPNGを保存できます。';
      return;
    }
    if (isPattern()) drawPattern();
    if (diagram === 'lorenz') classicRenderer.draw(diagram, classicView, palette, false, false, exhibitControls.renderOptions);
    const surface = isPattern() ? canvas : classicCanvas;
    surface.toBlob((blob) => {
      if (!blob) {
        shareStatus.textContent = 'PNGを作成できませんでした。';
        return;
      }
      const download = document.createElement('a');
      const url = URL.createObjectURL(blob);
      download.href = url;
      download.download = 'fractal.png';
      download.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      shareStatus.textContent = 'PNGのダウンロードを開始しました。';
    }, 'image/png');
  };

  function setControlsEnabled(enabled) {
    for (const button of [...buttons, ...diagramButtons]) button.disabled = !enabled;
    exhibitControls.setEnabled(enabled);
    autoSpeedInput.disabled = !enabled;
    recording.setReady(enabled);
  }

  function discardClassicRenderer() {
    classicRenderer?.dispose();
    classicRenderer = undefined;
    rasterFrameReady = false;
    rasterRecordingSource = undefined;
    const replacement = classicCanvas.cloneNode();
    classicCanvas.replaceWith(replacement);
    classicCanvas = replacement;
  }

  function showFailure(error) {
    console.error(error);
    unavailable = true;
    exhibitControls.stopAnimations();
    takeControl();
    stopPreview();
    clearPointers();
    if (isPattern()) {
      if (renderer?.dispose) useWebGL = false;
      renderer?.dispose?.();
      renderer = undefined;
    } else {
      discardClassicRenderer();
    }
    setControlsEnabled(false);
    if (isSolid()) {
      for (const button of diagramButtons) button.disabled = false;
      messageText.textContent = diagram === 'lorenz'
        ? `${diagrams[diagram].label}を描画できませんでした。再試行するか、別の図形を選べます。`
        : `${diagrams[diagram].label}を描画できませんでした。WebGL 2を利用できる環境で再試行するか、別の図形を選べます。`;
    } else messageText.textContent = 'フラクタルを描画できませんでした。';
    message.hidden = false;
    retryButton.hidden = false;
  }

  async function prepareView() {
    const focusRetry = document.activeElement === retryButton;
    retryButton.disabled = true;
    try {
      if (isPattern() && !renderer) {
        let nextCanvas = canvas.cloneNode();
        const contextLost = (event) => {
          if (canvas !== event.currentTarget) return;
          useWebGL = false;
          if (isPattern()) showFailure(new Error('Pattern canvas context lost'));
          else {
            renderer?.dispose?.();
            renderer = undefined;
          }
        };
        if (useWebGL) {
          try {
            renderer = await createWebGLRenderer(nextCanvas);
            nextCanvas.addEventListener('webglcontextlost', contextLost);
          } catch (error) {
            console.warn('Using Canvas 2D after WebGL initialization failed.', error);
            nextCanvas = canvas.cloneNode();
          }
        }
        renderer ??= createCanvasRenderer(nextCanvas);
        nextCanvas.addEventListener('contextlost', contextLost);
        canvas.replaceWith(nextCanvas);
        canvas = nextCanvas;
      }
      if (!isPattern() && !classicRenderer) {
        classicRenderer = createClassicRenderer(classicCanvas, showFailure, (source = classicCanvas) => {
          if (!isRaster()) return;
          rasterFrameReady = true;
          rasterRecordingSource = source;
          recording.capture(source);
        }, (measures) => exhibitControls.showDlaMeasure(measures));
        classicCanvas.addEventListener('contextlost', (event) => {
          if (classicCanvas !== event.currentTarget) return;
          if (isPattern()) discardClassicRenderer();
          else showFailure(new Error('Classic canvas context lost'));
        });
      }
      unavailable = false;
      setControlsEnabled(true);
      message.hidden = true;
      retryButton.hidden = true;
      resize(true);
      if (focusRetry && !unavailable) canvas.focus();
    } catch (error) {
      showFailure(error);
    } finally {
      retryButton.disabled = false;
    }
  }

  retryButton.onclick = prepareView;
  new ResizeObserver(() => resize()).observe(stage);
  function restoreSharedView() {
    const shared = decodeSharedView(location.hash, diagrams, palettes.length);
    if (shared) {
      mandelbrotReturn = undefined;
      return selectDiagram(shared.diagram, shared);
    }
  }
  window.addEventListener('hashchange', restoreSharedView);
  await (restoreSharedView() ?? selectDiagram(diagram));
}

setupFullscreen();
panelToggle.onclick = () => {
  const collapsed = document.querySelector('#workspace').classList.toggle('panel-collapsed');
  panelToggle.setAttribute('aria-expanded', String(!collapsed));
  panelToggle.textContent = collapsed ? '操作パネルを開く' : '操作パネルを閉じる';
};
start().catch((error) => {
  messageText.textContent = 'フラクタルの描画を開始できませんでした。';
  message.hidden = false;
  console.error(error);
});
