export function solidCamera(yaw, pitch, zoom) {
  const sinYaw = Math.sin(yaw), cosYaw = Math.cos(yaw);
  const sinPitch = Math.sin(pitch), cosPitch = Math.cos(pitch);
  const orbit = [cosPitch * sinYaw, sinPitch, cosPitch * cosYaw];
  const distance = 1.75 + 4 / Math.max(0.3, zoom);
  return {
    distance,
    eye: orbit.map((value) => value * distance),
    forward: orbit.map((value) => -value),
    right: [cosYaw, 0, -sinYaw],
    up: [-sinPitch * sinYaw, cosPitch, -sinPitch * cosYaw],
  };
}
