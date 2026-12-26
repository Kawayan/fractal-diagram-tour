// Light over a finished drawing on Canvas 2D: the glow of its bright parts, and the falloff
// away from the upper left, where all figures are lit from.

const copies = [];

function copyOf(index, width, height) {
  if (!copies[index]) {
    const canvas = document.createElement('canvas');
    copies[index] = { canvas, context: canvas.getContext('2d', { alpha: false }) };
  }
  const { canvas } = copies[index];
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return copies[index];
}

// Adds the light that bright parts spread around them: `strength` of it, reaching about
// `reach` CSS pixels far. The picture is halved again and again and the small copies are
// added back, so this costs the same for any number of lines and falls off smoothly.
export function addGlow({ context, width, height, dot }, { strength = 0.16, reach = 32 } = {}) {
  const levels = Math.max(3, Math.round(Math.log2(reach * dot)));
  let source = context.canvas, columns = width, rows = height;
  for (let index = 0; index < levels; index++) {
    columns = Math.max(1, Math.ceil(columns / 2));
    rows = Math.max(1, Math.ceil(rows / 2));
    const { canvas, context: small } = copyOf(index, columns, rows);
    small.globalAlpha = 1;
    small.globalCompositeOperation = 'copy';
    small.drawImage(source, 0, 0, columns, rows);
    if (index === 1) {
      // Squared, the dark ground gives next to no light, and only what is bright shines.
      small.globalCompositeOperation = 'multiply';
      small.drawImage(canvas, 0, 0);
    }
    source = canvas;
  }
  for (let index = levels - 1; index > 1; index--) {
    const { canvas, context: larger } = copies[index - 1];
    larger.globalCompositeOperation = 'source-over';
    larger.globalAlpha = 0.6;
    larger.drawImage(copies[index].canvas, 0, 0, canvas.width, canvas.height);
  }
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalCompositeOperation = 'lighter';
  context.globalAlpha = strength;
  context.imageSmoothingQuality = 'high';
  context.drawImage(copies[1].canvas, 0, 0, width, height);
  context.restore();
}

// Darkens the drawing away from the upper left, by `darkness` in the far corner.
export function addFalloff({ context, width, height }, darkness = 0.45) {
  const size = Math.hypot(width, height);
  const falloff = context.createRadialGradient(0.36 * width, 0.3 * height, 0.12 * size, 0.42 * width, 0.4 * height, 0.68 * size);
  for (const [stop, amount] of [[0, 0], [0.25, 0.1], [0.5, 0.35], [0.75, 0.7], [1, 1]]) {
    const level = Math.round(255 * (1 - darkness * amount));
    falloff.addColorStop(stop, `rgb(${level} ${level} ${level})`);
  }
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalCompositeOperation = 'multiply';
  context.fillStyle = falloff;
  context.fillRect(0, 0, width, height);
  context.restore();
}

// A point of light with a soft halo of a CSS color, such as the pen that is drawing a line.
export function paintSpark({ context }, x, y, radius, color) {
  const halo = context.createRadialGradient(x, y, 0.6 * radius, x, y, 3.2 * radius);
  halo.addColorStop(0, '#fff');
  halo.addColorStop(0.16, color);
  halo.addColorStop(1, color.replace(')', ' / 0)'));
  context.save();
  context.fillStyle = halo;
  context.beginPath();
  context.arc(x, y, 3.2 * radius, 0, 2 * Math.PI);
  context.fill();
  context.restore();
}

// How far bands reach around a line, as shares of the size of the picture.
const bandReaches = [0.36, 0.225, 0.14, 0.086, 0.052, 0.031, 0.017];

// Surrounds a line with bands at growing distances, like those along a coast on a sea chart.
// `colorAt` gives their veils from the widest (0) to the narrowest one (1), and `pathFor` the
// line for a band that reaches this many canvas pixels. It can be coarse: at such a width
// nobody sees smaller steps than about a third of that.
export function strokeBands({ context, width, height }, colorAt, pathFor) {
  context.save();
  context.lineJoin = 'round';
  context.lineCap = 'round';
  bandReaches.forEach((share, index) => {
    const reach = share * Math.min(width, height);
    context.strokeStyle = colorAt(index / (bandReaches.length - 1));
    context.lineWidth = 2 * reach;
    context.stroke(pathFor(reach));
  });
  context.restore();
}
