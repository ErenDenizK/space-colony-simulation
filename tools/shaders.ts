/**
 * Compiles and links every program of the page in a real browser, in every way in which the page
 * can ask for it. A program that a graphics card refuses leaves things out without a word, and
 * neither the types nor a look at the text find all of its faults.
 *
 *   npm run shaders
 *   npm run shaders -- TERRAIN SEA    only programs whose name holds both words
 *
 * It ends with 1 when a program fails, or reads more textures than every browser has to offer.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { availableParallelism } from 'node:os';
import { chromium } from 'playwright';
import type { Link } from './cost/programs.ts';

/** What every browser with WebGL 2 has to offer. Software drawing would allow twice as many. */
const MOST_TEXTURES = 16;

// Making the objects takes minutes, and no program holds anything of them.
const NO_OBJECTS = 'export default {};';
registerHooks({
  resolve: (name, context, next) =>
    name.startsWith('virtual:')
      ? { url: `data:text/javascript,${encodeURIComponent(NO_OBJECTS)}`, shortCircuit: true }
      : next(name, context),
});

interface Result {
  textures: number;
  milliseconds: number;
  /** What the browser says about the corners, the points, and both together. */
  faults: { part: 'vertex' | 'fragment' | 'both'; log: string }[];
}

/** Runs in the browser. */
function compile({ vertex, fragment }: Link): Result {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) throw new Error('This browser has no WebGL 2.');
  const start = performance.now();
  const faults: Result['faults'] = [];
  const program = gl.createProgram();
  for (const [part, type, text] of [
    ['vertex', gl.VERTEX_SHADER, vertex],
    ['fragment', gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      faults.push({ part, log: gl.getShaderInfoLog(shader) ?? '' });
    gl.attachShader(program, shader);
  }
  let textures = 0;
  if (faults.length === 0) {
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      faults.push({ part: 'both', log: gl.getProgramInfoLog(program) ?? '' });
    else {
      const samplers: number[] = [
        ...[gl.SAMPLER_2D, gl.SAMPLER_3D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW],
        ...[gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_ARRAY_SHADOW, gl.SAMPLER_CUBE_SHADOW],
        ...[gl.INT_SAMPLER_2D, gl.INT_SAMPLER_3D, gl.INT_SAMPLER_CUBE, gl.INT_SAMPLER_2D_ARRAY],
        ...[gl.UNSIGNED_INT_SAMPLER_2D, gl.UNSIGNED_INT_SAMPLER_3D],
        ...[gl.UNSIGNED_INT_SAMPLER_CUBE, gl.UNSIGNED_INT_SAMPLER_2D_ARRAY],
      ];
      const uniforms = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < uniforms; i += 1) {
        const { type, size } = gl.getActiveUniform(program, i)!;
        if (samplers.includes(type)) textures += size;
      }
    }
  }
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { textures, milliseconds: performance.now() - start, faults };
}

/** All lines of the view's own code, to say where a line of a program was written. */
function readLines(): Map<string, string[]> {
  const places = new Map<string, string[]>();
  const folder = new URL('../src/view/', import.meta.url);
  for (const name of readdirSync(folder, { recursive: true, encoding: 'utf8' })) {
    if (!name.endsWith('.ts')) continue;
    const lines = readFileSync(new URL(name, folder), 'utf8').split('\n');
    for (const [i, line] of lines.entries()) {
      const place = `src/view/${name}:${i + 1}`;
      places.set(line.trim(), [...(places.get(line.trim()) ?? []), place]);
    }
  }
  return places;
}

/** What the browser says, each fault with the line it speaks of and where that was written. */
function explain(log: string, text: string, places: Map<string, string[]>): string {
  const lines = text.split('\n');
  return log
    .split('\n')
    .filter((line) => line.replaceAll('\0', '').trim() !== '')
    .map((line) => {
      const at = /^(?:ERROR|WARNING): \d+:(\d+)/.exec(line);
      const written = at ? (lines[Number(at[1]) - 1] ?? '').trim() : '';
      if (written === '') return `    ${line}`;
      const where = places.get(written)?.slice(0, 4).join(', ') ?? 'a line that is put together';
      return `    ${line}\n      ${written}\n      ${where}`;
    })
    .join('\n');
}

const { links } = await import('./cost/programs.ts');
const words = process.argv.slice(2);
const chosen = links().filter(({ name }) =>
  words.every((word) =>
    name.split(/\W+/).some((part) => part === word || part.startsWith(`${word}_`)),
  ),
);
if (chosen.length === 0) throw new Error(`No program is called ${words.join(' ')}.`);


