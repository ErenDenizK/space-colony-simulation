/**
 * What stands in a town changes the ground around it: how much, and since when.
 *
 * Wind digs in front of a wall and drops sand behind it, year after year, until the drift has the
 * shape that the wind leaves alone. People shovel their doors free and tread the ground in front of
 * them. When the last of them is gone, nobody does, and the sand closes the door. This file knows
 * the rules. The formula of the shape is in `shaders/settled.ts`.
 */

import { DAYS_PER_YEAR } from '../core/colony/types.ts';
import { clamp, exp, lerp, smoothstep } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';

import { contactOf, isExact } from './contact.ts';
import { doorstepOf } from './doors.ts';
import { footOf, guessedFoot, wallEndsOf } from './foot.ts';
import { blastsOf } from './landing.ts';
import { yearsOf } from './neglect.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import type { ObjectModel } from './objects/model.ts';
import { outlineOf, type Contact, type Foot } from './objects/outline.ts';
import type { Placement } from './settlement.ts';
import { indoorsOf, sillsOf, type Indoors, type OpenGround, type Sill } from './sills.ts';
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
  /** Share of the ground there that feet have pressed since the wind last wiped it, from 0 to 1. */
  worn: number;
  /** Whether people step down there from a floor. Otherwise they only walk up to something. */
  isStep: boolean;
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
  /** How far the thing has sunk in, drawn as ground that rises around it, in meters. */
  sunk: number;
  /** How wide its bank may be at most, in meters, because of what stands beside it. */
  bank?: number;
  /** Whether machines have cleared it: no slab of rock and no puddle is left there. */
  isCleared?: boolean;
}

/** What stands on the ground, and how that ground is used. */
export interface Touching {
  x: number;
  z: number;
  heading: number;
  scale: number;
  contact: Contact;
  /** How far its drifts have grown, from 0 to 1. */
  grown: number;
  /** How often somebody walks around it, against the ways of one house to the square. */
  visited: number;
  /** How high the ground may come inside its walls, or null if it has no floor of its own. */
  indoors: Indoors | null;
}

