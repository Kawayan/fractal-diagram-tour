// Runs in the page and in tests. Each frame contains the mean linear RGB of
// each 8 × 8 cell. General and red flashes have separate thresholds.
export function countFlashes({ columns, rows, frames, times }) {
  const count = columns * rows;
  if (!count || frames.length < 3) return { general: 0, red: 0 };

  function measure(red) {
    // Pair opposite transitions in the same cell before measuring their area.
    // Neighbors changing in opposite directions can therefore flash together.
    const pairs = times.map(() => []);
    for (let cell = 0; cell < count; cell++) {
      let low = Infinity, high = -Infinity, saturated = false, direction = 0, previous;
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
        if (previous !== undefined) pairs[frame].push([cell, previous]);
        previous = frame;
      }
    }
    return peak(pairs);
  }

  function peak(events) {
    // Group completed pairs within 50 ms. A pair can contribute only once
    // per block. Both ends must fit in the same rolling second.
    const width = Math.min(columns, 43), height = Math.min(rows, 32);
    const blocks = [];
    for (let y = 0; y <= rows - height; y++) {
      if (y % 6 && y !== rows - height) continue;
      for (let x = 0; x <= columns - width; x++) {
        if (x % 6 === 0 || x === columns - width) blocks.push({ x, y, history: [] });
      }
    }
    const ended = new Float64Array(count).fill(-Infinity), began = new Uint32Array(count);
    const area = new Uint32Array(times.length);
    let most = 0;
    for (const [frame, time] of times.entries()) {
      if (!events[frame].length) continue;
      for (const [cell, start] of events[frame]) {
        ended[cell] = time;
        began[cell] = start;
      }
      for (const block of blocks) {
        let total = 0;
        area.fill(0, 0, frame);
        for (let y = block.y; y < block.y + height; y++) {
          const end = y * columns + block.x + width;
          for (let i = end - width; i < end; i++) {
            if (time - ended[i] >= 50) continue;
            area[began[i]]++;
          }
        }
        // Take the latest start that still covers a quarter of the block.
        // Earlier starts cannot fit more preceding flashes in the window.
        let first = frame;
        while (first > 0 && total < width * height / 4) total += area[--first];
        if (total < width * height / 4 || time - times[first] >= 1000) continue;

        // Keep the latest possible start for each chain length. Extend only
        // chains ending strictly before this pair, so no edge counts twice.
        const history = block.history;
        const prior = history.findLast((entry) => entry.frame < first);
        const starts = history.at(-1)?.starts.slice() ?? [];
        starts[0] = Math.max(starts[0] ?? 0, first);
        for (const [index, start] of (prior?.starts ?? []).entries()) {
          if (time - times[start] >= 1000) break;
          starts[index + 1] = Math.max(starts[index + 1] ?? 0, start);
        }
        history.push({ frame, starts });
        most = Math.max(most, starts.length);
      }
    }
    return most;
  }

  return { general: measure(false), red: measure(true) };
}
