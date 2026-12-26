/**
 * Where things of the world stand on the screen: the box that nothing may cover, and the line on
 * the ground around their feet that marks them.
 */

import { Vector3, type PerspectiveCamera } from 'three';
import type { Answering } from '../../view/asking.ts';
import type { Play } from '../play/play.ts';
import { isSame, thingOf, type Thing } from '../play/things.ts';
import type { Visit } from '../visit.ts';

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Standing {
  readonly box: Box;
  /** The line around its feet, from the right side on. Empty for what has none, such as the sky. */
  readonly line: readonly Point[];
  readonly isSeen: boolean;
}

/** Points on the line around the feet of a thing. */
const CORNERS = 48;
/** Half of that line, as a share of the thing, and how far it stays away from it, in meters. */
const AROUND = 0.6;
const AWAY = 0.6;
/** Distance to a point that lies on no ground, in meters. */
const FAR = 20_000;

function project(point: Vector3, camera: PerspectiveCamera): Point & { isAhead: boolean } {
  const isAhead =
    point.clone().sub(camera.position).dot(camera.getWorldDirection(new Vector3())) > 0;
  const { x, y } = point.clone().project(camera);
  return { x: ((x + 1) / 2) * innerWidth, y: ((1 - y) / 2) * innerHeight, isAhead };
}

/** The place on the ground that a pixel shows. The ground counts as flat, which is near enough. */
export function groundAt({ x, y }: Point, camera: PerspectiveCamera): Vector3 {
  const ahead = new Vector3((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, 0.5)
    .unproject(camera)
    .sub(camera.position)
    .normalize();
  const reach = ahead.y < 0 ? Math.min(FAR, -camera.position.y / ahead.y) : FAR;
  return ahead.multiplyScalar(reach > 0 ? reach : FAR).add(camera.position);
}

/** A bare place, such as one on the ground that somebody has clicked. */
export function standingAt(place: Vector3, camera: PerspectiveCamera): Standing {
  const { x, y, isAhead } = project(place, camera);
  return pointAt({ x, y }, isAhead);
}

export function pointAt({ x, y }: Point, isAhead = true): Standing {
  const isSeen = isAhead && x > 0 && x < innerWidth && y > 0 && y < innerHeight;
  return { box: { left: x, top: y, right: x, bottom: y }, line: [], isSeen };
}

/** A thing of the picture, seen from where the eye is now. */
export function standingOf(one: Answering, camera: PerspectiveCamera): Standing {
  const { x, y, z, heading, size } = one;
  const [width, height, depth] = size;
  const turned = (sideways: number, along: number, up: number): Vector3 =>
    new Vector3(sideways, 0, along)
      .applyAxisAngle(new Vector3(0, 1, 0), heading)
      .add(new Vector3(x, y + up, z));
  const corners = [-0.5, 0.5].flatMap((a) =>
    [-0.5, 0.5].flatMap((b) =>
      [0, height].map((up) => project(turned(a * width, b * depth, up), camera)),
    ),
  );
  const across = corners.map((corner) => corner.x);
  const down = corners.map((corner) => corner.y);
  const box = {
    left: Math.min(...across),
    right: Math.max(...across),
    top: Math.min(...down),
    bottom: Math.max(...down),
  };
  const line = Array.from({ length: CORNERS }, (_, i) => {
    const turn = (i / CORNERS) * Math.PI * 2;
    const sideways = (width * AROUND + AWAY) * Math.cos(turn);
    return project(turned(sideways, (depth * AROUND + AWAY) * Math.sin(turn), 0), camera);
  });
  const isSeen =
    corners.every(({ isAhead }) => isAhead) &&
    box.right > 0 &&
    box.left < innerWidth &&
    box.bottom > 0 &&
    box.top < innerHeight;
  return { box, line, isSeen };
}

/**
 * Finds the piece of the picture that a thing is. Several pieces may be one thing, such as the
 * halls of a greenhouse, so the one that stands nearest to a place on the screen is meant.
 */
export function pieceNear(
  { view }: Visit,
  thing: Thing,
  future: number,
  near: Point,
): Answering | null {
  const { camera } = view.stage;
  let best: Answering | null = null;
  let least = Infinity;
  for (const one of view.thingsOf(future)) {
    const { asked } = one;
    const isIt =
      asked.kind === 'sitters'
        ? thing.kind === 'person' && asked.people.includes(thing.person)
        : isSame(thingOf(asked), thing);
    if (!isIt) continue;
    const top = project(new Vector3(one.x, one.y + one.size[1], one.z), camera);
    const away = Math.hypot(top.x - near.x, top.y - near.y);
    if (away >= least) continue;
    least = away;
    best = one;
  }
  return best;
}

/** Follows the chosen thing. People move, so they are looked for each time. */
export class Finder {
  private one: Answering | null = null;
  private thing: Thing | null = null;
  private key = '';

  find(play: Play): Standing | null {
    const spot = play.spot();
    const { thing, future, visit } = play;
    if (!spot || !thing) return null;
    const { x, y, height, isSeen } = spot;
    if (thing.kind === 'sky') return { ...pointAt(spot), isSeen };
    const key = `${future} ${visit.day}`;
    if (key !== this.key || !isSame(thing, this.thing) || thing.kind === 'person') {
      this.key = key;
      this.thing = thing;
      this.one = pieceNear(visit, thing, future, spot);
    }
    if (this.one) return standingOf(this.one, visit.view.stage.camera);
    // Somebody who is at home has no place of their own.
    return { box: { left: x, right: x, top: y, bottom: y + height }, line: [], isSeen };
  }
}
