import { Vector3 } from 'three';
import type { Footing } from '../../contract';
import { lerp, roundedRectangle, smoothstep } from '../../kit/shapes';
import type { Spot } from '../../kit/soft-parts';

/**
 * A crate with a throat: the lid is propped up as a canopy, and one dark spine runs from its lip
 * over the roof and down to the clamp ring, where the way leads below. Sizes in meters.
 */
export const CRATE = { width: 2.4, height: 2.62, front: 1.05, back: -1.05, radius: 0.32 };
export const WALL = 0.13;
export const FLAP_LENGTH = CRATE.height / 2 - 0.02;
/** The canopy leans up, so that its lamp looks at the door and the spine keeps one line. */
export const LID_TILT = 0.17;
export const DOOR = { x: -0.16, z: 0.48, width: 1.02, height: 1.91 };
/** Straps, hoops, and spine shoes share two lines along the crate. */
export const HOOPS = [-0.62, 0.42] as const;
/** Between the crate and its skin stays a gap a thumb wide, where the light of the chamber shows. */
export const JOINT = 0.085;
const NECK_WIDTH = 1.72;
const NECK_HEIGHT = 2.24;

export class AirlockForm {
  readonly isBuried: boolean;
  /** Underside of the crate. In loose ground it sits a hand deep. */
  readonly base: number;
  readonly floor: number;
  readonly deck: number;
  readonly top: number;
  readonly doorMiddle: number;
  readonly eye: number;
  /** Where the spine ends: on a collar around the skin, or on the clamp ring itself. */
  readonly foot: number;
  readonly ring: { z: number; bottom: number; top: number; width: number; radius: number };

  constructor(readonly footing: Footing) {
    this.isBuried = footing !== 'deck';
    this.base = this.isBuried ? -0.06 : 0.26;
    this.floor = this.base + WALL + 0.05;
    this.deck = this.floor - 0.015;
    this.top = this.base + CRATE.height;
    this.doorMiddle = this.floor + 0.1 + DOOR.height / 2;
    this.eye = this.floor + 1.5;
    // Into the ground, the way goes down behind the second door. On a deck it stays level.
    const bottom = this.isBuried ? this.base - 0.42 : this.base + 0.09;
    this.foot = this.isBuried ? -1.62 : -1.86;
    this.ring = {
      z: this.isBuried ? -2.05 : -1.86,
      bottom,
      top: bottom + NECK_HEIGHT,
      width: NECK_WIDTH,
      radius: 0.5,
    };
  }

  get middle(): number {
    return this.base + CRATE.height / 2;
  }

  /** A place on the skin of the throat: `u` runs around it from below, `v` from crate to ring. */
  neck(u: number, v: number): Spot {
    const ease = smoothstep(-0.12, 1, v);
    const z = lerp(CRATE.back - JOINT, this.ring.z, v);
    const width = lerp(CRATE.width - 0.12, this.ring.width, ease);
    const top = lerp(this.top - 0.05, this.ring.top, ease);
    const bottom = lerp(this.base + 0.06, this.ring.bottom, ease);
    const radius = lerp(CRATE.radius - 0.05, this.ring.radius, ease);
    const outline = roundedRectangle(width, top - bottom, radius, 16);
    const { x, y, nx, ny } = alongOutline(outline, u);
    return {
      point: new Vector3(x, (top + bottom) / 2 + y, z),
      normal: new Vector3(nx, ny, 0).normalize(),
    };
  }

  /** A place on the crate's bent sheet, `lift` meters above it. `u` runs around it from below. */
  shellAt(u: number, z: number, lift: number): Spot {
    const { width, height, radius } = CRATE;
    const { x, y, nx, ny } = alongOutline(roundedRectangle(width, height, radius, 20), u);
    const normal = new Vector3(nx, ny, 0).normalize();
    return { point: new Vector3(x, this.middle + y, z).addScaledVector(normal, lift), normal };
  }

  /** How far around the crate a height on its right side lies, as a share for `shellAt`. */
  shareAt(y: number): number {
    const { width, height, radius } = CRATE;
    const corner = (Math.PI / 2) * radius;
    const around = (width + height - radius * 4) * 2 + corner * 4;
    return (width / 2 - radius + corner + (y - this.base - radius)) / around;
  }

  /** How far along the throat a place is: 0 at the crate, 1 at the ring. */
  along(z: number): number {
    return (z - CRATE.back + JOINT) / (this.ring.z - CRATE.back + JOINT);
  }

  /** Highest line of the throat, where the spine runs above it. */
  crown(z: number): number {
    const v = this.along(z);
    return lerp(this.top - 0.05, this.ring.top, smoothstep(-0.12, 1, v));
  }
}

/** Walks an outline from the middle of its lower edge, counterclockwise. */
function alongOutline(
  outline: readonly { x: number; y: number }[],
  u: number,
): { x: number; y: number; nx: number; ny: number } {
  const low = Math.min(...outline.map((p) => p.y));
  const count = outline.length;
  // The lower edge joins the last corner to the one before it, so the walk starts on that edge.
  const start = (count / 4) * 3 - 1;
  const loop = [
    { x: 0, y: low },
    ...Array.from({ length: count }, (_, i) => outline[(start + 1 + i) % count]!),
    { x: 0, y: low },
  ];
  const lengths = [0];
  for (let i = 1; i < loop.length; i += 1)
    lengths.push(
      lengths[i - 1]! + Math.hypot(loop[i]!.x - loop[i - 1]!.x, loop[i]!.y - loop[i - 1]!.y),
    );
  const wanted = Math.min(1, Math.max(0, u)) * lengths.at(-1)!;
  let next = 1;
  while (next < loop.length - 1 && lengths[next]! < wanted) next += 1;
  const [a, b] = [loop[next - 1]!, loop[next]!];
  const share = (wanted - lengths[next - 1]!) / Math.max(1e-9, lengths[next]! - lengths[next - 1]!);
  return {
    x: lerp(a.x, b.x, share),
    y: lerp(a.y, b.y, share),
    nx: b.y - a.y,
    ny: a.x - b.x,
  };
}

/**
 * Spends the lines of a cloth where it bends: returns how to walk `at` so that equal steps turn by
 * about the same amount. Straight sides need few lines, and a round corner must not show any.
 */
export function evenBend(at: (u: number) => Spot): (u: number) => number {
  const steps = 240;
  const walked = [0];
  for (let i = 1; i <= steps; i += 1) {
    const [a, b] = [at((i - 1) / steps), at(i / steps)];
    walked.push(walked[i - 1]! + a.point.distanceTo(b.point) + 0.75 * a.normal.angleTo(b.normal));
  }
  return (u) => {
    const wanted = u * walked[steps]!;
    let next = 1;
    while (next < steps && walked[next]! < wanted) next += 1;
    const share = (wanted - walked[next - 1]!) / Math.max(1e-9, walked[next]! - walked[next - 1]!);
    return (next - 1 + Math.min(1, share)) / steps;
  };
}
