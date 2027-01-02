/**
 * The way from orbit to a place from which one sees what causes what: the world itself, large and
 * lit from one side, and behind it the star, the orbits, and the giant, if there is one.
 *
 * The world keeps its true size. Everything else comes nearer while the eye leaves (`drawnTogether`),
 * so the whole way is one move without a cut. The eye hangs in the frame of the orbits and not of
 * the town. So the light stays where it is, and the world turns under it.
 */

import { Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { ease } from './descent.ts';
import type { EyePose } from './stage.ts';

/** What the eye needs to know. Lengths are radii of the world, from its center. */
export interface CloserPath {
  /** Center of the world, and its radius, in meters of the picture. */
  center: Vector3;
  radius: number;
  toStar: Vector3 | null;
  /** Where the star stands in the picture that is drawn together. */
  star: Vector3 | null;
  giant: { at: Vector3; radius: number } | null;
  /** The direction that the plane of the orbits faces, and the pole around which the world turns. */
  plane: Vector3;
  pole: Vector3;
  locked: boolean;
  /** Angle by which the sky has turned around the pole since the eye left. */
  skyTurned: number;
  /** Where the disc of the galaxy is brightest. Without a star, nothing else gives light. */
  galaxy: Vector3;
  /** How far the star is from where the eye believes it to be, while a hand moves the orbit. */
  moved: number;
  /** How far a hand has turned the eye around the world and over it, in radians. */
  turned: { round: number; over: number };
}

/** Seconds for the whole way. */
export const CLOSER_SECONDS = 9;
/** Distance of the eye, in radii: from the world, and from a giant that it circles. */
const AWAY = { world: 8.4, giant: 21, lonely: 6.2 };
/** Height over the plane of the orbits. From above, the orbits open, and the star stands higher. */
const ABOVE = (21 * Math.PI) / 180;
/** Angle between the world and its star in the picture, which the place of the eye follows. */
const APART = (41 * Math.PI) / 180;
/** Least and most of the angle star, world, eye. Within it, both day and night are seen. */
const PHASE = [(78 * Math.PI) / 180, (138 * Math.PI) / 180] as const;
/** The same around a giant, whose moon stands near the eye, and the angle between it and the star. */
const GIANT_PHASE = [(122 * Math.PI) / 180, (150 * Math.PI) / 180] as const;
const GIANT_APART = (31 * Math.PI) / 180;
/** Where that moon stands on its way, from the star on. At half a turn, the giant takes its star away. */
export const MOON_AT = (150 * Math.PI) / 180;
/** Where a town stands when the eye arrives: in its afternoon, an hour or so before its evening. */
export const TOWN_AT = (66 * Math.PI) / 180;
/** From the bottom to the top, in degrees. */
const FIELD = 42;
/** How far the picture leans on a narrow screen, so that the star stands over the world. */
const LEANS = (62 * Math.PI) / 180;
/** Highest place over the orbits, or under them, to which a hand can bring the eye. */
const STEEPEST = (80 * Math.PI) / 180;
/** Share of a moved star that the eye does not follow, so that one sees the world move. */
const STAYS = 0.5;

function swing(from: Vector3, to: Vector3, share: number): Vector3 {
  const angle = Math.acos(clamp(from.dot(to), -1, 1));
  if (angle < 1e-6) return from.clone();
  // Opposite directions have no shortest way, and any is good enough.
  if (Math.PI - angle < 1e-4) {
    const aside = Math.abs(from.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
    const middle = aside.addScaledVector(from, -aside.dot(from)).normalize();
    return share < 0.5 ? swing(from, middle, share * 2) : swing(middle, to, share * 2 - 1);
  }
  return from
    .clone()
    .multiplyScalar(Math.sin((1 - share) * angle) / Math.sin(angle))
    .addScaledVector(to, Math.sin(share * angle) / Math.sin(angle));
}

/** The three directions that the picture is built from: to the star, aside, and up. */
function frameOf({ toStar, plane, pole, locked }: CloserPath): [Vector3, Vector3, Vector3] {
  const town = new Vector3(0, 1, 0);
  const sign = (value: number): number => (value < 0 ? -1 : 1);
  // The side of the plane on which the town lies. No town lies on the far side of its own pole.
  const up = plane.clone().multiplyScalar(sign(locked ? town.dot(plane) : pole.dot(plane)));
  const ahead = toStar
    ? toStar.clone().addScaledVector(up, -toStar.dot(up)).normalize()
    : town.clone().addScaledVector(up, -town.dot(up));
  if (ahead.lengthSq() < 1e-6) ahead.set(up.y, up.z, up.x).addScaledVector(up, -ahead.dot(up));
  ahead.normalize();
  // Where the world turns, this is the side of its evening, so that a town wanders into its night.
  const aside = (locked ? plane : up).clone().cross(ahead).normalize();
  if (locked) aside.multiplyScalar(sign(town.dot(aside)));
  return [ahead, aside, up];
}

/** The side of its way around the star from which the eye looks at a world. */
export const eyeSide = (path: CloserPath): Vector3 => frameOf(path)[1];

interface End {
  /** From the center of the world, in radii. */
  position: Vector3;
  look: Vector3;
  up: Vector3;
}

/**
 * The same picture, as a hand has turned it. Eye, look, and upper edge turn together around the world,
 * so it stays at its place on the screen from every side, and nothing tips over.
 */
function turnedBy({ position, look, up }: End, plane: Vector3, turned: CloserPath['turned']): End {
  const north = plane.clone().multiplyScalar(up.dot(plane) < 0 ? -1 : 1);
  const [from, side] = [position.clone().normalize(), north.clone().cross(position).normalize()];
  const high = Math.asin(clamp(from.dot(north), -1, 1));
  const over = clamp(high + turned.over, -STEEPEST, STEEPEST) - high;
  const all = [position, look, up].map((one) =>
    one.clone().applyAxisAngle(side, -over).applyAxisAngle(plane, turned.round),
  ) as [Vector3, Vector3, Vector3];
  return { position: all[0], look: all[1], up: all[2] };
}

/** Where the way ends, for a picture of these proportions. */
function endOf(path: CloserPath, aspect: number): End {
  const { star, giant, plane, moved } = path;
  const [ahead, aside, up] = frameOf(path);
  const at = (phase: number, away: number): Vector3 => {
    return ahead
      .clone()
      .multiplyScalar(Math.cos(phase) * Math.cos(ABOVE))
      .addScaledVector(aside, Math.sin(phase) * Math.cos(ABOVE))
      .addScaledVector(up, Math.sin(ABOVE))
      .multiplyScalar(away);
  };
  // On a narrow screen, the same things need more room from side to side.
  const wider = aspect < 1.5 ? Math.pow(1.5 / aspect, 0.4) : 1;
  const toward = (from: Vector3, to: Vector3): Vector3 => to.clone().sub(from).normalize();
  let position: Vector3;
  let look: Vector3;
  /** The place from which two things stand so far apart in the picture, or as near to that as it goes. */
  const phaseFor = (
    [low, high]: readonly [number, number],
    away: number,
    middle: Vector3,
    other: Vector3,
    wanted: number,
  ): number => {
    for (let i = 0; i < 20; i += 1) {
      const phase = (low + high) / 2;
      const eye = ahead
        .clone()
        .multiplyScalar(Math.cos(phase))
        .addScaledVector(aside, Math.sin(phase))
        .multiplyScalar(away)
        .add(middle);
      const apart = Math.acos(clamp(toward(eye, other).dot(toward(eye, middle)), -1, 1));
      // The further behind the world the eye stands, the closer together are both.
      if (apart > wanted) low = phase;
      else high = phase;
    }
    return (low + high) / 2;
  };
  if (giant) {
    const away = AWAY.giant * wider;
    const phase = star ? phaseFor(GIANT_PHASE, away, giant.at, star, GIANT_APART) : GIANT_PHASE[0];
    position = at(phase, away).add(giant.at);
    const toWorld = toward(position, new Vector3());
    // The giant stands between its moon and the star.
    look = star
      ? swing(toWorld, toward(position, star), 0.5)
      : swing(toward(position, giant.at), toWorld, 0.24);
  } else if (star) {
    const still = ahead.clone().multiplyScalar(star.length() - moved);
    const phase = phaseFor(PHASE, AWAY.world * wider, new Vector3(), still, APART);
    position = at(phase, AWAY.world * wider);
    look = swing(toward(position, new Vector3()), toward(position, still), 0.5);
    position.addScaledVector(ahead, moved * STAYS);
  } else {
    // The world stands dark before the brightest part of the sky, a little beside the middle.
    const beside = path.galaxy.clone().cross(up).normalize();
    position = path.galaxy
      .clone()
      .negate()
      .addScaledVector(beside, 0.3)
      .normalize()
      .multiplyScalar(AWAY.lonely * wider);
    const right = toward(position, new Vector3()).cross(up).normalize();
    look = toward(position, right.multiplyScalar(-0.9));
  }
  const upright = up.clone().addScaledVector(look, -up.dot(look)).normalize();
  if (aspect < 1.5 && star) {
    const lean = LEANS * smoothstep(1.5, 0.8, aspect);
    const right = look.clone().cross(upright);
    const isRight = star.clone().sub(position).dot(right) > 0;
    upright.applyAxisAngle(look, isRight ? lean : -lean);
  }
  return turnedBy({ position, look, up: upright }, plane, path.turned);
}

/**
 * The eye in orbit, as it would stand now if it had stayed with the stars instead of the town. Between
 * two places among the stars lies one way. Between a turning town and the stars, it would jump over to
 * the other side of the world as soon as both lie opposite to each other.
 */
function underSky({ center, pole, skyTurned }: CloserPath, left: EyePose): EyePose {
  const turned = (at: Vector3): Vector3 =>
    at.clone().sub(center).applyAxisAngle(pole, skyTurned).add(center);
  return {
    ...left,
    position: turned(left.position),
    target: turned(left.target),
    up: left.up.clone().applyAxisAngle(pole, skyTurned),
  };
}

/** The eye at one point of the way, from 0 in orbit to 1 at the end. `left` is the eye in orbit. */
export function closerPose(path: CloserPath, left: EyePose, u: number, aspect: number): EyePose {
  const { center, radius } = path;
  const start = underSky(path, left);
  const end = endOf(path, aspect);
  const s = ease(clamp(u, 0, 1));
  const from = start.position.clone().sub(center).divideScalar(radius);
  const near = from.length();
  const far = end.position.length();
  const direction = swing(from.divideScalar(near), end.position.clone().divideScalar(far), s);
  const distance = Math.pow(near, 1 - s) * Math.pow(far, s);
  const position = direction.multiplyScalar(distance * radius).add(center);
  const first = start.target.clone().sub(start.position).normalize();
  // The look leaves the town early, so that the world stays in the picture all the way.
  const toWorld = center.clone().sub(position).normalize();
  const look = swing(swing(first, toWorld, smoothstep(0, 0.8, s)), end.look, s);
  const tangent = (degrees: number): number => Math.tan((degrees * Math.PI) / 360);
  const wide = aspect < 1.5 ? Math.pow(1.5 / aspect, 0.3) : 1;
  const high = Math.pow(tangent(start.fieldOfView), 1 - s) * Math.pow(tangent(FIELD) * wide, s);
  return {
    position,
    target: position.clone().addScaledVector(look, distance * radius),
    up: swing(start.up.clone().normalize(), end.up, s),
    fieldOfView: (Math.atan(high) * 360) / Math.PI,
    shift: [start.shift[0] * (1 - s), start.shift[1] * (1 - s)],
    clearance: lerp(start.clearance, (distance - 1) * radius, s),
    focus: distance * radius,
    height: start.height,
    outside: smoothstep(0.5, 1, u),
  };
}
