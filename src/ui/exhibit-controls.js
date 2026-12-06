import { diagrams, initialExhibitOptions } from '../diagrams/diagram-catalog.js';
import { fordCircle } from '../diagrams/geometric-exhibits.js';
import { dlaComparing } from '../view/dla-layout.js';
import { advanceCurvePlayback } from './curve-playback.js';
import { setupDlaControls } from './dla-controls.js';
import { setInputRange, setSelectChoices } from './form-inputs.js';
import { kleinianSliceChoice } from '../diagrams/kleinian.js';
import { flows } from '../diagrams/flows.js';

// Selects that set one option of one exhibit: [exhibit, option, selector].
const choiceSelectors = [
  ['flame', 'preset', '#flame-preset'],
  ['gumowskiMira', 'mu', '#gumowski-mira-mu'],
  ['plant', 'preset', '#plant-preset'],
  ['kleinian', 'preset', '#kleinian-preset'],
  ['hyperbolic', 'tiling', '#hyperbolic-tiling'],
  ['turing', 'kind', '#turing-kind'],
  ['automaton', 'rule', '#automaton-rule'],
  ['penrose', 'mode', '#penrose-mode'],
];

export function setupExhibitControls(root, juliaHint, {
  getCanvas, requestDraw, invalidateRaster, previewMotion, resetView, moveToLandmark,
  prepareJuliaPicking, openJulia, returnToMandelbrot, openLimitSet,
}) {
  let diagram;
  let diagramOptions;
  let pickingJulia = false;
  let pathPlaying = false;
  let pathTime;
  let buddhaTimer = 0;

  const inputs = [...root.querySelectorAll('button[disabled], input[disabled], select[disabled]')];
  const juliaPresets = diagrams.julia.presets;
  const juliaSource = root.querySelector('#julia-source');
  const juliaPick = juliaSource.querySelector('button');
  const juliaOptions = root.querySelector('#julia-options');
  const juliaPreset = root.querySelector('#julia-preset');
  const juliaBack = juliaOptions.querySelector('button');
  // The Maskit slice reuses the Julia picking mode to open the limit set of a chosen μ.
  const maskitSource = root.querySelector('#maskit-source');
  const maskitPick = maskitSource.querySelector('button');
  const pathOptions = root.querySelector('#path-options');
  const pathGeneration = root.querySelector('#path-generation');
  const pathGenerationValue = root.querySelector('#path-generation-value');
  const pathPlay = pathOptions.querySelector('button');
  const pathPlayback = root.querySelector('#path-playback');
  const trajectoryProgress = root.querySelector('#trajectory-progress');
  const trajectoryProgressValue = root.querySelector('#trajectory-progress-value');
  const takagiOptions = root.querySelector('#takagi-options');
  const takagiTerms = root.querySelector('#takagi-terms');
  const takagiTermsValue = root.querySelector('#takagi-terms-value');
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
  const kleinianPreset = root.querySelector('#kleinian-preset');
  const solidSlice = root.querySelector('#solid-slice');
  const solidSliceValue = root.querySelector('#solid-slice-value');
  const spongeOptions = root.querySelector('#sponge-options');
  const spongeDepth = root.querySelector('#sponge-depth');
  const spongeDepthValue = root.querySelector('#sponge-depth-value');
  const spongeInside = spongeOptions.querySelector('button');

  const buddhaSamplesRange = diagrams.buddha.options.samples;
  const fordFraction = diagrams.ford.fraction;

  setSelectChoices(pathPlayback, diagrams.dragon.options.playback.choices);
  setInputRange(fordNumerator, { min: 0, max: fordFraction.maxDenominator });
  setInputRange(fordDenominator, { min: 1, max: fordFraction.maxDenominator });
  setInputRange(takagiTerms, diagrams.takagi.options.terms);
  fordNumerator.value = fordFraction.numerator;
  fordDenominator.value = fordFraction.denominator;
  juliaPreset.prepend(...juliaPresets.map(({ label }, index) => new Option(label, String(index))));

  function updateCanvasLabel() {
    getCanvas().setAttribute('aria-label', diagrams[diagram].solid
      ? `${diagrams[diagram].label}。矢印キーで回転、プラス・マイナスキーでズーム`
      : diagram === 'dla' && dlaComparing(diagramOptions)
        ? '拡散律速凝集。点、直線、円周の比較。矢印キーで移動、プラス・マイナスキーでズーム'
      : 'フラクタル。矢印キーで移動、プラス・マイナスキーでズーム');
  }

  const dla = setupDlaControls(root, { options: () => diagramOptions, requestDraw, invalidateRaster, updateCanvasLabel });

  const choiceSelects = choiceSelectors.map(([name, key, selector]) => [name, key, root.querySelector(selector)]);
  for (const [name, key, select] of choiceSelects) {
    setSelectChoices(select, diagrams[name].options[key].choices);
    select.onchange = () => {
      diagramOptions[key] = Number(select.value);
      if (diagrams[name].raster) invalidateRaster();
      if (diagrams[name].previewOnSelect) previewMotion();
      requestDraw();
    };
  }

  function updateChoiceSelects() {
    for (const [name, key, select] of choiceSelects) {
      select.parentElement.hidden = diagram !== name;
      if (diagram === name) select.value = diagramOptions[key];
    }
    // The slice choice is listed only while a picked group is shown.
    if (diagram === 'kleinian') {
      kleinianPreset.querySelector(`[value="${kleinianSliceChoice}"]`).hidden = diagramOptions.preset !== kleinianSliceChoice;
    }
  }

  function updateSpongeControls() {
    const { solid, options } = diagrams[diagram];
    spongeOptions.hidden = !solid || !options.depth;
    if (spongeOptions.hidden) return;
    setInputRange(spongeDepth, options.depth);
    spongeDepth.value = diagramOptions.depth;
    const { depthLabel = '細分化の段階', depthValue = (depth) => depth } = diagrams[diagram];
    root.querySelector('#solid-depth-label').textContent = depthLabel;
    spongeDepthValue.textContent = depthValue(diagramOptions.depth);
    spongeDepth.setAttribute('aria-valuetext', spongeDepthValue.textContent);
    solidSlice.parentElement.hidden = !options.slice;
    if (options.slice) {
      setInputRange(solidSlice, options.slice);
      solidSlice.value = diagramOptions.slice;
      solidSliceValue.textContent = `w = ${(diagramOptions.slice / 100).toFixed(2).replace('-', '−')}`;
      solidSlice.setAttribute('aria-valuetext', solidSliceValue.textContent);
    }
    spongeInside.hidden = diagram !== 'menger';
    spongeInside.setAttribute('aria-pressed', String(Boolean(diagramOptions.inside)));
    spongeInside.textContent = diagramOptions.inside ? '立方体の外へ戻る' : '穴の中に入る';
  }

  function aimSponge(inside) {
    const { yaw, pitch } = diagrams[diagram].options;
    Object.assign(diagramOptions, { yaw: inside ? 0.4 : yaw.initial, pitch: inside ? -0.22 : pitch.initial });
    if (!diagrams[diagram].trajectory) diagramOptions.inside = Number(inside);
    updateSpongeControls();
  }

  spongeDepth.oninput = () => {
    diagramOptions.depth = spongeDepth.valueAsNumber;
    updateSpongeControls();
    if (diagramOptions.depth === 0 && diagramOptions.inside) aimSponge(false);
    requestDraw();
  };
  solidSlice.oninput = () => {
    diagramOptions.slice = solidSlice.valueAsNumber;
    updateSpongeControls();
    requestDraw();
  };
  spongeInside.onclick = () => {
    if (!diagramOptions.inside && !diagramOptions.depth) diagramOptions.depth = 1;
    aimSponge(!diagramOptions.inside);
    resetView();
  };

  function updateTakagiControls() {
    takagiOptions.hidden = diagram !== 'takagi';
    if (diagram === 'takagi') {
      takagiTerms.value = diagramOptions.terms;
      takagiTermsValue.textContent = diagramOptions.terms;
    }
  }

  function setPathPlaying(value) {
    pathPlaying = value;
    pathTime = undefined;
    if (diagrams[diagram]?.trajectory) {
      pathPlay.textContent = value ? '一時停止' : diagramOptions.progress === 1 ? '最初から再生' : '軌道を再生';
    } else {
      pathPlay.textContent = value ? '一時停止' : diagramOptions?.progress < 1 ? '描画を再開' : '線を描き始める';
    }
  }

  // The slider moves in steps of 0.1 time units of the flow.
  function updateTrajectoryProgress() {
    const ticks = flows[diagram].duration * 10;
    trajectoryProgress.max = ticks;
    const value = Math.round(diagramOptions.progress * ticks);
    trajectoryProgress.value = value;
    const label = `t = ${(value / 10).toFixed(1)}`;
    if (trajectoryProgressValue.textContent !== label) {
      trajectoryProgressValue.textContent = label;
      trajectoryProgress.setAttribute('aria-valuetext', label);
    }
  }

  function updateGeometryControls() {
    const generation = diagrams[diagram].options?.generation;
    pathOptions.hidden = diagramOptions?.progress === undefined;
    pathGeneration.parentElement.hidden = pathGenerationValue.hidden = !generation;
    const trajectory = Boolean(diagrams[diagram].trajectory);
    pathPlayback.hidden = pathPlayback.previousElementSibling.hidden = trajectory;
    trajectoryProgress.parentElement.hidden = !trajectory;
    if (trajectory) updateTrajectoryProgress();
    if (generation) {
      setInputRange(pathGeneration, generation);
      pathGeneration.value = diagramOptions.generation;
      pathGenerationValue.textContent = diagramOptions.generation;
      pathPlayback.value = diagramOptions.playback;
    }
    fordOptions.hidden = diagram !== 'ford';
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
    moveToLandmark({ label: `${p}/${q}`, x, y: -0.75, zoom: Math.max(1, Math.log2(q ** 2 / 2)) });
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
  takagiTerms.oninput = () => {
    diagramOptions.terms = takagiTerms.valueAsNumber;
    takagiTermsValue.textContent = diagramOptions.terms;
    requestDraw();
  };
  pathPlayback.onchange = () => {
    diagramOptions.playback = Number(pathPlayback.value);
  };
  trajectoryProgress.oninput = () => {
    diagramOptions.progress = trajectoryProgress.valueAsNumber / (flows[diagram].duration * 10);
    setPathPlaying(false);
    updateTrajectoryProgress();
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

  const pickButton = () => diagram === 'maskit' ? maskitPick : juliaPick;

  function setJuliaPicking(value, hint = '画面上の点を押してください。Enterで画面の中心を選べます。') {
    pickingJulia = value;
    getCanvas().classList.toggle('picking', value);
    pickButton().setAttribute('aria-pressed', String(value));
    juliaHint.textContent = value ? hint : '';
  }

  juliaPick.onclick = maskitPick.onclick = () => {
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
    maskitSource.hidden = diagram !== 'maskit';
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
    dla.stop();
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
      updateTakagiControls();
      updateChoiceSelects();
      dla.select(name === 'dla');
      updateCanvasLabel();
      updateSpongeControls();
    },
    setEnabled(enabled) {
      for (const input of inputs) input.disabled = !enabled;
      if (diagram === 'dla') dla.updateStepButtons();
    },
    get options() { return diagramOptions; },
    get renderOptions() {
      return diagram === 'dla' && dla.highlightFrom !== undefined
        ? { ...diagramOptions, highlightFrom: dla.highlightFrom }
        : diagramOptions;
    },
    showDlaMeasure(measures) {
      if (diagram === 'dla') dla.showMeasure(measures);
    },
    get pickingJulia() { return pickingJulia; },
    get pathPlaying() { return pathPlaying; },
    stopAnimations,
    async pickJulia(point) {
      if (diagram === 'maskit') {
        if (await openLimitSet(point)) kleinianPreset.focus();
        else setJuliaPicking(true, '境界より上の、塗られた範囲の点を選んでください。');
        return;
      }
      await openJulia(point);
      juliaPreset.focus();
    },
    cancelJuliaPicking() {
      setJuliaPicking(false);
      pickButton().focus();
    },
    advancePath(now) {
      if (pathPlaying) {
        const generation = diagramOptions.generation;
        const trajectory = diagrams[diagram].trajectory;
        const continued = advanceCurvePlayback(diagramOptions, diagrams[diagram].options.generation,
          now - (pathTime ?? now), trajectory ? 12000 : undefined);
        pathTime = now;
        if (trajectory) updateTrajectoryProgress();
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
        const aim = diagrams[diagram].highlights[index]?.aim;
        if (aim) Object.assign(diagramOptions, aim);
        else if (index === 1) Object.assign(diagramOptions, { yaw: -0.73, pitch: 0.12 });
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
