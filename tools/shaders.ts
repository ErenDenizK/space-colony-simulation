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

const start = performance.now();
const places = readLines();
const waiting = [...chosen];
let most = 0;
let failed = 0;
let busy = 0;

/** One browser that takes programs until none is left. */
async function serve(): Promise<void> {
  // On a Mac, the browser that people use asks the real card, which refuses what software lets pass.
  const browser = await chromium.launch(
    process.platform === 'darwin'
      ? { channel: 'chrome', args: ['--ignore-gpu-blocklist'] }
      : { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  );
  const page = await browser.newPage();
  for (let link = waiting.shift(); link; link = waiting.shift()) {
    const { textures, faults, milliseconds } = await page.evaluate(compile, link);
    most = Math.max(most, textures);
    busy += milliseconds;
    if (words.length > 0)
      console.log(`${link.name}: ${textures} textures, ${Math.round(milliseconds)} ms`);
    if (faults.length === 0 && textures <= MOST_TEXTURES) continue;
    failed += 1;
    const lines = [`${link.name} fails.`];
    if (textures > MOST_TEXTURES)
      lines.push(`    It reads ${textures} textures, and ${MOST_TEXTURES} is the most.`);
    for (const { part, log } of faults)
      lines.push(explain(log, part === 'vertex' ? link.vertex : link.fragment, places));
    console.log(lines.join('\n'));
  }
  await browser.close();
}

// A browser compiles one program after another, so each core gets a browser.
const lanes = Math.min(4, availableParallelism(), chosen.length);
await Promise.all(Array.from({ length: lanes }, serve));
console.log(
  `${chosen.length - failed} of ${chosen.length} programs compile and link, with ${most} textures at most, in ${Math.round((performance.now() - start) / 1000)} s (${Math.round(busy / 1000)} s for ${lanes} browsers together).`,
);
process.exit(failed > 0 ? 1 : 0);
