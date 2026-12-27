/**
 * Who has walked where, and every print that they have left near the eye.
 *
 * Where many go, no print can be told from another, and the ground itself shows the way (see
 * `trampled` in `settling.ts`). What this file adds are the last walks before the wind wipes them
 * out: those over the ways, those who step aside, and those who turn in front of a door.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';
import { openKey, RandomStream } from '../core/random.ts';
import { doorstepOf } from './doors.ts';
import { objectModel } from './objects/catalog.ts';
import type { Placement } from './settlement.ts';
import { treadOf, WALKS_A_DAY } from './settling.ts';
import type { Way } from './ways.ts';

/** Length of a step, half the distance between both feet, and half the length of a boot, in meters. */
const STEP = 0.66;
const ASIDE = 0.1;
const BOOT = 0.15;
/** Distance from the middle of a rover to its wheels. */
const WHEEL_ASIDE = 0.95;

/** Where people walked, or a single point on which they turned and waited. */
export interface Walk {
  /** Stays the same while the town changes around it. */
  key: string;
  points: readonly (readonly [number, number])[];
  /** Number of people whose prints are still there. */
  walkers: number;
  /** Half the width of the lane in which most of them stay, in meters. */
  spread: number;
  /** Whether a rover drove there too. */
  rover: boolean;
  /** How far time has wiped out what they left, from 0 to 1, because nobody comes any more. */
  faded: number;
}

/** Something that people still use, from 0 to 1, or that nobody uses any more. */
export interface InUse<T> {
  what: T;
  used: number;
}

/** So many walks over each other are all that an eye can tell apart. */
const MOST = 6;
/** So many steps are taken in front of a door for each walk through it that still shows. */
const TURNS = 4;
const MOST_TURNS = 26;

/** Tracks of rovers over each other that an eye can tell apart. */
const MOST_WHEELS = 4;

/**
 * The way of a rover out of a gate. It first drives so many meters straight ahead, until its load
 * is clear of the posts, and only then swings onto the way that feet have taken from the door.
 * It starts `from` meters before the door, or behind it where a rover fits through.
 */
function swung(points: Walk['points'], gate: number, from: number, ahead: number): Walk['points'] {
  const [x, z] = points[0]!;
  const out = (meters: number): readonly [number, number] => [
    x + Math.sin(gate) * meters,
    z + Math.cos(gate) * meters,
  ];
  const joins = points.findIndex(([toX, toZ]) => Math.hypot(toX - x, toZ - z) > 1.7 * ahead);
  return joins < 0 ? points : [out(from), out(ahead), ...points.slice(joins)];
}

const tenth = (meters: number): string => meters.toFixed(1);

