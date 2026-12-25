// What the settings call the options of the exhibits: a name, and how a value reads.
const degrees = (value) => `${value}°`;
const generation = { generation: { label: '世代' } };
const solid = (label = '細分化の段階') => ({ depth: { label } });
const text = (label) => ({ label });

export const optionTexts = {
  turing: { kind: text('模様の種類') },
  newton: { degree: text('根の数') },
  multibrot: { power: text('次数') },
  kleinian: { preset: text('群') },
  hyperbolic: { tiling: text('タイルの形') },
  pythagoras: { angle: { label: '枝の角度', format: degrees } },
  flame: { preset: text('形') },
  gumowskiMira: { mu: text('係数 μ') },
  takagi: { terms: text('項数') },
  plant: { preset: text('植物') },
  automaton: { rule: text('更新ルール') },
  penrose: { mode: text('タイルの種類') },
  menger: solid(), tetra: solid(),
  bulb: solid('反復数'), box: solid('反復数'), kifs: solid('反復数'),
  quatjulia: { ...solid('反復数'), slice: { label: '断面の位置', format: (value) => `w = ${(value / 100).toFixed(2).replace('-', '−')}` } },
  ...Object.fromEntries(['dragon', 'gosper', 'hilbert', 'moore', 'peano', 'levy', 'kochline', 'terdragon', 'arrowhead', 'minkowski', 'kochisland']
    .map((name) => [name, generation])),
};
