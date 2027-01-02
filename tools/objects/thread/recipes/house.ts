/** Homes for up to five people. */

import { type Material, type Mesh, type Object3D, Raycaster, Vector3 } from 'three';
import { FLOOR_METERS, HouseForm } from '../../../../objects/src/objects/house/form';
import { BAY_LAMP, DOOR_LAMP } from '../../../../objects/src/objects/house/crate';
import { houseDoorway, LOCK_LAMP } from '../../../../objects/src/objects/house/door';
import { definition } from '../../../../objects/src/objects/house/index';
import { planRoom, type RoomPlan, STOOLS } from '../../../../objects/src/objects/house/room';
import type { Point, Stand } from '../../../../src/view/objects/manifest.ts';
import type { ColonyObject } from '../../../../objects/src/contract';
import type { Description, Recipe } from '../recipe.ts';

/**
 * Six homes, so that a street does not repeat one house. The seeds were chosen for quiet cloth: a
 * green curtain with a lamp behind it outshines the people, and a blind hides them.
 */
const SHAPES = [
  { bays: 6, windows: 1, seed: 27 },
  { bays: 4, windows: 2, seed: 50 },
  { bays: 7, windows: 2, seed: 53 },
  { bays: 5, windows: 1, seed: 29 },
  { bays: 6, windows: 2, seed: 81 },
  { bays: 5, windows: 2, seed: 73 },
];

/** Where the eye ends, seen from the middle of the window, in meters. `descent.ts` leads it there. */
const EYE = new Vector3(0.88, 0.15, 3.6);
/** Points of a face around its middle, and how many of them must be in sight. */
const FACE = [
  [0, 0],
  [-0.07, 0],
  [0.07, 0],
  [0, -0.07],
  [0, 0.07],
] as const;
const ENOUGH_OF_FACE = 3;

/** Whether nothing but glass is between two points. */
function isFree(root: Object3D, from: Vector3, to: Vector3): boolean {
  // Cloth has one side only, so what lies between is looked for from both ends.
  return [
    [from, to],
    [to, from],
  ].every(([start, end]) => {
    const way = end!.clone().sub(start!);
    return new Raycaster(start, way.clone().normalize(), 0.12, way.length() - 0.12)
      .intersectObject(root)
      .every(({ object }) => ((object as Mesh).material as Material).transparent);
  });
}

/**
 * Places for people, the best view first. Nobody stands in the furniture, and nobody hides behind a
 * blind, the ladder, or the bar of the window.
 */
function standsIn(root: Object3D, middle: Vector3, { window, living, bed }: Pick<RoomPlan, 'window' | 'living' | 'bed'>): Stand[] {
  const [left, right] = STOOLS;
  const all: [x: number, z: number, heading: number, seated: boolean, mark?: Stand['task'] | 'low'][] = [
    // In front of the pots on the sill, and so far from a curtain that the can shows beside it.
    [window - 1.72, 1.32, -0.2, false, 'plant'],
    [living + left[0], left[1], 0.8, true],
    [living + right[0], right[1], -0.3, true],
    // Between the stools and beside the bowl, for those not much higher than the table.
    [living - 1.2, 0.72, 0.1, false, 'low'],
    // Behind the table: between lamp and bar, and at the free end.
    [living - 1.35, -0.5, 0, false],
    [living - 1.92, -0.47, 0.05, false, 'table'],
    [window - 0.58, 1.1, -0.5, false],
    // On the edge of the berth.
    [bed - 3.3, -0.42, 0.35, true],
    [bed - 2.75, -0.42, 0.25, true],
  ];
  const eye = middle.clone().add(EYE);
  root.updateMatrixWorld(true);
  const shows = (x: number, faceMeters: number, z: number): boolean => {
    const seen = FACE.filter(([dx, dy]) =>
      isFree(root, eye, new Vector3(x + dx, FLOOR_METERS + faceMeters + dy, z + 0.08)),
    );
    return seen.length >= ENOUGH_OF_FACE;
  };
  return all.flatMap(([x, z, heading, seated, mark]) => {
    const place: Stand = { at: [x, FLOOR_METERS, z], heading, seated };
    if (seated) return shows(x, 1.14, z) ? [place] : [];
    // Who tends a plant bends over it.
    if (mark !== 'low' && shows(x, mark === 'plant' ? 1.44 : 1.5, z))
      return [mark ? { ...place, task: mark } : place];
    return shows(x, 1.1, z) ? [{ ...place, low: true }] : [];
  });
}

function describe(built: ColonyObject, { values, footing }: Recipe): Description {
  const form = new HouseForm({ bays: values.bays!, windows: values.windows!, footing });
  const plan = planRoom(form);
  const shift = -((7.9 - form.lengthMeters) / 2 + (footing === 'deck' ? 0.33 : 0));
  const moved = (x: number, y: number, z: number): Point => [x + shift, y, z];
  // The first one is the large window of the living room, where the eye arrives.
  const windows = form.openings.map(({ center, width, height, side }) => ({
    center: moved(center.x, center.y, center.z),
    heading: side === 1 ? 0 : Math.PI,
    width,
    height,
    room: 0,
  }));
  return {
    lamps: [
      { at: moved(plan.lantern.x, plan.lantern.y - 0.1, plan.lantern.z), room: 0 },
      { at: moved(plan.bed - 3.6, 3.44, -0.06), room: 0 },
      { at: moved(plan.living - 1.2, 1.95, -1.1), room: 0 },
      { at: moved(plan.bed - 3.4, 1.9, -0.9), room: 0 },
      { at: moved(plan.living - 0.4, 1.7, 1), room: 0 },
      { at: moved(BAY_LAMP.x, BAY_LAMP.y, BAY_LAMP.z), room: 1 },
      { at: moved(LOCK_LAMP.x, LOCK_LAMP.y, LOCK_LAMP.z), room: 2 },
      { at: moved(DOOR_LAMP.x, DOOR_LAMP.y - 0.22, DOOR_LAMP.z - 0.1), room: 3 },
    ],
    windows,
    stands: standsIn(built.root, new Vector3(...windows[0]!.center), {
      window: plan.window + shift,
      living: plan.living + shift,
      bed: plan.bed + shift,
    }),
    rooms: { room: 0, bay: 1, lock: 2, inner: 2, porch: 3 },
    shining: { skylight: 0, lantern: 0, glow: 0 },
    door: houseDoorway(shift),
  };
}

export const recipes: Recipe[] = SHAPES.map(({ seed, ...shape }, i) => ({
  id: `house-${i}`,
  definition,
  seed,
  values: { ...shape, wear: 0.4, dust: 0.5, lit: 1 },
  footing: 'soil',
  describe,
}));
