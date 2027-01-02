/** The ground on which people build something by hand, and what stands so close that it is in the way. */

import { objectModel } from './objects/catalog.ts';
import { wallsAround } from './objects/frame.ts';
import { besideOf, type Block } from './routes.ts';
import type { Placement } from './settlement.ts';
import type { Cover } from './sites.ts';
import { isCovered } from './unfolding.ts';

/** The ground of a building, seen from its gate: how far it reaches to each side and to the gate. */
export interface Ground {
  x: number;
  z: number;
  heading: number;
  half: number;
  front: number;
}

/** From the walls of a building to the cloth around them, in meters. */
const CLOTH_APART = 0.35;
/** What is farther than this from the ground of a site is in nobody's way there, in meters. */
const NEAR = 4;
/** Poles stand so far outside of the cloth on both sides together, in meters. */
const POLES = 0.4;

/** The walls of a thing that stands, without what lies low around them. */
function boxOf({ kind, variant, x, z, heading, scale }: Placement): Block {
  const [left, back, right, front] = wallsAround(objectModel(kind, variant));
  const [atX, atZ] = besideOf(
    { x, z, heading },
    ((left + right) / 2) * scale,
    ((back + front) / 2) * scale,
  );
  const [width, depth] = [(right - left) * scale, (front - back) * scale];
  return { x: atX, z: atZ, heading, width, depth };
}

/** All that a thing takes, with what lies low around it. */
export function wholeOf({ kind, variant, x, z, heading, scale }: Placement): Block {
  const { width, depth } = objectModel(kind, variant);
  return { x, z, heading, width: width * scale, depth: depth * scale };
}

/** The same for the cloth of a site with its poles. */
function clothOf({ at, frame: { xs, zs } }: Cover): Block {
  const [left, right, back, front] = [xs[0]!, xs.at(-1)!, zs[0]!, zs.at(-1)!];
  const [x, z] = besideOf(at, (left + right) / 2, (back + front) / 2);
  return { x, z, heading: at.heading, width: right - left + POLES, depth: front - back + POLES };
}

/** The ground of all things of a building. With `isEndways`, their fronts look along the street. */
export function groundOf(things: readonly Placement[], isEndways: boolean): Ground {
  const ground = {
    x: things.reduce((sum, { x }) => sum + x / things.length, 0),
    z: things.reduce((sum, { z }) => sum + z / things.length, 0),
    heading: things[0]!.heading + (isEndways ? Math.PI / 2 : 0),
  };
  const [sin, cos] = [Math.sin(ground.heading), Math.cos(ground.heading)];
  const corners = things.flatMap((thing) => {
    const box = boxOf(thing);
    return [-0.5, 0.5].flatMap((across) =>
      [-0.5, 0.5].map((along) => {
        const [x, z] = besideOf(box, across * box.width, along * box.depth);
        const [dx, dz] = [x - ground.x, z - ground.z];
        return { right: cos * dx - sin * dz, ahead: sin * dx + cos * dz };
      }),
    );
  });
  return {
    ...ground,
    half: Math.max(...corners.map(({ right }) => Math.abs(right))) + CLOTH_APART,
    front: Math.max(...corners.map(({ ahead }) => ahead)) + CLOTH_APART,
  };
}

/** The walls and the sites around a ground that people have to go around. */
export function wallsBeside(
  ground: Ground,
  buildings: readonly Placement[],
  covers: readonly Cover[],
): readonly Block[] {
  const reach = Math.hypot(ground.half, ground.front) + NEAR;
  const isNear = ({ x, z, width, depth }: Block): boolean =>
    Math.hypot(x - ground.x, z - ground.z) < reach + Math.hypot(width, depth) / 2;
  const near = buildings.filter(
    ({ kind, x, z }) => isCovered(kind) && Math.hypot(x - ground.x, z - ground.z) < 3 * reach,
  );
  return [...near.map(boxOf), ...covers.map(clothOf)].filter(isNear);
}
