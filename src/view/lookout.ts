/**
 * The place where the eye rests on its way down: a heap of soil outside the town.
 *
 * Whoever builds and mines also digs, and what they dig has to go somewhere. Rovers drive up a
 * long ramp and tip their load over the edge, so the heap grows with the town. It is the only hill
 * around that every town has, and the place from which people look at what they made.
 */

import { STRUCTURE_TYPES } from '../core/colony/content.ts';
import { DAYS_PER_YEAR, type ColonyState, type StructureKind } from '../core/colony/types.ts';
import { clamp, exp, lerp, smoothstep } from '../core/math.ts';
import { FINISH, type ObjectMesh } from './objects/model.ts';
import { BOULDER_VARIANTS } from './objects/rock-form.ts';
import { Shape } from './objects/shape.ts';
import type { StandIn } from './objects/stand-in.ts';
import { atOnce } from './work.ts';

/** Height of the shape below, in meters. Every heap is a larger or smaller copy of it. */
const HEIGHT = 16;
/** Length of the flat part of the shape that somebody can stand on, in meters. */
const TOP_LENGTH = 16;
/** Loose soil comes to rest at about 33 degrees, whatever it weighs. */
const REPOSE = 0.65;
/** From the foot of the ramp to the edge where the loads go over, in meters. */
const RAMP = { foot: -96, top: -14, edge: 4 };
const HALF_WIDTH = 38;
const FRONT = 38;
const BACK = -106;
/**
 * What has rolled and washed down since lies around it, hollow like the foot of every old slope. Its
 * height at the end of the steep part and how far it runs out, as shares of the height above.
 */
const FOOT = { height: 0.15, reach: 0.55 };
/** How much farther than the steep part the shape is drawn, in meters. */
const FOOT_ROOM = 18;
/** Middle of the shape along its ramp. The object has its origin there. */
const MIDDLE = (FRONT + BACK) / 2;
/** The edge as the object's own shader sees it, in meters along the ramp from the origin. */
export const DUG_EDGE = RAMP.edge - MIDDLE;
/** Soil that a new building brings to light, in cubic meters per square meter of its ground. */
const DUG_DEPTH = 1.1;
/**
 * Waste rock per person and year, in cubic meters. People on Earth use about 12 tonnes of raw
 * material each per year. Towns this small mend and reuse, so this is an invented third of it.
 */
const WASTE_CUBIC_METERS = 2.5;
/** Height of the eyes of somebody who stands there, in meters. */
export const EYE_HEIGHT = 1.65;
/** Angle by which the edge of the heap lies below the middle of the town, in radians. */
const EDGE_BELOW = 0.12;
/** The ground is this far below the top where the edge begins, in meters. */
const EDGE_DROP = 0.35;

/**
 * Height of the shape at a place on it, with its foot or without. Below zero, it lies under the
 * ground.
 */
function shapeAt(x: number, z: number, foot = 1): number {
  const along = clamp(z, RAMP.foot, RAMP.edge);
  const crest = HEIGHT * smoothstep(RAMP.foot - 14, RAMP.top, along) ** 1.15;
  const beyond = z - along;
  const angle = Math.atan2(x, Math.max(beyond, 0) + 6);
  // Each load slides down as a tongue of its own.
  const tongues =
    1.1 * Math.sin(z * 0.19 + Math.atan(x / 5)) +
    0.7 * Math.sin(z * 0.43 + x * 0.06) +
    0.9 * Math.sin(angle * 5.3 + 0.8) +
    0.5 * Math.sin(angle * 11.7);
  const half = lerp(2.6, 6.4, smoothstep(RAMP.foot, RAMP.top, along));
  const out = Math.hypot(x, beyond) - half - tongues * 0.75;
  const over = 0.5 * (out + Math.sqrt(out * out + 2.6));
  const heap = crest - REPOSE * over;
  // The foot runs out onto the plain, here farther and there less far.
  const beyondFoot = Math.max(0, over - crest / REPOSE);
  const reach = 0.5 + FOOT.reach * crest * (1 + 0.3 * Math.sin(angle * 4.1 + 2) + 0.16 * tongues);
  const plain =
    foot * FOOT.height * crest * exp(-beyondFoot / Math.max(reach, 0.5)) -
    0.35 -
    0.02 * (foot > 0 ? beyondFoot : Math.max(0, out));
  return 0.5 * (heap + plain + Math.sqrt((heap - plain) ** 2 + 1.6));
}

