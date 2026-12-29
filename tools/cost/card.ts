/**
 * A graphics card that draws nothing, so that the scene runs without a browser and without a card.
 *
 * The scene does all that it does on the page: it chooses levels, arranges copies, and hands
 * three.js its passes. What reaches the card can then be counted, and the work of the processor
 * can be timed without the work of a driver.
 */

import { preprocessed } from './shader-text.ts';

/** Large enough for the constants of WebGL 2, and different for each name. */
function constantOf(name: string, known: Map<string, number>): number {
  const old = known.get(name);
  if (old !== undefined) return old;
  const made = 0x10000 + known.size;
  known.set(name, made);
  return made;
}

/** Constants that three.js calculates with, or that a program has to agree on. */
const CONSTANTS: Record<string, number> = {
  TEXTURE0: 0x84c0,
  COLOR_ATTACHMENT0: 0x8ce0,
  DEPTH_BUFFER_BIT: 0x100,
  STENCIL_BUFFER_BIT: 0x400,
  COLOR_BUFFER_BIT: 0x4000,
  FLOAT: 0x1406,
  FLOAT_VEC2: 0x8b50,
  FLOAT_VEC3: 0x8b51,
  FLOAT_VEC4: 0x8b52,
  INT: 0x1404,
  INT_VEC2: 0x8b53,
  FLOAT_MAT3: 0x8b5b,
  FLOAT_MAT4: 0x8b5c,
  SAMPLER_2D: 0x8b5e,
  SAMPLER_3D: 0x8b5f,
  SAMPLER_2D_SHADOW: 0x8b62,
  SAMPLER_2D_ARRAY: 0x8dc1,
  NO_ERROR: 0,
  FRAMEBUFFER_COMPLETE: 0x8cd5,
};

const TYPES: Record<string, string> = {
  float: 'FLOAT',
  int: 'INT',
  vec2: 'FLOAT_VEC2',
  vec3: 'FLOAT_VEC3',
  vec4: 'FLOAT_VEC4',
  ivec2: 'INT_VEC2',
  mat3: 'FLOAT_MAT3',
  mat4: 'FLOAT_MAT4',
  sampler2D: 'SAMPLER_2D',
  sampler3D: 'SAMPLER_3D',
  sampler2DShadow: 'SAMPLER_2D_SHADOW',
  sampler2DArray: 'SAMPLER_2D_ARRAY',
};

interface Declared {
  name: string;
  type: number;
  size: number;
}

interface Program {
  sources: string[];
  uniforms?: Declared[];
  attributes?: Declared[];
}

