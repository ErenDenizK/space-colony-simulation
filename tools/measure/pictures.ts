/**
 * Times the pictures of one view, whole and with one part left out at a time.
 *
 * A card does many things at once, so nobody can ask it how long one of them takes. What a picture
 * gains without a part comes closest. The pictures with and without each part alternate, so whatever
 * else the machine does slows all of them alike.
 */

import type { Camera, InstancedMesh, Object3D, WebGLRenderer, WebGLRenderTarget } from 'three';
import type { Share } from '../cost/shares.ts';

export interface Timed {
  part: string;
  /** Middle of all pictures, in milliseconds: the work of the processor and of the card. */
  picture: number;
  /** The slowest of twenty pictures. */
  slow: number;
  /** Until the page has said all that it wants, which is before the card has drawn it. */
  processor: number;
  triangles: number;
  calls: number;
}

export interface Measured {
  /** The whole picture first, then those without a part. */
  timed: Timed[];
  /** What the last whole picture drew. */
  shares: Share[];
  error?: string;
}

/** The page of `lab.html`. Versions before `goOn` can only set a moment. */
interface Lab {
  renderer?: WebGLRenderer;
  prepare(shot: unknown): Promise<unknown>;
  shoot(shot: unknown): unknown;
  goOn?(seconds: number): void;
}

/** Runs in the page, so it can use nothing from this file. */
export async function timePictures({
  shot,
  pictures,
}: {
  shot: Record<string, unknown>;
  pictures: number;
}): Promise<Measured> {
  const { lab } = window as never as { lab: Lab };
  await lab.prepare(shot);
  lab.shoot(shot);
  const { renderer } = lab;
  const gl = document.querySelector('canvas')!.getContext('webgl2')!;
  const start = Number(shot.seconds ?? 20);
  let drawn = 0;
  const pixel = new Uint8Array(4);
  const draw = (): Omit<Timed, 'part' | 'slow'> => {
    drawn += 1;
    const before = performance.now();
    if (lab.goOn) lab.goOn(1 / 60);
    else lab.shoot({ ...shot, seconds: start + drawn / 60 });
    const said = performance.now();
    // Only reading a picture back makes sure that it is finished.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    const { triangles = 0, calls = 0 } = renderer?.info.render ?? {};
    return {
      picture: performance.now() - before,
      processor: said - before,
      triangles,
      calls,
    };
  };

  const isGround = ({ name }: Object3D): boolean => /ground$/.test(name);
  const isObject = (thing: Object3D): boolean => (thing as InstancedMesh).isInstancedMesh;
  const nothing = (): boolean => false;
  /** What to hide in the scene, which steps to leave out, and with how many samples to draw. */
  const parts: Record<
    string,
    { hides?: (thing: Object3D) => boolean; skips?: string[]; samples?: number }
  > = {
    'the whole picture': {},
    ...(renderer &&
      lab.goOn && {
        'without the ground': { hides: isGround },
        'without objects': { hides: isObject },
        'without both': { hides: (thing) => isGround(thing) || isObject(thing) },
        // All corners are worked out, and no pixel is painted.
        'scene without pixels': {},
        'two samples for each pixel': { samples: 2 },
        'one sample for each pixel': { samples: 0 },
        'without the air': { skips: ['air'] },
        'without the lens': { skips: ['lens'] },
        'without the glow': { skips: ['glow'] },
        'without new shadows': { skips: ['shadow', 'lamp'] },
      }),
  };
  let part = 'the whole picture';
  const render = renderer?.render;
  let scene: WebGLRenderTarget | null = null;
  if (renderer && render)
    renderer.render = (things: Object3D, camera: Camera): void => {
      const target = renderer.getRenderTarget();
      const pass = target?.texture.name ?? 'screen';
      const { hides = nothing, skips = [] } = parts[part]!;
      if (skips.includes(pass)) return;
      if (pass !== 'scene') {
        render.call(renderer, things, camera);
        return;
      }
      scene = target;
      const hidden: Object3D[] = [];
      things.traverseVisible((thing) => {
        if (hides(thing)) hidden.push(thing);
      });
      for (const thing of hidden) thing.visible = false;
      const isBare = part === 'scene without pixels';
      const box = gl.getParameter(gl.SCISSOR_BOX) as Int32Array;
      if (isBare) {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, 0, 1, 1);
      }
      render.call(renderer, things, camera);
      if (isBare) {
        gl.disable(gl.SCISSOR_TEST);
        gl.scissor(box[0]!, box[1]!, box[2]!, box[3]!);
      }
      for (const thing of hidden) thing.visible = true;
    };
  /** Gives the image of the scene another number of samples. Returns the old one. */
  const sample = (count: number): number => {
    const image = scene as WebGLRenderTarget | null;
    if (!image) return count;
    const before = image.samples;
    image.dispose();
    image.samples = count;
    return before;
  };

  for (let i = 0; i < 10; i += 1) draw();
  const names = Object.keys(parts);
  const found = new Map(names.map((name) => [name, [] as Omit<Timed, 'part' | 'slow'>[]]));
  // Blocks of a few pictures each: the first one after a change still waits for the one before.
  const BLOCK = 4;
  for (let round = 0; round * (BLOCK - 1) < pictures; round += 1)
    for (const name of names) {
      part = name;
      const wanted = parts[name]!.samples;
      const samples = wanted === undefined ? null : sample(wanted);
      for (let i = 0; i < BLOCK; i += 1) {
        const one = draw();
        if (i > 0) found.get(name)!.push(one);
      }
      if (samples !== null) sample(samples);
      await new Promise((done) => setTimeout(done, 0));
    }
  if (renderer && render) renderer.render = render;

  let shares: Share[] = [];
  if (renderer && lab.goOn) {
    // The page has its own copy of the scene, so the count has to come from there.
    const { watch } = (await import(
      `${location.origin}/tools/cost/count.ts`
    )) as typeof import('../cost/count.ts');
    const watched = watch(renderer);
    lab.goOn(1 / 60);
    shares = watched.take();
    watched.stop();
  }
  const at = (values: number[], share: number): number =>
    values.sort((a, b) => a - b)[Math.floor(values.length * share)] ?? 0;
  const timed = [...found].map(([name, all]): Timed => {
    const middle = (key: keyof (typeof all)[number]): number =>
      at(
        all.map((one) => one[key]),
        0.5,
      );
    return {
      part: name,
      picture: middle('picture'),
      slow: at(
        all.map((one) => one.picture),
        0.95,
      ),
      processor: middle('processor'),
      triangles: middle('triangles'),
      calls: middle('calls'),
    };
  });
  return { timed, shares };
}
