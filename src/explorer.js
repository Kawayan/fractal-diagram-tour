import { createCanvasRenderer } from './rendering/canvas-renderer.js';
import { createWebGLRenderer } from './rendering/pattern-webgl-renderer.js';
import { createClassicRenderer } from './rendering/classic-renderer.js';
import { classicMinLevel, diagrams, initialClassicView, patternIndex, worldSpan } from './diagrams/diagram-catalog.js';
import { fromViewFixed, toViewFixed, viewUnit } from './view/classic-view.js';
import { initialPatternView, patternOffsets, patternUnit, toPatternFixed } from './view/pattern-view.js';
import { decodeSharedView } from './view/shared-view.js';
import { dlaComparing, dlaPanels } from './view/dla-layout.js';
import { palettes } from './rendering/palettes.js';
import { setupRecording } from './ui/recording.js';
import { setupExhibitControls } from './ui/exhibit-controls.js';
import { setupDiagramPicker } from './ui/diagram-picker.js';
import { setupFullscreen } from './ui/fullscreen.js';
import { setupSharing } from './ui/sharing.js';
import { planTour, smoothMotion } from './view/camera-motion.js';
import { createGrandTour, planGrandTour } from './ui/grand-tour.js';
import { kleinianScale, kleinianSliceChoice } from './diagrams/kleinian.js';
import { insideMaskitSlice, maskitCenter } from './diagrams/maskit.js';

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
const grandTourPanel = document.querySelector('#grand-tour');
const grandTourButton = grandTourPanel.querySelector('[data-action="grand-tour"]');
const grandTourPauseButton = grandTourPanel.querySelector('[data-action="grand-tour-pause"]');
const grandTourSkipButton = grandTourPanel.querySelector('[data-action="grand-tour-skip"]');
const grandTourStatus = document.querySelector('#grand-tour-status');
const grandTourIntro = grandTourStatus.textContent;
// The grand tour buttons stay usable while a stop fails to draw, so the tour can be ended.
const buttons = [...document.querySelectorAll('button[disabled]')]
  .filter((button) => button !== recordButton && !exhibitPanel.contains(button) && !grandTourPanel.contains(button));

