// Cuts a closed outline off at a rectangle, edge by edge (Sutherland–Hodgman), while its
// vertices come in as [x, y]. They can be numbers or BigInts. `emit` gets the vertices that
// remain, each as the array it came in, so whatever else that holds is kept.
export function createClipper([left, top, right, bottom], emit) {
  const sides = [
    { axis: 0, limit: left, holds: (value) => value >= left },
    { axis: 0, limit: right, holds: (value) => value <= right },
    { axis: 1, limit: top, holds: (value) => value >= top },
    { axis: 1, limit: bottom, holds: (value) => value <= bottom },
  ];

  function pass(index, point) {
    if (index === sides.length) return emit(point);
    const side = sides[index];
    if (side.last) cut(index, side.last, point);
    side.first ??= point;
    side.last = point;
    if (side.holds(point[side.axis])) pass(index + 1, point);
  }

  // Where the edge between two vertices crosses the side.
  function cut(index, from, to) {
    const { axis, limit, holds } = sides[index];
    if (holds(from[axis]) === holds(to[axis])) return;
    const other = 1 - axis, point = [];
    point[axis] = limit;
    point[other] = from[other] + (to[other] - from[other]) * (limit - from[axis]) / (to[axis] - from[axis]);
    pass(index + 1, point);
  }

  return {
    add: (point) => pass(0, point),
    // Goes on from a vertex inside that never came through here.
    resume(point) {
      for (const side of sides) side.last = point;
    },
    // Closes the outline. No vertices can be added after that.
    finish() {
      sides.forEach(({ first, last }, index) => { if (first && last !== first) cut(index, last, first); });
    },
  };
}

// Collects a closed outline that may reach far beyond the picture and cuts it off `margin`
// pixels outside. Canvas computes in single precision, so it cannot fill a shape that is
// a million times larger than the picture itself.
export function createOutline(width, height, margin = 40) {
  const path = new Path2D();
  let drawing = false;
  const clipper = createClipper([-margin, -margin, width + margin, height + margin], ([x, y]) => {
    if (drawing) path.lineTo(x, y);
    else path.moveTo(x, y);
    drawing = true;
  });
  // While the outline stays inside, its vertices need no further look.
  let staying = false, lastX, lastY;

  return {
    add(x, y) {
      const inside = x >= -margin && x <= width + margin && y >= -margin && y <= height + margin;
      if (staying && inside) path.lineTo(x, y);
      else {
        if (staying) clipper.resume([lastX, lastY]);
        clipper.add([x, y]);
      }
      staying = inside;
      lastX = x;
      lastY = y;
    },
    // The path, closed. No vertices can be added after that.
    finish() {
      if (staying) clipper.resume([lastX, lastY]);
      clipper.finish();
      if (drawing) path.closePath();
      return path;
    },
  };
}