export interface Settling {
  /** For each placement, how much is left of the last prints before it. See `Traces`. */
  fresh: number[];
  pads: Pad[];
  obstacles: Obstacle[];
  doorsteps: Doorstep[];
  touching: Touching[];
  /** How high the ground may lie in front of each window and door. */
  sills: Sill[];
  /** What disasters have left, and the engines of the first ship. */
  traces: readonly Lying[];
  /** Whether the foot of something is only a guess, because its mesh has not arrived. */
  isRough: boolean;
  /** Models of which it is not known yet exactly where they touch the ground. */
  vague: ObjectModel[];
  /** How many different models can touch the ground here, also those that nobody has built yet. */
  kinds: number;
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
  // It is part of the house on the same spot, which has settled already.
  'grown',
  // Its feet stand in the ground that is there.
  'beside',
  'remains',
  'walker',
  'rover',
  'sitter',
  'spoil-heap',
  // Each stake has a foot of its own.
  'stakes',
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

/**
 * How often somebody walks around a thing, against the walks from one house to the square. Whoever
 * mends, cleans, or loads it has to go there. Whatever is not in the list gets a few such visits.
 */
const AROUND: Partial<Record<ObjectKind, number>> = {
  house: 0.12,
  stone: 0.03,
  mast: 0.08,
  'wind-turbine': 0.08,
  'solar-field': 0.1,
  greenhouse: 0.3,
  workshop: 0.4,
  foundry: 0.4,
  'stores-rack': 0.4,
  'landing-pad': 0.3,
};
const SOMETIMES = 0.2;

/** Share of its final shape that a drift has reached after some years. 0 where no sand flies. */
export function driftAfter(years: number, { windReach, loose }: Footing): number {
  if (windReach <= LEAST_REACH || years <= 0) return 0;
  const moves =
    smoothstep(LEAST_REACH, LEAST_REACH + 0.1, windReach) * smoothstep(0.05, 0.4, loose);
  return moves * (1 - exp((-years * windReach) / DRIFT_YEARS));
}

/** Where people step out of a thing or walk up to it, and how far around they tread the ground. */
export function doorOf(p: Placement): Omit<Doorstep, 'used' | 'worn'> | null {
  const visited = VISITED[p.kind];
  const step = doorstepOf(p);
  if (step) return { ...step, radius: visited ?? (p.kind === 'house' ? 3.2 : 5), isStep: true };
  if (!visited) return null;
  const { heading, scale } = p;
  const ahead = (0.36 * objectModel(p.kind, p.variant).depth + 1.2) * scale;
  return {
    x: p.x + Math.sin(heading) * ahead,
    z: p.z + Math.cos(heading) * ahead,
    heading,
    radius: visited,
    isStep: false,
  };
}

/** Walks a day over the way from one house to the square, there and back. */
export const WALKS_A_DAY = 10;
/** Whoever walks there afterwards wipes out what is older than this, in days. */
const LONG_AGO = 30;

/** What weight does to the ground. Lengths are in meters. */
export interface Treading {
  /** How deep many feet press a way into the ground, and how high its rim stands. */
  depth: number;
  rim: number;
  /** How deep feet that turn and wait dig the ground in front of a step. */
  bowl: number;
  /** How high the ground stands around the foot of something heavy. */
  sink: number;
  /** Walks from one house to the square since wind last wiped out what they left. */
  walks: number;
  /** The same for the ground itself, which stays pressed when the prints are gone. */
  pressing: number;
}

/** Pressed ground remembers at least so many days, however fast rain and wind wipe out prints. */
const PRESSED_DAYS = 1.5;

/**
 * Share of a way that so many walks have pressed. The same as in the shader. It keeps growing for
 * hundreds of walks, so the middle of a busy way still differs from its sides.
 */
export const trampled = (walks: number): number => walks / (walks + 13);

/**
 * What many feet do to this ground. One step goes in as deep as `sinkMillimeters`, and a way more
 * than three times that. Wind fills a way all the time, and feet clear it again. So how deep it is
 * and whether it has a rim depend on how many walk there before a print is gone.
 */
export function treadOf(footing: Footing): Treading {
  const { sinkMillimeters, loose, holdsEdges, snow, wet, printDays } = footing;
  const boot = sinkMillimeters / 1_000;
  // Drawn deeper than it is where a boot goes in at all. A centimeter would not be seen.
  const shown = 0.012 * smoothstep(0.001, 0.008, boot);
  const walks = WALKS_A_DAY * Math.min(printDays, LONG_AGO);
  const kept = trampled(3 * walks);
  // A trench in windy ground would look like a ditch in front of every window.
  const deepest = lerp(0.3, 0.12, driftAfter(Infinity, footing));
  const depth = clamp(0.004 + shown + 3.5 * boot * loose, 0.004, deepest) * lerp(0.4, 1, kept);
  return {
    depth,
    // Snow gives way below a foot, where soil has to move aside.
    rim: depth * lerp(0.25, 0.5, holdsEdges) * lerp(1, 0.4, snow) * lerp(0.25, 1, kept),
    bowl: Math.min(0.006 + 1.9 * depth + 0.02 * wet, 0.17),
    // A house stands on few feet, and each presses several times as hard as a boot.
    sink: clamp(0.003 + shown + 4 * boot * loose, 0.003, 0.13),
    walks,
    pressing: Math.max(walks, WALKS_A_DAY * PRESSED_DAYS),
  };
}

/** What is left of the work of feet once nobody comes any more, from 1 to 0. */
export interface Traces {
  /** Single prints. The next wind wipes them out. */
  prints: number;
  /** The hollow before a step. It is narrow and deep, so whatever flies by falls into it. */
  bowl: number;
  /** Ways. Pressed ground stays harder than the rest for years, also below what covers it. */
  way: number;
}

/** Wind and rain need at least so long to take back half of a way. */
const WAY_YEARS = 4;

/** What a world has left of all tracks after some years in which nobody walked there. */
export function tracesAfter(years: number, { printDays }: Footing): Traces {
  const wayDays = Math.max(30 * printDays, WAY_YEARS * DAYS_PER_YEAR);
  const days = Math.max(years, 0) * DAYS_PER_YEAR;
  const left = (half: number): number => 1 / (1 + (days / half) ** 1.5);
  return { prints: exp(-days / printDays), bowl: left(wayDays / 3), way: left(wayDays) };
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
    // No two people heap alike, and the wind has not left two heaps the same since.
    const lot = Math.abs(Math.sin(right * 7.13 + wall.chance * 91.7) * 4375.85) % 1;
    const size = 0.55 + 0.8 * lot;
    return {
      ...wall,
      halfWidth: WALL_END.halfWidth * (1.3 - 0.5 * lot),
      halfDepth: WALL_END.halfDepth * size,
      height: WALL_END.height * size,
      chance: lot,
      x: p.x + (cos * right + sin * ahead) * p.scale,
      z: p.z + (cos * ahead - sin * right) * p.scale,
      banked: 1,
    };
  });

