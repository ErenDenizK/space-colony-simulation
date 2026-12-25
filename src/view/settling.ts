/**
 * What stands in a town changes the ground around it: how much, and since when.
 *
 * Wind digs in front of a wall and drops sand behind it, year after year, until the drift has the
 * shape that the wind leaves alone. People shovel their doors free and tread the ground in front of
 * them. When the last of them is gone, nobody does, and the sand closes the door. This file knows
 * the rules. The formula of the shape is in `shaders/settled.ts`.
 */

import { clamp, exp, lerp, smoothstep } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';
import { doorstepOf } from './doors.ts';
import { footOf, guessedFoot, wallEndsOf, type Foot } from './foot.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import type { ObjectModel } from './objects/model.ts';
import type { Placement } from './settlement.ts';
import type { Lying } from './traces.ts';

/** Something that stands in the wind. Lengths are in meters. */
export interface Obstacle {
  x: number;
  z: number;
  heading: number;
  halfWidth: number;
  halfDepth: number;
  /** Radius of its corners, as a share of half its shorter side. */
  round: number;
  height: number;
  /** Differs from thing to thing, so that no two drifts are alike. */
  chance: number;
  /** How far its drift has grown, from 0 to 1. */
  grown: number;
  /** How far it lies under what nobody has cleared away, from 0 to 1. */
  buried: number;
  isStone: boolean;
  /**
   * How much soil lies against it on all sides, from 0 to 1. People push it against a wall, and
   * small impacts throw it against a stone.
   */
  banked: number;
}

/** Ground in front of a door, kept free and trodden as long as somebody goes in and out. */
export interface Doorstep {
  x: number;
  z: number;
  heading: number;
  radius: number;
  /** How much people still use it, from 0 to 1. */
  used: number;
}

/**
 * Level ground that people made before they built. On a slope, they dug on its upper side and
 * filled the lower one, so nothing hangs in the air.
 */
export interface Pad {
  /** Where the thing stands. The level of the ground there is the level of the pad. */
  x: number;
  z: number;
  heading: number;
  halfWidth: number;
  halfDepth: number;
  /** How steeply the open ground rises along x and z, in meters per meter. */
  slope: readonly [number, number];
}

export interface Settling {
  pads: Pad[];
  obstacles: Obstacle[];
  doorsteps: Doorstep[];
  /** What disasters have left. */
  traces: readonly Lying[];
  /** Whether the foot of something is only a guess, because its mesh has not arrived. */
  isRough: boolean;
}

/** What the picture knows about a thing on one day. */
export interface Standing {
  /** How far it has risen, from 0 to 1. */
  risen: number;
  /** Since when it has stood there. Rocks have always been there. */
  years: number;
  /** See `Neglect`. */
  neglect: number;
  /** How steeply the ground rises below it along x and z, in meters per meter. */
  slope: readonly [number, number];
}

/** Below this, no gust ever keeps sand moving. Matches the ripples of `deriveFooting`. */
const LEAST_REACH = 0.25;
/** How far a thing has risen, from 0 to 1, when the ground around it begins to settle. */
export const SETTLES_FROM = 0.3;
/** Years in which a drift grows to two thirds where gusts just reach the wind that lifts sand. */
const DRIFT_YEARS = 3;

/** What only passes by, hangs in the air, or is ground itself. */
const PASSING = new Set<ObjectKind>([
  'lifting-envelope',
  'platform',
  'pulpit',
  'mooring',
  'plumb-line',
  'hanging',
  'gangway',
  'landing-ship',
  'person',
  'walker',
  'rover',
  'sitter',
  'spoil-heap',
]);

/** What people heap soil against where no air protects them. */
const SHIELDED = new Set<ObjectKind>(['house', 'reactor', 'clinic', 'school', 'battery-bank']);

/** Things without a door that people still walk up to: how far they tread the ground, in meters. */
const VISITED: Partial<Record<ObjectKind, number>> = {
  reactor: 5,
  'heat-well': 4,
  'battery-bank': 4,
  greenhouse: 3,
};

/** Share of its final shape that a drift has reached after some years. 0 where no sand flies. */
export function driftAfter(years: number, { windReach, loose }: Footing): number {
  if (windReach <= LEAST_REACH || years <= 0) return 0;
  const moves =
    smoothstep(LEAST_REACH, LEAST_REACH + 0.1, windReach) * smoothstep(0.05, 0.4, loose);
  return moves * (1 - exp((-years * windReach) / DRIFT_YEARS));
}

