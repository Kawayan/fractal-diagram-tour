import { turingPattern, turingTile } from '../diagrams/turing.js';
import { palettes, patternHighlight } from './palettes.js';

const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  uniform vec2 uAspect;
  uniform float uPhase;
  uniform vec2 uOffsets[11];
  uniform vec3 uColors[4];
  uniform vec3 uHighlight;
  uniform int uPattern;
  uniform sampler2D uTuring;

  // Match these tiles to the Canvas 2D sampler in canvas-renderer.js.
  vec2 seigaiha(vec2 point) {
    vec2 tile = fract(point);
    for (int i = 0; i < 3; i++) {
      float line = ceil((tile.y - 0.5) / 0.25) + float(i);
      if (line > floor(tile.y / 0.25)) break;
      float shift = abs(mod(line, 2.0)) * 0.5;
      vec2 center = vec2(floor(tile.x - shift + 0.5) + shift, line * 0.25);
      float reach = length(tile - center);
      if (reach >= 0.5) continue;
      float band = 8.0 * reach;
      float arc = exp(-12.0 * abs(band - floor(band + 0.5)));
      float edge = exp(-60.0 * (0.5 - reach));
      return vec2(0.62 * arc + 0.3 * edge + 0.2 * (1.0 - 2.0 * reach), 0.25 * abs(mod(line, 2.0)) + 1.2 * reach);
    }
    return vec2(0.0);
  }

  const float ROOT3 = 1.7320508;

  // Seven columns and four rows of the lattice's 1 × √3 cells fill a tile.
  vec2 hexPoint(vec2 tile) {
    return vec2(7.0 * tile.x, 4.0 * ROOT3 * tile.y);
  }

  vec2 latticeOffset(vec2 point) {
    float row = floor(point.y / (0.5 * ROOT3));
    vec2 best = vec2(1000.0);
    for (int k = 0; k < 2; k++) {
      float j = row + float(k);
      vec2 offset = point - vec2(floor(point.x - 0.5 * j + 0.5) + 0.5 * j, 0.5 * ROOT3 * j);
      if (length(offset) < length(best)) best = offset;
    }
    return best;
  }

  float asanohaLines(vec2 point) {
    float rowHeight = 0.5 * ROOT3;
    float grid = abs(point.y - rowHeight * floor(point.y / rowHeight + 0.5));
    float column = floor(2.0 * point.x + 0.5);
    float across = abs(point.x - 0.5 * column);
    float along = point.y - mod(column, 2.0) * rowHeight;
    float fromVertex = abs(along - ROOT3 * floor(along / ROOT3 + 0.5));
    return min(grid, length(vec2(across, max(0.0, fromVertex - 1.0 / ROOT3))));
  }

  vec2 asanoha(vec2 tile) {
    vec2 point = hexPoint(tile);
    float lines = 1000.0;
    for (int i = 0; i < 3; i++) {
      lines = min(lines, asanohaLines(point));
      point = vec2(-0.5 * point.x - 0.5 * ROOT3 * point.y, 0.5 * ROOT3 * point.x - 0.5 * point.y);
    }
    vec2 offset = latticeOffset(hexPoint(tile));
    float reach = length(offset) * ROOT3;
    float leaf = 0.5 + 0.5 * cos(6.0 * atan(offset.y, offset.x));
    float core = exp(-40.0 * reach * reach);
    return vec2(0.8 * exp(-22.0 * lines) + 0.12 * leaf * (1.0 - reach) + 0.3 * core, 0.7 * reach + 0.2 * leaf);
  }

  vec2 kikko(vec2 tile) {
    vec2 offset = latticeOffset(hexPoint(tile));
    float reach = max(abs(offset.x), max(abs(0.5 * offset.x + 0.5 * ROOT3 * offset.y), abs(0.5 * offset.x - 0.5 * ROOT3 * offset.y)));
    float outer = exp(-28.0 * (0.5 - reach));
    float inner = exp(-40.0 * abs(reach - 0.4));
    float shell = 0.18 * (1.0 - smoothstep(0.1, 0.38, reach));
    float core = exp(-300.0 * reach * reach);
    return vec2(0.75 * outer + 0.62 * inner + shell + 0.3 * core, mix(smoothstep(0.0, 0.38, reach), 0.95, smoothstep(0.38, 0.42, reach)));
  }

  vec2 motif(vec2 point) {
    if (uPattern == 5) return seigaiha(point);
    vec2 tile = abs(fract(point + 0.5) - 0.5);
    if (uPattern == 6) return asanoha(tile);
    if (uPattern == 7) return kikko(tile);
    if (uPattern >= ${turingPattern}) return texture2D(uTuring, tile * 2.0).rg;
    vec2 fold = vec2(tile.x + tile.y, abs(tile.x - tile.y));
    float radius = length(tile);
    if (uPattern == 1) {
      float angle = atan(tile.y, max(tile.x, 0.00001));
      float star = 0.235 + 0.105 * cos(8.0 * angle);
      float petals = exp(-37.0 * abs(radius - star));
      float rim = exp(-54.0 * abs(radius - 0.39));
      float core = exp(-180.0 * radius * radius);
      return vec2(0.68 * petals + 0.22 * rim + 0.38 * core, smoothstep(0.07, 0.45, radius));
    }
    if (uPattern == 2) {
      float square = max(tile.x, tile.y);
      float inner = min(tile.x, tile.y);
      float corridors = exp(-60.0 * min(abs(square - 0.16), abs(square - 0.36)));
      float diagonal = exp(-48.0 * fold.y) * smoothstep(0.16, 0.41, square);
      float cross = exp(-52.0 * inner) * (1.0 - smoothstep(0.14, 0.31, square));
      return vec2(0.72 * corridors + 0.39 * diagonal + 0.34 * cross, smoothstep(0.03, 0.49, square));
    }
    if (uPattern == 4) {
      float lattice = min(radius, min(length(vec2(1.0 - tile.x, tile.y)), length(vec2(tile.x, 1.0 - tile.y))));
      float centered = min(length(0.5 - tile), min(length(vec2(0.5 - tile.x, 0.5 + tile.y)), length(vec2(0.5 + tile.x, 0.5 - tile.y))));
      float outline = exp(-70.0 * min(abs(lattice - 0.5), abs(centered - 0.5)));
      float lens = (1.0 - smoothstep(0.47, 0.5, lattice)) * (1.0 - smoothstep(0.47, 0.5, centered));
      float petal = lens * min(1.0, 40.0 * (0.5 - lattice) * (0.5 - centered));
      float middle = min(radius, length(0.5 - tile));
      float core = exp(-300.0 * middle * middle);
      float ring = exp(-60.0 * abs(middle - 0.17));
      return vec2(0.78 * outline + 0.5 * petal + 0.32 * core + 0.12 * ring, mix(smoothstep(0.05, 0.45, middle), 0.95, lens));
    }
    if (uPattern == 3) {
      float other = length(vec2(0.5) - tile);
      float wave = 0.5 + 0.25 * (cos(32.0 * radius) + cos(32.0 * other));
      float interference = 0.5 + 0.5 * cos(20.0 * (radius - other));
      return vec2(0.10 + 0.80 * wave * wave, interference);
    }
    float petal = abs(fold.x - 0.36) + 0.65 * fold.y;
    float petalLight = exp(-25.0 * abs(petal - 0.138));
    float ring = exp(-38.0 * abs(radius - 0.285));
    float veins = 0.5 + 0.5 * cos(30.0 * (fold.x - 0.5 * fold.y));
    return vec2(0.66 * petalLight + 0.23 * ring + 0.11 * veins, smoothstep(0.31, 0.78, fold.x));
  }

  vec3 paint(float hue, float light) {
    vec3 color = mix(mix(uColors[1], uColors[2], smoothstep(0.12, 0.55, hue)), uColors[3], smoothstep(0.53, 0.9, hue));
    return mix(uColors[0], color, smoothstep(0.04, 0.69, light));
  }

  void main() {
    vec2 screen = (vUv - 0.5) * uAspect;
    vec2 view = screen * exp2(-uPhase);
    vec2 field = vec2(0.0);
    float total = 0.0;
    for (int i = 0; i < 11; i++) {
      float octave = float(i - 5);
      float distanceFromView = abs(octave - uPhase);
      float weight = 1.0 - smoothstep(0.0, 4.0, distanceFromView);
      if (weight > 0.0) {
        vec2 layer = motif(uOffsets[i] + view * exp2(octave));
        field += vec2(pow(layer.x, 1.35), layer.y) * weight;
        total += weight;
      }
    }
    field /= total;
    float hue = 0.5 + 0.5 * sin(20.0 * field.y + 8.0 * field.x);
    vec3 color = paint(hue, 1.45 * field.x + 0.05);
    float highlights = smoothstep(0.22, 0.53, field.x);
    color = mix(color, uHighlight, 0.55 * highlights);
    color *= 1.02 - 0.32 * smoothstep(0.16, 0.70, length(vUv - 0.5));
    gl_FragColor = vec4(color, 1.0);
  }