/** Room that people keep free around their things beside a house, and how high soil lies there. */
const CLEARED = { around: 0.05, ahead: 0.25, most: 0.18, left: 0.5 };

/** Whoever keeps something beside the house clears the drift of the house away from it. */
const clearedAround = (p: Placement, model: ObjectModel, used: number): Sill => ({
  x: p.x + 0.5 * CLEARED.ahead * Math.sin(p.heading),
  z: p.z + 0.5 * CLEARED.ahead * Math.cos(p.heading),
  heading: p.heading,
  halfWidth: model.width / 2 + CLEARED.around,
  halfDepth: model.depth / 2 + CLEARED.around + 0.5 * CLEARED.ahead,
  most: CLEARED.most + CLEARED.left * (1 - used),
  slope: [0, 0],
  heap: 0,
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
  ground: OpenGround = () => 0,
): Settling {
  const pads: Pad[] = [];
  const obstacles: Obstacle[] = [];
  const doorsteps: Doorstep[] = [];
  const touching: Touching[] = [];
  const sills: Sill[] = [];
  const fresh = placements.map(() => 1);
  const vague = new Set<ObjectModel>();
  const kinds = new Set<ObjectModel>();
  const { walks, sink } = treadOf(footing);
  // As high as snow and dust lie everywhere along a wall that nobody shovels free.
  const kept = 0.6 * (bankOf(footing).height + sink);
  const lying: Lying[] = [...traces];
  let isRough = false;
  // Where the wind brings nothing, people push soil against their walls: a little against the cold,
  // and under a bare sky as much as they can, against rays and small impacts.
  const shielded = (1 - driftAfter(Infinity, footing)) * (footing.windReach === 0 ? 1 : 0.45);
  placements.forEach((p, row) => {
    const { risen, years, neglect, slope } = standing(row);
    // A piece that stands on another one does not touch the ground.
    if ((p.up ?? 0) > 0) return;
    const isStone = p.kind === 'boulder';
    const model = objectModel(p.kind, p.variant);
    if (!isStone && !PASSING.has(p.kind) && !kinds.has(model)) {
      kinds.add(model);
      // Long before somebody builds it, or the ground would change a moment after it stands.
      if (outlineOf(model)?.contact === undefined) outlineOf(model)?.request();
    }
    if (risen < SETTLES_FROM) return;
    lying.push(...blastsOf(p, years, footing));
    const measured = isStone || p.kind === 'stone' ? guessedFoot(model) : footOf(model);
    isRough ||= measured === undefined;
    const door = doorOf(p);
    const used = 1 - smoothstep(0.02, 0.5, neglect);
    const left = tracesAfter(yearsOf(neglect), footing);
    fresh[row] = left.prints;
    // At a door, everybody takes several steps on the same spot, and the house keeps off the wind.
    if (door) doorsteps.push({ ...door, used, worn: left.bowl * trampled(8 * walks) });
    const foot = measured === undefined ? guessedFoot(model) : measured;
    if (p.kind === 'beside' || p.kind === 'remains') sills.push(clearedAround(p, model, used));
    if (PASSING.has(p.kind)) return;
    const grown = driftAfter(years, footing) * risen;
    const contact = isStone ? null : contactOf(model);
    if (contact) {
      const { x, z, heading, scale } = p;
      const visited = left.way * (AROUND[p.kind] ?? SOMETIMES);
      const indoors = indoorsOf(p, contact, slope, ground);
      touching.push({ x, z, heading, scale, contact, grown, visited, indoors });
    }
    if (!isStone && !isExact(model)) vague.add(model);
    if (!foot) return;
    if (!isStone && p.kind !== 'stone')
      pads.push({
        x: p.x,
        z: p.z,
        heading: p.heading,
        // Its steps and ropes need firm ground as well.
        halfWidth: 0.46 * model.width * p.scale,
        halfDepth: 0.5 * model.depth * p.scale,
        slope,
        // Its weight presses it in. A slab that people drive over stays clear.
        sunk: Math.min(0.6 * sink, 0.06 * foot.height * p.scale),
      });
    const stands = standingOn(p, foot);
    const wall: Obstacle = {
      ...stands,
      grown,
      buried: isStone ? 0 : grown * neglect,
      isStone,
      banked: isStone
        ? skirtOf(footing)
        : SHIELDED.has(p.kind)
          ? shielded * (0.7 + 0.3 * stands.chance)
          : 0,
    };
    obstacles.push(wall, ...heapsAt(p, model, wall));
    if (isStone) return;
    const lies = Math.max(0.4 * wall.banked, 0.15 * grown) * wall.height;
    sills.push(...sillsOf(p, model, slope, ground, used, lies, kept));
  });
  keepApart(pads);
  return {
    ...{ fresh, pads, obstacles, doorsteps, touching, sills, isRough },
    traces: lying,
    vague: [...vague],
    kinds: kinds.size,
  };
}

/** How wide the bank around a pad is, in meters, where the ground lies so far above or below it. */
const bankWidth = (level: number): number => 1.2 + 2 * Math.abs(level);

/** Even between two walls that touch, the ground needs some room to go from one level to the other. */
const LEAST_BANK = 0.5;
/** In the shader, a bank wanders, so it reaches beyond its usual width by about this much. */
const WANDERS = 1.25;

/** How far a place lies outside of the lot of a pad, in meters. */
function beyondLot({ x, z, heading, halfWidth, halfDepth }: Pad, px: number, pz: number): number {
  const [sin, cos, dx, dz] = [Math.sin(heading), Math.cos(heading), px - x, pz - z];
  return Math.hypot(
    Math.max(Math.abs(cos * dx - sin * dz) - halfWidth, 0),
    Math.max(Math.abs(sin * dx + cos * dz) - halfDepth, 0),
  );
}

const cornersOf = ({ x, z, heading, halfWidth, halfDepth }: Pad): [x: number, z: number][] => {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  return [-1, 1].flatMap((a) =>
    [-1, 1].map((b): [number, number] => {
      const [right, ahead] = [a * halfWidth, b * halfDepth];
      return [x + cos * right + sin * ahead, z - sin * right + cos * ahead];
    }),
  );
};

/** A smaller lot would leave a wall without level ground below it, as a share of the lot. */
const LEAST_LOT = 0.7;

/** Draws a lot in on two of its sides where it lies over a neighbor, so that each keeps its half. */
function shareWith(pad: Pad, was: Pad, other: Pad): void {
  const [dx, dz] = [other.x - pad.x, other.z - pad.z];
  const [sin, cos] = [Math.sin(pad.heading), Math.cos(pad.heading)];
  const turned = other.heading - pad.heading;
  const [s, c] = [Math.abs(Math.sin(turned)), Math.abs(Math.cos(turned))];
  const right = was.halfWidth + other.halfWidth * c + other.halfDepth * s;
  const ahead = was.halfDepth + other.halfWidth * s + other.halfDepth * c;
  const overRight = right - Math.abs(cos * dx - sin * dz);
  const overAhead = ahead - Math.abs(sin * dx + cos * dz);
  const gives = (half: number, over: number): number =>
    clamp(half - 0.5 * over, LEAST_LOT * half, half);
  if (overRight < overAhead)
    pad.halfWidth = Math.min(pad.halfWidth, gives(was.halfWidth, overRight));
  else pad.halfDepth = Math.min(pad.halfDepth, gives(was.halfDepth, overAhead));
}

/**
 * Ends each leveled ground where the next one begins. All of them add up, so one that reached under
 * a neighbor would lift or lower it once more, and on a slope its walls would hover.
 */
function keepApart(pads: Pad[]): void {
  const lots = pads.map((pad) => ({
    ...{ pad, was: { ...pad }, corners: cornersOf(pad) },
    ...{ reach: Math.hypot(pad.halfWidth, pad.halfDepth), free: PAD_BANK * WANDERS },
  }));
  // From west to east, so that each has to be compared with those around it only.
  lots.sort((a, b) => a.was.x - b.was.x);
  const widest = Math.max(0, ...lots.map(({ reach }) => reach));
  let first = 0;
  for (const lot of lots) {
    const { pad, was, corners, reach } = lot;
    const near = PAD_BANK * WANDERS + reach + widest;
    while (lots[first]!.was.x < was.x - PAD_BANK * WANDERS - 2 * widest) first += 1;
    if (pad.slope[0] === 0 && pad.slope[1] === 0) continue;
    for (let i = first; i < lots.length; i += 1) {
      const other = lots[i]!;
      if (other.was.x > was.x + near) break;
      if (other === lot) continue;
      const apart = Math.hypot(pad.x - other.was.x, pad.z - other.was.z);
      if (apart > lot.free + reach + other.reach) continue;
      const between = Math.min(
        ...other.corners.map(([x, z]) => beyondLot(was, x, z)),
        ...corners.map(([x, z]) => beyondLot(other.was, x, z)),
      );
      if (between < LEAST_BANK && apart > 1) shareWith(pad, was, other.was);
      lot.free = Math.min(lot.free, between);
    }
    pad.bank = Math.max(LEAST_BANK, lot.free / WANDERS);
  }
}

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
    // Ground that was only cleared lies as high as before.
    if (pad.sunk === 0 && pad.slope[0] === 0 && pad.slope[1] === 0) continue;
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
    const level = pad.sunk - (dx * pad.slope[0] + dz * pad.slope[1]);
    const bank = Math.min(bankWidth(level), pad.bank ?? PAD_BANK);
    lift += level * (1 - smoothstep(0, bank, beyondLot(pad, x, z)));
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
export function bankOf(footing: Footing): Bank {
  const { snow, crusted, sinkMillimeters } = footing;
  const deep = smoothstep(30, 250, sinkMillimeters);
  // Where sand flies, the lowest edge of every wall lies under it after some years.
  const blown = driftAfter(Infinity, footing) * (1 - snow);
  return {
    height: clamp(0.1 + 0.32 * blown + 0.2 * snow + 0.13 * deep, 0.08, 0.5),
    reach: 0.4 + 0.7 * blown + 0.9 * snow + 0.4 * crusted,
    snow,
  };
}

/** How much rain drips from the roofs, from 0 to 1. */
export function rainOf({ liquid, wet }: Footing): number {
  return liquid === null ? 0 : clamp(smoothstep(0.02, 0.3, wet), 0, 1);
}
