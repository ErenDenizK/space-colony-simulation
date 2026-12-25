/**
 * What people keep free: the ground in front of every window and door, and the room behind them.
 *
 * Wind, snow, and people themselves lay ground against a wall. Whoever lives behind it digs the
 * windows out again and throws the soil beside them. So nothing lies closer below a sill than
 * `FREE`, and no ground comes up inside, whatever the world and however deep the house stands.
 * The ground takes the lowest of all such limits last, after everything that adds to it.
 */

import { lerp } from '../core/math.ts';
import { floorOf } from './doors.ts';
import type { ObjectModel } from './objects/model.ts';
import type { Placement } from './settlement.ts';

/** How far below a sill and below a floor the ground stays, in meters. */
export const FREE = 0.4;
/** The same where nobody digs any more. Sand then comes up to the sill, but never to the glass. */
const LEFT = 0.1;
/** How steeply the sides of what was dug may rise, and how steeply the ground may inside a wall. */
export const SCOOP_RISE = 0.8;
export const WALL_RISE = 2.5;
/** The ground inside ends this far before the outline, because the mesh rounds every step off. */
export const WALL_INSIDE = 0.15;
/** Room beside a window, and how far in front of it and behind it people dig, in meters. */
const BESIDE = 0.35;
const AHEAD = 1.3;
const BEHIND = 0.9;
/** Most of what they have dug lies beside it, no higher than this, in meters. */
const HIGHEST_HEAP = 0.35;

/**
 * Where the ground may not rise above a height. Inside the box, that height counts, and around it,
 * it rises by `SCOOP_RISE`. Lengths are in meters.
 */
export interface Sill {
  x: number;
  z: number;
  heading: number;
  halfWidth: number;
  halfDepth: number;
  /** Highest lift over the open ground in the middle of the box, and how it changes along x and z. */
  most: number;
  slope: readonly [number, number];
  /** Height of the soil beside it that they have dug out. */
  heap: number;
}

/** The same for the whole inside of a thing. */
export interface Indoors {
  most: number;
  slope: readonly [number, number];
}

/** Height of the open ground at a place, in meters. */
export type OpenGround = (x: number, z: number) => number;

interface Opening {
  at: readonly [x: number, y: number, z: number];
  heading: number;
  half: number;
  isDoor: boolean;
}

/** All windows and doors of a thing that come close to the ground. The height is that of the sill. */
export function openingsOf(p: Placement, { windows }: Pick<ObjectModel, 'windows'>): Opening[] {
  const door = floorOf(p);
  return [
    ...windows.map(({ center: [x, y, z], heading, width, height }) => ({
      at: [x, y - height / 2, z] as const,
      ...{ heading, half: width / 2, isDoor: false },
    })),
    ...(door ? [{ ...door, half: 0.6, isDoor: true }] : []),
  ].filter(({ at }) => at[1] < 4);
}

/**
 * The limits in front of the windows and doors of a thing. `used` says how much people still do
 * there, from 0 to 1, and `lies` how high the ground would lie against its walls, in meters.
 */
export function sillsOf(
  p: Placement,
  model: Pick<ObjectModel, 'windows'>,
  slope: readonly [number, number],
  ground: OpenGround,
  used: number,
  lies: number,
): Sill[] {
  const [sin, cos] = [Math.sin(p.heading), Math.cos(p.heading)];
  const level = ground(p.x, p.z);
  return openingsOf(p, model).flatMap(({ at: [right, up, ahead], heading, half, isDoor }) => {
    // Over the door of an empty house the drift closes.
    if (isDoor && used <= 0) return [];
    const turned = p.heading + heading;
    const out = (AHEAD - BEHIND) / 2;
    const x = p.x + (cos * right + sin * ahead) * p.scale + Math.sin(turned) * out;
    const z = p.z + (cos * ahead - sin * right) * p.scale + Math.cos(turned) * out;
    const sill = p.y + up * p.scale;
    const wanted = sill - lerp(LEFT, FREE, used);
    // Nobody digs a pit below a low sill. There they only keep the ground level.
    const highest =
      Math.max(wanted, Math.min(level, sill - LEFT)) + (isDoor ? 1.5 * (1 - used) : 0);
    const heap = Math.min(HIGHEST_HEAP, 0.5 * Math.max(level + lies - highest, 0)) * used;
    return {
      ...{ x, z, heading: turned, slope: [-slope[0], -slope[1]] as const, heap },
      halfWidth: half * p.scale + BESIDE,
      halfDepth: (AHEAD + BEHIND) / 2,
      most: highest - ground(x, z),
    };
  });
}

/** Places below a thing, as shares of its width and depth. */
const SHARES = [-0.5, -0.3, -0.1, 0.1, 0.3, 0.5];
const AROUND = SHARES.flatMap((right) => SHARES.map((ahead) => [right, ahead] as const));
const known = new WeakMap<Placement, { ground: OpenGround; indoors: Indoors | null }>();

/** The limit below the floor of a thing, or null for one without any. */
export function indoorsOf(
  p: Placement,
  size: Pick<ObjectModel, 'width' | 'depth'>,
  slope: readonly [number, number],
  ground: OpenGround,
): Indoors | null {
  const before = known.get(p);
  if (before?.ground === ground) return before.indoors;
  const indoors = measured(p, size, slope, ground);
  known.set(p, { ground, indoors });
  return indoors;
}

function measured(
  p: Placement,
  { width, depth }: Pick<ObjectModel, 'width' | 'depth'>,
  slope: readonly [number, number],
  ground: OpenGround,
): Indoors | null {
  const floor = floorOf(p);
  if (!floor) return null;
  const [sin, cos] = [Math.sin(p.heading), Math.cos(p.heading)];
  let hump = 0;
  // The limit is a plane, and open ground is not. The highest hump below the house decides.
  for (const [right, ahead] of AROUND) {
    const [u, v] = [right * width * p.scale, ahead * depth * p.scale];
    const [dx, dz] = [cos * u + sin * v, cos * v - sin * u];
    hump = Math.max(
      hump,
      ground(p.x + dx, p.z + dz) - ground(p.x, p.z) - dx * slope[0] - dz * slope[1],
    );
  }
  const most = p.y + (floor.at[1] - FREE) * p.scale - ground(p.x, p.z) - hump;
  // Under a hall one may look, so nothing is dug there. Below a home, nobody sees it.
  return { most: p.kind === 'house' ? most : Math.max(most, 0), slope: [-slope[0], -slope[1]] };
}

/** How high the ground may lie in front of an opening, in meters. The same as in the shader. */
export function mostAt(sill: Sill, x: number, z: number): number {
  const [dx, dz] = [x - sill.x, z - sill.z];
  const [sin, cos] = [Math.sin(sill.heading), Math.cos(sill.heading)];
  const beyond = Math.hypot(
    Math.max(Math.abs(cos * dx - sin * dz) - sill.halfWidth, 0),
    Math.max(Math.abs(sin * dx + cos * dz) - sill.halfDepth, 0),
  );
  return sill.most + dx * sill.slope[0] + dz * sill.slope[1] + SCOOP_RISE * beyond;
}