/** Places of the lines of a grid, close together between two of them and far apart elsewhere. */
function lines(from: number, to: number, fineFrom: number, fineTo: number): number[] {
  const all: number[] = [];
  for (let at = from; at < to; at += at >= fineFrom && at < fineTo ? 0.7 : 2.4) all.push(at);
  return [...all, to];
}

/** Gloss of soil from below, which looks different from the ground that the wind has covered. */
const DUG = 1;

/** The heap as an object, with the edge that looks at the town toward +z. */
export function spoilHeap(): StandIn {
  const shape = new Shape().use({ color: [0.5, 0.5, 0.5], finish: FINISH.soil, gloss: DUG });
  // Where somebody stands, the ground is close to the eye.
  const across = lines(-HALF_WIDTH - FOOT_ROOM, HALF_WIDTH + FOOT_ROOM, -11, 11);
  const down = lines(BACK - FOOT_ROOM, FRONT + FOOT_ROOM, -18, 11);
  const columns = across.length - 1;
  const rows = down.length - 1;
  for (let row = 0; row <= rows; row += 1)
    for (let column = 0; column <= columns; column += 1) {
      const x = across[column]!;
      const z = down[row]!;
      const d = 0.4;
      const sx = shapeAt(x - d, z) - shapeAt(x + d, z);
      const sz = shapeAt(x, z - d) - shapeAt(x, z + d);
      const length = Math.hypot(sx, 2 * d, sz);
      const rim = row === 0 || column === 0 || row === rows || column === columns;
      const y = shapeAt(x, z) - (rim ? 1.5 : 0);
      shape.vertex([x, y, z - MIDDLE], [sx / length, (2 * d) / length, sz / length]);
      if (row === 0 || column === 0) continue;
      const here = row * (columns + 1) + column;
      const before = here - columns - 1;
      shape.triangle(before - 1, here - 1, here).triangle(before - 1, here, before);
    }
  const mesh: ObjectMesh = shape.build();
  return { mesh, width: 2 * HALF_WIDTH, depth: FRONT - BACK, height: HEIGHT, windows: [] };
}

let shapeVolume = 0;

/** Size of a heap against the shape, from what lies on it. */
function scaleOf(cubicMeters: number): number {
  if (shapeVolume === 0)
    for (let x = -HALF_WIDTH; x <= HALF_WIDTH; x += 2)
      for (let z = BACK; z <= FRONT; z += 2) shapeVolume += Math.max(0, shapeAt(x, z, 0)) * 4;
  return Math.cbrt(cubicMeters / shapeVolume);
}

export interface Lookout {
  /** Edge of the heap. */
  x: number;
  /** The ground below it. */
  y: number;
  z: number;
  /** Direction in which one looks at the town from there, as an angle around y. */
  heading: number;
  /** Middle of the town. */
  middle: { x: number; y: number; z: number };
}

/** Where the heap stands as an object, once it has this size. */
export function heapAt({ x, z, heading }: Lookout, scale: number, ground: Ground) {
  const back = MIDDLE * scale;
  const at = { x: x + Math.sin(heading) * back, z: z + Math.cos(heading) * back };
  return { ...at, y: ground(at.x, at.z), heading, scale };
}

/** Something that the heap must not bury, with half its size. */
export interface Neighbor {
  x: number;
  y: number;
  z: number;
  radius: number;
  home: boolean;
}

