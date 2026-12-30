// Runs in the page and in tests. Each frame contains the mean linear RGB of
// each 8 × 8 cell. General and red flashes have separate thresholds.
export function countFlashes({ columns, rows, frames, times }) {
  const count = columns * rows;
  if (!count || frames.length < 3) return { general: 0, red: 0 };

  function measure(red) {
    // Pair opposite transitions in the same cell before measuring their area.
    // Neighbors changing in opposite directions can therefore flash together.
    const pairs = [times.map(() => []), times.map(() => [])];
    for (let cell = 0; cell < count; cell++) {
      let low = Infinity, high = -Infinity, saturated = false, direction = 0, previous, parity = 0;
      const i = 3 * cell;
      for (let frame = 0; frame < frames.length; frame++) {
        const rgb = frames[frame], r = rgb[i], g = rgb[i + 1], b = rgb[i + 2];
        // Saturated red and red excursion from WCAG's working definition.
        const value = red ? Math.max(0, r - g - b) * 320 : 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const isRed = red && r > 0 && r >= 0.8 * (r + g + b);
        if (direction >= 0 && value >= high) {
          high = value;
          saturated = isRed;
        }
        if (direction <= 0) low = Math.min(low, value);
        const down = direction >= 0 && (red ? saturated && high - value > 20 : high - value >= 0.1 && value < 0.8);
        const up = direction <= 0 && (red ? isRed && value - low > 20 : value - low >= 0.1 && low < 0.8);
        if (!up && !down) continue;
        direction = up ? 1 : -1;
        low = high = value;
        saturated = isRed;
        if (previous !== undefined) {
          pairs[parity][frame].push([cell, previous]);
          parity = 1 - parity;
        }
        previous = times[frame];
      }
    }
    // A rolling second can start on either half of a cycle. Count both
    // alignments separately so no transition contributes to two flashes.
    return Math.max(...pairs.map(peak));
  }

  function peak(events) {
    // Group completed pairs within 50 ms. A pair can contribute only once
    // per block. Both ends must fit in the same rolling second.
    const width = Math.min(columns, 43), height = Math.min(rows, 32);
    const blocks = [];
    for (let y = 0; y <= rows - height; y++) {
      if (y % 6 && y !== rows - height) continue;
      for (let x = 0; x <= columns - width; x++) {
        if (x % 6 === 0 || x === columns - width) blocks.push({ x, y, last: -Infinity, starts: [] });
      }
    }
    const ended = new Float64Array(count).fill(-Infinity), began = new Float64Array(count);
    let most = 0;
    for (const [frame, time] of times.entries()) {
      if (!events[frame].length) continue;
      for (const [cell, start] of events[frame]) {
        ended[cell] = time;
        began[cell] = start;
      }
      for (const block of blocks) {
        let area = 0, first = time;
        for (let y = block.y; y < block.y + height; y++) {
          const end = y * columns + block.x + width;
          for (let i = end - width; i < end; i++) {
            if (ended[i] <= block.last || time - ended[i] >= 50 || time - began[i] >= 1000) continue;
            area++;
            first = Math.min(first, began[i]);
          }
        }
        if (area < width * height / 4) continue;
        block.last = time;
        block.starts = block.starts.filter((start) => time - start < 1000);
        block.starts.push(first);
        most = Math.max(most, block.starts.length);
      }
    }
    return most;
  }

  return { general: measure(false), red: measure(true) };
}
