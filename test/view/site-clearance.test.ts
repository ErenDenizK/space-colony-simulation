import { readFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { DECK } from '../../src/view/aloft.ts';
import { outOf } from '../../src/view/deck-layout.ts';
import { RAFT_HALF } from '../../src/view/honeycomb.ts';
import { bulkOf, type Bulk } from '../../src/view/objects/bulk.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { wallsAround } from '../../src/view/objects/frame.ts';
import { allArrived, setReader } from '../../src/view/objects/library.ts';
import { FINISH } from '../../src/view/objects/model.ts';
import type { RaisedModel } from '../../src/view/objects/raising.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { ShownColony } from '../../src/view/shown.ts';
import { shutBy, Sites, type Cover } from '../../src/view/sites.ts';
import type { Town } from '../../src/view/town.ts';
import { isCovered } from '../../src/view/unfolding.ts';
import { waysOf } from '../../src/view/ways.ts';
import { buildWorld, groundAt, terrainOf } from '../../src/view/world.ts';
import { makeObjects } from '../../tools/objects/make.ts';
import { storedTown } from './stored.ts';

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
  const state = storedTown(id, seed, years);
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

const shapes = new Map<number, Corners>();
/** Every corner of the scaffold and of its cloth when all of it stands. */
function cornersOf({ at }: Cover): Corners {
  let shape = shapes.get(at.variant);
  if (!shape) {
    const parts = (['scaffold', 'site-cloth'] as const).map((kind) => {
      const model = objectModel(kind, at.variant) as RaisedModel;
      model.levels[0]!.request();
      const { array } = model.levels[0]!.mesh!.geometry.getAttribute('position');
      model.forget();
      return array as Float32Array;
    });
    shape = Float32Array.from(parts.flatMap((array) => [...array]));
    shapes.set(at.variant, shape);
  }
  const [s, c] = [Math.sin(at.heading), Math.cos(at.heading)];
  const corners = new Float32Array(shape.length);
  for (let i = 0; i < shape.length; i += 3) {
    const [x, y, z] = [shape[i]!, shape[i + 1]!, shape[i + 2]!];
    corners.set([at.x + c * x + s * z, at.y + y, at.z - s * x + c * z], i);
  }
  return corners;
}

/**
 * Some buildings nearly touch each other or reach over the edge of their deck. There a scaffold is no
 * farther from the walls than this, in meters.
 */
const HUGS = 0.3;

/** Maps of the ground are this exact, in meters. */
const HALF_AND = 0.45;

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

/** Width of the squares in which `Exact` keeps heights, in meters. */
const FINE = 0.25;

/**
 * Heights of a model as its mesh has them. `Body` only knows them by the square meter, so where it
 * finds something, this tells whether that is true.
 */
class Exact {
  private readonly heights = new Map<string, number>();

  constructor(kind: Placement['kind'], variant: number) {
    const { geometry } = objectModel(kind, variant).levels[0]!.mesh!;
    const [p, index] = [geometry.getAttribute('position'), geometry.getIndex()!];
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const at = index.getX(i + k);
        return [p.getX(at), p.getY(at), p.getZ(at)] as const;
      }) as [Triple, Triple, Triple];
      const long = Math.max(
        ...[a, b, c].map((q, k) => Math.hypot(...q.map((v, axis) => v - [b, c, a][k]![axis]!))),
      );
      const steps = Math.ceil(long / (FINE / 2)) || 1;
      for (let u = 0; u <= steps; u += 1)
        for (let v = 0; v <= steps - u; v += 1) {
          const [x, y, z] = [0, 1, 2].map(
            (axis) => a[axis]! + ((b[axis]! - a[axis]!) * u + (c[axis]! - a[axis]!) * v) / steps,
          ) as unknown as Triple;
          const square = this.squareAt(x, z);
          this.heights.set(square, Math.max(this.heights.get(square) ?? 0, y));
        }
    }
  }

  private squareAt(x: number, z: number): string {
    return `${Math.floor(x / FINE)} ${Math.floor(z / FINE)}`;
  }

  /** Whether something of it is over a place, or at it. */
  reaches(x: number, y: number, z: number): boolean {
    return (this.heights.get(this.squareAt(x, z)) ?? 0) > y;
  }
}
type Triple = readonly [number, number, number];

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

/**
 * How far a rover, turned by an angle against a site, is into the cloth or into anything that stands
 * around it, up to its roof. It is 3.2 meters wide.
 */
