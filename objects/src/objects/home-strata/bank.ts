import { Color, Vector3 } from 'three';
import { clamp01, gridSurface, lerp, type PartBin, smoothstep, softBox } from '../../kit/shapes';
import { place } from '../../kit/shapes';
import { PALETTE, shade } from '../../kit/palette';
import type { Form } from './form';
import { drift } from './land';
import { wobble } from './wall';

const WHITE = new Color(1, 1, 1);
/** Loose, dry soil rests at about 34 degrees, whatever it weighs. */
const REPOSE = 0.68;
/** Where the soil on top of the wall ends, and where the wall hides its edge, behind the front. */
const LIP = 0.86;
const CUT = 0.74;

/** Height of the land that was heaped over the house, at any place around it. */
export type Bank = (x: number, z: number) => number;

/** Distance from a rounded edge: a heap has a round crest before it falls at its angle of rest. */
const rounded = (distance: number): number => Math.hypot(distance, 0.9) - 0.9;

/** The lower of two slopes, with a round valley or ridge where they meet. */
const softLess = (a: number, b: number, k: number): number => {
  const h = clamp01(0.5 + (0.5 * (b - a)) / k);
  return lerp(b, a, h) - k * h * (1 - h);
};

export function bankOf(form: Form, crateLeft: number): Bank {
  const { wall, about, ceiling } = form;
  const { left, corner, end, eave, peak, ridge } = form.front!;
  const start = wall.station(0).at;
  const [west, east, wingEnd] = [start.x + left, start.x + corner, start.x + end];
  const front = start.z;
  // Under weak weight people heap up more, because a sack is nothing to carry.
  const cover = { light: 0.75, usual: 0.6, heavy: 0.5 }[about.weight];
  const roof = (x: number, deep: number): number => {
    const s = x - start.x;
    const t = s < ridge ? (s - left) / (ridge - left) : (corner - s) / (corner - ridge);
    // The folds of the gable, at its top and at both of its ends, are lost a step behind the wall.
    const round = clamp01(-softLess(-t, 0, 0.55));
    const high = lerp(eave, peak, lerp(clamp01(t), Math.sin((Math.PI / 2) * round) * 0.96, deep));
    return Math.max(high, ceiling + 0.25) + cover * deep + 0.07;
  };
  return (x, z) => {
    const behind = front - LIP - z;
    const deep = smoothstep(0, 1.9, behind);
    const back = Math.max(0, -2.7 - z);
    const isBesideWall = x > west;
    const isInFront = z > front - CUT - 0.001;
    let aside = x > east - 0.5 ? x - (east - 0.5) : Math.max(0, west - x);
    if (isInFront && isBesideWall) aside = (x - west) * 1.15;
    const ahead = x < west || isInFront ? Math.max(0, z - (front - 1.5)) : 0;
    const far = Math.hypot(aside, Math.max(back, ahead));
    let high = roof(isInFront ? west : x, isInFront ? 0 : deep) - REPOSE * rounded(far);
    if (isBesideWall && !isInFront) {
      // The wall holds the soil back, and a little of it lies on top.
      const s = Math.min(end, x - start.x);
      const past = smoothstep(wingEnd - 0.2, wingEnd + 0.5, x);
      const lip = 1.2 * clamp01(-behind / 0.1) ** 2 * 0.12;
      const held = lerp(wall.shape.crest(s) + 0.055 - lip, 0.12, past);
      high = Math.min(high, held + 0.75 * Math.max(0, behind));
    }
    // Its foot runs out over the ground.
    const soft = 0.2;
    high = soft * Math.log(1 + Math.exp(Math.min(40, high / soft))) - 0.055;
    high +=
      0.075 * wobble(x * 0.62, z * 0.7) * smoothstep(0.1, 0.9, high) * (isInFront ? 0.6 : deep);
    if (isInFront) {
      // The crate stands in the slope and holds it, and sacks keep the way to the door free. From
      // there the soil climbs at its angle of rest.
      const free = z > front + 0.42 ? crateLeft - 0.3 : crateLeft + 0.02;
      const held = 0.9 * clamp01(1 - (z - front - 0.4) / 1.7);
      high = softLess(high, held - 0.05 + 0.78 * Math.max(0, crateLeft - 0.3 - x), 0.5);
      if (isBesideWall) high = lerp(high, -0.06, smoothstep(free, free + 0.09, x));
    }
    return high;
  };
}

