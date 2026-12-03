const svgNamespace = 'http://www.w3.org/2000/svg';
const [width, height, left, right, top, bottom] = [260, 140, 34, 10, 10, 26];

function svgElement(name, attributes, text) {
  const element = document.createElementNS(svgNamespace, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  return element;
}

// Draws log N against log r for each measured series, with its fitted line, into `svg`.
// The first child of `svg` (its <title>) is kept. Without data it shows `waitingText`.
export function drawDimensionPlot(svg, series, colors, waitingText) {
  const children = [];
  if (series.length) {
    const all = series.flatMap(({ samples }) => samples);
    const [lowX, highX] = [Math.min(...all.map(([x]) => x)), Math.max(...all.map(([x]) => x))];
    const [lowY, highY] = [Math.min(...all.map(([, y]) => y)), Math.max(...all.map(([, y]) => y))];
    const px = (x) => left + (x - lowX) / (highX - lowX || 1) * (width - left - right);
    const py = (y) => height - bottom - (y - lowY) / (highY - lowY || 1) * (height - top - bottom);
    children.push(svgElement('path', { d: `M${left} ${top}V${height - bottom}H${width - right}`, fill: 'none', stroke: '#40465e' }));
    const label = (text, x, y, anchor) => children.push(svgElement('text', { x, y, 'text-anchor': anchor }, text));
    label(`r=${Math.round(Math.exp(lowX))}`, left, height - 12, 'start');
    label(`r=${Math.round(Math.exp(highX))}`, width - right, height - 12, 'end');
    label('log r →', (left + width - right) / 2, height - 3, 'middle');
    label(`N=${Math.round(Math.exp(highY))}`, left - 3, top + 8, 'end');
    label(`N=${Math.round(Math.exp(lowY))}`, left - 3, height - bottom, 'end');
    for (const { shape, dimension, intercept, samples } of series) {
      const color = colors[shape];
      const [first, last] = [samples[0][0], samples.at(-1)[0]];
      children.push(svgElement('line', { x1: px(first), y1: py(intercept + dimension * first),
        x2: px(last), y2: py(intercept + dimension * last), stroke: color, 'stroke-opacity': 0.55, 'stroke-width': 1.5 }));
      for (const [x, y] of samples) children.push(svgElement('circle', { cx: px(x), cy: py(y), r: 3, fill: color }));
    }
  } else {
    children.push(svgElement('text', { x: width / 2, y: height / 2, 'text-anchor': 'middle' }, waitingText));
  }
  svg.replaceChildren(svg.firstElementChild, ...children);
}
