import { fromViewFixed, toViewFixed, viewUnit } from '../view/classic-view.js';
import { juliaCenter } from './julia-center.js';
import { kleinianGroup, kleinianPresets, kleinianScale } from './kleinian.js';
import { maskitCenter } from './maskit.js';
import { hyperbolicTilings } from './hyperbolic.js';
import { turingKinds, turingPattern } from './turing.js';
import { buddhabrotMiddle } from './buddhabrot-orbits.js';
import { flames } from './flame.js';
import { gumowskiMiraForms } from './gumowski-mira.js';
import { formChoices, planarMaps } from './planar-maps.js';
import { placeOnCurve } from './curve-rules.js';
import { takagiPoint, trianglePoint } from './exact-places.js';

export const classicMinLevel = -4n;
// Growth models of the DLA exhibit: random walk, dielectric breakdown, cluster-cluster aggregation.
export const dlaModels = { walk: 0, dbm: 1, cca: 2 };
// The random walk jumps across empty space and reaches 100,000 particles. The dielectric
// breakdown model relaxes a lattice each step, and cluster-cluster aggregation moves
// whole clusters, so they stop at 10,000 (the number of particles in the CCA box).
export const dlaModelMaxParticles = { [dlaModels.walk]: 100000, [dlaModels.dbm]: 10000, [dlaModels.cca]: 10000 };
// The particles a model starts with when it is chosen: a cluster that fits the view, or the
// moment when the clusters have grown but not yet joined into one.
export const dlaModelParticles = { [dlaModels.walk]: 9000, [dlaModels.dbm]: 3500, [dlaModels.cca]: 9970 };

const iterationDegree = { initial: 3, choices: { 3: '3', 4: '4', 5: '5' } };
const curveProgress = { initial: 1, min: 0, max: 1 };
export const curvePlaybackModes = { once: 0, repeat: 1, generations: 2 };
const curveMode = { initial: 0, legacy: 0, choices: { 0: '止まる', 1: '繰り返す', 2: '次の世代へ' } };
const curveOptions = (initial, min, max, legacy) => ({
  generation: { initial, min, max, integer: true, legacy }, progress: curveProgress, playback: curveMode,
});
// The place of a highlight that stays on a curve in every generation (see placeOnCurve).
const onCurve = (name, along, left) => ({
  x: ({ generation }) => placeOnCurve(name, generation, along, left)[0],
  y: ({ generation }) => placeOnCurve(name, generation, along, left)[1],
});
// Escape-time solids show their iteration count instead of the raw depth setting.
const iterationDepth = (base, step = 2) => ({ depthValue: (depth) => base + step * depth });
// The yaw and pitch of a camera that circles a solid or an orbit.
const turned = (yaw, pitch) => ({
  yaw: { initial: yaw, min: -Math.PI, max: Math.PI },
  pitch: { initial: pitch, min: -1.5, max: 1.5 },
  // Whether the view is fitted to the picture: its outline centered, and whole on a narrow
  // screen. Older versions did not do it, so their links show a little more or less.
  fitted: { initial: 1, min: 0, max: 1, integer: true, legacy: 0 },
});
const depthOption = (initial) => ({ initial, min: 0, max: 4, integer: true });
// The point z that z² + c maps to itself is α = (1 - √(1 - 4c)) / 2. Around it the branches of a
// Julia set turn, at every scale. That of the first preset is a short binary fraction, so
// that its c = α - α² is exact, too, and the automatic zoom finds the spiral at any depth.
const spiralCenter = [-539522 / 2 ** 20, -71014 / 2 ** 20];
// The point that the longest branch of the Pythagoras tree winds around, on the side of the
// larger squares, and the one between the first two branches that both wind back to.
const treeSpiral = ({ angle }) => [(angle > 45 ? 1 : -1) * (0.23 + 0.46 / Math.tan(Math.min(angle, 90 - angle) * Math.PI / 180)), -0.59];
const innerTreeSpiral = ({ angle }) => [0.23 * Math.cos(angle * Math.PI / 90), -0.13 + 0.23 * Math.sin(angle * Math.PI / 90)];
// Places on the three plants. The way to the endless ones takes the same few turns forever, so
// the plant looks the same around them at any depth.
const lushBranches = [[-0.422964573431285, 0.458220037814436], [0.10203928488996, 0.729776804067894], [-0.425841081809707, 0.064819725066839]];
const plantForks = [[-0.25, -0.05], [-0.12, 0.05], [0.45, -0.1]];
const endlessBranches = [[-0.032463735618387, 0.342719575232529], [-0.204078569779921, 0.365521595289811], [0.302937250133287, 0.399977423937533]];
const juliaPresets = [
  ['二つの渦', spiralCenter[0] - spiralCenter[0] ** 2 + spiralCenter[1] ** 2, spiralCenter[1] - 2 * spiralCenter[0] * spiralCenter[1]],
  ['バシリカ', -1, 0],
  ['ウサギ', -0.12256117, 0.74486177],
  ['枝の迷路', -0.8, 0.156],
  ['飛行機', -1.75487767, 0],
  ['デンドライト', 0, 1],
  ['銀河', 0.355, 0.355],
  ['歯車', -0.7269, 0.1889],
  ['花火', -0.4, 0.6],
  ['巻き貝', 0.285, 0.01],
].map(([label, x, y]) => ({ label, options: { x: toViewFixed(x), y: toViewFixed(y), level: 0n } }));

// Where the limit set of a group winds inward: the point that repeating its first map leads to.
const spiralOf = (options) => kleinianGroup(options).middles[0];

const squareRoot = ([x, y]) => {
  const size = Math.hypot(x, y);
  return [Math.sqrt((size + x) / 2), (y < 0 ? -1 : 1) * Math.sqrt((size - x) / 2)];
};
const juliaParameter = ({ x, y, level }) => [x, y].map((value) => fromViewFixed(value) * 2 ** -Number(level));
function juliaFixedPoint(options) {
  const [x, y] = juliaParameter(options), [rootX, rootY] = squareRoot([1 - 4 * x, -4 * y]);
  return [(1 - rootX) / 2, -rootY / 2];
}
// A point that comes to the fixed point after three steps: z² + c takes it to a point whose
// image is -α, which has the same image as α.
function juliaSmallCopy(options) {
  const [cx, cy] = juliaParameter(options), [x, y] = juliaFixedPoint(options);
  const before = squareRoot([-x - cx, -y - cy]);
  return squareRoot([before[0] - cx, before[1] - cy]);
}

// A height of the Buddhabrot, which turns upside down about its middle.
const buddhaHeight = (y) => ({ upright }) => (upright ? y : 2 * buddhabrotMiddle - y);

