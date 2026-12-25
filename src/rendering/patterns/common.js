// What the shaders of all screen patterns share.
//
// A pattern is a scene of nested levels, each half the size of the last. A level owns the pixels
// of its lines and fields, and its fields open to show the next finer level inside. How far
// depends only on t, the octave of the level seen from the present zoom: at t = 0 a level is the
// main motif, at t = 1 it is fine engraving inside the main one, and at t = -1 it has opened
// completely and is gone. So zooming never ends, and a whole octave leads to the same picture.
export const commonSource = /* glsl */ `
uniform float uPhase;
uniform vec2 uOffsets[11];
uniform sampler2D uTones;

const float TURN = 6.2831853;
const float ROOT3 = 1.7320508;
const vec2 LAMP = vec2(-0.5547, 0.8321); // Where the light comes from, on the screen.

float saturate(float value) {
  return clamp(value, 0.0, 1.0);
}

// The linear light of an OKLab lightness. Side 0 takes the hues of the rising half of the palette's
// gradient and side 1 those of the falling half.
vec3 tone(float lightness, float side) {
  return textureLod(uTones, vec2((255.0 * saturate(lightness) + 0.5) / 256.0, 0.25 + 0.5 * saturate(side)), 0.0).rgb;
}

// The shorter side of the picture is the unit of length on the screen.
float pixelSize() {
  return 1.0 / min(uResolution.x, uResolution.y);
}

// Tiles of a level per side of the screen, and the place of a point of the screen in its tiles.
float tilesPerScreen(int octave) {
  return exp2(float(octave) - uPhase);
}

vec2 placeOf(vec2 screen, int octave) {
  return uOffsets[octave + 5] + screen * exp2(float(octave) - uPhase);
}

// The pictures are lit from the upper left and get darker toward the corners.
float lampOf(vec2 screen) {
  vec2 q = screen / (uResolution * pixelSize()) - vec2(-0.08, 0.08);
  return 1.12 / (1.0 + 2.4 * dot(q, q));
}

// How much of a pixel lies on the inner side of an edge, given the distance to it.
float inside(float dist, float px) {
  return saturate(0.5 - dist / px);
}

// How much of a pixel lies within reach of a line, given the distance to its middle.
float stroke(float dist, float reach, float px) {
  float width = max(reach, 0.5 * px);
  return saturate((width - dist) / px + 0.5) * min(1.0, reach / (0.5 * px));
}
`;
