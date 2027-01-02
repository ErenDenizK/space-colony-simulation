/** Heavy cloth for the people in `weight.ts`: how it hangs around a bone, folds, and wears. */

import { Color, type Matrix4, Vector3 } from 'three';
import { clamp01, type Paint, smoothstep } from '../../kit/shapes';
import { cast } from '../person/mesher';
import type { BoneName, Frames } from '../person/rig';
import { blendMax, type Field, inFrame } from '../person/sculpt';
import type { SkinBin, WeightsAt } from '../person/skin-bin';
import type { Age, Sculpt } from './figure';
import { addForm } from './forms';

export const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const hex = (value: number): Color => new Color(value);

/** Paint of everything that no household dyes. */
export const TONE = {
  canvas: hex(0xcdbd9c),
  sleeve: hex(0xa8977a),
  shell: hex(0x6f776b),
  helmet: hex(0xd8ccb2),
  strap: hex(0x3a322a),
  leather: hex(0x54402f),
  rubber: hex(0x24211f),
  dust: hex(0x9c7453),
  visor: hex(0x0c0f12),
  ochre: hex(0xc08d47),
  steel: hex(0x9a9c96),
} as const;

/** What differs between the suits of a child, a grown, and an old person. */
export interface Cut {
  age: Age;
  child: boolean;
  old: boolean;
  /** Height of the folds, compared with the suit of somebody grown. */
  slack: number;
  random: () => number;
}

export const cutOf = ({ age, random }: Sculpt): Cut => {
  const child = age === 'five' || age === 'ten';
  return { age, child, old: age === 'old', slack: child ? 0.6 : age === 'old' ? 1.25 : 1, random };
};

/** One fold that runs around a limb: cloth slides down, stands up, and falls over its lower edge. */
export interface Fold {
  /** Meters below the upper joint. */
  at: number;
  height: number;
  /** Meters that it hangs lower on one side, and the angle of that side. 0 is +x, 90° is +z. */
  tilt: number;
  toward: number;
  /** Half its width in meters. */
  wide?: number;
}

/** How far folds lift the cloth at a place on a limb. */
export function drape(folds: readonly Fold[]): (down: number, angle: number) => number {
  return (down, angle) => {
    let sum = 0;
    for (const { at: place, height, tilt, toward, wide = 0.017 } of folds) {
      const side = Math.cos(angle - toward);
      const u = (down - place - tilt * side) / wide;
      if (u < -4 || u > 3) continue;
      // It rises slowly from above and drops steeply below, and it runs out on the far side.
      const ridge = u < 0 ? Math.exp(-((u / 1.5) ** 2)) : Math.exp(-((u / 0.62) ** 2));
      const pit = Math.exp(-(((u - 1.35) / 0.6) ** 2));
      sum += height * (0.5 + 0.5 * side) ** 0.8 * (ridge * 1.1 - 0.75 * pit);
    }
    return sum;
  };
}

/** Cloth around one bone, which hangs down along -y. `middle` is how far its middle is off the bone. */
export function sleeve(
  frame: Matrix4,
  span: readonly [from: number, to: number],
  radius: (down: number) => number,
  folds: readonly Fold[] = [],
  middle: readonly [x: number, z: number] = [0, 0],
): Field {
  const lift = drape(folds);
  return inFrame(frame, (x, y, z) => {
    const down = Math.min(span[1], Math.max(span[0], -y));
    const [px, pz] = [x - middle[0], z - middle[1]];
    const away = Math.hypot(px, pz, -y - down) - radius(down);
    return away > 0.06 || away < -0.06 ? away : away - lift(down, Math.atan2(pz, px));
  });
}

/** The part of a form between two heights of a bone, with a rounded rim. */
export const between = (form: Field, frame: Matrix4, top: number, low: number, k = 0.012): Field =>
  cutBy(
    form,
    inFrame(frame, (_x, y) => Math.max(y - top, low - y)),
    k,
  );
