/**
 * Runs functions of a shader as they stand in its text, for tests without a graphics card.
 *
 * A copy of a formula in TypeScript proves nothing about the shader once somebody has changed only one of
 * the two. This turns single functions into JavaScript: numbers, vectors, structs, loops, and
 * whole numbers of 32 bits. It knows no textures, and it throws at whatever else it does not know.
 */

type Vector = number[];
type Value = number | boolean | Vector | { [field: string]: Value };
type Run = (...values: Value[]) => Value;

interface Typed {
  type: string;
  js: string;
}

const SWIZZLES = ['xyzw', 'rgba', 'stpq'];
const WHOLE = /^(u?int|[iu]vec\d)$/;
const UNSIGNED = /^(uint|uvec\d)$/;
const sizeOf = (type: string): number => Number(/vec(\d)$/.exec(type)?.[1] ?? 1);
const scalarOf = (type: string): string =>
  type.startsWith('uvec') ? 'uint' : type.startsWith('ivec') ? 'int' : 'float';
const vectorOf = (scalar: string, size: number): string =>
  size === 1 ? scalar : `${{ float: '', int: 'i', uint: 'u', bool: 'b' }[scalar]}vec${size}`;

/** What the language itself offers. Each works on numbers, and vectors take part by part. */
const PARTS: Record<string, (...n: number[]) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  exp: Math.exp,
  sqrt: Math.sqrt,
  inversesqrt: (x) => 1 / Math.sqrt(x),
  abs: Math.abs,
  sign: Math.sign,
  floor: Math.floor,
  fract: (x) => x - Math.floor(x),
  pow: Math.pow,
  min: Math.min,
  max: Math.max,
  mod: (x, y) => x - y * Math.floor(x / y),
  mix: (a, b, t) => a + (b - a) * t,
  step: (edge, x) => (x < edge ? 0 : 1),
  clamp: (x, a, b) => Math.min(Math.max(x, a), b),
  smoothstep: (a, b, x) => {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
  },
};
const part = (value: Value, i: number): number =>
  Array.isArray(value) ? value[i]! : (value as number);
const each = (size: number, of: (i: number) => number): number | Vector =>
  size === 1 ? of(0) : Array.from({ length: size }, (_, i) => of(i));
const dot = (a: Value, b: Value): number =>
  (a as Vector).reduce((sum, value, i) => sum + value * part(b, i), 0);
const HELP = { PARTS, part, each, dot };

class Reader {
  private readonly tokens: string[];
  private at = 0;
  private readonly types: Map<string, string>;
  private readonly structs: Map<string, [name: string, type: string][]>;
  private readonly scopes: Map<string, string>[];

  constructor(
    source: string,
    types: Map<string, string>,
    structs: Map<string, [name: string, type: string][]>,
    known: Map<string, string>,
  ) {
    this.types = types;
    this.structs = structs;
    this.tokens =
      source.match(
        /\d+\.\d*(?:e[-+]?\d+)?|\.\d+|\d+e[-+]?\d+|\d+u?|\w+|[-+*/^|&]=|\+\+|--|<<|>>|<=|>=|==|!=|&&|\|\||[^\s\w]/g,
      ) ?? [];
    this.scopes = [known];
  }

  private peek(ahead = 0): string {
    return this.tokens[this.at + ahead] ?? '';
  }
  private next(): string {
    return this.tokens[this.at++] ?? '';
  }
  private take(token: string): void {
    const found = this.next();
    if (found !== token) throw new Error(`Expected "${token}" and found "${found}".`);
  }
  private skip(token: string): boolean {
    if (this.peek() !== token) return false;
    this.at += 1;
    return true;
  }
  private typeOf(name: string): string {
    for (let i = this.scopes.length - 1; i >= 0; i -= 1) {
      const type = this.scopes[i]!.get(name);
      if (type) return type;
    }
    throw new Error(`Nothing here is called "${name}".`);
  }
  private isType(token: string): boolean {
    return /^(void|bool|float|u?int|[iub]?vec[234])$/.test(token) || this.structs.has(token);
  }

