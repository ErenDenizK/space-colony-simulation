import { readdirSync, readFileSync } from 'node:fs';
import type { WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { GroundPages } from '../../src/view/ground-pages.ts';
import * as bodies from '../../src/view/shaders/bodies.ts';
import { TERRAIN_FRAGMENT } from '../../src/view/shaders/terrain.ts';
import { filled, links, PROGRAMS, variantsOf } from '../../tools/cost/programs.ts';
import { preprocessed } from '../../tools/cost/shader-text.ts';

/**
 * What every browser with WebGL 2 has to offer, and what a program can count on. Software drawing
 * in tests allows twice as much, so a program that asks for more fails only on real graphics cards.
 */
const LEAST = { textures: 16, passed: 15, vertexValues: 256, fragmentValues: 224, attributes: 16 };

/** All declarations of a kind, with how many places of four values each of them takes. */
function declared(
  source: string,
  kind: 'uniform' | 'in' | 'out',
): { type: string; size: number }[] {
  const line = new RegExp(
    `^\\s*(?:layout\\([^)]*\\)\\s*)?(?:flat\\s+)?${kind}\\s+(?:highp\\s+)?(\\w+)\\s+\\w+(?:\\[(\\w+)\\])?;`,
    'gm',
  );
  return [...source.matchAll(line)].map(([, type, count]) => {
    const length = count === undefined ? 1 : Number(count);
    if (Number.isNaN(length)) throw new Error(`Cannot read the length "${count}".`);
    const rows = /^mat(\d)/.exec(type!);
    return { type: type!, size: length * (rows ? Number(rows[1]) : 1) };
  });
}

/** Brackets that stay open, or the first one that closes nothing. Merges leave them behind. */
function unclosed(source: string): string {
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  let open = '';
  for (const [one] of source.matchAll(/[()[\]{}]/g)) {
    const opened = pairs[one];
    if (opened === undefined) open += one;
    else if (open.endsWith(opened)) open = open.slice(0, -1);
    else return one;
  }
  return open;
}

/** What the language itself offers, as far as it is used here. */
const BUILT_IN = new Set(
  `if for while switch return float int uint bool vec2 vec3 vec4 ivec2 ivec3 ivec4 mat2 mat3 mat4 mat4x3
  abs acos all any asin atan ceil clamp cos cross dFdx dFdy degrees distance dot equal exp exp2
  faceforward floor fract fwidth greaterThan inverse inversesqrt isinf isnan length lessThan log
  log2 max min mix mod normalize not pow radians reflect refract round sign sin smoothstep sqrt
  step tan tanh texelFetch texture textureGrad textureLod textureSize transpose uvec2 uvec3 uvec4
  layout`.split(/\s+/),
);

/** Functions that are called above the line that defines them, or that nobody defines. */
function unknownCalls(source: string): string[] {
  const known = new Set(BUILT_IN);
  for (const [, name] of source.matchAll(/\bstruct\s+(\w+)/g)) known.add(name!);
  const unknown = new Set<string>();
  // A function has its type in front of it, and a call never has.
  for (const [, type, name] of source.matchAll(/(?:\b([A-Za-z_]\w*)\s+)?\b([A-Za-z_]\w*)\s*\(/g))
    if (type !== undefined && !['return', 'else', 'in', 'out'].includes(type)) known.add(name!);
    else if (!known.has(name!)) unknown.add(name!);
  return [...unknown];
}

/** Functions that stand there twice for the same types of values. Merges leave them behind as well. */
function repeated(source: string): string[] {
  const seen = new Set<string>();
  return [...source.matchAll(/^\s*\w+\s+(\w+)\s*\(([^)]*)\)\s*\{/gm)]
    .map(([, name, values]) => {
      const types = values!.split(',').map((value) => value.trim().split(/\s+/).slice(0, -1));
      return `${name}(${types.map((words) => words.at(-1) ?? '').join(', ')})`;
    })
    .filter((one) => seen.has(one) || !seen.add(one));
}

/** Structures and constants with the same name. Two files that share one program bring them along. */
function sameNames(source: string): string[] {
  // Inside of a function, a constant stands further in.
  const names = [...source.matchAll(/^(?:struct|const\s+(?:highp\s+)?\w+)\s+(\w+)/gm)];
  return names.map(([, name]) => name!).filter((name, i, all) => all.indexOf(name) !== i);
}

const sum = (list: { size: number }[]): number => list.reduce((total, { size }) => total + size, 0);

const programs = [...PROGRAMS];

describe('programs for the graphics card', () => {
  it('are all looked at', () => {
    expect(programs.length).toBeGreaterThan(12);
    const known = new Set(
      'BAR FILM TORN HOSTED CLOUD_DECK SEA DRY DEEP NEAR FAR FINE WAYS SWEPT THAWED PAD HEAPED EVER CLEARS SOILED BOWL CONTACT PRESSED VISITED CLOSE WORN SILL LIMITS INDOORS WEAR SPARED PAGE LAID BLOCK CRATERS VENTS CUT_AT AFAR ALL_AFAR WETTED BARED METHANE MILD defined'.split(
        ' ',
      ),
    );
    for (const [name, source] of programs)
      for (const [, condition] of source.matchAll(/^\s*#\s*(?:if|ifdef|ifndef|elif)\s+(.*)$/gm))
        for (const [word] of condition!.matchAll(/\b[A-Za-z_]\w*/g))
          expect(known, `${name} has a switch that this test does not try`).toContain(word);
  });

  it('are on the list, whichever file they come from', () => {
    const folder = new URL('../../src/view/', import.meta.url);
    const files = readdirSync(folder, { recursive: true, encoding: 'utf8' });
    const written = files
      .filter((name) => /shaders(?:\/[\w-]+)?\.ts$/.test(name))
      .flatMap((name) => [
        ...readFileSync(new URL(name, folder), 'utf8').matchAll(
          /^export const (\w+) = \/\* glsl \*\/ `$([\s\S]*?)^`/gm,
        ),
      ])
      .filter(([, , text]) => text!.includes('void main'))
      .map(([, name]) => name!);
    expect(written.length).toBeGreaterThan(20);
    expect(written.filter((name) => !PROGRAMS.has(name))).toEqual([]);
    const linked = links().map(({ name }) => name);
    for (const name of PROGRAMS.keys())
      expect(
        linked.some((one) => one.includes(name)),
        `${name} is linked nowhere`,
      ).toBe(true);
  });

  it('are looked at in each way in which pages of the land are drawn', () => {
    const shared = { uPageTable: {}, uPageColor: {}, uPageShape: {} } as never;
    const gl = { getParameter: () => 1 };
    const renderer = { getContext: () => gl } as unknown as WebGLRenderer;
    const { materials } = new GroundPages(renderer, shared, 1);
    const linked = links().map(({ name }) => name);
    for (const { defines, fragmentShader } of Object.values(materials)) {
      const words = Object.keys(defines as object);
      const tried = variantsOf(fragmentShader).map((one) => Object.keys(one).join());
      expect(tried).toContain(words.join());
      expect(linked).toContain(['PAGE_VERTEX', 'TERRAIN_FRAGMENT', ...words].join(', '));
    }
  });

  it.each(programs)('%s asks for no more than every browser offers', (name, source) => {
    for (const defines of variantsOf(source)) {
      const text = preprocessed(filled(source), defines);
      const uniforms = declared(text, 'uniform');
      const isTexture = ({ type }: { type: string }): boolean => type.includes('sampler');
      const isVertex = name.includes('VERTEX');
      const what = `${name} ${JSON.stringify(defines)}`;
      expect(unclosed(text), `brackets of ${what}`).toBe('');
      expect(unknownCalls(text), `functions of ${what}`).toEqual([]);
      expect(repeated(text), `functions of ${what}`).toEqual([]);
      expect(sameNames(text), `structures and constants of ${what}`).toEqual([]);
      const names = [...text.matchAll(/^\s*uniform\b.*?(\w+)(?:\[\w+\])?;/gm)].map(
        ([, one]) => one,
      );
      expect(names, `uniforms of ${what}`).toEqual([...new Set(names)]);
      const read = [...text.replaceAll(/\/\/.*|\/\*[^]*?\*\//g, '').matchAll(/\bu[A-Z]\w*/g)];
      const missing = new Set(read.map(([one]) => one).filter((one) => !names.includes(one)));
      expect([...missing], `uniforms that ${what} lacks`).toEqual([]);
      expect(sum(uniforms.filter(isTexture)), `textures of ${what}`).toBeLessThanOrEqual(
        LEAST.textures,
      );
      expect(
        sum(uniforms.filter((one) => !isTexture(one))),
        `values of ${what}`,
      ).toBeLessThanOrEqual(isVertex ? LEAST.vertexValues : LEAST.fragmentValues);
      const enters = sum(declared(text, 'in'));
      expect(enters, `inputs of ${what}`).toBeLessThanOrEqual(
        isVertex ? LEAST.attributes : LEAST.passed,
      );
      if (isVertex)
        expect(sum(declared(text, 'out')), `outputs of ${what}`).toBeLessThanOrEqual(LEAST.passed);
    }
  });

  it('hold the water of the sea once, because a card pays for every line at every pixel', () => {
    const shores = variantsOf(TERRAIN_FRAGMENT).filter((one) => 'SEA' in one && !('PAGE' in one));
    expect(shores.length).toBeGreaterThan(20);
    for (const defines of shores) {
      const text = preprocessed(filled(TERRAIN_FRAGMENT), defines);
      const main = text.slice(text.indexOf('void main()'));
      expect(main.match(/\bwaterAt\(/g), JSON.stringify(defines)).toHaveLength(1);
      // Open water still leaves out the light on the land below it.
      const land = main.indexOf('if (!isOpen) {');
      expect(land).toBeGreaterThan(0);
      expect(main.indexOf('answered(')).toBeGreaterThan(land);
    }
  });

  it('hold the light on the ground and on water once', () => {
    const grounds = variantsOf(TERRAIN_FRAGMENT).filter((one) => !('PAGE' in one));
    for (const defines of grounds) {
      const text = preprocessed(filled(TERRAIN_FRAGMENT), defines);
      const main = text.slice(text.indexOf('void main()'));
      expect(main.match(/\blightAt\(/g), JSON.stringify(defines)).toHaveLength(1);
      expect(main).not.toMatch(/\blightIn\(/);
    }
  });

  it.each(programs)('%s never raises a number below 0 to a power', (_, source) => {
    // The cosine of two directions can come out a little above 1, and some cards then draw a hole.
    // A phase comes from `fract`, which stays below 1.
    for (const [call] of source.matchAll(/pow\(1\.0 - (?!phase\b).*/g)) expect(call).toBe('');
  });

  it.each(programs)('%s never takes a root of what is left between two squares', (_, source) => {
    // Where both are the same, a card that multiplies and subtracts in one step can end below 0. The
    // software that draws in tests does not, so nobody sees it before it stands on a real card.
    for (const [call] of source.matchAll(/sqrt\((?!max\()[^()]*?([\w.]+) \* \1 - .*/g))
      expect(call).toBe('');
  });

  it.each(programs)('%s never takes a root of what a cosine leaves below 0', (_, source) => {
    for (const { 1: name, index } of source.matchAll(/sqrt\(1\.0 - (\w+) \* \1\)/g)) {
      const before = source.slice(0, index);
      const made = before.slice(before.lastIndexOf(`float ${name} = `)).split('\n')[0]!;
      if (made.includes('dot(')) expect(made).toMatch(/= clamp\(/);
    }
  });

  it('draws every body in the sky with one texture', () => {
    const uniforms = declared(preprocessed(bodies.BODY_FRAGMENT, {}), 'uniform');
    expect(uniforms.map(({ type }) => type)).toEqual(['sampler3D']);
  });

  it('finds a function that a merge has taken away', () => {
    const source = 'float a(vec2 p) { return dot(p, p); }\nvoid main() { float b = a(c(1.0)); }';
    expect(unknownCalls(source)).toEqual(['c']);
  });

  it('finds a function that a merge has brought twice', () => {
    const source = 'float a(vec2 p) {\n}\nfloat a(vec3 p) {\n}\nvec2 a(in vec2 q) {\n}\n';
    expect(repeated(source)).toEqual(['a(vec2)']);
  });

  it('finds two structures of one name', () => {
    const source = 'struct Plate {\n  float edge;\n};\nconst float SIZE = 1.0;\nstruct Plate {\n};';
    expect(sameNames(source)).toEqual(['Plate']);
  });

  it('counts what a program would lack on a real graphics card', () => {
    const many = Array.from({ length: 17 }, (_, i) => `uniform sampler2D u${i};`).join('\n');
    expect(sum(declared(preprocessed(many, {}), 'uniform'))).toBe(17);
    const hidden = `#ifdef HOSTED\nuniform sampler2D a;\n#else\nuniform vec4 b[8];\n#endif`;
    expect(declared(preprocessed(hidden, { HOSTED: '1' }), 'uniform')).toEqual([
      { type: 'sampler2D', size: 1 },
    ]);
    expect(sum(declared(preprocessed(hidden, {}), 'uniform'))).toBe(8);
  });

  it('ask for nothing that nobody sets', () => {
    // A uniform without a value is 0, and the picture is only a little plain.
    const folder = new URL('../../src/view/', import.meta.url);
    const code = readdirSync(folder, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && !file.includes('shaders'))
      .map((file) => readFileSync(new URL(file, folder), 'utf8'))
      .join('\n');
    const words = new Set(code.match(/\bu[A-Z]\w*/g));
    const asked = [...PROGRAMS].flatMap(([, source]) =>
      [...source.matchAll(/^\s*uniform\b.*?(u[A-Z]\w*)(?:\[\w+\])?;/gm)].map(([, one]) => one!),
    );
    expect(asked.length).toBeGreaterThan(100);
    expect([...new Set(asked)].filter((name) => !words.has(name))).toEqual([]);
  });
});
