import { diagrams, dlaModelMaxParticles, dlaModels } from '../diagrams/diagram-catalog.js';
import { dlaMeasureMinParticles } from '../diagrams/dla-dimension.js';
import { setInputRange, setSelectChoices } from './form-inputs.js';

const dlaTickMs = 100;
const dlaHighlightMs = 450;
const dlaSeriesColors = ['#a7f0e8', '#f5c26b', '#f58f9d'];
const ccaColorChoices = { 0: 'クラスターごと', 1: '中心からの距離', 2: 'クラスターの大きさ' };

// The controls of the DLA exhibit: growth playback, the timeline, the model settings and
// the measured dimension. options() returns the exhibit's current options.
export function setupDlaControls(root, { options, requestDraw, invalidateRaster, updateCanvasLabel }) {
  let dlaTimer = 0;
  let dlaHighlightTimer = 0;
  let dlaHighlightFrom;

  const dlaOptions = root.querySelector('#dla-options');
  const dlaSeed = root.querySelector('#dla-seed');
  const dlaShape = root.querySelector('#dla-shape');
  const dlaParticles = root.querySelector('#dla-particles');
  const dlaPlay = dlaOptions.querySelector('[data-action="dla-play"]');
  const dlaSpeed = root.querySelector('#dla-speed');
  const dlaSpeedValue = root.querySelector('#dla-speed-value');
  const dlaTimeline = root.querySelector('#dla-timeline');
  const dlaBack = dlaOptions.querySelector('[data-action="dla-back"]');
  const dlaStep = dlaOptions.querySelector('[data-action="dla-step"]');
  const dlaRecent = root.querySelector('#dla-recent');
  const dlaCompare = root.querySelector('#dla-compare');
  const dlaStick = root.querySelector('#dla-stick');
  const dlaStickValue = root.querySelector('#dla-stick-value');
  const dlaColor = root.querySelector('#dla-color');
  const dlaModel = root.querySelector('#dla-model');
  const dlaStickControl = root.querySelector('#dla-stick-control');
  const dlaEtaControl = root.querySelector('#dla-eta-control');
  const dlaEta = root.querySelector('#dla-eta');
  const dlaEtaValue = root.querySelector('#dla-eta-value');
  const dlaModelHint = root.querySelector('#dla-model-hint');
  const dlaCcaHint = root.querySelector('#dla-cca-hint');
  const dlaCcaStatus = root.querySelector('#dla-cca-status');
  const dlaDimension = root.querySelector('#dla-dimension');
  const dlaDimensionNote = root.querySelector('#dla-dimension-note');

  const dlaLimits = diagrams.dla.options;
  setInputRange(dlaSeed, dlaLimits.seed);
  setInputRange(dlaTimeline, dlaLimits.particles);
  setInputRange(dlaStick, dlaLimits.stick);
  setInputRange(dlaEta, dlaLimits.eta);
  setSelectChoices(dlaShape, dlaLimits.shape.choices);
  setSelectChoices(dlaColor, dlaLimits.color.choices);
  setSelectChoices(dlaModel, dlaLimits.model.choices);

  function showMeasure(measures) {
    const shapeLabels = dlaLimits.shape.choices;
    const measured = measures.filter(({ dimension }) => dimension !== undefined);
    const cca = measures[0]?.clusters !== undefined;
    const waitingText = cca
      ? `最大のクラスターが${dlaMeasureMinParticles}粒子以上になると計測します`
      : `付着した粒子が${dlaMeasureMinParticles}個以上になると計測します`;
    dlaCcaStatus.hidden = !cca;
    if (cca) {
      const { clusters, largest } = measures[0];
      dlaCcaStatus.textContent = `クラスター ${clusters.toLocaleString('ja-JP')} 個、最大 ${largest.toLocaleString('ja-JP')} 粒子`;
    }
    const single = measures.length === 1;
    dlaDimension.replaceChildren(...measures.map(({ shape, dimension }) => {
      const span = document.createElement('span');
      span.style.setProperty('--series', dlaSeriesColors[shape]);
      const value = dimension === undefined ? '計測待ち' : `D ≈ ${dimension.toFixed(2)}`;
      span.textContent = single ? value : `${shapeLabels[shape]} ${value}`;
      return span;
    }));
    // The dimension is shown as a number only; see the design policy in README.md.
    dlaDimensionNote.textContent = measured.length
      ? '正方形の窓の幅 r と、その中の粒子数 N の関係 N ∝ r^D から次元 D を求めます。平面のDLAでは約1.71です。'
      : waitingText;
  }

  function setPlaying(value) {
    clearTimeout(dlaTimer);
    dlaTimer = value ? setTimeout(() => {
      const added = dlaSpeed.valueAsNumber * dlaTickMs / 1000;
      setCount(options().particles + added, true);
      setPlaying(options().particles < maxParticles());
    }, dlaTickMs) : 0;
    dlaPlay.textContent = value ? '成長を停止' : '成長を再生';
    requestDraw();
  }

  function maxParticles() {
    return dlaModelMaxParticles[options().model];
  }

  function updateCount() {
    const { particles, shape, compare, model } = options();
    const format = (value) => value.toLocaleString('ja-JP');
    dlaParticles.textContent = model === dlaModels.cca ? `合体 ${format(particles - 1)} 回`
      : shape || compare ? `追加 ${format(particles - 1)} 粒子` : `${format(particles)} 粒子`;
    dlaTimeline.value = particles;
    dlaTimeline.setAttribute('aria-valuetext', dlaParticles.textContent);
    updateStepButtons();
  }

  function updateStepButtons() {
    const count = dlaTimeline.valueAsNumber;
    dlaBack.disabled = dlaTimeline.disabled || count <= dlaLimits.particles.min;
    dlaStep.disabled = dlaTimeline.disabled || count >= maxParticles();
  }

  function clearHighlight() {
    clearTimeout(dlaHighlightTimer);
    dlaHighlightFrom = undefined;
  }

  function setCount(count, markAdded = false) {
    const current = options();
    const previous = current.particles;
    current.particles = Math.max(dlaLimits.particles.min, Math.min(maxParticles(), count));
    clearHighlight();
    if (markAdded && current.showRecent && current.particles > previous) {
      dlaHighlightFrom = previous;
      dlaHighlightTimer = setTimeout(() => {
        dlaHighlightFrom = undefined;
        requestDraw();
      }, dlaHighlightMs);
    }
    updateCount();
  }

  function seek(count, markAdded = false) {
    setPlaying(false);
    setCount(count, markAdded);
    invalidateRaster();
  }

  function reset() {
    seek(dlaLimits.particles.min);
  }

  // Settings that change the cluster regrow it up to the current particle count.
  function regrow() {
    clearHighlight();
    invalidateRaster();
    requestDraw();
  }

  function updateStick() {
    const { stick } = options();
    dlaStick.value = stick;
    dlaStickValue.textContent = `${stick}%`;
    dlaStick.setAttribute('aria-valuetext', `${stick}パーセント`);
  }

  function updateSpeed() {
    const unit = options()?.model === dlaModels.cca ? '回' : '粒子';
    dlaSpeedValue.textContent = `${dlaSpeed.value} ${unit}/秒`;
    dlaSpeed.setAttribute('aria-valuetext', `毎秒${dlaSpeed.value}${unit}`);
  }

  function updateModel() {
    const current = options();
    const { model } = current;
    const cca = model === dlaModels.cca;
    dlaModel.value = model;
    dlaStickControl.hidden = model !== dlaModels.walk;
    dlaEtaControl.hidden = dlaModelHint.hidden = model !== dlaModels.dbm;
    dlaCcaHint.hidden = !cca;
    if (!cca) dlaCcaStatus.hidden = true;
    // CCA has no seed shape and no single newly attached particle to highlight.
    dlaCompare.parentElement.hidden = dlaRecent.parentElement.hidden = cca;
    dlaShape.hidden = dlaShape.labels[0].hidden = cca || dlaCompare.checked;
    setSelectChoices(dlaColor, cca ? ccaColorChoices : dlaLimits.color.choices);
    dlaColor.value = current.color;
    dlaBack.textContent = cca ? '1回戻る' : '1粒子戻る';
    dlaStep.textContent = cca ? '1回進む' : '1粒子進む';
    // DBM and CCA stop at 10,000; keep the timeline inside the current model's range.
    setInputRange(dlaTimeline, { min: dlaLimits.particles.min, max: maxParticles() });
    current.particles = Math.min(current.particles, maxParticles());
    updateSpeed();
    updateCount();
    dlaEta.value = current.eta;
    dlaEtaValue.textContent = (current.eta / 10).toFixed(1);
    dlaEta.setAttribute('aria-valuetext', `η ${dlaEtaValue.textContent}`);
  }

  function update() {
    const { seed, shape, compare, showRecent } = options();
    dlaSeed.value = seed;
    dlaShape.value = shape;
    dlaCompare.checked = Boolean(compare);
    dlaRecent.checked = Boolean(showRecent);
    updateStick();
    updateModel();
  }

  dlaSeed.onchange = () => {
    if (!dlaSeed.validity.valid || !Number.isInteger(dlaSeed.valueAsNumber)) {
      dlaSeed.value = options().seed;
      return;
    }
    options().seed = dlaSeed.valueAsNumber;
    reset();
  };
  dlaShape.onchange = () => {
    options().shape = Number(dlaShape.value);
    reset();
  };
  dlaStick.oninput = () => {
    options().stick = dlaStick.valueAsNumber;
    updateStick();
    regrow();
  };
  dlaModel.onchange = () => {
    options().model = Number(dlaModel.value);
    updateModel();
    updateCanvasLabel();
    regrow();
  };
  dlaEta.oninput = () => {
    options().eta = dlaEta.valueAsNumber;
    updateModel();
    regrow();
  };
  dlaColor.onchange = () => {
    options().color = Number(dlaColor.value);
    invalidateRaster();
    requestDraw();
  };
  dlaPlay.onclick = () => {
    if (options().particles >= maxParticles()) reset();
    setPlaying(!dlaTimer);
  };
  dlaSpeed.oninput = updateSpeed;
  dlaTimeline.oninput = () => seek(dlaTimeline.valueAsNumber);
  dlaBack.onclick = () => seek(options().particles - 1);
  dlaStep.onclick = () => seek(options().particles + 1, true);
  dlaRecent.onchange = () => {
    options().showRecent = Number(dlaRecent.checked);
    regrow();
  };
  dlaCompare.onchange = () => {
    options().compare = Number(dlaCompare.checked);
    update();
    updateCanvasLabel();
    regrow();
  };
  dlaOptions.querySelector('[data-action="dla-reset"]').onclick = reset;

  return {
    // Shows the controls for the DLA exhibit and hides them for any other.
    select(active) {
      dlaOptions.hidden = !active;
      if (active) update();
    },
    stop() {
      setPlaying(false);
      clearHighlight();
    },
    showMeasure,
    updateStepButtons,
    get highlightFrom() { return dlaHighlightFrom; },
  };
}
