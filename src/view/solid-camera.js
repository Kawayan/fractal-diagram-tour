const closest = 16; // The magnification at which the camera stops coming closer.

// The camera of the solids and the orbits. It circles the origin, looks at it, and comes
// closer as the zoom grows, but stays in front of the solid: from 2^4 on, `lens` narrows the
// field of view instead.
export function solidCamera(yaw, pitch, zoom) {
  const sinYaw = Math.sin(yaw), cosYaw = Math.cos(yaw);
  const sinPitch = Math.sin(pitch), cosPitch = Math.cos(pitch);
  const orbit = [cosPitch * sinYaw, sinPitch, cosPitch * cosYaw];
  const distance = 1.75 + 4 / Math.min(closest, Math.max(0.3, zoom));
  return {
    distance,
    lens: Math.max(1, zoom / closest),
    eye: orbit.map((value) => value * distance),
    forward: orbit.map((value) => -value),
    right: [cosYaw, 0, -sinYaw],
    up: [-sinPitch * sinYaw, cosPitch, -sinPitch * cosYaw],
  };
}

// How much larger the surface of a solid appears than at zoom 1.
export function solidMagnification(zoom) {
  const surface = 1.2; // the typical distance of the surface from the origin
  const { distance, lens } = solidCamera(0, 0, zoom);
  return (solidCamera(0, 0, 1).distance - surface) / (distance - surface) * lens;
}

// Where the middle of an outline lies in the picture, in units of half its height from the
// center. Perspective enlarges the near side of a solid and so moves its outline off the
// center; a fitted view looks past the origin by this much. The shift fades out
// between the zoom levels 1.5 and 3.5, where the outline leaves the picture and the zoom
// should lead straight to the surface.
export function outlineCenter(points, { eye, forward, right, up }, lens, zoom) {
  const fade = Math.min(1, Math.max(0, (3.5 - Math.log2(zoom)) / 2));
  if (!fade) return [0, 0];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const spots = points.map((point) => {
    const from = point.map((value, axis) => value - eye[axis]);
    return [right, up].map((axis) => dot(from, axis) / (dot(from, forward) * lens));
  });
  return [0, 1].map((axis) => {
    const values = spots.map((spot) => spot[axis]);
    return fade * fade * (3 - 2 * fade) * (Math.min(...values) + Math.max(...values)) / 2;
  });
}
