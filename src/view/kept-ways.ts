/**
 * The streets of a town that grows while somebody watches.
 *
 * Feet have worn them into the ground, so they stay where they are. `planPaths` and `waysOf` look
 * for the best streets of a whole town, though, and one more house changes a little of each. A
 * later layout therefore keeps the streets of the one before. They only bend around what stands on
 * them now, and whoever is new goes to the nearest of them.
 */

import type { WornPath } from './paths.ts';
import { Plot } from './plot.ts';
import type { Placement } from './settlement.ts';
import { isCovered } from './unfolding.ts';
import { keepWays, Net, waysInSteps, type Way } from './ways.ts';
import { pathAround, spotsOf, type Yards } from './yards.ts';

/** What stands in a town, how it is called, and how people get from there to the square. */
export interface Streets {
  placements: readonly Placement[];
  names: readonly string[];
  paths: readonly WornPath[];
}

/** Whoever would have to go so many times as far over the old streets makes a new one. */
const DETOUR = 1.5;
/** Nobody walks around these: they stand on a point, or somebody lands with them on open ground. */
const ON_A_POINT: ReadonlySet<string> = new Set([
  ...['mast', 'landing-ship', 'grown'],
  ...['beside', 'remains'],
]);
/** Half the width of the tracks that rovers use, in meters. They are as straight as planned. */
const TRACK = 1;

/** So many ways are led around what is new in one piece. */
const WAYS_IN_PIECE = 8;

const isSamePlace = (a: Placement, b: Placement): boolean =>
  a.x === b.x && a.z === b.z && a.heading === b.heading;

/**
 * Keeps the ways of the town that was there before, and returns the paths of the new one. Whoever
 * asks for the ways of these paths gets the kept ones. `yards` are those of the new town. It stops
 * after every few ways, because all of them in one piece took 150 ms after a deed.
 */
export function* keepStreets(
  before: Streets,
  now: Streets,
  yards: Yards,
): Generator<void, WornPath[]> {
  const rows = new Map(now.names.map((name, row) => [name, row]));
  /** The row that something has now, or -1 where it is gone or stands elsewhere. */
  const rowNow = before.names.map((name, was) => {
    const row = rows.get(name) ?? -1;
    return row >= 0 && isSamePlace(before.placements[was]!, now.placements[row]!) ? row : -1;
  });
  const known = new Set(rowNow);
  // Around buildings, people leave more room.
  const plots = now.placements.flatMap((placement, row) =>
    known.has(row) || ON_A_POINT.has(placement.kind) || isCovered(placement.kind)
      ? []
      : [new Plot(placement)],
  );

  const old = new Map(before.paths.map((path) => [rowNow[path.placement]!, path]));
  const paths: WornPath[] = [];
  for (const [i, path] of now.paths.entries()) {
    if (i % WAYS_IN_PIECE === 0) yield;
    const kept = old.get(path.placement);
    if (!kept) {
      paths.push(path);
      continue;
    }
    const { width } = kept;
    const points = pathAround(yards, { ...kept, points: around(plots, kept.points) });
    paths.push({ placement: path.placement, points, width });
  }

  const ways: Way[] = [];
  for (const [i, way] of (yield* waysInSteps(before.placements, before.paths)).entries()) {
    if (i % WAYS_IN_PIECE === 0) yield;
    const ends = way.ends.map((row) => rowNow[row]!);
    if (ends.includes(-1)) continue;
    ways.push({ ...way, ends, points: yards.leadIfNeeded(aroundAll(plots, way.points)) });
  }
  const hasNewEnds =
    now.paths.some(({ placement }) => !known.has(placement)) ||
    now.placements.some(({ kind }, row) => kind === 'mast' && !known.has(row));
  if (hasNewEnds) {
    yield;
    const net = new Net(ways);
    yield;
    for (const way of yield* waysInSteps(now.placements, now.paths)) {
      if (!way.ends.some((row) => !known.has(row))) continue;
      ways.push(toOldStreets(way, net));
      yield;
    }
  }
  keepWays(paths, ways);
  return paths;
}

/** Leads a new way to the next street that is there, and along these streets to its other end. */
function toOldStreets(way: Way, net: Net): Way {
  if (way.half >= TRACK) return way;
  const found = net.between(way.points.flat(), way.points.toReversed().flat(), () => true);
  if (!found) return way;
  const points = Array.from(
    { length: found.length / 2 },
    (_, i) => [found[2 * i]!, found[2 * i + 1]!] as const,
  );
  return points.length < 2 || lengthOf(points) > DETOUR * lengthOf(way.points)
    ? way
    : { ...way, points };
}

const lengthOf = (points: Way['points']): number =>
  points.reduce((sum, [x, z], i) => {
    const [toX, toZ] = points[i + 1] ?? [x, z];
    return sum + Math.hypot(toX - x, toZ - z);
  }, 0);

/** The same way, but around what stands on it now. */
const aroundAll = (plots: readonly Plot[], way: Way['points']): Way['points'] =>
  plots.reduce((points, plot) => plot.passedBy(points), way);

/** The same for the corners of a path. Where nothing stands on it, it returns the very same ones. */
function around(plots: readonly Plot[], points: Float32Array): Float32Array {
  const line = spotsOf(points);
  const led = aroundAll(plots, line);
  const isSame = led.length === line.length && led.every((spot, i) => spot === line[i]);
  return isSame ? points : Float32Array.from(led.flat());
}
