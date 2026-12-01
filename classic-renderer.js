import { createMandelbrotRenderer, mandelbrotPixelBudget } from './mandelbrot.js';
import { fromViewFixed, toViewFixed, viewUnit } from './classic-view.js';
import { palettes } from './palettes.js';
import { drawApollonian, drawCantorDust, drawExhibitPath, drawFordCircles, drawPenrose, drawPlant, drawPythagorasTree, initialCurveOptions } from './geometric-exhibits.js';
import { createSolidRenderer } from './menger.js';

export const diagrams = {
  bloom: { pattern: 0, label: 'オーロラ模様', english: 'Aurora Pattern', detail: '異なる尺度の模様が重なり、拡大すると細部が現れます。' },
  rosette: { pattern: 1, label: '星紋', english: 'Star Rosettes', detail: '八つの花弁と輪が重なり、拡大するたびに小さな星紋が現れます。' },
  labyrinth: { pattern: 2, label: '格子回廊', english: 'Lattice Labyrinth', detail: '直角に曲がる回廊と斜めの道が、さまざまな大きさで交差します。' },
  ripples: { pattern: 3, label: '波紋', english: 'Interference Ripples', detail: '複数の点から広がる波が重なり、明るい筋と暗い筋を作ります。' },
  koch: { label: 'コッホ雪片', english: 'Koch Snowflake', detail: '正三角形の各辺を三等分し、中央に外向きの正三角形を加え続けます。', span: 1.5, yScale: Math.sqrt(3) / 2, focus: [-viewUnit / 6n, -viewUnit / 3n] },
  triangle: { label: 'シェルピンスキーのギャスケット', english: 'Sierpiński Triangle', detail: '正三角形を4つに分け、中央を除いた3つの三角形で同じ操作を繰り返します。', span: 1.5, yScale: Math.sqrt(3) / 2, focus: [viewUnit / 8n, viewUnit / 4n] },
  carpet: { label: 'シェルピンスキーのカーペット', english: 'Sierpiński Carpet', detail: '正方形を9つに分け、中央を除いた8つの正方形で同じ操作を繰り返します。', span: 1.45, yScale: 1, focus: [viewUnit / 6n, viewUnit / 6n] },
  mandelbrot: { raster: true, label: 'マンデルブロ集合', english: 'Mandelbrot Set', detail: '複素数 c ごとに z² + c を繰り返し、発散までの速さを色で示します。', span: 3.45, yScale: 1, focus: [0n, viewUnit] },
  julia: { raster: true, label: 'ジュリア集合', english: 'Julia Set', detail: '複素数 c を固定し、点ごとに異なる初期値から z² + c を繰り返します。', span: 3.5, yScale: 1, focus: [viewUnit, 0n] },
  ship: { raster: true, maxLevel: 39n, label: 'バーニングシップ', english: 'Burning Ship', detail: '複素数の実部と虚部に絶対値を使うと、船影のような輪郭が現れます。', span: 3.45, yScale: 1, focus: [toViewFixed(-1.755), toViewFixed(0.028)] },
  newton: { raster: true, maxLevel: 39n, label: 'ニュートン・フラクタル', english: 'Newton Fractal', detail: '方程式のどの根に収束するかを色で示します。暗い部分は反復上限内に収束しなかった点です。', span: 3.5, yScale: 1, focus: [0n, 0n] },
  apollonian: { maxLevel: 10n, label: 'アポロニウスの円充填', english: 'Apollonian Gasket', detail: '円どうしのすき間へ、周囲の3つの円に接する円を加えます。', span: 2.6, yScale: 1, focus: [0n, 0n] },
  dragon: { maxLevel: 7n, label: 'ヘイウェイのドラゴン曲線', english: 'Heighway Dragon', detail: '紙を折って開くような規則で、右と左へ折れ曲がる線を描きます。', span: 2.55, yScale: 1, focus: [0n, 0n] },
  pythagoras: { maxLevel: 8n, label: 'ピタゴラスの木', english: 'Pythagoras Tree', detail: '正方形の上の直角三角形から、2つの小さな正方形が枝分かれします。', span: 2.7, yScale: 1, focus: [0n, viewUnit / 2n] },
  gosper: { maxLevel: 6n, label: 'ゴスパー曲線', english: 'Gosper Curve', detail: '60度ずつ向きを変える一本の線が、領域を埋めるように伸びます。', span: 2.65, yScale: 1, focus: [0n, 0n] },
  fern: { raster: true, maxLevel: 5n, label: 'バーンズリーのシダ', english: 'Barnsley Fern', detail: '4種類の変換で点を移動させると、株と似た形の小葉が集まります。', span: 2.85, yScale: 1, focus: [toViewFixed(0.39), toViewFixed(0.65)] },
  dla: { raster: true, maxLevel: 6n, label: '拡散律速凝集', english: 'Diffusion-Limited Aggregation', detail: 'ランダムに移動する粒子が結晶に触れると付着し、枝を伸ばします。', span: 3.25, yScale: 1, focus: [0n, 0n] },
  flame: { raster: true, maxLevel: 5n, label: 'フラクタルフレーム', english: 'Fractal Flame', detail: '点を回転させたり曲げたりして、よく通る場所を明るく描きます。', span: 3, yScale: 1, focus: [toViewFixed(0.35), toViewFixed(0.25)] },
  butterfly: { raster: true, maxLevel: 5n, label: 'ホフスタッターの蝶', english: 'Hofstadter Butterfly', detail: '磁束に対するエネルギー帯を描きます。磁束 p/q は停止後に分母64まで、操作中は27まで計算します。', span: 9.6, yScale: 1, focus: [-viewUnit, 0n] },
  menger: { solid: true, maxLevel: 4n, label: 'メンガーのスポンジ', english: 'Menger Sponge', detail: '立方体を27個に分け、中央と各面の中央をくり抜きます。ドラッグで回転し、内部にも入れます。', span: 3, yScale: 1, focus: [0n, 0n] },
  hilbert: { maxLevel: 7n, label: 'ヒルベルト曲線', english: 'Hilbert Curve', detail: '正方形を4区画に分け、向きを変えた曲線を一本につなぎます。', span: 2.55, yScale: 1, focus: [0n, 0n] },
  moore: { maxLevel: 7n, label: 'ムーア曲線', english: 'Moore Curve', detail: '4つの曲線をつなぎ、始点へ戻る閉じた経路で正方形を埋めます。', span: 2.55, yScale: 1, focus: [0n, 0n] },
  peano: { maxLevel: 6n, label: 'ペアノ曲線', english: 'Peano Curve', detail: '正方形を3×3に分け、折り返しながら各区画をたどります。', span: 2.55, yScale: 1, focus: [0n, 0n] },
  levy: { maxLevel: 7n, label: 'レヴィのC曲線', english: 'Lévy C Curve', detail: '各線分を直角に折れる2本の線分に置き換え続けます。', span: 2.55, yScale: 1, focus: [0n, 0n] },
  cantor: { maxLevel: 13n, label: 'カントール・ダスト', english: 'Cantor Dust', detail: '正方形を3×3に分け、四隅の正方形だけを残す操作を繰り返します。', span: 2.55, yScale: 1, focus: [toViewFixed(-0.9), toViewFixed(0.9)] },
  ford: { maxLevel: 13n, label: 'フォード円', english: 'Ford Circles', detail: '既約分数の分母が大きいほど円が小さくなり、隣り合う分数の円が接します。', span: 3.3, yScale: 1, focus: [0n, toViewFixed(-0.75)] },
  multibrot: { raster: true, maxLevel: 35n, label: 'マルチブロ集合', english: 'Multibrot Set', detail: 'zの累乗を3〜5次に変え、境界の対称性を見比べます。', span: 3.8, yScale: 1, focus: [viewUnit, 0n] },
  tricorn: { raster: true, maxLevel: 35n, label: 'トライコーン', english: 'Tricorn', detail: '複素共役を取ってから二乗すると、3本の角を持つ形が現れます。', span: 3.9, yScale: 1, focus: [-viewUnit, 0n] },
  phoenix: { raster: true, maxLevel: 35n, label: 'フェニックス', english: 'Phoenix Fractal', detail: '二乗した値に一つ前の値を混ぜて、羽根のように重なる境界を描きます。', span: 3.45, yScale: 1, focus: [0n, 0n] },
  buddha: { raster: true, maxLevel: 4n, label: 'ブッダブロ', english: 'Buddhabrot', detail: '発散する軌道が通った位置を数え、光の密度で表示します。', span: 3.8, yScale: 1, focus: [0n, 0n] },
  dejong: { raster: true, maxLevel: 5n, label: 'ピーター・デ・ヨング', english: 'Peter de Jong Attractor', detail: '正弦と余弦で点を移動し、軌道が集まる領域を明るく描きます。', span: 2.9, yScale: 1, focus: [0n, 0n] },
  clifford: { raster: true, maxLevel: 5n, label: 'Cliffordアトラクター', english: 'Clifford Attractor', detail: '二つの座標を繰り返し変換し、軌道の密度で輪郭を描きます。', span: 2.9, yScale: 1, focus: [0n, 0n] },
  plant: { maxLevel: 7n, label: 'Lシステムの植物', english: 'L-System Plants', detail: '文字の置換規則で枝を伸ばし、低木・草・海藻を描き分けます。', span: 2.7, yScale: 1, focus: [0n, 0n] },
  automaton: { raster: true, maxLevel: 7n, label: 'セル・オートマトン', english: 'Cellular Automaton', detail: '一つの点から始め、隣り合う3マスの状態で次の行を決めます。', span: 4.9, yScale: 1, focus: [0n, 0n] },
  penrose: { maxLevel: 7n, label: 'ペンローズ・タイル', english: 'Penrose Tiling', detail: 'ひし形、または凧と矢の組で、同じ並びが平行移動では繰り返さない模様を作ります。', span: 5.4, yScale: 1, focus: [0n, 0n] },
  tetra: { solid: true, maxLevel: 4n, label: 'シェルピンスキーの四面体', english: 'Sierpiński Tetrahedron', detail: '四面体を分割し、4つの頂点に接する小さな四面体を残します。', span: 3, yScale: 1, focus: [0n, 0n] },
  bulb: { solid: true, maxLevel: 4n, label: 'マンデルバルブ', english: 'Mandelbulb', detail: '球座標の半径と角度に8次の反復を使い、立体の細かい隆起を描きます。', span: 3, yScale: 1, focus: [0n, 0n] },
};