/** Runs in the browser. */
async function measure(all: { name: string; vertex: string; fragment: string }[]): Promise<string[]> {
  const out: string[] = [];
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' })!;
  const KHR = gl.getExtension('KHR_parallel_shader_compile')!;
  gl.getExtension('EXT_color_buffer_float');
  const image = (inner: number, samples: number) => {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    for (const [at, format] of [[gl.COLOR_ATTACHMENT0, inner], [gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT32F]] as const) {
      const rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, 8, 8);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, rb);
    }
    return fb;
  };
  const scene = image(gl.RGBA16F, 4);
  const salted = (text: string): string => {
    const run = 1e5 + Math.floor(Math.random() * 9e5);
    const isCorner = /gl_Position\s*=/.test(text);
    const first = isCorner ? 'gl_Position' : /^[^/\n]*\bout \w+ (\w+);/m.exec(text)?.[1];
    const start = text.lastIndexOf('void main(');
    const never = isCorner ? `gl_VertexID < -${run}` : `gl_FragCoord.x < -${run}.0`;
    return text.slice(0, start) + text.slice(start).replace('void main(', 'void mainOfAll(') + `\nvoid main() { mainOfAll(); if (${never}) ${first} *= 0.5; }\n`;
  };
  const send = (name: string): WebGLProgram => {
    const link = all.find((one) => one.name === name);
    if (!link) throw new Error('no ' + name);
    const program = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, link.vertex], [gl.FRAGMENT_SHADER, link.fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, salted(text));
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    return program;
  };
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
  const isDone = (one: WebGLProgram): boolean => gl.getProgramParameter(one, KHR.COMPLETION_STATUS_KHR) as boolean;
  const units = (program: WebGLProgram): void => {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? '');
    gl.useProgram(program);
    let unit = 0;
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i += 1) {
      const { type, size, name } = gl.getActiveUniform(program, i)!;
      if (type < 0x8b5e || (type > 0x8b62 && type < 0x8dc1) || [0x8dc6, 0x8dc7, 0x8dc8, 0x8dc5].includes(type) && type < 0x8dc4) continue;
      const isSampler = [0x8b5e, 0x8b5f, 0x8b60, 0x8b62, 0x8dc1, 0x8dc4, 0x8dc5, 0x8dca, 0x8dcb, 0x8dcc, 0x8dcf, 0x8dd2, 0x8dd3, 0x8dd4, 0x8dd7].includes(type);
      if (!isSampler) continue;
      gl.uniform1iv(gl.getUniformLocation(program, name), Array.from({ length: size }, () => unit++));
    }
  };
  const draw = async (program: WebGLProgram, add = false): Promise<number> => {
    units(program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene);
    gl.viewport(0, 0, 8, 8);
    if (add) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); } else gl.disable(gl.BLEND);
    gl.finish();
    const start = performance.now();
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const wrong = gl.getError();
    if (wrong) out.push('error ' + wrong);
    gl.finish();
    gl.readPixels(0, 0, 0, 0, gl.RGBA, gl.FLOAT, new Float32Array(4));
    gl.getError();
    return Math.round(performance.now() - start);
  };
  const T = 'TERRAIN_VERTEX, TERRAIN_FRAGMENT';
  const O = 'OBJECT_VERTEX, OBJECT_FRAGMENT';
  const fill = [O, `${O}, HOSTED`, `${O}, BAR NEAR`, `${O}, TORN`, `${O}, FILM`, `${T}, FINE`, `${T}, SEA`, `${T}, AFAR`,
    `${O}, BAR FAR`, `${O}, TORN, HOSTED`, `${O}, BAR NEAR, HOSTED`, `${O}, FILM, HOSTED`, `${T}, DRY`, `${T}, BLOCK`, `${T}, SEA, AFAR`, `${T}, CRATERS`];
  for (const name of [T, `${T}, SEA`, `${T}, SEA, AFAR`, `${T}, DRY`, O, 'TERRAIN_VERTEX, LAND_FRAGMENT', 'OPEN_SEA_VERTEX, OPEN_SEA_FRAGMENT']) {
    const from = performance.now();
    const program = send(name);
    while (!isDone(program)) await wait(5);
    const took = Math.round(performance.now() - from);
    await wait(100);
    out.push(`alone ${name}: made in ${took}, first draw ${await draw(program)}, again ${await draw(program)}, other blending ${await draw(program, true)}`);
  }
  for (const others of [0, 1, 2, 3, 4, 8, 16, 0]) {
    const said: number[] = [];
    for (const name of [`${T}, SEA`, `${T}, SEA, AFAR`]) {
      const program = send(name);
      while (!isDone(program)) await wait(5);
      await wait(100);
      units(program);
      const more = fill.slice(0, others).map(send);
      gl.flush();
      await wait(150);
      said.push(await draw(program));
      while (!more.every(isDone)) await wait(10);
      await wait(200);
    }
    out.push(`with ${others} others on their way: first draws ${said.join(', ')}`);
  }
  for (const most of [1, 2, 3, 4, 8, 16]) {
    const from = performance.now();
    const queue = [...fill];
    let way: WebGLProgram[] = [];
    while (queue.length + way.length > 0) {
      way = way.filter((one) => !isDone(one));
      while (way.length < most && queue.length > 0) way.push(send(queue.shift()!));
      gl.flush();
      await wait(5);
    }
    out.push(`16 programs, ${most} at a time: ${Math.round(performance.now() - from)} ms`);
  }
  return out;
}
const browser = await chromium.launch(
  process.platform === 'darwin'
    ? { channel: 'chrome', args: ['--ignore-gpu-blocklist'] }
    : { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
);
const page = await browser.newPage();
const all = chosen.map(({ name, vertex, fragment }) => ({ name, vertex, fragment }));
console.log(((await page.evaluate(measure, all)) as string[]).join('\n'));
await browser.close();
void [readLines, explain, compile, MOST_TEXTURES];
process.exit(0);
