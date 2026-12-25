/**
 * The one move from space to a lit window and back.
 *
 * A single number, from 0 in orbit to 1 at the glass, fixes the eye. The
 * distance shrinks by a constant factor per step, so the approach feels even
 * at every scale, and there is no place where one scene hands over to another.
 */

import { Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { EyePose } from './stage.ts';

export interface DescentPath {
  /** Middle of the target window. */
  window: Vector3;
  /** Direction that the window faces, as an angle around y. */
  heading: number;
  /** Direction from the settlement to the eye in orbit, as an angle around y. */
  orbitHeading: number;
  radius: number;
  airTop: number;
  floating: boolean;
  /** Returns the height of the ground near the settlement. */
  ground: (x: number, z: number) => number;
  /** Least angle above the window along the way, so that roofs pass below the eye. */
  over?: Float32Array;
}

/** Something that stands near the way of the eye. */
export interface Obstacle {
  x: number;
  z: number;
  radius: number;
  top: number;
}

/** Part of the way on which buildings matter, and the number of steps it is cut into. */
const OVER_FROM = 0.55;
const OVER_STEPS = 90;
/** Room between a roof and the eye, in meters. */
const HEADROOM = 2.4;

/** Distance between the eye and the glass at the end, in meters, and the width that it shows. */
const CLOSEST = 3.7;
const LEAST_WIDTH = 2.9;
const ORBIT_RADII = 1.0;

/** Shortest way around from one angle to another. */
function turn(from: number, to: number): number {
  const d = (((to - from) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2);
  return d - Math.PI;
}

/** Eases in and out, with an even stretch in between. */
function ease(s: number): number {
  const t = clamp(s, 0, 1);
  const edge = 0.16;
  // The integral of a trapezoid with smooth corners, scaled to end at 1.
  const area = (x: number): number =>
    x < edge
      ? edge * (Math.pow(x / edge, 3) - 0.5 * Math.pow(x / edge, 4))
      : edge * 0.5 + (x - edge);
  const half = t <= 0.5 ? area(t) : 2 * area(0.5) - area(1 - t);
  return half / (2 * area(0.5));
}

/**
 * Finds how steeply the eye has to look down on the window to pass over every roof on the way.
 * The angle never grows toward the window, so the eye comes in over the roofs and then sinks.
 */
export function clearOf(obstacles: readonly Obstacle[], path: DescentPath): DescentPath {
  if (obstacles.length === 0 || path.floating) return path;
  const need = new Float32Array(OVER_STEPS + 1);
  for (let k = 0; k <= OVER_STEPS; k += 1) {
    const e = OVER_FROM + ((1 - OVER_FROM) * k) / OVER_STEPS;
    const { x, z, distance } = placeAt(path, e, 1.6);
    if (distance > 900) continue;
    for (const thing of obstacles) {
      const gap = Math.hypot(thing.x - x, thing.z - z) - thing.radius - 1.5;
      if (gap > 0) continue;
      const rise = thing.top + HEADROOM - path.window.y;
      need[k] = Math.max(need[k]!, Math.asin(clamp(rise / distance, 0, 0.6)));
    }
  }
  for (let k = OVER_STEPS - 1; k >= 0; k -= 1) need[k] = Math.max(need[k]!, need[k + 1]! * 0.985);
  const reach = 5;
  const wide = need.map((_, k) =>
    Math.max(...need.subarray(Math.max(0, k - reach), k + reach + 1)),
  );
  const over = wide.map((_, k) => {
    let sum = 0;
    let weight = 0;
    for (let i = -reach; i <= reach; i += 1) {
      const w = 1 + Math.cos((Math.PI * i) / (reach + 1));
      sum += w * (wide[k + i] ?? (k + i < 0 ? wide[0]! : 0));
      weight += w;
    }
    return sum / weight;
  });
  return { ...path, over };
}

function overAt(over: Float32Array, e: number): number {
  const at = ((e - OVER_FROM) / (1 - OVER_FROM)) * OVER_STEPS;
  if (at <= 0) return over[0]! * smoothstep(OVER_FROM - 0.25, OVER_FROM, e);
  const i = Math.min(OVER_STEPS - 1, Math.floor(at));
  return lerp(over[i]!, over[i + 1]!, at - i);
}

/** Field of view, in degrees. Tall screens see more. */
function fieldOfViewFor(aspect: number): number {
  return aspect < 1 ? lerp(36, 52, clamp((1 - aspect) / 0.5, 0, 1)) : 36;
}

/** Where the eye is above the ground, with the angle by which it looks down on the window. */
function placeAt(path: DescentPath, e: number, aspect: number) {
  const start = path.radius * ORBIT_RADII;
  // A narrow screen stays farther away, so that the whole window fits.
  const half = Math.tan((fieldOfViewFor(aspect) * Math.PI) / 360);
  const closest = Math.max(CLOSEST, LEAST_WIDTH / (2 * half * aspect));
  const distance = start * Math.pow(closest / start, e);
  // High above the settlement at first, and level with the window at the end.
  let steep = path.floating
    ? lerp(0.86, 0.02, smoothstep(0.05, 0.72, e))
    : lerp(0.88, 0.035, Math.pow(smoothstep(0, 1.06, e), 0.9));
  // The larger of the two, without a kink where they meet.
  if (path.over) steep = Math.pow(steep ** 6 + overAt(path.over, e) ** 6, 1 / 6);
  const swing = turn(path.heading, path.orbitHeading) * (1 - smoothstep(0.1, 0.86, e));
  const angle = path.heading + swing + 0.24 * smoothstep(0.55, 1, e);
  const level = Math.cos(steep) * distance;
  return {
    x: path.window.x + Math.sin(angle) * level,
    y: path.window.y + Math.sin(steep) * distance,
    z: path.window.z + Math.cos(angle) * level,
    distance,
    start,
  };
}

/** The eye at one point of the way, from 0 in orbit to 1 at the glass. */
export function descentPose(path: DescentPath, s: number, aspect: number): EyePose {
  const e = ease(s);
  const { x, y, z, distance, start } = placeAt(path, e, aspect);
  const position = new Vector3(x, y, z);
  if (!path.floating && distance < 6000) {
    // Never fly through a hill.
    const floor = path.ground(position.x, position.z) + Math.min(1.5, distance * 0.2);
    const lift = floor - position.y;
    const soft = Math.min(30, distance * 0.1);
    if (lift > -soft)
      position.y +=
        ((lift + soft) ** 2 / (4 * soft)) * (lift > soft ? 0 : 1) + (lift > soft ? lift : 0);
  }

  // In orbit the settlement sits high in the picture; it moves to the middle on the way down.
  const wide = clamp(aspect / 1.6, 0.4, 1);
  const settle = 1 - smoothstep(0.12, 0.62, e);
  // Near the town it moves on to the lower third, which leaves room for the land behind.
  const low = smoothstep(0.3, 0.62, e) * (1 - smoothstep(0.84, 0.98, e));
  const altitude = Math.max(1, position.y);
  const height = smoothstep(
    Math.log(path.airTop * 0.12),
    Math.log(start * 0.7),
    Math.log(altitude),
  );
  // Look slightly past the settlement on the way in, so that the horizon stays in view.
  const target = path.window.clone();
  target.y -= 0.08 * smoothstep(0.8, 1, e);
  return {
    position,
    target,
    up: new Vector3(0, 1, 0),
    fieldOfView: fieldOfViewFor(aspect),
    shift: [0.11 * settle * wide, 0.12 * settle + 0.14 * low],
    clearance: distance,
    height,
  };
}
