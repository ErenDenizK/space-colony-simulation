/**
 * Looks for what is wrong with a town on a world that nobody designed: whether it hovers, stands in
 * water, or cuts through itself. It runs the code of the page, without a picture.
 */

import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { meanOf } from '../../src/view/exposure.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { bulkOf } from '../../src/view/objects/bulk.ts';
import { allArrived, setReader } from '../../src/view/objects/library.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { ShownColony } from '../../src/view/shown.ts';
import type { Town } from '../../src/view/town.ts';
import { buildWorld, shoreAt, terrainOf, type WorldData } from '../../src/view/world.ts';
import type { StrangeWorld } from './draw.ts';
import { brokenIn, soundText, type Fault } from './numbers.ts';

/** Nobody sees a hole smaller than this between a wall and the ground, in meters. */
const HOLE = 0.6;
/** Two buildings cut into each other from this much common ground on, in square meters. */
const SHARED = 3;
/** Lower things, such as steps and ropes, may touch. In meters. */
const STANDS = 0.6;
/** What carries a town on water or in the air. */
const CARRIES: ReadonlySet<string> = new Set([
  'platform',
  'raft',
  'raft-link',
  'raft-edge',
  'gangway',
]);
const SEGMENTS = 120;

const QUIET = new Proxy(
  {},
  { get: (_, key) => (key === 'flotilla' ? null : () => null) },
) as unknown as Town;

/** The middle and the corners of the lot of a thing, drawn in a little. */
function lotOf({ kind, variant, x, z, heading, scale }: Placement): [x: number, z: number][] {
  const { width, depth } = objectModel(kind, variant);
  const [s, c] = [Math.sin(heading), Math.cos(heading)];
  return [
    [0, 0],
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([a, b]) => {
    const [right, ahead] = [0.45 * a! * width * scale, 0.45 * b! * depth * scale];
    return [x + c * right + s * ahead, z - s * right + c * ahead];
  });
}

/** Square meters of ground on which walls of both things stand, as far as their heights are known. */
export function sharedGround(a: Placement, b: Placement): number {
  const [first, second] = [
    bulkOf(objectModel(a.kind, a.variant)),
    bulkOf(objectModel(b.kind, b.variant)),
  ];
  const [as, ac] = [Math.sin(a.heading), Math.cos(a.heading)];
  const [bs, bc] = [Math.sin(b.heading), Math.cos(b.heading)];
  let shared = 0;
  for (let row = 0; row < first.rows; row += 1)
    for (let column = 0; column < first.columns; column += 1) {
      if (first.heights[row * first.columns + column]! < STANDS) continue;
      const [right, ahead] = [(first.x + column + 0.5) * a.scale, (first.z + row + 0.5) * a.scale];
      const [dx, dz] = [a.x + ac * right + as * ahead - b.x, a.z - as * right + ac * ahead - b.z];
      const i = Math.floor((bc * dx - bs * dz) / b.scale - second.x);
      const k = Math.floor((bs * dx + bc * dz) / b.scale - second.z);
      if (i < 0 || k < 0 || i >= second.columns || k >= second.rows) continue;
      if (second.heights[k * second.columns + i]! >= STANDS) shared += a.scale * a.scale;
    }
  return shared;
}

/** What is wrong with the picture's own numbers. */
function faultsOfWorld(name: string, world: WorldData): Fault[] {
  const broken = brokenIn({
    look: world.look,
    air: world.air,
    adapted: world.adapted,
    exposureInSpace: world.exposureInSpace,
    mean: meanOf(world.look, false),
    mesh: world.mesh.patches,
    surface: world.surface,
    tones: world.tones,
    sea: world.sea,
    clouds: world.clouds,
    lay: world.lay?.values,
  });
  return broken.map((what) => ({ world: name, kind: 'picture number', what }));
}

/** Tells how to read the files of the objects, without which nobody knows where a thing stands. */
export const readingWith = setReader;

/** Lets people live there, and looks at the town that they leave. */
export async function faultsOfTown(
  { name, planet, isSettled }: StrangeWorld,
  luck = 1,
  years = 30,
): Promise<Fault[]> {
  const world = buildWorld(planet, SEGMENTS);
  const faults = faultsOfWorld(name, world);
  const fault = (kind: string, what: string): void => void faults.push({ world: name, kind, what });
  if (!isSettled) return faults;
  const { state } = runColony(createExperiment(planet, luck, {}, years));
  for (const what of brokenIn({
    stocks: state.stocks,
    power: state.power,
    air: state.air,
    history: state.history.slice(-3),
  }))
    fault('colony number', what);
  const terrain = terrainOf(world);
  const colony = new ShownColony({ planet, facts: world.facts, world, terrain }, QUIET, state);
  // People level the ground under a building on the day on which it stands.
  colony.moveTo(state.clock.day, 0.5);
  colony['settleGround']();
  await allArrived();
  colony.refine();
  const { placements, fleet } = colony.plan;
  const floats = world.look.cloudWorld || world.look.landless || fleet;
  const wetKind = world.look.sea.kind;
  const buildings = placements.filter(
    ({ structure, on, up }) => structure !== null && on === undefined && !up,
  );
  const label = ({ kind, x, z }: Placement): string =>
    `${kind} at ${x.toFixed(0)}, ${z.toFixed(0)}`;
  for (const thing of placements) {
    if (![thing.x, thing.y, thing.z, thing.heading, thing.scale].every(Number.isFinite))
      fault('place', `${thing.kind} stands nowhere`);
  }
  if (!floats)
    for (const thing of buildings) {
      const floors = lotOf(thing).map(([x, z]) => colony.floorAt(x, z) - thing.y);
      const [low, high] = [Math.min(...floors), Math.max(...floors)];
      if (low < -HOLE) fault('hovers', `${label(thing)} by ${(-low).toFixed(1)} m`);
      if (high > 2.5) fault('buried', `${label(thing)} under ${high.toFixed(1)} m`);
      if (wetKind !== 'none' && lotOf(thing).some(([x, z]) => shoreAt(world, terrain, x, z).wet))
        fault('in water', `${label(thing)} (${wetKind})`);
    }
  const until = ({ structure, until: end }: Placement): number =>
    end ?? state.structures[structure!]!.clearedDay ?? Infinity;
  const since = ({ structure }: Placement): number => state.structures[structure!]!.builtDay;
  for (const [i, a] of buildings.entries())
    for (const b of buildings.slice(i + 1)) {
      if (a.structure === b.structure || Math.hypot(a.x - b.x, a.z - b.z) > 60) continue;
      if (since(a) >= until(b) || since(b) >= until(a)) continue;
      if (CARRIES.has(a.kind) || CARRIES.has(b.kind)) continue;
      const shared = sharedGround(a, b);
      if (shared > SHARED)
        fault('cuts', `${label(a)} and ${label(b)} over ${shared.toFixed(0)} m²`);
    }
  // What lifts a town in the air is drawn with its decks.
  const placed = new Set(buildings.map(({ structure }) => structure));
  const homeless = state.structures.filter(
    ({ id, kind }) => kind !== 'lifting-envelope' && !placed.has(id),
  );
  if (homeless.length > 0)
    fault(
      'no place',
      `${homeless.length} of ${state.structures.length} buildings, such as a ${homeless[0]!.kind}`,
    );
  for (const { text } of state.log as unknown as { text?: string }[])
    if (text !== undefined && !soundText(text)) fault('log', text);
  return faults;
}
