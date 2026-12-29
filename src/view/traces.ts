/**
 * What disasters leave on the ground of a town.
 *
 * The simulation keeps one line for each fire, quake, and impact, with its day and the buildings
 * that it hit. The place of a trace follows from that line, and how long it lasts follows from the
 * world: wind, rain, and snow hide it, and without air it stays. This file knows where and how
 * long. The formula of the shapes is in `shaders/settled.ts`.
 */

import { clamp, exp, lerp } from '../core/math.ts';
import { DAYS_PER_YEAR, type ColonyState, type Structure } from '../core/colony/types.ts';
import type { Footing } from '../core/planet/footing.ts';
import { RandomStream } from '../core/random.ts';
import { breaksAcross, cracksOf } from './marks.ts';
import { passageOf } from './doors.ts';
import { objectModel } from './objects/catalog.ts';
import { driftAfter, rainOf } from './settling.ts';
import type { Placement } from './settlement.ts';
import { windowsOf } from './vents.ts';

/** Each kind of trace, with the number by which the shader knows it. A drift is 0, and a stone 1. */
export const TRACE_CODES = { crater: 2, soot: 3, crack: 4, blast: 5 } as const;
export type TraceKind = keyof typeof TRACE_CODES;

/**
 * Something that a disaster has left on the ground, or the engine of a ship. Lengths are in meters.
 */
export interface Trace {
  kind: TraceKind;
  /** The building that was hit. */
  structure: number;
  /** Days on which it was made. Later quakes open an old crack again. */
  days: readonly number[];
  x: number;
  z: number;
  /** Direction in which a crack runs, or in which soot or dust flew, as an angle around y. */
  heading: number;
  /** Radius of a crater, half the width of a crack, or that of the opening that soot came from. */
  halfWidth: number;
  /** Half the length of a crack, or how far soot or dust flew. */
  halfDepth: number;
  /** How deep it is, or 0 for a film of soot. */
  depth: number;
  /** Differs from trace to trace. */
  chance: number;
  /** Day on which people begin to level the ground here, because they build on it. */
  until?: number;
}

/** A trace as it lies there on one day. */
export interface Lying extends Trace {
  /** What the world has left of it, from 0 to 1. */
  left: number;
  /** The same for the soot in the bowl below an engine. */
  soot?: number;
}

/** Days in which a trace appears in the picture. The disaster itself takes seconds. */
const APPEARING_DAYS = 20;
const APPEARING_STEPS = 4;
/** Days that people take to fill a hole before they build. */
const FILLING_DAYS = 100;
/** Below this, nobody sees it any more, and the map does not have to hold it. */
const LEAST = 0.04;

/** Height that a hollow gains in a year: where drifts grow, from rain, and from snow (invented). */
const FILLED = { drifts: 0.5, rain: 0.03, snow: 0.02 } as const;
/** So much dust hides a film of soot, in meters: some grains on top of each other (estimate). */
const HIDING = 1e-4;
/** How fast soot goes at most where sand flies, and where rain or snow falls, per year (invented). */
const FADING = { most: 4, rain: 0.7, snow: 1.5 } as const;
/** Radius of a crater that a stone the size of a football digs, in meters (estimate). */
const CRATER = [3.6, 6.4] as const;
/** From rim to floor, a small young crater is about so deep, against its radius. */
const CRATER_DEPTH = 0.4;
/** Scenery is there 40 days before its own day, and takes as long to appear. See `growthOf`. */
const LANDING_DAYS = 80;
/** Half the width of a crack, its depth, and half its length, in meters (invented). */
const CRACK = { half: [0.2, 0.42], deep: 0.7, reach: [14, 26] } as const;
/** How far soot flies out of an opening, in meters: far without air, and in air it rises (estimate). */
const BLOWN = { still: 10, air: 3.5 };
/** Half the width of the widest opening that soot comes out of, in meters. */
const WIDEST = 4.5;

/** The number between 0 and 1 by which the shaders tell one structure from the next. */
export const chanceOf = (structure: number): number =>
  new RandomStream('tone', structure).uniform();

/** How fast a world hides what lies on its ground. Both are 0 without air. */
export interface Wear {
  /** Height that a hollow gains in a year, in meters. */
  fill: number;
  /** How fast a film of soot goes, per year. */
  fade: number;
}

