import { toViewFixed, viewUnit } from '../view/classic-view.js';
import { kleinianPresets, kleinianScale, kleinianSliceChoice } from './kleinian.js';
import { maskitCenter } from './maskit.js';
import { hyperbolicTilings } from './hyperbolic.js';
import { turingKinds, turingPattern } from './turing.js';
import { takagiAt, takagiCenter } from './takagi.js';
import { gumowskiMiraParameters } from './gumowski-mira.js';

export const classicMinLevel = -4n;
// Growth models of the DLA exhibit: random walk, dielectric breakdown, cluster-cluster aggregation.
export const dlaModels = { walk: 0, dbm: 1, cca: 2 };
// The random walk jumps across empty space and reaches 100,000 particles. The dielectric
// breakdown model relaxes a lattice each step, and cluster-cluster aggregation moves
// whole clusters, so they stop at 10,000 (the number of particles in the CCA box).
export const dlaModelMaxParticles = { [dlaModels.walk]: 100000, [dlaModels.dbm]: 10000, [dlaModels.cca]: 10000 };

const iterationDegree = { initial: 3, choices: { 3: '3', 4: '4', 5: '5' } };
const curveProgress = { initial: 1, min: 0, max: 1 };
export const curvePlaybackModes = { once: 0, repeat: 1, generations: 2 };
const curveMode = { initial: 0, legacy: 0, choices: { 0: '1回', 1: '繰り返す', 2: '世代を進める' } };
const curveOptions = (initial, min, max, legacy) => ({
  generation: { initial, min, max, integer: true, legacy }, progress: curveProgress, playback: curveMode,
});
// Escape-time solids show their iteration count instead of the raw depth setting.
const iterationDepth = (base) => ({ depthLabel: '反復数の設定', depthValue: (depth) => base + 2 * depth });
const solidOptions = {
  yaw: { initial: 0.62, min: -Math.PI, max: Math.PI },
  pitch: { initial: 0.34, min: -1.5, max: 1.5 },
  depth: { initial: 2, min: 0, max: 4, integer: true },
};
const juliaPresets = [
  ['バシリカ', -1, 0],
  ['ウサギ', -0.12256117, 0.74486177],
  ['枝の迷路', -0.8, 0.156],
  ['飛行機', -1.75487767, 0],
  ['デンドライト', 0, 1],
].map(([label, x, y]) => ({ label, options: { x: toViewFixed(x), y: toViewFixed(y), level: 0n } }));

// Raster exhibits that are drawn at the canvas resolution, during input too.
const nativePixels = [Infinity, Infinity];

