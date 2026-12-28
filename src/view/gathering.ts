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
  Vector4,
  WebGLRenderTarget,
  type IUniform,
  type Texture,
} from 'three';
import { MOST_PEOPLE } from './shaders/gather.ts';

/** At least so many pictures of the same moment are worth drawing. After these, nothing gets finer. */
const REST_PICTURES = 24;
/**
 * The most that a pixel gathers, where 1 is one sample in its middle: while the picture stands still
 * but something in it may move, while it moves, and when nothing at all moves. What came before a
 * rest was cut at every step, so it counts for little then.
 */
const MEMORY = { still: 12, moving: 6, resting: 60, beforeRest: 3 };
/**
 * The eye moves if a direction shifts by more than this share of the picture from one to the next, or
 * the eye itself by so many meters. Less than that is rounding.
 */
const MOVES = { share: 2e-5, meters: 2e-4 };
/** How much is sharpened after the smallest pictures. Whole ones need less, and single ones the least. */
const SHARP = { small: 0.5, whole: 0.35, alone: 0.15 };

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

/** Somebody who may walk through the picture. Their number stays the same from one to the next. */
export interface Passerby {
  figure: number;
  x: number;
  y: number;
  z: number;
  /** Height, compared with somebody grown-up. */
  scale: number;
}
/** Half the height and half the width of somebody in a suit who takes a step, in meters. */
const HALF = { height: 1, width: 0.6 };
/** Shares of the picture. Nobody walks farther from one to the next, so they have come from a door. */
const LEAP = 0.05;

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
    uAlone: { value: 0 },
    uPeople: { value: 0 },
    uPerson: { value: Array.from({ length: MOST_PEOPLE }, () => new Vector4()) },
    uPersonFrom: { value: Array.from({ length: MOST_PEOPLE }, () => new Vector3()) },
  };
  readonly sharpening = {
    uImage: { value: null } as IUniform<Texture | null>,
    uSharp: { value: 0 },
  };
  private targets: [WebGLRenderTarget, WebGLRenderTarget] | null = null;
  private before: Sight | null = null;
  private shiftsOf = 0;
  private shifts: [number, number][] = [];
  /** Everybody outside, for the next picture. */
  people: readonly Passerby[] = [];
  /** Where the last picture had them, by figure. */
  private seen = new Map<number, Vector2>();
  private drawn = 0;
  private rested = 0;
  /** Whether the pictures have clean edges of their own. */
  private readonly isClean: boolean;

  constructor(isClean: boolean) {
    this.isClean = isClean;
  }

  /** Whether another picture of the same moment would be finer. */
  get isUnfinished(): boolean {
    // Only whole rounds of shifts look at each pixel equally often. Else some would stand out.
    const round = Math.max(1, this.shifts.length);
    return this.rested < Math.ceil(REST_PICTURES / round) * round;
  }

  /** Whether the eye was on its way in the last picture. */
  get eyeMoves(): boolean {
    return this.uniforms.uAlone.value > 0;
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
    this.seen.clear();
    this.rested = 0;
  }

  /**
   * How far the samples of the next picture are shifted, in its pixels. `rests` says that nothing
   * has changed since the last one. While the eye moves, each picture stands for itself.
   */
  shift(scale: number, rests: boolean, sight: Sight): Vector2 {
    const moves = !rests && this.before !== null && hasMoved(this.before, sight);
    this.uniforms.uAlone.value = moves ? (this.isClean ? 1 : 2) : 0;
    this.rested = rests ? this.rested + 1 : 0;
    if (moves) return this.uniforms.uShift.value.set(0, 0);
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
    this.follow(sight);
    sharpening.uImage.value = to.texture;
    const gathers = SHARP.whole + (SHARP.small - SHARP.whole) * Math.min(1, 2 - 2 * scale);
    sharpening.uSharp.value = this.eyeMoves ? SHARP.alone : gathers;
    this.before = { toClip: sight.toClip.clone(), eye: sight.eye.clone() };
    return to;
  }

  /** Finds everybody in the picture, and where the last one had them. */
  private follow({ toClip, eye }: Sight): void {
    const { uPeople, uPerson, uPersonFrom } = this.uniforms;
    const seen = new Map<number, Vector2>();
    const found = [];
    for (const { figure, x, y, z, scale } of this.people) {
      const middle = AT.set(x - eye.x, y - eye.y + HALF.height * scale, z - eye.z, 1);
      const away = middle.applyMatrix4(toClip).w;
      if (away <= 0) continue;
      const at = new Vector2(middle.x / away, middle.y / away).multiplyScalar(0.5).addScalar(0.5);
      if (Math.max(Math.abs(at.x - 0.5), Math.abs(at.y - 0.5)) > 0.6) continue;
      seen.set(figure, at);
      found.push({ at, away, scale, before: this.seen.get(figure) });
    }
    found.sort((a, b) => a.away - b.away);
    const { elements } = toClip;
    // How much of the picture one meter takes at a distance of one meter, along both sides.
    const across = 0.5 * Math.hypot(elements[0]!, elements[4]!, elements[8]!);
    const up = 0.5 * Math.hypot(elements[1]!, elements[5]!, elements[9]!);
    uPeople.value = Math.min(MOST_PEOPLE, found.length);
    for (const [i, { at, away, scale, before }] of found.slice(0, MOST_PEOPLE).entries()) {
      const size = scale / away;
      uPerson.value[i]!.set(at.x, at.y, HALF.width * across * size, HALF.height * up * size);
      const isHere = before !== undefined && before.distanceTo(at) < LEAP;
      const from = isHere ? before : at;
      uPersonFrom.value[i]!.set(from.x - at.x, from.y - at.y, away);
    }
    this.seen = seen;
  }
}

function hasMoved(before: Sight, now: Sight): boolean {
  if (before.eye.distanceTo(now.eye) > MOVES.meters) return true;
  const { elements } = before.toClip;
  // The third row is the depth, which says how near and far things may be and not where they are.
  return now.toClip.elements.some(
    (value, i) => i % 4 !== 2 && Math.abs(value - elements[i]!) > MOVES.share,
  );
}

const AT = new Vector4();