/** What wind, falling dust, rain, and snow do to a trace. */
export function wearOf(footing: Footing): Wear {
  const { sinkMillimeters, printDays, snow, windReach } = footing;
  const rain = rainOf(footing);
  // Without wind there is no weather, so what is white there does not fall as snow.
  const falling = windReach > 0 ? snow : 0;
  const dust = ((Math.max(sinkMillimeters, 0.2) / 1_000) * DAYS_PER_YEAR) / printDays;
  return {
    // A hollow fills about as fast as a drift grows behind a house.
    fill: FILLED.drifts * driftAfter(1, footing) + FILLED.rain * rain + FILLED.snow * falling,
    fade: Math.min(dust / HIDING, FADING.most) + FADING.rain * rain + FADING.snow * falling,
  };
}

/** What disasters have left on the ground of a town in its whole time. */
export class TraceRecord {
  private readonly traces: readonly Trace[];
  /** Blocks that lie around fresh craters. They stand in the picture like any other rock. */
  readonly blocks: readonly Omit<Placement, 'y'>[];
  /** Every crater of its whole time, as a circle. No stone lies on air there. */
  readonly holes: readonly { x: number; z: number; r: number }[];
  private readonly wear: Wear;

  constructor(
    { structures, log }: Pick<ColonyState, 'structures' | 'log'>,
    placements: readonly Placement[],
    footing: Footing,
    key: string,
  ) {
    this.wear = wearOf(footing);
    /** By structure, everything that shows it. */
    const places = new Map<number, Placement[]>();
    for (const p of placements)
      if (p.structure !== null) places.set(p.structure, [...(places.get(p.structure) ?? []), p]);
    const traces: Trace[] = [];
    const blocks: Omit<Placement, 'y'>[] = [];
    for (const { kind, day, structures: hit } of log) {
      if (kind !== 'fire' && kind !== 'impact') continue;
      for (const id of hit) {
        const units = places.get(id);
        if (!units) continue;
        const random = new RandomStream(key, kind, id);
        if (kind === 'fire') {
          for (const unit of units)
            traces.push(...sootOf(unit, day, footing.windReach === 0, random));
          continue;
        }
        const standing = placements.filter((p) => isThere(p, structures, day));
        const crater = craterBeside(units[0]!, day, standing, random);
        traces.push(crater);
        blocks.push(...thrownFrom(crater, standing, random));
      }
    }
    for (const [id, all] of cracksOf({ structures, log })) {
      const cracks = all.filter(({ isQuake }) => isQuake);
      const at = places.get(id)?.[0];
      if (at && cracks.length > 0)
        traces.push(
          crackBelow(
            at,
            cracks.map(({ day }) => day),
            key,
          ),
        );
    }
    this.traces = traces;
    this.blocks = blocks;
    this.holes = traces
      .filter(({ kind }) => kind === 'crater')
      .map(({ x, z, halfWidth }) => ({ x, z, r: 1.1 * halfWidth }));
  }

  /** Everything that can still be seen on a day. */
  on(day: number): Lying[] {
    return this.traces.flatMap((trace) => {
      const left = this.leftOf(trace, day);
      return left > LEAST ? [{ ...trace, left }] : [];
    });
  }

  /** Changes on every day on which the ground has to be drawn anew at once. */
  keyOn(day: number): string {
    return this.traces
      .flatMap(({ days }) => days.map((made) => arrived(made, day) * APPEARING_STEPS))
      .join('');
  }

  private leftOf({ days, depth, until = Infinity }: Trace, day: number): number {
    const { fill, fade } = this.wear;
    let left = 0;
    for (const made of days) {
      if (made >= day) break;
      const worn = exp(-((day - made) / DAYS_PER_YEAR) * (depth > 0 ? fill / depth : fade));
      left = Math.max(left, arrived(made, day) * worn);
    }
    return left * clamp((until - day) / FILLING_DAYS, 0, 1);
  }
}

/** How far a trace has appeared, in a few steps, because each of them draws the map anew. */
const arrived = (made: number, day: number): number =>
  Math.ceil(clamp((day - made) / APPEARING_DAYS, 0, 1) * APPEARING_STEPS) / APPEARING_STEPS;

function isThere(p: Placement, structures: readonly Structure[], day: number): boolean {
  if (p.until !== undefined && p.until <= day) return false;
  return p.structure === null ? (p.from ?? 0) <= day : structures[p.structure]!.builtDay <= day;
}

/** Radius of the ground that a thing takes, in meters. */
function reachOf({ kind, variant, scale }: Placement): number {
  const { width, depth } = objectModel(kind, variant);
  return 0.42 * Math.hypot(width, depth) * scale;
}

