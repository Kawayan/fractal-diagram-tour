import { diagrams, initialClassicView, zoomTarget } from './diagrams/diagram-catalog.js';
import { kleinianScale, kleinianSliceChoice } from './diagrams/kleinian.js';
import { insideMaskitSlice, maskitCenter } from './diagrams/maskit.js';
import { palettes } from './rendering/palettes.js';
import { createPicture } from './rendering/picture.js';
import { setupCatalogue } from './ui/catalogue.js';
import { dialogOpen, setupDialogs } from './ui/dialogs.js';
import { focusOn, isShown, setIcon, setText, setupRange } from './ui/elements.js';
import { setupExhibitControls } from './ui/exhibit-controls.js';
import { setupFullscreen } from './ui/fullscreen.js';
import { setupGauge } from './ui/gauge.js';
import { createGrandTour, planGrandTour } from './ui/grand-tour.js';
import { fillHelp } from './ui/help.js';
import { setupLabel } from './ui/label.js';
import { setupLens } from './ui/lens.js';
import { magnification } from './ui/magnitude.js';
import { solidMagnification } from './view/solid-camera.js';
import { setupNotice } from './ui/notice.js';
import { automatic, setupPalettePicker } from './ui/palette-picker.js';
import { readPreference, writePreference } from './ui/preferences.js';
import { setupRecording } from './ui/recording.js';
import { download, setupSaving } from './ui/saving.js';
import { setupSharing } from './ui/sharing.js';
import { commandOf, shortcuts } from './ui/shortcuts.js';
import { setupSightList } from './ui/sight-list.js';
import { applyTheme } from './ui/theme.js';
import { keepAwake } from './ui/wake-lock.js';
import { createAddress } from './view/address.js';
import { panView, zoomLevel } from './view/camera.js';
import { fromViewFixedAt } from './view/classic-view.js';
import { findDetail } from './view/detail.js';
import { dlaComparing, dlaPanels } from './view/dla-layout.js';
import { setupGestures } from './view/gestures.js';
import { createNavigator } from './view/navigator.js';
import { decodeSharedView, encodeSharedView } from './view/shared-view.js';
import { sightTarget } from './view/sights.js';

const opening = 'mandelbrot';
const quietTime = 90; // ms without input until the picture is finished in full
const introduction = 1100; // ms for which the grand tour shows an exhibit as a whole
const longestReset = 1100; // ms
const keyStep = 0.12; // heights of the picture for an arrow key
const zoomStep = 0.5; // levels for a button or a key
const holdSpeed = 0.0016; // levels per ms while a button is held
const buttonMove = 0.25; // heights of the picture for a button that moves it
const unreadable = 'リンクを読み取れなかったので、マンデルブロ集合を表示しています。';

const element = (id) => document.getElementById(id);
const action = (name) => document.querySelector(`.room [data-action="${name}"]`);
const room = element('room'), stage = element('stage'), surface = element('view'), failure = element('failure');
const speedInput = element('auto-speed');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const reducedMotion = () => calm.matches;

