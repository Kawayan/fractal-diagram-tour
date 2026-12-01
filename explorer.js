import { createCanvasRenderer } from './canvas-renderer.js';
import { createClassicRenderer, diagrams, initialExhibitOptions, worldSpan } from './classic-renderer.js';
import { fromViewFixed, toViewFixed, viewUnit } from './classic-view.js';
import { palettes, patternHighlight } from './palettes.js';
import { createMandelbrotRenderer } from './mandelbrot.js';
import { decodeSharedView, encodeSharedView } from './shared-view.js';
import { setupRecording } from './recording.js';
import { curveGenerations, fordCircle } from './geometric-exhibits.js';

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
const fullscreenButton = document.querySelector('[data-action="fullscreen"]');
const recordButton = document.querySelector('[data-action="record"]');
const buttons = [...document.querySelectorAll('button[disabled]')].filter((button) => button !== recordButton);

const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  uniform vec2 uAspect;
  uniform float uPhase;
  uniform vec2 uOffsets[11];
  uniform vec3 uColors[4];
  uniform vec3 uHighlight;
  uniform int uPattern;

  // Match these folded tiles to the Canvas 2D sampler.
  vec2 motif(vec2 point) {
    vec2 tile = abs(fract(point + 0.5) - 0.5);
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
    uColors: { value: palettes[0].pattern.map((color) => new three.Vector3(...color)) },
    uHighlight: { value: new three.Vector3(...patternHighlight) },
    uPattern: { value: 0 },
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
      for (let i = 0; i < offsets.length; i++) uniforms.uOffsets.value[i].set(offsets[i].x, offsets[i].y);
      renderer.render(scene, camera);
      if (shaderError) throw shaderError;
    },
    dispose() {
      plane.geometry.dispose();
      material.dispose();
      renderer.dispose();
    },
  };
}

