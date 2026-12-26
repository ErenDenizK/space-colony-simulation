import { Color, Vector3 } from 'three';
import { clamp01, gridSurface, lerp, type PartBin, smoothstep } from '../../kit/shapes';
import type { LandedForm } from './form';
import { addFoot, drift } from './land';
import { TERRACES } from './terrace';
import { DEPTH, wobble } from './wall';

const WHITE = new Color(1, 1, 1);
/** Loose, dry soil rests at about 34 degrees, whatever it weighs. */
const REPOSE = 0.68;
/** Where the soil on top of the wall ends, and where the wall hides its edge, behind the front. */
const LIP = 0.86;
const CUT = 0.74;

/** Height of the land that was heaped over the house, at any place around it. */
export type Bank = (x: number, z: number) => number;

/** What the settlers put in the way of the heap behind the house: crates of the ship, and sacks. */
export interface Hold {
  from: number;
  to: number;
  z: number;
  high: number;
}

export function holdOf({ about }: LandedForm): Hold {
  const high = { light: 1.75, usual: 1.4, heavy: 1.05 }[about.weight];
  return about.plan === 0
    ? { from: -3.6, to: 3.6, z: -4.35, high }
    : { from: -4.9, to: 2.3, z: -4.35, high };
}

/** Distance from a rounded edge: a heap has a round crest before it falls at its angle of rest. */
const rounded = (distance: number): number => Math.hypot(distance, 0.9) - 0.9;

/** The lower of two slopes, with a round valley or ridge where they meet. */
const softLess = (a: number, b: number, k: number): number => {
  const h = clamp01(0.5 + (0.5 * (b - a)) / k);
  return lerp(b, a, h) - k * h * (1 - h);
};

/** Edge of the crate where it holds the soil in front of the low wall. Behind a gable there is none. */
const heldBy = ({ about }: LandedForm, crateLeft: number): number =>
  about.plan === 1 ? crateLeft : -100;

export function bankOf(form: LandedForm, crateLeft: number): Bank {
  const { wall, about, ceiling } = form;
  const { left, right, leftEnd, rightEnd, peak, ridge, eaves } = form.front;
  const start = wall.station(0).at;
  const [west, east] = [start.x + left, start.x + right];
  const front = start.z;
  const isLow = about.plan === 1;
  const edge = heldBy(form, crateLeft);
  const hold = holdOf(form);
  // Under weak weight people heap up more, because a sack is nothing to carry.
  const cover = { light: 0.75, usual: 0.6, heavy: 0.5 }[about.weight];
  const roof = (x: number, deep: number): number => {
    const s = x - start.x;
    const t = s < ridge ? (s - left) / (ridge - left) : (right - s) / (right - ridge);
    // The folds of the gable, at its top and at both of its ends, are lost a step behind the wall.
    const round = clamp01(-softLess(-t, 0, 0.55));
    const eave = s < ridge ? eaves[0] : eaves[1];
    const high = lerp(eave, peak, lerp(clamp01(t), Math.sin((Math.PI / 2) * round) * 0.96, deep));
    return Math.max(high, ceiling + 0.25) + cover * deep + 0.07;
  };
  return (x, z) => {
    const behind = front - LIP - z;
    const deep = smoothstep(0, 1.9, behind);
    const back = Math.max(0, front - 3.9 - z);
    const isBesideWall = !isLow || x > west;
    const isInFront = z > front - CUT - 0.001;
    let aside = Math.max(0, x - (east - 0.5), (isLow ? west : west + 0.5) - x);
    if (isInFront && isBesideWall) aside = (x - west) * 1.15;
    const ahead = !isBesideWall || isInFront ? Math.max(0, z - (front - 1.5)) : 0;
    const far = Math.hypot(aside, Math.max(back, ahead));
    let high = roof(isInFront ? west : x, isInFront ? 0 : deep) - REPOSE * rounded(far);
    if (isBesideWall && !isInFront) {
      // The wall holds the soil back, and a little of it lies on top.
      const s = Math.min(rightEnd, Math.max(leftEnd, x - start.x));
      const past = Math.max(
        smoothstep(rightEnd - 0.2, rightEnd + 0.5, x - start.x),
        isLow ? 0 : smoothstep(leftEnd + 0.2, leftEnd - 0.5, x - start.x),
      );
      const lip = 1.2 * clamp01(-behind / 0.1) ** 2 * 0.12;
      const held = lerp(wall.shape.crest(s) + 0.055 - lip, 0.12, past);
      high = Math.min(high, held + 0.75 * Math.max(0, behind));
    }
    // Behind the house crates hold it. Past their ends it runs around them.
    const beside = Math.max(0, hold.from + 0.3 - x, x - hold.to + 0.3);
    const kept = z > hold.z ? hold.high + 0.05 + 0.82 * (z - hold.z) : 0.1 + 0.3 * (z - hold.z);
    high = Math.min(high, kept + 0.74 * beside);
    // Its foot runs out over the ground, and goes on below it.
    const soft = 0.2;
    const under = Math.max(0, -0.25 - high);
    high = soft * Math.log(1 + Math.exp(Math.min(40, high / soft))) - 0.055;
    high +=
      0.075 * wobble(x * 0.62, z * 0.7) * smoothstep(0.1, 0.9, high) * (isInFront ? 0.6 : deep);
    if (isInFront) {
      // The crate stands in the slope and holds it, and sacks keep the way to the door free. From
      // there the soil climbs at its angle of rest.
      const free = z > front + 0.42 ? edge - 0.3 : edge + 0.02;
      const held = 0.9 * clamp01(1 - (z - front - 0.4) / 1.7);
      high = softLess(high, held - 0.05 + 0.78 * Math.max(0, edge - 0.3 - x), 0.5);
      if (isBesideWall) high = lerp(high, DEPTH, smoothstep(free, free + 0.09, x));
    }
    return Math.max(DEPTH, high - 1.4 * under);
  };
}

