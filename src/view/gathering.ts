/**
 * Lets pictures that are smaller than the canvas add up to one that fills it.
 *
 * Nobody sees how many pixels a picture has while the eye moves, as long as its edges stay clean,
 * and a picture that stands still has time to become fine. See `shaders/gather.ts` for how, and
 * `pace.ts` for how small the pictures are.
 */

import {
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type IUniform,
  type Texture,
} from 'three';

/** At least so many pictures of the same moment are worth drawing. After these, nothing gets finer. */
const REST_PICTURES = 24;
/**
 * The most that a pixel gathers, where 1 is one sample in its middle: while the picture stands still
 * but something in it may move, while it moves, and when nothing at all moves. What came before a
 * rest was cut at every step, so it counts for little then.
 */
const MEMORY = { still: 8, moving: 6, resting: 60, beforeRest: 3 };
/** How much is sharpened after the smallest pictures. Whole ones need less. */
const SHARP = { small: 0.9, whole: 0.35 };

/** The sequence of Halton: numbers between 0 and 1 that fill the gaps between those before. */
export function halton(index: number, base: number): number {
  let result = 0;
  let share = 1 / base;
  for (let i = index; i > 0; i = Math.floor(i / base)) {
    result += (i % base) * share;
    share /= base;
  }
  return result;
}

/** How many different shifts a small picture needs to see every pixel of the canvas often enough. */
export function shiftsFor(scale: number): number {
  return Math.min(32, Math.max(8, Math.ceil(8 / (scale * scale))));
}

/**
 * Those shifts, in pixels of the small picture. Their middle is that of the pixel, or the picture
 * would move a little whenever its size changes.
 */
export function shiftsAt(scale: number): [number, number][] {
  const all = Array.from({ length: shiftsFor(scale) }, (_, i) => [halton(i, 2), halton(i, 3)]);
  const mean = (axis: number): number => all.reduce((sum, at) => sum + at[axis]!, 0) / all.length;
  const middle = [mean(0), mean(1)] as const;
  return all.map(([x, y]) => [x! - middle[0], y! - middle[1]]);
}

/** Where the eye is and what it sees, without the shift of the samples. */
export interface Sight {
  /** From a direction or a place relative to the eye to the picture. */
  toClip: Matrix4;
  eye: Vector3;
}

export class Gathering {
  /** What the pass reads, beside what all passes share. */
  readonly uniforms = {
    uImage: { value: null } as IUniform<Texture | null>,
    uGathered: { value: null } as IUniform<Texture | null>,
    uBefore: { value: new Matrix4() },
    uTravelled: { value: new Vector3() },
    uShift: { value: new Vector2() },
    uMemory: { value: new Vector3() },
    uRests: { value: 0 },
  };
  readonly sharpening = {
    uImage: { value: null } as IUniform<Texture | null>,
    uSharp: { value: 0 },
  };
  private targets: [WebGLRenderTarget, WebGLRenderTarget] | null = null;
  private before: Sight | null = null;
  private shiftsOf = 0;
  private shifts: [number, number][] = [];
  private drawn = 0;
  private rested = 0;

  /** Whether another picture of the same moment would be finer. */
  get isUnfinished(): boolean {
    // Only whole rounds of shifts look at each pixel equally often. Else some would stand out.
    const round = Math.max(1, this.shifts.length);
    return this.rested < Math.ceil(REST_PICTURES / round) * round;
  }

  /** Makes room for a canvas of this size. What was gathered stays if the size does. */
  resize(width: number, height: number): void {
    const [first] = this.targets ?? [];
    if (first?.width === width && first.height === height) return;
    this.dispose();
    const make = (): WebGLRenderTarget => {
      const target = new WebGLRenderTarget(width, height, {
        type: HalfFloatType,
        depthBuffer: false,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
      });
      target.texture.name = 'gathered';
      return target;
    };
    this.targets = [make(), make()];
  }

  dispose(): void {
    for (const target of this.targets ?? []) target.dispose();
    this.targets = null;
    this.before = null;
    this.rested = 0;
  }

  /**
   * How far the samples of the next picture are shifted, in its pixels. `rests` says that nothing
   * has changed since the last one.
   */
  shift(scale: number, rests: boolean): Vector2 {
    this.rested = rests ? this.rested + 1 : 0;
    this.drawn += 1;
    if (this.shiftsOf !== scale) [this.shiftsOf, this.shifts] = [scale, shiftsAt(scale)];
    const [x, y] = this.shifts[this.drawn % this.shifts.length]!;
    return this.uniforms.uShift.value.set(x, y);
  }

  /** Gets ready to lay a picture over those before. Returns where to draw it. */
  prepare(image: Texture, sight: Sight, scale: number): WebGLRenderTarget {
    const { uniforms, sharpening } = this;
    const [from, to] = this.targets!;
    this.targets = [to, from];
    const before = this.before ?? sight;
    uniforms.uImage.value = image;
    uniforms.uGathered.value = from.texture;
    uniforms.uBefore.value.copy(before.toClip);
    uniforms.uTravelled.value.copy(sight.eye).sub(before.eye);
    uniforms.uMemory.value.set(
      MEMORY.still,
      MEMORY.moving,
      this.rested > 1 ? MEMORY.resting : MEMORY.beforeRest,
    );
    uniforms.uRests.value = this.rested > 0 ? 1 : 0;
    sharpening.uImage.value = to.texture;
    sharpening.uSharp.value =
      SHARP.whole + (SHARP.small - SHARP.whole) * Math.min(1, 2 - 2 * scale);
    this.before = { toClip: sight.toClip.clone(), eye: sight.eye.clone() };
    return to;
  }
}