/** Everything that a text declares, also what a card would find out to be useless. */
function declared(text: string, kind: 'uniform' | 'in'): Declared[] {
  const seen = preprocessed(text.replace(/^\s*#\s*(version|extension).*$/gm, ''), {});
  const line = new RegExp(
    `^\\s*${kind}\\s+(?:highp\\s+)?(\\w+)\\s+(\\w+)(?:\\[(\\d+)\\])?\\s*;`,
    'gm',
  );
  const found = new Map<string, Declared>();
  for (const [, type, name, count] of seen.matchAll(line))
    found.set(name!, {
      name: count ? `${name}[0]` : name!,
      type: CONSTANTS[TYPES[type!] ?? 'FLOAT']!,
      size: Number(count ?? 1),
    });
  return [...found.values()];
}

/** Both halves of a program can declare the same. */
const distinct = (all: Declared[]): Declared[] => [
  ...new Map(all.map((one) => [one.name, one])).values(),
];

/** A WebGL 2 context that agrees to everything. */
export function silentCard(canvas: unknown): WebGL2RenderingContext {
  const constants = new Map<string, number>(Object.entries(CONSTANTS));
  const shaders = new WeakMap<object, string>();
  const programs = new WeakMap<object, Program>();
  const found = (program: Program, kind: 'uniform' | 'in'): Declared[] =>
    kind === 'in'
      ? (program.attributes ??= declared(program.sources[0] ?? '', 'in'))
      : (program.uniforms ??= distinct(
          program.sources.flatMap((text) => declared(text, 'uniform')),
        ));
  const is = (value: unknown, name: string): boolean => value === constantOf(name, constants);
  const answers: Record<string, (...given: never[]) => unknown> = {
    getContextAttributes: () => ({ alpha: false, antialias: false }),
    // Tiled drawing on phones is the one extension that three.js would really use.
    getExtension: (name: string) => (name === 'WEBGL_multisampled_render_to_texture' ? null : {}),
    getSupportedExtensions: () => [],
    isContextLost: () => false,
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    checkFramebufferStatus: () => CONSTANTS.FRAMEBUFFER_COMPLETE,
    getError: () => 0,
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    getParameter: (name: number) => {
      if (is(name, 'VERSION')) return 'WebGL 2.0';
      if (is(name, 'SHADING_LANGUAGE_VERSION')) return 'WebGL GLSL ES 3.00';
      if (is(name, 'SCISSOR_BOX') || is(name, 'VIEWPORT')) return [0, 0, 1, 1];
      return is(name, 'MAX_COMBINED_TEXTURE_IMAGE_UNITS') || is(name, 'MAX_TEXTURE_IMAGE_UNITS')
        ? 16
        : 16384;
    },
    getShaderParameter: () => true,
    getProgramParameter: (program: object, name: number) => {
      const known = programs.get(program)!;
      if (is(name, 'ACTIVE_UNIFORMS')) return found(known, 'uniform').length;
      if (is(name, 'ACTIVE_ATTRIBUTES')) return found(known, 'in').length;
      return true;
    },
    getActiveUniform: (program: object, i: number) => found(programs.get(program)!, 'uniform')[i],
    getActiveAttrib: (program: object, i: number) => found(programs.get(program)!, 'in')[i],
    getUniformLocation: (_: object, name: string) => ({ name }),
    getAttribLocation: (program: object, name: string) => {
      // A matrix takes four places.
      let at = 0;
      for (const one of found(programs.get(program)!, 'in')) {
        if (one.name === name) return at;
        at += one.type === CONSTANTS.FLOAT_MAT4 ? 4 : 1;
      }
      return -1;
    },
    shaderSource: (shader: object, text: string) => void shaders.set(shader, text),
    createProgram: () => {
      const program = {};
      programs.set(program, { sources: [] });
      return program;
    },
    attachShader: (program: object, shader: object) =>
      void programs.get(program)!.sources.push(shaders.get(shader) ?? ''),
  };
  const cache = new Map<string, unknown>(Object.entries(answers));
  cache.set('canvas', canvas);
  return new Proxy({} as WebGL2RenderingContext, {
    get(_, name) {
      if (typeof name !== 'string') return undefined;
      let value = cache.get(name);
      if (value === undefined) {
        if (/^[A-Z]/.test(name)) value = constantOf(name, constants);
        else if (name.startsWith('create')) value = () => ({});
        else value = () => undefined;
        cache.set(name, value);
      }
      return value;
    },
  });
}

/** Paths are drawn on a small canvas. Here nobody looks at it. */
const silentBrush = new Proxy(
  {},
  {
    get: (_, name) =>
      name === 'createRadialGradient' ? () => ({ addColorStop: () => {} }) : () => undefined,
    set: () => true,
  },
);

function silentCanvas(): unknown {
  const canvas: Record<string, unknown> = {
    width: 1,
    height: 1,
    style: {},
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  const card = silentCard(canvas);
  canvas.getContext = (kind: string) => (kind === '2d' ? silentBrush : card);
  return canvas;
}

/** Puts a page around the scene that has a canvas and nothing else. Call it before loading the lab. */
export function pretendPage(): void {
  const view = silentCanvas();
  Object.assign(globalThis, {
    window: globalThis,
    devicePixelRatio: 1,
    document: {
      baseURI: 'http://localhost/',
      querySelector: () => view,
      createElement: () => silentCanvas(),
    },
  });
}
