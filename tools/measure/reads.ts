/**
 * Counts how often each pixel of a picture reads from a texture, step by step.
 *
 * Reading is most of the work of the larger shaders, and unlike time its number is the same on
 * every machine. Each shader is changed before it is compiled: it adds up its reads, and shows them
 * instead of a color while its step is counted. Reads that end up behind something are left out,
 * because the cards of most laptops do not make them either.
 */

import type { Camera, Object3D, WebGLRenderer, WebGLRenderTarget } from 'three';

/** Mean numbers for each pixel of the picture. A step at half the size counts a quarter as much. */
export interface Reads {
  pass: string;
  flat: number;
  /** Three-dimensional noise, which costs a card more than a flat image does. */
  solid: number;
  shadow: number;
  /** All reads of the one pixel in a hundred that reads most, at the size of that step. */
  most: number;
}

interface Counting {
  countReads?: (scale: number) => void;
}

/** Runs in the page before anything else in it. */
export function teachToCount(): void {
  const card = WebGL2RenderingContext.prototype;
  const { shaderSource, linkProgram } = card;
  const programs = new Map<WebGLProgram, WebGL2RenderingContext>();
  const changed = (source: string): string => {
    const text = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');
    const out = /layout\(location = 0\) out (?:highp )?vec4 (\w+);/.exec(text)?.[1];
    if (!out) return source;
    const kinds = new Map(
      [...text.matchAll(/\bsampler(\w+)\s+(\w+)\s*[;,)]/g)].map(([, kind, name]) => [
        name!,
        kind === '3D' ? 'y' : kind === '2DShadow' ? 'z' : 'x',
      ]),
    );
    const call = /\b(?:texture|textureLod|textureGrad|texelFetch)\s*\(\s*(\w+)/g;
    const counted = (part: string): string => {
      let result = '';
      let from = 0;
      call.lastIndex = 0;
      for (let found = call.exec(part); found; found = call.exec(part)) {
        const start = found.index;
        const open = part.indexOf('(', start);
        let depth = 1;
        let end = open + 1;
        for (; depth > 0; end += 1) depth += part[end] === '(' ? 1 : part[end] === ')' ? -1 : 0;
        // What is read can depend on another read.
        const inner = counted(part.slice(open + 1, end - 1));
        result += `${part.slice(from, start)}(reads_.${kinds.get(found[1]!) ?? 'x'} += 1.0, `;
        result += `${part.slice(start, open + 1)}${inner}))`;
        from = end;
        call.lastIndex = end;
      }
      return result + part.slice(from);
    };
    const precisions = [...text.matchAll(/^\s*precision [^;]*;/gm)].at(-1)!;
    const head = precisions.index + precisions[0].length;
    const body = counted(text.slice(head)).replace(
      /void main\(\s*(?:void)?\s*\)/,
      'void shaded_()',
    );
    return `${text.slice(0, head)}
uniform highp float uCounting_;
highp vec3 reads_ = vec3(0.0);
${body}
void main() {
  shaded_();
  if (uCounting_ > 0.0) ${out} = vec4(reads_ * uCounting_, 1.0);
}
`;
  };
  card.shaderSource = function (shader, source) {
    shaderSource.call(this, shader, changed(source));
  };
  card.linkProgram = function (program) {
    linkProgram.call(this, program);
    programs.set(program, this);
  };
  (window as Counting).countReads = (scale) => {
    for (const [program, gl] of programs) {
      if (!gl.isProgram(program)) continue;
      const current = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null;
      gl.useProgram(program);
      gl.uniform1f(gl.getUniformLocation(program, 'uCounting_'), scale);
      gl.useProgram(current);
    }
  };
}

/** Runs in the page. Draws a view once for each of its steps, and counts that one. */
export async function readsOf(shot: Record<string, unknown>): Promise<Reads[]> {
  const { lab, countReads } = window as never as Required<Counting> & {
    lab: {
      renderer: WebGLRenderer;
      prepare(r: unknown): Promise<unknown>;
      shoot(r: unknown): unknown;
    };
  };
  await lab.prepare(shot);
  lab.shoot(shot);
  const { renderer } = lab;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const { render } = renderer;
  const nameOf = (target: WebGLRenderTarget | null): string =>
    target ? target.texture.name || 'other' : 'screen';
  const names = new Set<string>();
  renderer.render = (scene: Object3D, camera: Camera): void => {
    names.add(nameOf(renderer.getRenderTarget()));
    render.call(renderer, scene, camera);
  };
  lab.shoot(shot);
  const whole = gl.drawingBufferWidth * gl.drawingBufferHeight;
  /** Half floats are stored as whole numbers: a sign, five bits of exponent, and ten of the rest. */
  const unpacked = (half: number): number => {
    const power = (half >> 10) & 31;
    const rest = half & 1023;
    return power === 0 ? rest * 2 ** -24 : (1 + rest / 1024) * 2 ** (power - 15);
  };
  const found: Reads[] = [];
  for (const pass of names) {
    if (pass === 'shadow' || pass === 'lamp') continue;
    const sums = [0, 0, 0];
    let all: number[] = [];
    const seen = new Set<unknown>();
    renderer.render = (scene: Object3D, camera: Camera): void => {
      const target = renderer.getRenderTarget();
      // Signs and wires come on top of a finished image, and hardly read anything.
      if (nameOf(target) !== pass || seen.has(target)) {
        render.call(renderer, scene, camera);
        return;
      }
      seen.add(target);
      countReads(target ? 1 : 1 / 255);
      render.call(renderer, scene, camera);
      countReads(0);
      const [width, height] = target
        ? [target.width, target.height]
        : [gl.drawingBufferWidth, gl.drawingBufferHeight];
      const data = new (target ? Uint16Array : Uint8Array)(width * height * 4);
      if (target) renderer.readRenderTargetPixels(target, 0, 0, width, height, data);
      else gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      const mine: number[] = [];
      for (let i = 0; i < data.length; i += 4) {
        let sum = 0;
        for (let k = 0; k < 3; k += 1) {
          const value = target ? unpacked(data[i + k]!) : data[i + k]!;
          sums[k]! += value;
          sum += value;
        }
        mine.push(sum);
      }
      if (mine.length > all.length) all = mine;
    };
    lab.shoot(shot);
    all.sort((a, b) => a - b);
    const [flat, solid, shadow] = sums.map((sum) => sum / whole) as [number, number, number];
    found.push({ pass, flat, solid, shadow, most: all[Math.floor(all.length * 0.99)] ?? 0 });
  }
  renderer.render = render;
  return found;
}