export function addBank(parts: PartBin, form: LandedForm, bank: Bank, crateLeft: number): void {
  const { wall, door, about } = form;
  const { left, right, leftEnd, rightEnd, eaves, peak, ridge } = form.front;
  const start = wall.station(0).at;
  const front = start.z;
  const edge = heldBy(form, crateLeft);
  const hold = holdOf(form);
  const run = peak / REPOSE + 2.2;
  const lines = (low: number, high: number, step: number, extra: readonly number[]): number[] => {
    const count = Math.ceil((high - low) / step);
    const even = Array.from({ length: count + 1 }, (_, i) => lerp(low, high, i / count));
    const inside = extra.filter((v) => v > low && v < high);
    return [
      ...even.filter((v) => inside.every((e) => Math.abs(e - v) > step * 0.3)),
      ...inside,
    ].sort((a, b) => a - b);
  };
  const xs = lines(start.x + left - run, start.x + right + run, 0.25, [
    start.x + left - 0.34,
    start.x + left - 0.01,
    start.x + left + 0.01,
    start.x + leftEnd,
    start.x + ridge,
    start.x + right + 0.05,
    start.x + right + 0.34,
    start.x + rightEnd,
    edge - 0.3,
    edge - 0.21,
    edge + 0.02,
    edge + 0.1,
    ...TERRACES.flatMap(({ x }) => [x, x + 0.012 * Math.sign(x)]),
  ]);
  const zs = lines(front - 3.9 - run, front + eaves[0] / REPOSE + 1.8, 0.25, [
    hold.z - 0.01,
    hold.z + 0.02,
    front - LIP - 0.3,
    front - LIP - 0.12,
    front - LIP,
    front - LIP + 0.05,
    front - LIP + 0.09,
    front - CUT,
    front + 0.4,
    front + 0.45,
  ]);
  const rows = zs.map((z) => xs.map((x) => new Vector3(x, bank(x, z), z)));
  parts.add(
    'ground',
    gridSurface(rows, {
      flip: true,
      keep: (r, c) =>
        // Past the crate the soil ends on top of the wall. Behind the wall there are rooms.
        !(zs[r + 1]! > front - CUT - 0.001 && zs[r]! < front - CUT - 0.001 && xs[c]! > edge) &&
        [rows[r]![c]!, rows[r]![c + 1]!, rows[r + 1]![c]!, rows[r + 1]![c + 1]!].some(
          (p) => p.y > DEPTH + 0.01,
        ),
    }),
    WHITE,
  );
  // Blown soil at the foot of the wall, and what has crumbled from its open ends.
  const high = (s: number): number => 0.1 + 0.03 * wobble(s * 1.3);
  addFoot(parts, wall, door.s + 1, rightEnd, high);
  if (about.plan === 0) addFoot(parts, wall, leftEnd, door.s - 1, high);
  for (const s of about.plan === 0 ? [leftEnd, rightEnd] : [rightEnd]) {
    const { at } = wall.station(s);
    const heap = new Vector3(at.x + 0.05, 0, at.z - 0.35);
    parts.add('ground', drift(heap, 1.05, 0.8, 0.28, s > 0 ? 0.3 : -0.3), WHITE);
  }
}
