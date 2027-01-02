/**
 * Looks for what is wrong with a town on a world that nobody designed: whether it hovers, stands in
 * water, or cuts through itself. It runs the code of the page, without a picture.
 */

import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { meanOf } from '../../src/view/exposure.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { ShownColony } from '../../src/view/shown.ts';
import type { Town } from '../../src/view/town.ts';
import { buildWorld, shoreAt, terrainOf, type WorldData } from '../../src/view/world.ts';
import type { StrangeWorld } from './draw.ts';
import { brokenIn, soundText, type Fault } from './numbers.ts';

/** Nobody sees a hole smaller than this between a wall and the ground, in meters. */
const HOLE = 0.6;
/** Two buildings may lean on each other by this much, in meters. */
const LEANS = 1.2;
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

/** How far two lots reach into each other, in meters. 0 or less where they do not. */
export function overlapOf(a: Placement, b: Placement): number {
  const [first, second] = [a, b].map((at) => {
    const { width, depth } = objectModel(at.kind, at.variant);
    return { at, half: [(width / 2) * at.scale, (depth / 2) * at.scale] as const };
  }) as [
    { at: Placement; half: readonly [number, number] },
    { at: Placement; half: readonly [number, number] },
  ];
  let least = Infinity;
  for (const { at } of [first, second])
    for (const turn of [0, Math.PI / 2]) {
      const axis = [Math.cos(at.heading + turn), -Math.sin(at.heading + turn)] as const;
      const reach = ({ at: of, half }: typeof first): number =>
        half[0] * Math.abs(axis[0] * Math.cos(of.heading) - axis[1] * Math.sin(of.heading)) +
        half[1] * Math.abs(axis[0] * Math.sin(of.heading) + axis[1] * Math.cos(of.heading));
      const apart = Math.abs((a.x - b.x) * axis[0] + (a.z - b.z) * axis[1]);
      least = Math.min(least, reach(first) + reach(second) - apart);
    }
  return least;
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

/** Lets people live there, and looks at the town that they leave. */
export function faultsOfTown(
  { name, planet, isSettled }: StrangeWorld,
  luck = 1,
  years = 30,
): Fault[] {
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
      if (a.kind === 'platform' || b.kind === 'platform') continue;
      const deep = overlapOf(a, b);
      if (deep > LEANS) fault('cuts', `${label(a)} and ${label(b)} by ${deep.toFixed(1)} m`);
    }
  const standing = state.structures.filter(({ status }) => status !== 'ruined').length;
  if (standing > 0 && buildings.length === 0) fault('empty', `${standing} buildings have no place`);
  for (const { text } of state.log as unknown as { text?: string }[])
    if (text !== undefined && !soundText(text)) fault('log', text);
  return faults;
}