function isRoverIn(cover: Cover, x: number, z: number, turn: number): boolean {
  const { width, depth } = objectModel('rover', 0);
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  const near = cornersNear(cover);
  const steps = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
  return steps.some((u) =>
    steps.some((v) => {
      const [right, ahead] = [(u * width) / 2, (v * depth) / 2];
      const [atX, atZ] = [x + cos * right + sin * ahead, z - sin * right + cos * ahead];
      return isBlocked(cover, atX, atZ, 0) || near(atX, atZ, 0.2);
    }),
  );
}

/** How far a place is from the walls of cloth of a site, in meters. */
function besideCloth({ at, frame: { xs, zs } }: Cover, x: number, z: number): number {
  const [right, ahead] = within(at, x, z);
  return Math.hypot(
    Math.max(xs[0]! - right, 0, right - xs.at(-1)!),
    Math.max(zs[0]! - ahead, 0, ahead - zs.at(-1)!),
  );
}

/** Height of the cloth over a place in the space of a site, where it hangs lowest. */
function roofOver({ frame: { xs, zs, heights } }: Cover, x: number, z: number): number {
  const fieldOf = (lines: readonly number[], value: number): [number, number] => {
    let field = 0;
    while (field < lines.length - 2 && lines[field + 1]! < value) field += 1;
    return [field, (value - lines[field]!) / (lines[field + 1]! - lines[field]!)];
  };
  const [[column, s], [row, t]] = [fieldOf(xs, x), fieldOf(zs, z)];
  const high = (i: number, k: number): number => heights[(row + k) * xs.length + column + i]!;
  const flat =
    (1 - t) * (high(0, 0) * (1 - s) + high(1, 0) * s) + t * (high(0, 1) * (1 - s) + high(1, 1) * s);
  return flat - ROOF_SAGS * 16 * s * (1 - s) * t * (1 - t);
}
/** How far the roof hangs down between its bars, in meters. */
const ROOF_SAGS = 0.2;

/** What carries a town is below all of it. Ropes lead from its edges into the air. */
const IGNORED = new Set([
  ...['raft', 'platform', 'lifting-envelope', 'landing-ship'],
  ...['mooring', 'plumb-line', 'hanging'],
]);

beforeAll(async () => {
  const { files } = await makeObjects();
  setReader(async (file) => Uint8Array.from(await readFile(files.get(file)!)).buffer);
}, PATIENCE_MILLISECONDS);