export const cutBy =
  (form: Field, other: Field, k = 0.012): Field =>
  (x, y, z) =>
    blendMax(form(x, y, z), other(x, y, z), k);
export const grown =
  (form: Field, by: number): Field =>
  (x, y, z) =>
    form(x, y, z) - by;

/** One color, or one that depends on the place. */
export type Tone = Color | ((point: Vector3) => Color);

export interface Wear {
  /** How much darker folds and corners are, and how much paler ridges and edges. */
  deep?: number;
  pale?: number;
  /** Meters across which both are judged. */
  size?: number;
  /** Height above the ground, in meters, below which dust lies on it. */
  dusty?: number;
}

/** Darker and warmer where cloth closes, paler where it stands out, and dusty toward the ground. */
export function worn(form: Field, color: Tone, wear: Wear = {}): Paint {
  const { deep = 0.55, pale = 0.25, size = 0.02, dusty = 0 } = wear;
  return (p, n) => {
    const free = form(p.x + n.x * size, p.y + n.y * size, p.z + n.z * size) / size;
    const full = -form(p.x - n.x * size, p.y - n.y * size, p.z - n.z * size) / size;
    const close = clamp01(1 - free) * deep;
    const edge = clamp01((1 - full) * 1.6) * pale;
    const out = (typeof color === 'function' ? color(p) : color).clone();
    if (dusty > 0) out.lerp(TONE.dust, 0.75 * smoothstep(dusty, dusty * 0.15, p.y));
    out.multiplyScalar(1 + edge);
    return out.setRGB(
      Math.min(1, out.r * (1 - close)),
      Math.min(1, out.g * (1 - close * 1.1)),
      Math.min(1, out.b * (1 - close * 1.2)),
    );
  };
}

export interface Put {
  bin: SkinBin;
  rest: Frames;
}
interface Solid extends Wear {
  cell: number;
  triangles: number;
  color: Tone;
  keep?: (middle: Vector3) => boolean;
}

/** A rigid form on one bone. The form, the box around it, and `keep` are in the space of the bone. */
export function addSolid(
  { bin }: Put,
  bone: BoneName,
  group: string,
  form: Field,
  box: readonly [Vector3, Vector3],
  { cell, triangles, color, keep, ...wear }: Solid,
): void {
  bin.addTo(
    bone,
    group,
    cast(form, box[0], box[1], { cell, triangles, ...(keep && { keep }) }),
    worn(form, color, wear),
  );
}

/** A form in figure space that several bones carry. */
export function addCloth(
  { bin }: Put,
  group: string,
  form: Field,
  box: readonly [Vector3, Vector3],
  { cell, triangles, color, keep, ...wear }: Solid,
  carried: BoneName | WeightsAt,
): void {
  addForm(bin, group, form, box, {
    ...{ cell, triangles, paint: worn(form, color, wear), carried },
    ...(keep && { keep }),
  });
}

/** Rounded box as a form, with a shared radius for all edges. */
export const block = (
  [cx, cy, cz]: readonly [number, number, number],
  [hx, hy, hz]: readonly [number, number, number],
  round: number,
): Field => {
  return (x, y, z) => {
    const qx = Math.abs(x - cx) - hx + round;
    const qy = Math.abs(y - cy) - hy + round;
    const qz = Math.abs(z - cz) - hz + round;
    return (
      Math.hypot(Math.max(0, qx), Math.max(0, qy), Math.max(0, qz)) +
      Math.min(0, Math.max(qx, qy, qz)) -
      round
    );
  };
};

/** A box in figure space around some places. */
export function around(places: readonly Vector3[], margin: number): readonly [Vector3, Vector3] {
  const low = places[0]!.clone();
  const high = low.clone();
  for (const p of places) {
    low.min(p);
    high.max(p);
  }
  return [low.subScalar(margin), high.addScalar(margin)];
}
