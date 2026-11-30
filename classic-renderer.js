export const diagrams = {
  bloom: { label: 'オーロラ模様', english: 'Aurora Pattern', detail: '異なる尺度の模様が重なり、拡大すると細部が現れます。' },
  koch: { label: 'コッホ雪片', english: 'Koch Snowflake', detail: '正三角形の各辺を三等分し、中央に外向きの正三角形を加え続けます。', x: 0, y: 0, span: 1.5, max: 22, focus: [-1 / 6, -Math.sqrt(3) / 6] },
  triangle: { label: 'シェルピンスキーのギャスケット', english: 'Sierpiński Triangle', detail: '正三角形を4つに分け、中央を除いた3つの三角形で同じ操作を繰り返します。', x: 0, y: 0, span: 1.5, max: 22, focus: [0.125, Math.sqrt(3) / 8] },
  carpet: { label: 'シェルピンスキーのカーペット', english: 'Sierpiński Carpet', detail: '正方形を9つに分け、中央を除いた8つの正方形で同じ操作を繰り返します。', x: 0, y: 0, span: 1.45, max: 22, focus: [1 / 6, 1 / 6] },
  mandelbrot: { label: 'マンデルブロ集合', english: 'Mandelbrot Set', detail: '複素数 c ごとに z² + c を繰り返し、発散までの速さを色で示します。', x: -0.58, y: 0, span: 3.45, max: 36, focus: [-0.743643887037151, 0.13182590420533] },
};

const colors = [
  ['#090b1a', '#7655f4', '#ee6abb', '#a5fbf1', [260, 40]],
  ['#180b18', '#9b366a', '#ff7959', '#ffdda0', [322, 410]],
  ['#071324', '#2364e8', '#2dddd0', '#d0ffad', [220, 166]],
];

export function worldSpan(name, aspect) {
  return diagrams[name].span * Math.max(1, (name === 'mandelbrot' ? 0.92 : 0.80) / aspect);
}

export function createClassicRenderer(canvas) {
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Canvas 2D unavailable');
  let image;
  let lut;
  let previousPalette;

  function drawMandelbrot(view, scale, palette) {
    const ratio = Math.min(1, Math.sqrt((view.automatic ? 100000 : 440000) / (canvas.width * canvas.height)));
    const width = Math.max(1, Math.round(canvas.width * ratio));
    const height = Math.max(1, Math.round(canvas.height * ratio));
    if (image?.width !== width || image?.height !== height) image = context.createImageData(width, height);
    if (previousPalette !== palette) {
      previousPalette = palette;
      lut = Array.from({ length: 768 }, (_, index) => {
        const angle = palette[4][0] + palette[4][1] * index / 768;
        const light = 0.19 + 0.68 * (0.5 - 0.5 * Math.cos(2 * Math.PI * index / 768));
        const amplitude = 0.72 * Math.min(light, 1 - light);
        return [0, 120, 240].map((offset) => Math.round(255 * (light + amplitude * Math.cos((angle + offset) * Math.PI / 180))));
      });
    }
    const iterations = Math.min(640, Math.round(135 + 12 * Math.max(0, view.zoom)));
    const step = scale / height;
    const left = view.x - (width - 1) * step / 2;
    const top = view.y + (height - 1) * step / 2;
    const pixels = new Uint32Array(image.data.buffer);
    const packedColors = new Uint32Array(lut.length);
    // ImageData uses RGBA byte order.
    const colorBytes = new Uint8ClampedArray(packedColors.buffer);
    lut.forEach(([r, g, b], i) => colorBytes.set([r, g, b, 255], 4 * i));
    const interior = new Uint32Array(new Uint8ClampedArray([8, 10, 23, 255]).buffer)[0];
    for (let row = 0; row < height; row++) {
      const cy = top - row * step;
      const cy2 = cy * cy;
      for (let column = 0; column < width; column++) {
        const cx = left + column * step;
        const offset = cx - 0.25;
        const q = offset * offset + cy2;
        let color = interior;
        if (q * (q + offset) > cy2 * 0.25 && (cx + 1) ** 2 + cy2 > 0.0625) {
          let x = 0;
          let y = 0;
          for (let i = 0; i < iterations; i++) {
            const xx = x * x;
            const yy = y * y;
            if (xx + yy > 16) {
              const smooth = i + 1 - Math.log2(Math.log2(xx + yy) / 2);
              color = packedColors[Math.floor(Math.log1p(Math.max(0, smooth)) * 215) % packedColors.length];
              break;
            }
            y = 2 * x * y + cy;
            x = xx - yy + cx;
          }
        }
        pixels[row * width + column] = color;
      }
    }
    if (width === canvas.width && height === canvas.height) {
      context.putImageData(image, 0, 0);
    } else {
      buffer.width = width;
      buffer.height = height;
      bufferContext.putImageData(image, 0, 0);
      context.drawImage(buffer, 0, 0, canvas.width, canvas.height);
    }
  }

  const buffer = document.createElement('canvas');
  const bufferContext = buffer.getContext('2d', { alpha: false });

  return {
    resize(width, height) {
      const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1600000 / (width * height)));
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
    },
    draw(name, view, paletteIndex) {
      const palette = colors[paletteIndex];
      const scale = worldSpan(name, canvas.width / canvas.height) * 2 ** -view.zoom;
      if (name === 'mandelbrot') {
        drawMandelbrot(view, scale, palette);
        return;
      }
      const { width, height } = canvas;
      const factor = height / scale;
      const project = (x, y) => [width / 2 + (x - view.x) * factor, height / 2 - (y - view.y) * factor];
      const gradient = context.createLinearGradient(0, height, width, 0);
      palette.slice(1, 4).forEach((color, index) => gradient.addColorStop(index / 2, color));
      const backdrop = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.max(width, height) * 0.68);
      backdrop.addColorStop(0, palette[0]);
      backdrop.addColorStop(1, '#050710');
      context.fillStyle = backdrop;
      context.fillRect(0, 0, width, height);
      context.fillStyle = gradient;
      context.strokeStyle = gradient;
      context.beginPath();
      const visible = (left, top, right, bottom) => right >= 0 && left <= width && bottom >= 0 && top <= height;

      if (name === 'carpet') {
        const [x, y] = project(-0.5, 0.5);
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
        square(x, y, factor);
        context.fill();
      } else if (name === 'triangle') {
        const [x, y] = project(-0.5, Math.sqrt(3) / 4);
        function triangle(left, top, size) {
          const altitude = size * Math.sqrt(3) / 2;
          if (!visible(left, top, left + size, top + altitude)) return;
          if (size <= 4) {
            context.moveTo(left + size / 2, top);
            context.lineTo(left + size, top + altitude);
            context.lineTo(left, top + altitude);
            context.closePath();
            return;
          }
          const half = size / 2;
          triangle(left + half / 2, top, half);
          triangle(left, top + altitude / 2, half);
          triangle(left + half, top + altitude / 2, half);
        }
        triangle(x, y, factor);
        context.fill();
      } else {
        const altitude = Math.sqrt(3) / 2;
        const a = project(0, altitude * 2 / 3);
        const b = project(-0.5, -altitude / 3);
        const c = project(0.5, -altitude / 3);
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
        edge(...a, ...b);
        edge(...b, ...c);
        edge(...c, ...a);
        context.lineCap = 'round';
        context.lineWidth = 2.4;
        context.shadowColor = palette[2];
        context.shadowBlur = 14;
        context.stroke();
        context.shadowBlur = 0;
        context.lineWidth = 1.1;
        context.stroke();
      }
    },
  };
}
