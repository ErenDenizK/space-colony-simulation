/**
 * Who is outside, and where: people on their way between home and work, and
 * rovers on the wide tracks. Everyone walks a path that is really there.
 */

import { DAYS_PER_YEAR, type ColonyState } from '../core/colony/types.ts';
import { RandomStream } from '../core/random.ts';
import { WALKER_VARIANTS, STEPS } from './objects/outdoors.ts';
import type { Placement, SettlementPlan } from './settlement.ts';
import { awakeAtHome, statusAt, type Stay } from './windows.ts';

interface Walk {
  kind: 'walker' | 'rover';
  /** Which figure it is, before the moment of its step is added. */
  look: number;
  /** x, y, and z of every corner of the way. */
  points: Float32Array;
  /** Meters from the start of the way to each corner. */
  along: Float32Array;
  speed: number;
  /** Seconds that this one is ahead of the others. */
  offset: number;
}

const MOST_WALKERS = 44;
const MOST_ROVERS = 4;
const PEOPLE_PER_ROVER = 35;
const OUTDOOR_TRADES = new Set(['builder', 'miner', 'engineer']);
/** Meters that a figure covers with one full step of both legs. */
const STRIDE = 1.5;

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
  const goals: Float32Array[] = [];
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
    else goals.push(path.points);
  }
  const walks: Walk[] = [];
  const byDistance = stays
    .filter((stay) => ways.has(stay.house))
    .sort((a, b) => ways.get(a.house)!.away - ways.get(b.house)!.away);
  for (const stay of byDistance) {
    if (walks.length >= MOST_WALKERS || goals.length === 0) break;
    if (day < stay.from || day >= stay.to || awakeAtHome(stay.person, clock)) continue;
    const home = ways.get(stay.house)!.points;
    const person = state.people[stay.person]!;
    if (day - person.bornDay < 16 * DAYS_PER_YEAR) continue;
    const random = new RandomStream('outside', person.id);
    const outdoors = OUTDOOR_TRADES.has(person.occupation ?? '');
    const night = clock !== null && (clock < 0.22 || clock > 0.92);
    if (!random.chance((outdoors ? 0.42 : 0.12) * (night ? 0.25 : 1))) continue;
    const goal = goals[random.integer(0, goals.length - 1)]!;
    const back: number[] = [];
    for (let i = goal.length - 2; i >= 0; i -= 2) back.push(goal[i]!, goal[i + 1]!);
    walks.push({
      kind: 'walker',
      look: random.integer(0, WALKER_VARIANTS / STEPS - 1) * STEPS,
      ...measure([...home, ...back], height),
      speed: random.between(0.8, 1.15),
      offset: random.between(0, 2000),
    });
  }
  const people = state.people.filter(
    (person) => person.arrivedDay <= day && (!person.end || person.end.day > day),
  ).length;
  const rovers = Math.min(MOST_ROVERS, Math.ceil(people / PEOPLE_PER_ROVER), tracks.length);
  for (let i = 0; i < rovers; i += 1) {
    const random = new RandomStream('rover', i);
    walks.push({
      kind: 'rover',
      look: 0,
      ...measure([...tracks[(i * 7) % tracks.length]!], height),
      speed: random.between(2.6, 3.6),
      offset: random.between(0, 900),
    });
  }
  return walks.filter((walk) => walk.along.at(-1)! > 12);
}

/** Where everyone is after some seconds. Whoever reaches the end of a way turns back. */
export function trafficAt(walks: readonly Walk[], seconds: number): Placement[] {
  return walks.map((walk) => {
    const length = walk.along.at(-1)!;
    const gone = (seconds + walk.offset) * walk.speed;
    const lap = gone % (2 * length);
    const homeward = lap > length;
    const at = homeward ? 2 * length - lap : lap;
    let i = 1;
    while (i < walk.along.length - 1 && walk.along[i]! < at) i += 1;
    const from = walk.along[i - 1]!;
    const t = (at - from) / Math.max(1e-3, walk.along[i]! - from);
    const { points } = walk;
    const a = (i - 1) * 3;
    const b = i * 3;
    const dx = points[b]! - points[a]!;
    const dz = points[b + 2]! - points[a + 2]!;
    const heading = Math.atan2(dx, dz) + (homeward ? Math.PI : 0);
    // Keep to the right, so that nobody walks through anybody.
    const aside = walk.kind === 'rover' ? 1.6 : 0.45;
    return {
      kind: walk.kind,
      variant:
        walk.kind === 'rover' ? 0 : walk.look + (Math.floor((gone / STRIDE) * STEPS) % STEPS),
      structure: null,
      x: points[a]! + dx * t - Math.cos(heading) * aside,
      y: points[a + 1]! + (points[b + 1]! - points[a + 1]!) * t,
      z: points[a + 2]! + dz * t + Math.sin(heading) * aside,
      heading,
      scale: 1,
    };
  });
}

export type { Walk };