describe.each([
  ['mars', 924, 40],
  ['maren', 924, 100],
  ['trappist-1e', 3, 100],
  // A family walks to a house here whose gate is narrow for all of them side by side.
  ['trappist-1e', 1, 60],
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
      return sites.on(shares, () => 'comes').covers.map((cover) => ({ row, cover }));
    });
  }, PATIENCE_MILLISECONDS);

  it('goes through nothing that ever stands beside it, and stays on its deck', async () => {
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
        // What a household keeps outside comes years after the scaffold of its house has gone.
        if (other.at.kind === 'beside' && other.at.on === row) return false;
        // What a blow has left beside a finished building never meets its scaffold.
        if (other.at.kind === 'remains' && other.at.from! > comes(row)) return false;
        const away = Math.hypot(other.at.x - own.x, other.at.z - own.z);
        return away > 0.5 && away < body.reach + other.reach + 4;
      });
      const decks = placements.filter(({ kind }) => kind === (fleet ? 'raft' : 'platform'));
      const away = (p: Placement): number => Math.hypot(p.x - own.x, p.z - own.z);
      const deck = decks.length > 0 && decks.reduce((a, b) => (away(b) < away(a) ? b : a));
      const covered = [body, ...(own.on === undefined ? [] : [bodies[own.on]!])];
      const hit = new Set<string>();
      const others = new Map<Body, Triple[]>();
      for (let i = 0; i < corners.length; i += 3) {
        const [x, y, z] = [corners[i]!, corners[i + 1]!, corners[i + 2]!];
        if (deck && y < own.y - 0.35) hit.add('the deck');
        if (!covered.some((one) => one.isBeside(x, z)))
          for (const other of near)
            if (other!.holds(x, y, z)) {
              const [right, ahead] = within(other!.at, x, z);
              const at = [right, (y - other!.at.y) / other!.at.scale, ahead] as const;
              others.set(other!, [...(others.get(other!) ?? []), at]);
            }
        if (!deck || covered.some((one) => one.isAround(x, z))) continue;
        const [right, ahead] = within({ ...deck, heading: fleet ? front : deck.heading }, x, z);
        const isOff = fleet
          ? outOf(right, ahead) > RAFT_HALF
          : Math.abs(right) > DECK.length / 2 || Math.abs(ahead) > DECK.depth / 2;
        if (isOff) hit.add('the edge');
      }
      for (const [other, places] of others) {
        if (covered.some((one) => isTouching(one, other))) continue;
        const { kind, variant } = other.at;
        objectModel(kind, variant).levels[0]!.request();
        await allArrived();
        const exact = new Exact(kind, variant);
        if (places.some(([x, y, z]) => exact.reaches(x, y, z))) hit.add(kind);
      }
      for (const kind of hit) wrong.push(`${own.kind} at row ${row}: ${kind}`);
    }
    expect(wrong).toEqual([]);
  });

  it('hides all of what stands behind it, down to the last rope', async () => {
    const { placements } = colony.plan;
    // Each building behind each shape of cloth, once.
    const pairs = new Map<string, { cover: Cover; hidden: Placement }>();
    for (const { row, cover } of all)
      for (const hidden of [placements[row]!, placements[placements[row]!.on ?? row]!])
        pairs.set(`${cover.at.variant} ${hidden.kind} ${hidden.variant}`, { cover, hidden });
    const models = [...pairs.values()].map(({ hidden }) =>
      objectModel(hidden.kind, hidden.variant),
    );
    for (const model of models) model.levels[0]!.request();
    await allArrived();
    const wrong = new Set<string>();
    for (const [name, { cover, hidden }] of pairs) {
      const model = objectModel(hidden.kind, hidden.variant);
      const [left, back, right, front] = wallsAround(model);
      const { xs, zs, notches } = cover.frame;
      const { geometry } = model.levels[0]!.mesh!;
      const [position, paint] = [geometry.getAttribute('position'), geometry.getAttribute('paint')];
      for (let i = 0; i < position.count; i += 1) {
        // Soil lies against the foot of the cloth.
        if (Math.round(paint.getW(i) * 255) === FINISH.soil || position.getY(i) < 0) continue;
        // `putOut` in `shaders/object.ts` does this as long as there is a scaffold.
        const x = Math.min(right, Math.max(left, position.getX(i))) * hidden.scale;
        const z = Math.min(front, Math.max(back, position.getZ(i))) * hidden.scale;
        const y = position.getY(i) * hidden.scale;
        const isOut = x < xs[0]! || x > xs.at(-1)! || z < zs[0]! || z > zs.at(-1)!;
        if (isOut) wrong.add(`${name}: a wall`);
        else if (y > roofOver(cover, x, z)) wrong.add(`${name}: the roof`);
        const isInNotch = notches.some(
          ({ isRight, isFront, column, row }) =>
            (isRight ? x > xs[column]! : x < xs[column]!) &&
            (isFront ? z > zs[row]! : z < zs[row]!),
        );
        if (isInNotch) wrong.add(`${name}: a corner that is left out`);
      }
    }
    expect([...wrong]).toEqual([]);
  });

  it('stands on its own half of the ground between two sites', () => {
    const covers = [...new Map(all.map(({ cover }) => [cover.at, cover])).values()];
    const wrong: string[] = [];
    for (const one of covers) {
      const near = covers.filter(({ at }) => {
        const away = Math.hypot(at.x - one.at.x, at.z - one.at.z);
        return away > 0.5 && away < 45;
      });
      const corners = near.length > 0 ? cornersOf(one) : [];
      for (const other of near) {
        let most = 0;
        for (let i = 0; i < corners.length; i += 3) {
          const [x, z] = [corners[i]!, corners[i + 2]!];
          const away = besideCloth(other, x, z);
          if (away < 4) most = Math.max(most, besideCloth(one, x, z) - away);
        }
        if (most > HALF_AND) wrong.push(`${one.over} and ${other.over}: ${most.toFixed(2)} m`);
      }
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

  it(
    'is never in the way of anybody who is outside',
    () => {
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
                const why =
                  one.kind === 'rover'
                    ? isRoverIn(cover, x, z, one.heading - cover.at.heading) && 'the scaffold'
                    : isBlocked(cover, x, z, 0.24)
                      ? 'the cloth'
                      : solids(x, z, 0.24) && 'a pole';
                if (why) wrong.push(`${one.kind} in ${why} of row ${cover.over} for row ${row}`);
              }
            }
          }
        }
      }
      // At sea, hardly anybody is on the way from one deck to the next, and above the clouds nobody.
      if (paths.length > 0 && !fleet) expect(passed).toBeGreaterThan(15);
      expect([...new Set(wrong)]).toEqual([]);
    },
    PATIENCE_MILLISECONDS,
  );
});