export function initialExhibitOptions(name) {
  if (name === 'newton') return { degree: 3 };
  if (name === 'multibrot') return { power: 3 };
  if (name === 'buddha') return { samples: 36000 };
  if (name === 'plant') return { preset: 0 };
  if (name === 'automaton') return { rule: 90 };
  if (name === 'penrose') return { mode: 0 };
  if (name === 'pythagoras') return { angle: 45 };
  if (name === 'dla') return { seed: 103, particles: 850, shape: 0 };
  if (name === 'flame') return { preset: 0 };
  if (name === 'menger') return { yaw: 0.62, pitch: 0.34, depth: 2, inside: 0 };
  if (diagrams[name]?.solid) return { yaw: 0.62, pitch: 0.34, depth: 2 };
  return initialCurveOptions(name);
}

export function worldSpan(name, aspect) {
  return diagrams[name].span * Math.max(1, (name === 'mandelbrot' ? 0.92 : 0.80) / aspect);
}

function geometryViewport(view, width, height, factor, yScale) {
  const halfWidth = toViewFixed((width / 2 + 16) / factor);
  const halfHeight = toViewFixed((height / 2 + 16) / (factor * yScale));
  const extent = halfWidth > halfHeight ? halfWidth : halfHeight;
  return {
    size: viewUnit << view.level,
    localLimit: 8n * extent,
    visible: (left, top, right, bottom) =>
      right >= -halfWidth && left <= halfWidth && bottom <= halfHeight && top >= -halfHeight,
  };
}