/** Smallest turn from one direction to another, in radians. */
function turnBetween(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/** Directions beside the middle of the view in which water is looked for, in radians. */
const LOOKS = [-0.48, -0.36, -0.24, -0.12, 0, 0.12, 0.24, 0.36, 0.48];
/** From where to where along each of them, in meters, and by how much one step is longer. */
const LOOK = { from: 16, to: 1300, longer: 1.3 };
/** Height of the water in the picture from which on a view has enough of it: 3.5 degrees. */
const ENOUGH_SEA = 0.061;
/**
 * What a view without the sea costs, against the costs in `chooseLookout`. It decides between places
 * that are much alike. The giant and the windows of the homes count for more.
 */
const NO_SEA = 1.2;

/** How much of the view of an eye that looks at a town is water, from 0 to 1 for enough of it. */
function seaInView(
  eye: { x: number; y: number; z: number },
  heading: number,
  groundAt: (x: number, z: number) => { y: number; wet?: boolean },
): number {
  let sum = 0;
  for (const aside of LOOKS) {
    const [sx, sz] = [Math.sin(heading + aside), Math.cos(heading + aside)];
    // What lies below the edge of the picture does not count.
    let horizon = -0.35;
    for (let far = LOOK.from; far < LOOK.to; far *= LOOK.longer) {
      const { y, wet } = groundAt(eye.x + sx * far, eye.z + sz * far);
      const rise = (y - eye.y) / far;
      if (rise <= horizon) continue;
      if (wet) sum += rise - horizon;
      horizon = rise;
    }
  }
  return clamp(sum / LOOKS.length / ENOUGH_SEA, 0, 1);
}

/**
 * Finds a place for the heap: near the town but in nobody's way, on firm ground, where one sees
 * the front windows of the homes, with the last light of the day beside the town. Where there is a
 * sea, whoever sits there wants to watch it as well.
 */
export const chooseLookout = (...town: Parameters<typeof lookoutInSteps>): Lookout | null =>
  atOnce(lookoutInSteps(...town));

/** The same, with room for a picture after every direction that is tried. */
export function* lookoutInSteps(
  town: readonly Neighbor[],
  front: number,
  /** Direction of the evening light as an angle around y, or null without a star. */
  glow: number | null,
  firmAt: (x: number, z: number) => { y: number; firm: boolean; wet?: boolean },
  /** Direction in which a giant stands. It belongs into the view, whatever the evening does. */
  giant: number | null = null,
  /** Size of the heap in the end, if there is a sea to watch from it. */
  bySea: number | null = null,
): Generator<void, Lookout | null> {
  const homes = town.filter(({ home }) => home);
  if (homes.length === 0) return null;
  const middle = { x: 0, y: 0, z: 0 };
  for (const { x, y, z } of homes) {
    middle.x += x / homes.length;
    middle.y += y / homes.length;
    middle.z += z / homes.length;
  }
  let best: Lookout | null = null;
  let least = Infinity;
  for (let i = -26; i <= 26; i += 1) {
    const aside = i * 0.12;
    const angle = front + aside;
    const [sx, sz] = [Math.sin(angle), Math.cos(angle)];
    let reach = 0;
    for (const { x, z, radius } of town) {
      const across = Math.abs((x - middle.x) * sz - (z - middle.z) * sx);
      if (across < HALF_WIDTH + radius)
        reach = Math.max(reach, (x - middle.x) * sx + (z - middle.z) * sz + radius);
    }
    for (const extra of [0, 45, 90, 150]) {
      yield;
      const distance = Math.max(165, reach + 62) + extra;
      const x = middle.x + sx * distance;
      const z = middle.z + sz * distance;
      const { y, firm } = firmAt(x, z);
      if (!firm) continue;
      // The ramp needs room as well.
      const open = [0, 45, 90, 135].every((back) =>
        town.every(
          (p) => Math.hypot(p.x - x - sx * back, p.z - z - sz * back) > p.radius + (back ? 26 : 44),
        ),
      );
      if (!open) continue;
      // From in front, one sees every window. From the side, one sees how deep the streets are.
      let cost = Math.abs(Math.abs(aside) - 0.5) * 0.7 + Math.max(0, Math.abs(aside) - 1.2) * 2;
      if (giant !== null) {
        // Farther aside, a narrow picture would cut it off.
        const beside = Math.abs(turnBetween(angle + Math.PI, giant));
        cost += 2 * Math.abs(beside - 0.16) + 14 * Math.max(0, beside - 0.22);
      }
      if (giant === null && glow !== null)
        cost += Math.abs(Math.abs(turnBetween(angle + Math.PI, glow)) - 0.45);
      cost += distance * 0.0012 + Math.abs(y - middle.y) * 0.02;
      if (cost >= least) continue;
      // On a slope, the higher side of the heap would stand between the eye and the town.
      let highest = y;
      for (const across of [-24, 24])
        for (const ahead of [0, 35])
          highest = Math.max(
            highest,
            firmAt(x - sx * ahead + sz * across, z - sz * ahead - sx * across).y,
          );
      cost += Math.max(0, highest - y - RISE) * 0.25;
      if (bySea !== null && cost < least) {
        const eye = { x, y: y + HEIGHT * bySea + EYE_HEIGHT, z };
        cost += NO_SEA * (1 - seaInView(eye, angle + Math.PI, firmAt));
      }
      if (cost < least) {
        least = cost;
        best = { x, y, z, heading: angle + Math.PI, middle };
      }
    }
  }
  return best;
}

/** Rise of the ground around the edge that still leaves the town in view, in meters. */
const RISE = 1.5;

/** Nobody digs for what stands on feet or stakes, or hangs in the air. */
const digsFor = (kind: StructureKind): boolean => STRUCTURE_TYPES[kind].footing === 'ground';

/** How large the heap is on any day of a finished run, against the shape. */
export function heapGrowth(
  state: ColonyState,
  /** Ground that a structure covers, in square meters. */
  groundOf: (structure: ColonyState['structures'][number]) => number,
): (day: number) => number {
  const loads = state.structures.map((structure) => ({
    day: structure.builtDay,
    amount: digsFor(structure.kind) ? groundOf(structure) * DUG_DEPTH : 0,
  }));
  state.history.forEach(({ day, population }, i) => {
    const next = state.history[i + 1];
    if (next)
      loads.push({
        day: next.day,
        amount: ((population * (next.day - day)) / DAYS_PER_YEAR) * WASTE_CUBIC_METERS,
      });
  });
  loads.sort((a, b) => a.day - b.day);
  let sum = 0;
  const sums = loads.map(({ day, amount }) => ({ day, sum: (sum += amount) }));
  return (day) => {
    const after = sums.findIndex((one) => one.day > day);
    const at = after < 0 ? sums.length : after;
    const before = sums[at - 1] ?? { day: 0, sum: 0 };
    const next = sums[at];
    // Loads come one after the other, so the heap never jumps.
    const share = next ? (day - before.day) / Math.max(1, next.day - before.day) : 0;
    return scaleOf(before.sum + (next ? next.sum - before.sum : 0) * clamp(share, 0, 1));
  };
}

/** From the origin of the shape to the edge of a heap of this size, in meters. */
function edgeOf(scale: number): number {
  const top = shapeAt(0, 0);
  let edge = RAMP.edge;
  const fallen = (at: number): number => (top - shapeAt(0, at)) * scale;
  while (edge < FRONT && fallen(edge) < EDGE_DROP) edge += 0.1;
  // Between two of these steps, or the eye would jump by one now and then while the heap grows.
  const [before, after] = [fallen(edge - 0.1), fallen(edge)];
  if (edge > RAMP.edge && after > EDGE_DROP) edge -= (0.1 * (after - EDGE_DROP)) / (after - before);
  return edge * scale;
}

/** Height of the ground at a place, in meters. The heap lies on it as it is. */
export type Ground = (x: number, z: number) => number;

/** A place on the heap, `right` of the middle and `back` from its edge, in meters. */
export function placeOnHeap(
  lookout: Lookout,
  scale: number,
  right: number,
  back: number,
  ground: Ground,
): { x: number; y: number; z: number } {
  const { x, z, heading } = lookout;
  const ahead = edgeOf(scale) - back;
  const at = {
    x: x + Math.sin(heading) * ahead - Math.cos(heading) * right,
    z: z + Math.cos(heading) * ahead + Math.sin(heading) * right,
  };
  return { ...at, y: heightWithHeap(lookout, scale, at.x, at.z, ground) };
}

/** Height of the ground at a place, with what the heap lays on it there, in meters. */
export function heightWithHeap(
  { x, z, heading }: Lookout,
  scale: number,
  atX: number,
  atZ: number,
  ground: Ground,
): number {
  const [dx, dz] = [atX - x, atZ - z];
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const heap = shapeAt((dx * cos - dz * sin) / scale, (dx * sin + dz * cos) / scale);
  return ground(atX, atZ) + Math.max(0, heap * scale);
}

/** Stones that came up with the soil and rolled out of it, as rows of right, back, and size. */
const STONES = [
  [-3.9, 1.6, 0.5],
  [-3.3, 2.3, 0.2],
  [-1.1, 1.2, 0.34],
  [0.9, 2.7, 0.15],
  [1.9, 1.5, 0.27],
  [2.3, 2.2, 0.13],
  [3.6, 2.9, 0.62],
  [4.4, 2.4, 0.26],
  [9.5, -5, 1.1],
  [-11, -6, 0.7],
  [4, -13, 1.3],
  [-4.5, -17, 0.8],
] as const;

/**
 * Blocks that rolled down to the foot when their load went over the edge. The largest ones roll
 * farthest. Rows of an angle from the front in radians, how far beyond the steep part, and size,
 * both in meters on a heap of the full size.
 */
const ROLLED = [
  [-1.7, 1.5, 0.8],
  [-1.42, 4.5, 1.3],
  [-1.32, 3.1, 0.5],
  [-0.96, 0.5, 0.7],
  [-0.74, 6.2, 1.6],
  [-0.69, 4.4, 0.6],
  [-0.6, 3.6, 0.9],
  [-0.31, 1.2, 0.5],
  [-0.08, 2.9, 1.1],
  [-0.03, 1.4, 0.6],
  [0.22, 7.4, 1.5],
  [0.27, 5.6, 0.7],
  [0.55, 0.8, 0.8],
  [0.92, 3.8, 1.2],
  [0.98, 2.3, 0.5],
  [1.36, 5.1, 1.4],
  [1.62, 1.1, 0.7],
] as const;

/** The stones on a heap of this size and around it. */
export function stonesOn(lookout: Lookout, scale: number, ground: Ground) {
  const stone = (
    at: { x: number; y: number; z: number },
    size: number,
    i: number,
    deep: number,
  ) => ({
    ...at,
    ...{ y: at.y - size * deep, heading: i * 2.4, scale: size, variant: i % BOULDER_VARIANTS },
  });
  const { x, z, heading } = lookout;
  // The loads fan out from here.
  const radius = 6.4 + HEIGHT / REPOSE;
  return [
    ...STONES.map(([right, back, size], i) =>
      stone(placeOnHeap(lookout, scale, right, back, ground), size, i, 0.1),
    ),
    ...ROLLED.map(([angle, beyond, size], i) => {
      const out = (radius + beyond) * scale;
      const ahead = (RAMP.edge - 6) * scale;
      const at = {
        x: x + Math.sin(heading) * ahead + Math.sin(heading + angle) * out,
        z: z + Math.cos(heading) * ahead + Math.cos(heading + angle) * out,
      };
      const y = heightWithHeap(lookout, scale, at.x, at.z, ground);
      return stone({ ...at, y }, size * Math.min(scale, 1), i + STONES.length, 0.2);
    }),
  ];
}

/** How far behind the edge somebody stands on a heap of this size, in meters. */
export function standingBack({ x, y, z, middle }: Lookout, scale: number): number {
  // As far back that a strip of the heap is in the picture, on every planet the same.
  const look = Math.atan2(
    y + shapeAt(0, 0) * scale + EYE_HEIGHT - middle.y,
    Math.hypot(middle.x - x, middle.z - z),
  );
  const wanted = (EYE_HEIGHT + EDGE_DROP) / Math.tan(clamp(look, 0, 0.3) + EDGE_BELOW);
  // On a small heap that would be behind the top, with the town out of sight.
  return Math.min(wanted, TOP_LENGTH * scale);
}

/** How far from the edge the ground comes into sight for somebody who stands there, in meters. */
export function seenFrom(lookout: Lookout, scale: number): number {
  const back = Math.max(1, standingBack(lookout, scale));
  const eye = shapeAt(0, 0) * scale + EYE_HEIGHT;
  return (eye * back) / (EYE_HEIGHT + EDGE_DROP) - back;
}

/** Eyes of somebody, and what they look at. */
export interface Stand {
  eye: [number, number, number];
  target: [number, number, number];
}

/** Somebody who stands on a heap of this size and looks at the town. */
export function standOn(lookout: Lookout, scale: number, ground: Ground): Stand {
  const { middle } = lookout;
  const back = standingBack(lookout, scale);
  const at = placeOnHeap(lookout, Math.max(scale, 0.03), 0, back, ground);
  return {
    eye: [at.x, at.y + EYE_HEIGHT, at.z],
    target: [middle.x, middle.y + 2, middle.z],
  };
}