  /** A function, as a line of JavaScript. */
  readFunction(): string {
    this.next();
    const name = this.next();
    this.take('(');
    const names: string[] = [];
    this.scopes.push(new Map());
    while (!this.skip(')')) {
      const way = /^(in|out|inout)$/.test(this.peek()) ? this.next() : 'in';
      while (/^(highp|mediump|lowp)$/.test(this.peek())) this.next();
      const type = this.next();
      if (way !== 'in' && !this.structs.has(type)) throw new Error(`${way} ${type} is not known.`);
      names.push(this.next());
      this.scopes.at(-1)!.set(names.at(-1)!, type);
      this.skip(',');
    }
    const body = this.block();
    this.scopes.pop();
    return `function ${name}(${names.map((one) => `$${one}`).join(', ')}) ${body}`;
  }

  private block(): string {
    this.take('{');
    this.scopes.push(new Map());
    let js = '{';
    while (!this.skip('}')) js += this.statement();
    this.scopes.pop();
    return `${js}}`;
  }

  private statement(): string {
    const token = this.peek();
    if (token === '{') return this.block();
    if (token === 'if') {
      this.next();
      this.take('(');
      const { js } = this.expression();
      this.take(')');
      const then = this.statement();
      return `if (${js}) {${then}}${this.skip('else') ? ` else {${this.statement()}}` : ''}`;
    }
    if (token === 'for') {
      this.next();
      this.take('(');
      this.scopes.push(new Map());
      const first = this.statement();
      const { js } = this.expression();
      this.take(';');
      const step = this.change();
      this.take(')');
      const body = this.statement();
      this.scopes.pop();
      return `for (${first} ${js}; ${step}) {${body}}`;
    }
    if (token === 'return') {
      this.next();
      const js = this.peek() === ';' ? '' : this.expression().js;
      this.take(';');
      return `return ${js};`;
    }
    if (token === 'continue' || token === 'break') {
      this.next();
      this.take(';');
      return `${token};`;
    }
    while (/^(const|highp|mediump|lowp)$/.test(this.peek())) this.next();
    if (this.isType(this.peek()) && this.peek(1) !== '(') {
      const type = this.next();
      const all: string[] = [];
      do {
        const name = this.next();
        const js = this.skip('=') ? this.copied(this.expression()) : 'undefined';
        this.scopes.at(-1)!.set(name, type);
        all.push(`$${name} = ${js}`);
      } while (this.skip(','));
      this.take(';');
      return `let ${all.join(', ')};`;
    }
    const js = this.change();
    this.take(';');
    return `${js};`;
  }

  /** A struct is a value here and would be shared there. */
  private copied({ type, js }: Typed): string {
    return this.structs.has(type) ? `({ ...${js} })` : js;
  }

  /** `a = b`, `a += b`, `i++`, or a call for what it does. */
  private change(): string {
    if (this.peek(1) === '(') return this.expression().js;
    const path: string[] = [this.next()];
    let type = this.typeOf(path[0]!);
    let js = `$${path[0]!}`;
    let parts: number[] | null = null;
    while (this.skip('.')) {
      const field = this.next();
      const inner = this.structs.get(type)?.find(([name]) => name === field);
      if (inner) {
        js += `.${field}`;
        type = inner[1];
      } else {
        parts = this.swizzle(field);
        type = vectorOf(scalarOf(type), parts.length);
      }
    }
    const operator = this.next();
    if (operator === '++' || operator === '--') return `${js}${operator}`;
    const right = this.expression();
    const whole = parts === null ? js : `[${parts.map((i) => `${js}[${i}]`).join(', ')}]`;
    const here = { type, js: parts?.length === 1 ? `${js}[${parts[0]}]` : whole };
    const value =
      operator === '=' ? this.copied(right) : this.operation(operator[0]!, here, right).js;
    if (parts === null) return `${js} = ${value}`;
    if (parts.length === 1) return `${js}[${parts[0]}] = ${value}`;
    return `{ const all = ${value}; ${parts.map((i, k) => `${js}[${i}] = all[${k}];`).join(' ')} }`;
  }

  private swizzle(field: string): number[] {
    const set = SWIZZLES.find((letters) => [...field].every((one) => letters.includes(one)));
    if (!set) throw new Error(`".${field}" is not known.`);
    return [...field].map((one) => set.indexOf(one));
  }