/** Where people step out of a thing or walk up to it, and how far around they tread the ground. */
export function doorOf(p: Placement): Omit<Doorstep, 'used'> | null {
  const visited = VISITED[p.kind];
  const step = doorstepOf(p);
  if (step) return { ...step, radius: visited ?? (p.kind === 'house' ? 3.2 : 5) };
  if (!visited) return null;
  const { heading, scale } = p;
  const ahead = (0.36 * objectModel(p.kind, p.variant).depth + 1.2) * scale;
  return {
    x: p.x + Math.sin(heading) * ahead,
    z: p.z + Math.cos(heading) * ahead,
    heading,
    radius: visited,
  };
}

/**
 * What many feet do to this ground: how deep they press a way into it, and how high its rim stands,
 * both in meters. One step goes in as deep as `sinkMillimeters`, and a way about three times that.
 * Where wind moves the ground, it fills every hollow between two walks, so a trench with sharp
 * edges lasts only in calm air.
 */
export function treadOf(footing: Footing): { depth: number; rim: number } {
  const { sinkMillimeters, loose, holdsEdges, snow } = footing;
  const pressed = clamp(0.004 + (3 * sinkMillimeters * loose) / 1_000, 0.004, 0.3);
  const filled = driftAfter(Infinity, footing);
  return {
    depth: pressed * lerp(1, 0.4, filled),
    // Snow gives way below a foot, where soil has to move aside.
    rim: pressed * lerp(0.35, 0.7, holdsEdges) * lerp(1, 0.4, snow) * lerp(1, 0.25, filled),
  };
}

/** The last piece of a wall that runs out into the ground, in meters. */
const WALL_END = { halfWidth: 0.7, halfDepth: 0.35, height: 1.1 };

/**
 * What lies at the thin ends of a wall of earth. Whoever rams a wall heaps soil over them, or the
 * wind would get below it. That soil lies there on every world, so it does not wait for a drift.
 */
const heapsAt = (p: Placement, model: ObjectModel, wall: Obstacle): Obstacle[] =>
  wallEndsOf(model).map(([side, ahead]) => {
    const right = side - Math.sign(side) * WALL_END.halfWidth;
    const [sin, cos] = [Math.sin(p.heading), Math.cos(p.heading)];
    return {
      ...wall,
      ...WALL_END,
      x: p.x + (cos * right + sin * ahead) * p.scale,
      z: p.z + (cos * ahead - sin * right) * p.scale,
      banked: 1,
    };
  });

/** Where the foot of a thing is, and how large. */
function standingOn(
  p: Placement,
  { across, along, round, height }: Foot,
): Pick<
  Obstacle,
  'x' | 'z' | 'heading' | 'halfWidth' | 'halfDepth' | 'round' | 'height' | 'chance'
> {
  const [sin, cos] = [Math.sin(p.heading), Math.cos(p.heading)];
  const right = ((across[0] + across[1]) / 2) * p.scale;
  const ahead = ((along[0] + along[1]) / 2) * p.scale;
  return {
    x: p.x + cos * right + sin * ahead,
    z: p.z + cos * ahead - sin * right,
    heading: p.heading,
    halfWidth: ((across[1] - across[0]) / 2) * p.scale,
    halfDepth: ((along[1] - along[0]) / 2) * p.scale,
    round,
    height: height * p.scale,
    // Its place decides, so a thing keeps its drift when others come and go.
    chance: Math.abs(Math.sin(p.x * 12.9898 + p.z * 78.233) * 43758.5453) % 1,
  };
}

/**
 * How high a skirt lies around a stone, from 0 to 1. Without air, small impacts grind the stone and
 * throw the ground about, the same on every side (Ruesch and Wöhler 2021,
 * https://arxiv.org/abs/2109.00052).
 */
const skirtOf = ({ windReach, loose }: Footing): number =>
  windReach === 0 ? smoothstep(0.05, 0.4, loose) : 0;

/** What lies around a stone that has been there since long before anybody came. */
export const stoneInWind = (p: Placement, model: ObjectModel, footing: Footing): Obstacle => ({
  ...standingOn(p, guessedFoot(model)),
  grown: driftAfter(Infinity, footing),
  buried: 0,
  isStone: true,
  banked: skirtOf(footing),
});