// Each exhibit lists two highlights, the views its 見どころ buttons move to:
//   label            the button text
//   x, y             the center, in world units (y may depend on the exhibit options)
//   zoom             the zoom level as a power of two
//   aim              solids only: the yaw and pitch to turn to (by default the second
//                    highlight turns to a fixed side view)
// Besides its texts and view, an exhibit describes how the explorer draws it:
//   pattern          index of a screen pattern; drawn by the pattern renderers
//   raster           computed as pixels, in the worker
//   solid            rotated by dragging instead of panned
//   trajectory       solid only: a flow from flows.js drawn as one trajectory on Canvas 2D,
//                    with a time slider and playback instead of WebGL
//   pixelBudget      raster only: the most pixels to compute as [while moving, settled]
//   rasterPalette    raster only: 'geometry' for region colors instead of the escape ramp
//   coarsePreview    a vector drawing with a cheaper version to show while the view moves
//   previewOnSelect  show the preview first when the exhibit is selected
//   previewDelay     ms without input before the settled drawing (64 by default)
//   drawOnInput      draw in the input handler instead of the next frame:
//                    'wheel' for wheel input, 'always' for pointer moves too
//   ownLayer         give the canvas its own compositor layer
export const diagrams = {
  bloom: {
    group: 'patterns', pattern: 0, label: 'オーロラ模様', english: 'Aurora Pattern', detail: '異なる尺度の模様が重なり、拡大すると細部が現れます。',
    highlights: [{ label: '光の分岐', x: 0.19, y: -0.12, zoom: 4 }, { label: '色の波', x: -0.48, y: 0.37, zoom: 5 }],
  },
  rosette: {
    group: 'patterns', pattern: 1, label: '星紋', english: 'Star Rosettes', detail: '八つの花弁と輪が重なり、拡大するたびに小さな星紋が現れます。',
    highlights: [{ label: '花弁の交点', x: 0, y: 0, zoom: 4 }, { label: '小さな星紋', x: 0.38, y: 0.21, zoom: 6 }],
  },
  labyrinth: {
    group: 'patterns', pattern: 2, label: '格子回廊', english: 'Lattice Labyrinth', detail: '直角に曲がる回廊と斜めの道が、さまざまな大きさで交差します。',
    highlights: [{ label: '回廊の角', x: 0.25, y: -0.25, zoom: 4 }, { label: '斜めの交差点', x: -0.62, y: 0.44, zoom: 5 }],
  },
  ripples: {
    group: 'patterns', pattern: 3, label: '波紋', english: 'Interference Ripples', detail: '複数の点から広がる波が重なり、明るい筋と暗い筋を作ります。',
    highlights: [{ label: '波の重なり', x: 0, y: 0, zoom: 4 }, { label: '波紋のしま', x: -0.29, y: 0.53, zoom: 5 }],
  },
  shippo: {
    group: 'patterns', pattern: 4, label: '七宝つなぎ', english: 'Shippō Circles', detail: '同じ大きさの円を半径ずつずらして重ね、重なりがレンズ形の花弁になります。',
    highlights: [{ label: '四枚の花弁', x: 0.5, y: 0.5, zoom: 4 }, { label: 'レンズ形の重なり', x: 0.1015625, y: 0.0703125, zoom: 5 }],
  },
  seigaiha: {
    group: 'patterns', pattern: 5, label: '青海波', english: 'Seigaiha Waves', detail: '同心円の扇を半分ずつずらして段に重ね、波の鱗が並びます。',
    highlights: [{ label: '扇の中心', x: 0.5, y: 0.25, zoom: 4 }, { label: '扇の重なり', x: 0.1640625, y: 0.1, zoom: 5 }],
  },
  // On the asanoha and kikkō lattice the origin is a vertex (a hexagon center), and a point
  // 2.5/7 across and 1/24 up a tile is the center of a triangle (a corner of three hexagons).
  asanoha: {
    group: 'patterns', pattern: 6, label: '麻の葉', english: 'Asanoha Leaves', detail: '正三角形の格子を中心から頂点への線で分け、六つの菱形が麻の葉の形に集まります。',
    highlights: [{ label: '麻の葉の中心', x: 0, y: 0, zoom: 4 }, { label: '三角形の中心', x: (5 + 2.5 / 7) / 32, y: (3 + 1 / 24) / 32, zoom: 5 }],
  },
  kikko: {
    group: 'patterns', pattern: 7, label: '亀甲', english: 'Kikkō Hexagons', detail: '二重の輪郭を持つ正六角形が、亀の甲羅のようにすき間なく並びます。',
    highlights: [{ label: '亀甲の中心', x: 0, y: 0, zoom: 4 }, { label: '三つの亀甲が接する角', x: (3 + 2.5 / 7) / 32, y: (5 + 1 / 24) / 32, zoom: 5 }],
  },
  turing: {
    group: 'patterns', pattern: turingPattern, label: 'チューリング模様', english: 'Turing Patterns', detail: '反応拡散方程式が作る斑点や迷路が、大きさを変えて重なります。',
    highlights: [{ label: '鏡映の交点', x: 0.5, y: 0.5, zoom: 4 }, { label: '大小の模様の重なり', x: -0.3, y: 0.1, zoom: 6 }],
    options: { kind: { initial: 0, choices: Object.fromEntries(turingKinds.map(({ label }, index) => [index, label])) } },
  },
  koch: {
    group: 'geometry', label: 'コッホ雪片', english: 'Koch Snowflake', detail: '正三角形の各辺を三等分し、中央に外向きの正三角形を加え続けます。', span: 1.5, yScale: Math.sqrt(3) / 2, focus: [-viewUnit / 6n, -viewUnit / 3n],
    highlights: [{ label: '雪片の枝先', x: 0, y: 2 / 3, zoom: 4 }, { label: '下辺の枝', x: 0, y: -2 / 3, zoom: 5 }],
  },
  triangle: {
    group: 'geometry', label: 'シェルピンスキーのギャスケット', english: 'Sierpiński Triangle', detail: '正三角形を4つに分け、中央を除いた3つの三角形で同じ操作を繰り返します。', span: 1.5, yScale: Math.sqrt(3) / 2, focus: [viewUnit / 8n, viewUnit / 4n],
    highlights: [{ label: '中央の空洞', x: 0, y: 0, zoom: 2 }, { label: '空洞が重なる角', x: 1 / 8, y: 1 / 4, zoom: 5 }],
  },
  carpet: {
    group: 'geometry', label: 'シェルピンスキーのカーペット', english: 'Sierpiński Carpet', detail: '正方形を9つに分け、中央を除いた8つの正方形で同じ操作を繰り返します。', span: 1.45, yScale: 1, focus: [viewUnit / 6n, viewUnit / 6n],
    highlights: [{ label: '中央の窓', x: 0, y: 0, zoom: 1.5 }, { label: '窓の角', x: 1 / 6, y: 1 / 6, zoom: 5 }],
  },
  mandelbrot: {
    group: 'complex', raster: true, label: 'マンデルブロ集合', english: 'Mandelbrot Set', detail: '複素数 c ごとに z² + c を繰り返し、発散までの速さを色で示します。', span: 3.45, yScale: 1, focus: [0n, viewUnit],
    highlights: [{ label: '渦の入口', x: -0.74331, y: 0.13118, zoom: 10.5 }, { label: 'タツノオトシゴの谷', x: -0.75, y: 0.1, zoom: 6 }],
    centerX: toViewFixed(-0.58), narrowAspect: 0.92,
  },
  julia: {
    group: 'complex', raster: true, label: 'ジュリア集合', english: 'Julia Set', detail: '複素数 c を固定し、点ごとに異なる初期値から z² + c を繰り返します。', span: 3.5, yScale: 1, focus: [viewUnit, 0n],
    highlights: [{ label: '中心の枝分かれ', x: 0, y: 0, zoom: 1.1 }, { label: '右側の輪郭', x: 0.65, y: 0.35, zoom: 1.8 }],
    presets: juliaPresets,
  },
  ship: {
    group: 'complex', raster: true, maxLevel: 39n, label: 'バーニングシップ', english: 'Burning Ship', detail: '複素数の実部と虚部に絶対値を使うと、船影のような輪郭が現れます。', span: 3.45, yScale: 1, focus: [toViewFixed(-1.755), toViewFixed(0.028)],
    highlights: [{ label: '大きな船影', x: -0.55, y: 0.28, zoom: 0.8 }, { label: '小さな船影', x: -1.755, y: 0.028, zoom: 7 }],
    centerX: toViewFixed(-0.55),
  },
  newton: {
    group: 'complex', raster: true, maxLevel: 39n, label: 'ニュートン・フラクタル', english: 'Newton Fractal', detail: '方程式のどの根に収束するかを色で示します。暗い部分は反復上限内に収束しなかった点です。', span: 3.5, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '実軸上の根', x: 1, y: 0, zoom: 1.4 }, { label: '3色の境界', x: 0.035, y: 0.02, zoom: 4 }],
    options: { degree: { ...iterationDegree, legacy: 3 } },
  },
  apollonian: {
    group: 'geometry', coarsePreview: true, maxLevel: 10n, label: 'アポロニウスの円充填', english: 'Apollonian Gasket', detail: '円どうしのすき間へ、周囲の3つの円に接する円を加えます。', span: 2.6, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '中央の接点', x: 0, y: 0.03, zoom: 3 }, { label: '上の円のすき間', x: 0.225, y: 0.43, zoom: 3.5 }],
  },
  inversion: {
    group: 'geometry', maxLevel: 8n, label: '円反転フラクタル', english: 'Circle Inversion Fractal',
    detail: '交わらない3つの円を鏡にし、別の鏡へ反転を繰り返すと、それぞれの円の内側に小さな円が現れます。',
    span: 3.65, narrowAspect: 1.02, yScale: 1, focus: [toViewFixed(0.43), 0n],
    highlights: [{ label: '3円の全体', x: 0, y: 0, zoom: 0 }, { label: '小円が集まるすき間', x: 0.43, y: 0, zoom: 3.5 }],
  },
  kleinian: {
    group: 'geometry', coarsePreview: true, maxLevel: 8n, label: 'クライン群の極限集合', english: 'Kleinian Limit Set',
    detail: '2つのメビウス変換から作る群で、変換を繰り返しても点が集まる先の集合です。生成元を並べた語をたどり、その曲線を描きます。',
    span: 4.9, narrowAspect: 0.5, yScale: 1, focus: [toViewFixed(-0.3), toViewFixed(1.5)],
    highlights: [{ label: '集合の全体', x: 0, y: 0, zoom: 0 }, { label: 'らせんの重なり', x: -0.3, y: 1.5, zoom: 2.5 }],
    options: {
      preset: { initial: 0, choices: Object.fromEntries([...kleinianPresets.map(({ label }) => label), 'スライスで選んだ点']
        .map((label, index) => [index, label])) },
      // μ of a group picked on the Maskit slice, in millionths. Older links have none.
      mx: { initial: 0, min: -2 * kleinianScale, max: 2 * kleinianScale, integer: true, legacy: 0 },
      my: { initial: 1.95 * kleinianScale, min: 1.2 * kleinianScale, max: 4 * kleinianScale, integer: true, legacy: 1.95 * kleinianScale },
    },
  },
  maskit: {
    group: 'geometry', maxLevel: 10n, label: 'マスキット・スライス', english: 'Maskit Slice',
    detail: '複素数 μ ごとに a(z) = μ + 1/z と b(z) = z + 2 で群を作り、その極限集合がつながった曲線になる μ を塗ります。境界は分数 p/q ごとのカスプを順につないだ曲線で、点を選ぶとその μ の極限集合を開けます。',
    span: 3, narrowAspect: 1.3, yScale: 1, focus: [toViewFixed(-0.70459), toViewFixed(1.6176 - maskitCenter)],
    highlights: [{ label: 'スライスの全体', x: 0, y: 0, zoom: 0 }, { label: '黄金比のカスプ', x: -0.70459, y: 1.6176 - maskitCenter, zoom: 4 }],
  },
  hyperbolic: {
    group: 'geometry', raster: true, maxLevel: 36n, label: '双曲タイリング', english: 'Hyperbolic Tiling',
    detail: 'ポアンカレ円板では、縁に近いほど長さが縮んで見えます。同じ大きさの正多角形が円の縁へ向かって無限に並び、拡大しても小さなタイルが続きます。',
    span: 2.2, yScale: 1, focus: [toViewFixed(0.6), toViewFixed(0.8)],
    highlights: [{ label: '円板の全体', x: 0, y: 0, zoom: 0 }, { label: '縁に近づくタイル', x: 0.57, y: 0.76, zoom: 4 }],
    options: { tiling: { initial: 0, choices: Object.fromEntries(hyperbolicTilings.map(({ label }, index) => [index, label])) } },
  },
  dragon: {
    group: 'geometry', maxLevel: 7n, label: 'ヘイウェイのドラゴン曲線', english: 'Heighway Dragon', detail: '紙を折って開くような規則で、右と左へ折れ曲がる線を描きます。', span: 2.55, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '折り目の重なり', x: -0.25, y: 0.05, zoom: 2 }, { label: '端の連なり', x: 0.25, y: 0.25, zoom: 2.5 }],
    options: curveOptions(11, 3, 13),
  },
  pythagoras: {
    group: 'geometry', coarsePreview: true, maxLevel: 8n, label: 'ピタゴラスの木', english: 'Pythagoras Tree', detail: '正方形の上の直角三角形から、2つの小さな正方形が枝分かれします。', span: 2.7, yScale: 1, focus: [0n, viewUnit / 2n],
    highlights: [{ label: '幹の分岐', x: 0, y: -0.52, zoom: 1.6 }, { label: '右の枝先', x: 0.45, y: 0.02, zoom: 2.3 }],
    options: { angle: { initial: 45, min: 25, max: 65, integer: true } },
  },
  gosper: {
    group: 'geometry', maxLevel: 6n, label: 'ゴスパー曲線', english: 'Gosper Curve', detail: '60度ずつ向きを変える一本の線が、領域を埋めるように伸びます。', span: 2.65, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '六角形の折り返し', x: 0.1, y: 0.1, zoom: 2 }, { label: '曲線の細部', x: -0.28, y: 0.15, zoom: 3 }],
    options: curveOptions(5, 1, 5, 5),
  },
  fern: {
    group: 'growth', raster: true, previewOnSelect: true, maxLevel: 5n, label: 'バーンズリーのシダ', english: 'Barnsley Fern', detail: '4種類の変換で点を移動させると、株と似た形の小葉が集まります。', span: 2.85, yScale: 1, focus: [toViewFixed(0.39), toViewFixed(0.65)],
    highlights: [{ label: '株の全体', x: 0.05, y: 0, zoom: 0 }, { label: '小葉の繰り返し', x: 0.3, y: 0.55, zoom: 2.2 }],
  },
  rauzy: {
    group: 'growth', raster: true, drawOnInput: 'wheel', previewOnSelect: true, pixelBudget: nativePixels, rasterPalette: 'geometry', maxLevel: 3n, label: 'ロージー・フラクタル', english: 'Tribonacci Rauzy Fractal',
    detail: '0→01、1→02、2→0 の置換を繰り返し、文字の累積出現数を平面に写します。次の文字に応じて3領域を色分けします。',
    span: 2.65, narrowAspect: 1.12, yScale: 1, centerX: toViewFixed(0.30), focus: [toViewFixed(0.52), toViewFixed(0.23)],
    highlights: [{ label: '3領域の全体', x: 0.30, y: 0, zoom: 0 }, { label: '3色が集まる境界', x: 0.52, y: 0.23, zoom: 2.2 }],
  },
  dla: {
    group: 'growth', raster: true, pixelBudget: nativePixels, maxLevel: 6n, label: '拡散律速凝集', english: 'Diffusion-Limited Aggregation', detail: 'ランダムに移動する粒子が結晶に触れると付着し、枝を伸ばします。誘電破壊モデルに切り替えると、電位の分布に従って稲妻のように伸びます。', span: 3.25, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '結晶の核', x: 0, y: 0, zoom: 2 }, { label: '枝の分岐', x: 0.18, y: 0.18, zoom: 2.6 }],
    options: {
      seed: { initial: 103, min: 0, max: 4294967295, integer: true },
      particles: { initial: 850, min: 1, max: 100000, integer: true },
      shape: { initial: 0, choices: { 0: '点', 1: '直線', 2: '円周' }, legacy: 0 },
      compare: { initial: 0, choices: { 0: '単体', 1: '比較' }, legacy: 0 },
      showRecent: { initial: 0, choices: { 0: 'オフ', 1: 'オン' }, legacy: 0 },
      stick: { initial: 100, min: 5, max: 100, integer: true, legacy: 100 },
      color: { initial: 0, choices: { 0: '付着した順', 1: '中心からの距離', 2: '根からの道のり' }, legacy: 0 },
      model: { initial: 0, choices: { 0: 'ランダムウォーク（DLA）', 1: '誘電破壊モデル（DBM）', 2: 'クラスター凝集（CCA）' }, legacy: 0 },
      eta: { initial: 20, min: 0, max: 30, integer: true, legacy: 20 },
    },
    validOptions: ({ model, particles }) => particles <= dlaModelMaxParticles[model],
  },
  flame: {
    group: 'growth', raster: true, previewOnSelect: true, maxLevel: 5n, label: 'フラクタルフレーム', english: 'Fractal Flame', detail: '点を回転させたり曲げたりして、よく通る場所を明るく描きます。', span: 3, yScale: 1, focus: [toViewFixed(0.35), toViewFixed(0.25)],
    highlights: [{ label: '光の重なり', x: 0, y: 0, zoom: 1 }, { label: '輪郭の細い帯', x: 0.38, y: 0.3, zoom: 2.1 }],
    options: { preset: { initial: 0, choices: { 0: '炎', 1: '花弁' } } },
  },
  butterfly: {
    group: 'growth', raster: true, previewOnSelect: true, maxLevel: 5n, label: 'ホフスタッターの蝶', english: 'Hofstadter Butterfly', detail: '磁束に対するエネルギー帯を描きます。磁束 p/q は停止後に分母64まで、操作中は27まで計算します。', span: 9.6, yScale: 1, focus: [-viewUnit, 0n],
    highlights: [{ label: '蝶の全体', x: 0, y: 0, zoom: 0 }, { label: '小さな翼', x: -1.17, y: 0.7, zoom: 2.3 }],
  },
  takagi: {
    group: 'growth', drawOnInput: 'always', ownLayer: true, maxLevel: 13n, label: '高木曲線', english: 'Takagi Curve',
    detail: '幅と高さが半分ずつの三角波を足すと、細かい折れが現れます。項数を増やすと、連続でどこでも微分できない高木関数に近づきます。',
    span: 1.02, narrowAspect: 1.18, yScale: 1, focus: [0n, toViewFixed(0.5 - takagiCenter[1])],
    highlights: [{ label: '曲線の全体', x: 0, y: 0, zoom: 0 }, { label: 'x = 1/3 付近の折れ', x: 1 / 3 - takagiCenter[0], y: ({ terms }) => takagiAt(1 / 3, terms) - takagiCenter[1], zoom: 3 }],
    options: { terms: { initial: 8, min: 1, max: 14, integer: true } },
  },
  menger: {
    group: 'solid', solid: true, maxLevel: 4n, label: 'メンガーのスポンジ', english: 'Menger Sponge', detail: '立方体を27個に分け、中央と各面の中央をくり抜きます。ドラッグで回転し、内部にも入れます。', span: 3, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '外から立方体を見る', x: 0, y: 0, zoom: 0 }, { label: '穴の内側を見る', x: 0, y: 0, zoom: 0.6 }],
    options: { ...solidOptions, inside: { initial: 0, min: 0, max: 1, integer: true } },
    validOptions: ({ inside, depth }) => !inside || depth !== 0,
  },
  hilbert: {
    group: 'geometry', maxLevel: 7n, label: 'ヒルベルト曲線', english: 'Hilbert Curve', detail: '正方形を4区画に分け、向きを変えた曲線を一本につなぎます。', span: 2.55, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '四つの区画', x: 0, y: 0, zoom: 0 }, { label: '折り返しの連なり', x: -0.55, y: 0.55, zoom: 2 }],
    options: curveOptions(5, 1, 7),
  },
  moore: {
    group: 'geometry', maxLevel: 7n, label: 'ムーア曲線', english: 'Moore Curve', detail: '4つの曲線をつなぎ、始点へ戻る閉じた経路で正方形を埋めます。', span: 2.55, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '閉じた経路', x: 0, y: 0, zoom: 0 }, { label: '区画をつなぐ線', x: 0, y: 0.53, zoom: 2 }],
    options: curveOptions(5, 1, 7),
  },
  peano: {
    group: 'geometry', maxLevel: 6n, label: 'ペアノ曲線', english: 'Peano Curve', detail: '正方形を3×3に分け、折り返しながら各区画をたどります。', span: 2.55, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '九つの区画', x: 0, y: 0, zoom: 0 }, { label: '中央の折り返し', x: 0, y: 0, zoom: 2.5 }],
    options: curveOptions(3, 1, 4),
  },
  levy: {
    group: 'geometry', maxLevel: 7n, label: 'レヴィのC曲線', english: 'Lévy C Curve', detail: '各線分を直角に折れる2本の線分に置き換え続けます。', span: 2.55, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: 'C字の輪郭', x: 0, y: 0, zoom: 0 }, { label: '輪郭の細部', x: 0.45, y: 0.20, zoom: 1.9 }],
    options: curveOptions(10, 1, 13),
  },
  kochline: {
    group: 'geometry', maxLevel: 7n, label: 'コッホ曲線', english: 'Koch Curve', detail: '一本の線を三等分し、中央を山形に置き換え続けます。', span: 2.55, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '曲線の全体', x: 0, y: 0, zoom: 0 }, { label: '中央の山', x: 0, y: 0.24, zoom: 2 }],
    options: curveOptions(4, 1, 7),
  },
  terdragon: {
    group: 'geometry', maxLevel: 7n, label: 'ター・ドラゴン曲線', english: 'Terdragon', detail: '各線分を120度で折り返す3本の線分に置き換えます。', span: 2.55, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '曲線の全体', x: 0, y: 0, zoom: 0 }, { label: '折り目のまとまり', x: 0, y: 0, zoom: 2 }],
    options: curveOptions(6, 1, 8),
  },
  arrowhead: {
    group: 'geometry', maxLevel: 7n, label: 'シェルピンスキーの矢じり曲線', english: 'Sierpiński Arrowhead', detail: '60度の折り返しを重ねて、三角形のすき間を残す線を描きます。', span: 2.55, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '曲線の全体', x: 0, y: 0, zoom: 0 }, { label: '左の三角形', x: -0.49, y: -0.2, zoom: 2 }],
    options: curveOptions(6, 1, 8),
  },
  minkowski: {
    group: 'geometry', maxLevel: 7n, label: 'ミンコフスキー曲線', english: 'Minkowski Sausage', detail: '直角に折れる8本の線分で、線の両側に細かい凹凸を作ります。', span: 2.55, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '曲線の全体', x: 0, y: 0, zoom: 0 }, { label: '中央の凹凸', x: 0, y: 0, zoom: 2 }],
    options: curveOptions(3, 1, 4),
  },
  kochisland: {
    group: 'geometry', maxLevel: 7n, label: '二次コッホ島', english: 'Quadratic Koch Island', detail: '正方形の各辺を直角に折りながら、閉じた海岸線を描きます。', span: 2.65, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '島の全体', x: 0, y: 0, zoom: 0 }, { label: '海岸線の角', x: -0.38, y: 0.37, zoom: 1.8 }],
    options: curveOptions(3, 1, 4),
  },
  cantor: {
    group: 'geometry', maxLevel: 13n, label: 'カントール・ダスト', english: 'Cantor Dust', detail: '正方形を3×3に分け、四隅の正方形だけを残す操作を繰り返します。', span: 2.55, yScale: 1, focus: [toViewFixed(-0.9), toViewFixed(0.9)],
    highlights: [{ label: '四隅の島', x: 0, y: 0, zoom: 0 }, { label: '左上の小さな島', x: -0.91, y: 0.91, zoom: 3.2 }],
  },
  ford: {
    group: 'geometry', maxLevel: 13n, label: 'フォード円', english: 'Ford Circles', detail: '既約分数の分母が大きいほど円が小さくなり、隣り合う分数の円が接します。', span: 3.3, yScale: 1, focus: [0n, toViewFixed(-0.75)],
    highlights: [{ label: '1/2の接点', x: 0, y: -0.75, zoom: 2.5 }, { label: '2/5の接点', x: -0.2, y: -0.75, zoom: 5 }],
    fraction: { numerator: 2, denominator: 5, maxDenominator: 64 },
  },
  multibrot: {
    group: 'complex', raster: true, maxLevel: 35n, label: 'マルチブロ集合', english: 'Multibrot Set', detail: 'zの累乗を3〜5次に変え、境界の対称性を見比べます。', span: 3.8, yScale: 1, focus: [viewUnit, 0n],
    highlights: [{ label: '集合の全体', x: 0, y: 0, zoom: 0 }, { label: '右側の境界', x: 0.65, y: 0.05, zoom: 1.8 }],
    options: { power: iterationDegree },
  },
  tricorn: {
    group: 'complex', raster: true, maxLevel: 35n, label: 'トライコーン', english: 'Tricorn', detail: '複素共役を取ってから二乗すると、3本の角を持つ形が現れます。', span: 3.9, yScale: 1, focus: [-viewUnit, 0n],
    highlights: [{ label: '三つの角', x: -0.25, y: 0, zoom: 0 }, { label: '左の角の先端', x: -1.7, y: 0, zoom: 2 }],
  },
  phoenix: {
    group: 'complex', raster: true, maxLevel: 35n, label: 'フェニックス', english: 'Phoenix Fractal', detail: '二乗した値に一つ前の値を混ぜて、羽根のように重なる境界を描きます。', span: 3.45, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '羽根の全体', x: 0, y: 0, zoom: 0 }, { label: '羽根の境界', x: 0.36, y: 0.35, zoom: 1.6 }],
  },
  celtic: {
    group: 'complex', raster: true, maxLevel: 35n, label: 'ケルト', english: 'Celtic Mandelbrot',
    detail: '二乗した複素数の実部だけを絶対値に変えます。実軸の上ではマンデルブロ集合と同じ計算になり、上下の縁は組みひものように折れ曲がります。',
    span: 3.6, narrowAspect: 0.75, yScale: 1, centerX: toViewFixed(-0.8), focus: [toViewFixed(-1.4706), toViewFixed(0.6403)],
    highlights: [{ label: '組みひもの縁', x: -0.8, y: 0, zoom: 0 }, { label: '左上の小さな島', x: -1.4706, y: 0.6403, zoom: 5 }],
  },
  buffalo: {
    group: 'complex', raster: true, maxLevel: 35n, label: 'バッファロー', english: 'Buffalo Fractal',
    detail: '二乗した複素数の実部と虚部の両方を絶対値に変えます。バーニングシップと同じ向きに描くと、角を持つ獣の頭のような輪郭が現れます。',
    span: 2.6, narrowAspect: 1, yScale: 1, centerX: toViewFixed(-0.8), centerY: toViewFixed(0.62), focus: [toViewFixed(-0.8871), toViewFixed(1.5307)],
    highlights: [{ label: '角のある頭', x: -0.8, y: 0.62, zoom: 0 }, { label: '頭の上の小さな島', x: -0.8871, y: 1.5307, zoom: 5 }],
  },
  lambda: {
    group: 'complex', raster: true, maxLevel: 35n, label: 'ラムダ集合', english: 'Lambda Set',
    detail: 'ロジスティック写像 z ↦ λz(1 − z) を臨界点 1/2 から繰り返し、軌道が発散しない λ を描きます。λ = 1 を中心に左右対称な、二つのマンデルブロ集合が背中合わせになった形です。',
    span: 2.9, narrowAspect: 2.2, yScale: 1, centerX: toViewFixed(1), focus: [toViewFixed(3.8319), 0n],
    highlights: [{ label: '背中合わせの二つの集合', x: 1, y: 0, zoom: 0 }, { label: '右端の小さな集合', x: 3.8319, y: 0, zoom: 5.5 }],
  },
  nova: {
    group: 'complex', raster: true, maxLevel: 35n, label: 'Novaフラクタル', english: 'Nova Fractal',
    detail: 'z³ = 1 を解くニュートン法の1歩ごとに複素数 c を加えます。収束するまでの回数で色を付け、収束しない点を暗く描きます。',
    span: 3, yScale: 1, focus: [toViewFixed(-0.657), 0n],
    highlights: [{ label: '馬蹄形の縁', x: -0.32, y: 0, zoom: 2 }, { label: 'アンテナ上の小さな集合', x: -0.657, y: 0, zoom: 6.5 }],
  },
  magnet: {
    group: 'complex', raster: true, maxLevel: 35n, label: 'Magnetフラクタル', english: 'Magnet Fractal',
    detail: '磁性体のモデルから生まれた有理関数の反復です。発散する点を色分けし、z = 1 に収束する点を暗く描きます。',
    span: 5.6, yScale: 1, centerX: toViewFixed(1.35), focus: [toViewFixed(1.72), 0n],
    highlights: [{ label: '泡の連なり', x: 1.35, y: 0, zoom: 0 }, { label: '大きな円の縁', x: 1.72, y: 0, zoom: 3 }],
  },
  buddha: {
    group: 'complex', raster: true, maxLevel: 4n, label: 'ブッダブロ', english: 'Buddhabrot', detail: '発散する軌道が通った位置を数え、光の密度で表示します。', span: 3.8, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '軌道の全体', x: 0, y: 0, zoom: 0 }, { label: '光が集まる中心', x: 0, y: -0.3, zoom: 1.65 }],
    options: { samples: { initial: 36000, min: 2000, max: 144000, integer: true } },
  },
  lyapunov: {
    group: 'growth', raster: true, previewOnSelect: true, pixelBudget: [18000, 240000], maxLevel: 8n, label: 'Markus–Lyapunovフラクタル', english: 'Markus–Lyapunov Fractal',
    detail: '横軸の係数Aと縦軸の係数Bを交互に使い、ロジスティック写像の安定域を明るく、カオス域を暗く描きます。',
    span: 1.55, yScale: 1, focus: [toViewFixed(3.22), toViewFixed(3.22)], narrowAspect: 0.9,
    highlights: [{ label: '安定域とカオス域', x: 3.22, y: 3.22, zoom: 0 }, { label: '帯が交わる境界', x: 3.52, y: 3.57, zoom: 2.6 }],
  },
  logisticBifurcation: {
    group: 'growth', raster: true, drawOnInput: 'wheel', ownLayer: true, pixelBudget: [36000, Infinity], maxLevel: 10n, label: 'ロジスティック写像の分岐図', english: 'Logistic Map Bifurcation Diagram',
    detail: '横軸は係数 r、縦軸は x です。x を r × x × (1 − x) で繰り返し更新し、最初の反復を除いた値を描きます。枝が倍に増え、カオスの帯の中にも周期が現れます。',
    span: 1.7, narrowAspect: 1, yScale: 1, centerX: toViewFixed(3.25), centerY: toViewFixed(0.5),
    focus: [toViewFixed(3.55), toViewFixed(0.63)],
    highlights: [{ label: '周期倍分岐', x: 3.26, y: 0.66, zoom: 1.1 }, { label: '周期3の窓・中央の枝', x: 3.838, y: 0.51, zoom: 5.1 }],
  },
  dejong: {
    group: 'growth', raster: true, previewOnSelect: true, maxLevel: 5n, label: 'ピーター・デ・ヨング', english: 'Peter de Jong Attractor', detail: '正弦と余弦で点を移動し、軌道が集まる領域を明るく描きます。', span: 2.9, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '重なる軌道', x: 0, y: 0, zoom: 0 }, { label: '密度の高い帯', x: 0.42, y: 0.38, zoom: 1.6 }],
  },
  clifford: {
    group: 'growth', raster: true, previewOnSelect: true, maxLevel: 5n, label: 'Cliffordアトラクター', english: 'Clifford Attractor', detail: '二つの座標を繰り返し変換し、軌道の密度で輪郭を描きます。', span: 2.9, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '軌道の輪郭', x: 0, y: 0, zoom: 0 }, { label: '中心の折り返し', x: 0.05, y: -0.2, zoom: 1.6 }],
  },
  gumowskiMira: {
    group: 'growth', raster: true, drawOnInput: 'wheel', ownLayer: true, previewOnSelect: true, pixelBudget: nativePixels, maxLevel: 5n, label: 'Gumowski–Mira 写像', english: 'Gumowski–Mira Map',
    detail: '点の座標を繰り返し更新し、よく通る場所を明るく描きます。係数 μ を切り替えると、軌道の帯の形が変わります。',
    span: 3.4, narrowAspect: 1, yScale: 1, focus: [toViewFixed(-0.55), toViewFixed(-0.25)],
    highlights: [{ label: '軌道の全体', x: 0, y: 0, zoom: 0 }, { label: '帯の折り返し', x: -0.55, y: -0.25, zoom: 1.6 }],
    options: { mu: { initial: gumowskiMiraParameters[0], choices: Object.fromEntries(gumowskiMiraParameters.map((mu) => [mu, mu.toFixed(2).replace('-', '−')])) } },
  },
  henon: {
    group: 'growth', raster: true, drawOnInput: 'wheel', ownLayer: true, previewOnSelect: true, pixelBudget: nativePixels, maxLevel: 6n, label: 'エノン写像', english: 'Hénon Map',
    detail: '点 (x, y) を (1 − 1.4x² + y, 0.3x) に移す写像です。軌道は細い帯に集まり、帯を拡大すると、さらに細い帯の束が現れます。',
    span: 1.9, narrowAspect: 1.5, yScale: 1, focus: [toViewFixed(0.6313544770895048), toViewFixed(0.18940634312685142)],
    highlights: [{ label: 'アトラクターの全体', x: 0, y: 0, zoom: 0 }, { label: '固定点のまわりの帯', x: 0.6313544770895048, y: 0.18940634312685142, zoom: 4 }],
  },
  ikeda: {
    group: 'growth', raster: true, drawOnInput: 'wheel', ownLayer: true, previewOnSelect: true, pixelBudget: nativePixels, maxLevel: 5n, label: 'Ikeda写像', english: 'Ikeda Map',
    detail: '光共振器のモデルから生まれた写像です。点を回転・縮小して少しずらす操作を繰り返し、回転角が中心からの距離で変わるため、軌道が渦を巻きます。',
    span: 3.5, narrowAspect: 0.7, yScale: 1, centerX: toViewFixed(0.68), centerY: toViewFixed(-0.67), focus: [toViewFixed(0.68), toViewFixed(-0.67)],
    highlights: [{ label: '渦の全体', x: 0.68, y: -0.67, zoom: 0 }, { label: '渦の内側の帯', x: 0.45, y: -0.6, zoom: 1.6 }],
  },
  tinkerbell: {
    group: 'growth', raster: true, drawOnInput: 'wheel', ownLayer: true, previewOnSelect: true, pixelBudget: nativePixels, maxLevel: 5n, label: 'Tinkerbell写像', english: 'Tinkerbell Map',
    detail: '2次式で座標を更新する写像です。軌道が羽を広げたような形に集まり、縁の近くで帯が細かく折り返します。',
    span: 2.5, narrowAspect: 0.85, yScale: 1, centerX: toViewFixed(-0.39), centerY: toViewFixed(-0.5), focus: [toViewFixed(-0.39), toViewFixed(-0.5)],
    highlights: [{ label: '羽の全体', x: -0.39, y: -0.5, zoom: 0 }, { label: '羽の重なり', x: -0.2, y: -1.2, zoom: 1.8 }],
  },
  plant: {
    group: 'growth', maxLevel: 7n, label: 'Lシステムの植物', english: 'L-System Plants', detail: '文字の置換規則で枝を伸ばし、低木・草・海藻を描き分けます。', span: 2.7, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '株の全体', x: 0, y: 0, zoom: 0 }, { label: '枝の分かれ目', x: 0, y: 0.1, zoom: 1.6 }],
    options: { preset: { initial: 0, choices: { 0: '低木', 1: '草', 2: '海藻' } } },
  },
  automaton: {
    group: 'growth', raster: true, maxLevel: 7n, label: 'セル・オートマトン', english: 'Cellular Automaton', detail: '一つの点から始め、隣り合う3マスの状態で次の行を決めます。', span: 4.9, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '256世代の変化', x: 0, y: 0, zoom: 0 }, { label: '三角形の細部', x: 0, y: -0.53, zoom: 2.15 }],
    options: { rule: { initial: 90, choices: { 90: 'ルール90', 150: 'ルール150' } } },
  },
  penrose: {
    group: 'geometry', maxLevel: 7n, label: 'ペンローズ・タイル', english: 'Penrose Tiling', detail: 'ひし形、または凧と矢の組で、同じ並びが平行移動では繰り返さない模様を作ります。', span: 5.4, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '模様の全体', x: 0, y: 0, zoom: 0 }, { label: 'タイルの接点', x: 0.3, y: -0.25, zoom: 2 }],
    options: { mode: { initial: 0, choices: { 0: 'ひし形', 1: '凧と矢' } } },
  },
  pinwheel: {
    group: 'geometry', maxLevel: 5n, label: 'ピンホイール・タイリング', english: 'Pinwheel Tiling',
    detail: '1対2の直角三角形を5枚の相似な三角形に分ける操作を繰り返します。色で三角形の向きを見比べられます。',
    span: 4.2, narrowAspect: 1.25, yScale: 1, focus: [toViewFixed(0.85), toViewFixed(-0.4)],
    highlights: [{ label: '三角形の全体', x: 0, y: 0, zoom: 0 }, { label: '向きが混ざる部分', x: 0.85, y: -0.4, zoom: 2 }],
  },
  ammannBeenker: {
    group: 'geometry', drawOnInput: 'always', ownLayer: true, maxLevel: 6n, label: 'アンマン–ビーンカー・タイリング', english: 'Ammann–Beenker Tiling',
    detail: '正方形と鋭角が45°のひし形で、周期を持たない敷き詰めを作ります。中央にはひし形が8枚集まり、星形になります。',
    span: 3.55, narrowAspect: 1, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '8方向に広がる星形', x: 0, y: 0, zoom: 2 }, { label: '正方形とひし形の接点', x: 0.0710678119, y: 0, zoom: 4 }],
  },
  tetra: {
    group: 'solid', solid: true, maxLevel: 4n, label: 'シェルピンスキーの四面体', english: 'Sierpiński Tetrahedron', detail: '四面体を分割し、4つの頂点に接する小さな四面体を残します。', span: 3, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '四面体の全体', x: 0, y: 0, zoom: 0 }, { label: '頂点まわりの穴', x: 0, y: 0, zoom: 1.25 }],
    options: solidOptions,
  },
  bulb: {
    group: 'solid', solid: true, maxLevel: 4n, label: 'マンデルバルブ', english: 'Mandelbulb', detail: '球座標の半径と角度に8次の反復を使い、立体の細かい隆起を描きます。', span: 3, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '正面の隆起', x: 0, y: 0, zoom: 0 }, { label: '側面の細部', x: 0, y: 0, zoom: 1.15 }],
    options: solidOptions, ...iterationDepth(5),
  },
  box: {
    group: 'solid', solid: true, maxLevel: 4n, label: 'マンデルボックス', english: 'Mandelbox',
    detail: '空間を箱の面で折り返し、球の内側を反転してから2倍に広げる操作を繰り返します。立方体の表面に穴と凹凸が現れます。',
    span: 3, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '立方体の全体', x: 0, y: 0, zoom: 0 }, { label: '面の凹凸', x: 0, y: 0, zoom: 1.3 }],
    options: solidOptions, ...iterationDepth(8),
  },
  quatjulia: {
    group: 'solid', solid: true, maxLevel: 4n, label: '四元数ジュリア集合の断面', english: 'Quaternion Julia Slice',
    detail: '四元数 q に q² + c を繰り返す4次元のジュリア集合を、3次元の断面で切り出します。断面の位置を動かすと形が変わります。',
    span: 3, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '断面の全体', x: 0, y: 0, zoom: 0 }, { label: 'くびれた部分', x: 0, y: 0, zoom: 1.2 }],
    options: { ...solidOptions, slice: { initial: 0, min: -60, max: 60, integer: true } }, ...iterationDepth(6),
  },
  kifs: {
    group: 'solid', solid: true, maxLevel: 4n, label: '万華鏡IFS', english: 'Kaleidoscopic IFS',
    detail: '空間を立方体の鏡で折り返して1つの区画に集め、少し回してから角を中心に3倍に広げます。メンガーのスポンジと同じ手順に回転を加えたもので、繰り返すたびに向きの違う面が結晶のように増えます。',
    span: 3, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '結晶の全体', x: 0, y: 0, zoom: 0 }, { label: '面の重なり', x: 0, y: 0, zoom: 1.2 }],
    options: solidOptions, depthLabel: '反復数の設定', depthValue: (depth) => 1 + depth,
  },
  lorenz: {
    group: 'solid', solid: true, trajectory: true, drawOnInput: 'always', ownLayer: true, previewDelay: 120, maxLevel: 4n, label: 'ローレンツ・アトラクター', english: 'Lorenz Attractor',
    detail: 'ローレンツ方程式に従って動く点の軌道です。二つの翼の間を移る様子を再生し、回転して奥行きを見られます。',
    span: 3, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '左右の翼', x: 0, y: 0, zoom: 0 }, { label: '横から見た奥行き', x: 0, y: 0, zoom: 0.4, aim: { yaw: 1.47, pitch: 0.12 } }],
    options: { yaw: { ...solidOptions.yaw, initial: 0.12 }, pitch: { ...solidOptions.pitch, initial: 0.08 }, progress: curveProgress },
  },
  rossler: {
    group: 'solid', solid: true, trajectory: true, drawOnInput: 'always', ownLayer: true, previewDelay: 120, maxLevel: 4n, label: 'レスラー・アトラクター', english: 'Rössler Attractor',
    detail: '一つの平面の上で外へ広がる渦を描き、ときどき上へ跳ね上がってから中心近くへ戻る軌道です。帯が一か所で折り畳まれ、重なりながら回り続けます。',
    span: 3, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '渦と跳ね上がり', x: 0, y: 0, zoom: 0 }, { label: '上から見た渦', x: 0, y: 0, zoom: 0.3, aim: { yaw: 0.3, pitch: 1.35 } }],
    options: { yaw: { ...solidOptions.yaw, initial: 0.5 }, pitch: { ...solidOptions.pitch, initial: 0.45 }, progress: curveProgress },
  },
  thomas: {
    group: 'solid', solid: true, trajectory: true, drawOnInput: 'always', ownLayer: true, previewDelay: 120, maxLevel: 4n, label: 'トーマス・アトラクター', english: "Thomas' Cyclically Symmetric Attractor",
    detail: '三つの座標を正弦関数で順番につないだ方程式の軌道です。x、y、z を入れ替えても同じ式になるため、三方向に同じ形の枝が絡み合います。',
    span: 3, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '絡み合う枝', x: 0, y: 0, zoom: 0 }, { label: '対称軸から見た形', x: 0, y: 0, zoom: 0, aim: { yaw: Math.PI / 4, pitch: Math.asin(1 / Math.sqrt(3)) } }],
    options: { yaw: { ...solidOptions.yaw, initial: 0.4 }, pitch: { ...solidOptions.pitch, initial: 0.25 }, progress: curveProgress },
  },
  aizawa: {
    group: 'solid', solid: true, trajectory: true, drawOnInput: 'always', ownLayer: true, previewDelay: 120, maxLevel: 4n, label: 'Aizawaアトラクター', english: 'Aizawa Attractor',
    detail: '縦の軸のまわりを回りながら球のような面をなぞり、上の口から中心の管を通って下へ戻る軌道です。',
    span: 3, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '球と中心の管', x: 0, y: 0, zoom: 0 }, { label: '上から見た口', x: 0, y: 0, zoom: 0.4, aim: { yaw: 0, pitch: 1.4 } }],
    options: { yaw: { ...solidOptions.yaw, initial: 0.3 }, pitch: { ...solidOptions.pitch, initial: 0.3 }, progress: curveProgress },
  },
};

export function initialExhibitOptions(name) {
  const { options, presets } = diagrams[name] ?? {};
  if (presets) return { ...presets[0].options };
  if (options) return Object.fromEntries(Object.entries(options).map(([key, { initial }]) => [key, initial]));
}

// A pattern exhibit with a kind option draws the tile that many places after its own.
export function patternIndex(name, options) {
  return diagrams[name].pattern + (options?.kind ?? 0);
}

export function initialClassicView(name) {
  const { centerX = 0n, centerY = 0n } = diagrams[name];
  return { x: centerX, y: centerY, level: 0n, phase: 0 };
}

export function worldSpan(name, aspect) {
  const { span, narrowAspect = 0.80 } = diagrams[name];
  return span * Math.max(1, narrowAspect / aspect);
}
