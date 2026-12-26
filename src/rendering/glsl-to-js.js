// Runs fragment shaders on the CPU, by translating them to JavaScript.
//
// The screen patterns are written once, in GLSL. Browsers without WebGL 2 draw them from the same
// source, and the tests can look at any point of a picture without a GPU. This is not all of GLSL ES
// 3.00, only what the patterns use:
//   types       float, int, bool, vec2, vec3, vec4, and uniforms of type sampler2D and vec2[]
//   statements  declarations, assignments (also to swizzles), if, for, break, continue, return
//   expressions operators, ?:, constructors, swizzles, calls of the functions of the shader and of
//               the functions below; textures are read with textureLod() at level 0
// Functions have only in parameters. Vectors turn into one JavaScript variable per component, which
// makes the result fast enough to draw with.

const sizes = { void: 0, float: 1, int: 1, bool: 1, sampler2D: 1, vec2: 2, vec3: 3, vec4: 4 };

const prelude = `
const { abs, acos, asin, ceil, cos, exp, floor, log, log2, max, min, sign, sin, sqrt } = Math;
const exp2 = (x) => 2 ** x;
const pow = (x, y) => x ** y;
const fract = (x) => x - floor(x);
const mod = (x, y) => x - y * floor(x / y);
const clamp = (x, low, high) => min(max(x, low), high);
const mix = (a, b, t) => a + (b - a) * t;
const step = (edge, x) => x < edge ? 0 : 1;
const smoothstep = (from, to, x) => { const t = clamp((x - from) / (to - from), 0, 1); return t * t * (3 - 2 * t); };
const $ = new Float64Array(4);
function textureLod({ width, height, data }, u, v) {
  const x = clamp(u * width - 0.5, 0, width - 1), y = clamp(v * height - 0.5, 0, height - 1);
  const left = min(floor(x), width - 1), low = min(floor(y), height - 1), tx = x - left, ty = y - low;
  const right = left < width - 1 ? 4 : 0, up = low < height - 1 ? 4 * width : 0;
  const index = 4 * (low * width + left);
  for (let channel = 0; channel < 4; channel++) {
    const at = index + channel;
    $[channel] = (data[at] * (1 - tx) + data[at + right] * tx) * (1 - ty) + (data[at + up] * (1 - tx) + data[at + up + right] * tx) * ty;
  }
}`;

// Functions that work on each component by itself. Single numbers count for all components.
const componentwise = new Set(['abs', 'acos', 'asin', 'ceil', 'clamp', 'cos', 'exp', 'exp2', 'floor', 'fract', 'log', 'log2',
  'max', 'min', 'mix', 'mod', 'pow', 'sign', 'sin', 'smoothstep', 'sqrt', 'step']);

const precedence = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6 };
const comparisons = new Set(['==', '!=', '<', '>', '<=', '>=', '||', '&&']);