export function addBank(parts: PartBin, form: Form, bank: Bank, crateLeft: number): void {
  const { wall } = form;
  const { left, corner, end, eave, peak, ridge } = form.front!;
  const start = wall.station(0).at;
  const front = start.z;
  const run = peak / REPOSE + 1.4;
  const lines = (low: number, high: number, step: number, extra: readonly number[]): number[] => {
    const count = Math.ceil((high - low) / step);
    const even = Array.from({ length: count + 1 }, (_, i) => lerp(low, high, i / count));
    return [...even.filter((v) => extra.every((e) => Math.abs(e - v) > step * 0.3)), ...extra].sort(
      (a, b) => a - b,
    );
  };
  const xs = lines(start.x + left - run, start.x + corner + run, 0.25, [
    start.x + left - 0.01,
    start.x + left + 0.01,
    start.x + ridge,
    start.x + corner + 0.05,
    start.x + corner + 0.34,
    start.x + end,
    crateLeft - 0.3,
    crateLeft - 0.21,
    crateLeft + 0.02,
    crateLeft + 0.1,
  ]);
  const zs = lines(-2.7 - run, front + eave / REPOSE + 1.2, 0.25, [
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
        !(zs[r + 1]! > front - CUT - 0.001 && zs[r]! < front - CUT - 0.001 && xs[c]! > crateLeft) &&
        [rows[r]![c]!, rows[r]![c + 1]!, rows[r + 1]![c]!, rows[r + 1]![c + 1]!].some(
          (p) => p.y > -0.045,
        ),
    }),
    WHITE,
  );
  addFoot(parts, form);
  addClimb(parts, bank);
}

/** Blown soil at the foot of the wall, and what has crumbled from its open end. */
function addFoot(parts: PartBin, form: Form): void {
  const { wall, door } = form;
  const { end, piers } = form.front!;
  const columns = 90;
  const foot = Array.from({ length: 7 }, (_, r) =>
    Array.from({ length: columns + 1 }, (_c, c) => {
      const s = lerp(door.s + 1, end, c / columns);
      const t = r / 6;
      const high = 0.11 + 0.04 * wobble(s * 1.3);
      const calm = piers.some((at) => Math.abs(s - at) < 0.55) ? 0.6 : 1;
      return wall
        .atHeight(s, high)
        .addScaledVector(wall.station(s).out, -0.03 + 0.5 * calm * t)
        .setY(high * (1 - t) ** 2.1 - 0.02 * t);
    }),
  );
  parts.add('ground', gridSurface(foot, { flip: true }), WHITE);
  const { at } = wall.station(end);
  parts.add('ground', drift(new Vector3(at.x + 0.05, 0, at.z - 0.25), 1.15, 0.85, 0.3, 0.3), WHITE);
}

/** Small crates are sunk as steps into the slope behind: somebody has to climb up and free the pipe. */
function addClimb(parts: PartBin, bank: Bank): void {
  const [x, top] = [PIPE.x + 0.1, PIPE.z - 0.5];
  let z = top;
  for (let i = 0; i < 14; i += 1) {
    const y = bank(x, z);
    // The lowest ones are lost under what has slid down since.
    if (y < 0.12 || z < -5.2) break;
    const tilt = 0.06 * Math.sin(i * 2.3);
    parts.add(
      'hard',
      place(
        softBox([0.62, 0.16, 0.36], [0, 0, 0], 0.016, [0, 0, 0], 2),
        [x + 0.09 * Math.sin(i * 1.9), y - 0.015, z],
        [0.05, tilt, tilt],
      ),
      shade([PALETTE.shell, PALETTE.canvas, PALETTE.shellInside][i % 3]!, 0.86),
    );
    z -= 0.5;
  }
}

/** Where the air shaft comes out. */
export const PIPE = { x: -1.7, z: -1.6 };
