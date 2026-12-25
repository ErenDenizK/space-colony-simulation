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
}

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

/** How far the eye has come at a given distance from the window: the inverse of the path. */
export function descentPose(path: DescentPath, s: number, aspect: number): EyePose {
  const start = path.radius * ORBIT_RADII;
  const e = ease(s);
  const fieldOfView = aspect < 1 ? lerp(36, 52, clamp((1 - aspect) / 0.5, 0, 1)) : 36;
  // A narrow screen stays farther away, so that the whole window fits.
  const wideEnough = LEAST_WIDTH / (2 * Math.tan((fieldOfView * Math.PI) / 360) * aspect);
  const distance = start * Math.pow(Math.max(CLOSEST, wideEnough) / start, e);

  // High above the settlement at first, and level with the window at the end.
  const steep = path.floating
    ? lerp(0.86, 0.02, smoothstep(0.05, 0.72, e))
    : lerp(0.88, 0.035, Math.pow(smoothstep(0, 1.06, e), 0.9));
  const swing = turn(path.heading, path.orbitHeading) * (1 - smoothstep(0.1, 0.86, e));
  const aside = 0.24 * smoothstep(0.55, 1, e);
  const angle = path.heading + swing + aside;
  const level = Math.cos(steep);
  const position = new Vector3(
    path.window.x + Math.sin(angle) * level * distance,
    path.window.y + Math.sin(steep) * distance,
    path.window.z + Math.cos(angle) * level * distance,
  );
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
    fieldOfView,
    shift: [0.11 * settle * wide, 0.12 * settle],
    clearance: distance,
    height,
  };
}
