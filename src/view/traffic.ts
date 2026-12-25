/**
 * Who is outside, and where: people on their way between home and work, and
 * rovers on the wide tracks. Everyone walks a path that is really there.
 */

import { DAYS_PER_YEAR, type ColonyState } from '../core/colony/types.ts';
import { clamp, smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import {
  momentOf,
  passageOf,
  roundSeconds,
  TURN_SECONDS,
  type Passage,
  type Round,
} from './doors.ts';
import { objectModel } from './objects/catalog.ts';
import type { Movement } from './objects/motions.ts';
import type { Placement, SettlementPlan } from './settlement.ts';
import { awakeAtHome, statusAt, type Stay } from './windows.ts';

interface Walk {
  kind: 'walker' | 'rover';
  /** x, y, and z of every corner of the way. */
  points: Float32Array;
  /** Meters from the start of the way to each corner. */
  along: Float32Array;
  speed: number;
  /** Seconds that this one is ahead of the others. */
  offset: number;
  /** For people: how a round of theirs passes, and the door that they go through. */
  round?: Round;
  passage?: Passage | null;
}

/** Something that moves outside, or would if it were not inside just now. */
export interface Outsider extends Placement {
  inside: boolean;
}

const MOST_WALKERS = 44;
const MOST_ROVERS = 4;
const PEOPLE_PER_ROVER = 35;
const OUTDOOR_TRADES = new Set(['builder', 'miner', 'engineer']);
/** Shortest and longest time that somebody spends behind a door, in seconds. */
const STAY = [20, 75] as const;
/** How far beside the middle of a path people walk, and over which way they get there, in meters. */
const ASIDE = 0.45;
const ASIDE_WITHIN = 5;
/** Paths this close to each other have met, in meters. */
const MEET = 2;
/** People begin to turn this far before a bend in their path, in meters. */
const BEND = 0.9;

export type HeightProbe = (x: number, z: number) => number;

function measure(flat: readonly number[], height: HeightProbe): Pick<Walk, 'points' | 'along'> {
  const count = flat.length / 2;
  const points = new Float32Array(count * 3);
  const along = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const x = flat[i * 2]!;
    const z = flat[i * 2 + 1]!;
    points.set([x, height(x, z), z], i * 3);
    if (i > 0) along[i] = along[i - 1]! + Math.hypot(x - flat[i * 2 - 2]!, z - flat[i * 2 - 1]!);
  }
  return { points, along };
}

/**
 * The way from one door to another. Both paths lead to the square, but nobody walks up to it and
 * back again if the paths have met before.
 */
function shortcut(home: Float32Array, goal: Float32Array): number[] {
  for (let i = 0; i < home.length; i += 2)
    for (let k = 0; k < goal.length; k += 2)
      if (Math.hypot(home[i]! - goal[k]!, home[i + 1]! - goal[k + 1]!) < MEET) {
        const way = [...home.subarray(0, i)];
        for (let j = k; j >= 0; j -= 2) way.push(goal[j]!, goal[j + 1]!);
        return way;
      }
  return [...home, ...shortcut(goal.slice(-2), goal)];
}

/** Lets somebody go in where their way ends at a door, and plans their round. */
function throughDoor(walk: Walk, passage: Passage | null, person: number): Walk {
  const { along, points, speed } = walk;
  const wayMeters = along.at(-1)!;
  const inner = passage?.points.slice(1) ?? [];
  const ends = [points.subarray(-3), ...inner];
  const lengths = inner.map(([x, , z], i) => Math.hypot(x - ends[i]![0]!, z - ends[i]![2]!));
  const inMeters = lengths.reduce((sum, length) => sum + length, 0);
  let sum = wayMeters;
  const stay = new RandomStream('inside', person);
  return {
    ...walk,
    points: Float32Array.from([...points, ...inner.flat()]),
    along: Float32Array.from([...along, ...lengths.map((length) => (sum += length))]),
    passage,
    round: {
      wayMeters,
      inMeters,
      speed,
      openSeconds: passage?.openSeconds ?? 0,
      staySeconds: passage ? 2 * passage.openSeconds + stay.between(...STAY) : TURN_SECONDS,
    },
  };
}

