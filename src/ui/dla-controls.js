import { diagrams, dlaModelMaxParticles, dlaModelParticles, dlaModels } from '../diagrams/diagram-catalog.js';
import { dlaMeasureMinParticles } from '../diagrams/dla-dimension.js';
import { actionButton, checkField, choiceField, el, playerField, rangeField, setText } from './elements.js';

const highlightTime = 450; // ms for which new particles stay marked
const speeds = [10, 20, 30, 60, 120, 250, 500, 1000, 2000, 3000, 6000]; // particles per second
const clusterColors = { 0: 'クラスターごと', 1: '中心からの距離', 2: 'クラスターの大きさ' };
const format = (value) => value.toLocaleString('ja-JP');

// The settings of the diffusion-limited aggregation: its growth over time, the models with
// their parameters, and the measured dimension. options() returns the present options.
export function setupDlaControls({ options, redraw, resetView }) {
  const limits = diagrams.dla.options;
  let fields;
  let playing = false;
  let speed = 5;
  let fraction = 0;
  let highlightFrom;
  let highlightTimer = 0;

  const maxParticles = () => dlaModelMaxParticles[options().model];
  const clustering = () => options().model === dlaModels.cca;

  function setPlaying(value) {
    playing = value;
    fraction = 0;
    fields?.particles.setPlaying(value);
    redraw();
  }

  function setCount(count, mark = false) {
    const current = options(), previous = current.particles;
    current.particles = Math.max(limits.particles.min, Math.min(maxParticles(), count));
    clearTimeout(highlightTimer);
    highlightFrom = undefined;
    if (mark && current.showRecent && current.particles > previous) {
      // While it grows, the particles of the last moments are marked, not only the newest.
      highlightFrom = Math.max(0, Math.min(previous, current.particles - (playing ? speeds[speed] * highlightTime / 1000 : 1)));
      highlightTimer = setTimeout(() => {
        highlightFrom = undefined;
        redraw();
      }, highlightTime);
    }
    update();
    redraw();
  }

  function seek(count, mark) {
    if (playing) setPlaying(false);
    setCount(count, mark);
  }

  function set(key, value) {
    options()[key] = value;
    highlightFrom = undefined;
    if (key === 'model') {
      setPlaying(false);
      options().particles = dlaModelParticles[value];
    }
    update();
    if (key === 'model') resetView();
    else redraw();
  }

  function build() {
    const choice = (key, id, label, more) => choiceField({ id, label, choices: limits[key].choices, value: options()[key], onChange: (value) => set(key, value), ...more });
    const range = (key, id, label, text) => rangeField({ id, label, ...limits[key], step: key === 'stick' ? 5 : 1, value: options()[key], format: text, onInput: (value) => set(key, value) });
    const seed = el('input', { id: 'dla-seed', type: 'number', step: 1, min: limits.seed.min, max: limits.seed.max });
    seed.addEventListener('change', () => {
      const { min, max } = limits.seed, value = Math.round(seed.valueAsNumber);
      set('seed', Number.isNaN(value) ? options().seed : Math.max(min, Math.min(max, value)));
      seed.value = options().seed;
    });
    fields = {
      particles: playerField({
        id: 'dla-timeline', action: 'dla-play', labels: ['成長を再生', '成長を止める'], label: '粒子の数',
        min: limits.particles.min, max: limits.particles.max, value: options().particles, format: countText,
        onToggle() {
          if (!playing && options().particles >= maxParticles()) setCount(limits.particles.min);
          setPlaying(!playing);
        },
        onInput: (value) => seek(value),
      }),
      back: actionButton({ action: 'dla-back', label: '1つ戻す', onClick: () => seek(options().particles - 1) }),
      step: actionButton({ action: 'dla-step', label: '1つ進める', onClick: () => seek(options().particles + 1, true) }),
      reset: actionButton({ action: 'dla-reset', label: '最初に戻す', onClick: () => seek(limits.particles.min) }),
      speed: rangeField({
        id: 'dla-speed', label: '成長の速さ', min: 0, max: speeds.length - 1, value: speed,
        format: speedText, onInput: (value) => { speed = value; },
      }),
      model: choice('model', 'dla-model', '成長モデル', { menu: true }),
      stick: range('stick', 'dla-stick', '付着する確率', (value) => `${value}%`),
      eta: range('eta', 'dla-eta', '電位の指数 η', (value) => (value / 10).toFixed(1)),
      shape: choice('shape', 'dla-shape', '核の形'),
      compare: checkField({ id: 'dla-compare', label: '3つの核の形を並べて比べる', checked: options().compare, onChange: (value) => set('compare', Number(value)) }),
      color: choice('color', 'dla-color', '色分け', { menu: true }),
      showRecent: checkField({ id: 'dla-recent', label: '新しい粒子を目立たせる', checked: options().showRecent, onChange: (value) => set('showRecent', Number(value)) }),
      seed,
      dice: actionButton({ action: 'dla-dice', label: '別の成長を見る', onClick: () => set('seed', crypto.getRandomValues(new Uint32Array(1))[0]) }),
      hint: el('p', { class: 'hint' }),
      dimension: el('dd', { id: 'dla-dimension' }),
      clusters: el('dd', { id: 'dla-clusters' }),
      note: el('p', { class: 'hint', id: 'dla-dimension-note' }),
    };
    return [
      fields.particles.element, el('div', { class: 'pair' }, fields.back, fields.step, fields.reset), fields.speed.element,
      fields.model.element, fields.hint, fields.stick.element, fields.eta.element,
      fields.compare.element, fields.shape.element, fields.color.element, fields.showRecent.element,
      el('div', { class: 'pair' }, el('label', { class: 'field' }, el('span', {}, '乱数の種'), seed), fields.dice),
      el('dl', { class: 'facts' }, el('dt', {}, 'フラクタル次元'), fields.dimension, el('dt', { hidden: true }, 'クラスター'), fields.clusters), fields.note,
    ];
  }

  const speedText = (index) => `毎秒${format(speeds[index])}${clustering() ? '回' : '個'}`;

  // The particles of the seed are not counted among those that have joined it.
  function countText(count) {
    if (clustering()) return `${format(count - 1)}回`;
    return format(options().shape || options().compare ? count - 1 : count);
  }

  function update() {
    if (!fields) return;
    const { particles, model, stick, eta, shape, compare, color, showRecent, seed } = options();
    const clusters = clustering();
    // The slower models stop earlier; keep the slider inside the range of the present one.
    fields.particles.limit(limits.particles.min, maxParticles());
    fields.particles.set(particles);
    fields.particles.rename(clusters ? '合体の回数' : shape || compare ? '加えた粒子の数' : '粒子の数');
    fields.speed.set(speed);
    // A disabled button would lose the focus. These do nothing more at their ends.
    fields.back.setAttribute('aria-disabled', String(particles <= limits.particles.min));
    fields.step.setAttribute('aria-disabled', String(particles >= maxParticles()));
    fields.model.set(model);
    fields.stick.set(stick);
    fields.eta.set(eta);
    fields.shape.set(shape);
    fields.compare.set(compare);
    fields.showRecent.set(showRecent);
    fields.color.setChoices(clusters ? clusterColors : limits.color.choices);
    fields.color.set(color);
    if (document.activeElement !== fields.seed) fields.seed.value = seed;
    fields.stick.element.hidden = model !== dlaModels.walk;
    fields.eta.element.hidden = model !== dlaModels.dbm;
    // Clusters of clusters have no seed and no single newly attached particle.
    fields.shape.element.hidden = clusters || Boolean(compare);
    fields.compare.element.hidden = fields.showRecent.element.hidden = clusters;
    setText(fields.hint, {
      [dlaModels.dbm]: '枝先の電位の η 乗に比例する確率で伸びます。η が 0 なら塊に、1 ならDLAと同じ性質に、大きくすると稲妻のような形になります。',
      [dlaModels.cca]: '箱の中の10,000粒子がクラスターごとに動き、触れると合体します。箱の端は反対側とつながっています。粒子が密なので、次元は、まばらな場合のシミュレーションで知られる約1.44より大きめに出ます。',
    }[model] ?? '');
  }

  function showMeasure(measures) {
    if (!fields) return;
    const names = limits.shape.choices, single = measures.length === 1;
    const read = ({ dimension }) => dimension === undefined ? '計測待ち' : `約 ${dimension.toFixed(2)}`;
    setText(fields.dimension, measures.map((measure) => single ? read(measure) : `${names[measure.shape]} ${read(measure)}`).join('、'));
    const { clusters, largest } = measures[0] ?? {};
    fields.clusters.previousSibling.hidden = fields.clusters.hidden = clusters === undefined;
    if (clusters !== undefined) setText(fields.clusters, `${format(clusters)}個、最大のもので${format(largest)}粒子`);
    setText(fields.note, measures.some(({ dimension }) => dimension !== undefined)
      ? '幅 r の正方形に入る粒子の数 N が r の D 乗に比例するとして、次元 D を求めます。平面のDLAでは約1.71です。'
      : `${clusters === undefined ? '付着した粒子' : '最大のクラスター'}が${dlaMeasureMinParticles}粒子以上になると計測します。`);
  }

  return {
    build,
    update,
    showMeasure,
    get playing() { return playing; },
    get highlightFrom() { return highlightFrom; },
    toggle: () => fields.particles.button.click(),
    stop() {
      if (playing) setPlaying(false);
      clearTimeout(highlightTimer);
      highlightFrom = undefined;
    },
    advance(elapsed) {
      fraction += speeds[speed] * elapsed / 1000;
      const added = Math.floor(fraction);
      if (!added) return;
      fraction -= added;
      setCount(options().particles + added, true);
      if (options().particles >= maxParticles()) setPlaying(false);
    },
  };
}