// Coordinates are in the unzoomed view. Zoom is log2 of the magnification.
const highlights = {
  bloom: [['光の分岐', 0.19, -0.12, 4], ['色の波', -0.48, 0.37, 5]],
  rosette: [['花弁の交点', 0, 0, 4], ['小さな星紋', 0.38, 0.21, 6]],
  labyrinth: [['回廊の角', 0.25, -0.25, 4], ['斜めの交差点', -0.62, 0.44, 5]],
  ripples: [['波の重なり', 0, 0, 4], ['波紋のしま', -0.29, 0.53, 5]],
  koch: [['雪片の枝先', 0, 2 / 3, 4], ['下辺の枝', 0, -2 / 3, 5]],
  triangle: [['中央の空洞', 0, 0, 2], ['空洞が重なる角', 1 / 8, 1 / 4, 5]],
  carpet: [['中央の窓', 0, 0, 1.5], ['窓の角', 1 / 6, 1 / 6, 5]],
  mandelbrot: [['渦の入口', -0.74331, 0.13118, 10.5], ['タツノオトシゴの谷', -0.75, 0.1, 6]],
  julia: [['中心の枝分かれ', 0, 0, 1.1], ['右側の輪郭', 0.65, 0.35, 1.8]],
  ship: [['大きな船影', -0.55, 0.28, 0.8], ['小さな船影', -1.755, 0.028, 7]],
  newton: [['実軸上の根', 1, 0, 1.4], ['3色の境界', 0.035, 0.02, 4]],
  apollonian: [['中央の接点', 0, 0.03, 3], ['上の円のすき間', 0.225, 0.43, 3.5]],
  dragon: [['折り目の重なり', -0.25, 0.05, 2], ['端の連なり', 0.25, 0.25, 2.5]],
  pythagoras: [['幹の分岐', 0, -0.52, 1.6], ['右の枝先', 0.45, 0.02, 2.3]],
  gosper: [['六角形の折り返し', 0.1, 0.1, 2], ['曲線の細部', -0.28, 0.15, 3]],
  hilbert: [['四つの区画', 0, 0, 0], ['折り返しの連なり', -0.55, 0.55, 2]],
  moore: [['閉じた経路', 0, 0, 0], ['区画をつなぐ線', 0, 0.53, 2]],
  peano: [['九つの区画', 0, 0, 0], ['中央の折り返し', 0, 0, 2.5]],
  levy: [['C字の輪郭', 0, 0, 0], ['輪郭の細部', 0.45, 0.20, 1.9]],
  cantor: [['四隅の島', 0, 0, 0], ['左上の小さな島', -0.91, 0.91, 3.2]],
  ford: [['1/2の接点', 0, -0.75, 2.5], ['2/5の接点', -0.2, -0.75, 5]],
  multibrot: [['集合の全体', 0, 0, 0], ['右側の境界', 0.65, 0.05, 1.8]],
  tricorn: [['三つの角', -0.25, 0, 0], ['左の角の先端', -1.7, 0, 2]],
  phoenix: [['羽根の全体', 0, 0, 0], ['羽根の境界', 0.36, 0.35, 1.6]],
  buddha: [['軌道の全体', 0, 0, 0], ['光が集まる中心', 0, -0.3, 1.65]],
  dejong: [['重なる軌道', 0, 0, 0], ['密度の高い帯', 0.42, 0.38, 1.6]],
  clifford: [['軌道の輪郭', 0, 0, 0], ['中心の折り返し', 0.05, -0.2, 1.6]],
  plant: [['株の全体', 0, 0, 0], ['枝の分かれ目', 0, 0.1, 1.6]],
  automaton: [['256世代の変化', 0, 0, 0], ['三角形の細部', 0, -0.53, 2.15]],
  penrose: [['模様の全体', 0, 0, 0], ['タイルの接点', 0.3, -0.25, 2]],
  tetra: [['四面体の全体', 0, 0, 0], ['頂点まわりの穴', 0, 0, 1.25]],
  bulb: [['正面の隆起', 0, 0, 0], ['側面の細部', 0, 0, 1.15]],
  fern: [['株の全体', 0.05, 0, 0], ['小葉の繰り返し', 0.3, 0.55, 2.2]],
  dla: [['結晶の核', 0, 0, 2], ['枝の分岐', 0.18, 0.18, 2.6]],
  flame: [['光の重なり', 0, 0, 1], ['輪郭の細い帯', 0.38, 0.3, 2.1]],
  butterfly: [['蝶の全体', 0, 0, 0], ['小さな翼', -1.17, 0.7, 2.3]],
  menger: [['外から立方体を見る', 0, 0, 0], ['穴の内側を見る', 0, 0, 0.6]],
};

const smooth = (value) => value * value * (3 - 2 * value);

function log2Magnitude(value) {
  const magnitude = value < 0n ? -value : value;
  if (magnitude === 0n) return -Infinity;
  const extra = Math.max(0, magnitude.toString(2).length - 53);
  return extra + Math.log2(Number(magnitude >> BigInt(extra)));
}