/** All walks that have left prints which are still there. */
export function walksOf(
  homes: readonly InUse<Placement>[],
  ways: readonly InUse<Way>[],
  footing: Footing,
): Walk[] {
  const { walks: kept } = treadOf(footing);
  // Nobody breaks a new way through deep snow while there is an old one.
  const deep = smoothstep(60, 220, footing.sinkMillimeters);
  /** How many of so many walks have left something. Where it is less than one, luck decides. */
  const seen = (walks: number, most: number, random: RandomStream): number =>
    Math.min(Math.floor(walks + random.uniform()), most);
  // Steps are enough, or every day of a dying town would be drawn anew.
  const fadedOf = (used: number): number => Math.round((1 - used) * 8) / 8;

  const walks: Walk[] = [];
  for (const { what, used } of ways) {
    const { points, used: load, half, loads, gate } = what;
    // Its ends lie where they are when the town is laid out anew, but they get other rows.
    const key = [points[0]!, points.at(-1)!].flatMap((end) => end.map(tenth)).join(' ');
    const random = new RandomStream('walkers', key);
    const faded = fadedOf(used);
    walks.push({
      key,
      points,
      walkers: seen(kept * load, lerp(MOST, 4, deep), random),
      spread: Math.max(half, 0.4),
      rover: false,
      faded,
    });
    // At the gate of a hall, somebody has always just been there.
    const passes = seen((kept / WALKS_A_DAY) * loads, MOST_WHEELS, random);
    for (let i = 0; i < Math.max(passes, loads >= 1 ? 1 : 0); i += 1)
      walks.push({
        key: `wheels ${key} ${i}`,
        points:
          gate === null
            ? points
            : swung(points, gate, loads >= 1 ? -1 : 2.4, random.between(3.5, 7)),
        walkers: 0,
        spread: 0,
        rover: true,
        faded,
      });
  }
  for (const { what: p, used } of homes) {
    if (p.kind !== 'house') continue;
    const faded = fadedOf(used);
    const random = new RandomStream('errands', p.structure ?? 0);
    const { width, depth } = objectModel(p.kind, p.variant);
    const s = Math.sin(p.heading);
    const c = Math.cos(p.heading);
    const at = (x: number, z: number): [number, number] => [
      p.x + c * x + s * z,
      p.z - s * x + c * z,
    ];
    const w = width / 2;
    const d = depth / 2;
    const step = doorstepOf(p)!;
    const [stepX, stepZ] = [step.x - p.x, step.z - p.z];
    const [door, front] = [c * stepX - s * stepZ, s * stepX + c * stepZ];
    // The way around the house begins at the side where the door is.
    const side = door < 0 ? -1 : 1;
    // Some doors lie deeper than the rest of the front.
    const before = Math.max(front, d + 0.3);
    // Whoever lives here walks around the house and looks after its ropes and its skin.
    walks.push({
      key: `around ${p.structure}`,
      points: [
        at(door, front),
        at(0, before + random.between(0, 0.8)),
        at(-side * 3.1, before + random.between(-0.3, 0.8)),
        at(-side * (w + 1.8), d * 0.7),
        at(-side * (w + 2.1), -d * 0.6),
        at(-side * w * 0.4, -d - 1.9),
        at(side * (w + 1.9), -d * 0.8),
        at(side * (w + 1.7), d * 0.8),
        at(door, front + 0.4),
      ],
      walkers: seen(0.12 * kept, deep > 0.5 ? 1 : 2, random),
      spread: 0.3,
      rover: false,
      faded,
    });
    // Now and then somebody leaves the way to look at something and comes back.
    for (let i = 0; i < 3; i += 1) {
      const angle = random.between(-1.25, 1.25);
      const far = random.between(4, 12);
      const bend = random.between(-1.5, 1.5);
      const walkers = seen(0.12 * kept * (1 - 0.6 * deep), 1, random);
      if (i > 1 - deep) break;
      walks.push({
        key: `before ${p.structure} ${i}`,
        points: [
          at(door, front),
          at(door + Math.sin(angle) * far * 0.5 + bend, front + Math.cos(angle) * far * 0.5),
          at(door + Math.sin(angle) * far, front + Math.cos(angle) * far),
          at(door + Math.sin(angle) * far * 0.5 - bend, front + Math.cos(angle) * far * 0.45),
          at(door, front),
        ],
        walkers,
        spread: 0.3,
        rover: false,
        faded,
      });
    }
    walks.push({
      key: `step ${p.structure}`,
      points: [at(door, front)],
      walkers: seen(TURNS * kept, MOST_TURNS, random),
      spread: 0.42,
      rover: false,
      faded,
    });
  }
  return walks;
}

/** Rounds the corners of a line. */
function rounded(points: Walk['points']): [number, number][] {
  let line = points.map((p): [number, number] => [p[0], p[1]]);
  for (let round = 0; round < 2 && line.length > 1; round += 1) {
    const next: [number, number][] = [line[0]!];
    for (let i = 0; i + 1 < line.length; i += 1) {
      const [ax, az] = line[i]!;
      const [bx, bz] = line[i + 1]!;
      next.push(
        [ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25],
        [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75],
      );
    }
    next.push(line[line.length - 1]!);
    line = next;
  }
  return line;
}

export interface Prints {
  /** Place in x and z, direction, and half the length of each print. */
  spots: number[];
  /**
   * 1 or more for a left boot, -1 or less for a right one, and 0 for a wheel: what is beyond 1 says
   * how far the foot turned on the ground. Then its depth in meters, its age from 0 to 1, and a
   * number that differs for each, or for wheels the place along the track.
   */
  presses: number[];
}

/** Middle of a tile along x and z, and half its width. */
export interface Tile {
  x: number;
  y: number;
  z: number;
}

/** Half a print, and how far feet and wheels sway, in meters. */
const SWAY = 1.5;
/** Nobody strays farther from a way than this many times its spread. */
const FARTHEST_STRAY = 3;
/** How far a rover strays from a way, as a standard deviation in meters. */
const ROVER_SPREAD = 0.4;

/** How far a random line beside a way lies from it. */
const strayOf = (random: RandomStream, spread: number, most = FARTHEST_STRAY * spread): number =>
  clamp(random.normal(0, spread), -most, most);

/**
 * Whether any print of a walk may lie in a tile. A rounded corner stays in the box around itself and
 * the corners beside it, and a long way comes to few tiles of all that lie in the box around it.
 */
export function comesTo({ points, spread, rover, walkers }: Walk, tile: Tile): boolean {
  if (walkers === 0 && !rover) return false;
  const feet = FARTHEST_STRAY * spread;
  const wheels = rover ? WHEEL_ASIDE + FARTHEST_STRAY * ROVER_SPREAD : 0;
  const reach = tile.z + Math.max(feet, wheels) + SWAY;
  for (let i = 0; i < Math.max(points.length - 2, 1); i += 1) {
    const corners = points.slice(i, i + 3);
    const isBeside = (side: 0 | 1, middle: number): boolean =>
      corners.every((corner) => corner[side] - middle > reach) ||
      corners.every((corner) => corner[side] - middle < -reach);
    if (!isBeside(0, tile.x) && !isBeside(1, tile.y)) return true;
  }
  return false;
}