function tokenize(source) {
  const text = source.replace(/\/\/.*|\/\*[^]*?\*\/|^\s*#.*$/gm, ' ');
  return text.match(/\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?|\w+|[-+*/=!<>]=|&&|\|\||\+\+|--|[^\s\w]/g) ?? [];
}

// Translates a source without main(). Returns the text of a JavaScript function body that
// gives { set, call, result }: set(uniforms) sets the uniforms, given as numbers, arrays of numbers or
// textures { width, height, data } with four floats per texel. call runs the entry function, which gets
// one number per component and leaves a vector in the array result.
function translateShader(source, entry) {
  const tokens = tokenize(source);
  let next = 0;
  let temporaries = 0;
  let lines = []; // Where statements go.
  const uniforms = [];
  const functions = new Map(); // Sizes of the results of the functions declared so far.
  let scopes = [new Map()]; // Sizes of the variables in sight; arrays are negative.

  const fail = (problem) => { throw new Error(`${problem} near "${tokens.slice(Math.max(0, next - 8), next + 4).join(' ')}"`); };
  const peek = (token) => tokens[next] === token;
  const accept = (token) => peek(token) && Boolean(++next);
  const expect = (token) => accept(token) || fail(`expected ${token}`);
  const emit = (line) => lines.push(line);
  const sizeOf = (name) => {
    for (let index = scopes.length - 1; index >= 0; index--) if (scopes[index].has(name)) return scopes[index].get(name);
    return fail(`unknown name ${name}`);
  };
  const componentsOf = (name, size) => size === 1 ? [name] : Array.from({ length: size }, (_, index) => `${name}$${index}`);

  // Expressions are lists of JavaScript expressions, one per component. hold() puts those that are
  // more than a name or a number into constants, so that they can be used more than once.
  const isPlain = (part) => /^-?[\w$.]+$/.test(part);
  const copy = (part) => {
    const name = `$${temporaries++}`;
    emit(`const ${name} = ${part};`);
    return name;
  };
  const hold = (parts) => parts.map((part) => isPlain(part) ? part : copy(part));
  const spread = (parts, size) => {
    if (parts.length === size) return parts;
    if (parts.length !== 1) fail('sizes do not match');
    return Array(size).fill(hold(parts)[0]);
  };
  const together = (...values) => {
    const size = Math.max(...values.map((parts) => parts.length));
    return values.map((parts) => spread(parts, size));
  };
  const dot = (a, b) => `(${a.map((part, index) => `${part} * ${b[index]}`).join(' + ')})`;

  function call(name) {
    const values = [];
    while (!accept(')')) {
      values.push(expression());
      if (!peek(')')) expect(',');
    }
    if (functions.has(name)) {
      const size = functions.get(name), text = `${name}(${values.flat().join(', ')})`;
      if (size === 1) return [text];
      emit(`${text};`);
      return hold(Array.from({ length: size }, (_, index) => `$[${index}]`));
    }
    if (sizes[name]) {
      const parts = values.flat();
      if (name === 'int') return [`Math.trunc(${parts[0]})`];
      if (name === 'float') return [parts[0]];
      if (parts.length === 1) return spread(parts, sizes[name]);
      return parts.length === sizes[name] ? parts : fail(`wrong parts of ${name}`);
    }
    if (componentwise.has(name)) {
      const spreadValues = together(...values);
      return spreadValues[0].map((_, index) => `${name}(${spreadValues.map((parts) => parts[index]).join(', ')})`);
    }
    switch (name) {
      case 'atan': return [values.length === 2 ? `Math.atan2(${values.join(', ')})` : `Math.atan(${values[0]})`];
      case 'dot': return [dot(hold(values[0]), hold(values[1]))];
      case 'length': {
        const parts = hold(values[0]);
        return [`sqrt${dot(parts, parts)}`];
      }
      case 'normalize': {
        const parts = hold(values[0]), [scale] = hold([`1 / sqrt${dot(parts, parts)}`]);
        return parts.map((part) => `${part} * ${scale}`);
      }
      case 'textureLod':
        emit(`textureLod(${values.slice(0, 2).flat().join(', ')});`);
        return hold(['$[0]', '$[1]', '$[2]', '$[3]']);
      case 'textureSize': return [`${values[0]}.width`, `${values[0]}.height`];
      default: return fail(`unknown function ${name}`);
    }
  }

  function primary() {
    if (accept('(')) {
      const parts = expression();
      expect(')');
      return parts.map((part) => isPlain(part) ? part : `(${part})`);
    }
    if (accept('-')) return postfix(primary()).map((part) => `-${isPlain(part) && !part.startsWith('-') ? part : `(${part})`}`);
    if (accept('!')) return postfix(primary()).map((part) => `!(${part})`);
    const token = tokens[next++];
    if (/^[\d.]/.test(token)) return [token];
    if (token === 'true' || token === 'false') return [token];
    if (accept('(')) return call(token);
    const size = sizeOf(token);
    if (size > 0) return componentsOf(token, size);
    expect('[');
    const [index] = hold(expression());
    expect(']');
    return Array.from({ length: -size }, (_, component) => `${token}[${-size} * (${index}) + ${component}]`);
  }

  function postfix(parts) {
    let value = parts;
    while (accept('.')) value = swizzle(value);
    return value;
  }

  const swizzle = (parts) => [...tokens[next++]].map((letter) => {
    const index = Math.max('xyzw'.indexOf(letter), 'rgba'.indexOf(letter));
    return parts[index] ?? fail(`no component ${letter}`);
  });

  function binary(level) {
    let left = postfix(primary());
    while (precedence[tokens[next]] >= level) {
      const operator = tokens[next++];
      const [a, b] = together(left, binary(precedence[operator] + 1));
      if (comparisons.has(operator)) {
        const joined = a.map((part, index) => `${part} ${operator}${/^[=!]=$/.test(operator) ? '=' : ''} ${b[index]}`);
        left = [`(${joined.join(operator === '!=' ? ' || ' : ' && ')})`];
      } else {
        left = a.map((part, index) => `(${part} ${operator} ${b[index]})`);
      }
    }
    return left;
  }

  function expression() {
    const condition = binary(1);
    if (!accept('?')) return condition;
    const [test] = condition;
    const first = expression();
    expect(':');
    const [a, b] = together(first, expression());
    const [chosen] = a.length > 1 ? hold([test]) : [test];
    return a.map((part, index) => `(${chosen} ? ${part} : ${b[index]})`);
  }

  function declaration(keyword) {
    const size = sizes[tokens[next++]];
    do {
      const name = tokens[next++], names = componentsOf(name, size);
      const parts = accept('=') ? spread(expression(), size) : Array(size).fill('0');
      scopes.at(-1).set(name, size);
      emit(`${keyword} ${names.map((component, index) => `${component} = ${parts[index]}`).join(', ')};`);
    } while (accept(','));
  }

  function assignment() {
    const name = tokens[next++];
    if (accept('(')) return emit(`${call(name).join(', ')};`);
    let targets = componentsOf(name, sizeOf(name));
    while (accept('.')) targets = swizzle(targets);
    const operator = tokens[next++];
    if (operator === '++' || operator === '--') return emit(`${targets[0]}${operator};`);
    if (!/^[-+*/]?=$/.test(operator)) fail(`unknown operator ${operator}`);
    const value = spread(expression(), targets.length);
    // The new components must not depend on those already assigned.
    const parts = targets.length > 1 ? value.map(copy) : value;
    return targets.forEach((target, index) => emit(`${target} ${operator} ${parts[index]};`));
  }

  // Runs a parser with its own statements and names, and returns the statements.
  function inScope(parse, names = new Map()) {
    const outer = lines;
    lines = [];
    scopes.push(names);
    parse();
    scopes.pop();
    const inner = lines;
    lines = outer;
    return inner;
  }

  const body = (names) => inScope(() => {
    if (accept('{')) while (!accept('}')) statement();
    else statement();
  }, names);

  function loop() {
    expect('(');
    const names = new Map();
    // The parts of the header are single statements, because temporaries would be set only once.
    const single = (parse) => {
      const [text, ...rest] = inScope(parse, names);
      return rest.length ? fail('a loop header is too complex') : text.replace(/;$/, '');
    };
    const first = single(() => declaration('let'));
    expect(';');
    const condition = single(() => emit(expression()[0]));
    expect(';');
    const step = single(assignment);
    expect(')');
    emit(`for (${first}; ${condition}; ${step}) {`);
    emit(body(names).join('\n'));
    emit('}');
  }

  function statement() {
    if (peek('{')) {
      emit(`{\n${body().join('\n')}\n}`);
    } else if (accept('if')) {
      expect('(');
      const [condition] = expression();
      expect(')');
      emit(`if (${condition}) {\n${body().join('\n')}\n}`);
      if (accept('else')) emit(`else {\n${body().join('\n')}\n}`);
    } else if (accept('for')) {
      loop();
    } else if (accept('return')) {
      const parts = expression();
      if (parts.length === 1) emit(`return ${parts[0]};`);
      else hold(parts).forEach((part, index) => emit(`$[${index}] = ${part};`)), emit('return;');
      expect(';');
    } else {
      accept('const');
      if (peek('break') || peek('continue')) emit(`${tokens[next++]};`);
      else if (sizes[tokens[next]] && tokens[next + 1] !== '(') declaration('let');
      else assignment();
      expect(';');
    }
  }

  function functionDefinition() {
    const size = sizes[tokens[next++]], name = tokens[next++];
    expect('(');
    const names = new Map();
    while (!accept(')')) {
      const type = tokens[next++];
      names.set(tokens[next++], sizes[type]);
      accept(',');
    }
    functions.set(name, size);
    if (accept(';')) return;
    const parameters = [...names].flatMap(([parameter, width]) => componentsOf(parameter, width));
    emit(`function ${name}(${parameters.join(', ')}) {\n${body(names).join('\n')}\n}`);
  }

  while (next < tokens.length) {
    if (accept('precision')) {
      next = tokens.indexOf(';', next) + 1;
    } else if (accept('uniform') || accept('out')) {
      const size = sizes[tokens[next++]], name = tokens[next++];
      const isArray = accept('[');
      if (isArray) next += 2;
      expect(';');
      scopes[0].set(name, isArray ? -size : size);
      const names = isArray ? [name] : componentsOf(name, size);
      emit(`let ${names.join(', ')};`);
      const target = names.length === 1 ? name : `[${names.join(', ')}]`;
      uniforms.push(`${target} = uniforms.${name} ?? ${target};`);
    } else if (accept('const')) {
      declaration('const');
      expect(';');
    } else {
      functionDefinition();
    }
  }
  if (!functions.has(entry)) fail(`no function ${entry}`);
  return `'use strict';${prelude}
${lines.join('\n')}
return { set(uniforms) { ${uniforms.join(' ')} }, call: ${entry}, result: $ };`;
}

export const compileForCpu = (source, entry) => new Function(translateShader(source, entry))();