`;

export async function createWebGLRenderer(canvas) {
  const three = await import('../../vendor/three.module.min.js');
  const context = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!context) throw new Error('WebGL 2 unavailable');
  const renderer = new three.WebGLRenderer({ canvas, context });
  const scene = new three.Scene();
  const camera = new three.Camera();
  const uniforms = {
    uAspect: { value: new three.Vector2(1, 1) },
    uPhase: { value: 0 },
    uOffsets: { value: Array.from({ length: 11 }, () => new three.Vector2()) },
    uColors: { value: palettes[0].pattern.map((color) => new three.Vector3(...color)) },
    uHighlight: { value: new three.Vector3(...patternHighlight) },
    uPattern: { value: 0 },
    uTuring: { value: null },
  };
  // Reaction–diffusion tiles go to the shader as textures: light in red, hue in green.
  const turingTextures = new Map();
  function turingTexture(kind) {
    let texture = turingTextures.get(kind);
    if (!texture) {
      const { size, light, hue } = turingTile(kind);
      const data = new Uint8Array(4 * size * size);
      for (let index = 0; index < light.length; index++) {
        data[4 * index] = Math.round(255 * light[index]);
        data[4 * index + 1] = Math.round(255 * hue[index]);
        data[4 * index + 3] = 255;
      }
      texture = new three.DataTexture(data, size, size, three.RGBAFormat);
      texture.magFilter = texture.minFilter = three.LinearFilter;
      texture.needsUpdate = true;
      turingTextures.set(kind, texture);
    }
    return texture;
  }
  uniforms.uTuring.value = new three.DataTexture(new Uint8Array(4), 1, 1, three.RGBAFormat);
  uniforms.uTuring.value.needsUpdate = true;
  const material = new three.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
  const plane = new three.Mesh(new three.PlaneGeometry(2, 2), material);
  plane.frustumCulled = false;
  scene.add(plane);

  let shaderError;
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    shaderError = new Error([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].join('\n'));
  };
  try {
    renderer.setSize(1, 1, false);
    renderer.render(scene, camera);
    if (shaderError) throw shaderError;
    if (context.isContextLost()) throw new Error('WebGL context lost during startup');
  } catch (error) {
    plane.geometry.dispose();
    material.dispose();
    renderer.dispose();
    throw error;
  }

  let appliedPalette = 0;
  return {
    resize(width, height) {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.8, Math.sqrt(1400000 / (width * height)));
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
    },
    draw(aspect, phase, offsets, palette, pattern) {
      uniforms.uAspect.value.set(aspect, 1);
      uniforms.uPhase.value = phase;
      if (palette !== appliedPalette) {
        const { pattern: colors, highlight = patternHighlight } = palettes[palette];
        uniforms.uColors.value.forEach((color, index) => color.fromArray(colors[index]));
        uniforms.uHighlight.value.fromArray(highlight);
        appliedPalette = palette;
      }
      uniforms.uPattern.value = pattern;
      if (pattern >= turingPattern) uniforms.uTuring.value = turingTexture(pattern - turingPattern);
      for (let i = 0; i < offsets.length; i++) uniforms.uOffsets.value[i].set(offsets[i].x, offsets[i].y);
      renderer.render(scene, camera);
      if (shaderError) throw shaderError;
    },
    dispose() {
      plane.geometry.dispose();
      material.dispose();
      for (const texture of turingTextures.values()) texture.dispose();
      renderer.dispose();
    },
  };
}