/**
 * Goes along a line with even steps. `each` also gets the direction, the meters so far, and the
 * number of the step. Stretches of which no place `isNear` are counted and not walked, because most
 * ways lead far beyond a tile.
 */
function along(
  line: readonly [number, number][],
  step: number,
  isNear: (x: number, z: number, more: number) => boolean,
  each: (x: number, z: number, heading: number, at: number, count: number) => void,
): void {
  let ahead = 0;
  let gone = 0;
  let count = 0;
  for (let i = 0; i + 1 < line.length; i += 1) {
    const [ax, az] = line[i]!;
    const [bx, bz] = line[i + 1]!;
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 1e-4) continue;
    const steps = Math.max(Math.ceil((length - ahead) / step), 0);
    if (steps > 0 && isNear((ax + bx) / 2, (az + bz) / 2, length / 2)) {
      const heading = Math.atan2(bx - ax, bz - az);
      for (let k = 0; k < steps; k += 1) {
        const t = ahead + k * step;
        const share = t / length;
        each(ax + (bx - ax) * share, az + (bz - az) * share, heading, gone + t, count + k);
      }
    }
    count += steps;
    ahead += steps * step - length;
    gone += length;
  }
}

/** How deep a boot is drawn into this ground at most, in meters. The map only bends the light. */
const DEEPEST = 0.07;

/** What one person or one rover has left in a tile. */
interface Track extends Prints {
  /** From 0 to 1, or more for wheels, over which everybody has walked since. */
  age: number;
}

/** The tracks of each walk in one tile and on one ground, by the key of the walk. */
export type KnownTracks = Map<string, { walk: Walk; tracks: Track[] }>;

/**
 * Every print in a tile, the oldest first, because a later one wipes out what lies under it.
 * Walks that are `known` and still the same are not walked again, and the new ones are added there.
 */
export function printsOf(
  walks: readonly Walk[],
  footing: Footing,
  tile: Tile,
  known: KnownTracks = new Map(),
): Prints {
  const near = walks.filter((walk) => walk.faded < 1 && comesTo(walk, tile));
  const all = near.map((walk) => {
    const old = known.get(walk.key);
    return old && isSameWalk(old.walk, walk)
      ? old
      : { walk, tracks: tracksOf(walk, footing, tile) };
  });
  known.clear();
  for (const one of all) known.set(one.walk.key, one);
  const tracks = all.flatMap((one) => one.tracks).sort((a, b) => b.age - a.age);
  return {
    spots: tracks.flatMap(({ spots }) => spots),
    presses: tracks.flatMap(({ presses }) => presses),
  };
}

/**
 * What a walk has left in a tile.
 *
 * A town has hundreds of thousands of prints, and nearly all of them are far away. So each walker
 * has random numbers of their own, and each of their steps too: a print looks the same in every
 * tile and stays as it is when somebody else moves in.
 */
