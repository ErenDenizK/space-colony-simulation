import { beforeAll, describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { DECK } from '../../src/view/aloft.ts';
import { outOf } from '../../src/view/deck-layout.ts';
import { RAFT_HALF } from '../../src/view/honeycomb.ts';
import { bulkOf, type Bulk } from '../../src/view/objects/bulk.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import type { RaisedModel } from '../../src/view/objects/raising.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { ShownColony } from '../../src/view/shown.ts';
import { shutBy, Sites, type Cover } from '../../src/view/sites.ts';
import type { Town } from '../../src/view/town.ts';
import { isCovered } from '../../src/view/unfolding.ts';
import { waysOf } from '../../src/view/ways.ts';
import { buildWorld, groundAt, terrainOf } from '../../src/view/world.ts';

/** Places of corners in the world, three numbers each. */
type Corners = Float32Array;

/** On a busy machine, a town takes longer than the usual ten seconds. */
const PATIENCE_MILLISECONDS = 240_000;

const quiet = new Proxy(
  {},
  { get: (_, key) => (key === 'flotilla' ? null : () => null) },
) as unknown as Town;

type Ground = (x: number, z: number) => number;

function townOn(id: string, seed: number, years: number): { colony: ShownColony; ground: Ground } {
  const planet = findPreset(id);
  const { state } = runColony(createExperiment(planet, seed, {}, years));
  const world = buildWorld(planet, 120);
  const place = {
    ...{ planet, facts: derivePlanet(planet.parameters), world, terrain: terrainOf(world) },
  };
  return {
    colony: new ShownColony(place, quiet, state),
    ground: (x, z) => groundAt(world, place.terrain, x, z),
  };
}

/** A place in the space of a thing. */
function within(p: Omit<Placement, 'kind'>, x: number, z: number): [number, number] {
  const [s, c] = [Math.sin(p.heading), Math.cos(p.heading)];
  const [dx, dz] = [x - p.x, z - p.z];
  return [(c * dx - s * dz) / p.scale, (s * dx + c * dz) / p.scale];
}

/** Every corner of the scaffold and of its cloth when all of it stands. */
function cornersOf({ at }: Cover): Corners {
  const [s, c] = [Math.sin(at.heading), Math.cos(at.heading)];
  return Float32Array.from(
    (['scaffold', 'site-cloth'] as const).flatMap((kind) => {
      const level = objectModel(kind, at.variant).levels[0]!;
      level.request();
      const { array } = level.mesh!.geometry.getAttribute('position');
      (objectModel(kind, at.variant) as RaisedModel).forget();
      const out: number[] = [];
      for (let i = 0; i < array.length; i += 3) {
        const [x, y, z] = [array[i]!, array[i + 1]!, array[i + 2]!];
        out.push(at.x + c * x + s * z, at.y + y, at.z - s * x + c * z);
      }
      return out;
    }),
  );
}

/**
 * Some buildings nearly touch each other or reach over the edge of their deck. There a scaffold is no
 * farther from the walls than this, in meters.
 */
const HUGS = 0.3;

/** A building, and what was measured of it. */
class Body {
  readonly at: Placement;
  readonly bulk: Bulk;
  readonly half: readonly [number, number];
  /** Nothing of it is farther away than this from its middle. */
  readonly reach: number;
  private readonly sin: number;
  private readonly cos: number;

  constructor(at: Placement) {
    const model = objectModel(at.kind, at.variant);
    this.at = at;
    this.bulk = bulkOf(model);
    this.half = [model.width / 2, model.depth / 2];
    this.reach = Math.hypot(...this.half) * at.scale;
    [this.sin, this.cos] = [Math.sin(at.heading), Math.cos(at.heading)];
  }

  /** Whether a corner is in it, as far as the measured heights tell. */
  holds(x: number, y: number, z: number): boolean {
    const { at, bulk, half, sin, cos } = this;
    const [dx, dz] = [x - at.x, z - at.z];
    const right = (cos * dx - sin * dz) / at.scale;
    const ahead = (sin * dx + cos * dz) / at.scale;
    if (Math.abs(right) > half[0] || Math.abs(ahead) > half[1]) return false;
    const [column, row] = [Math.floor(right - bulk.x), Math.floor(ahead - bulk.z)];
    if (column < 0 || row < 0 || column >= bulk.columns || row >= bulk.rows) return false;
    const height = bulk.heights[row * bulk.columns + column]!;
    return height > 0.3 && (y - at.y) / at.scale < height - 0.25;
  }

  /** Whether a place is in the box around it, or close to that. */
  isAround(x: number, z: number): boolean {
    const [right, ahead] = within(this.at, x, z);
    return Math.abs(right) < this.half[0] + HUGS && Math.abs(ahead) < this.half[1] + HUGS;
  }

  /** Whether a place is over its ground or so close to a wall that no scaffold can stay farther in. */
  isBeside(x: number, z: number): boolean {
    const { bulk } = this;
    const [right, ahead] = within(this.at, x, z);
    const isNear = (column: number, row: number): boolean =>
      column >= 0 &&
      row >= 0 &&
      column < bulk.columns &&
      row < bulk.rows &&
      bulk.heights[row * bulk.columns + column]! > 0;
    // The empty corner of a round hall is not its ground.
    return [-HUGS, 0, HUGS].some((a) =>
      [-HUGS, 0, HUGS].some((b) =>
        isNear(Math.floor(right + a - bulk.x), Math.floor(ahead + b - bulk.z)),
      ),
    );
  }
}

/** Whether two buildings touch by themselves. Then no scaffold can stand between them. */
function isTouching(one: Body, other: Body): boolean {
  const { at, bulk } = one;
  const [sin, cos] = [Math.sin(at.heading), Math.cos(at.heading)];
  const beyond = [-HUGS, 0.5, 1 + HUGS];
  return bulk.heights.some((height, i) => {
    if (height === 0) return false;
    const [column, row] = [i % bulk.columns, Math.floor(i / bulk.columns)];
    return beyond.some((a) =>
      beyond.some((b) => {
        const right = (bulk.x + column + a) * at.scale;
        const ahead = (bulk.z + row + b) * at.scale;
        const [x, z] = [at.x + cos * right + sin * ahead, at.z - sin * right + cos * ahead];
        return other.holds(x, at.y + 0.2, z);
      }),
    );
  });
}

/** Whether somebody would be behind the cloth, or in it, anywhere but in a gate. */
function isBlocked({ frame }: Cover, x: number, z: number, half: number): boolean {
  const { xs, zs, gates, notches } = frame;
  const isInNotch = notches.some(
    ({ isRight, isFront, column, row }) =>
      (isRight ? x - half > xs[column]! : x + half < xs[column]!) &&
      (isFront ? z - half > zs[row]! : z + half < zs[row]!),
  );
  if (isInNotch) return false;
  const isIn =
    x > xs[0]! - half && x < xs.at(-1)! + half && z > zs[0]! - half && z < zs.at(-1)! + half;
  return (
    isIn &&
    !gates.some(({ side, field }) => {
      const lines = side % 2 === 0 ? xs : zs;
      const along = side % 2 === 0 ? x : z;
      return along - half > lines[field]! - 0.05 && along + half < lines[field + 1]! + 0.05;
    })
  );
}

const solid = new Map<number, (x: number, z: number, half: number) => boolean>();
/** Tells whether anything of a site is as close as `half` to somebody, up to the height of a head. */
function cornersNear({ at }: Cover): (x: number, z: number, half: number) => boolean {
  const known = solid.get(at.variant);
  if (known) return known;
  const cells = new Map<string, [number, number][]>();
  for (const kind of ['scaffold', 'site-cloth'] as const) {
    const level = objectModel(kind, at.variant).levels[0]!;
    level.request();
    const { array } = level.mesh!.geometry.getAttribute('position');
    for (let i = 0; i < array.length; i += 3) {
      const [x, y, z] = [array[i]!, array[i + 1]!, array[i + 2]!];
      // A pole has corners only at its foot, in the ground, and at its top.
      if (y > 1.85) continue;
      const cell = `${Math.floor(x)} ${Math.floor(z)}`;
      const near = cells.get(cell);
      if (near) near.push([x, z]);
      else cells.set(cell, [[x, z]]);
    }
  }
  const isNear = (x: number, z: number, half: number): boolean =>
    [-1, 0, 1].some((i) =>
      [-1, 0, 1].some((k) =>
        cells
          .get(`${Math.floor(x) + i} ${Math.floor(z) + k}`)
          ?.some(([ax, az]) => Math.hypot(ax - x, az - z) < half),
      ),
    );
  solid.set(at.variant, isNear);
  return isNear;
}

/** What carries a town is below all of it. Ropes lead from its edges into the air. */
const IGNORED = new Set([
  ...['raft', 'platform', 'lifting-envelope', 'landing-ship'],
  ...['mooring', 'plumb-line', 'hanging'],
]);

describe.each([
  ['mars', 924, 40],
  ['maren', 924, 100],
  ['trappist-1e', 3, 100],
  ['undine', 5, 100],
  ['venus', 7, 60],
] as const)('a building site on %s', (id, seed, years) => {
  let colony: ShownColony;
  /** Every site that the picture ever shows, as it stands behind closed cloth. */
  let all: { row: number; cover: Cover }[];
  const comes = (row: number): number => {
    const { from, structure } = colony.plan.placements[row]!;
    return from ?? colony.state.structures[structure ?? -1]?.builtDay ?? 0;
  };
  beforeAll(() => {
    const town = townOn(id, seed, years);
    ({ colony } = town);
    const { plan } = colony;
    const sites = new Sites(plan, town.ground);
    all = plan.placements.flatMap((p, row): typeof all => {
      if (!isCovered(p.kind) || comes(row) <= 0) return [];
      const shares = plan.placements.map((_, other) => (other === row ? 0.5 : 0));
      sites.jump();
      return sites.on(shares, () => 'comes', null).covers.map((cover) => ({ row, cover }));
    });
  }, PATIENCE_MILLISECONDS);

  it('goes through nothing that ever stands beside it, and stays on its deck', () => {
    const { placements, fleet, front } = colony.plan;
    const wrong: string[] = [];
    expect(all.length).toBeGreaterThan(10);
    const bodies = placements.map((p) => (IGNORED.has(p.kind) ? null : new Body(p)));
    for (const { row, cover } of all) {
      const own = placements[row]!;
      const body = bodies[row]!;
      const corners = cornersOf(cover);
      const near = bodies.filter((other, i) => {
        if (!other || i === row || i === own.on) return false;
        const away = Math.hypot(other.at.x - own.x, other.at.z - own.z);
        return away > 0.5 && away < body.reach + other.reach + 4;
      });
      const decks = placements.filter(({ kind }) => kind === (fleet ? 'raft' : 'platform'));
      const away = (p: Placement): number => Math.hypot(p.x - own.x, p.z - own.z);
      const deck = decks.length > 0 && decks.reduce((a, b) => (away(b) < away(a) ? b : a));
      const covered = [body, ...(own.on === undefined ? [] : [bodies[own.on]!])];
      const hit = new Set<string>();
      const others = new Set<Body>();
      for (let i = 0; i < corners.length; i += 3) {
        const [x, y, z] = [corners[i]!, corners[i + 1]!, corners[i + 2]!];
        if (deck && y < own.y - 0.35) hit.add('the deck');
        if (!covered.some((one) => one.isBeside(x, z)))
          for (const other of near) if (other!.holds(x, y, z)) others.add(other!);
        if (!deck || covered.some((one) => one.isAround(x, z))) continue;
        const [right, ahead] = within({ ...deck, heading: fleet ? front : deck.heading }, x, z);
        const isOff = fleet
          ? outOf(right, ahead) > RAFT_HALF
          : Math.abs(right) > DECK.length / 2 || Math.abs(ahead) > DECK.depth / 2;
        if (isOff) hit.add('the edge');
      }
      for (const other of others)
        if (!covered.some((one) => isTouching(one, other))) hit.add(other.at.kind);
      for (const kind of hit) wrong.push(`${own.kind} at row ${row}: ${kind}`);
    }
    expect(wrong).toEqual([]);
  });

  it('leaves every way free, or nobody uses the door at its end', () => {
    const { placements, paths } = colony.plan;
    const until = placements.map((p) => p.until ?? Infinity);
    const ways = waysOf(placements, paths);
    const wrong: string[] = [];
    for (const { row, cover } of all) {
      const { x, z } = cover.at;
      const shut = shutBy([cover], colony.plan);
      const stands = (end: number): boolean => comes(end) <= comes(row) && until[end]! > comes(row);
      for (const { ends, points, half } of ways) {
        if (!ends.every((end) => !shut.has(end) && stands(end))) continue;
        const isCrossed = points.slice(1).some((to, i) => {
          const from = points[i]!;
          const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
          if (Math.hypot(from[0] - x, from[1] - z) > long + 25) return false;
          return Array.from({ length: Math.ceil(long / 0.4) + 1 }, (_, k) => {
            const t = Math.min(1, (k * 0.4) / Math.max(long, 1e-6));
            return within(
              cover.at,
              from[0] + (to[0] - from[0]) * t,
              from[1] + (to[1] - from[1]) * t,
            );
          }).some(([right, ahead]) => isBlocked(cover, right, ahead, half > 1 ? 1 : 0.24));
        });
        const names = ends.map((end) => `${placements[end]!.kind} ${end}`).join(' to ');
        if (isCrossed) wrong.push(`${names} through ${placements[row]!.kind} ${row}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('is never in the way of anybody who is outside', () => {
    const { placements, paths, fleet } = colony.plan;
    const wrong: string[] = [];
    let passed = 0;
    // Some of the days on which people build, and always those that change how others walk: where
    // a house grows, or where a scaffold stands in front of another door.
    const some = all.filter(
      ({ row, cover }, i) =>
        i % 6 === 0 ||
        placements[row]!.on !== undefined ||
        [...shutBy([cover], colony.plan)].some(
          (other) => other !== row && comes(other) < comes(row),
        ),
    );
    for (const { row } of some) {
      const p = placements[row]!;
      const days = p.on === undefined ? 40 : 14;
      const done = comes(row) - (p.on === undefined ? 0 : 40);
      colony.near = p;
      for (const share of [0.12, 0.5, 0.88]) {
        colony.moveTo(done - days * (1 - share), 0.5);
        for (let walked = 0; walked < 24; walked += 1.2) {
          const watch = { walked, seen: true, exact: true, playing: false, calm: false };
          if (walked === 0) colony.appear(false, watch);
          else colony.walk(walked, false);
          for (const cover of colony.covers) {
            const solids = cornersNear(cover);
            for (const one of colony.outside) {
              if (Math.hypot(one.x - cover.at.x, one.z - cover.at.z) > 25) continue;
              passed += 1;
              const [x, z] = within(cover.at, one.x, one.z);
              const half = one.kind === 'rover' ? 1 : 0.24;
              const why = isBlocked(cover, x, z, half)
                ? 'the cloth'
                : solids(x, z, half) && 'a pole';
              if (why) wrong.push(`${one.kind} in ${why} of row ${cover.over} for row ${row}`);
            }
          }
        }
      }
    }
    // At sea, hardly anybody is on the way from one deck to the next, and above the clouds nobody.
    if (paths.length > 0 && !fleet) expect(passed).toBeGreaterThan(30);
    expect([...new Set(wrong)]).toEqual([]);
  });
});
