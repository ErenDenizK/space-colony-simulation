/**
 * The blanket of somebody in bed. It has bones of its own, and they follow the body below it.
 *
 * Twenty rows of cloth lie across the bed. Each has three bones: one on the crest and one on either
 * slope. They are first laid over the row as three straight lines, a level one from above and a
 * sloping one from each side. Then the cloth between them is held against the body, and pushed out
 * wherever the body would come through. Everything at the edge belongs to a bone that never moves.
 */

import type { Bed } from './acts.ts';
import { BONE_NUMBERS, type LifeFigure, SIDES, type Skeleton } from './figure.ts';
import type { Laid } from './lying.ts';
import { add, clamp, cross, mix, outOf, scale, sub, turnFrom, unit, type V3 } from './math.ts';
import { ease } from './time.ts';

export const COVER_ROWS = 20;
export const COVER_BONES = 1 + 3 * COVER_ROWS;
/**
 * Place of the first and the last row along the bed at rest, of the slopes across it, and of the edge.
 * `lift` is how far the cloth lies over its bones.
 */
export const COVER_REST = { from: -0.5, to: 0.93, aside: 0.2, edge: 0.4, lift: 0.016 } as const;

/** Share of the slope in a corner of the cloth, `far` from the middle. */
export function slopeShare(far: number): number {
  const { aside, edge } = COVER_REST;
  return far <= aside ? ease(far / aside) : 1 - ease((far - aside) / (edge - 0.02 - aside));
}

/** A ball inside the body or its clothes. */
type Ball = readonly [x: number, y: number, z: number, radius: number];

/** Fills the lines between joints with balls. They need no more than half their size between them. */
function string(out: Ball[], from: V3, to: V3, thick: number, thin: number, count: number): void {
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    out.push([
      mix(from[0], to[0], t),
      mix(from[1], to[1], t),
      mix(from[2], to[2], t),
      mix(thick, thin, t),
    ]);
  }
}

/** The body as balls, in the space of the figure. */
export function ballsOf({ sizes }: LifeFigure, bones: Skeleton, laid: Laid): Ball[] {
  const { limb, chestDeep, shoulderHalf, shoulderUp, hipHalf, ankle, hand } = sizes;
  const out: Ball[] = [];
  const { breath, wrapped } = laid;
  const [chest, belly] = [chestDeep * (1 + 0.6 * breath.chest), 0.97 * chestDeep + breath.belly];
  for (const s of [-1, 1]) {
    const high = outOf(bones.upper, [s * (shoulderHalf - 0.55 * chestDeep), 0.72 * shoulderUp, 0]);
    const low = outOf(bones.chest, [s * 0.4 * chestDeep, 0, 0]);
    const hip = outOf(bones.pelvis, [s * 0.75 * hipHalf, 0, 0]);
    string(out, high, low, chest, belly, 5);
    string(out, low, hip, belly, 1.12 * chestDeep, 2);
  }
  for (const side of SIDES) {
    const [hip, knee, foot] = [bones[`thigh${side}`], bones[`shin${side}`], bones[`foot${side}`]];
    string(out, hip.p, knee.p, 0.096 * limb, 0.068 * limb, 6);
    string(out, knee.p, foot.p, 0.068 * limb, 0.055 * limb, 5);
    const [heel, toes] = [
      outOf(foot, [0, 0.045 - ankle, -0.03 * hand]),
      outOf(foot, [0, 0.03 - ankle, 0.15 * hand]),
    ];
    string(out, heel, toes, 0.05 * limb, 0.042 * limb, 3);
    if (!wrapped) continue;
    const [arm, fore, wrist] = [bones[`arm${side}`], bones[`fore${side}`], bones[`hand${side}`]];
    string(out, arm.p, fore.p, 0.055 * limb, 0.05 * limb, 4);
    string(out, fore.p, wrist.p, 0.05 * limb, 0.044 * limb, 4);
    string(out, wrist.p, outOf(wrist, [0, -0.15 * hand, 0]), 0.034 * limb, 0.03 * limb, 2);
  }
  return out;
}

/** Room between body and blanket. */
const ROOM = 0.01;
/** Slope of the cloth next to the body, for one straight line down to the edge. */
const STEEPER = 1.2;
/** How steeply cloth can climb from one row to the next. */
const CLIMB = 0.6;

/** Cut through a ball, across the bed: its middle over the mattress, and its radius there. */
type Disc = readonly [x: number, y: number, radius: number];
/** Place and slope of a bone in its row. */
interface Hold {
  x: number;
  y: number;
  tilt: number;
}
interface Row {
  z: number;
  discs: Disc[];
  holds: [Hold, Hold, Hold];
}

