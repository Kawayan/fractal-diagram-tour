import { diagrams, dlaModelMaxParticles, initialExhibitOptions } from '../diagrams/diagram-catalog.js';
import { fordCircle } from '../diagrams/geometric-exhibits.js';
import { advanceCurvePlayback } from './curve-playback.js';
import { dlaMeasureMinParticles } from '../diagrams/dla-dimension.js';
import { dlaComparing } from '../view/dla-layout.js';

const dlaTickMs = 100;
const dlaHighlightMs = 450;
const dlaSeriesColors = ['#a7f0e8', '#f5c26b', '#f58f9d'];
const ccaColorChoices = { 0: 'クラスターごと', 1: '中心からの距離', 2: 'クラスターの大きさ' };
const svgNamespace = 'http://www.w3.org/2000/svg';

function svgElement(name, attributes) {
  const element = document.createElementNS(svgNamespace, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

export function setupExhibitControls(root, juliaHint, {
  getCanvas, requestDraw, invalidateRaster, previewMotion, resetView, moveToLandmark,
  prepareJuliaPicking, openJulia, returnToMandelbrot,
}) {
  let diagram;
  let diagramOptions;
  let pickingJulia = false;
  let pathPlaying = false;
  let pathTime;
  let dlaTimer = 0;
  let dlaHighlightTimer = 0;
  let dlaHighlightFrom;
  let buddhaTimer = 0;

  const inputs = [...root.querySelectorAll('button[disabled], input[disabled], select[disabled]')];
  const juliaPresets = diagrams.julia.presets;
  const juliaSource = root.querySelector('#julia-source');
  const juliaPick = juliaSource.querySelector('button');
  const juliaOptions = root.querySelector('#julia-options');
  const juliaPreset = root.querySelector('#julia-preset');
  const juliaBack = juliaOptions.querySelector('button');
  const pathOptions = root.querySelector('#path-options');
  const pathGeneration = root.querySelector('#path-generation');
  const pathGenerationValue = root.querySelector('#path-generation-value');
  const pathPlay = pathOptions.querySelector('button');
  const pathPlayback = root.querySelector('#path-playback');
  const fordOptions = root.querySelector('#ford-options');
  const fordNumerator = root.querySelector('#ford-numerator');
  const fordDenominator = root.querySelector('#ford-denominator');
  const degreeOptions = root.querySelector('#degree-options');
  const degreeSelect = root.querySelector('#iteration-degree');
  const buddhaOptions = root.querySelector('#buddha-options');
  const buddhaPlay = buddhaOptions.querySelector('button');
  const buddhaSamples = root.querySelector('#buddha-samples');
  const treeOptions = root.querySelector('#tree-options');
  const treeAngle = root.querySelector('#tree-angle');
  const treeAngleValue = root.querySelector('#tree-angle-value');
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
  const dlaStopped = root.querySelector('#dla-stopped');
  const dlaCcaHint = root.querySelector('#dla-cca-hint');
  const dlaCcaStatus = root.querySelector('#dla-cca-status');
  const dlaDimension = root.querySelector('#dla-dimension');
  const dlaDimensionPlot = root.querySelector('#dla-dimension-plot');
  const dlaDimensionSummary = root.querySelector('#dla-dimension-summary');
  const flameOptions = root.querySelector('#flame-options');
  const flamePreset = root.querySelector('#flame-preset');
  const plantPreset = root.querySelector('#plant-preset');
  const automatonRule = root.querySelector('#automaton-rule');
  const penroseMode = root.querySelector('#penrose-mode');
  const spongeOptions = root.querySelector('#sponge-options');
  const spongeDepth = root.querySelector('#sponge-depth');
  const spongeDepthValue = root.querySelector('#sponge-depth-value');
  const spongeInside = spongeOptions.querySelector('button');

  const dlaLimits = diagrams.dla.options;
  const buddhaSamplesRange = diagrams.buddha.options.samples;
  const fordFraction = diagrams.ford.fraction;

  function setInputRange(input, { min, max }) {
    input.min = min;
    input.max = max;
  }

  function setSelectChoices(select, choices) {
    select.replaceChildren(...Object.entries(choices).map(([value, label]) => new Option(label, value)));
  }

  setSelectChoices(pathPlayback, diagrams.dragon.options.playback.choices);
  setInputRange(dlaSeed, dlaLimits.seed);
  setInputRange(dlaTimeline, dlaLimits.particles);
  setInputRange(dlaStick, dlaLimits.stick);
  setInputRange(dlaEta, dlaLimits.eta);
  setInputRange(fordNumerator, { min: 0, max: fordFraction.maxDenominator });
  setInputRange(fordDenominator, { min: 1, max: fordFraction.maxDenominator });
  fordNumerator.value = fordFraction.numerator;
  fordDenominator.value = fordFraction.denominator;
  setSelectChoices(dlaShape, dlaLimits.shape.choices);
  setSelectChoices(dlaColor, dlaLimits.color.choices);
  setSelectChoices(dlaModel, dlaLimits.model.choices);
  setSelectChoices(flamePreset, diagrams.flame.options.preset.choices);
  setSelectChoices(plantPreset, diagrams.plant.options.preset.choices);
  setSelectChoices(automatonRule, diagrams.automaton.options.rule.choices);
  setSelectChoices(penroseMode, diagrams.penrose.options.mode.choices);
  juliaPreset.prepend(...juliaPresets.map(({ label }, index) => new Option(label, String(index))));

  function updateSpongeControls() {
    const solid = diagrams[diagram].solid;
    spongeOptions.hidden = !solid;
    getCanvas().setAttribute('aria-label', solid
      ? `${diagrams[diagram].label}。矢印キーで回転、プラス・マイナスキーでズーム`
      : diagram === 'dla' && dlaComparing(diagramOptions)
        ? '拡散律速凝集。点、直線、円周の比較。矢印キーで移動、プラス・マイナスキーでズーム'
      : 'フラクタル。矢印キーで移動、プラス・マイナスキーでズーム');
    if (!solid) return;
    setInputRange(spongeDepth, diagrams[diagram].options.depth);
    spongeDepth.value = diagramOptions.depth;
    root.querySelector('#solid-depth-label').textContent = diagram === 'bulb' ? '反復数の設定' : '細分化の段階';
    spongeDepthValue.textContent = diagram === 'bulb' ? 5 + 2 * diagramOptions.depth : diagramOptions.depth;
    spongeDepth.setAttribute('aria-valuetext', spongeDepthValue.textContent);
    spongeInside.hidden = diagram !== 'menger';
    spongeInside.setAttribute('aria-pressed', String(Boolean(diagramOptions.inside)));
    spongeInside.textContent = diagramOptions.inside ? '立方体の外へ戻る' : '穴の中に入る';
  }

  function aimSponge(inside) {
    const { yaw, pitch } = diagrams[diagram].options;
    Object.assign(diagramOptions, { yaw: inside ? 0.4 : yaw.initial, pitch: inside ? -0.22 : pitch.initial });
    diagramOptions.inside = Number(inside);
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
    resetView();
  };

  function showDlaMeasure(measures) {
    const shapeLabels = dlaLimits.shape.choices;
    const stopped = measures.filter(({ stoppedAt }) => stoppedAt !== undefined);
    dlaStopped.hidden = !stopped.length;
    dlaStopped.textContent = stopped.length
      ? `枝が計算範囲の端に届いたため、${stopped.map(({ shape, stoppedAt }) =>
        `${measures.length > 1 ? `${shapeLabels[shape]}は` : ''}${stoppedAt}粒子`).join('、')}で成長を止めました。`
      : '';
    if (dlaTimer && stopped.length === measures.length) setDlaPlaying(false);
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
    dlaDimensionSummary.textContent = measured.length
      ? `log r と log N の両対数グラフ。${measured.map(({ shape, dimension }) =>
        `${single ? '' : shapeLabels[shape]}傾き ${dimension.toFixed(2)}`).join('、')}`
      : waitingText;
    const [width, height, left, right, top, bottom] = [260, 140, 34, 10, 10, 26];
    const children = [];
    if (measured.length) {
      const all = measured.flatMap(({ samples }) => samples);
      const [lowX, highX] = [Math.min(...all.map(([x]) => x)), Math.max(...all.map(([x]) => x))];
      const [lowY, highY] = [Math.min(...all.map(([, y]) => y)), Math.max(...all.map(([, y]) => y))];
      const px = (x) => left + (x - lowX) / (highX - lowX || 1) * (width - left - right);
      const py = (y) => height - bottom - (y - lowY) / (highY - lowY || 1) * (height - top - bottom);
      children.push(svgElement('path', { d: `M${left} ${top}V${height - bottom}H${width - right}`, fill: 'none', stroke: '#40465e' }));
      const label = (text, x, y, anchor) => {
        const element = svgElement('text', { x, y, 'text-anchor': anchor });
        element.textContent = text;
        children.push(element);
      };
      label(`r=${Math.round(Math.exp(lowX))}`, left, height - 12, 'start');
      label(`r=${Math.round(Math.exp(highX))}`, width - right, height - 12, 'end');
      label('log r →', (left + width - right) / 2, height - 3, 'middle');
      label(`N=${Math.round(Math.exp(highY))}`, left - 3, top + 8, 'end');
      label(`N=${Math.round(Math.exp(lowY))}`, left - 3, height - bottom, 'end');
      for (const { shape, dimension, intercept, samples } of measured) {
        const color = dlaSeriesColors[shape];
        const [first, last] = [samples[0][0], samples.at(-1)[0]];
        children.push(svgElement('line', { x1: px(first), y1: py(intercept + dimension * first),
          x2: px(last), y2: py(intercept + dimension * last), stroke: color, 'stroke-opacity': 0.55, 'stroke-width': 1.5 }));
        for (const [x, y] of samples) children.push(svgElement('circle', { cx: px(x), cy: py(y), r: 3, fill: color }));
      }
    } else {
      const element = svgElement('text', { x: width / 2, y: height / 2, 'text-anchor': 'middle' });
      element.textContent = waitingText;
      children.push(element);
    }
    dlaDimensionPlot.replaceChildren(dlaDimensionPlot.firstElementChild, ...children);
  }

  function setDlaPlaying(value) {
    clearTimeout(dlaTimer);
    dlaTimer = value ? setTimeout(() => {
      const added = dlaSpeed.valueAsNumber * dlaTickMs / 1000;
      setDlaCount(diagramOptions.particles + added, true);
      setDlaPlaying(diagramOptions.particles < dlaMaxParticles());
    }, dlaTickMs) : 0;
    dlaPlay.textContent = value ? '成長を停止' : '成長を再生';
    requestDraw();
  }

  function dlaMaxParticles() {
    return dlaModelMaxParticles[diagramOptions.model];
  }

  function updateDlaCount() {
    const { particles, shape, compare, model } = diagramOptions;
    const format = (value) => value.toLocaleString('ja-JP');
    dlaParticles.textContent = model === 2 ? `合体 ${format(particles - 1)} 回`
      : shape || compare ? `追加 ${format(particles - 1)} 粒子` : `${format(particles)} 粒子`;
    dlaTimeline.value = particles;
    dlaTimeline.setAttribute('aria-valuetext', dlaParticles.textContent);
    updateDlaStepButtons();
  }

  function updateDlaStepButtons() {
    const count = dlaTimeline.valueAsNumber;
    dlaBack.disabled = dlaTimeline.disabled || count <= dlaLimits.particles.min;
    dlaStep.disabled = dlaTimeline.disabled || count >= dlaMaxParticles();
  }

  function clearDlaHighlight() {
    clearTimeout(dlaHighlightTimer);
    dlaHighlightFrom = undefined;
  }

  function setDlaCount(count, markAdded = false) {
    const previous = diagramOptions.particles;
    diagramOptions.particles = Math.max(dlaLimits.particles.min, Math.min(dlaMaxParticles(), count));
    clearDlaHighlight();
    if (markAdded && diagramOptions.showRecent && diagramOptions.particles > previous) {
      dlaHighlightFrom = previous;
      dlaHighlightTimer = setTimeout(() => {
        dlaHighlightFrom = undefined;
        requestDraw();
      }, dlaHighlightMs);
    }
    updateDlaCount();
  }

  function seekDla(count, markAdded = false) {
    setDlaPlaying(false);
    setDlaCount(count, markAdded);
    invalidateRaster();
  }

  function resetDla() {
    seekDla(dlaLimits.particles.min);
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
  function updateDlaStick() {
    dlaStick.value = diagramOptions.stick;
    dlaStickValue.textContent = `${diagramOptions.stick}%`;
    dlaStick.setAttribute('aria-valuetext', `${diagramOptions.stick}パーセント`);
  }
  // Changing the probability regrows the same seed up to the current particle count.
  dlaStick.oninput = () => {
    diagramOptions.stick = dlaStick.valueAsNumber;
    updateDlaStick();
    clearDlaHighlight();
    invalidateRaster();
    requestDraw();
  };
  function updateDlaModel() {
    const { model } = diagramOptions;
    const cca = model === 2;
    dlaModel.value = model;
    dlaStickControl.hidden = model !== 0;
    dlaEtaControl.hidden = dlaModelHint.hidden = model !== 1;
    dlaCcaHint.hidden = !cca;
    if (!cca) dlaCcaStatus.hidden = true;
    // CCA has no seed shape and no single newly attached particle to highlight.
    dlaCompare.parentElement.hidden = dlaRecent.parentElement.hidden = cca;
    dlaShape.hidden = dlaShape.labels[0].hidden = cca || dlaCompare.checked;
    setSelectChoices(dlaColor, cca ? ccaColorChoices : dlaLimits.color.choices);
    dlaColor.value = diagramOptions.color;
    dlaBack.textContent = cca ? '1回戻る' : '1粒子戻る';
    dlaStep.textContent = cca ? '1回進む' : '1粒子進む';
    // DBM and CCA stay at 3,000; keep the timeline inside the current model's range.
    setInputRange(dlaTimeline, { min: dlaLimits.particles.min, max: dlaMaxParticles() });
    diagramOptions.particles = Math.min(diagramOptions.particles, dlaMaxParticles());
    updateDlaSpeed();
    updateDlaCount();
    dlaEta.value = diagramOptions.eta;
    dlaEtaValue.textContent = (diagramOptions.eta / 10).toFixed(1);
    dlaEta.setAttribute('aria-valuetext', `η ${dlaEtaValue.textContent}`);
  }
  // Switching the model or eta regrows the same seed up to the current particle count.
  dlaModel.onchange = () => {
    diagramOptions.model = Number(dlaModel.value);
    dlaStopped.hidden = true;
    updateDlaModel();
    updateSpongeControls();
    clearDlaHighlight();
    invalidateRaster();
    requestDraw();
  };
  dlaEta.oninput = () => {
    diagramOptions.eta = dlaEta.valueAsNumber;
    updateDlaModel();
    clearDlaHighlight();
    invalidateRaster();
    requestDraw();
  };
  dlaColor.onchange = () => {
    diagramOptions.color = Number(dlaColor.value);
    invalidateRaster();
    requestDraw();
  };
  dlaPlay.onclick = () => {
    if (diagramOptions.particles >= dlaMaxParticles()) resetDla();
    setDlaPlaying(!dlaTimer);
  };
  function updateDlaSpeed() {
    const unit = diagramOptions?.model === 2 ? '回' : '粒子';
    dlaSpeedValue.textContent = `${dlaSpeed.value} ${unit}/秒`;
    dlaSpeed.setAttribute('aria-valuetext', `毎秒${dlaSpeed.value}${unit}`);
  }
  dlaSpeed.oninput = updateDlaSpeed;
  dlaTimeline.oninput = () => seekDla(dlaTimeline.valueAsNumber);
  dlaBack.onclick = () => seekDla(diagramOptions.particles - 1);
  dlaStep.onclick = () => seekDla(diagramOptions.particles + 1, true);
  dlaRecent.onchange = () => {
    diagramOptions.showRecent = Number(dlaRecent.checked);
    clearDlaHighlight();
    invalidateRaster();
    requestDraw();
  };
  dlaCompare.onchange = () => {
    diagramOptions.compare = Number(dlaCompare.checked);
    clearDlaHighlight();
    updatePointControls();
    updateSpongeControls();
    invalidateRaster();
    requestDraw();
  };
  dlaOptions.querySelector('[data-action="dla-reset"]').onclick = resetDla;
  flamePreset.onchange = () => {
    diagramOptions.preset = Number(flamePreset.value);
    invalidateRaster();
    previewMotion();
    requestDraw();
  };
  plantPreset.onchange = () => {
    diagramOptions.preset = Number(plantPreset.value);
    requestDraw();
  };
  automatonRule.onchange = () => {
    diagramOptions.rule = Number(automatonRule.value);
    invalidateRaster();
    requestDraw();
  };

  function updatePointControls() {
    dlaOptions.hidden = diagram !== 'dla';
    flameOptions.hidden = diagram !== 'flame';
    if (diagram === 'dla') {
      dlaSeed.value = diagramOptions.seed;
      dlaShape.value = diagramOptions.shape;
      dlaCompare.checked = Boolean(diagramOptions.compare);
      dlaRecent.checked = Boolean(diagramOptions.showRecent);
      dlaStopped.hidden = true;
      updateDlaStick();
      updateDlaModel();
    }
    if (diagram === 'flame') flamePreset.value = diagramOptions.preset;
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
    const generation = diagrams[diagram].options?.generation;
    pathOptions.hidden = diagramOptions?.progress === undefined;
    pathGeneration.parentElement.hidden = pathGenerationValue.hidden = !generation;
    if (generation) {
      setInputRange(pathGeneration, generation);
      pathGeneration.value = diagramOptions.generation;
      pathGenerationValue.textContent = diagramOptions.generation;
      pathPlayback.value = diagramOptions.playback;
    }
    fordOptions.hidden = diagram !== 'ford';
    penroseMode.parentElement.hidden = diagram !== 'penrose';
    if (diagram === 'penrose') penroseMode.value = diagramOptions.mode;
    treeOptions.hidden = diagram !== 'pythagoras';
    if (diagram === 'pythagoras') {
      setInputRange(treeAngle, diagrams.pythagoras.options.angle);
      treeAngle.value = diagramOptions.angle;
      treeAngleValue.textContent = `${diagramOptions.angle}°`;
    }
    setPathPlaying(false);
  }

  fordOptions.onsubmit = (event) => {
    event.preventDefault();
    let p = fordNumerator.valueAsNumber;
    let q = fordDenominator.valueAsNumber;
    if (!Number.isInteger(p) || !Number.isInteger(q) || q < 1 || q > fordFraction.maxDenominator || p < 0 || p > q) {
      fordNumerator.setCustomValidity('分子は0以上、分母以下の整数にしてください。');
      fordNumerator.reportValidity();
      return;
    }
    let a = p, b = q;
    while (b) [a, b] = [b, a % b];
    p /= a;
    q /= a;
    const { x } = fordCircle(p, q);
    moveToLandmark([`${p}/${q}`, x, -0.75, Math.max(1, Math.log2(q ** 2 / 2))]);
  };
  fordOptions.oninput = () => fordNumerator.setCustomValidity('');

  function updateComplexControls() {
    const isNewton = diagram === 'newton';
    degreeOptions.hidden = !isNewton && diagram !== 'multibrot';
    degreeOptions.querySelector('label').textContent = isNewton ? '根の数' : '次数';
    if (!degreeOptions.hidden) {
      const key = isNewton ? 'degree' : 'power';
      setSelectChoices(degreeSelect, diagrams[diagram].options[key].choices);
      degreeSelect.value = diagramOptions[key];
    }
    buddhaOptions.hidden = diagram !== 'buddha';
    if (!buddhaOptions.hidden) buddhaSamples.textContent = `${diagramOptions.samples} 試行`;
  }

  degreeSelect.onchange = () => {
    diagramOptions[diagram === 'newton' ? 'degree' : 'power'] = Number(degreeSelect.value);
    invalidateRaster();
    requestDraw();
  };

  function setBuddhaPlaying(value) {
    clearTimeout(buddhaTimer);
    buddhaTimer = value ? setTimeout(() => {
      diagramOptions.samples = Math.min(buddhaSamplesRange.max, diagramOptions.samples + 4000);
      buddhaSamples.textContent = `${diagramOptions.samples} 試行`;
      setBuddhaPlaying(diagramOptions.samples < buddhaSamplesRange.max);
    }, 220) : 0;
    buddhaPlay.textContent = value ? '積算を停止' : '積算を再生';
    requestDraw();
  }

  buddhaPlay.onclick = () => {
    if (!buddhaTimer && diagramOptions.samples === buddhaSamplesRange.max) {
      diagramOptions.samples = buddhaSamplesRange.min;
      buddhaSamples.textContent = `${diagramOptions.samples} 試行`;
    }
    setBuddhaPlaying(!buddhaTimer);
  };

  pathGeneration.oninput = () => {
    diagramOptions.generation = pathGeneration.valueAsNumber;
    if (pathPlaying) diagramOptions.progress = 0;
    pathGenerationValue.textContent = pathGeneration.value;
    requestDraw();
  };
  pathPlayback.onchange = () => {
    diagramOptions.playback = Number(pathPlayback.value);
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
    getCanvas().classList.toggle('picking', value);
    juliaPick.setAttribute('aria-pressed', String(value));
    juliaHint.textContent = value ? '画面上の点を押してください。Enterで画面の中心を選べます。' : '';
  }

  juliaPick.onclick = () => {
    if (pickingJulia) {
      setJuliaPicking(false);
      return;
    }
    prepareJuliaPicking();
    setJuliaPicking(true);
    getCanvas().focus();
  };
  juliaPreset.onchange = () => {
    diagramOptions = { ...juliaPresets[Number(juliaPreset.value)].options };
    resetView();
    updateJuliaPreset();
  };
  juliaBack.onclick = async () => {
    await returnToMandelbrot();
    juliaPick.focus();
  };

  function updateJuliaControls(canReturn) {
    juliaSource.hidden = diagram !== 'mandelbrot';
    juliaOptions.hidden = diagram !== 'julia';
    juliaBack.hidden = !canReturn;
    if (diagram === 'julia') updateJuliaPreset();
  }

  function updateJuliaPreset() {
    const index = juliaPresets.findIndex(({ options: { x, y, level } }) =>
      x === diagramOptions.x && y === diagramOptions.y && level === diagramOptions.level);
    juliaPreset.querySelector('[value="custom"]').hidden = index !== -1;
    juliaPreset.value = index === -1 ? 'custom' : String(index);
  }

  function stopAnimations() {
    setBuddhaPlaying(false);
    setDlaPlaying(false);
    clearDlaHighlight();
    setPathPlaying(false);
  }

  return {
    select(name, options, canReturn) {
      setJuliaPicking(false);
      stopAnimations();
      diagram = name;
      diagramOptions = options ?? initialExhibitOptions(name);
      updateJuliaControls(canReturn);
      updateGeometryControls();
      updateComplexControls();
      updatePointControls();
      updateSpongeControls();
    },
    setEnabled(enabled) {
      for (const input of inputs) input.disabled = !enabled;
      updateDlaStepButtons();
    },
    get options() { return diagramOptions; },
    get renderOptions() {
      return diagram === 'dla' && dlaHighlightFrom !== undefined
        ? { ...diagramOptions, highlightFrom: dlaHighlightFrom }
        : diagramOptions;
    },
    showDlaMeasure(measures) {
      if (diagram === 'dla') showDlaMeasure(measures);
    },
    get pickingJulia() { return pickingJulia; },
    get pathPlaying() { return pathPlaying; },
    stopAnimations,
    async pickJulia(point) {
      await openJulia(point);
      juliaPreset.focus();
    },
    cancelJuliaPicking() {
      setJuliaPicking(false);
      juliaPick.focus();
    },
    advancePath(now) {
      if (pathPlaying) {
        const generation = diagramOptions.generation;
        const continued = advanceCurvePlayback(diagramOptions, diagrams[diagram].options.generation, now - (pathTime ?? now));
        pathTime = now;
        if (diagramOptions.generation !== generation) {
          pathGeneration.value = diagramOptions.generation;
          pathGenerationValue.textContent = diagramOptions.generation;
        }
        if (!continued) setPathPlaying(false);
      }
    },
    resetSolidOrientation() {
      aimSponge(false);
    },
    aimSolidAtHighlight(index) {
      if (diagram === 'menger') {
        if (index === 1 && diagramOptions.depth === 0) diagramOptions.depth = 1;
        aimSponge(index === 1);
      } else {
        aimSponge(false);
        if (index === 1) Object.assign(diagramOptions, { yaw: -0.73, pitch: 0.12 });
      }
    },
    rotateSolid(screenX, screenY) {
      const { yaw, pitch } = diagrams[diagram].options;
      const turn = yaw.max - yaw.min;
      const nextYaw = diagramOptions.yaw + screenX * 3.8;
      diagramOptions.yaw = ((nextYaw - yaw.min) % turn + turn) % turn + yaw.min;
      diagramOptions.pitch = Math.min(pitch.max, Math.max(pitch.min, diagramOptions.pitch - screenY * 3.8));
      previewMotion();
      requestDraw();
    },
  };
}