/** What all that stands in a town does to its ground on one day. */
export function settlingOf(
  placements: readonly Placement[],
  standing: (row: number) => Standing,
  footing: Footing,
  traces: readonly Lying[] = [],
): Settling {
  const pads: Pad[] = [];
  const obstacles: Obstacle[] = [];
  const doorsteps: Doorstep[] = [];
  let isRough = false;
  // Where the wind brings nothing, people push soil against their walls: a little against the cold,
  // and under a bare sky as much as they can, against rays and small impacts.
  const shielded = (1 - driftAfter(Infinity, footing)) * (footing.windReach === 0 ? 1 : 0.45);
  placements.forEach((p, row) => {
    const { risen, years, neglect, slope } = standing(row);
    if (risen < SETTLES_FROM) return;
    const isStone = p.kind === 'boulder';
    const model = objectModel(p.kind, p.variant);
    const measured = isStone || p.kind === 'stone' ? guessedFoot(model) : footOf(model);
    isRough ||= measured === undefined;
    const door = doorOf(p);
    const used = 1 - smoothstep(0.02, 0.5, neglect);
    if (door) doorsteps.push({ ...door, used });
    const foot = measured === undefined ? guessedFoot(model) : measured;
    if (!foot || PASSING.has(p.kind)) return;
    if (!isStone && p.kind !== 'stone')
      pads.push({
        x: p.x,
        z: p.z,
        heading: p.heading,
        // Its steps and ropes need firm ground as well.
        halfWidth: 0.46 * model.width * p.scale,
        halfDepth: 0.5 * model.depth * p.scale,
        slope,
      });
    const grown = driftAfter(years, footing) * risen;
    const stands = standingOn(p, foot);
    obstacles.push({
      ...stands,
      grown,
      buried: isStone ? 0 : grown * neglect,
      isStone,
      banked: isStone
        ? skirtOf(footing)
        : SHIELDED.has(p.kind)
          ? shielded * (0.7 + 0.3 * stands.chance)
          : 0,
    });
    obstacles.push(...heapsAt(p, model, obstacles.at(-1)!));
  });
  return { pads, obstacles, doorsteps, traces, isRough };
}

/** How wide the bank around a pad is, in meters, where the ground lies so far above or below it. */
const bankWidth = (level: number): number => 1.2 + 2 * Math.abs(level);

/** Farther than this beside a pad, its bank has ended, in meters. */
export const PAD_BANK = 12;
/** How far a pad and its bank reach from its middle, in meters. */
const padReach = (pad: Pad): number => pad.halfWidth + pad.halfDepth + PAD_BANK;

/** Width of the cells in which pads are found quickly, in meters. */
const CELL = 32;
const cellOf = (i: number, k: number): number => i * 65_536 + k;
const cells = new WeakMap<readonly Pad[], ReadonlyMap<number, readonly Pad[]>>();

/** The pads around each cell. Everybody outside asks for the ground at every step. */
function cellsOf(pads: readonly Pad[]): ReadonlyMap<number, readonly Pad[]> {
  const known = cells.get(pads);
  if (known) return known;
  const found = new Map<number, Pad[]>();
  for (const pad of pads) {
    const reach = padReach(pad);
    const last = (at: number): number => Math.floor((at + reach) / CELL);
    for (let i = Math.floor((pad.x - reach) / CELL); i <= last(pad.x); i += 1)
      for (let k = Math.floor((pad.z - reach) / CELL); k <= last(pad.z); k += 1) {
        const list = found.get(cellOf(i, k));
        if (list) list.push(pad);
        else found.set(cellOf(i, k), [pad]);
      }
  }
  cells.set(pads, found);
  return found;
}

/**
 * How far people have dug or filled the ground at a place, in meters. The same as in the shader.
 * The list must not change after the first question about it.
 */
export function padLift(pads: readonly Pad[], x: number, z: number): number {
  let lift = 0;
  const near = cellsOf(pads).get(cellOf(Math.floor(x / CELL), Math.floor(z / CELL)));
  for (const pad of near ?? []) {
    const [dx, dz] = [x - pad.x, z - pad.z];
    const reach = padReach(pad);
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
    const [sin, cos] = [Math.sin(pad.heading), Math.cos(pad.heading)];
    const away = Math.hypot(
      Math.max(Math.abs(cos * dx - sin * dz) - pad.halfWidth, 0),
      Math.max(Math.abs(sin * dx + cos * dz) - pad.halfDepth, 0),
    );
    const level = -(dx * pad.slope[0] + dz * pad.slope[1]);
    lift += level * (1 - smoothstep(0, bankWidth(level), away));
  }
  return lift;
}

/** How high loose ground lies against every wall, and how far it runs out, both in meters. */
export interface Bank {
  height: number;
  reach: number;
  /** How much of it is snow, from 0 to 1. Snow piles up higher in the lee, and farther. */
  snow: number;
}

/**
 * What has gathered along a wall on its own. Snow falls there and stays, and deep powder leans on
 * whatever stands in it. Under a crust it holds a steeper and a wider bank.
 */
export function bankOf({ snow, crusted, sinkMillimeters }: Footing): Bank {
  const deep = smoothstep(30, 250, sinkMillimeters);
  return {
    height: clamp(0.1 + 0.2 * snow + 0.13 * deep, 0.08, 0.45),
    reach: 0.4 + 0.9 * snow + 0.4 * crusted,
    snow,
  };
}

/** How much rain drips from the roofs, from 0 to 1. */
export function rainOf({ liquid, wet }: Footing): number {
  return liquid === null ? 0 : clamp(smoothstep(0.02, 0.3, wet), 0, 1);
}