/** The rows of a blanket from `hem` to `end`, with whatever lies below each of them. */
function rowsOver(balls: readonly Ball[], top: number, hem: number, end: number): Row[] {
  const flat = (): Hold => ({ x: 0, y: 0, tilt: 0 });
  const rows = Array.from({ length: COVER_ROWS }, (_, r): Row => {
    const z = mix(hem, end, r / (COVER_ROWS - 1));
    return { z, discs: [], holds: [flat(), flat(), flat()] };
  });
  const step = (end - hem) / (COVER_ROWS - 1);
  for (const [x, height, along, radius] of balls) {
    const size = radius + ROOM;
    const [first, last] = [(along - size - hem) / step, (along + size - hem) / step];
    for (let r = Math.max(0, Math.ceil(first)); r <= Math.min(COVER_ROWS - 1, last); r += 1) {
      const { z, discs } = rows[r]!;
      discs.push([x, height - top, Math.sqrt(Math.max(0, size * size - (z - along) ** 2))]);
    }
  }
  return rows;
}

/** Cloth spans a gap instead of falling into it, and it has no corners. */
function draped(line: readonly number[], climb: number): number[] {
  const high = [...line];
  for (let r = 1; r < high.length; r += 1) high[r] = Math.max(high[r]!, high[r - 1]! - climb);
  for (let r = high.length - 2; r >= 0; r -= 1) high[r] = Math.max(high[r]!, high[r + 1]! - climb);
  // Only hollows are filled, so that no knee comes through.
  return high.map((y, r) => Math.max(y, ((high[r - 1] ?? y) + 2 * y + (high[r + 1] ?? y)) / 4));
}

/** Steepness of the sides: a blanket is stiff where it weighs little, and clings where it weighs much. */
export const slopeOf = (gravity: number): number =>
  clamp(1.05 + 0.19 * Math.log2(gravity / 9.81), 0.72, 1.24);

/** Lays the three lines over each row, and puts a bone in the middle of each. */
function laidOver(rows: Row[], angle: number, half: number, climb: number): void {
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  const line = (far: (disc: Disc) => number, least: number): number[] =>
    draped(
      rows.map(({ discs }) => discs.reduce((most, disc) => Math.max(most, far(disc)), least)),
      climb,
    );
  const above = line(([, y, r]) => y + r, 0);
  const left = line(([x, y, r]) => -x * sin + y * cos + r, 0.14 * sin);
  const right = line(([x, y, r]) => x * sin + y * cos + r, 0.14 * sin);
  rows.forEach(({ holds: [a, crest, b] }, r) => {
    const high = above[r]!;
    const lies = ease(high / 0.12);
    // Corners of the level line with each slope, and the ends of the slopes on the mattress.
    const [from, to] = [-(left[r]! - high * cos) / sin, (right[r]! - high * cos) / sin];
    const [start, end] = [Math.max(-half, -left[r]! / sin), Math.min(half, right[r]! / sin)];
    const aside = (x: number, rest: number): number =>
      clamp(mix(rest, x, lies), 0.03 - half, half - 0.03);
    Object.assign(crest, { x: (from + to) / 2, y: high });
    Object.assign(a, { x: aside((from + start) / 2, -COVER_REST.aside), y: 0.5 * high });
    Object.assign(b, { x: aside((to + end) / 2, COVER_REST.aside), y: 0.5 * high });
  });
}

/** Turns the slopes down to the edge of the bed, a little steeper next to the body. */
function tilted(rows: Row[], angle: number, half: number): void {
  for (const { holds } of rows)
    for (const i of [0, 2] as const) {
      const [hold, side] = [holds[i], i - 1];
      const room = Math.max(0.04, half - side * hold.x);
      hold.tilt = side * Math.min(angle, STEEPER * Math.atan2(hold.y, room));
    }
}

/** Points of the cloth at which it is held against the body, and the share of the slope in each. */
const PROBES = Array.from({ length: 21 }, (_, i) => {
  const x = COVER_REST.edge * (i / 10 - 1);
  return { x, slope: x < 0 ? 0 : 2, share: slopeShare(Math.abs(x)), inner: Math.abs(x) <= 0.2 };
});
type Probe = (typeof PROBES)[number];

/** Where a bone takes a point of the cloth. */
const carried = ({ x, y, tilt }: Hold, rest: number): [number, number] => {
  const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
  const lift = 0.4 * COVER_REST.lift;
  return [x + c * rest + s * lift, y - s * rest + c * lift];
};

function probed({ holds }: Row, { x, slope, share, inner }: Probe): [number, number] {
  const a = carried(holds[slope as 0 | 2], x - (slope - 1) * COVER_REST.aside);
  const b = inner ? carried(holds[1], x) : ([x, 0.4 * COVER_REST.lift] as const);
  return [mix(b[0], a[0], share), mix(b[1], a[1], share)];
}

/** Angles from the top of a disc at which the cloth has to be outside of it. */
const AROUND = [-1.1, -0.75, -0.4, 0, 0.4, 0.75, 1.1].map(
  (a) => [Math.sin(a), Math.cos(a)] as const,
);

