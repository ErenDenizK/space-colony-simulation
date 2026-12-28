/**
 * The way from orbit out into the system, until the settled world is a point beside its star.
 *
 * It goes on where the way down begins, with the same even pace: the distance grows by a constant
 * factor per step. The eye turns around the settled world, then around the giant that holds it, if
 * there is one, and at last around the star. Those points melt into each other, so nothing jumps,
 * and the settled world stays in the picture all the time.
 *
 * Where a giant holds the world, the eye first sinks behind it, away from the giant. The town
 * comes to the edge of its moon, and the giant rises there, as the people see it rise from the
 * ground. A longer lens then draws both together, until the moon stands small before the giant.
 *
 * Without a giant, the eye goes behind the world and looks back at its star. The world is a crescent
 * there, and its neighbors stand in one row with the star, because all of them share a plane.
 */

import { Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { ease } from './descent.ts';
import { fieldOfViewFor } from './orbit-view.ts';
import type { EyePose } from './stage.ts';

export interface OutwardPath {
  /** Center of the settled world, and its radius, in meters of the picture. */
  center: Vector3;
  radius: number;
  /** From the center to the star. Null without one. */
  star: Vector3 | null;
  /** From the center to the giant that holds this world. */
  giant: Vector3 | null;
  /** Radius of that giant. */
  giantRadius: number;
  /** Whether that giant is in the picture already where the way begins. */
  rising: boolean;
  /** The direction that the plane of the orbits faces. */
  plane: Vector3;
  /** Radius of the widest orbit that has to fit into the picture. */
  reach: number;
  /** How far the world has gone around its star since the eye left, in radians. */
  spun: number;
}

/** Height of the eye above the plane of the orbits, at the end. */
const LOOK_DOWN = (50 * Math.PI) / 180;
/** Where the way ends without a star, in radii. */
const LONELY = 10_000;
/** Seconds for each time that the distance grows tenfold. */
const SECONDS_PER_DECADE = 3.6;
/** Seconds that a giant adds, because there is something to look at. */
const GIANT_SECONDS = 8;
/**
 * Points of the way past a giant: the town and the giant at the edge of the moon, both side by
 * side, the moon before the giant, and the time at which the eye has turned toward the system.
 */
const PAST = { edge: 0.2, beside: 0.36, before: 0.52, on: 0.88 };
/**
 * Points of the way without a giant: the eye behind the world, with the star beside it, then the
 * points at which the passing years begin to show, at which it begins to rise over the plane of the
 * orbits, and at which it is about as far away as the star. If it rose much earlier, the star would
 * leave the picture. The rest of the way is slower, while the orbits open.
 */
const BACK = { behind: 0.36, spin: 0.46, rise: 0.62, orbit: 0.72, over: 1 };
/** Seconds that the star and its row of planets add. */
const STAR_SECONDS = 5;
/** Angle between the world and the eye at the end, around the star, in radians. */
const BESIDE_STAR = (60 * Math.PI) / 180;
/** Radius of the world there, and its angle from the star, against half of the shorter side. */
const CRESCENT = { radius: 0.3, apart: 1.35 };
/** Distances in radii between which the middle of a world comes into the picture. */
const EDGE_ENOUGH = [2.6, 6] as const;
/** Radius of the giant and of its moon there, against half of the picture's shorter side. */
const SHOWN = { giant: 0.56, moon: 0.17 };
/** Least heights of the eye over the town, as sines, at which it is still on this side of the edge. */
const TOWN_SEEN = { edge: 0.33, beside: 0.16 };

/** Turns one direction toward another. */
function swing(from: Vector3, to: Vector3, share: number): Vector3 {
  const angle = Math.acos(clamp(from.dot(to), -1, 1));
  if (angle < 1e-6) return from.clone();
  return from
    .clone()
    .multiplyScalar(Math.sin((1 - share) * angle) / Math.sin(angle))
    .addScaledVector(to, Math.sin(share * angle) / Math.sin(angle));
}

/** The part of a direction that lies in a plane. */
function within(direction: Vector3, plane: Vector3): Vector3 {
  return direction.clone().addScaledVector(plane, -direction.dot(plane));
}

/** Half of what the eye sees from top to bottom and from side to side, as tangents. */
function halfView(aspect: number): { high: number; wide: number } {
  const high = Math.tan((fieldOfViewFor(aspect) * Math.PI) / 360);
  return { high, wide: high * aspect };
}

/** Distance of the eye from the middle of the system at the end. */
function farthest(path: OutwardPath, aspect: number): number {
  if (!path.star) return path.radius * LONELY;
  const { high, wide } = halfView(aspect);
  return path.reach * (1.12 * Math.max(1 / wide, Math.sin(LOOK_DOWN) / high) + Math.cos(LOOK_DOWN));
}

/** Seconds that the whole way takes. */
export function outwardSeconds(path: OutwardPath, start: EyePose, aspect: number): number {
  const from = start.position.distanceTo(path.center);
  const decades = Math.log10(farthest(path, aspect) / from);
  const company = path.star ? (path.giant ? GIANT_SECONDS : STAR_SECONDS) : 0;
  return SECONDS_PER_DECADE * decades + company;
}

/** A smooth curve through rising points that never turns back, at rest at both ends. */
export function through(points: readonly (readonly [number, number])[], at: number): number {
  const steep = points.slice(1).map(([x, y], i) => (y - points[i]![1]) / (x - points[i]![0]));
  const slope = points.map((_, i) => {
    const [a, b] = [steep[i - 1], steep[i]];
    return a === undefined || b === undefined || a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  const i = clamp(points.findIndex(([x]) => x > at) - 1, 0, points.length - 2);
  if (at >= points.at(-1)![0]) return points.at(-1)![1];
  const [x0, y0] = points[i]!;
  const [x1, y1] = points[i + 1]!;
  const wide = x1 - x0;
  const t = clamp((at - x0) / wide, 0, 1);
  return (
    y0 * (1 + 2 * t) * (1 - t) ** 2 +
    slope[i]! * wide * t * (1 - t) ** 2 +
    y1 * t * t * (3 - 2 * t) +
    slope[i + 1]! * wide * t * t * (t - 1)
  );
}

/** What the eye does at one point of the way, before anything turns around the giant or the star. */
interface Bearing {
  distance: number;
  direction: Vector3;
  up: Vector3;
  /** Tangent of half of what the eye sees from top to bottom. */
  high: number;
}

/** The way past a giant. */
function pastGiant(
  { giant, giantRadius, radius, plane }: OutwardPath,
  [out, from, end]: [Vector3, number, number],
  high: number,
  u: number,
  aspect: number,
): Bearing {
  const toGiant = giant!.clone().normalize();
  const away = giant!.length();
  const top = new Vector3(0, 1, 0);

  // The lens and the distance follow from how large both should be in the picture.
  const side = Math.min(1, aspect);
  const lens = Math.min(
    high,
    Math.max(
      0.02,
      (giantRadius - (SHOWN.giant / SHOWN.moon) * radius) / (SHOWN.giant * side * away),
    ),
  );
  const before = clamp(radius / (SHOWN.moon * lens * side), 8 * radius, 0.6 * away);

  // The moon passes a little below the middle of the giant, as seen from the town's side.
  const behind = toGiant.clone().negate();
  const tilt = 0.4 * Math.asin(clamp(giantRadius / away, 0, 1));
  const last = swing(behind, top, tilt / Math.acos(clamp(behind.dot(top), -1, 1)));
  /** The part of the turn after which the eye has sunk to a height over the town, as a sine. */
  const sunkTo = (sine: number): number => {
    if (last.y >= sine) return 1;
    let [low, high] = [0, 1];
    for (let i = 0; i < 30; i += 1) {
      const middle = (low + high) / 2;
      if (swing(out, last, middle).y > sine) low = middle;
      else high = middle;
    }
    return low;
  };
  // With a giant high above the town, most of the turn comes later, and it must not hurry then.
  const beside = clamp(Math.max(sunkTo(TOWN_SEEN.beside), 0.68), 0, 0.94);
  const edge = clamp(Math.min(sunkTo(TOWN_SEEN.edge), 0.7 * beside), 0.4 * beside, 0.7);
  const turned = through(
    [
      [0, 0],
      [PAST.edge, edge],
      [PAST.beside, beside],
      [PAST.before, 1],
    ],
    u,
  );
  const north = plane.clone().multiplyScalar(out.dot(plane) >= 0 ? 1 : -1);
  const level = within(behind, plane).normalize();
  const over = north
    .clone()
    .multiplyScalar(Math.sin(LOOK_DOWN))
    .addScaledVector(level, Math.cos(LOOK_DOWN));
  const direction = swing(swing(out, last, turned), over, smoothstep(PAST.before, PAST.on, u));

  const distance = Math.exp(
    through(
      [
        [0, Math.log(from)],
        [PAST.edge, Math.log(Math.max(from * 1.3, 4.6 * radius))],
        [PAST.beside, Math.log(Math.max(from * 1.6, Math.sqrt(4.6 * radius * before)))],
        [PAST.before, Math.log(before)],
        [1, Math.log(end)],
      ],
      u,
    ),
  );
  // On a wide screen, the moon and the giant stand side by side. On a narrow one, the giant is above.
  const roll = aspect > 1 ? smoothstep(0.04, 0.42, u) : smoothstep(PAST.before, PAST.on, u);
  const wide = 1 - smoothstep(PAST.beside - 0.06, PAST.before, u);
  const back = smoothstep(PAST.before, 0.72, u);
  return {
    distance,
    direction,
    up: swing(top, north, roll),
    high: Math.exp(
      lerp(lerp(Math.log(lens), Math.log(high), wide), Math.log(halfView(aspect).high), back),
    ),
  };
}

/** The way of a world without a giant: behind it, and then over the orbits. */
function pastStar(
  { star, plane, radius }: OutwardPath,
  [out, from, end]: [Vector3, number, number],
  high: number,
  u: number,
  aspect: number,
): Bearing {
  const north = plane.clone().multiplyScalar(out.dot(plane) >= 0 ? 1 : -1);
  const toStar = star!.clone().normalize();
  const aside = plane.clone().cross(toStar).normalize();
  // The eye takes the shorter way around the world.
  if (out.dot(aside) > 0) aside.negate();
  const half = Math.atan(high * Math.min(1, aspect));
  const apart = CRESCENT.apart * half;
  const behind = toStar
    .clone()
    .multiplyScalar(-Math.cos(apart))
    .addScaledVector(aside, -0.94 * Math.sin(apart))
    .addScaledVector(north, 0.34 * Math.sin(apart))
    .normalize();
  // At the end, the world stands on the same side of its star, above the words along the lower edge.
  const right = north.clone().cross(behind);
  const level = within(behind, plane)
    .normalize()
    .applyAxisAngle(north, toStar.dot(right) > 0 ? BESIDE_STAR : -BESIDE_STAR);
  const over = north
    .clone()
    .multiplyScalar(Math.sin(LOOK_DOWN))
    .addScaledVector(level, Math.cos(LOOK_DOWN));
  const near = Math.max(1.3 * from, radius / (CRESCENT.radius * Math.tan(half)));
  return {
    distance: Math.exp(
      through(
        [
          [0, Math.log(from)],
          [BACK.behind, Math.log(near)],
          [BACK.orbit, Math.log(clamp(1.3 * star!.length(), 1.1 * near, 0.6 * end))],
          [1, Math.log(end)],
        ],
        u,
      ),
    ),
    direction: swing(
      swing(out, behind, smoothstep(0, BACK.behind, u)),
      over,
      smoothstep(BACK.rise, BACK.over, u),
    ),
    up: swing(new Vector3(0, 1, 0), north, smoothstep(0.02, BACK.behind, u)),
    high,
  };
}

/** The way of a world without a star. */
function alone(
  { plane }: OutwardPath,
  [out, from, end]: [Vector3, number, number],
  high: number,
  u: number,
): Bearing {
  // The eye stays on the side of the plane on which it is.
  const north = plane.clone().multiplyScalar(out.dot(plane) >= 0 ? 1 : -1);
  const level = within(out, plane).normalize();
  const last = north
    .clone()
    .multiplyScalar(Math.sin(LOOK_DOWN))
    .addScaledVector(level, Math.cos(LOOK_DOWN));
  return {
    distance: from * Math.pow(end / from, ease(u)),
    direction: swing(out, last, smoothstep(0.03, 0.8, u)),
    up: swing(new Vector3(0, 1, 0), north, smoothstep(0.1, 0.8, u)),
    high,
  };
}

/** The eye at one point of the way, from 0 in orbit to 1 at the end. `start` is the eye in orbit. */
export function outwardPose(path: OutwardPath, start: EyePose, u: number, aspect: number): EyePose {
  const { center, star, giant, plane } = path;
  const out = start.position.clone().sub(center);
  const from = out.length();
  out.divideScalar(from);
  const end = farthest(path, aspect);
  const shown = giant !== null && star !== null;
  const view = Math.tan((start.fieldOfView * Math.PI) / 360);
  const { distance, direction, up, high } = shown
    ? pastGiant(path, [out, from, end], view, u, aspect)
    : star
      ? pastStar(path, [out, from, end], view, u, aspect)
      : alone(path, [out, from, end], view, u);

  // What the eye turns around: this world, then its giant, then the star.
  const share = (scale: number, d: number): number => d ** 3 / (d ** 3 + scale ** 3);
  /** 0 in orbit and 1 at the end, and a half where the eye is about that far away. */
  const reached = (scale: number): number =>
    (share(scale, distance) - share(scale, from)) / (share(scale, end) - share(scale, from));
  const pivot = center.clone();
  const toStar = star ? reached(0.7 * end) : 0;
  if (star) pivot.addScaledVector(star, toStar);
  if (giant) {
    // On a narrow screen the eye turns to the giant later, or its moon would leave the picture.
    const late = Math.max(2.2, 0.66 / halfView(aspect).wide);
    pivot.addScaledVector(giant, reached(late * giant.length()) * (1 - toStar));
  }

  const settle = smoothstep(0, shown ? 0.24 : 0.3, u);
  // While years pass out here, the stars stand still and the planets go around.
  const spin = path.spun * smoothstep(shown ? PAST.before : BACK.spin, 1, u);
  if (spin !== 0) for (const one of [direction, up]) one.applyAxisAngle(plane, -spin);
  const target = start.target.clone().lerp(center, settle).sub(center).add(pivot);
  const position = pivot.clone().addScaledVector(direction, distance);
  const other = shown ? giant : star;
  if (other) {
    const first = start.target.clone().sub(start.position).normalize();
    // Otherwise the giant is behind the eye at first, and the eye waits until it has turned.
    const aside = path.rising
      ? lerp(0.7, 0.72, smoothstep(0.05, PAST.before, u))
      : shown
        ? 0.72 * smoothstep(PAST.edge, PAST.before, u)
        : 0.5 * smoothstep(0.08, BACK.behind, u);
    // Both have their place in the picture by the angle between them, not by their distance.
    const [toWorld, toOther] = [path.rising ? pivot : target, center.clone().add(other)].map(
      (one) => one.clone().sub(position).normalize(),
    ) as [Vector3, Vector3];
    // Where they stand far apart, the world stays in the picture, and the giant comes in later.
    const apart = Math.max(1e-6, Math.acos(clamp(toWorld.dot(toOther), -1, 1)));
    // While the world is large, its edge in the picture is enough.
    const near = path.rising
      ? 1 - smoothstep(EDGE_ENOUGH[0], EDGE_ENOUGH[1], distance / path.radius)
      : 0;
    const wide = Math.asin(clamp(path.radius / distance, 0, 1));
    // On a narrow screen, a giant that rose over the world stays above it.
    const room = path.rising ? 1 : Math.min(1, aspect);
    const most = 0.72 * Math.atan(high * room) + near * wide;
    const turned = ((aside * apart) ** -4 + most ** -4) ** -0.25;
    const between = swing(toWorld, toOther, turned / apart);
    const [from, to] = shown ? [PAST.before, PAST.on - 0.1] : [BACK.rise, BACK.over];
    const look = swing(between, toWorld, smoothstep(from, to, u));
    target
      .copy(position)
      .addScaledVector(path.rising ? swing(first, look, settle) : look, distance);
  }
  return {
    position,
    target,
    up,
    fieldOfView: (Math.atan(high) * 360) / Math.PI,
    shift: [start.shift[0] * (1 - settle), start.shift[1] * (1 - settle)],
    clearance: lerp(start.clearance, distance, settle),
    focus: distance,
    height: start.height,
    outside: smoothstep(shown ? PAST.before : BACK.rise, 0.92, u),
  };
}