// Subdivide large nodes in fixed point. Only visible, screen-sized nodes
// reach the Canvas renderer, where normal pixel coordinates are sufficient.
function visitTiles(name, view, width, height, factor, yScale, visit) {
  const viewport = geometryViewport(view, width, height, factor, yScale);
  const size = viewport.size;
  const stack = [[-size / 2n - view.x, size / 2n - view.y, size]];
  while (stack.length) {
    const [left, top, span] = stack.pop();
    if (!viewport.visible(left, top, left + span, top - span)) continue;
    if (span <= viewport.localLimit) {
      visit(left, top, span);
    } else if (name === 'triangle') {
      const half = span / 2n;
      stack.push([left + half / 2n, top, half], [left, top - half, half], [left + half, top - half, half]);
    } else {
      const third = span / 3n;
      for (let row = 0n; row < 3n; row++) {
        for (let column = 0n; column < 3n; column++) {
          if (row !== 1n || column !== 1n) stack.push([left + column * third, top - row * third, third]);
        }
      }
    }
  }
}

function visitKochEdges(view, width, height, factor, yScale, visit) {
  const viewport = geometryViewport(view, width, height, factor, yScale);
  const size = viewport.size;
  const top = 2n * size / 3n - view.y;
  const bottom = -size / 3n - view.y;
  const left = -size / 2n - view.x;
  const right = size / 2n - view.x;
  const center = -view.x;
  const stack = [[center, top, left, bottom], [left, bottom, right, bottom], [right, bottom, center, top]];
  while (stack.length) {
    const [x1, y1, x2, y2] = stack.pop();
    const dx = x2 - x1;
    const dy = y2 - y1;
    const absX = dx < 0n ? -dx : dx;
    const absY = dy < 0n ? -dy : dy;
    const extent = absX > absY ? absX : absY;
    if (!viewport.visible(
      (dx < 0n ? x2 : x1) - extent, (dy < 0n ? y1 : y2) + extent,
      (dx < 0n ? x1 : x2) + extent, (dy < 0n ? y2 : y1) - extent,
    )) continue;
    if (extent <= viewport.localLimit) {
      visit(x1, y1, x2, y2);
    } else {
      // Y is measured in units of the triangle altitude.
      const ax = x1 + dx / 3n;
      const ay = y1 + dy / 3n;
      const bx = x2 - dx / 3n;
      const by = y2 - dy / 3n;
      const peakX = x1 + dx / 2n + dy / 4n;
      const peakY = y1 + dy / 2n - dx / 3n;
      stack.push([x1, y1, ax, ay], [ax, ay, peakX, peakY], [peakX, peakY, bx, by], [bx, by, x2, y2]);
    }
  }
}