  private expression(): Typed {
    const test = this.binary(0);
    if (!this.skip('?')) return test;
    const yes = this.expression();
    this.take(':');
    const no = this.expression();
    return { type: yes.type, js: `(${test.js} ? ${yes.js} : ${no.js})` };
  }

  private static readonly ORDER = [
    ['||'],
    ['&&'],
    ['|'],
    ['^'],
    ['&'],
    ['==', '!='],
    ['<', '>', '<=', '>='],
    ['<<', '>>'],
    ['+', '-'],
    ['*', '/', '%'],
  ];

  private binary(level: number): Typed {
    const signs = Reader.ORDER[level];
    if (!signs) return this.unary();
    let left = this.binary(level + 1);
    while (signs.includes(this.peek())) {
      const sign = this.next();
      left = this.operation(sign, left, this.binary(level + 1));
    }
    return left;
  }

  private operation(sign: string, left: Typed, right: Typed): Typed {
    if (['||', '&&'].includes(sign))
      return { type: 'bool', js: `(${left.js} ${sign} ${right.js})` };
    if (['==', '!=', '<', '>', '<=', '>='].includes(sign)) {
      if (sizeOf(left.type) > 1 || sizeOf(right.type) > 1) {
        if (sign !== '==') throw new Error('Vectors only know ==.');
        const same = `HELP.each(${sizeOf(left.type)}, (i) => HELP.part(${left.js}, i) === HELP.part(${right.js}, i))`;
        return { type: 'bool', js: `${same}.every(Boolean)` };
      }
      return { type: 'bool', js: `(${left.js} ${sign} ${right.js})` };
    }
    const size = Math.max(sizeOf(left.type), sizeOf(right.type));
    const scalar = scalarOf(sizeOf(left.type) > 1 ? left.type : `${left.type}`);
    const whole = WHOLE.test(left.type);
    if (whole !== WHOLE.test(right.type) && !['<<', '>>'].includes(sign))
      throw new Error(`${left.type} ${sign} ${right.type} does not exist.`);
    const type = vectorOf(sizeOf(left.type) > 1 ? scalar : whole ? left.type : 'float', size);
    const of = (one: Typed): string => (size === 1 ? one.js : `HELP.part(${one.js}, i)`);
    const [a, b] = [of(left), of(right)];
    const ends = UNSIGNED.test(left.type) ? '>>> 0' : '| 0';
    let js = `${a} ${sign} ${b}`;
    if (whole)
      js =
        sign === '*'
          ? `(Math.imul(${a}, ${b}) ${ends})`
          : sign === '>>' && UNSIGNED.test(left.type)
            ? `(${a} >>> ${b})`
            : `((${js}) ${ends})`;
    return { type, js: size === 1 ? `(${js})` : `HELP.each(${size}, (i) => ${js})` };
  }

  private unary(): Typed {
    if (this.skip('-')) {
      const one = this.unary();
      const size = sizeOf(one.type);
      return {
        type: one.type,
        js: size === 1 ? `(-${one.js})` : `HELP.each(${size}, (i) => -HELP.part(${one.js}, i))`,
      };
    }
    if (this.skip('!')) return { type: 'bool', js: `(!${this.unary().js})` };
    return this.member();
  }

  private member(): Typed {
    let one = this.primary();
    while (this.skip('.')) {
      const field = this.next();
      const inner = this.structs.get(one.type)?.find(([name]) => name === field);
      if (inner) {
        one = { type: inner[1], js: `${one.js}.${field}` };
        continue;
      }
      const parts = this.swizzle(field);
      const type = vectorOf(scalarOf(one.type), parts.length);
      one =
        parts.length === 1
          ? { type, js: `${one.js}[${parts[0]}]` }
          : { type, js: `((v) => [${parts.map((i) => `v[${i}]`).join(', ')}])(${one.js})` };
    }
    return one;
  }

  private primary(): Typed {
    if (this.skip('(')) {
      const { type, js } = this.expression();
      this.take(')');
      return { type, js: `(${js})` };
    }
    const token = this.next();
    if (/^(\d*\.|\d+e)/.test(token)) return { type: 'float', js: String(Number(token)) };
    if (/^\d+u$/.test(token)) return { type: 'uint', js: token.slice(0, -1) };
    if (/^\d+$/.test(token)) return { type: 'int', js: token };
    if (this.peek() !== '(') return { type: this.typeOf(token), js: `$${token}` };
    this.take('(');
    const given: Typed[] = [];
    while (!this.skip(')')) {
      given.push(this.expression());
      this.skip(',');
    }
    return this.call(token, given);
  }

