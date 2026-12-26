import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GROUND_OVER, groundFragment } from '../../src/view/eyes/ground-shaders.ts';
import {
  HEAT_FRAGMENT,
  warmObjectFragment,
  warmTerrainFragment,
  warmVertex,
} from '../../src/view/eyes/shaders.ts';
import * as bodies from '../../src/view/shaders/bodies.ts';
import * as cloudShade from '../../src/view/shaders/cloud-shade.ts';
import * as floor from '../../src/view/shaders/floor.ts';
import * as land from '../../src/view/shaders/land.ts';
import * as gather from '../../src/view/shaders/gather.ts';
import * as mirroredSky from '../../src/view/shaders/mirrored-sky.ts';
import * as object from '../../src/view/shaders/object.ts';
import * as openSea from '../../src/view/shaders/open-sea.ts';
import * as pages from '../../src/view/shaders/pages.ts';
import * as passes from '../../src/view/shaders/passes.ts';
import * as spray from '../../src/view/shaders/spray.ts';
import * as rimSpray from '../../src/view/shaders/rim-spray.ts';
import * as settled from '../../src/view/shaders/settled.ts';
import * as terrain from '../../src/view/shaders/terrain.ts';
import * as unseen from '../../src/view/shaders/unseen.ts';
import { preprocessed, type Defines } from '../../tools/cost/shader-text.ts';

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

/** Every way in which a program is built: each switch that it asks for, on and off. */
function variants(source: string): Defines[] {
  const asks = (word: string): boolean => new RegExp(`#.*\\b${word}\\b`).test(source);
  const shapes: Defines[] = [{}];
  if (asks('BAR')) shapes.push({ BAR: 'NEAR' }, { BAR: 'FAR' });
  if (asks('FILM')) shapes.push({ FILM: '1' });
  if (asks('CLOUD_DECK')) shapes.push({ CLOUD_DECK: '1' });
  if (asks('TORN')) shapes.push({ TORN: '1' });
  if (asks('SEA')) shapes.push({ SEA: '1' });
  if (asks('DRY')) shapes.push({ DRY: '1' });
  if (asks('DEEP')) shapes.push({ DEEP: '1' });
  if (asks('FINE')) shapes.push({ FINE: '1' }, { FINE: '1', SEA: '1' });
  if (asks('BLOCK')) shapes.push({ BLOCK: '1' });
  // Whoever reads pages is never drawn into one, and neither is what an eye sees.
  if (asks('PAGE') && !source.includes('uPageTable') && !eyes.some(([, eye]) => eye === source))
    shapes.push({ PAGE: '1' }, { PAGE: '1', SEA: '1' });
  for (const layer of ['WAYS', 'SWEPT', 'THAWED', 'PAD', 'HEAPED', 'BOWL', 'CONTACT', 'SILL'])
    if (asks(layer)) shapes.push({ [layer]: '1' }, { [layer]: '1', CLEARS: '1' });
  if (asks('CONTACT'))
    shapes.push(...['PRESSED', 'VISITED', 'CLOSE'].map((one) => ({ CONTACT: '1', [one]: '1' })));
  if (asks('CLOSE')) shapes.push({ CONTACT: '1', CLOSE: '1', CLEARS: '1' });
  if (asks('BOWL')) shapes.push({ BOWL: '1', WORN: '1' });
  if (asks('SILL')) shapes.push({ SILL: '1', LIMITS: '1' });
  if (asks('INDOORS')) shapes.push({ CONTACT: '1', INDOORS: '1' });
  if (asks('EVER')) shapes.push({ SWEPT: '1', CLEARS: '1', EVER: '1' });
  // What a planet has is built in for all of its ground.
  const planets = asks('CRATERS') ? [{}, { CRATERS: '1', VENTS: '1' }] : [{}];
  const hosts = asks('HOSTED') ? [{}, { HOSTED: '1' }] : [{}];
  return shapes.flatMap((shape) =>
    planets.flatMap((planet) => hosts.map((host) => ({ ...shape, ...planet, ...host }))),
  );
}

/** The eyes borrow the programs of the ground and of things, and give them another end. */
const eyes: [string, string][] = [
  ['HEAT_FRAGMENT', HEAT_FRAGMENT],
  ['warmTerrainFragment', warmTerrainFragment()],
  ['warmObjectFragment', warmObjectFragment()],
  ['warmVertex of OBJECT_VERTEX', warmVertex(object.OBJECT_VERTEX)],
  ['groundFragment', groundFragment()],
  ['GROUND_OVER', GROUND_OVER],
];

const programs = [
  bodies,
  cloudShade,
  floor,
  gather,
  land,
  mirroredSky,
  object,
  openSea,
  pages,
  passes,
  rimSpray,
  settled,
  spray,
  terrain,
  unseen,
]
  .flatMap((file) =>
    Object.entries(file).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === 'string' && entry[1].includes('void main'),
    ),
  )
  .concat(eyes);

describe('programs for the graphics card', () => {
  it('are all looked at', () => {
    expect(programs.length).toBeGreaterThan(12);
    const known = new Set(
      'BAR FILM TORN HOSTED CLOUD_DECK SEA DRY DEEP NEAR FAR FINE WAYS SWEPT THAWED PAD HEAPED EVER CLEARS SOILED BOWL CONTACT PRESSED VISITED CLOSE WORN SILL LIMITS INDOORS PAGE BLOCK CRATERS VENTS defined'.split(
        ' ',
      ),
    );
    for (const [name, source] of programs)
      for (const [, condition] of source.matchAll(/^\s*#\s*(?:if|ifdef|ifndef|elif)\s+(.*)$/gm))
        for (const [word] of condition!.matchAll(/\b[A-Za-z_]\w*/g))
          expect(known, `${name} has a switch that this test does not try`).toContain(word);
  });

  it.each(programs)('%s asks for no more than every browser offers', (name, source) => {
    for (const defines of variants(source)) {
      const text = preprocessed(source.replaceAll(/__\w+__/g, '8'), defines);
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

  it.each(programs)('%s never raises a number below 0 to a power', (_, source) => {
    // The cosine of two directions can come out a little above 1, and some cards then draw a hole.
    // A phase comes from `fract`, which stays below 1.
    for (const [call] of source.matchAll(/pow\(1\.0 - (?!phase\b).*/g)) expect(call).toBe('');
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
    const folder = resolve(import.meta.dirname, '../../src/view');
    const code = readdirSync(folder, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && !file.startsWith('shaders'))
      .map((file) => readFileSync(resolve(folder, file), 'utf8'))
      .join('\n');
    const words = new Set(code.match(/\bu[A-Z]\w*/g));
    const asked = programs.flatMap(([, source]) =>
      [...source.matchAll(/^\s*uniform\b.*?(u[A-Z]\w*)(?:\[\w+\])?;/gm)].map(([, one]) => one!),
    );
    expect(asked.length).toBeGreaterThan(100);
    expect([...new Set(asked)].filter((name) => !words.has(name))).toEqual([]);
  });
});