// Plan a camera move that first zooms out until both ends fit (or the
// zoom-out limit is reached), then pans, then zooms in. Coordinates are kept
// in fixed point at a common level so moves that start at deep zoom levels
// do not lose precision.
function planTour(from, target, shortSpan, coordinateUnit) {
  const startZoom = Number(from.level) + from.phase;
  const targetLevel = BigInt(Math.floor(target.zoom));
  const work = (from.level > targetLevel ? from.level : targetLevel) + 32n;
  const toWork = (value, level) => value << (work - level);
  const startX = toWork(from.x, from.level);
  const startY = toWork(from.y, from.level);
  const deltaX = toWork(target.x, 0n) - startX;
  const deltaY = toWork(target.y, 0n) - startY;
  const distance = Math.max(log2Magnitude(deltaX), log2Magnitude(deltaY)) - Math.log2(Number(coordinateUnit)) - Number(work);
  // Above the zoom-out limit, both ends stay inside the shorter side of the
  // screen while panning.
  const fitZoom = Math.log2(0.4 * shortSpan) - distance;
  const middleZoom = Math.max(Math.min(-4, startZoom), Math.min(startZoom, target.zoom, fitZoom));
  const panScreens = 2 ** (distance + middleZoom) / shortSpan;
  const durations = [
    Math.min(2600, Math.max(0, startZoom - middleZoom) * 450),
    panScreens < 0.002 ? 0 : 700 + 900 * Math.min(1, panScreens / 0.4),
    Math.min(7000, Math.max(0, target.zoom - middleZoom) * 520),
  ];
  const scale = (delta, amount) => delta * BigInt(Math.round(amount * 2 ** 30)) >> 30n;

  function viewAt(x, y, zoom) {
    const whole = Math.floor(zoom);
    const level = BigInt(whole);
    return { x: x >> (work - level), y: y >> (work - level), level, phase: zoom - whole };
  }

  const duration = durations[0] + durations[1] + durations[2];
  return {
    duration,
    viewAt(elapsed) {
      if (elapsed >= duration) return viewAt(startX + deltaX, startY + deltaY, target.zoom);
      if (elapsed <= 0) return { ...from };
      let time = Math.max(0, elapsed);
      if (time < durations[0]) {
        return viewAt(startX, startY, startZoom + (middleZoom - startZoom) * smooth(time / durations[0]));
      }
      time -= durations[0];
      if (time < durations[1]) {
        const amount = smooth(time / durations[1]);
        return viewAt(startX + scale(deltaX, amount), startY + scale(deltaY, amount), middleZoom);
      }
      time -= durations[1];
      const amount = durations[2] ? smooth(Math.min(1, time / durations[2])) : 1;
      return viewAt(startX + deltaX, startY + deltaY, middleZoom + (target.zoom - middleZoom) * amount);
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
  const juliaPresets = [[-1, 0], [-0.12256117, 0.74486177], [-0.8, 0.156], [-1.75487767, 0], [0, 1]].map(([x, y]) => ({
    x: toViewFixed(x), y: toViewFixed(y), level: 0n,
  }));
  let diagramOptions;
  let mandelbrotReturn;
  let pickingJulia = false;
  let pathPlaying = false;
  let pathTime;
  let dlaTimer = 0;
  let buddhaTimer = 0;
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
      else if (!isRaster() || rasterFrameReady) recording.capture(classicCanvas);
      requestDraw();
    },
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
    const center = name === 'mandelbrot' ? -0.58 : name === 'ship' ? -0.55 : 0;
    return { x: toViewFixed(center), y: 0n, level: 0n, phase: 0 };
  }

  function drawPattern() {
    updateOffsets(x, y);
    renderer.draw(width / height, phase, offsets, palette, diagrams[diagram].pattern);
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
    if (pathPlaying) {
      diagramOptions.progress = Math.min(1, diagramOptions.progress + (now - (pathTime ?? now)) / 4500);
      pathTime = now;
      if (diagramOptions.progress === 1) setPathPlaying(false);
    }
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
      const applied = smooth(progress) * zoomAnimation.delta;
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
        automatic || Boolean(tour && !tour.paused) || Boolean(previewTimer) || Boolean(dlaTimer), dragPreview, diagramOptions);
      if (!isRaster()) recording.capture(classicCanvas);
    }
    const zoomLevel = isPattern() ? level : classicView.level;
    const zoomPhase = isPattern() ? phase : classicView.phase;
    const multiplier = 2 ** zoomPhase;
    zoomReadout.textContent = zoomLevel > -10n && zoomLevel < 10n
      ? `${(multiplier * 2 ** Number(zoomLevel)).toLocaleString('ja-JP', { maximumSignificantDigits: 4 })}×`
      : `${zoomPhase === 0 ? '' : `${multiplier.toFixed(3)} × `}2^${zoomLevel}`;
    if (automatic || zoomAnimation || (tour && !tour.paused) || pathPlaying) requestDraw();
  }

  function requestDraw() {
    if (!frame && !unavailable) frame = requestAnimationFrame(draw);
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
    if ((!isRaster() && !isSolid() && !['penrose', 'apollonian', 'pythagoras'].includes(diagram)) || automatic) return;
    stopPreview();
    dragPreview = dragging;
    // Allow time for the next gesture event before requesting the full image.
    previewTimer = setTimeout(() => {
      previewTimer = 0;
      dragPreview = false;
      requestDraw();
    }, 64);
  }

  function screenPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return [(clientX - rect.left - width / 2) / height, (rect.top + height / 2 - clientY) / height];
  }

  const juliaSource = document.querySelector('#julia-source');
  const juliaPick = juliaSource.querySelector('button');
  const juliaHint = document.querySelector('#julia-pick-hint');
  const juliaOptions = document.querySelector('#julia-options');
  const juliaPreset = document.querySelector('#julia-preset');
  const juliaBack = juliaOptions.querySelector('button');
  const pathOptions = document.querySelector('#path-options');
  const pathGeneration = document.querySelector('#path-generation');
  const pathGenerationValue = document.querySelector('#path-generation-value');
  const pathPlay = pathOptions.querySelector('button');
  const fordOptions = document.querySelector('#ford-options');
  const fordNumerator = document.querySelector('#ford-numerator');
  const fordDenominator = document.querySelector('#ford-denominator');
  const degreeOptions = document.querySelector('#degree-options');
  const degreeSelect = document.querySelector('#iteration-degree');
  const buddhaOptions = document.querySelector('#buddha-options');
  const buddhaPlay = buddhaOptions.querySelector('button');
  const buddhaSamples = document.querySelector('#buddha-samples');
  const treeOptions = document.querySelector('#tree-options');
  const treeAngle = document.querySelector('#tree-angle');
  const treeAngleValue = document.querySelector('#tree-angle-value');
  const dlaOptions = document.querySelector('#dla-options');
  const dlaSeed = document.querySelector('#dla-seed');
  const dlaShape = document.querySelector('#dla-shape');
  const dlaParticles = document.querySelector('#dla-particles');
  const dlaPlay = dlaOptions.querySelector('[data-action="dla-play"]');
  const flameOptions = document.querySelector('#flame-options');
  const flamePreset = document.querySelector('#flame-preset');
  const plantPreset = document.querySelector('#plant-preset');
  const automatonRule = document.querySelector('#automaton-rule');
  const penroseMode = document.querySelector('#penrose-mode');
  const spongeOptions = document.querySelector('#sponge-options');
  const spongeDepth = document.querySelector('#sponge-depth');
  const spongeDepthValue = document.querySelector('#sponge-depth-value');
  const spongeInside = spongeOptions.querySelector('button');

  function updateSpongeControls() {
    spongeOptions.hidden = !isSolid();
    canvas.setAttribute('aria-label', isSolid()
      ? `${diagrams[diagram].label}。矢印キーで回転、プラス・マイナスキーでズーム`
      : 'フラクタル。矢印キーで移動、プラス・マイナスキーでズーム');
    if (!isSolid()) return;
    spongeDepth.value = diagramOptions.depth;
    document.querySelector('#solid-depth-label').textContent = diagram === 'bulb' ? '反復数の設定' : '細分化の段階';
    spongeDepthValue.textContent = diagram === 'bulb' ? 5 + 2 * diagramOptions.depth : diagramOptions.depth;
    spongeDepth.setAttribute('aria-valuetext', spongeDepthValue.textContent);
    spongeInside.hidden = diagram !== 'menger';
    spongeInside.setAttribute('aria-pressed', String(Boolean(diagramOptions.inside)));
    spongeInside.textContent = diagramOptions.inside ? '立方体の外へ戻る' : '穴の中に入る';
  }

  function aimSponge(inside) {
    Object.assign(diagramOptions, inside ? { yaw: 0.4, pitch: -0.22, inside: 1 } : { yaw: 0.62, pitch: 0.34, inside: 0 });
    updateSpongeControls();
  }

  spongeDepth.oninput = () => {
    diagramOptions.depth = spongeDepth.valueAsNumber;
    updateSpongeControls();
    if (diagramOptions.depth === 0 && diagramOptions.inside) aimSponge(false);
    requestDraw();
  };
  penroseMode.onchange = () => {
    diagramOptions.mode = Number(penroseMode.value);
    requestDraw();
  };
  spongeInside.onclick = () => {
    if (!diagramOptions.inside && !diagramOptions.depth) diagramOptions.depth = 1;
    aimSponge(!diagramOptions.inside);
    reset();
  };

  function setDlaPlaying(value) {
    clearTimeout(dlaTimer);
    dlaTimer = value ? setTimeout(() => {
      diagramOptions.particles = Math.min(3000, diagramOptions.particles + 12);
      updateDlaCount();
      setDlaPlaying(diagramOptions.particles < 3000);
    }, 100) : 0;
    dlaPlay.textContent = value ? '成長を停止' : '成長を再生';
    requestDraw();
  }

  function updateDlaCount() {
    dlaParticles.textContent = diagramOptions.shape ? `追加 ${diagramOptions.particles - 1} 粒子` : `${diagramOptions.particles} 粒子`;
  }

  function resetDla() {
    setDlaPlaying(false);
    diagramOptions.particles = 1;
    updateDlaCount();
    classicRenderer.cancel();
    rasterFrameReady = false;
    requestDraw();
  }

  dlaSeed.onchange = () => {
    if (!dlaSeed.validity.valid || !Number.isInteger(dlaSeed.valueAsNumber)) {
      dlaSeed.value = diagramOptions.seed;
      return;
    }
    diagramOptions.seed = dlaSeed.valueAsNumber;
    resetDla();
  };
  dlaShape.onchange = () => {
    diagramOptions.shape = Number(dlaShape.value);
    resetDla();
  };
  dlaPlay.onclick = () => {
    if (diagramOptions.particles >= 3000) resetDla();
    setDlaPlaying(!dlaTimer);
  };
  dlaOptions.querySelector('[data-action="dla-reset"]').onclick = resetDla;
  flamePreset.onchange = () => {
    diagramOptions.preset = flamePreset.selectedIndex;
    classicRenderer.cancel();
    rasterFrameReady = false;
    previewMotion();
    requestDraw();
  };
  plantPreset.onchange = () => {
    diagramOptions.preset = Number(plantPreset.value);
    requestDraw();
  };
  automatonRule.onchange = () => {
    diagramOptions.rule = Number(automatonRule.value);
    classicRenderer.cancel();
    rasterFrameReady = false;
    requestDraw();
  };

  function updatePointControls() {
    dlaOptions.hidden = diagram !== 'dla';
    flameOptions.hidden = diagram !== 'flame';
    if (diagram === 'dla') {
      dlaSeed.value = diagramOptions.seed;
      dlaShape.value = diagramOptions.shape;
      updateDlaCount();
    }
    if (diagram === 'flame') flamePreset.selectedIndex = diagramOptions.preset;
    plantPreset.parentElement.hidden = diagram !== 'plant';
    if (diagram === 'plant') plantPreset.value = diagramOptions.preset;
    automatonRule.parentElement.hidden = diagram !== 'automaton';
    if (diagram === 'automaton') automatonRule.value = diagramOptions.rule;
  }

  function setPathPlaying(value) {
    pathPlaying = value;
    pathTime = undefined;
    pathPlay.textContent = value ? '一時停止' : diagramOptions?.progress < 1 ? '描画を再開' : '線を描き始める';
  }

  function updateGeometryControls() {
    const generation = Object.hasOwn(curveGenerations, diagram) ? curveGenerations[diagram] : undefined;
    pathOptions.hidden = diagramOptions?.progress === undefined;
    pathGeneration.parentElement.hidden = pathGenerationValue.hidden = !generation;
    if (generation) {
      [pathGeneration.min, pathGeneration.max] = generation;
      pathGeneration.value = diagramOptions.generation;
      pathGenerationValue.textContent = diagramOptions.generation;
    }
    fordOptions.hidden = diagram !== 'ford';
    penroseMode.parentElement.hidden = diagram !== 'penrose';
    if (diagram === 'penrose') penroseMode.value = diagramOptions.mode;
    treeOptions.hidden = diagram !== 'pythagoras';
    if (diagram === 'pythagoras') {
      treeAngle.value = diagramOptions.angle;
      treeAngleValue.textContent = `${diagramOptions.angle}°`;
    }
    setPathPlaying(false);
  }

  fordOptions.onsubmit = (event) => {
    event.preventDefault();
    let p = fordNumerator.valueAsNumber;
    let q = fordDenominator.valueAsNumber;
    if (!Number.isInteger(p) || !Number.isInteger(q) || q < 1 || q > 64 || p < 0 || p > q) {
      fordNumerator.setCustomValidity('分子は0以上、分母以下の整数にしてください。');
      fordNumerator.reportValidity();
      return;
    }
    let a = p, b = q;
    while (b) [a, b] = [b, a % b];
    p /= a;
    q /= a;
    const { x } = fordCircle(p, q);
    startTour(null, [`${p}/${q}`, x, -0.75, Math.max(1, Math.log2(q ** 2 / 2))]);
  };
  fordOptions.oninput = () => fordNumerator.setCustomValidity('');

  function updateComplexControls() {
    const isNewton = diagram === 'newton';
    degreeOptions.hidden = !isNewton && diagram !== 'multibrot';
    degreeOptions.querySelector('label').textContent = isNewton ? '根の数' : '次数';
    if (!degreeOptions.hidden) degreeSelect.value = diagramOptions[isNewton ? 'degree' : 'power'];
    buddhaOptions.hidden = diagram !== 'buddha';
    if (!buddhaOptions.hidden) buddhaSamples.textContent = `${diagramOptions.samples} 試行`;
  }

  degreeSelect.onchange = () => {
    diagramOptions[diagram === 'newton' ? 'degree' : 'power'] = Number(degreeSelect.value);
    classicRenderer.cancel();
    rasterFrameReady = false;
    requestDraw();
  };

  function setBuddhaPlaying(value) {
    clearTimeout(buddhaTimer);
    buddhaTimer = value ? setTimeout(() => {
      diagramOptions.samples = Math.min(144000, diagramOptions.samples + 4000);
      buddhaSamples.textContent = `${diagramOptions.samples} 試行`;
      setBuddhaPlaying(diagramOptions.samples < 144000);
    }, 220) : 0;
    buddhaPlay.textContent = value ? '積算を停止' : '積算を再生';
    requestDraw();
  }

  buddhaPlay.onclick = () => {
    if (!buddhaTimer && diagramOptions.samples === 144000) {
      diagramOptions.samples = 2000;
      buddhaSamples.textContent = '2000 試行';
    }
    setBuddhaPlaying(!buddhaTimer);
  };

  pathGeneration.oninput = () => {
    diagramOptions.generation = pathGeneration.valueAsNumber;
    pathGenerationValue.textContent = pathGeneration.value;
    requestDraw();
  };
  treeAngle.oninput = () => {
    diagramOptions.angle = treeAngle.valueAsNumber;
    treeAngleValue.textContent = `${treeAngle.value}°`;
    requestDraw();
  };
  pathPlay.onclick = () => {
    if (!pathPlaying && diagramOptions.progress === 1) diagramOptions.progress = 0;
    setPathPlaying(!pathPlaying);
    requestDraw();
  };

  function setJuliaPicking(value) {
    pickingJulia = value;
    canvas.classList.toggle('picking', value);
    juliaPick.setAttribute('aria-pressed', String(value));
    juliaHint.textContent = value ? '画面上の点を押してください。Enterで画面の中心を選べます。' : '';
  }

  async function openJulia([screenX, screenY]) {
    const camera = { ...classicView };
    const scale = worldSpan(diagram, width / height) * 2 ** -camera.phase;
    mandelbrotReturn = { camera, palette };
    const options = { x: camera.x + toViewFixed(screenX * scale), y: camera.y + toViewFixed(screenY * scale), level: camera.level };
    await selectDiagram('julia', { camera: initialClassicView('julia'), palette, options });
    juliaPreset.focus();
  }

  juliaPick.onclick = () => {
    if (pickingJulia) {
      setJuliaPicking(false);
      return;
    }
    takeControl();
    clearPointers();
    setJuliaPicking(true);
    canvas.focus();
  };
  juliaPreset.onchange = () => {
    diagramOptions = juliaPresets[Number(juliaPreset.value)];
    rasterFrameReady = false;
    reset();
    updateJuliaControls();
  };
  juliaBack.onclick = async () => {
    const previous = mandelbrotReturn;
    await selectDiagram('mandelbrot', previous);
    juliaPick.focus();
  };

  function updateJuliaControls() {
    juliaSource.hidden = diagram !== 'mandelbrot';
    juliaOptions.hidden = diagram !== 'julia';
    juliaBack.hidden = !mandelbrotReturn;
    if (diagram !== 'julia') return;
    const index = juliaPresets.findIndex(({ x, y, level }) =>
      x === diagramOptions.x && y === diagramOptions.y && level === diagramOptions.level);
    juliaPreset.querySelector('[value="custom"]').hidden = index !== -1;
    juliaPreset.value = index === -1 ? 'custom' : String(index);
  }

  function moveBy(screenX, screenY, dragging = false) {
    if (isSolid()) {
      const turn = 2 * Math.PI;
      const yaw = diagramOptions.yaw + screenX * 3.8;
      diagramOptions.yaw = ((yaw + Math.PI) % turn + turn) % turn - Math.PI;
      diagramOptions.pitch = Math.min(1.5, Math.max(-1.5, diagramOptions.pitch - screenY * 3.8));
      previewMotion();
      requestDraw();
      return;
    }
    if (!isPattern()) {
      previewMotion(dragging);
      const scale = worldSpan(diagram, width / height) * 2 ** -classicView.phase;
      classicView.x += toViewFixed(screenX * scale);
      classicView.y += toViewFixed(screenY * scale / diagrams[diagram].yScale);
      if (dragPreview && isRaster()) {
        // Start the worker while handling the drag. Its queue already coalesces busy frames.
        cancelAnimationFrame(frame);
        draw(performance.now());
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
        ? Math.max(Number(-4n - view.level), view.phase + delta)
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
    if (isSolid()) aimSponge(false);
    reset();
  }

  function updateTourControls() {
    for (const [index, button] of highlightButtons.entries()) {
      button.textContent = highlights[diagram][index][0];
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

  function startTour(index, landmark = highlights[diagram][index]) {
    if (unavailable) return;
    takeControl();
    stopPreview();
    clearPointers();
    if (diagram === 'menger') {
      if (index === 1 && diagramOptions.depth === 0) diagramOptions.depth = 1;
      aimSponge(index === 1);
    } else if (isSolid()) {
      aimSponge(false);
      if (index === 1) Object.assign(diagramOptions, { yaw: -0.73, pitch: 0.12 });
    }
    const aspect = width / height;
    const pattern = isPattern();
    const span = pattern ? 1 : worldSpan(diagram, aspect);
    const [, targetX, targetY, zoom] = landmark;
    const fixed = pattern ? asFixed : toViewFixed;
    const target = { x: fixed(targetX), y: fixed(targetY), zoom };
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
    if (pickingJulia) return;
    takeControl();
    pointers.set(event.pointerId, event);
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('dragging');
  });
  stage.addEventListener('click', (event) => {
    if (pickingJulia && event.target === canvas && !unavailable) openJulia(screenPoint(event.clientX, event.clientY));
  });
  stage.addEventListener('pointermove', (event) => {
    if (!pointers.has(event.pointerId)) return;
    const before = gesture();
    pointers.set(event.pointerId, event);
    const after = gesture();
    const vertical = (after.y - before.y) / height;
    const invertVertical = diagram === 'menger' && event.pointerType === 'mouse' && !after.distance;
    moveBy((before.x - after.x) / height, invertVertical ? -vertical : vertical, !after.distance);
    if (after.distance) {
      const delta = Math.max(-4, Math.min(4, Math.log2(after.distance / before.distance)));
      zoomAt(delta, ...screenPoint(after.x, after.y));
    }
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stage.addEventListener(type, (event) => {
      pointers.delete(event.pointerId);
      if (!pointers.size) canvas.classList.remove('dragging');
    });
  }

  stage.addEventListener('keydown', (event) => {
    if (event.target !== canvas || unavailable) return;
    if (pickingJulia && (event.key === 'Enter' || event.key === 'Escape')) {
      event.preventDefault();
      if (event.key === 'Enter') openJulia([0, 0]);
      else {
        setJuliaPicking(false);
        juliaPick.focus();
      }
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
    setJuliaPicking(false);
    setDlaPlaying(false);
    setBuddhaPlaying(false);
    if (name !== 'julia') mandelbrotReturn = undefined;
    diagram = name;
    diagramOptions = shared?.options ?? (name === 'julia' ? juliaPresets[0] : initialExhibitOptions(name));
    classicCanvas.hidden = isPattern();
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
    updateJuliaControls();
    updateGeometryControls();
    updateComplexControls();
    updatePointControls();
    updateSpongeControls();
    updateTourControls();
    await prepareView();
    if (['fern', 'flame', 'butterfly', 'dejong', 'clifford'].includes(diagram)) previewMotion();
    if (!unavailable && !reducedMotion?.matches) {
      const surface = isPattern() ? canvas : classicCanvas;
      surface.animate([{ opacity: 0.65 }, { opacity: 1 }], { duration: 180, easing: 'ease-in-out' });
    }
  }

  const diagramList = diagramPicker.querySelector('.diagram-list');
  const diagramFilter = document.querySelector('#diagram-filter');
  const diagramGroups = {
    patterns: ['bloom', 'rosette', 'labyrinth', 'ripples'],
    complex: ['mandelbrot', 'julia', 'ship', 'newton', 'multibrot', 'tricorn', 'phoenix', 'buddha'],
    geometry: ['koch', 'triangle', 'carpet', 'apollonian', 'dragon', 'pythagoras', 'gosper', 'hilbert', 'moore', 'peano', 'levy', 'cantor', 'ford', 'penrose'],
    growth: ['fern', 'dla', 'flame', 'butterfly', 'dejong', 'clifford', 'plant', 'automaton'],
    solid: ['menger', 'tetra', 'bulb'],
  };
  diagramFilter.onchange = () => {
    const group = diagramGroups[diagramFilter.value];
    for (const button of diagramButtons) button.hidden = Boolean(group && !group.includes(button.dataset.diagram));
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
        thumbnailRenderer.draw(width / height, 0, offsets, 0, pattern);
      } else if (diagrams[name].raster) {
        thumbnail.width = width;
        thumbnail.height = height;
        const thumbnailRenderer = createMandelbrotRenderer((_, image) => {
          thumbnail.getContext('2d').putImageData(image, 0, 0);
          thumbnailRenderer.dispose();
        }, (error) => {
          thumbnailRenderer.dispose();
          console.warn('Fractal thumbnail could not be drawn.', error);
        });
        const options = name === 'julia' ? juliaPresets[0] : initialExhibitOptions(name);
        if (name === 'dla') options.particles = 450;
        thumbnailRenderer.draw({ name, options, preview: name !== 'mandelbrot',
          view, width, height, scale: worldSpan(name, width / height), palette: palettes[0].escape });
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
    url.hash = encodeSharedView(diagram, palette, isPattern() ? { x, y, level, phase } : classicView, diagramOptions);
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
    if (isRaster() && !rasterFrameReady) {
      shareStatus.textContent = '描画が表示されたらPNGを保存できます。';
      return;
    }
    if (isPattern()) drawPattern();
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
    juliaPreset.disabled = !enabled;
    pathGeneration.disabled = !enabled;
    degreeSelect.disabled = !enabled;
    fordNumerator.disabled = fordDenominator.disabled = !enabled;
    treeAngle.disabled = !enabled;
    dlaSeed.disabled = !enabled;
    dlaShape.disabled = plantPreset.disabled = automatonRule.disabled = !enabled;
    flamePreset.disabled = !enabled;
    spongeDepth.disabled = !enabled;
    penroseMode.disabled = !enabled;
    autoSpeedInput.disabled = !enabled;
    recording.setReady(enabled);
  }

  function discardClassicRenderer() {
    classicRenderer?.dispose();
    classicRenderer = undefined;
    const replacement = classicCanvas.cloneNode();
    classicCanvas.replaceWith(replacement);
    classicCanvas = replacement;
  }

  function showFailure(error) {
    console.error(error);
    unavailable = true;
    setBuddhaPlaying(false);
    setDlaPlaying(false);
    setPathPlaying(false);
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
      messageText.textContent = `${diagrams[diagram].label}を描画できませんでした。WebGL 2を利用できる環境で再試行するか、別の図形を選べます。`;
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
        classicRenderer = createClassicRenderer(classicCanvas, showFailure, () => {
          if (!isRaster()) return;
          rasterFrameReady = true;
          recording.capture(classicCanvas);
        });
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