  private call(name: string, given: Typed[]): Typed {
    const all = given.map(({ js }) => js).join(', ');
    if (this.types.has(name)) return { type: this.types.get(name)!, js: `${name}(${all})` };
    const fields = this.structs.get(name);
    if (fields)
      return {
        type: name,
        js: `({ ${fields.map(([field], i) => `${field}: ${given[i]!.js}`).join(', ')} })`,
      };
    const [first] = given as [Typed];
    if (this.isType(name)) {
      const [scalar, size] = [/vec/.test(name) ? scalarOf(name) : name, sizeOf(name)];
      const turned = (js: string): string =>
        scalar === 'float' ? js : `(Math.trunc(${js}) ${scalar === 'uint' ? '>>> 0' : '| 0'})`;
      if (size === 1) return { type: name, js: `(${turned(`HELP.part(${first.js}, 0)`)})` };
      if (given.length === 1 && sizeOf(first.type) === 1)
        return { type: name, js: `Array(${size}).fill(${turned(first.js)})` };
      return { type: name, js: `[${all}].flat().slice(0, ${size}).map((n) => ${turned('n')})` };
    }
    if (name === 'dot') return { type: 'float', js: `HELP.dot(${all})` };
    if (name === 'length')
      return { type: 'float', js: `((v) => Math.sqrt(HELP.dot(v, v)))(${all})` };
    if (name === 'normalize')
      return {
        type: first.type,
        js: `((v) => v.map((n) => n / Math.sqrt(HELP.dot(v, v))))(${all})`,
      };
    if (!PARTS[name]) throw new Error(`"${name}" is not known here.`);
    const size = Math.max(...given.map(({ type }) => sizeOf(type)));
    const type = given.find((one) => sizeOf(one.type) === size)!.type;
    const parts = given.map(({ js }) => (size === 1 ? js : `HELP.part(${js}, i)`)).join(', ');
    const js = `HELP.PARTS.${name}(${parts})`;
    return { type, js: size === 1 ? js : `HELP.each(${size}, (i) => ${js})` };
  }
}

/**
 * Functions of a shader by their names, ready to be called, with vectors as lists. Name every
 * function that they call as well. `given` holds the uniforms and constants that they read, each with
 * its type: `{ uSheet: ['vec2', [0, 1]] }`.
 */
export function shaderFunctions(
  source: string,
  names: readonly string[],
  given: Record<string, [type: string, value: Value]> = {},
): Record<string, Run> {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const structs = new Map<string, [string, string][]>();
  for (const [, name, body] of text.matchAll(/struct\s+(\w+)\s*\{([^}]*)\}/g))
    structs.set(
      name!,
      [...body!.matchAll(/(\w+)\s+(\w+)\s*;/g)].map(([, type, field]) => [field!, type!]),
    );
  const types = new Map<string, string>();
  const bodies = names.map((name) => {
    const found = new RegExp(`^(?:highp\\s+)?(\\w+)\\s+${name}\\s*\\([^)]*\\)\\s*\\{`, 'm').exec(
      text,
    );
    if (!found) throw new Error(`The shader has no function ${name}.`);
    types.set(name, found[1]!);
    let open = 1;
    let end = found.index + found[0].length;
    for (; open > 0; end += 1) open += text[end] === '{' ? 1 : text[end] === '}' ? -1 : 0;
    return text.slice(found.index, end).replace(/^highp\s+/, '');
  });
  const known = new Map(Object.entries(given).map(([name, [type]]) => [name, type]));
  const lines = bodies.map((body) => new Reader(body, types, structs, known).readFunction());
  const globals = Object.keys(given).map((name) => `const $${name} = given.${name}[1];`);
  const all = `${globals.join('\n')}\n${lines.join('\n')}\nreturn { ${names.join(', ')} };`;
  return new Function('HELP', 'given', all)(HELP, given) as Record<string, Run>;
}