function tracksOf(walk: Walk, footing: Footing, tile: Tile): Track[] {
  const { key, points, rover, spread, faded } = walk;
  const tracks: Track[] = [];
  const line = rounded(points);
  let track: Track;
  const bootSinks = footing.sinkMillimeters / 1000;
  const deep = smoothstep(0.06, 0.2, bootSinks);
  // Drawn a little deeper than they are. On a small screen, a centimeter would not be seen.
  const sink = Math.min(
    Math.max(bootSinks, 0.002) + 0.012 * smoothstep(0.001, 0.008, bootSinks),
    DEEPEST,
  );
  const wheelSink = Math.min(sink * 0.8 + 0.004, 0.06);
  // Wind that moves ripples softens every print long before it is gone. Without wind, all look new.
  const oldest = footing.rippleMeters > 0 ? 0.8 : 0.4;
  const isWithin = (x: number, z: number, more: number): boolean =>
    Math.max(Math.abs(x - tile.x), Math.abs(z - tile.y)) <= tile.z + more;
  const keep = (x: number, z: number, heading: number, size: number, press: number[]): void => {
    if (!isWithin(x, z, 1)) return;
    track.spots.push(x, z, heading, size);
    track.presses.push(...press);
  };
  if (rover) {
    track = { age: 2, spots: [], presses: [] };
    tracks.push(track);
    const random = new RandomStream('tracks', key);
    const aside = strayOf(random, ROVER_SPREAD);
    const age = lerp(random.between(0.1, 0.2 + 0.7 * oldest), 1, faded);
    const near = (x: number, z: number, half: number): boolean =>
      isWithin(x, z, half + WHEEL_ASIDE + Math.abs(aside) + 1);
    along(line, 0.42, near, (x, z, heading, at) => {
      for (const side of [-WHEEL_ASIDE, WHEEL_ASIDE]) {
        const o = side + aside;
        const [toX, toZ] = [x + Math.cos(heading) * o, z - Math.sin(heading) * o];
        keep(toX, toZ, heading, 0.27, [0, wheelSink, age, at % 100]);
      }
    });
  }

  for (let walker = 0; walker < walk.walkers; walker += 1) {
    const own = openKey('prints', key, walker);
    const random = RandomStream.after(own, 0);
    const age = random.between(0, oldest);
    track = { age, spots: [], presses: [] };
    tracks.push(track);
    // Some carry a load, and sink in deeper with shorter steps.
    const isLoaded = random.chance(0.22);
    const depth = sink * random.between(0.75, 1) * (isLoaded ? 1.3 : 1);
    const size = BOOT * random.between(0.88, 1.06) * (1 + 0.1 * deep);
    const apart = ASIDE + 0.03 * deep + (isLoaded ? 0.03 : 0);
    const print = (x: number, z: number, turn: number, foot: number, luck: RandomStream): void => {
      // Now and then a foot turns while it is down.
      const slur = luck.chance(points.length === 1 ? 0.6 : 0.07) ? luck.between(0.3, 1) : 0;
      keep(x, z, turn, size, [
        foot * (1 + slur),
        depth * luck.between(0.7, 1.1),
        lerp(clamp(age + luck.normal(0, 0.08), 0, 0.9), 1, faded),
        luck.uniform() * 10,
      ]);
    };
    if (line.length === 1) {
      // Somebody stops here, turns, and goes on. Both feet come down close to each other.
      const [x, z] = [line[0]![0] + strayOf(random, spread), line[0]![1] + strayOf(random, spread)];
      const heading = random.between(-Math.PI, Math.PI);
      for (const foot of [1, -1]) {
        const luck = RandomStream.after(own, foot + 2);
        const o = foot * (apart + 0.04);
        const ahead = luck.normal(0, 0.09);
        print(
          x + Math.cos(heading) * o + Math.sin(heading) * ahead,
          z - Math.sin(heading) * o + Math.cos(heading) * ahead,
          heading + foot * 0.2 + luck.normal(0, 0.2),
          foot,
          luck,
        );
      }
      continue;
    }
    // Most keep to the lane. Some leave it and come back, and only their prints stand alone.
    const strays = random.chance(0.35 * (1 - 0.6 * deep));
    const aside = strays ? strayOf(random, spread, 2.6 * spread) : 0.42 * strayOf(random, spread);
    const back = random.chance(0.5) ? Math.PI : 0;
    const step = STEP * random.between(0.86, 1.08) * (isLoaded ? 0.88 : 1) * (1 - 0.18 * deep);
    const sway = random.between(0, 6);
    const near = (x: number, z: number, half: number): boolean =>
      isWithin(x, z, half + Math.abs(aside) + SWAY);
    along(line, step, near, (x, z, heading, at, count) => {
      if (!near(x, z, 0)) return;
      const foot = count % 2 === 0 ? -1 : 1;
      const luck = RandomStream.after(own, count + 1);
      const o =
        aside * (strays ? 0.5 + 0.5 * Math.sin(at * 0.13 + 2 * sway) : 1) +
        foot * apart +
        Math.sin(at * 0.35 + sway) * 0.16;
      const ahead = luck.normal(0, 0.035);
      // Whoever comes back has the other foot on this side.
      const boot = back === 0 ? foot : -foot;
      print(
        x + Math.cos(heading) * o + Math.sin(heading) * ahead,
        z - Math.sin(heading) * o + Math.cos(heading) * ahead,
        heading + back + boot * 0.12 + luck.normal(0, 0.09),
        boot,
        luck,
      );
    });
  }
  return tracks;
}

const isSameWalk = (a: Walk, b: Walk): boolean =>
  a.walkers === b.walkers &&
  a.spread === b.spread &&
  a.rover === b.rover &&
  a.faded === b.faded &&
  a.points.length === b.points.length &&
  a.points.every(([x, z], i) => x === b.points[i]![0] && z === b.points[i]![1]);

/** What differs between two sets of walks, as it was and as it is. */
export function changedWalks(before: readonly Walk[], now: readonly Walk[]): Walk[] {
  const known = new Map(before.map((walk) => [walk.key, walk]));
  const changed: Walk[] = [];
  for (const walk of now) {
    const old = known.get(walk.key);
    known.delete(walk.key);
    if (old && isSameWalk(old, walk)) continue;
    changed.push(walk);
    if (old) changed.push(old);
  }
  return [...changed, ...known.values()];
}