// Each exhibit lists at least two highlights, the views its 見どころ buttons move to:
//   label            the button text
//   x, y             the center, in world units, or functions of the exhibit options
//   at               instead of x and y, decimal numbers as text for places deeper than 2^40
//   zoom             the zoom level as a power of two
//   aim              solids only: the yaw and pitch to turn to (by default the first side)
// Besides its texts and view, an exhibit describes how the explorer draws it:
//   pattern          index of a screen pattern; drawn by the pattern renderers
//   raster           computed as pixels, in workers:
//                    'pixels'  every pixel on its own; rows are shared among the workers
//                    'samples' a sum of random samples; each worker adds up a share of them
//                    'whole'   the whole picture in one worker
//   solid            rotated by dragging instead of panned
//   trajectory       solid only: a flow from flows.js drawn as one trajectory on Canvas 2D,
//                    with a time slider and playback instead of WebGL
//   span             height of the view in world units at zoom level 0. Shared links store
//                    the zoom level, so changing it changes what they show.
//   narrowAspect     width / height below which the view grows to keep the exhibit whole
//   centerX, centerY the center of the initial view, and startZoom its zoom level
//   focus            where the automatic zoom from there leads: [x, y] in fixed point, or a
//                    function of the exhibit options, whose result can have the zoom level of
//                    its fixed point as a third value. Without one the zoom follows the
//                    detail in sight.
//   maxSpeed         the largest factor for the speed of the automatic zoom, if it is not 10:
//                    faster, large parts of the picture would flash more than three times a
//                    second (see scripts/check-flashing.mjs)
//   palette          index of the palette that suits the exhibit
export const diagrams = {
  bloom: {
    group: 'patterns', palette: 0, pattern: 0, label: 'オーロラ模様', english: 'Aurora Pattern', detail: 'オーロラの色をした花の芯から花弁が際限なく生まれ、花のすき間にも小さな花が咲きます。', startZoom: 0.55,
    highlights: [{ label: '上下に並ぶ花', x: 0, y: 1 / 3, zoom: 5.7 }, { label: '大小の花のすき間', x: 1 / 3, y: 1 / 3, zoom: 4.5 }],
  },
  rosette: {
    group: 'patterns', palette: 1, pattern: 1, label: '星紋', english: 'Star Rosettes', detail: '八つの花弁と真珠の輪が、半分の大きさになりながら中心へ際限なく続きます。',
    highlights: [{ label: '接し合う二つの星紋', x: 0, y: 1 / 3, zoom: 5.7 }, { label: '大小の星紋', x: 1 / 3, y: 1 / 3, zoom: 4 }],
  },
  labyrinth: {
    group: 'patterns', palette: 4, pattern: 2, label: '格子回廊', english: 'Lattice Labyrinth', detail: '四角い壁と門が半分の大きさになりながら中心へ際限なく続く迷路です。光の糸が、ただ一つの道をたどります。', startZoom: 0.25,
    highlights: [{ label: '大小の迷路', x: 1 / 3, y: 1 / 3, zoom: 4.5 }, { label: '四つの迷路の間', x: 1 / 3, y: 1 / 3, zoom: 6 }],
  },
  ripples: {
    group: 'patterns', palette: 6, pattern: 3, label: '波紋', english: 'Interference Ripples', detail: '大小の雨粒が水面に広げる波紋が重なり、波がぶつかる所に光の網ができます。', startZoom: 0.6,
    highlights: [{ label: '大小五つの波紋', x: 1 / 64, y: 1 / 64, zoom: 4.6 }, { label: '波紋の間の光の網', x: 1 / 64, y: 0, zoom: 5 }],
  },
  shippo: {
    group: 'patterns', palette: 7, pattern: 4, label: '七宝つなぎ', english: 'Shippō Circles', detail: '同じ大きさの円を半径ずつ縦横にずらして重ね、重なりがレンズ形の花弁になります。',
    highlights: [{ label: '開きはじめた花弁', x: 0, y: 0, zoom: 4.2 }, { label: '大きな輪と小さな輪', x: 1 / 128, y: 0, zoom: 5.5 }],
  },
  seigaiha: {
    group: 'patterns', palette: 2, pattern: 5, label: '青海波', english: 'Seigaiha Waves', detail: '同心円の扇を半分ずつずらして段に重ね、波の鱗が並びます。',
    highlights: [{ label: '波の中から現れる波', x: 0, y: 0, zoom: 4.6 }, { label: '扇の重なり', x: 1 / 3, y: 1 / 3, zoom: 5.35 }],
  },
  // On the asanoha and kikkō lattice the origin is a vertex (a hexagon center), and a point
  // 2.5/7 across and 1/24 up a tile is the center of a triangle (a corner of three hexagons).
  asanoha: {
    group: 'patterns', palette: 3, pattern: 6, label: '麻の葉', english: 'Asanoha Leaves', detail: '正三角形の格子を中心から頂点への線で分け、六つの菱形が麻の葉の形に集まります。',
    highlights: [{ label: '葉の中心から開く星', x: 0, y: 0, zoom: 4.3 }, { label: '三角形の中心', x: (5 + 2.5 / 7) / 32, y: (3 + 1 / 24) / 32, zoom: 6 }],
  },
  kikko: {
    group: 'patterns', palette: 7, pattern: 7, label: '亀甲', english: 'Kikkō Hexagons', detail: '花を抱いた正六角形が、亀の甲羅のようにすき間なく並びます。',
    highlights: [{ label: '亀甲の中の亀甲', x: 0, y: 0, zoom: 4.6 }, { label: '三つの亀甲が接する角', x: (3 + 2.5 / 7) / 32, y: (5 + 1 / 24) / 32, zoom: 6.35 }],
  },
  turing: {
    group: 'patterns', palette: 2, pattern: turingPattern, label: 'チューリング模様', english: 'Turing Patterns', detail: '反応拡散方程式が作る斑点・迷路・網目が、大きさを変えて重なります。', startZoom: 0.35,
    highlights: [{ label: '上下対称の軸', x: 1 / 64, y: 1 / 32, zoom: 5.3 }, { label: '大小の模様の重なり', x: 1 / 3, y: 1 / 3, zoom: 4.4 }],
    options: { kind: { initial: 1, choices: Object.fromEntries(turingKinds.map(({ label }, index) => [index, label])) } },
  },
  koch: {
    group: 'geometry', palette: 3, label: 'コッホ雪片', english: 'Koch Snowflake', detail: '正三角形の各辺を三等分し、中央に外向きの正三角形を加え続けます。内側は、大小の雪片で隙間なく埋まります。', span: 1.5, yScale: Math.sqrt(3) / 2, narrowAspect: 0.85, startZoom: 0.19, focus: [viewUnit / 3n, 0n],
    highlights: [
      { label: '枝が触れ合う一点', x: 1 / 3, y: 0, zoom: 2.75 },
      { label: '雪片に囲まれた星形', x: 0, y: 0, zoom: 1.05 },
      { label: '10億倍の海岸線', x: 1 / 8, y: 5 / 12, zoom: 30.087 },
    ],
  },
  triangle: {
    group: 'geometry', palette: 2, label: 'シェルピンスキーのギャスケット', english: 'Sierpiński Triangle', detail: '正三角形を4つに分け、中央を除いた3つの三角形で同じ操作を繰り返します。', span: 1.5, yScale: Math.sqrt(3) / 2, narrowAspect: 1.05, startZoom: 0.5, focus: trianglePoint(),
    highlights: [
      { label: '空洞の上に並ぶ三角形', x: 0, y: 0, zoom: 1.6 },
      { label: '三角形が触れ合う点', x: 1 / 8, y: -1 / 4, zoom: 2.1 },
      { label: '10億倍の三角形', x: -1 / 14, y: 1 / 14, zoom: 30.397 },
    ],
  },
  carpet: {
    group: 'geometry', palette: 4, label: 'シェルピンスキーのカーペット', english: 'Sierpiński Carpet', detail: '正方形を9つに分け、中央を除いた8つの正方形で同じ操作を繰り返します。', span: 1.45, yScale: 1, narrowAspect: 1, startZoom: 0.35, focus: [viewUnit / 4n, viewUnit / 8n],
    highlights: [
      { label: '中央の窓', x: 0, y: 0, zoom: 1.35 },
      { label: '大小の窓', x: 1 / 4, y: 1 / 8, zoom: 2.2 },
      { label: '10億倍の窓', x: 1 / 4, y: 1 / 8, zoom: 30.247 },
    ],
  },
  mandelbrot: {
    group: 'complex', palette: 0, raster: 'pixels', label: 'マンデルブロ集合', english: 'Mandelbrot Set', detail: '複素数 c ごとに z² + c を繰り返し、発散するまでの回数と境界までの近さを色で示します。', span: 3.45, yScale: 1, focus: [0n, viewUnit],
    highlights: [
      { label: '二重らせん', x: -0.743643887037158, y: 0.131825904205312, zoom: 14.8 },
      { label: 'タツノオトシゴの谷', x: -0.7464, y: 0.1105, zoom: 9.2 },
      { label: 'らせんに囲まれた円', at: ['-0.743643887037158704752191506114774', '0.131825904205311970493132056385139'], zoom: 48 },
      { label: '四つの渦', at: ['-1.7499357218920984460466651243594', '0.0000000890808697365708495087578'], zoom: 62 },
    ],
    centerX: toViewFixed(-0.765), startZoom: 0.4, narrowAspect: 1.04,
  },
  julia: {
    group: 'complex', palette: 0, raster: 'pixels', label: 'ジュリア集合', english: 'Julia Set', detail: '複素数 c を固定し、点ごとに異なる初期値から z² + c を繰り返します。', span: 3.5, yScale: 1, focus: (c) => juliaCenter(c),
    highlights: [
      { label: '動かない点のまわり', x: (options) => juliaFixedPoint(options)[0], y: (options) => juliaFixedPoint(options)[1], zoom: 3 },
      { label: '中央のつなぎ目', x: 0, y: 0, zoom: 1.7 },
      { label: '小さな写し', x: (options) => juliaSmallCopy(options)[0], y: (options) => juliaSmallCopy(options)[1], zoom: 4.5 },
    ],
    startZoom: 0.58, narrowAspect: 1.7,
    presets: juliaPresets,
  },
  ship: {
    group: 'complex', palette: 7, raster: 'pixels', maxLevel: 39n, label: 'バーニングシップ', english: 'Burning Ship', detail: '複素数の実部と虚部に絶対値を使うと、船影のような輪郭が現れます。', span: 3.45, narrowAspect: 1.42, yScale: 1, focus: [toViewFixed(-1.770559325493963), toViewFixed(0.05109657571913639)],
    highlights: [
      { label: '小さな船影', x: -1.7615, y: 0.0375, zoom: 5.15 },
      { label: '塔の透かし彫り', x: -1.7745, y: 0.049, zoom: 8 },
      { label: '双子の塔', x: -1.9408, y: 0.0045, zoom: 8.4 },
      { label: '水平線の街並み', x: -1.575, y: 0.02, zoom: 6 },
    ],
    centerX: toViewFixed(-0.42), centerY: toViewFixed(0.62), startZoom: 0.4,
  },
  newton: {
    group: 'complex', maxSpeed: 5.6, palette: 6, raster: 'pixels', maxLevel: 39n, label: 'ニュートン・フラクタル', english: 'Newton Fractal',
    detail: 'zᵏ = 1（k は 3〜5）を解くニュートン法が、どの根にたどり着くかを色で、そこまでの歩数を明暗で示します。色の境目には、根の数だけの色がすべて集まります。',
    span: 3.5, yScale: 1, focus: [0n, 0n],
    highlights: [
      { label: '花びらの結び目', x: -0.776, y: ({ degree }) => degree === 4 ? 0.8 : 0, zoom: 2.4 },
      { label: '中心から伸びる鎖', x: 0, y: 0, zoom: 2.5 },
    ],
    options: { degree: { ...iterationDegree, initial: 5, legacy: 3 } },
  },
  apollonian: {
    group: 'geometry', palette: 3, maxLevel: 40n, label: 'アポロニウスの円充填', english: 'Apollonian Gasket',
    detail: '互いに接する3つの円のすき間へ、そのすべてに接する円を加えることを繰り返します。円の中の数は曲率（半径の逆数）で、どれも整数になります。',
    span: 2.6, narrowAspect: 0.98, yScale: 1, startZoom: 0.17,
    // Each circle around this point is 2.89 times smaller than the last one, all the way in.
    focus: [toViewFixed(0.3515775842541436), toViewFixed(0.5688644810057834)],
    highlights: [
      { label: 'らせん状に縮む円', x: 0.3515775842541436, y: 0.5688644810057834, zoom: 4.2 },
      { label: '接点へ並ぶ円', x: 0, y: 0.21, zoom: 2.35 },
      { label: '曲率が1億を超える円', x: 0.3515775842541436, y: 0.5688644810057834, zoom: 27 },
    ],
  },
  inversion: {
    group: 'geometry', maxSpeed: 5, palette: 6, maxLevel: 40n, label: '円反転フラクタル', english: 'Circle Inversion Fractal',
    detail: '交わらない3つの円を鏡にすると、それぞれの円の内側にほかの2つの像が映り、その中にも像が映ります。光る点は、像がどこまでも縮んで集まる先です。',
    span: 3.65, narrowAspect: 1.02, yScale: 1, centerY: toViewFixed(-0.25), startZoom: -0.21,
    // Here the images in the first, second and third mirror follow each other without end.
    focus: [toViewFixed(0.1336398840896921), toViewFixed(0.27587106916096238)],
    highlights: [
      { label: '鏡の中に続く鏡', x: 0.2, y: 0.25, zoom: 2.6 },
      { label: '2枚の鏡の極限点', x: 0.21071307505705478, y: -0.75, zoom: 5 },
      { label: '3枚の鏡を巡る極限点', x: 0.1336398840896921, y: 0.27587106916096238, zoom: 12.4 },
    ],
  },
  kleinian: {
    group: 'geometry', maxSpeed: 8, palette: 0, maxLevel: 36n, label: 'クライン群の極限集合', english: 'Kleinian Limit Set',
    detail: '2つのメビウス変換を繰り返したときに点が集まる先の集合です。ひと続きの曲線が無数の円をめぐり、互いに接する円の列がらせんを描きます。',
    span: 4.9, narrowAspect: 1, yScale: 1, startZoom: 1.14, focus: (options) => spiralOf(options).map(toViewFixed),
    highlights: [
      { label: '中心の円の列', x: 0, y: 0, zoom: 3.6 },
      { label: '円の列が分かれる所', x: 0.42, y: 0.48, zoom: 3.4 },
      { label: '円の列の奥', x: (options) => spiralOf(options)[0], y: (options) => spiralOf(options)[1], zoom: 7 },
    ],
    options: {
      preset: { initial: 1, choices: Object.fromEntries([...kleinianPresets.map(({ label }) => label), 'スライスで選んだ点']
        .map((label, index) => [index, label])) },
      // μ of a group picked on the Maskit slice, in millionths. Older links have none.
      mx: { initial: -705673, min: -2 * kleinianScale, max: 2 * kleinianScale, integer: true, legacy: 0 },
      my: { initial: 1640000, min: 1.2 * kleinianScale, max: 4 * kleinianScale, integer: true, legacy: 1.95 * kleinianScale },
    },
  },
  maskit: {
    group: 'geometry', palette: 0, raster: 'pixels', maxLevel: 30n, label: 'マスキット・スライス', english: 'Maskit Slice',
    detail: '複素数 μ ごとに a(z) = μ + 1/z と b(z) = z + 2 で群を作り、その極限集合がつながった曲線になる μ を明るく塗ります。境界には分数 p/q ごとにカスプがあり、上へ光の筋が、下へ葉の形が延びます。葉の芯では、p/q に対応する変換が回転になります。点を選ぶとその μ の極限集合を開けます。',
    span: 3, narrowAspect: 1.3, yScale: 1, centerY: toViewFixed(0.22), startZoom: 1.2,
    // The end of the ray whose slope is the square of the golden ratio's inverse.
    focus: [toViewFixed(-0.7056734967963210), toViewFixed(1.6168866452673230 - maskitCenter)],
    highlights: [
      { label: '黄金比の点', x: -0.7056734967963210, y: 1.637 - maskitCenter, zoom: 5 },
      { label: '1/2のカスプ', x: -1, y: Math.sqrt(3) - maskitCenter, zoom: 6 },
      { label: 'カスプへ登る稜線', x: -0.5, y: 0.08, zoom: 2.6 },
    ],
  },
  hyperbolic: {
    group: 'geometry', palette: 4, raster: 'pixels', maxLevel: 36n, label: '双曲タイリング', english: 'Hyperbolic Tiling',
    detail: 'ポアンカレ円板では、縁に近いほど長さが縮んで見えます。同じ大きさの正多角形が円の縁へ向かって無限に並び、拡大しても小さなタイルが続きます。',
    span: 2.2, narrowAspect: 1, yScale: 1, focus: [toViewFixed(0.6), toViewFixed(0.8)],
    highlights: [{ label: '縁へ縮んでいくタイル', x: 0.42, y: 0.42, zoom: 1.4 }, { label: '円の縁', x: 0.57, y: 0.76, zoom: 4 }],
    options: { tiling: { initial: 0, choices: Object.fromEntries(hyperbolicTilings.map(({ label }, index) => [index, label])) } },
  },
  dragon: {
    group: 'geometry', maxSpeed: 5, palette: 4, maxLevel: 40n, label: 'ヘイウェイのドラゴン曲線', english: 'Heighway Dragon', detail: '紙を折って開くような規則で、右と左へ折れ曲がる線を描きます。', span: 2.55, yScale: 1, narrowAspect: 0.96, startZoom: 0.17, focus: [toViewFixed(-0.1007874015748034), toViewFixed(0.137007874015748)],
    highlights: [
      { label: '渦の岸辺', ...onCurve('dragon', 2 / 5, -1 / 5), zoom: 2.3 },
      { label: '巻き込む尾', ...onCurve('dragon', -0.048, -0.013), zoom: 2.1 },
      { label: '奥に続く入り江', ...onCurve('dragon', 2 / 5, -1 / 5), zoom: 11.7 },
    ],
    options: curveOptions(13, 3, 13),
  },
  pythagoras: {
    group: 'geometry', palette: 7, maxLevel: 40n, label: 'ピタゴラスの木', english: 'Pythagoras Tree', detail: '正方形の上の直角三角形から、2つの小さな正方形が枝分かれします。三平方の定理により、2つの面積の和は、いつももとの正方形と同じです。', span: 2.7, yScale: 1, focus: (options) => treeSpiral(options).map(toViewFixed),
    centerX: toViewFixed(-0.283), centerY: toViewFixed(-0.09), startZoom: 0.165, narrowAspect: 1.38,
    highlights: [
      { label: '渦を巻く枝先', x: (options) => treeSpiral(options)[0], y: (options) => treeSpiral(options)[1], zoom: 1.7 },
      { label: '枝の間に下がる渦', x: (options) => innerTreeSpiral(options)[0], y: (options) => innerTreeSpiral(options)[1], zoom: 2.3 },
      { label: '幹と最初の枝', x: -0.05, y: -0.45, zoom: 0.8 },
    ],
    options: { angle: { initial: 36, min: 25, max: 65, integer: true } },
  },
  gosper: {
    group: 'geometry', maxSpeed: 8, palette: 7, maxLevel: 40n, label: 'ゴスパー曲線', english: 'Gosper Curve', detail: '60度ずつ向きを変える一本の線が、領域を埋めるように伸びます。', span: 2.65, yScale: 1, narrowAspect: 0.98, startZoom: 0.22, focus: [toViewFixed(0.0242914979757096), toViewFixed(0.5399510614688408)],
    highlights: [
      { label: '島どうしの境', ...onCurve('gosper', 0.563, -0.236), zoom: 1.3 },
      { label: 'ぎざぎざの海岸線', ...onCurve('gosper', 0.475, -0.654), zoom: 1.8 },
      { label: '奥の折り返し', ...onCurve('gosper', 5 / 26, -3 * Math.sqrt(3) / 26), zoom: 11.7 },
    ],
    options: curveOptions(4, 1, 5, 5),
  },
  fern: {
    group: 'growth', maxSpeed: 5.6, palette: 2, raster: 'samples', maxLevel: 32n, label: 'バーンズリーのシダ', english: 'Barnsley Fern',
    detail: '4種類の変換で点を移動させると、株と似た形の小葉が集まります。小葉はさらに小さな小葉でできていて、どこまで拡大してもシダが続きます。',
    span: 2.85, narrowAspect: 0.6, yScale: 1, startZoom: 0.1, centerX: toViewFixed(0.05),
    focus: [toViewFixed(0.2390077957159921), toViewFixed(-0.1075234934236888)],
    highlights: [{ label: '小葉の重なり', x: 0.24, y: -0.05, zoom: 2.1 }, { label: '小葉の中の小葉', x: 0.2390077957159921, y: -0.1075234934236888, zoom: 7.7 }],
  },
  rauzy: {
    group: 'growth', palette: 7, raster: 'pixels', maxLevel: 30n, label: 'ロージー・フラクタル', english: 'Tribonacci Rauzy Fractal',
    detail: '0→01、1→02、2→0 の置換を繰り返し、文字の累積出現数を平面に写します。次の文字に応じて3領域を色分けし、平面をすき間なく埋める隣の同じ形も暗く描きます。',
    span: 2.65, narrowAspect: 1.3, yScale: 1, centerX: toViewFixed(0.30), centerY: toViewFixed(0.13), startZoom: 0.18,
    // The three regions meet here at every scale.
    focus: [toViewFixed(0.5957439419765597), toViewFixed(0.2544258894163699)],
    highlights: [{ label: '3領域が集まる点', x: 0.5957, y: 0.2544, zoom: 3 }, { label: '隣の図形とかみ合う縁', x: 0.95, y: 0.45, zoom: 1.8 }],
  },
  dla: {
    group: 'growth', palette: 0, raster: 'whole', maxLevel: 6n, label: '拡散律速凝集', english: 'Diffusion-Limited Aggregation',
    detail: 'ランダムに移動する粒子が結晶に触れると付着し、枝を伸ばします。先に多くの粒子が付いた枝ほど太く描きます。誘電破壊モデルに切り替えると、電位の分布に従って稲妻のように伸びます。',
    span: 3.25, narrowAspect: 1.04, yScale: 1, centerX: toViewFixed(0.1), centerY: toViewFixed(0.1), startZoom: -0.56,
    // The tip of a branch that every size of the first cluster has. Others grow elsewhere.
    focus: ({ model, seed, stick, shape, compare, particles }) => model === dlaModels.walk && seed === 103 && stick === 100
      && !shape && !compare && particles >= 9000 ? [toViewFixed(-1.536), toViewFixed(-0.241)] : undefined,
    highlights: [{ label: '光る枝先', x: 1.6, y: 0.2, zoom: 1.2 }, { label: '結晶の核', x: 0, y: 0, zoom: 1.4 }],
    options: {
      seed: { initial: 103, min: 0, max: 4294967295, integer: true },
      particles: { initial: 9000, min: 1, max: 100000, integer: true },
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
    group: 'growth', palette: 0, raster: 'samples', maxLevel: 6n, label: 'フラクタルフレーム', english: 'Fractal Flame',
    detail: '点を回転させたり曲げたりして、よく通る場所を明るく描きます。色は、どの変換を通ってきたかで変わります。',
    span: 3, narrowAspect: 0.96, yScale: 1, startZoom: 0.08, focus: [toViewFixed(0.262), toViewFixed(0.278)],
    highlights: [{ label: '光の重なり', x: 0.55, y: 0.5, zoom: 1.6 }, { label: '薄い光の膜', x: 0.36, y: -0.4, zoom: 3 }],
    options: { preset: { initial: 2, choices: Object.fromEntries(flames.map(({ label }, index) => [index, label])) } },
  },
  butterfly: {
    group: 'growth', palette: 1, raster: 'pixels', maxLevel: 10n, label: 'ホフスタッターの蝶', english: 'Hofstadter Butterfly',
    detail: '磁場の中の結晶で電子がとれるエネルギーです。横は磁束、縦はエネルギーで、黒い線が許される帯です。帯のすき間はホール伝導度を決める整数で塗り分け、正負で色合いを変えます。',
    span: 9.6, narrowAspect: 0.89, yScale: 1, startZoom: 0.1,
    // At the golden flux the spectrum around zero energy repeats itself forever.
    focus: [toViewFixed(7 * (1 - Math.sqrt(5) / 2)), 0n],
    highlights: [
      { label: '上の翼に収まる蝶', x: 0, y: 2, zoom: 2.3 }, { label: '翼のすき間に並ぶ蝶', x: -1.7, y: 0.4, zoom: 2.6 },
      { label: '傾いた小さな蝶', x: 0.7, y: 1.95, zoom: 4.2 },
    ],
  },
  takagi: {
    group: 'growth', palette: 4, label: '高木曲線', english: 'Takagi Curve',
    detail: '幅と高さが半分ずつの三角波を足すと、細かい折れが現れます。色の層の一枚ごとが、足した波の一つにあたります。項数を増やすと、連続でどこでも微分できない高木関数に近づきます。',
    span: 1.02, narrowAspect: 1.36, startZoom: 0.29, yScale: 1, focus: takagiPoint(toViewFixed(-0.3)),
    highlights: [
      { label: '中央の深い谷', x: 0, y: 0.25, zoom: 2.2 },
      { label: '山腹に乗る同じ形', x: -0.25, y: 0.2, zoom: 2.1 },
      { label: '1000万倍の山並み', x: -0.3, y: 0.2, zoom: 23.544 },
    ],
    options: { terms: { initial: 10, min: 1, max: 14, integer: true } },
  },
  menger: {
    group: 'solid', palette: 4, solid: true, maxLevel: 10n, label: 'メンガーのスポンジ', english: 'Menger Sponge', detail: '立方体を27個に分け、中央と各面の中央をくり抜きます。ドラッグで回転し、内部にも入れます。', span: 3, yScale: 1, startZoom: 0.65, focus: [0n, 0n],
    highlights: [
      { label: '正面の穴をのぞく', x: 0, y: 0, zoom: 2.2, aim: { yaw: 0.1, pitch: 0.08 } },
      { label: '穴の内側を見る', x: 0, y: 0, zoom: 0.6 },
      { label: '角に並ぶ小さな穴', x: 0, y: 0, zoom: 6, aim: { yaw: 0.785, pitch: 0.6155 } },
    ],
    options: { ...turned(0.62, 0.42), depth: depthOption(3), inside: { initial: 0, min: 0, max: 1, integer: true } },
    validOptions: ({ inside, depth }) => !inside || depth !== 0,
  },
  hilbert: {
    group: 'geometry', palette: 2, maxLevel: 40n, label: 'ヒルベルト曲線', english: 'Hilbert Curve', detail: '正方形を4区画に分け、向きを変えた曲線を一本につなぎます。', span: 2.55, yScale: 1, narrowAspect: 0.97, startZoom: 0.12, focus: [toViewFixed(-0.3440860215053764), toViewFixed(-0.3440860215053764)],
    highlights: [
      { label: '区画をつなぐ線', ...onCurve('hilbert', 1 / 4, 0), zoom: 2.1 },
      { label: '4096倍の折り返し', ...onCurve('hilbert', -1 / 6, -1 / 6), zoom: 12.12 },
    ],
    options: curveOptions(5, 1, 7),
  },
  moore: {
    group: 'geometry', palette: 1, maxLevel: 40n, label: 'ムーア曲線', english: 'Moore Curve', detail: '4つの曲線をつなぎ、始点へ戻る閉じた経路で正方形を埋めます。', span: 2.55, yScale: 1, narrowAspect: 0.96, startZoom: 0.09, focus: [toViewFixed(-0.7111111111111111), toViewFixed(-0.3555555555555556)],
    highlights: [
      { label: '輪の内側と外側', x: 0, y: 0, zoom: 1.05 },
      { label: '4096倍の迷路', ...onCurve('moore', -1 / 6, 1 / 6), zoom: 12.09 },
    ],
    options: curveOptions(4, 1, 7),
  },
  peano: {
    group: 'geometry', maxSpeed: 4, palette: 0, maxLevel: 41n, label: 'ペアノ曲線', english: 'Peano Curve', detail: '正方形を3×3に分け、折り返しながら各区画をたどります。', span: 2.55, yScale: 1, narrowAspect: 0.97, startZoom: 0.12, focus: [0n, 0n],
    highlights: [
      { label: '九つに分かれる区画', x: 0, y: 0, zoom: 1.4 },
      { label: '四つの区画の角', ...onCurve('peano', 1 / 18, 1 / 18), zoom: 4.2 },
    ],
    options: curveOptions(3, 1, 4),
  },
  levy: {
    group: 'geometry', palette: 6, maxLevel: 40n, label: 'レヴィのC曲線', english: 'Lévy C Curve', detail: '各線分を直角に折れる2本の線分に置き換え続けます。', span: 2.55, yScale: 1, narrowAspect: 1.6, startZoom: 0.85, focus: [toViewFixed(0.1015873015873016), toViewFixed(0.4317460317460317)],
    highlights: [
      { label: '輪の中の輪', ...onCurve('levy', 1 / 2, 0.7), zoom: 2.35 },
      { label: '重なるレース編み', ...onCurve('levy', 3 / 5, 4 / 5), zoom: 5.1 },
    ],
    options: curveOptions(12, 1, 13),
  },
  kochline: {
    group: 'geometry', palette: 1, maxLevel: 40n, label: 'コッホ曲線', english: 'Koch Curve', detail: '一本の線を三等分し、中央を山形に置き換え続けます。', span: 2.55, yScale: 1, narrowAspect: 1.78, startZoom: 1.03, focus: [toViewFixed(-0.275), toViewFixed(-0.158771324027147)],
    highlights: [
      { label: '中央の頂', x: 0, y: 0.2, zoom: 2.2 },
      { label: '山あいの谷', x: -0.3365, y: -0.12, zoom: 2.6 },
    ],
    options: curveOptions(5, 1, 7),
  },
  terdragon: {
    group: 'geometry', maxSpeed: 1.26, palette: 6, maxLevel: 40n, label: 'ター・ドラゴン曲線', english: 'Terdragon', detail: '各線分を120度で折り返す3本の線分に置き換えます。', span: 2.55, yScale: 1, narrowAspect: 1.01, startZoom: 0.2, focus: [toViewFixed(-0.245009074410163), toViewFixed(-0.0282912110129211)],
    highlights: [
      { label: '入り江のかたち', ...onCurve('terdragon', 23 / 38, -Math.sqrt(3) / 38), zoom: 2.3 },
      { label: '敷き詰まる枝', ...onCurve('terdragon', 1 / 2, 0), zoom: 3.4 },
      { label: '100万倍の海岸', ...onCurve('terdragon', 23 / 38, -Math.sqrt(3) / 38), zoom: 20.132 },
    ],
    options: curveOptions(7, 1, 8),
  },
  arrowhead: {
    group: 'geometry', palette: 2, maxLevel: 40n, label: 'シェルピンスキーの矢じり曲線', english: 'Sierpiński Arrowhead', detail: '60度の折り返しを重ねて、三角形のすき間を残す線を描きます。すき間は、線のどちら側にあるかで塗り分けています。', span: 2.55, yScale: 1, narrowAspect: 1.14, startZoom: 0.25, focus: [toViewFixed(-0.2), toViewFixed(0.0712666738530937)],
    highlights: [
      { label: '入れ子の三角形', ...onCurve('arrowhead', 2 / 5, 4 * Math.sqrt(3) / 15), zoom: 2.3 },
      { label: '中央の空白', ...onCurve('arrowhead', 1 / 2, 0.226), zoom: 1.4 },
    ],
    options: curveOptions(6, 1, 8),
  },
  minkowski: {
    group: 'geometry', palette: 7, maxLevel: 40n, label: 'ミンコフスキー曲線', english: 'Minkowski Sausage', detail: '直角に折れる8本の線分で、線の両側に細かい凹凸を作ります。もとの線分との間に塗った面は、上と下で同じ広さです。', span: 2.55, yScale: 1, narrowAspect: 1.5, startZoom: 0.76, focus: [toViewFixed(-0.3929961089494163), toViewFixed(0.2879377431906615)],
    highlights: [
      { label: '折れ曲がる稜線', ...onCurve('minkowski', 78 / 257, 37 / 257), zoom: 2.3 },
      { label: '中央のくびれ', x: 0, y: 0, zoom: 1.6 },
    ],
    options: curveOptions(3, 1, 4),
  },
  kochisland: {
    group: 'geometry', palette: 3, maxLevel: 40n, label: '二次コッホ島', english: 'Quadratic Koch Island', detail: '正方形の各辺を直角に折りながら、閉じた海岸線を描きます。', span: 2.65, yScale: 1, narrowAspect: 1, startZoom: 0.24, focus: [toViewFixed(0.4733063883694277), toViewFixed(-0.5867165349580746)],
    highlights: [
      { label: '岬と入り江', ...onCurve('kochisland', 127 / 274, -41 / 274), zoom: 2.3 },
      { label: '島の奥の内海', ...onCurve('kochisland', 0.489, 0.952), zoom: 1.7 },
      { label: '1000万倍の海岸線', ...onCurve('kochisland', 127 / 274, -41 / 274), zoom: 23.494 },
    ],
    options: curveOptions(3, 1, 4),
  },
  cantor: {
    group: 'geometry', palette: 7, label: 'カントール・ダスト', english: 'Cantor Dust', detail: '正方形を3×3に分け、四隅の正方形だけを残す操作を繰り返します。残るのは、どこまで拡大しても4つに分かれる点の集まりです。', span: 2.55, yScale: 1, narrowAspect: 1, startZoom: 0.09, focus: [-viewUnit / 2n, viewUnit / 2n],
    highlights: [
      { label: '四つに分かれる階段', x: -4 / 9, y: 4 / 9, zoom: 2.15 },
      { label: '中央の十字の谷', x: 0, y: 0, zoom: 1.05 },
      { label: '10億倍の光の粒', x: -1 / 2, y: 1 / 2, zoom: 29.987 },
    ],
  },
  ford: {
    group: 'geometry', palette: 2, maxLevel: 40n, label: 'フォード円', english: 'Ford Circles',
    detail: '分数 p/q ごとに、数直線上のその位置へ直径 1/q² の円を置きます。円は重ならず、隣り合う分数の円どうしが接します。',
    span: 3.3, narrowAspect: 1.3, yScale: 1, centerY: toViewFixed(0.08), startZoom: 0.31,
    // The inverse of the golden ratio, which fractions approach more slowly than any other number.
    focus: [toViewFixed(-0.2360679774997897), toViewFixed(-0.75)],
    highlights: [
      { label: '黄金比へ近づく分数', x: -0.2360679774997897, y: -0.7, zoom: 4.4 },
      { label: '分母が数百の円', x: -0.2360679774997897, y: -0.749972, zoom: 14.7 },
    ],
    fraction: { numerator: 2, denominator: 5, maxDenominator: 64 },
  },
  multibrot: {
    group: 'complex', palette: 3, raster: 'pixels', maxLevel: 39n, label: 'マルチブロ集合', english: 'Multibrot Set', detail: 'zの累乗を3〜5次に変え、境界の対称性を見比べます。', span: 3.8, yScale: 1, startZoom: 0.28, focus: [toViewFixed(0.19646750771065274), toViewFixed(0.7681948487308781)],
    highlights: [
      { label: '枝の上の小さな集合', x: 0.596, y: ({ power }) => ({ 3: 0.6862, 4: 1.0388, 5: 0.8577 })[power], zoom: 5.8 },
      { label: '縁に並ぶ小さな集合', x: 0.606, y: ({ power }) => ({ 3: 0.24, 4: 0.1, 5: 0.04 })[power], zoom: 5.8 },
    ],
    options: { power: iterationDegree },
  },
  tricorn: {
    group: 'complex', palette: 6, raster: 'pixels', maxLevel: 39n, label: 'トライコーン', english: 'Tricorn', detail: '複素共役を取ってから二乗すると、3本の角を持つ形が現れます。', span: 3.9, narrowAspect: 0.865, yScale: 1, centerX: toViewFixed(-0.5), startZoom: -0.05, focus: [toViewFixed(0.7432892923841665), toViewFixed(0.9180060405760293)],
    highlights: [
      { label: '小さなトライコーン', x: -1.765, y: 0, zoom: 5.8 },
      { label: '燃え上がる縁', x: -1.06, y: 0.15, zoom: 4.6 },
      { label: '右上の糸', x: 0.7432, y: 0.9296, zoom: 6.1 },
    ],
  },
  phoenix: {
    group: 'complex', maxSpeed: 4.5, palette: 1, raster: 'pixels', maxLevel: 39n, label: 'フェニックス', english: 'Phoenix Fractal', detail: '二乗した値に一つ前の値を混ぜて、羽根のように重なる境界を描きます。', span: 3.45, narrowAspect: 0.6, yScale: 1, centerX: toViewFixed(0.04), startZoom: 0.21, focus: [toViewFixed(0.1924383221344195), toViewFixed(0.9165571275495225)],
    highlights: [
      { label: '渦を巻く羽根', x: 0.45, y: 0.75, zoom: 3.4 },
      { label: '頭の冠羽', x: -0.4, y: 0.95, zoom: 3.4 },
      { label: 'くるりと巻いた羽根', x: 0.37, y: 0.38, zoom: 5 },
    ],
  },
  celtic: {
    group: 'complex', palette: 5, raster: 'pixels', maxLevel: 39n, label: 'ケルト', english: 'Celtic Mandelbrot',
    detail: '二乗した複素数の実部だけを絶対値に変えます。実軸の上ではマンデルブロ集合と同じ計算になり、上下の縁は組みひものように折れ曲がります。',
    span: 3.6, narrowAspect: 0.67, yScale: 1, centerX: toViewFixed(-0.83), startZoom: -0.18, focus: [toViewFixed(-1.6279939525732134), toViewFixed(0.029619975240702923)],
    highlights: [
      { label: '雪の結晶', x: -1.6254, y: 0, zoom: 5.45 },
      { label: '編み込まれた網', x: -0.749, y: 1.351, zoom: 4.1 },
      { label: '左上の小さな島', x: -1.4706, y: 0.6403, zoom: 4 },
      { label: '雪の鎖', x: -1.5648, y: 0.0038, zoom: 4.2 },
    ],
  },
  buffalo: {
    group: 'complex', maxSpeed: 8, palette: 4, raster: 'pixels', maxLevel: 39n, label: 'バッファロー', english: 'Buffalo Fractal',
    detail: '二乗した複素数の実部と虚部の両方を絶対値に変えます。バーニングシップと同じ向きに描くと、角を持つ獣の頭のような輪郭が現れます。',
    span: 2.6, narrowAspect: 1.34, yScale: 1, centerX: toViewFixed(-0.5), centerY: toViewFixed(0.63), focus: [toViewFixed(-1.8628162101762635), toViewFixed(0.02607578248342268)],
    highlights: [
      { label: '氷の大聖堂', x: -1.75, y: 0.03, zoom: 5 },
      { label: '雪の並木', x: -1.63, y: 0.02, zoom: 4.2 },
      { label: '水に映る塔', x: -1.9408, y: 0, zoom: 7 },
    ],
  },
  lambda: {
    group: 'complex', maxSpeed: 5, palette: 0, raster: 'pixels', maxLevel: 39n, label: 'ラムダ集合', english: 'Lambda Set',
    detail: 'ロジスティック写像 z ↦ λz(1 − z) を臨界点 1/2 から繰り返し、軌道が発散しない λ を描きます。λ = 1 を中心に左右対称な、二つのマンデルブロ集合が背中合わせになった形です。',
    span: 2.9, narrowAspect: 2.31, yScale: 1, centerX: toViewFixed(1), startZoom: -0.05, focus: [toViewFixed(2.15964057374991), toViewFixed(1.015903304694071)],
    highlights: [
      { label: '五つに分かれる枝', x: 2.9229, y: 0.6684, zoom: 6.3 },
      { label: '向かい合う渦', x: 3.0312, y: 0.1339, zoom: 9.6 },
      { label: '丸い縁に生える木', x: 2.2, y: 1.01, zoom: 4.3 },
      { label: '右端の小さな集合', x: 3.8319, y: 0, zoom: 5.5 },
    ],
  },
  nova: {
    group: 'complex', palette: 0, raster: 'pixels', maxLevel: 39n, label: 'Novaフラクタル', english: 'Nova Fractal',
    detail: 'z³ = 1 を解くニュートン法の1歩ごとに複素数 c を加え、落ち着くまでの歩数を色で示します。いつまでも落ち着かない c は、暗いドームの形に集まります。',
    span: 3, narrowAspect: 1.27, yScale: 1, centerX: toViewFixed(-0.45), startZoom: 1, focus: [toViewFixed(-0.41969332632894013), toViewFixed(0.40455609900671313)],
    highlights: [
      { label: '泡のあいだの黒い渦', x: -0.499, y: 0.114, zoom: 5.5 },
      { label: '十字に光る小さな集合', x: -0.7546, y: 0, zoom: 5.5 },
      { label: '黒真珠の列', x: -0.035, y: 0.484, zoom: 3.5 },
    ],
  },
  magnet: {
    group: 'complex', palette: 2, raster: 'pixels', maxLevel: 36n, label: 'Magnetフラクタル', english: 'Magnet Fractal',
    detail: '磁性体のモデルから生まれた有理関数の反復です。外側の点は 1 に落ち着き、泡の中の点は無限大へ発散します。それぞれの歩数を色で示し、どちらにもならない点は暗いドームになります。',
    span: 5.6, narrowAspect: 0.82, yScale: 1, centerX: toViewFixed(1.3), startZoom: 0.15, focus: [toViewFixed(0.6932584035824322), toViewFixed(1.9656264402295553)],
    highlights: [
      { label: '黒い泡と小さな集合', x: 0.6921, y: 1.9648, zoom: 7.7 },
      { label: '泡のすき間', x: 2.286, y: 0.8926, zoom: 3.3 },
      { label: '組みひもの交差', x: 3.0198, y: 0.1549, zoom: 6.95 },
      { label: '上の縁の泡', x: 1.5634, y: 1.5241, zoom: 2.05 },
    ],
  },
  buddha: {
    group: 'complex', maxSpeed: 5.6, palette: 7, raster: 'samples', maxLevel: 9n, label: 'ブッダブロ', english: 'Buddhabrot',
    detail: '発散する軌道が通った場所を、多く通ったところほど明るく描きます。色は、発散するまでの長さで変わります。',
    span: 3.8, narrowAspect: 0.76, yScale: 1, centerY: toViewFixed(buddhabrotMiddle), startZoom: 0.45, focus: (options) => [0n, toViewFixed(buddhaHeight(0.3211552)(options))],
    highlights: [
      { label: '頭に重なる輪', x: 0, y: buddhaHeight(0), zoom: 2.2 },
      { label: '頂上の小さな仏', x: 0, y: buddhaHeight(0.6812), zoom: 6.2 },
      { label: '輪の上に続く輪', x: 0, y: buddhaHeight(0.3), zoom: 4.6 },
    ],
    options: {
      samples: { initial: 48000, min: 2000, max: 144000, integer: true },
      upright: { label: '向き', initial: 1, legacy: 0, choices: { 1: '仏像の向き', 0: '上下を逆に' } },
    },
  },
  lyapunov: {
    group: 'growth', palette: 4, raster: 'pixels', maxLevel: 23n, label: 'Markus–Lyapunovフラクタル', english: 'Markus–Lyapunov Fractal',
    detail: 'ロジスティック写像の係数を、横軸のAと縦軸のBに順番に切り替えます。軌道が周期に落ち着く安定域を立体的に、落ち着かないカオス域を暗く描きます。',
    span: 1.55, yScale: 1, centerX: toViewFixed(2.96), centerY: toViewFixed(2.96), startZoom: -0.5, narrowAspect: 0.9,
    // On the diagonal every sequence is the plain logistic map, whose window of period three
    // contains itself again and again, each time with islands of the shapes of the sequence.
    focus: [toViewFixed(3.854077876), toViewFixed(3.854077876)],
    highlights: [
      { label: 'ツバメ形の島', x: 3.838, y: 3.838, zoom: 5.3 },
      {
        label: '帯が交わる境界', zoom: 2.6,
        x: ({ sequence }) => [3.52, 3.55, 3.45, 3.45, 3.62, 3.68][sequence],
        y: ({ sequence }) => [3.57, 3.62, 3.62, 3.62, 3.3, 3.3][sequence],
      },
      { label: '小さくなる島の列', x: 2.85, y: 3.8, zoom: 2 },
    ],
    options: {
      sequence: {
        initial: 0, legacy: 0, label: '係数の順番',
        choices: { 0: 'AB', 1: 'AABB', 2: 'AABAB', 3: 'ABBB', 4: 'AAAAABBBBB', 5: 'BBBBBBAAAAAA' },
      },
    },
  },
  logisticBifurcation: {
    group: 'growth', palette: 6, raster: 'pixels', maxLevel: 12n, label: 'ロジスティック写像の分岐図', english: 'Logistic Map Bifurcation Diagram',
    detail: '横軸は係数 r、縦軸は x です。x を r × x × (1 − x) で繰り返し更新し、長くとどまる値ほど明るく描きます。枝が倍に増え、カオスの帯の中にも周期が現れます。枝へ近づく途中の値も淡く重ねます。',
    span: 1.7, narrowAspect: 1.05, yScale: 1, centerX: toViewFixed(3.43), centerY: toViewFixed(0.49), startZoom: 0.54,
    // The period doublings gather at this point, and around it the picture contains itself
    // again and again.
    focus: [toViewFixed(3.5699456718709449), toViewFixed(0.8924864179677362)],
    highlights: [
      { label: '図の中に現れる同じ図', x: 3.579, y: 0.886, zoom: 5.6 }, { label: '周期3の窓', x: 3.845, y: 0.51, zoom: 4.6 },
      { label: '2本の帯が交わる点', x: 3.6786, y: 0.7282, zoom: 4 }, { label: '枝の倍々分かれ', x: 3.55, y: 0.5, zoom: 2.6 },
    ],
  },
  dejong: {
    group: 'growth', palette: 0, raster: 'samples', maxLevel: 7n, label: 'ピーター・デ・ヨング', english: 'Peter de Jong Attractor',
    detail: '正弦と余弦で点を移動し、軌道が集まる領域を明るく描きます。係数を変えると、薄い布を折り重ねたような形がいくつも現れます。',
    span: 2.9, narrowAspect: 0.96, yScale: 1, startZoom: 0.15, focus: ({ form }) => planarMaps.dejong.forms[form].target.map(toViewFixed),
    highlights: [{ label: '布が集まる峰', x: 0, y: 0.1, zoom: 1.6 }, { label: '薄布の重なり', x: -0.42, y: -0.42, zoom: 2 }],
    options: { form: { label: '形', initial: 0, legacy: 0, choices: formChoices('dejong') } },
  },
  clifford: {
    group: 'growth', palette: 6, raster: 'samples', maxLevel: 7n, label: 'Cliffordアトラクター', english: 'Clifford Attractor',
    detail: '二つの座標を正弦と余弦で繰り返し変換し、軌道の密度で形を描きます。係数を変えると、布や貝のような形に変わります。',
    span: 2.9, narrowAspect: 1.14, yScale: 1, startZoom: 0.65, centerX: toViewFixed(0.16), centerY: toViewFixed(0.06),
    focus: ({ form }) => planarMaps.clifford.forms[form].target.map(toViewFixed),
    highlights: [{ label: '軌道の束', x: 0.05, y: 0, zoom: 1.6 }, { label: '端のひだ', x: -0.42, y: ({ form }) => [-0.48, -0.03, 0.15, 0.2, -0.48][form], zoom: 2.4 }],
    options: { form: { label: '形', initial: 0, legacy: 0, choices: formChoices('clifford') } },
  },
  gumowskiMira: {
    group: 'growth', palette: 1, raster: 'pixels', maxLevel: 10n, label: 'Gumowski–Mira 写像', english: 'Gumowski–Mira Map',
    detail: '点の座標を繰り返し更新し、よく通る場所を明るく描きます。係数 μ を少し変えるだけで、翼や貝のような形に変わります。',
    span: 3.4, narrowAspect: 1.04, yScale: 1, startZoom: 0.28, centerX: toViewFixed(0.173), centerY: toViewFixed(-0.218),
    focus: ({ mu }) => gumowskiMiraForms.find((form) => form.mu === mu).target.map(toViewFixed),
    highlights: [{ label: '翼の中の光', x: -0.33, y: 0.3, zoom: 2.2 }, { label: '中心のまわり', x: 0.45, y: 0, zoom: 2.2 }],
    options: { mu: { initial: -0.27, choices: Object.fromEntries(gumowskiMiraForms.map(({ mu, label }) => [mu, `${mu.toFixed(2).replace('-', '−')} ${label}`])) } },
  },
  henon: {
    group: 'growth', palette: 4, raster: 'pixels', maxLevel: 32n, label: 'エノン写像', english: 'Hénon Map',
    detail: '点 (x, y) を (1 − 1.4x² + y, 0.3x) に移す写像です。軌道は細い帯に集まり、帯を拡大すると、さらに細い帯の束が現れます。暗い布の範囲から出発した点は帯に引き寄せられ、外側の点は遠くへ離れていきます。',
    span: 1.9, narrowAspect: 1.55, yScale: 1, focus: [toViewFixed(0.3997779781288291), toViewFixed(0.18579704906730984)],
    highlights: [{ label: '帯の折り返し', x: 1.08, y: 0.03, zoom: 2.4 }, { label: '固定点のまわりの帯', x: 0.6313544770895048, y: 0.18940634312685142, zoom: 4 }],
  },
  ikeda: {
    group: 'growth', palette: 4, raster: 'pixels', maxLevel: 32n, label: 'Ikeda写像', english: 'Ikeda Map',
    detail: '光共振器のモデルから生まれた写像です。点を回転・縮小して少しずらす操作を繰り返し、回転角が中心からの距離で変わるため、軌道が渦を巻きます。',
    span: 3.5, narrowAspect: 0.7, yScale: 1, centerX: toViewFixed(0.68), centerY: toViewFixed(-0.67), focus: [toViewFixed(1.1161711075495415), toViewFixed(0.19604462323559954)],
    highlights: [{ label: '渦の折り返し', x: 1.05, y: 0.25, zoom: 2 }, { label: '渦の合間のさざ波', x: 0.24, y: -0.43, zoom: 3 }],
  },
  tinkerbell: {
    group: 'growth', palette: 0, raster: 'samples', maxLevel: 9n, label: 'Tinkerbell写像', english: 'Tinkerbell Map',
    detail: '2次式で座標を更新する写像です。軌道が羽を広げたような形に集まり、縁の近くで帯が細かく折り返します。背景の模様は、この形に引き寄せられる点の範囲です。その外側の点は遠くへ離れていきます。',
    span: 2.5, narrowAspect: 0.85, yScale: 1, startZoom: 0.04, centerX: toViewFixed(-0.39), centerY: toViewFixed(-0.5), focus: [toViewFixed(-0.07728), toViewFixed(-0.390256)],
    highlights: [{ label: '糸が張る三角', x: -0.17, y: -0.5, zoom: 2.2 }, { label: '羽の先の折り返し', x: 0.33, y: -1.33, zoom: 2.4 }],
  },
  plant: {
    group: 'growth', palette: 2, maxLevel: 40n, label: 'Lシステムの植物', english: 'L-System Plants', detail: '文字の置換規則で枝を伸ばし、低木・草・海藻を描き分けます。どの枝先にも、全体と同じ形の小さな株が付きます。', span: 2.7, yScale: 1, focus: ({ preset }) => endlessBranches[preset].map(toViewFixed),
    centerY: toViewFixed(0.026), startZoom: 0.18, narrowAspect: 0.88,
    highlights: [
      { label: '葉の茂る枝', x: ({ preset }) => lushBranches[preset][0], y: ({ preset }) => lushBranches[preset][1], zoom: 3 },
      { label: '幹の分かれ目', x: ({ preset }) => plantForks[preset][0], y: ({ preset }) => plantForks[preset][1], zoom: 1.6 },
      { label: '1000倍の枝先', x: ({ preset }) => endlessBranches[preset][0], y: ({ preset }) => endlessBranches[preset][1], zoom: 10.146 },
    ],
    options: { preset: { initial: 0, choices: { 0: '低木', 1: '草', 2: '海藻' } } },
  },
  automaton: {
    group: 'growth', maxSpeed: 8, palette: 2, raster: 'pixels', maxLevel: 22n, label: 'セル・オートマトン', english: 'Cellular Automaton',
    detail: '一つの点から始め、隣り合う3マスの状態で次の行を決めます。三角形の下には、その先の世代を暗く続けます。拡大すると世代の数が倍になり、同じ形の中に細かい模様が現れます。',
    span: 4.9, yScale: 1, centerY: toViewFixed(-0.15), startZoom: 0.9, narrowAspect: 1.7,
    // Every close-up of this point has a view like the first highlight, for both rules.
    focus: [toViewFixed(4) / 5n, -toViewFixed(1) / 3n],
    highlights: [
      { label: '斜めに連なる三角形', x: 0.8, y: -1 / 3, zoom: 3 },
      { label: '左右対称の中心', x: 0, y: ({ rule }) => rule === 90 ? 0.2 : 0.1, zoom: 2.6 },
    ],
    options: { rule: { initial: 90, choices: { 90: 'ルール90', 150: 'ルール150' } } },
  },
  penrose: {
    group: 'geometry', maxSpeed: 3.2, palette: 1, maxLevel: 100n, label: 'ペンローズ・タイル', english: 'Penrose Tiling',
    detail: '2種類のひし形、または凧と矢だけで平面を埋め尽くします。どこまで広げても周期は現れず、拡大すると同じ規則の小さなタイルに分かれます。',
    // The rhombs have fivefold symmetry about this vertex, up to 7.5 units away.
    span: 5.4, yScale: 1, centerX: 21n * viewUnit / 2n, focus: [21n * viewUnit / 2n, 0n],
    highlights: [{ label: '五角の星を囲む輪', x: 17.5, y: 0, zoom: 0.55 }, { label: 'タイルが分かれる途中', x: 10.5, y: 0, zoom: 0.4 }],
    options: { mode: { initial: 0, choices: { 0: 'ひし形', 1: '凧と矢' } } },
  },
  pinwheel: {
    group: 'geometry', palette: 4, maxLevel: 100n, label: 'ピンホイール・タイリング', english: 'Pinwheel Tiling',
    detail: '1対2の直角三角形を5枚の相似な三角形に分ける操作を繰り返します。色で三角形の向きを見比べられます。',
    span: 4.2, yScale: 1, focus: [toViewFixed(0.85), toViewFixed(-0.4)],
    highlights: [{ label: '向きが混ざる部分', x: 0.85, y: -0.4, zoom: 2.3 }, { label: '三角形が分かれる途中', x: -0.5, y: 0.4, zoom: 1.75 }],
  },
  ammannBeenker: {
    group: 'geometry', palette: 7, maxLevel: 100n, label: 'アンマン–ビーンカー・タイリング', english: 'Ammann–Beenker Tiling',
    detail: '正方形と鋭角が45°のひし形で、周期を持たない敷き詰めを作ります。ひし形が8枚集まった星があちこちに現れ、拡大すると小さな星の並びに分かれます。',
    span: 3.55, yScale: 1, focus: [0n, 0n],
    highlights: [{ label: '星が囲む正方形', x: 2.2, y: 1.1, zoom: 1.45 }, { label: '星の中に現れる星', x: 0, y: 0, zoom: 0.76 }],
  },
  tetra: {
    group: 'solid', palette: 6, solid: true, maxLevel: 10n, label: 'シェルピンスキーの四面体', english: 'Sierpiński Tetrahedron', detail: '四面体を分割し、4つの頂点に接する小さな四面体を残します。', span: 3, yScale: 1, startZoom: 1, focus: [0n, 0n],
    highlights: [
      { label: '頂点から見た三つの面', x: 0, y: 0, zoom: 3, aim: { yaw: 0.785, pitch: 0.6155 } },
      { label: '同じ形が続く頂点', x: 0, y: 0, zoom: 6, aim: { yaw: 0.785, pitch: 0.6155 } },
      { label: '重なる四面体のすき間', x: 0, y: 0, zoom: 3.5, aim: { yaw: 0.25, pitch: 0.12 } },
    ],
    options: { ...turned(0.6202, 1.0198), depth: depthOption(4) },
  },
  bulb: {
    group: 'solid', palette: 0, solid: true, maxLevel: 10n, label: 'マンデルバルブ', english: 'Mandelbulb', detail: '球座標の半径と角度に8次の反復を使い、立体の細かい隆起を描きます。', span: 3, yScale: 1, startZoom: 1.5, focus: [0n, 0n],
    highlights: [
      { label: '極に開く花形', x: 0, y: 0, zoom: 3, aim: { yaw: 0, pitch: 0 } },
      { label: '反対側の極のくぼみ', x: 0, y: 0, zoom: 2.6, aim: { yaw: 2.9, pitch: 0.15 } },
      { label: '側面に並ぶ粒', x: 0, y: 0, zoom: 3.4, aim: { yaw: 1.57, pitch: 0 } },
    ],
    options: { ...turned(0.3, -0.32), depth: depthOption(2) }, ...iterationDepth(1, 1),
  },
  box: {
    group: 'solid', palette: 7, solid: true, maxLevel: 10n, label: 'マンデルボックス', english: 'Mandelbox',
    detail: '空間を箱の面で折り返し、球の内側を反転してから−1.5倍に広げる操作を繰り返します。立方体の表面に穴と凹凸が現れます。',
    span: 3, yScale: 1, startZoom: 0.55, focus: [0n, 0n],
    highlights: [
      { label: '角に現れる小さな箱', x: 0, y: 0, zoom: 4.6, aim: { yaw: 0.785, pitch: 0.6155 } },
      { label: '正面に浮かぶ円の模様', x: 0, y: 0, zoom: 3, aim: { yaw: 0, pitch: 0 } },
      { label: '辺に連なる円板', x: 0, y: 0, zoom: 5.5, aim: { yaw: 0.785, pitch: 0 } },
    ],
    options: { ...turned(0.785, 0.6155), depth: depthOption(2) }, ...iterationDepth(8),
  },
  quatjulia: {
    group: 'solid', palette: 2, solid: true, maxLevel: 6n, label: '四元数ジュリア集合の断面', english: 'Quaternion Julia Slice',
    detail: '四元数 q に q² + c を繰り返す4次元のジュリア集合を、3次元の断面で切り出します。断面の位置を動かすと形が変わります。',
    span: 3, yScale: 1, startZoom: 1.6, focus: [0n, 0n],
    highlights: [
      { label: '奥へ続く輪の重なり', x: 0, y: 0, zoom: 2.6, aim: { yaw: 1.45, pitch: -0.35 } },
      { label: 'ねじれてつながる帯', x: 0, y: 0, zoom: 3.2, aim: { yaw: -1.2, pitch: 0.9 } },
      { label: '巻き貝のような裏側', x: 0, y: 0, zoom: 2.6, aim: { yaw: 0.9, pitch: -1.1 } },
    ],
    options: { ...turned(-1.8, 0.4), depth: depthOption(2), slice: { initial: 0, min: -60, max: 60, integer: true } }, ...iterationDepth(6),
  },
  kifs: {
    group: 'solid', palette: 5, solid: true, maxLevel: 10n, label: '万華鏡IFS', english: 'Kaleidoscopic IFS',
    detail: '空間を立方体の鏡で折り返して1つの区画に集め、少し回してから角を中心に3倍に広げます。メンガーのスポンジと同じ手順に回転を加えたもので、繰り返すたびに向きの違う面が結晶のように増えます。',
    span: 3, yScale: 1, startZoom: 1.4, focus: [0n, 0n],
    highlights: [
      { label: '角のくぼみに浮かぶ立方体', x: 0, y: 0, zoom: 4.4, aim: { yaw: 0.785, pitch: 0.6155 } },
      { label: '正面を貫く穴', x: 0, y: 0, zoom: 2.6, aim: { yaw: 0, pitch: 0 } },
      { label: '辺をはさんで向き合う面', x: 0, y: 0, zoom: 3.6, aim: { yaw: 0.785, pitch: 0 } },
    ],
    options: { ...turned(0.785, 0.6155), depth: depthOption(2) }, depthValue: (depth) => 1 + depth,
  },
  lorenz: {
    group: 'solid', palette: 0, solid: true, trajectory: true, maxLevel: 4n, label: 'ローレンツ・アトラクター', english: 'Lorenz Attractor',
    detail: 'ローレンツ方程式に従って動く点の軌道です。二つの翼の間を移る様子を再生し、回転して奥行きを見られます。',
    span: 3, narrowAspect: 1.45, yScale: 1, startZoom: 0.7, focus: [0n, 0n],
    highlights: [
      { label: '二つの翼が作るV字', x: 0, y: 0, zoom: 0.7, aim: { yaw: 0.12, pitch: 0.08 } },
      { label: '翼から翼へ移る道', x: 0, y: 0, zoom: 2.6, aim: { yaw: 1.57, pitch: 0.05 } },
      { label: '真上から見た二枚の翼', x: 0, y: 0, zoom: 0.7, aim: { yaw: 2.4, pitch: 1.3 } },
    ],
    options: { ...turned(2.2, 0.35), progress: curveProgress },
  },
  rossler: {
    group: 'solid', palette: 1, solid: true, trajectory: true, maxLevel: 4n, label: 'レスラー・アトラクター', english: 'Rössler Attractor',
    detail: '一つの平面の上で外へ広がる渦を描き、ときどき上へ跳ね上がってから中心近くへ戻る軌道です。帯が一か所で折り畳まれ、重なりながら回り続けます。',
    span: 3, narrowAspect: 0.8, yScale: 1, startZoom: 0.1, focus: [0n, 0n],
    highlights: [
      { label: '上から見た渦', x: 0, y: 0, zoom: 1.1, aim: { yaw: 0.3, pitch: 1.35 } },
      { label: '幕のように跳ね上がる軌道', x: 0, y: 0, zoom: 2.2, aim: { yaw: 0.6, pitch: 0.7 } },
      { label: '渦へ戻る帯の折り目', x: 0, y: 0, zoom: 0.6, aim: { yaw: 2.6, pitch: 0.9 } },
    ],
    options: { ...turned(-2.3, 0.55), progress: curveProgress },
  },
  thomas: {
    group: 'solid', palette: 6, solid: true, trajectory: true, maxLevel: 4n, label: 'トーマス・アトラクター', english: "Thomas' Cyclically Symmetric Attractor",
    detail: '三つの座標を正弦関数で順番につないだ方程式の軌道です。x、y、z を順に一つずつずらしても同じ式になるため、三方向に同じ形の枝が絡み合います。',
    span: 3, narrowAspect: 0.95, yScale: 1, startZoom: 0.1, focus: [0n, 0n],
    highlights: [
      { label: '中心で巻く三つの渦', x: 0, y: 0, zoom: 3, aim: { yaw: 0.7854, pitch: 0.6155 } },
      { label: '斜めから見た絡み合い', x: 0, y: 0, zoom: 0.1, aim: { yaw: 2.36, pitch: 0.3 } },
      { label: '渦の裏側', x: 0, y: 0, zoom: 0.1, aim: { yaw: 0.7854, pitch: -0.4 } },
    ],
    options: {
      ...turned(0.7854, 0.6155), progress: curveProgress,
      friction: { label: '摩擦 b', initial: 1, legacy: 0, choices: { 0: '0.208186', 1: '0.198', 2: '0.185' } },
    },
  },
  aizawa: {
    group: 'solid', palette: 2, solid: true, trajectory: true, maxLevel: 4n, label: 'Aizawaアトラクター', english: 'Aizawa Attractor',
    detail: 'ラングフォードの方程式の軌道です。球のような外側の面を回りながら下り、下の口から中心の管を昇って戻ります。',
    span: 3, narrowAspect: 1.05, yScale: 1, startZoom: 0.3, focus: [0n, 0n],
    highlights: [
      { label: '上から見た口', x: 0, y: 0, zoom: 0.4, aim: { yaw: 0, pitch: 1.4 } },
      { label: '中心の管と底の渦', x: 0, y: 0, zoom: 2.6, aim: { yaw: 2, pitch: 0.8 } },
      { label: '下から見た渦', x: 0, y: 0, zoom: 0.35, aim: { yaw: 0.3, pitch: -0.9 } },
    ],
    options: { ...turned(0.3, 0.55), progress: curveProgress },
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

export function initialClassicView(name, options) {
  const { centerX = 0n, centerY = 0n, startZoom: ownZoom = 0 } = diagrams[name];
  const startZoom = ownZoom - (name === 'dla' && options ? dlaGrowth(options) : 0);
  const whole = Math.floor(startZoom), level = BigInt(whole);
  const at = (value) => level < 0n ? value >> -level : value << level;
  return { x: at(centerX), y: at(centerY), level, phase: startZoom - whole };
}

// Where the automatic zoom leads with the given options, if the exhibit names a place.
export function zoomTarget(name, options = initialExhibitOptions(name)) {
  const { focus } = diagrams[name];
  return typeof focus === 'function' ? focus(options) : focus;
}

export function worldSpan(name, aspect) {
  const { span, narrowAspect = 0.80 } = diagrams[name];
  return span * Math.max(1, narrowAspect / aspect);
}

// How many levels wider than usual the view has to be for a cluster.
function dlaGrowth({ model, seed, shape, compare, particles, eta }) {
  // The clusters that wander fill a box, which is smaller than the first cluster is wide.
  if (model === dlaModels.cca) return -0.5;
  // The first cluster is framed closely. The arms of others reach farther, to any side.
  const other = seed !== diagrams.dla.options.seed.initial || shape || compare;
  const longer = model === dlaModels.dbm ? 1.35 * Math.max(0, eta / 10 - 1) ** 0.6 : other ? 0.3 : 0;
  return Math.max(0, Math.log2(particles / 9000) / 1.6 + longer);
}