export function createClassicRenderer(canvas, onError, onMandelbrotFrame) {
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Canvas 2D unavailable');
  let aspect;
  let mandelbrot;
  let buffer;
  let bufferContext;
  const solids = new Map();

  function drawButterflyAxes() {
    const { width, height } = canvas;
    const fontSize = Math.round(Math.max(13, height / 43));
    context.font = `${fontSize}px system-ui, sans-serif`;
    context.fillStyle = '#f0f2fc';
    context.fillText('↑ エネルギー', fontSize, height - 3 * fontSize);
    context.fillText('磁束 →', fontSize, height - fontSize);
  }

  function present(job, image) {
    if (job.width === canvas.width && job.height === canvas.height) {
      context.putImageData(image, 0, 0);
      if (job.name === 'butterfly') drawButterflyAxes();
      onMandelbrotFrame?.();
      return;
    }
    if (buffer.width !== job.width || buffer.height !== job.height) {
      buffer.width = job.width;
      buffer.height = job.height;
    }
    bufferContext.putImageData(image, 0, 0);
    context.imageSmoothingQuality = 'high';
    context.drawImage(buffer, 0, 0, canvas.width, canvas.height);
    if (job.name === 'butterfly') drawButterflyAxes();
    onMandelbrotFrame?.();
  }

  return {
    resize(width, height) {
      aspect = width / height;
      const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1600000 / (width * height)));
      const pixelWidth = Math.max(1, Math.round(width * ratio));
      const pixelHeight = Math.max(1, Math.round(height * ratio));
      if (canvas.width === pixelWidth && canvas.height === pixelHeight) return;
      mandelbrot?.cancel();
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    },
    cancel() {
      mandelbrot?.cancel();
    },
    dispose() {
      mandelbrot?.dispose();
      for (const solid of solids.values()) solid.dispose();
      solids.clear();
    },
    draw(name, view, paletteIndex, preview = false, dragging = false, options = initialExhibitOptions(name)) {
      const { geometry: [background, low, mid, high, edge = '#050710'], escape } = palettes[paletteIndex];
      const scale = worldSpan(name, aspect) * 2 ** -view.phase;
      if (diagrams[name].solid) {
        if (!solids.has(name)) solids.set(name, createSolidRenderer(name));
        const zoom = 2 ** (Number(view.level) + view.phase);
        const image = solids.get(name).draw(canvas.width, canvas.height, zoom, options, palettes[paletteIndex].geometry, preview);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        return;
      }
      if (diagrams[name].raster) {
        if (!mandelbrot) {
          buffer = document.createElement('canvas');
          bufferContext = buffer.getContext('2d', { alpha: false });
          if (!bufferContext) throw new Error('Canvas 2D unavailable');
          mandelbrot = createMandelbrotRenderer(present, onError);
        }
        const pixelBudget = name === 'mandelbrot' ? mandelbrotPixelBudget(view.level, preview, dragging)
          : Math.min(mandelbrotPixelBudget(view.level, preview, dragging), preview ? 28000 : 280000);
        const ratio = Math.min(1, Math.sqrt(pixelBudget / (canvas.width * canvas.height)));
        const width = Math.max(1, Math.round(canvas.width * ratio));
        const height = Math.max(1, Math.round(canvas.height * ratio));
        mandelbrot.draw({ name, options: options && { ...options }, view, scale, palette: escape, width, height, preview });
        return;
      }
      const { width, height } = canvas;
      const factor = height / scale;
      const yScale = diagrams[name].yScale;
      const project = (x, y) => [width / 2 + x * factor, height / 2 - y * factor * yScale];
      const projectFixed = (x, y) => project(fromViewFixed(x), fromViewFixed(y));
      const gradient = context.createLinearGradient(0, height, width, 0);
      gradient.addColorStop(0, low);
      gradient.addColorStop(0.5, mid);
      gradient.addColorStop(1, high);
      const backdrop = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.max(width, height) * 0.68);
      backdrop.addColorStop(0, background);
      backdrop.addColorStop(1, edge);
      context.fillStyle = backdrop;
      context.fillRect(0, 0, width, height);
      context.fillStyle = gradient;
      context.strokeStyle = gradient;
      context.beginPath();
      const visible = (left, top, right, bottom) => right >= 0 && left <= width && bottom >= 0 && top <= height;

      if (options?.progress !== undefined || ['pythagoras', 'apollonian', 'cantor', 'ford', 'plant', 'penrose'].includes(name)) {
        const zoom = 2 ** Number(view.level);
        const projectExhibit = (x, y) => project(x * zoom - fromViewFixed(view.x), y * zoom - fromViewFixed(view.y));
        const appearance = [background, low, mid, high];
        if (options?.progress !== undefined) drawExhibitPath(context, name, options, projectExhibit, appearance, visible);
        else if (name === 'pythagoras') drawPythagorasTree(context, options.angle, projectExhibit, factor * zoom, appearance, visible, preview);
        else if (name === 'cantor') drawCantorDust(context, projectExhibit, factor * zoom, appearance, visible);
        else if (name === 'ford') drawFordCircles(context, projectExhibit, factor * zoom, appearance, visible);
        else if (name === 'plant') drawPlant(context, options.preset, projectExhibit, appearance, visible);
        else if (name === 'penrose') drawPenrose(context, options.mode, projectExhibit, visible, appearance, preview);
        else drawApollonian(context, projectExhibit, factor * zoom, appearance, visible, preview);
        return;
      }

      if (name === 'carpet') {
        function square(left, top, size) {
          if (!visible(left, top, left + size, top + size)) return;
          if (size <= 4) {
            context.rect(left, top, size, size);
            return;
          }
          const step = size / 3;
          for (let y = 0; y < 3; y++) {
            for (let x = 0; x < 3; x++) {
              if (x !== 1 || y !== 1) square(left + x * step, top + y * step, step);
            }
          }
        }
        visitTiles(name, view, width, height, factor, yScale, (left, top, size) => {
          square(...projectFixed(left, top), fromViewFixed(size) * factor);
        });
        context.fill();
      } else if (name === 'triangle') {
        let pendingTriangles = 0;
        function triangle(left, top, size) {
          const altitude = size * Math.sqrt(3) / 2;
          if (!visible(left, top, left + size, top + altitude)) return;
          if (size <= 4) {
            context.moveTo(left + size / 2, top);
            context.lineTo(left + size, top + altitude);
            context.lineTo(left, top + altitude);
            context.closePath();
            // Keep Canvas fills small when many triangles meet at vertices.
            if (++pendingTriangles === 128) {
              context.fill();
              context.beginPath();
              pendingTriangles = 0;
            }
            return;
          }
          const half = size / 2;
          triangle(left + half / 2, top, half);
          triangle(left, top + altitude / 2, half);
          triangle(left + half, top + altitude / 2, half);
        }
        visitTiles(name, view, width, height, factor, yScale, (left, top, size) => {
          triangle(...projectFixed(left, top), fromViewFixed(size) * factor);
        });
        if (pendingTriangles) context.fill();
      } else {
        const altitude = Math.sqrt(3) / 2;
        function edge(x1, y1, x2, y2) {
          const dx = (x2 - x1) / 3;
          const dy = (y2 - y1) / 3;
          const margin = Math.hypot(dx, dy);
          if (!visible(Math.min(x1, x2) - margin, Math.min(y1, y2) - margin, Math.max(x1, x2) + margin, Math.max(y1, y2) + margin)) return;
          if (margin <= 1.5) {
            context.moveTo(x1, y1);
            context.lineTo(x2, y2);
            return;
          }
          const peakX = (x1 + x2) / 2 - dy * altitude;
          const peakY = (y1 + y2) / 2 + dx * altitude;
          edge(x1, y1, x1 + dx, y1 + dy);
          edge(x1 + dx, y1 + dy, peakX, peakY);
          edge(peakX, peakY, x2 - dx, y2 - dy);
          edge(x2 - dx, y2 - dy, x2, y2);
        }
        visitKochEdges(view, width, height, factor, yScale, (x1, y1, x2, y2) => {
          edge(...projectFixed(x1, y1), ...projectFixed(x2, y2));
        });
        context.lineCap = 'round';
        context.lineWidth = 2.4;
        context.shadowColor = mid;
        context.shadowBlur = 14;
        context.stroke();
        context.shadowBlur = 0;
        context.lineWidth = 1.1;
        context.stroke();
      }
    },
  };
}
