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
  /** Somewhere to stand on the way, at the height of a person's eyes. */
  stand?: {
    eye: Vector3;
    target: Vector3;
    /** The giant that one has to see from there as well. */
    sky?: SkyGiant;
  };
  /** Least angle above the window along the way, so that roofs pass below the eye. */
  over?: Float32Array;
  /** How far the way swings aside between the place to stand and the window. See `bendAround`. */
  bend?: Bend;
  /** The way passes between the star and a floating town here. See `beforeStar`. */
  ring?: Ring;
  /** The first picture of a moon, with its giant above its edge. */
  rise?: Rise;
}

/** A detour, as angles around the window in radians. */
export interface Bend {
  steep: number;
  angle: number;
}

/** Where the eye comes between the star and the town, and how far it goes there, from 0 to 1. */
export interface Ring {
  /** Angles around the window, in radians. */
  steep: number;
  angle: number;
  share: number;
  /** How much of the turn toward the star it takes. Below a star overhead, all sides are alike. */
  turn: number;
}

/** Where the eye begins if a giant is to stand over the edge of the world. */
export interface Rise {
  /** Direction to the giant, and half its width in the sky, in radians. */
  giant: Vector3;
  half: number;
  /** Direction from the settlement to the eye, as an angle around y. */
  heading: number;
  /** Angle of the eye above the horizon of the settlement, and its distance in radii. */
  steep: number;
  away: number;
  /** What the eye sees from top to bottom, in degrees, and how far it looks toward the giant. */
  fieldOfView: number;
  toGiant: number;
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
/** So many steps are looked over together. */
const STRETCH = 8;
/** Room between a roof and the eye, in meters. */
const HEADROOM = 2.4;

/** Distance between the eye and the glass at the end, in meters, and the width that it shows. */
const CLOSEST = 3.7;
const LEAST_WIDTH = 2.9;
const ORBIT_RADII = 1.0;

/** Distance of the eye from the center of a moon in its first picture, in radii. */
const RISE_DISTANCE = 2.6;
/** Least angle between the settlement and the edge of its moon, seen from the center. */
const RISE_INSIDE = (8 * Math.PI) / 180;
/** Room above the giant and below the edge, in radians. */
const RISE_MARGIN = (2.6 * Math.PI) / 180;
const RISE_GROUND = (11 * Math.PI) / 180;
/** Widest first picture, in radians. With a giant higher than that, the eye begins as elsewhere. */
const RISE_WIDEST = (50 * Math.PI) / 180;

/**
 * Finds the place from which a giant stands over the edge of its moon, while the settlement is
 * still on this side of it.
 *
 * From the settlement, the giant stands at some height above the horizon. The edge of a ball is a
 * horizon as well. So the giant can never stand lower over the edge than over the settlement.
 * `giant` is its direction, `half` half its width in the sky. Returns null if it stands too high.
 */
export function riseOver(giant: Vector3, half: number): Rise | null {
  const height = Math.asin(clamp(giant.y, -1, 1));
  // A giant that never rises over the settlement can stand half behind the edge.
  const inside = Math.max(RISE_INSIDE, -height + 0.3 * half);
  const from = Math.acos(1 / RISE_DISTANCE) - inside;
  if (from < 0.2) return null;
  const above = height + inside;
  const fieldOfView = RISE_GROUND + above + half + RISE_MARGIN;
  if (fieldOfView > RISE_WIDEST) return null;
  const [level, up] = [Math.sin(from) * RISE_DISTANCE, Math.cos(from) * RISE_DISTANCE - 1];
  const steep = Math.atan2(up, level);
  const wide = Math.max(fieldOfView, (30 * Math.PI) / 180);
  const apart = height + steep;
  return {
    giant: giant.clone().normalize(),
    half,
    // A little beside the line, so that the giant does not stand on top of the town.
    heading: Math.atan2(-giant.x, -giant.z) + 0.12,
    steep,
    away: Math.hypot(level, up),
    fieldOfView: (wide * 180) / Math.PI,
    toGiant: clamp((apart - (wide / 2 - half - RISE_MARGIN)) / apart, 0, 1),
  };
}

/** Distance between the window and the eye in orbit, in meters. */
function startOf(path: DescentPath): number {
  return path.radius * (path.rise?.away ?? ORBIT_RADII);
}

const UP = new Vector3(0, 1, 0);

/** Lowest place of the horizon in the picture, as a share of its height below the middle. */
const LOWEST_HORIZON = 0.29;
/** Highest place above the horizon, in radians, that a view of the town can still take in. */
const HIGHEST_SKY = (36 * Math.PI) / 180;

/** Room beside a giant in a view of the town, in radians. */
const SKY_MARGIN = (2.5 * Math.PI) / 180;
/** The middle of the town stays within this share of half the picture's width. */
const TOWN_ASIDE = 0.62;

/** Where a giant stands in the sky of a town, in radians. */
export interface SkyGiant {
  /** Height above the horizon up to which one has to see. */
  top: number;
  /** Direction as an angle around y. */
  heading: number;
  /** Half its width, with some room beside it. */
  half: number;
}

/** What has to be in view beside the town, or null if the giant stands too high or too low. */
export function skyFor(giant: Vector3, width: number): SkyGiant | null {
  const half = width + SKY_MARGIN;
  const top = Math.asin(clamp(giant.y, -1, 1)) + half;
  if (giant.y <= 0.05 || top >= HIGHEST_SKY) return null;
  return { top, heading: Math.atan2(giant.x, giant.z), half };
}

/** How far to turn from the town toward a giant, so that both are in a picture this wide. */
function asideFor(sky: SkyGiant, townHeading: number, halfWidth: number): number {
  const beside = turn(townHeading, sky.heading);
  const missing = Math.max(0, Math.abs(beside) + sky.half - halfWidth);
  return Math.sign(beside) * Math.min(missing, TOWN_ASIDE * halfWidth);
}

/** Shortest way around from one angle to another. */
function turn(from: number, to: number): number {
  const d = (((to - from) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2);
  return d - Math.PI;
}

/** Eases in and out, with an even stretch in between. */
export function ease(s: number): number {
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

/** The share of the way at which `ease` gives a value. */
export function uneased(value: number): number {
  let [low, high] = [0, 1];
  for (let i = 0; i < 40; i += 1) {
    const middle = (low + high) / 2;
    if (ease(middle) < value) low = middle;
    else high = middle;
  }
  return low;
}

/**
 * Finds how steeply the eye has to look down on the window to pass over every roof on the way.
 * The angle never grows toward the window, so the eye comes in over the roofs and then sinks.
 */
export function clearOf(obstacles: readonly Obstacle[], path: DescentPath): DescentPath {
  if (obstacles.length === 0 || path.floating) return path;
  const need = new Float32Array(OVER_STEPS + 1);
  const places = Array.from(need, (_, k) => {
    const e = OVER_FROM + ((1 - OVER_FROM) * k) / OVER_STEPS;
    return { k, ...placeAt(path, e, 1.6) };
  }).filter(({ distance }) => distance <= 900);
  // Most things are far from all of the way, and this is asked for whenever a house grows a little.
  for (let i = 0; i < places.length; i += STRETCH) {
    const stretch = places.slice(i, i + STRETCH);
    const [xs, zs] = [stretch.map(({ x }) => x), stretch.map(({ z }) => z)];
    const [left, right] = [Math.min(...xs) - 1.5, Math.max(...xs) + 1.5];
    const [back, front] = [Math.min(...zs) - 1.5, Math.max(...zs) + 1.5];
    for (const thing of obstacles) {
      if (thing.x + thing.radius < left || thing.x - thing.radius > right) continue;
      if (thing.z + thing.radius < back || thing.z - thing.radius > front) continue;
      for (const { k, x, z, distance } of stretch) {
        if (Math.hypot(thing.x - x, thing.z - z) - thing.radius - 1.5 > 0) continue;
        const rise = thing.top + HEADROOM - path.window.y;
        need[k] = Math.max(need[k]!, Math.asin(clamp(rise / distance, 0, 0.6)));
      }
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

/** Detours from the smallest to the largest. Up and down cost more, because the eye looks level. */
const BENDS: readonly Bend[] = [0, 0.14, -0.12, 0.28, 0.42]
  .flatMap((steep) => [0, 0.16, -0.16, 0.32, -0.32, 0.48, -0.48].map((angle) => ({ steep, angle })))
  .sort((a, b) => sizeOf(a) - sizeOf(b));

function sizeOf({ steep, angle }: Bend): number {
  return Math.hypot(steep * 1.4, angle);
}

/**
 * Finds a way from the place to stand to the window that goes through nothing, or null if there is
 * none. Where things hang above and below each other, the eye goes around them and not over them.
 */
export function bendAround(
  path: DescentPath,
  isBlocked: (x: number, y: number, z: number) => boolean,
): Bend | null {
  const stand = standAt(path, 1.6);
  if (!stand) return null;
  const isFree = (way: DescentPath): boolean => {
    for (let k = 0; k <= WAY_STEPS; k += 1) {
      const e = lerp(stand.e - 0.06, 1, k / WAY_STEPS);
      const { x, y, z } = placeAt(way, e, 1.6);
      if (isBlocked(x, y, z)) return false;
    }
    return true;
  };
  return BENDS.find((bend) => isFree({ ...path, bend })) ?? null;
}
/** Steps in which a way is looked over. Along the last hundred meters they are a meter long. */
const WAY_STEPS = 220;

/**
 * Finds out whether the way down can pass between the star and a floating town. Whoever looks along
 * the light sees the town over its own shadow, and around that the ring of light that clouds of
 * droplets throw back. See `cloud-deck.ts`. A low star is left out, because it throws the shadow
 * miles away, where one sees it from the railing. So is one in front of the eye at the railing, which
 * would take more than half a turn.
 */
export function beforeStar(
  star: Vector3,
  stand: DescentPath['stand'],
  window: Vector3,
): Ring | null {
  if (!stand) return null;
  const up = Math.asin(clamp(star.y, -1, 1));
  const angle = Math.atan2(star.x, star.z);
  const after = Math.atan2(stand.eye.x - window.x, stand.eye.z - window.z);
  const share =
    smoothstep(0.22, 0.42, up) * (1 - smoothstep(1.6, 2.4, Math.abs(turn(angle, after))));
  // Lower than the light, so that the town does not hide its own shadow.
  if (share <= 0) return null;
  const steep = Math.min(up, STEEPEST) - BESIDE_SHADOW;
  return { steep, angle, share, turn: 1 - 0.8 * smoothstep(1.05, 1.4, up) };
}
const STEEPEST = 1.15;
/** From the town to the middle of its shadow, seen from where the ring is, in radians. */
const BESIDE_SHADOW = 0.19;

function overAt(over: Float32Array, e: number): number {
  const at = ((e - OVER_FROM) / (1 - OVER_FROM)) * OVER_STEPS;
  if (at <= 0) return over[0]! * smoothstep(OVER_FROM - 0.25, OVER_FROM, e);
  const i = Math.min(OVER_STEPS - 1, Math.floor(at));
  return lerp(over[i]!, over[i + 1]!, at - i);
}

/** Field of view, in degrees. Tall screens see more. */
export function fieldOfViewFor(aspect: number): number {
  return aspect < 1 ? lerp(36, 52, clamp((1 - aspect) / 0.5, 0, 1)) : 36;
}

/** Whoever comes to a railing or leaves it does so from a little higher, in meters. */
const OVER_RAILING = 1.3;

/** How much of the way before and after the place to stand leads there. */
const STAND_BEFORE = 0.34;
const STAND_AFTER = 0.2;

/** Share by which the way bends to the place to stand, from 0 to 1. */
function nearStand(e: number, at: number): number {
  return e < at
    ? smoothstep(at - STAND_BEFORE, at, e)
    : 1 - smoothstep(at, Math.min(1, at + STAND_AFTER), e);
}

/** Closest distance to the window. A narrow screen stays farther away, so that all of it fits. */
function closestFor(aspect: number): number {
  const half = Math.tan((fieldOfViewFor(aspect) * Math.PI) / 360);
  return Math.max(CLOSEST, LEAST_WIDTH / (2 * half * aspect));
}

/** Where the place to stand comes on the way, with its angles around the window. */
function standAt(path: DescentPath, aspect: number) {
  if (!path.stand) return null;
  const start = startOf(path);
  const to = path.stand.eye.clone().sub(path.window);
  const distance = to.length();
  return {
    e: Math.log(distance / start) / Math.log(closestFor(aspect) / start),
    steep: Math.asin(to.y / distance),
    angle: Math.atan2(to.x, to.z),
  };
}

/** The way as it would be without a place to stand, in angles around the window. */
function anglesAt(path: DescentPath, e: number): { steep: number; angle: number } {
  // High above the settlement at first, and level with the window at the end.
  let steep = path.floating
    ? lerp(0.86, 0.02, smoothstep(0.05, path.stand ? 0.56 : 0.72, e))
    : lerp(0.88, 0.035, Math.pow(smoothstep(0, 1.02, e), 0.7));
  // From beyond its horizon, the eye rises over the settlement before it comes down.
  if (path.rise) steep = lerp(path.rise.steep, steep, smoothstep(0.03, 0.36, e));
  // The larger of the two, without a kink where they meet.
  if (path.over) steep = Math.pow(steep ** 6 + overAt(path.over, e) ** 6, 1 / 6);
  const orbitHeading = path.rise?.heading ?? path.orbitHeading;
  // Between decks, the last part of the way must not depend on the hour. See `bendAround`.
  const swing =
    turn(path.heading, orbitHeading) * (1 - smoothstep(0.1, path.floating ? 0.6 : 0.86, e));
  return { steep, angle: path.heading + swing + 0.24 * smoothstep(0.55, 1, e) };
}

/** Where the eye is above the ground. */
function placeAt(path: DescentPath, e: number, aspect: number) {
  const start = startOf(path);
  const distance = start * Math.pow(closestFor(aspect) / start, e);
  let { steep, angle } = anglesAt(path, e);
  const stand = standAt(path, aspect);
  let near = 0;
  if (stand) {
    near = nearStand(e, stand.e);
    const without = anglesAt(path, stand.e);
    steep += (stand.steep - without.steep) * near;
    angle += turn(without.angle, stand.angle) * near;
    if (path.bend && e > stand.e) {
      const share = (e - stand.e) / (1 - stand.e);
      const aside = smoothstep(0, 0.36, share) * (1 - smoothstep(0.4, 0.92, share));
      steep += path.bend.steep * aside;
      angle += path.bend.angle * aside;
    }
  }
  let aligned = 0;
  if (path.ring && stand) {
    // The town and its shadow both fit into the ring at this distance, about 2 km. Whatever the star
    // does, the way has to be back at the railing in time.
    const back = 1 - smoothstep(0.42, Math.max(0.46, stand.e - 0.04), e);
    aligned = path.ring.share * smoothstep(0.14, 0.39, e) * back;
    steep += (path.ring.steep - steep) * aligned;
    angle += turn(angle, path.ring.angle) * aligned * path.ring.turn;
  }
  const level = Math.cos(steep) * distance;
  const x = path.window.x + Math.sin(angle) * level;
  const z = path.window.z + Math.cos(angle) * level;
  let lift = 0;
  if (path.floating && path.stand) {
    const { eye } = path.stand;
    const off = Math.hypot(x - eye.x, z - eye.z);
    lift = OVER_RAILING * smoothstep(0, 5, off) * (1 - smoothstep(8, 60, off));
  }
  return {
    x,
    y: path.window.y + Math.sin(steep) * distance + lift,
    z,
    distance,
    start,
    near,
    // From the town to its shadow as the eye sees them, in radians.
    below: new Vector3(
      Math.sin(steep) * Math.sin(angle),
      -Math.cos(steep),
      Math.sin(steep) * Math.cos(angle),
    ).multiplyScalar(aligned * BESIDE_SHADOW),
  };
}

/** Where on the way, from 0 to 1, the eye comes to the place to stand. Null without one. */
export function restOn(path: DescentPath, aspect: number): number | null {
  const stand = standAt(path, aspect);
  return stand && uneased(stand.e);
}

/** The eye at one point of the way, from 0 in orbit to 1 at the glass. */
export function descentPose(path: DescentPath, s: number, aspect: number): EyePose {
  const e = ease(s);
  const { x, y, z, distance, start, near, below } = placeAt(path, e, aspect);
  const position = new Vector3(x, y, z);
  if (!path.floating && distance < 6000 && near < 1) {
    // Never fly through a hill. The place to stand is on one, so the last steps lead down to it.
    const floor = path.ground(position.x, position.z) + Math.min(1.5, distance * 0.2);
    const lift = floor - position.y;
    const soft = Math.min(30, distance * 0.1);
    const rise = lift > soft ? lift : lift > -soft ? (lift + soft) ** 2 / (4 * soft) : 0;
    position.y += rise * (1 - smoothstep(0.9, 1, near));
  }

  // In orbit the settlement sits high in the picture; it moves to the middle on the way down.
  const wide = clamp(aspect / 1.6, 0.4, 1);
  const settle = 1 - smoothstep(0.12, 0.62, e);
  // Near the town it moves on to the lower third, which leaves room for the land behind.
  const low = smoothstep(0.3, 0.62, e) * (1 - smoothstep(0.84, 0.98, e));
  const { rise } = path;
  const altitude = Math.max(
    1,
    rise ? Math.hypot(position.x, position.y + path.radius, position.z) - path.radius : position.y,
  );
  const height = smoothstep(
    Math.log(path.airTop * 0.12),
    Math.log(start * 0.7),
    Math.log(altitude),
  );
  // Look slightly past the settlement on the way in, so that the horizon stays in view.
  const target = path.window.clone();
  target.y -= 0.08 * smoothstep(0.8, 1, e);
  if (path.stand) target.lerp(path.stand.target, near);
  target.addScaledVector(below, distance);
  const rising = rise ? 1 - smoothstep(0.02, 0.4, e) : 0;
  if (rise && rising > 0) {
    const look = target.clone().sub(position);
    const far = look.length();
    look.divideScalar(far);
    const between = Math.acos(clamp(look.dot(rise.giant), -1, 1));
    const share = rise.toGiant * rising;
    target
      .copy(position)
      .addScaledVector(look, (far * Math.sin((1 - share) * between)) / Math.sin(between))
      .addScaledVector(rise.giant, (far * Math.sin(share * between)) / Math.sin(between));
  }
  let usual = fieldOfViewFor(aspect);
  let lowered = 0.12 * settle * (1 - rising) + 0.2 * low;
  if (path.stand?.sky) {
    // The horizon moves down as far as a view of a town allows, and then the lens gets wider.
    const { sky, eye, target: town } = path.stand;
    const need = Math.tan(sky.top);
    const half = Math.tan((usual * Math.PI) / 360);
    const deep = clamp(need / (2 * half) - 0.5, lowered, LOWEST_HORIZON);
    lowered = lerp(lowered, deep, near);
    const wider = (Math.atan(Math.max(half, need / (1 + 2 * deep))) * 360) / Math.PI;
    usual = lerp(usual, wider, near);
    // Where the heap could not stand opposite the giant, the head turns a little.
    const halfWidth = Math.atan(Math.tan((wider * Math.PI) / 360) * aspect);
    const heading = Math.atan2(town.x - eye.x, town.z - eye.z);
    const look = target.clone().sub(position);
    look.applyAxisAngle(UP, asideFor(sky, heading, halfWidth) * near);
    target.copy(position).add(look);
  }
  return {
    position,
    target,
    up: new Vector3(0, 1, 0),
    fieldOfView: rise ? lerp(usual, Math.max(rise.fieldOfView, usual * 0.8), rising) : usual,
    shift: [0.11 * settle * wide * (1 - rising), lowered],
    clearance: path.stand
      ? Math.min(distance, 9 + 0.5 * position.distanceTo(path.stand.eye))
      : distance,
    // Close to a window, the lens is focused on the people behind it.
    focus: distance + 1.2 * (1 - smoothstep(4, 30, distance)),
    height,
    ridesWith: [
      { at: path.window, share: 1 - near },
      ...(path.stand ? [{ at: path.stand.eye, share: near }] : []),
    ],
  };
}