/** Pushes the bones of a row out, along the way that each of them faces. */
function pushedOut(row: Row): void {
  const points = PROBES.map((probe) => probed(row, probe));
  const push: [number, number, number] = [0, 0, 0];
  const lacks = (at: number, high: number): void => {
    const { share, slope, inner } = PROBES[at]!;
    const [s, c] = [share, inner ? 1 - share : 0];
    const part = high / (s * s + c * c || 1);
    push[slope as 0 | 2] = Math.max(push[slope as 0 | 2], part * s);
    push[1] = Math.max(push[1], part * c);
  };
  points.forEach(([, y], i) => {
    if (y < 0.004 && i > 1 && i < PROBES.length - 2) lacks(i, 0.004 - y);
  });
  for (const [x, y, radius] of row.discs)
    for (const [sin, cos] of AROUND) {
      const [px, py] = [x + radius * sin, y + radius * cos];
      if (py <= 0) continue;
      const i = points.findIndex(([at], k) => at <= px && (points[k + 1]?.[0] ?? -1) > px);
      if (i < 0) continue;
      const [a, b] = [points[i]!, points[i + 1]!];
      const t = (px - a[0]) / (b[0] - a[0]);
      const high = py - mix(a[1], b[1], t);
      if (high > 0) lacks(t < 0.5 ? i : i + 1, high);
    }
  row.holds.forEach((hold, i) => {
    const by = Math.min(0.12, push[i]!) * Math.cos(hold.tilt);
    hold.x += by * Math.sin(hold.tilt);
    hold.y += by * Math.cos(hold.tilt);
  });
}

/** No row stands away from its neighbors: heights go up to them, and shifts across even out. */
function evened(rows: Row[], climb: number): void {
  for (const i of [0, 1, 2] as const) {
    const high = draped(
      rows.map(({ holds }) => holds[i].y),
      climb,
    );
    const xs = rows.map(({ holds }) => holds[i].x);
    rows.forEach(({ holds }, r) => {
      holds[i].y = high[r]!;
      holds[i].x = ((xs[r - 1] ?? xs[r]!) + 2 * xs[r]! + (xs[r + 1] ?? xs[r]!)) / 4;
    });
  }
}

const PASSES = 4;

/**
 * Writes the bones of a blanket: `COVER_BONES` times three rows of four numbers, each the motion since
 * the flat blanket, in the space of the bed.
 */
export function writeCover(
  figure: LifeFigure,
  bones: Skeleton,
  laid: Laid,
  { bed, gravity, size }: { bed: Bed; gravity: number; size: number },
  out: Float32Array,
  offset = 0,
): void {
  const top = bed.topMeters / size;
  const angle = slopeOf(gravity);
  const [, , hem] = outOf(bones.upper, [0, laid.hem, 0]);
  const end = (0.5 * bed.longMeters - 0.05) / size;
  const half = (0.5 * bed.wideMeters) / size;
  const rows = rowsOver(ballsOf(figure, bones, laid), top, hem, end);
  const climb = (CLIMB * (end - hem)) / (COVER_ROWS - 1);
  laidOver(rows, angle, half, climb);
  tilted(rows, angle, half);
  for (let pass = 0; pass < PASSES; pass += 1) {
    if (pass > 0) evened(rows, climb);
    rows.forEach(pushedOut);
    tilted(rows, angle, half);
  }
  // The blanket is made on the floor, so that it fits a bed of any height.
  out.set([1, 0, 0, 0, 0, 1, 0, bed.topMeters, 0, 0, 1, 0], offset);
  const place = (r: number, i: number): V3 => {
    const { z, holds } = rows[clamp(r, 0, COVER_ROWS - 1)]!;
    return [holds[i]!.x, holds[i]!.y, z];
  };
  rows.forEach(({ holds }, r) =>
    holds.forEach(({ tilt }, i) => {
      const along = unit(sub(place(r + 1, i), place(r - 1, i)));
      const up = unit(cross(along, [Math.cos(tilt), -Math.sin(tilt), 0]));
      const { from, to, aside } = COVER_REST;
      const rest: V3 = [(i - 1) * aside, 0, mix(from, to, r / (COVER_ROWS - 1))];
      const now = add(scale(place(r, i), size), [0, bed.topMeters, 0]);
      writeBone(out, offset + (1 + 3 * r + i) * BONE_NUMBERS, up, along, rest, now);
    }),
  );
}

/** A turn whose y axis is `up` and whose z axis is `along`, and the way from `rest` to `now`. */
function writeBone(out: Float32Array, at: number, up: V3, along: V3, rest: V3, now: V3): void {
  const [x, y, z, w] = turnFrom(up, along);
  const rows: V3[] = [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
  ];
  rows.forEach(([a, b, c], i) => {
    out.set([a, b, c, now[i]! - (a * rest[0] + b * rest[1] + c * rest[2])], at + 4 * i);
  });
}
