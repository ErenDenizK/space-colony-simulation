/**
 * Finds things that a visitor would look at, and an eye for them, so that tools can draw views by
 * lot. Whatever is not there on a world, such as a shore on a dry one, becomes something else.
 */

import { Vector3 } from 'three';
import { clamp, lerp } from '../core/math.ts';
import type { Answering } from '../view/asking.ts';
import type { Place } from '../view/reading.ts';
import type { EyePose } from '../view/stage.ts';
import { groundAt, shoreAt } from '../view/world.ts';

export const SUBJECTS = ['town', 'edge', 'house', 'shore', 'hill', 'land'] as const;
export type Subject = (typeof SUBJECTS)[number];

/** A view drawn by lot. The shares, from 0 to 1, choose among what is there. */
export interface Look {
  at: Subject;
  pick: readonly [number, number];
  /** From 0 for a person in a street to 1 for the whole planet. Every power of ten is as likely. */
  far: number;
  /** Where the eye looks, in degrees clockwise from north, and how much steeper than usual. */
  heading: number;
  lean: number;
}

/** The land around a town, and what stands on it on that day. */
export interface Site {
  place: Place;
  standing: readonly Answering[];
}

export interface Found {
  at: Subject;
  x: number;
  z: number;
  size: number;
}

/** Room between the eye and the ground, or a roof, in meters. */
const HEADROOM = 1.6;
/** How far people of the town would walk for a view, in meters. */
const WALK = 3000;

/** Height of the picture where the eye looks, in meters. */
const CLOSEST = 3;
/** The same for the whole planet, in radii of the planet as it is drawn. */
const WHOLE = 2.4;

export function find({ place, standing }: Site, { at, pick, far: share }: Look): Found {
  const { world, terrain } = place;
  const size = CLOSEST * ((WHOLE * world.look.radius) / CLOSEST) ** share;
  const [first, second] = pick;
  const things = standing.filter(({ asked }) => asked.kind === 'structure');
  const count = Math.max(1, things.length);
  const middle = things.reduce(
    (sum, { x, z }) => ({ x: sum.x + x / count, z: sum.z + z / count }),
    { x: 0, z: 0 },
  );
  const far = things
    .map(({ x, z }) => Math.hypot(x - middle.x, z - middle.z))
    .sort((a, b) => a - b);
  const reach = Math.max(40, far[Math.floor(far.length * 0.9)] ?? 0);
  const around = (share: number, distance: number): { x: number; z: number } => ({
    x: middle.x + Math.sin(share * 2 * Math.PI) * distance,
    z: middle.z - Math.cos(share * 2 * Math.PI) * distance,
  });
  // The ground far out is made of large triangles, and the free camera stays away from them too.
  const seen = (what: Subject, { x, z }: { x: number; z: number }): Found => ({
    at: what,
    x,
    z,
    size: Math.max(size, 0.06 * (Math.hypot(x, z) - 700)),
  });
  const bare = world.look.cloudWorld || world.look.landless;

  if (at === 'house' && things.length > 0) {
    const thing = things[Math.floor(first * things.length)]!;
    const before = thing.size[2] * 0.5 + 1;
    return seen('house', {
      x: thing.x + Math.sin(thing.heading) * before,
      z: thing.z + Math.cos(thing.heading) * before,
    });
  }
  if (at === 'shore' && !bare)
    for (let i = 0; i < 24; i += 1) {
      const way = first + i / 24;
      const wetAt = (distance: number): boolean => {
        const { x, z } = around(way, distance);
        return shoreAt(world, terrain, x, z).wet;
      };
      const start = wetAt(reach);
      for (let distance = reach; distance < WALK; distance += 25)
        if (wetAt(distance) !== start) return seen('shore', around(way, distance - 12));
    }
  if (at === 'hill' && !bare) {
    const places = Array.from({ length: 12 }, (_, i) =>
      around(first + (i * 7) / 12, lerp(reach + 100, WALK, (second + i / 12) % 1)),
    );
    const heights = places.map(({ x, z }) => groundAt(world, terrain, x, z));
    return seen('hill', places[heights.indexOf(Math.max(...heights))]!);
  }
  if (at === 'land' && !bare)
    return seen('land', around(first, reach + 60 + second * second * WALK));
  return at === 'town'
    ? seen('town', around(first, reach * 0.4 * second))
    : seen('edge', around(first, reach * lerp(0.95, 1.2, second)));
}

/**
 * A free eye without the free camera, for a branch that does not have it yet. It looks down more
 * steeply from higher up, and stays above the ground and the roofs.
 */
export function plainEye(
  site: Site,
  found: Found,
  { heading, lean }: Look,
  radius: number,
): EyePose {
  const { world, terrain } = site.place;
  const { x, z, size } = found;
  const share = clamp(Math.log(size / 3) / Math.log((0.8 * radius) / 3), 0, 1);
  const lens = size < 14 ? 36 : 26;
  const distance = size / 2 / Math.tan((lens * Math.PI) / 360);
  const steep = (clamp(lerp(4, 90, Math.sqrt(share)) + lean, 1.2, 89) * Math.PI) / 180;
  const turn = (heading * Math.PI) / 180;
  const bare = world.look.cloudWorld || world.look.landless;
  const floorAt = (east: number, south: number): number => {
    const under = site.standing.filter(
      (thing) =>
        Math.hypot(thing.x - east, thing.z - south) <
        Math.max(thing.size[0], thing.size[2]) / 2 + HEADROOM,
    );
    const ground = bare ? 0 : groundAt(world, terrain, east, south);
    return Math.max(ground, ...under.map((thing) => thing.y + thing.size[1]));
  };
  const target = new Vector3(x, bare ? 0 : groundAt(world, terrain, x, z), z);
  const position = target
    .clone()
    .add(
      new Vector3(
        -Math.sin(turn) * Math.cos(steep),
        Math.sin(steep),
        Math.cos(turn) * Math.cos(steep),
      ).multiplyScalar(distance),
    );
  if (distance < 0.1 * radius)
    position.y = Math.max(position.y, floorAt(position.x, position.z) + HEADROOM);
  const above = Math.max(HEADROOM, position.y - target.y);
  return {
    position,
    target,
    up: new Vector3(
      Math.sin(turn) * Math.sin(steep),
      Math.cos(steep),
      -Math.cos(turn) * Math.sin(steep),
    ),
    fieldOfView: lens,
    shift: [0, 0],
    clearance: Math.min(distance, Math.max(1.4, 0.9 * (above - 12))),
    focus: distance,
    height: clamp(Math.log(above / 8000) / Math.log((0.7 * radius) / 8000), 0, 1),
  };
}