async function start() {
  let renderer;
  let useWebGL = true;

  let patternView = initialPatternView();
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
  const comparingDla = () => diagram === 'dla' && dlaComparing(exhibitControls.options);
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
  const offsets = patternOffsets(patternView);
  const recording = setupRecording(
    recordButton, document.querySelector('#recording-download'), document.querySelector('#recording-status'),
    () => ({ width, height }),
    () => {
      if (isPattern()) drawPattern();
      else if (!isRaster()) recording.capture(classicCanvas);
      else if (rasterFrameReady) recording.capture(rasterRecordingSource ?? classicCanvas);
      requestDraw();
    },
    comparingDla,
  );

  const currentView = () => isPattern() ? patternView : classicView;
  function setView(view) {
    if (isPattern()) patternView = view;
    else classicView = view;
  }

  function drawPattern() {
    renderer.draw(width / height, patternView.phase, patternOffsets(patternView, offsets), palette, patternIndex(diagram, exhibitControls.options));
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
      setView(tour.plan.viewAt(tour.elapsed));
      if (tour.elapsed >= tour.plan.duration) {
        // This frame draws the arrival view at full resolution.
        tour = undefined;
        updateTourControls();
        grandTour.arrived();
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
        automatic || Boolean(tour && !tour.paused) || Boolean(previewTimer) || (diagrams[diagram].trajectory && exhibitControls.pathPlaying),
        dragPreview, exhibitControls.renderOptions);
      if (!isRaster()) recording.capture(classicCanvas);
    }
    const zoomLevel = isPattern() ? patternView.level : classicView.level;
    const zoomPhase = currentView().phase;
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
    if ((!isRaster() && !isSolid() && !diagrams[diagram].coarsePreview) || automatic) return;
    stopPreview();
    dragPreview = dragging;
    // Allow time for the next gesture event before requesting the full image.
    previewTimer = setTimeout(() => {
      previewTimer = 0;
      dragPreview = false;
      requestDraw();
    }, diagrams[diagram].previewDelay ?? 64);
  }

  function screenPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (comparingDla()) {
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
      userTakesControl();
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
      if (comparingDla()) {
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
    const scale = 2 ** -patternView.phase;
    patternView.x += toPatternFixed(screenX * scale);
    patternView.y += toPatternFixed(screenY * scale);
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
    const view = patternView;
    const next = view.phase + delta;
    const shift = 2 ** -view.phase - 2 ** -next;
    const whole = Math.floor(next);
    view.x = (view.x + toPatternFixed(screenX * shift)) << BigInt(whole);
    view.y = (view.y + toPatternFixed(screenY * shift)) << BigInt(whole);
    view.level += BigInt(whole);
    view.phase = next - whole;
    requestDraw();
  }

  const autoButton = document.querySelector('[data-action="auto"]');
  function setAuto(value) {
    // Only one of the tour, automatic zoom, and manual input moves the camera.
    if (value) userTakesControl();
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
    patternView = initialPatternView();
    classicView = initialClassicView(diagram);
    stopTour();
    setAuto(false);
  }

  function resetCamera() {
    grandTour.stop();
    if (isSolid()) exhibitControls.resetSolidOrientation();
    reset();
  }

  function updateTourControls() {
    for (const [index, button] of highlightButtons.entries()) {
      button.textContent = diagrams[diagram].highlights[index].label;
      button.setAttribute('aria-pressed', String(tour?.index === index));
    }
    if (!tour && document.activeElement === tourButton) highlightButtons[0].focus();
    // During the grand tour its own pause button holds the camera move too.
    tourButton.hidden = !tour || grandTour.active;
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
    const { x: targetX, y: targetY, zoom } = landmark;
    const fixed = pattern ? toPatternFixed : toViewFixed;
    const yAtLandmark = typeof targetY === 'function' ? targetY(exhibitControls.options) : targetY;
    const target = { x: fixed(targetX), y: fixed(yAtLandmark), zoom };
    const plan = planTour(currentView(), target, span * Math.min(1, aspect), pattern ? patternUnit : viewUnit);
    tour = { plan, index, elapsed: reducedMotion?.matches ? plan.duration : 0, paused: false };
    updateTourControls();
    requestDraw();
  }

  function takeControl() {
    zoomAnimation = undefined;
    if (automatic) setAuto(false);
    stopTour();
  }

  // Input from the person also ends the grand tour, which moves the camera itself.
  function userTakesControl() {
    grandTour.stop();
    takeControl();
  }

  async function visitGrandTourStop(stop) {
    if (stop.diagram !== diagram) await selectDiagram(stop.diagram);
    if (grandTour.current !== stop) return;
    if (unavailable) {
      // Show the failure for a while, then go on to the next stop.
      grandTour.arrived();
      return;
    }
    startTour(stop.index);
    if (grandTour.paused && tour) tour.paused = true;
  }

  function updateGrandTourControls() {
    const { active, paused, current } = grandTour;
    grandTourButton.setAttribute('aria-pressed', String(active));
    grandTourButton.textContent = active ? 'めぐりを終える' : 'めぐりを始める';
    grandTourPauseButton.hidden = !active;
    grandTourSkipButton.hidden = !active;
    grandTourPauseButton.textContent = paused ? '再開' : '一時停止';
    if (!active && grandTourPanel.contains(document.activeElement) && document.activeElement.hidden) grandTourButton.focus();
    if (active) {
      const exhibit = diagrams[current.diagram];
      const place = `${exhibit.label}：${exhibit.highlights[current.index].label}`;
      grandTourStatus.textContent = `${grandTour.position + 1} / ${grandTour.total}　${place}${paused ? '（一時停止中）' : ''}`;
    } else grandTourStatus.textContent = grandTourIntro;
    if (active && tour && tour.paused !== paused) {
      tour.paused = paused;
      tour.start = undefined;
      if (paused && !isPattern()) classicRenderer.cancel();
      requestDraw();
    }
    updateTourControls();
  }

  const grandTour = createGrandTour({ stops: planGrandTour(), visit: visitGrandTourStop, onChange: updateGrandTourControls });
  grandTourButton.onclick = () => {
    if (grandTour.active) grandTour.stop();
    else grandTour.start(diagram);
  };
  grandTourPauseButton.onclick = () => grandTour.togglePause();
  grandTourSkipButton.onclick = () => grandTour.skip();

  function manualZoom(delta, [anchorX, anchorY] = [0, 0]) {
    userTakesControl();
    zoomAt(delta, anchorX, anchorY);
  }

  function animateZoom(delta) {
    const remaining = zoomAnimation ? zoomAnimation.delta - zoomAnimation.applied : 0;
    userTakesControl();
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
    if (diagrams[diagram].drawOnInput || comparingDla()) drawInput();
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
    userTakesControl();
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
    if (diagrams[diagram].drawOnInput === 'always') drawInput();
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
      userTakesControl();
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
  for (const [index, button] of highlightButtons.entries()) {
    button.onclick = () => {
      grandTour.stop();
      startTour(index);
    };
  }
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
    classicCanvas.style.willChange = diagrams[name].ownLayer ? 'transform' : '';
    const { label, english, detail } = diagrams[diagram];
    document.querySelector('#diagram-name').textContent = label;
    document.querySelector('#diagram-english').textContent = english;
    document.querySelector('#diagram-detail').textContent = detail;
    for (const button of diagramButtons) button.setAttribute('aria-pressed', String(button.dataset.diagram === diagram));
    reset();
    rasterFrameReady = false;
    if (shared) {
      setPalette(shared.palette);
      setView(shared.camera);
    }
    exhibitControls.select(name, shared?.options, Boolean(mandelbrotReturn));
    updateTourControls();
    await prepareView();
    if (diagrams[diagram].previewOnSelect) previewMotion();
    if (!unavailable && !reducedMotion?.matches) {
      const surface = isPattern() ? canvas : classicCanvas;
      surface.animate([{ opacity: 0.65 }, { opacity: 1 }], { duration: 180, easing: 'ease-in-out' });
    }
  }

  const { buttons: diagramButtons, remember: rememberDiagram } = setupDiagramPicker(
    diagramPicker, document.querySelector('#diagram-filter'), diagram, (name) => {
      grandTour.stop();
      if (name !== diagram) selectDiagram(name);
    });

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

  setupSharing({
    sharedView: () => [diagram, palette, currentView(), exhibitControls.options],
    pngSurface() {
      if (isRaster() && (!rasterFrameReady || (diagram === 'logisticBifurcation' && !classicRenderer.hasNativePixels))) return;
      if (isPattern()) drawPattern();
      if (diagrams[diagram].trajectory) classicRenderer.draw(diagram, classicView, palette, false, false, exhibitControls.renderOptions);
      return isPattern() ? canvas : classicCanvas;
    },
  });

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
      messageText.textContent = diagrams[diagram].trajectory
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
      grandTour.stop();
      rememberDiagram(shared.diagram);
      mandelbrotReturn = undefined;
      return selectDiagram(shared.diagram, shared);
    }
  }
  window.addEventListener('hashchange', restoreSharedView);
  await (restoreSharedView() ?? selectDiagram(diagram));
  grandTourButton.disabled = false;
}

setupFullscreen(stage, fullscreenButton);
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
