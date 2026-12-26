import { diagrams, initialExhibitOptions } from '../diagrams/diagram-catalog.js';
import { fordCircle } from '../diagrams/circle-packings.js';
import { kleinianSliceChoice } from '../diagrams/kleinian.js';
import { flows } from '../diagrams/flows.js';
import { advanceCurvePlayback } from './curve-playback.js';
import { setupDlaControls } from './dla-controls.js';
import { actionButton, choiceField, el, playerField, rangeField, setText } from './elements.js';
import { optionTexts } from './option-texts.js';

const trajectoryTime = 12000; // ms to play a trajectory from the start to the end
const exposureRate = 18; // orbits of the Buddhabrot per ms of its playback
const turnPerScreen = 3.8; // radians for a drag over the height of the screen
const customPoint = 'custom';

// The settings of the exhibit on show, and the state behind them: its options.
//   redraw(other)          the options have changed; `other` tells that this makes the
//                          exhibit another one, instead of changing it a little
//   resetView()            the exhibit has changed so much that it starts over
//   visit(target)          moves to a place of the exhibit
//   onPicking(on, hint)    the next click on the picture chooses a point, or no longer does
//   openPoint(point)       shows the exhibit that belongs to a point. Returns whether there is one
//   returnToMandelbrot()   goes back to where that point was chosen
export function setupExhibitControls(root, {
  redraw, resetView, visit, onPicking, openPoint, returnToMandelbrot,
}) {
  let name;
  let options;
  let fields = {};
  let playing = false;
  let lastTime;
  let picking = false;
  let dla;

  function set(key, value) {
    options[key] = value;
    if (key === 'generation' && playing) options.progress = 0;
    if (key === 'depth' && value === 0 && options.inside) setInside(false);
    redraw(Boolean(diagrams[name].options[key].choices));
  }

  // The options that the catalog or the table of texts gives a name.
  function namedFields() {
    return Object.entries(diagrams[name].options ?? {}).flatMap(([key, { choices, min, max, integer, ...option }]) => {
      const texts = optionTexts[name]?.[key] ?? (option.label ? option : undefined);
      if (!texts) return [];
      const shared = { id: `${name}-${key}`, label: texts.label, value: options[key] };
      const field = choices
        ? choiceField({ ...shared, choices, onChange: (value) => set(key, value) })
        : rangeField({
          ...shared, min, max, step: integer ? 1 : (max - min) / 200,
          format: texts.format ?? (key === 'depth' ? diagrams[name].depthValue : undefined),
          onInput: (value) => set(key, value),
        });
      fields[key] = field;
      return [field.element];
    });
  }

  // Everything that runs over time has the same slider with a button to play it. The slider
  // counts whole units of `unit`.
  function player(action, labels, { key, unit, ...range }) {
    const field = playerField({
      action, labels, value: Math.round(options[key] / unit), ...range,
      onToggle: () => setPlaying(!playing),
      onInput(value) {
        setPlaying(false);
        options[key] = value * unit;
        redraw();
      },
    });
    fields[key] = { ...field, set: (value) => field.set(Math.round(value / unit)) };
    return field.element;
  }

  const special = {
    mandelbrot: () => [pickButton('julia-pick', '点を選んでジュリア集合を見る'),
      el('p', { class: 'hint' }, '点 c ごとに、z² + c のジュリア集合の形が変わります。')],
    maskit: () => [pickButton('maskit-pick', '点を選んで極限集合を見る'),
      el('p', { class: 'hint' }, '塗られた範囲の点 μ を選ぶと、その群の極限集合を描きます。')],
    julia() {
      const { presets } = diagrams.julia;
      const field = choiceField({
        id: 'julia-preset', label: 'ジュリア集合の形', menu: true,
        choices: { ...presets.map(({ label }) => label), [customPoint]: '一覧にない点' },
        onChange(index) {
          if (presets[index]) {
            options = { ...presets[index].options };
            resetView();
          }
          updateJulia();
        },
      });
      fields.preset = field;
      return [field.element];
    },
    kleinian() {
      // A group picked on the Maskit slice is listed only while it is shown.
      fields.preset.hide(kleinianSliceChoice, options.preset !== kleinianSliceChoice);
      return [];
    },
    buddha: () => [player('buddha-play', ['積算を再生', '積算を止める'], {
      id: 'buddha-samples', label: '試した軌道の数', key: 'samples', unit: 1000,
      min: diagrams.buddha.options.samples.min / 1000, max: diagrams.buddha.options.samples.max / 1000,
      format: (thousands) => (thousands * 1000).toLocaleString('ja-JP'),
    })],
    ford: () => [fordForm()],
    dla: () => dla.build(),
    menger() {
      fields.inside = actionButton({ action: 'sponge-inside', label: '', onClick() {
        if (!options.inside && !options.depth) options.depth = 1;
        setInside(!options.inside);
        resetView();
      } });
      return [fields.inside];
    },
  };

  function pickButton(action, label) {
    fields.pick = actionButton({ action, label, pressed: false, onClick: () => setPicking(!picking) });
    return fields.pick;
  }

  function fordForm() {
    const { numerator, denominator, maxDenominator } = diagrams.ford.fraction;
    const input = (id, value, min) => el('input', { id, type: 'number', step: 1, min, max: maxDenominator, value, required: true });
    const top = input('ford-numerator', numerator, 0), bottom = input('ford-denominator', denominator, 1);
    const field = (label, control) => el('label', { class: 'field' }, el('span', {}, label), control);
    const form = el('form', { class: 'group' },
      el('div', { class: 'pair' }, field('分子', top), field('分母', bottom)),
      el('button', { type: 'submit', class: 'button' }, 'この分数の接点へ'));
    form.addEventListener('input', () => top.setCustomValidity(''));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      let p = top.valueAsNumber, q = bottom.valueAsNumber;
      if (p > q) {
        top.setCustomValidity('分子は分母以下の整数にしてください。');
        top.reportValidity();
        return;
      }
      let a = p, b = q;
      while (b) [a, b] = [b, a % b];
      p /= a;
      q /= a;
      visit({ x: fordCircle(p, q).x, y: -0.75, zoom: Math.max(1, Math.log2(q ** 2 / 2)) });
    });
    return form;
  }

  function progressFields() {
    if (diagrams[name].trajectory) {
      const { duration } = flows[name];
      return [player('path-play', ['軌道を再生', '一時停止'], {
        id: 'trajectory-progress', label: '軌道の時刻', key: 'progress', unit: 1 / (duration * 10),
        min: 0, max: duration * 10, format: (tenths) => `t = ${(tenths / 10).toFixed(1)}`,
      })];
    }
    if (options?.progress === undefined) return [];
    const { choices } = diagrams[name].options.playback;
    const mode = choiceField({ id: 'path-playback', label: '描き終えたら', choices, value: options.playback, onChange(value) {
      options.playback = value;
      redraw();
    } });
    fields.playback = mode;
    return [
      player('path-play', ['線を描く', '一時停止'], {
        id: 'path-progress', label: '線を描く', key: 'progress', unit: 0.01, min: 0, max: 100, format: (percent) => `${percent}%`,
      }),
      mode.element,
    ];
  }

  function updateJulia() {
    const index = diagrams.julia.presets.findIndex(({ options: { x, y, level } }) =>
      x === options.x && y === options.y && level === options.level);
    fields.preset.hide(customPoint, index !== -1);
    fields.preset.set(index === -1 ? customPoint : index);
  }

  // Shows the values of the options that something else than their control has changed.
  function update() {
    for (const [key, field] of Object.entries(fields)) if (field.set && options[key] !== undefined && name !== 'julia') field.set(options[key]);
    if (name === 'julia') updateJulia();
    if (name === 'menger') {
      setText(fields.inside.lastChild, options.inside ? '立方体の外へ出る' : '穴の中に入る');
    }
    if (name === 'dla') dla.update();
  }

  function setInside(inside) {
    const { yaw, pitch } = diagrams[name].options;
    Object.assign(options, { yaw: inside ? 0.4 : yaw.initial, pitch: inside ? -0.22 : pitch.initial });
    if (diagrams[name].options.inside) options.inside = Number(inside);
    update();
  }

  function setPlaying(value) {
    if (value) {
      // Playing again from the end starts over.
      if (options.progress === 1) options.progress = 0;
      if (name === 'buddha' && options.samples >= diagrams.buddha.options.samples.max) options.samples = diagrams.buddha.options.samples.min;
    }
    playing = value;
    lastTime = undefined;
    (fields.progress ?? fields.samples)?.setPlaying(value);
    redraw();
  }

  function setPicking(value, hint) {
    if (picking === value && !hint) return;
    picking = value;
    fields.pick?.setAttribute('aria-pressed', String(value));
    onPicking(value, hint ?? (matchMedia('(hover: none) and (pointer: coarse)').matches
      ? '図を動かして中央に合わせ、小窓を押してください。'
      : '点を選ぶと、小窓に見えている図形が開きます。'));
  }

  function advance(elapsed) {
    if (name === 'buddha') {
      const { max } = diagrams.buddha.options.samples;
      options.samples = Math.min(max, options.samples + Math.round(exposureRate * elapsed));
      if (options.samples === max) setPlaying(false);
    } else {
      const { trajectory, options: { generation } } = diagrams[name];
      if (!advanceCurvePlayback(options, generation, elapsed, trajectory ? trajectoryTime : undefined)) setPlaying(false);
    }
    update();
  }

  dla = setupDlaControls({ options: () => options, redraw, resetView });

  return {
    // Shows the settings of an exhibit. `returning` offers the way back to the Mandelbrot set.
    select(exhibit, nextOptions, { returning } = {}) {
      setPicking(false);
      dla.stop();
      playing = false;
      name = exhibit;
      options = nextOptions ?? initialExhibitOptions(name);
      fields = {};
      const named = namedFields();
      const elements = [...(special[name]?.() ?? []), ...progressFields(), ...(name === 'dla' ? [] : named)];
      if (returning) elements.push(actionButton({ action: 'julia-back', label: '元のマンデルブロ集合へ戻る', onClick: returnToMandelbrot }));
      root.replaceChildren(...elements);
      update();
      return elements.length > 0;
    },
    get options() { return options; },
    get renderOptions() {
      return name === 'dla' && dla.highlightFrom !== undefined ? { ...options, highlightFrom: dla.highlightFrom } : options;
    },
    showMeasure(measures) {
      if (name === 'dla') dla.showMeasure(measures);
    },
    get picking() { return picking; },
    stopPicking: () => setPicking(false),
    pick(point) {
      if (!openPoint(point)) setPicking(true, '境界より上の、塗られた範囲の点を選んでください。');
    },
    // Whether something runs by itself, so that every frame has to be drawn.
    get playing() { return playing || dla.playing; },
    togglePlaying() {
      if (name === 'dla') dla.toggle();
      else if (fields.progress ?? fields.samples) setPlaying(!playing);
      else return false;
      return true;
    },
    stop() {
      if (playing) setPlaying(false);
      dla.stop();
    },
    // Moves the running playback on to the time `now` in ms.
    advance(now) {
      const elapsed = lastTime === undefined ? 0 : Math.min(100, Math.max(0, now - lastTime));
      lastTime = playing || dla.playing ? now : undefined;
      if (dla.playing) dla.advance(elapsed);
      else if (playing) advance(elapsed);
    },
    turn(screenX, screenY) {
      const { yaw, pitch } = diagrams[name].options;
      const whole = yaw.max - yaw.min, next = options.yaw + screenX * turnPerScreen;
      options.yaw = ((next - yaw.min) % whole + whole) % whole + yaw.min;
      options.pitch = Math.min(pitch.max, Math.max(pitch.min, options.pitch - screenY * turnPerScreen));
    },
    // Prepares a solid for a highlight, or for the first view without one. Returns the
    // angles to turn to.
    aim(highlight) {
      const { yaw, pitch } = diagrams[name].options;
      if (name === 'menger') {
        const inside = diagrams.menger.highlights.indexOf(highlight) === 1;
        if (inside && options.depth === 0) options.depth = 1;
        if (Boolean(options.inside) !== inside) setInside(inside);
        if (inside) return { yaw: options.yaw, pitch: options.pitch };
      }
      return { yaw: highlight?.aim?.yaw ?? yaw.initial, pitch: highlight?.aim?.pitch ?? pitch.initial };
    },
  };
}