function explore() {
  let name;
  let palette;
  let choice = readPreference('palette', automatic, (value) => Number.isInteger(value) && Boolean(palettes[value]));
  let letters = readPreference('letter-keys', true);
  let width = 1;
  let height = 1;
  let frame = 0;
  let started = false; // whether the page has shown its first exhibit
  let inputDrawn = false;
  let quietTimer = 0; // runs while input goes on
  let telling = false; // whether the ruler puts the magnification into words
  let drawn; // the view on the stage
  let origin; // the view of the Mandelbrot set that a Julia set was opened from
  let dismissPassing; // takes away a notice that goes with the next movement
  let resumePlayback = false;

  const solid = () => Boolean(diagrams[name].solid);
  const suited = (exhibit = name) => diagrams[exhibit].palette ?? 6;
  const paletteOf = (exhibit) => choice === automatic ? suited(exhibit) : choice;
  const comparing = () => name === 'dla' && dlaComparing(controls.options);

  setupDialogs();
  const notice = setupNotice(element('notice'), () => surface.focus({ preventScroll: true })), { notify, dismiss } = notice;

  const pilot = createNavigator({
    speed: () => 10 ** speedInput.valueAsNumber,
    turn(x, y) {
      // The surface follows the pointer at any distance.
      const closer = solidMagnification(2 ** zoomLevel(pilot.view));
      controls.turn(x / closer, y / closer);
      address.update();
    },
    findDetail: lookAround,
    reducedMotion,
    onEnd(kind) {
      if (kind === 'tour') {
        followGrowth();
        grandTour.arrived();
      }
      if (kind === 'auto') tellLimit(1);
    },
  });

  const picture = createPicture(stage, {
    requestDraw,
    reducedMotion,
    onFrame() {
      if (recording.active) recording.capture(picture.canvas, requestDraw);
    },
    onProgress(share) {
      const bar = element('progress');
      bar.classList.toggle('busy', share !== undefined);
      if (share !== undefined) bar.style.setProperty('--done', share.toFixed(3));
    },
    onMeasure: (measures) => controls.showMeasure(measures),
    onFailure() {
      pilot.stop();
      controls.stop();
      const needsWebGL = solid() && !diagrams[name].trajectory;
      setText(element('failure-text'), `${diagrams[name].label}を描けませんでした。${needsWebGL ? 'この図形にはWebGL 2が必要です。WebGL 2を使えるブラウザーでもう一度描くか、' : 'もう一度描くか、'}別の図形を選んでください。`);
      failure.hidden = false;
      // The grand tour goes on to the next exhibit after a while.
      grandTour.arrived();
    },
  });

  const recording = setupRecording(action('record'), {
    viewSize: () => ({ width, height }),
    drawFirstFrame() {
      if (picture.canvas) recording.capture(picture.canvas);
      requestDraw();
    },
    onDone(file, detail) {
      // On a small screen, the button that stops a recording goes with it.
      if (!isShown(document.activeElement)) focusOn(action('more'), surface);
      if (!file) return notify(detail);
      const href = download(file, `${name}.${detail}`);
      notify('動画を保存しました。', { action: { label: 'もう一度保存', href, download: `${name}.${detail}` } });
    },
  });

  const controls = setupExhibitControls(element('exhibit-controls'), {
    redraw(other) {
      if (controls.playing) resumePlayback = false;
      followGrowth();
      if (other) picture.fade();
      address.update();
      requestDraw();
    },
    resetView() {
      grandTour.stop();
      picture.fade();
      dismissPassing?.();
      openingView = initialClassicView(name, controls.options);
      pilot.show(name, openingView);
      gauge.setHome(zoomLevel(openingView));
      address.update();
      requestDraw();
    },
    visit(target) {
      takeOver();
      pilot.visit(sightTarget(target, controls.options, pilot.camera));
      requestDraw();
    },
    onPicking(on, hint) {
      surface.classList.toggle('picking', on);
      if (on) {
        takeOver();
        closeSheet();
        notify(hint, { time: 0, action: { label: 'やめる', onClick: cancelPicking } });
        surface.focus({ preventScroll: true });
        lens.open();
      } else {
        dismiss();
        if (document.activeElement === element('lens')) surface.focus({ preventScroll: true });
        lens.close();
      }
    },
    openPoint,
    returnToMandelbrot() {
      if (!origin) return;
      grandTour.stop();
      address.leave();
      select('mandelbrot', origin);
    },
  });

  const lens = setupLens(stage, {
    find(point) {
      const found = exhibitAt(point);
      return found && { ...found, palette: paletteOf(found.name) };
    },
    onPick: (point) => controls.pick(point),
  });
  const catalogue = setupCatalogue(element('catalogue'), (next) => {
    ignoreSecondClick();
    open(next);
  });
  const label = setupLabel(open);
  const sights = setupSightList(element('sights'), chooseSight);
  const gauge = setupGauge(element('gauge'), element('flag'), {
    onGrab: takeOver,
    onScrub(levels) {
      pilot.zoom(levels, 0, 0);
      drawInput();
    },
    onFling(pace) {
      pilot.spin(pace);
      requestDraw();
    },
    onStep(levels) {
      grandTour.stop();
      pilot.zoomSmoothly(levels);
      drawInput();
    },
    onHome: reset,
  });
  const palettePicker = setupPalettePicker(element('palettes'), choosePalette);
  const fullscreen = setupFullscreen(room, action('fullscreen'), (on) => {
    toggleMenu(false);
    if (on) closeSheet();
    if (!isShown(document.activeElement)) surface.focus({ preventScroll: true });
    showKeys();
  });
  const saving = setupSaving(element('save-dialog'), {
    notify,
    describe: () => ({
      name, title: diagrams[name].label, subtitle: diagrams[name].english, note: magnification(zoomLevel(pilot.view), zoomLevel(initialClassicView(name))),
      view: pilot.view, palette, options: controls.options && { ...controls.renderOptions }, width, height,
      failed: picture.failed,
    }),
  });
  const sharing = setupSharing(element('share-dialog'), () => ({ title: `${diagrams[name].label}（フラクタル探索室）`, hash: hashOfView() }));
  const address = createAddress({
    describe: hashOfView,
    restore(hash) {
      if (openLink(hash)) return;
      grandTour.stop();
      select(opening);
      if (hash.length > 1) notify(unreadable);
    },
  });

  const grandTour = createGrandTour({
    stops: planGrandTour(),
    onChange: showGrandTour,
    visit({ diagram, index }) {
      const other = diagram !== name;
      if (other) select(diagram);
      visitSight(index, { delay: other && !reducedMotion() ? introduction : 0 });
      // Skipping replaces the motion after onChange has paused the old one.
      if (grandTour.paused) pilot.setPaused(true);
      // Where nothing can be drawn there is no way to travel either.
      if (picture.failed) grandTour.arrived();
    },
  });

  // Drawing --------------------------------------------------------------------------------

  function draw(now) {
    frame = 0;
    if (picture.failed) return;
    if (pilot.motion === 'auto') telling = true;
    pilot.advance(now);
    controls.advance(now);
    const travelling = pilot.moving && !pilot.waiting;
    const more = picture.draw(pilot.view, palette, controls.renderOptions, {
      moving: travelling || controls.playing || quietTimer !== 0,
      ahead: travelling ? pilot.ahead : undefined,
    });
    if (pilot.view !== drawn || controls.playing) address.update();
    if (pilot.view !== drawn) lens.update();
    drawn = pilot.view;
    showMotion();
    if (more || pilot.moving || controls.playing) requestDraw();
  }

  function requestDraw() {
    frame ||= requestAnimationFrame(draw);
  }

  // Draws in the event of the input itself, so that the picture is there with the next
  // frame. Further events before that frame are only added up.
  function drawInput() {
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => {
      quietTimer = 0;
      requestDraw();
    }, quietTime);
    telling = true;
    dismissPassing?.();
    if (inputDrawn) return requestDraw();
    inputDrawn = true;
    requestAnimationFrame(() => { inputDrawn = false; });
    cancelAnimationFrame(frame);
    draw(performance.now());
  }

  function resize() {
    const { clientWidth, clientHeight } = stage;
    if (!clientWidth || !clientHeight) return;
    width = clientWidth;
    height = clientHeight;
    pilot.setAspect(width / height);
    picture.resize(width, height);
    // Drawing before the next frame leaves no moment with an empty canvas.
    cancelAnimationFrame(frame);
    draw(performance.now());
  }

  // Looks for the place that an automatic zoom should head for, on a small copy.
  const sample = Object.assign(document.createElement('canvas'), { height: 64 }).getContext('2d', { willReadFrequently: true });
  function lookAround() {
    const { canvas } = picture;
    if (!canvas || diagrams[name].pattern !== undefined) return undefined;
    const rows = sample.canvas.height, columns = Math.max(16, Math.round(rows * width / height));
    if (sample.canvas.width !== columns) sample.canvas.width = columns;
    sample.imageSmoothingQuality = 'medium';
    sample.drawImage(canvas, 0, 0, columns, rows);
    return findDetail(sample.getImageData(0, 0, columns, rows).data, columns, rows);
  }

  // Shows what moves, on the ruler, among the highlights and on the buttons.
  function showMotion() {
    const { motion, paused, destination, progress } = pilot;
    gauge.show(zoomLevel(pilot.view), telling);
    telling = false;
    sights.update(motion === 'tour' ? destination : undefined, progress, paused);
    const button = action('auto'), running = motion === 'auto';
    button.setAttribute('aria-pressed', String(running));
    setIcon(button.querySelector('svg'), running && !paused ? 'pause' : 'play');
    for (const [key, direction] of [['in', 1], ['out', -1]]) action(key).setAttribute('aria-disabled', String(atLimit(direction)));
  }

  // Whether the exhibit ends here when zooming in (1) or out (-1).
  function atLimit(direction) {
    const { minLevel, maxLevel } = pilot.camera, limit = direction > 0 ? maxLevel : minLevel;
    return limit !== undefined && direction * (Number(limit) - zoomLevel(pilot.view)) < 1e-6;
  }

  function tellLimit(direction) {
    dismissPassing = direction > 0
      ? notify('この図形の拡大はここまでです。', { action: { label: '最初の画面に戻る', onClick: reset } })
      : notify('これ以上は縮小できません。');
  }

  // The opening view of a cluster gets wider as it grows. Until someone moves the picture, it
  // stays in that view. On the way back there, the view of the start is the one to reach.
  let openingView;
  function followGrowth() {
    if (name !== 'dla' || pilot.motion === 'tour') return;
    const before = openingView, { view } = pilot;
    openingView = initialClassicView(name, controls.options);
    const untouched = before && !pilot.motion && view.x === before.x && view.y === before.y && Math.abs(zoomLevel(view) - zoomLevel(before)) < 1e-3;
    if (untouched) pilot.show(name, openingView);
    gauge.setHome(zoomLevel(openingView));
  }

  // Choosing -------------------------------------------------------------------------------

  // Shows an exhibit, at its opening view and with its first options unless they are given.
  function select(next, { options, view = initialClassicView(next, options), palette: given, from } = {}) {
    origin = from;
    resumePlayback = false;
    clearTimeout(quietTimer);
    quietTimer = 0;
    gestures.cancel();
    dismissPassing?.();
    failure.hidden = true;
    const inPanel = element('panel').contains(document.activeElement);
    picture.show(next);
    name = next;
    pilot.show(name, view);
    const hasSettings = controls.select(name, options, { returning: Boolean(origin) });
    openingView = initialClassicView(name, controls.options);
    limitSpeed();
    element('settings').hidden = !hasSettings;
    document.querySelector('[data-show="settings"]').disabled = !hasSettings;
    if (!hasSettings && room.dataset.sheet === 'settings') closeSheet();
    const { label: title, english } = diagrams[name], { minLevel, maxLevel } = pilot.camera;
    document.title = `${title}｜フラクタル探索室`;
    surface.setAttribute('aria-label', `${title}の図`);
    label.show(name);
    setText(element('caption').firstElementChild, title);
    setText(element('caption').lastElementChild, english);
    sights.select(name);
    gauge.select({
      min: minLevel === undefined ? undefined : Number(minLevel), max: maxLevel === undefined ? undefined : Number(maxLevel),
      start: zoomLevel(initialClassicView(name)), sights: diagrams[name].highlights.map(({ zoom }) => zoom),
    });
    gauge.setHome(zoomLevel(openingView));
    setText(action('auto').querySelector('span'), solid() ? '自動で回す' : '自動ズーム');
    showKeys();
    if (given !== undefined && given !== paletteOf(name)) choice = given === suited() ? automatic : given;
    showPalette();
    catalogue.show(name);
    showMotion();
    address.update();
    requestDraw();
    // The control with the focus may have gone with the last exhibit.
    if (inPanel && !element('panel').contains(document.activeElement)) focusOn(element('diagram-name'));
    // The grand tour tells its stops itself, and the page its first exhibit.
    if (!grandTour.active && started) setText(element('announcement'), `${title}、${english}`);
  }

  // Opens an exhibit that someone has chosen.
  function open(next) {
    grandTour.stop();
    address.leave();
    select(next);
    element('panel').scrollTop = 0;
  }

  function openNeighbor(step) {
    const names = Object.keys(diagrams);
    open(names[(names.indexOf(name) + step + names.length) % names.length]);
  }

  // Opens the view that a link describes. Returns whether it does.
  function openLink(hash) {
    const shared = decodeSharedView(hash, diagrams, palettes.length);
    if (!shared) return false;
    grandTour.stop();
    select(shared.diagram, { view: shared.camera, options: shared.options, palette: shared.palette });
    return true;
  }

  function hashOfView() {
    const hash = encodeSharedView(name, palette, pilot.view, controls.options);
    return decodeSharedView(hash, diagrams, palettes.length) ? hash : undefined;
  }

  function choosePalette(next) {
    choice = next;
    writePreference('palette', choice);
    picture.fade();
    showPalette();
    address.update();
    requestDraw();
  }

  function showPalette() {
    palette = paletteOf(name);
    applyTheme(palettes[palette]);
    palettePicker.show(choice, suited());
    lens.update();
  }

  const complex = (re, im, digits) => `${re.toFixed(digits)} ${im < 0 ? '−' : '+'} ${Math.abs(im).toFixed(digits)}i`.replace('-', '−');

  // The exhibit that belongs to a point of the stage: the Julia set of a point of the
  // Mandelbrot set, or the limit set of the group at a point of the Maskit slice, inside of it.
  function exhibitAt([x, y]) {
    const { x: cx, y: cy, level } = panView(pilot.view, pilot.camera, x, y);
    const re = fromViewFixedAt(cx, level), im = fromViewFixedAt(cy, level);
    const digits = Math.min(8, Math.max(3, Math.ceil(2.6 + 0.3 * zoomLevel(pilot.view))));
    if (name === 'mandelbrot') return { name: 'julia', options: { x: cx, y: cy, level }, text: `c = ${complex(re, im, digits)}` };
    const mu = [re, im + maskitCenter];
    if (!insideMaskitSlice(mu)) return undefined;
    // The slice repeats with period 2 in Re μ, so keep Re μ within (−1, 1].
    const { mx, my } = diagrams.kleinian.options;
    const limited = (value, { min, max }) => Math.max(min, Math.min(max, Math.round(value * kleinianScale)));
    return {
      name: 'kleinian', text: `μ = ${complex(...mu, digits)}`,
      options: { preset: kleinianSliceChoice, mx: limited(mu[0] - 2 * Math.round(mu[0] / 2), mx), my: limited(mu[1], my) },
    };
  }

  function openPoint(point) {
    const found = exhibitAt(point), from = { view: pilot.view };
    if (!found) return false;
    ignoreSecondClick();
    grandTour.stop();
    address.leave();
    select(found.name, { options: found.options, from: name === 'mandelbrot' ? from : undefined });
    return true;
  }

  // The second click of a double click must not reach what the first one has brought up.
  let ignoring = false;
  const ignoreSecondClick = () => { ignoring = true; };
  for (const type of ['mousedown', 'click', 'dblclick']) {
    window.addEventListener(type, (event) => {
      if (type === 'mousedown' && event.detail < 2) ignoring = false;
      if (!ignoring || event.detail < 2) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
  }

  // Moving ---------------------------------------------------------------------------------

  // Input on the picture ends whatever moves it.
  function takeOver() {
    dismissPassing?.();
    grandTour.stop();
    pilot.stop();
    showMotion();
    requestDraw();
  }

  function reset() {
    grandTour.stop();
    const view = openingView = initialClassicView(name, controls.options), target = { ...view, zoom: zoomLevel(view) };
    if (Math.abs(zoomLevel(pilot.view) - target.zoom) > 14) {
      // From far away, the opening view fades in instead.
      picture.fade();
      pilot.show(name, view);
    } else pilot.visit(target, { most: longestReset, ...solid() && turning() });
    drawInput();
  }

  // How a solid turns on the way to a highlight, or back to its first side.
  function turning(sight) {
    const { options } = controls, aim = controls.aim(sight), from = { yaw: options.yaw, pitch: options.pitch };
    // The shorter way round.
    const around = (aim.yaw - from.yaw + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    return {
      least: 900,
      onWay(share) {
        const yaw = from.yaw + around * share;
        options.yaw = share === 1 ? aim.yaw : yaw - 2 * Math.PI * Math.round(yaw / (2 * Math.PI));
        options.pitch = from.pitch + (aim.pitch - from.pitch) * share;
        address.update();
      },
    };
  }

  function visitSight(index, more) {
    const sight = diagrams[name].highlights[index];
    if (!sight || picture.failed) return;
    dismissPassing?.();
    pilot.stop();
    pilot.visit(sightTarget(sight, controls.options, pilot.camera), { index, ...solid() && turning(sight), ...more });
    showMotion();
    requestDraw();
  }

  function chooseSight(index) {
    if (pilot.motion === 'tour' && pilot.destination === index && !grandTour.active) togglePause();
    else {
      grandTour.stop();
      controls.stop();
      visitSight(index);
      closeSheet();
    }
  }

  function togglePause() {
    if (grandTour.active) grandTour.togglePause();
    else if (['auto', 'tour'].includes(pilot.motion)) {
      const pausing = !pilot.paused;
      pilot.setPaused(pausing);
      if (pausing) {
        resumePlayback = controls.playing;
        if (resumePlayback) controls.stop();
      } else if (resumePlayback) {
        resumePlayback = false;
        controls.togglePlaying();
      }
      showMotion();
      requestDraw();
    } else controls.togglePlaying();
  }

  function toggleAuto() {
    if (pilot.motion === 'auto') return pilot.paused ? togglePause() : takeOver();
    takeOver();
    const { level, phase } = pilot.view;
    // From elsewhere than the opening view it goes for what is in sight.
    const outside = level < 0n || (level === 0n && phase === 0) || zoomLevel(pilot.view) <= zoomLevel(initialClassicView(name, controls.options)) + 1e-9;
    pilot.startAuto(outside ? zoomTarget(name, controls.options) : undefined);
    closeSheet();
    showMotion();
    requestDraw();
  }

  function showGrandTour() {
    const { active, paused, current } = grandTour, bar = element('tour-bar');
    const button = action('grand-tour');
    button.setAttribute('aria-pressed', String(active));
    keepAwake(active && !paused);
    const focused = bar.contains(document.activeElement);
    if (!active && pilot.motion === 'tour') pilot.stop();
    bar.hidden = !active;
    if (focused && !active) focusOn(button, action('more'), surface);
    if (active) {
      const { label: title, highlights } = diagrams[current.diagram];
      const [main, side, count] = element('grand-tour-status').children;
      setText(main, title);
      setText(side, highlights[current.index].label);
      setText(count, `${grandTour.position + 1} / ${grandTour.total}`);
      const pause = action('grand-tour-pause');
      pause.setAttribute('aria-label', paused ? '続ける' : '一時停止');
      setIcon(pause.querySelector('svg'), paused ? 'play' : 'pause');
      if (pilot.motion === 'tour' && pilot.paused !== paused) pilot.setPaused(paused);
    }
    if (name) showMotion();
    requestDraw();
  }

  const gestures = setupGestures(surface, {
    picking: () => controls.picking,
    frame(clientX, clientY) {
      const { left, top } = stage.getBoundingClientRect();
      if (comparing()) {
        // Each of the three clusters has a picture of its own.
        const panels = dlaPanels(width, height), localX = clientX - left, localY = clientY - top;
        const panel = panels.find(({ x, y, width, height }) => localX >= x && localX < x + width && localY >= y && localY < y + height) ?? panels[1];
        return { x: left + panel.x + panel.width / 2, y: top + panel.y + panel.height / 2, size: Math.max(1, Math.min(panel.width, panel.height)) };
      }
      return { x: left + width / 2, y: top + height / 2, size: height };
    },
    onGrab() {
      if (!controls.picking) takeOver();
    },
    onPan(x, y, mouse) {
      // A mouse turns a solid as if it were held in front; a finger moves its near side.
      pilot.pan(x, solid() && mouse ? -y : y);
      drawInput();
      telling = false;
    },
    onGlide(x, y, mouse) {
      pilot.glide(x, solid() && mouse ? -y : y);
      requestDraw();
    },
    onZoom(levels, x, y) {
      pilot.zoom(levels, ...place(x, y));
      drawInput();
    },
    onSpin(pace, x, y) {
      pilot.spin(pace, ...place(x, y));
      requestDraw();
    },
    onWheel(levels, x, y) {
      grandTour.stop();
      pilot.zoomToward(levels, ...place(x, y));
      drawInput();
    },
    onStep(levels, x, y) {
      if (controls.picking) return;
      grandTour.stop();
      pilot.zoomSmoothly(levels, ...place(x, y), 320);
      drawInput();
    },
    onTap(x, y) {
      if (controls.picking) controls.pick([x, y]);
    },
  });

  // A solid stays in the middle.
  const place = (x, y) => solid() ? [0, 0] : [x, y];

  // Controls -------------------------------------------------------------------------------

  const closeSheet = () => showSheet(undefined);
  const topicButton = (topic) => document.querySelector(`[data-show="${topic}"]`);

  function cancelPicking() {
    controls.stopPicking();
    focusOn(document.querySelector('#exhibit-controls [data-action$="-pick"]'), surface);
  }

  // On small screens a part of the label opens below the picture.
  function showSheet(topic) {
    const last = room.dataset.sheet, panel = element('panel');
    if (topic === last) return;
    const focused = panel.contains(document.activeElement);
    if (topic) room.dataset.sheet = topic;
    else delete room.dataset.sheet;
    for (const button of document.querySelectorAll('[data-show]')) {
      button.setAttribute('aria-expanded', String(button.dataset.show === topic));
    }
    if (topic) {
      panel.scrollTop = 0;
      focusOn(panel);
    } else if (focused) focusOn(topicButton(last));
  }

  function showPanel(open) {
    room.dataset.panel = open ? 'open' : 'closed';
    action('panel').setAttribute('aria-expanded', String(open));
  }

  function toggleMenu(open = !element('tools').classList.contains('open')) {
    const tools = element('tools');
    // A dialog gives the focus back to where it was, so the menu must not keep it.
    if (!open && tools.classList.contains('open') && tools.contains(document.activeElement)) focusOn(action('more'));
    tools.classList.toggle('open', open);
    action('more').setAttribute('aria-expanded', String(open));
  }

  const commands = {
    reset,
    auto: toggleAuto,
    catalogue: () => catalogue.open(),
    nameplate: () => catalogue.open(),
    previous: () => openNeighbor(-1),
    next: () => openNeighbor(1),
    save: () => saving.open(),
    record: () => recording.toggle(),
    share: () => sharing.open(),
    fullscreen: () => fullscreen.toggle(),
    help: () => element('help-dialog').showModal(),
    more: () => toggleMenu(),
    pause: togglePause,
    panel() {
      if (fullscreen.active) return;
      // On small screens there are parts of it to open instead.
      if (isShown(topicButton('about'))) return showSheet(room.dataset.sheet ? undefined : 'about');
      const open = room.dataset.panel === 'closed';
      if (!open && element('panel').contains(document.activeElement)) focusOn(action('panel'));
      showPanel(open);
      writePreference('panel', open);
    },
    palette() {
      choosePalette((palette + 1) % palettes.length);
      notify(`配色：${palettes[palette].label}`, { time: 1800 });
    },
    'grand-tour'() {
      if (grandTour.active) grandTour.stop();
      else {
        controls.stopPicking();
        controls.stop();
        closeSheet();
        address.leave();
        grandTour.start(name);
      }
    },
    'grand-tour-pause': () => grandTour.togglePause(),
    'grand-tour-skip': () => grandTour.skip(),
    'grand-tour-stop': () => grandTour.stop(),
    retry() {
      failure.hidden = true;
      picture.retry();
      surface.focus({ preventScroll: true });
    },
    sight: chooseSight,
    zoom(direction) {
      if (atLimit(direction)) return tellLimit(direction);
      grandTour.stop();
      pilot.zoomSmoothly(direction * zoomStep);
      drawInput();
    },
    move([x, y], far) {
      moveBy(x * keyStep * (far ? 4 : 1), y * keyStep * (far ? 4 : 1));
    },
    left: () => moveBy(-buttonMove, 0),
    right: () => moveBy(buttonMove, 0),
    up: () => moveBy(0, buttonMove),
    down: () => moveBy(0, -buttonMove),
  };

  function moveBy(x, y) {
    grandTour.stop();
    pilot.slide(x, y);
    drawInput();
  }

  room.addEventListener('click', ({ target }) => {
    const button = target.closest('[data-action], [data-show]');
    if (!button || button.disabled) {
      if (!target.closest('.tools')) toggleMenu(false);
      return;
    }
    const { action, show } = button.dataset;
    if (action !== 'more') toggleMenu(false);
    if (show) showSheet(room.dataset.sheet === show ? undefined : show);
    else commands[action]?.();
  });

  for (const type of ['input', 'click']) {
    element('exhibit-controls').addEventListener(type, ({ target }) => {
      if (target.closest('button, input, select')) grandTour.stop();
    });
  }

  // The two zoom buttons make a step, or zoom on while they are held.
  for (const [key, direction] of [['in', 1], ['out', -1]]) {
    const button = action(key);
    let timer, held;
    const let_go = () => {
      clearTimeout(timer);
      if (held && pilot.motion === 'cruise') takeOver();
    };
    button.addEventListener('pointerdown', ({ button, pointerType, ctrlKey }) => {
      if (button !== 0 || (pointerType === 'mouse' && ctrlKey)) return;
      held = false;
      timer = setTimeout(() => {
        held = true;
        takeOver();
        pilot.cruise(direction * holdSpeed);
        requestDraw();
      }, 350);
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, let_go);
    window.addEventListener('blur', let_go);
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    button.addEventListener('click', ({ detail }) => {
      // The click after a hold is no step. A click by the keyboard has no detail.
      if (!held || !detail) commands.zoom(direction);
      held = false;
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || dialogOpen()) return;
    const { target, key } = event;
    if (key === 'Escape') {
      if (controls.picking) cancelPicking();
      else if (element('tools').classList.contains('open')) toggleMenu(false);
      else if (room.dataset.sheet) closeSheet();
      else if (!fullscreen.leave() && !grandTour.active) return;
      else grandTour.stop();
      event.preventDefault();
      return;
    }
    if (controls.picking && target === surface) {
      if (key === 'Enter') {
        event.preventDefault();
        if (!event.repeat) controls.pick(lens.point);
        return;
      }
      lens.center();
    }
    if (target.closest('select, textarea, input:not([type="range"], [type="radio"], [type="checkbox"])')) return;
    const found = commandOf(event);
    if (!found || (found.letter && !letters)) return;
    // The arrows and the space bar keep their meaning on buttons and lists.
    if (found.place && target !== document.body && target !== surface && target.tabIndex >= 0) return;
    if (found.sign && !letters && target !== surface) return;
    event.preventDefault();
    if (event.repeat && !['zoom', 'move'].includes(found.command)) return;
    commands[found.command](found.value, found.far);
  });

  const fillSpeed = setupRange(speedInput);
  function showSpeed() {
    fillSpeed();
    const speed = `${(10 ** speedInput.valueAsNumber).toLocaleString('ja-JP', { maximumSignificantDigits: 2 })}×`;
    setText(element('auto-speed-value'), speed);
    speedInput.setAttribute('aria-valuetext', `標準の${speed.slice(0, -1)}倍`);
  }
  // The chosen speed stays, also while an exhibit that would flash allows less.
  let wishedSpeed = speedInput.value;
  speedInput.addEventListener('input', () => {
    wishedSpeed = speedInput.value;
    showSpeed();
  });
  function limitSpeed() {
    speedInput.max = String(Math.round(20 * Math.log10(diagrams[name].maxSpeed ?? 10)) / 20);
    speedInput.value = wishedSpeed;
    showSpeed();
  }

  // The tooltips of the buttons tell the keys.
  function showKeys() {
    for (const [[key], text, command] of shortcuts) {
      const button = command && action(command);
      if (!button || button.disabled) continue;
      const name = command === 'auto' ? solid() ? '自動で回す' : '自動ズーム' : command === 'fullscreen' && fullscreen.active ? '全画面を終了' : text;
      button.title = letters || !/[A-Z]/.test(key) ? `${name}（${key}）` : name;
    }
  }
  for (const [name, text] of [['in', '拡大（+）'], ['out', '縮小（−）'], ['previous', '前の図形（[）'], ['next', '次の図形（]）']]) action(name).title = text;
  for (const [name, text] of [['left', '左へ'], ['right', '右へ'], ['up', '上へ'], ['down', '下へ']]) action(name).title = `${text}動かす`;
  fillHelp(element('help-content'), {
    letters,
    onLetters(value) {
      letters = value;
      writePreference('letter-keys', value);
      showKeys();
    },
  });

  // The hint of the first visit goes with the first movement.
  function hint() {
    const kind = solid() ? 'solid' : 'flat', seen = readPreference('hints', []);
    if (seen.includes(kind) || grandTour.active || notice.shown) return;
    writePreference('hints', [...seen, kind]);
    const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
    dismissPassing = notify(touch
      ? `1本指で${solid() ? '回転' : '移動'}、2本指で拡大できます。`
      : `ドラッグで${solid() ? '回転' : '移動'}、ホイールで拡大できます。`, { time: 9000 });
  }

  // Start ----------------------------------------------------------------------------------

  showPanel(readPreference('panel', true));
  showSheet(undefined);
  new ResizeObserver(resize).observe(stage);
  // Moving the window to another screen can change the pixels without changing the size.
  (function watchPixels() {
    matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => {
      resize();
      watchPixels();
    }, { once: true });
  })();
  if (!openLink(location.hash)) {
    select(opening);
    if (location.hash.length > 1) notify(unreadable);
  }
  started = true;
  new MutationObserver(() => {
    if (picture.settled) hint();
  }).observe(stage, { attributeFilter: ['data-state'] });
}

try {
  explore();
} catch (error) {
  console.error(error);
  stage.dataset.state = 'failed';
  setText(element('failure-text'), 'このブラウザーでは図形を描けません。新しいブラウザーで開いてください。');
  failure.hidden = false;
}
