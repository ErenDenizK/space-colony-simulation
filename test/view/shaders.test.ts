import { describe, expect, it } from 'vitest';
import * as bodies from '../../src/view/shaders/bodies.ts';
import * as floor from '../../src/view/shaders/floor.ts';
import * as object from '../../src/view/shaders/object.ts';
import * as passes from '../../src/view/shaders/passes.ts';
import * as spray from '../../src/view/shaders/spray.ts';
import * as settled from '../../src/view/shaders/settled.ts';
import * as terrain from '../../src/view/shaders/terrain.ts';
import * as unseen from '../../src/view/shaders/unseen.ts';

/**
 * What every browser with WebGL 2 has to offer, and what a program can count on. Software drawing
 * in tests allows twice as much, so a program that asks for more fails only on real graphics cards.
 */
const LEAST = { textures: 16, passed: 15, vertexValues: 256, fragmentValues: 224, attributes: 16 };

type Defines = Record<string, string>;

/** Leaves only the lines that a compiler would see. Knows as much of the language as is used here. */
function preprocessed(source: string, given: Defines): string {
  const defines: Defines = { ...given };
  const value = (word: string): string => {
    const next = defines[word];
    return next === undefined ? (/^\d+$/.test(word) ? word : '0') : value(next);
  };
  const holds = (condition: string): boolean =>
    condition.split('||').some((some) =>
      some.split('&&').every((part) => {
        const known = /^\s*(!?)\s*defined\s*\(?\s*(\w+)\s*\)?\s*$/.exec(part);
        if (known) return known[2]! in defines === (known[1] === '');
        const same = /^\s*(\w+)\s*(==|!=|>|<)\s*(\w+)\s*$/.exec(part);
        if (!same) throw new Error(`Cannot read the condition "${part}".`);
        const [a, b] = [Number(value(same[1]!)), Number(value(same[3]!))];
        return { '==': a === b, '!=': a !== b, '>': a > b, '<': a < b }[same[2]!]!;
      }),
    );
  const levels: { on: boolean; done: boolean }[] = [];
  const out: string[] = [];
  for (const line of source.replace(/\/\*[\s\S]*?\*\//g, '').split('\n')) {
    const word = /^\s*#\s*(\w+)\s*(.*?)\s*(?:\/\/.*)?$/.exec(line);
    const on = levels.every((level) => level.on);
    const top = levels.at(-1);
    if (!word) {
      if (on) out.push(line.replace(/\/\/.*/, ''));
    } else if (word[1] === 'define') {
      const [name, ...rest] = word[2]!.split(/\s+/);
      if (on) defines[name!] = rest.join(' ');
    } else if (/^if/.test(word[1]!)) {
      const named = word[2]! in defines;
      const is = word[1] === 'ifdef' ? named : word[1] === 'ifndef' ? !named : holds(word[2]!);
      levels.push({ on: is, done: is });
    } else if (word[1] === 'elif') {
      top!.on = !top!.done && holds(word[2]!);
      top!.done ||= top!.on;
    } else if (word[1] === 'else') top!.on = !top!.done;
    else if (word[1] === 'endif') levels.pop();
    else throw new Error(`Cannot read the line "${line}".`);
  }
  expect(levels).toHaveLength(0);
  const names = Object.keys(defines).filter((name) => /^\d+$/.test(value(name)));
  return names.reduce(
    (text, name) => text.replaceAll(new RegExp(`\\b${name}\\b`, 'g'), value(name)),
    out.join('\n'),
  );
}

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
const LANGUAGE = new Set(
  `if for while return switch layout float int uint bool vec2 vec3 vec4 ivec2 ivec3 ivec4 uvec2 uvec3
  uvec4 bvec2 bvec3 bvec4 mat2 mat3 mat4 abs acos all any asin atan ceil clamp cos cosh cross dFdx dFdy
  degrees determinant distance dot equal exp exp2 faceforward floatBitsToInt floatBitsToUint floor fract
  fwidth greaterThan greaterThanEqual intBitsToFloat inverse inversesqrt isinf isnan length lessThan
  lessThanEqual log log2 matrixCompMult max min mix mod modf normalize not notEqual outerProduct pow
  radians reflect refract round roundEven sign sin sinh smoothstep sqrt step tan tanh texelFetch texture
  textureGrad textureLod textureLodOffset textureOffset textureProj textureSize transpose trunc
  uintBitsToFloat`.split(/\s+/),
);

/** Functions that are called before a line defines them. A merge can lose one that another file calls. */
function undefinedCalls(source: string): string[] {
  const known = new Set(LANGUAGE);
  const lost = new Set<string>();
  for (const [, type, name, open] of source.matchAll(/(?:\b(\w+)\s+)?\b([A-Za-z_]\w*)\s*([({])/g)) {
    if (type === 'struct') known.add(name!);
    else if (open !== '(') continue;
    else if (type !== undefined && !['return', 'else', 'in'].includes(type)) known.add(name!);
    else if (!known.has(name!)) lost.add(name!);
  }
  return [...lost];
}

const sum = (list: { size: number }[]): number => list.reduce((total, { size }) => total + size, 0);

/** Every way in which a program is built: each switch that it asks for, on and off. */
function variants(source: string): Defines[] {
  const asks = (word: string): boolean => new RegExp(`#.*\\b${word}\\b`).test(source);
  const shapes: Defines[] = [{}];
  if (asks('BAR')) shapes.push({ BAR: 'NEAR' }, { BAR: 'FAR' });
  if (asks('FILM')) shapes.push({ FILM: '1' });
  if (asks('SEA')) shapes.push({ SEA: '1' });
  if (asks('FINE')) shapes.push({ FINE: '1' }, { FINE: '1', SEA: '1' });
  for (const layer of ['WAYS', 'SWEPT', 'THAWED', 'PAD'])
    if (asks(layer)) shapes.push({ [layer]: '1' }, { [layer]: '1', CLEARS: '1' });
  return asks('HOSTED') ? shapes.flatMap((shape) => [shape, { ...shape, HOSTED: '1' }]) : shapes;
}

const programs = [bodies, floor, object, passes, settled, spray, terrain, unseen].flatMap((file) =>
  Object.entries(file).filter(
    (entry): entry is [string, string] =>
      typeof entry[1] === 'string' && entry[1].includes('void main'),
  ),
);

describe('programs for the graphics card', () => {
  it('are all looked at', () => {
    expect(programs.length).toBeGreaterThan(12);
    const known = new Set(
      'BAR FILM HOSTED SEA NEAR FAR FINE WAYS SWEPT THAWED PAD CLEARS SOILED defined'.split(' '),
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
      expect(undefinedCalls(text), `functions of ${what}`).toEqual([]);
      const names = [...text.matchAll(/^\s*uniform\b.*?(\w+)(?:\[\w+\])?;/gm)].map(
        ([, one]) => one,
      );
      expect(names, `uniforms of ${what}`).toEqual([...new Set(names)]);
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

  it('notices a call of a function that is not there', () => {
    const helper = 'float half_(float a) { return a / 2.0; }';
    const main = 'void main() { float b = half_(max(1.0, 2.0)); }';
    expect(undefinedCalls(`${helper}\n${main}`)).toEqual([]);
    expect(undefinedCalls(`${main}\n${helper}`)).toEqual(['half_']);
  });

  it('draws every body in the sky with one texture', () => {
    const uniforms = declared(preprocessed(bodies.BODY_FRAGMENT, {}), 'uniform');
    expect(uniforms.map(({ type }) => type)).toEqual(['sampler3D']);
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
});