/** Soot on the ground in front of every opening of a burned building, where its air rushed out. */
function sootOf(p: Placement, day: number, isStill: boolean, random: RandomStream): Trace[] {
  const [sin, cos] = [Math.sin(p.heading), Math.cos(p.heading)];
  const passage = passageOf(p, 0, () => 0);
  const doors = passage
    ? [{ x: passage.points[1]![0], z: passage.points[1]![2], half: 0.5, heading: passage.heading }]
    : [];
  const windows = windowsOf(objectModel(p.kind, p.variant)).map(({ x, z, half, heading }) => ({
    x: p.x + (cos * x + sin * z) * p.scale,
    z: p.z + (cos * z - sin * x) * p.scale,
    half: Math.min(half, WIDEST) * p.scale,
    heading: p.heading + heading,
  }));
  return [...doors, ...windows].map(({ x, z, half, heading }) => ({
    ...{ kind: 'soot', structure: p.structure!, days: [day], x, z, heading },
    ...{ halfWidth: half, depth: 0 },
    halfDepth: (isStill ? BLOWN.still : BLOWN.air) * random.between(0.85, 1.2),
    chance: random.uniform(),
  }));
}

/** The crack that quakes have torn through the ground below a building. */
function crackBelow(p: Placement, days: readonly number[], key: string): Trace {
  const random = new RandomStream(key, 'crack', p.structure!);
  const across = breaksAcross(p.kind, p.variant);
  return {
    kind: 'crack',
    structure: p.structure!,
    days,
    x: p.x,
    z: p.z,
    heading: p.heading + (across ? Math.PI / 2 : 0),
    halfWidth: random.between(...CRACK.half),
    halfDepth: reachOf(p) + random.between(...CRACK.reach),
    depth: CRACK.deep,
    // The same as on its walls, so that the crack goes on there.
    chance: chanceOf(p.structure!),
  };
}

/** The hole that a meteorite has dug at the foot of the building that it hit, on its freest side. */
function craterBeside(
  p: Placement,
  day: number,
  standing: readonly Placement[],
  random: RandomStream,
): Trace {
  const radius = random.between(...CRATER);
  const { width, depth } = objectModel(p.kind, p.variant);
  const [sin, cos] = [Math.sin(p.heading), Math.cos(p.heading)];
  const turn = random.between(0, Math.PI / 4);
  const others = standing.filter((other) => other !== p);
  let best = { x: p.x, z: p.z, free: -Infinity };
  for (let i = 0; i < 8; i += 1) {
    const [right, ahead] = [Math.sin(turn + (i * Math.PI) / 4), Math.cos(turn + (i * Math.PI) / 4)];
    const wall = Math.min(
      (0.42 * width) / Math.max(Math.abs(right), 1e-3),
      (0.42 * depth) / Math.max(Math.abs(ahead), 1e-3),
    );
    const away = wall * p.scale + 0.5 * radius;
    const x = p.x + (cos * right + sin * ahead) * away;
    const z = p.z + (cos * ahead - sin * right) * away;
    const free = Math.min(
      ...others.map((other) => Math.hypot(other.x - x, other.z - z) - reachOf(other)),
    );
    if (free > best.free) best = { x, z, free };
  }
  return {
    kind: 'crater',
    structure: p.structure!,
    days: [day],
    x: best.x,
    z: best.z,
    heading: random.between(0, 2 * Math.PI),
    halfWidth: radius,
    halfDepth: radius,
    depth: CRATER_DEPTH * radius,
    chance: random.uniform(),
    ...(p.until !== undefined && { until: p.until }),
  };
}

/** Blocks that the impact has broken out of the ground, the largest ones nearest to the rim. */
function thrownFrom(
  { x, z, halfWidth: radius, days }: Trace,
  standing: readonly Placement[],
  random: RandomStream,
): Omit<Placement, 'y'>[] {
  const blocks: Omit<Placement, 'y'>[] = [];
  for (let i = 0; i < 9; i += 1) {
    const share = random.uniform();
    const away = radius * lerp(1.12, 3.4, share * share);
    const angle = random.between(0, 2 * Math.PI);
    const at = { x: x + Math.sin(angle) * away, z: z + Math.cos(angle) * away };
    const size = lerp(0.95, 0.35, share) * random.between(0.7, 1.2);
    if (standing.some((p) => Math.hypot(p.x - at.x, p.z - at.z) < reachOf(p))) continue;
    blocks.push({
      ...at,
      kind: 'boulder',
      variant: random.integer(0, 3),
      structure: null,
      heading: random.between(0, 2 * Math.PI),
      scale: size,
      from: days[0]! + LANDING_DAYS,
    });
  }
  return blocks;
}