/** Plans the ways of everyone who is outside at this moment. */
export function planTraffic(
  state: ColonyState,
  plan: SettlementPlan,
  stays: readonly Stay[],
  day: number,
  clock: number | null,
  height: HeightProbe,
  /** Where the eye is going. People near it are chosen first. */
  near: { x: number; z: number },
): Walk[] {
  const ways = new Map<number, { points: Float32Array; away: number }>();
  const goals: { points: Float32Array; row: number }[] = [];
  const tracks: Float32Array[] = [];
  for (const path of plan.paths) {
    const placement = plan.placements[path.placement]!;
    const { structure } = placement;
    const standing =
      structure === null || statusAt(state.structures[structure]!, day) === 'working';
    if (!standing || (placement.until !== undefined && placement.until <= day)) continue;
    if (placement.kind === 'house') {
      const away = Math.hypot(placement.x - near.x, placement.z - near.z);
      ways.set(structure!, { points: path.points, away });
    } else if (path.width > 2) tracks.push(path.points);
    else goals.push({ points: path.points, row: path.placement });
  }
  const walks: Walk[] = [];
  const byDistance = stays
    .filter((stay) => ways.has(stay.house))
    .sort((a, b) => ways.get(a.house)!.away - ways.get(b.house)!.away);
  for (const stay of byDistance) {
    if (walks.length >= MOST_WALKERS || goals.length === 0) break;
    if (day < stay.from || day >= stay.to || awakeAtHome(stay, clock)) continue;
    const home = ways.get(stay.house)!.points;
    const person = state.people[stay.person]!;
    if (day - person.bornDay < 16 * DAYS_PER_YEAR) continue;
    const random = new RandomStream('outside', person.id);
    const outdoors = OUTDOOR_TRADES.has(person.occupation ?? '');
    const night = clock !== null && (clock < 0.22 || clock > 0.92);
    if (!random.chance((outdoors ? 0.42 : 0.12) * (night ? 0.25 : 1))) continue;
    const goal = goals[random.integer(0, goals.length - 1)]!;
    const walk = {
      kind: 'walker' as const,
      ...measure(shortcut(home, goal.points), height),
      speed: random.between(0.8, 1.15),
      offset: random.between(0, 2000),
    };
    walks.push(
      throughDoor(walk, passageOf(plan.placements[goal.row]!, goal.row, height), person.id),
    );
  }
  const people = state.people.filter(
    (person) => person.arrivedDay <= day && (!person.end || person.end.day > day),
  ).length;
  const rovers = Math.min(MOST_ROVERS, Math.ceil(people / PEOPLE_PER_ROVER), tracks.length);
  for (let i = 0; i < rovers; i += 1) {
    const random = new RandomStream('rover', i);
    walks.push({
      kind: 'rover',
      ...measure([...tracks[(i * 7) % tracks.length]!], height),
      speed: random.between(2.6, 3.6),
      offset: random.between(0, 900),
    });
  }
  return walks.filter((walk) => walk.along.at(-1)! > 12);
}

/** The place at some meters along a way, and the direction in which it goes on. */
function placeOn(
  { points, along }: Walk,
  meters: number,
): Pick<Placement, 'x' | 'y' | 'z' | 'heading'> {
  const at = clamp(meters, 0, along.at(-1)!);
  let i = 1;
  while (i < along.length - 1 && along[i]! < at) i += 1;
  const from = along[i - 1]!;
  const t = (at - from) / Math.max(1e-3, along[i]! - from);
  const a = (i - 1) * 3;
  const b = i * 3;
  const dx = points[b]! - points[a]!;
  const dz = points[b + 2]! - points[a + 2]!;
  return {
    x: points[a]! + dx * t,
    y: points[a + 1]! + (points[b + 1]! - points[a + 1]!) * t,
    z: points[a + 2]! + dz * t,
    heading: Math.atan2(dx, dz),
  };
}

/** What a walker does: a walk that fades into standing still as they slow down. */
function gait(walkedMeters: number, pace: number): Movement {
  const { walk } = objectModel('walker').joints!.motions;
  return {
    name: 'walk',
    share: walkedMeters / walk!.meters!,
    from: { name: 'stand', share: 0, kept: 1 - smoothstep(0, 1, pace) },
  };
}

/** Where everyone is after some seconds. */
export function trafficAt(walks: readonly Walk[], seconds: number): Outsider[] {
  return walks.map((walk) => {
    const thing = { kind: walk.kind, variant: 0, structure: null, scale: 1 };
    // Keep to the right, so that nobody walks through anybody.
    const beside = (
      at: number,
      side: number,
      bend = 0,
    ): Pick<Placement, 'x' | 'y' | 'z' | 'heading'> => {
      const place = placeOn(walk, at);
      let [ahead, right] = [Math.cos(place.heading), Math.sin(place.heading)];
      if (bend > 0) {
        const [before, after] = [placeOn(walk, at - bend), placeOn(walk, at + bend)];
        // In a sharp bend this is short, so whoever turns there does not swing around the corner.
        ahead = (after.z - before.z) / (2 * bend);
        right = (after.x - before.x) / (2 * bend);
      }
      return {
        x: place.x - ahead * side,
        y: place.y,
        z: place.z + right * side,
        heading: Math.atan2(right, ahead),
      };
    };
    if (!walk.round) {
      // Whoever reaches the end of a track turns back.
      const length = walk.along.at(-1)!;
      const lap = ((seconds + walk.offset) * walk.speed) % (2 * length);
      const homeward = lap > length;
      const place = beside(homeward ? 2 * length - lap : lap, homeward ? -1.6 : 1.6);
      return {
        ...thing,
        ...place,
        heading: place.heading + (homeward ? Math.PI : 0),
        inside: false,
      };
    }
    const { round } = walk;
    const now = momentOf(round, (seconds + walk.offset) % roundSeconds(round));
    // The way is one person wide at its ends, where they turn around or go through a door.
    const toEnd = Math.min(now.atMeters, Math.max(0, round.wayMeters - now.atMeters));
    const side = ASIDE * smoothstep(0, ASIDE_WITHIN, toEnd) * (now.turned === 0 ? 1 : -1);
    const place = beside(now.atMeters, side, BEND);
    return {
      ...thing,
      ...place,
      heading: place.heading + now.turned * Math.PI,
      inside: now.hidden,
      motion: gait(now.walkedMeters, now.pace),
    };
  });
}

/** How far each door is open for those who walk through it, by the row of its building. */
export function doorsAt(walks: readonly Walk[], seconds: number): Map<number, Movement> {
  const doors = new Map<number, number>();
  for (const { round, passage, offset } of walks) {
    if (!round || !passage) continue;
    const { open } = momentOf(round, (seconds + offset) % roundSeconds(round));
    doors.set(passage.row, Math.max(doors.get(passage.row) ?? 0, open));
  }
  return new Map([...doors].map(([row, share]) => [row, { name: 'door', share }]));
}

export type { Walk };
