import { type Mesh, Quaternion, Vector3 } from 'three';
import type { Body, Part } from './making-parts';

/** What one corner does. `x`, `y`, `z` lead from its final place to its start. */
export interface Move {
  comes: number;
  done: number;
  goes: number;
  x: number;
  y: number;
  z: number;
}

/** Says what a corner at a place does. It depends on the place alone, so that nothing tears. */
export type Field = (x: number, y: number, z: number, out: Move) => void;

export type Triple = readonly [number, number, number];
/** From when to when, as shares of the whole work. */
export type Window = readonly [comes: number, done: number];
/** A box in the space of the object. A side that is left out is open. */
export interface Box {
  x?: readonly [number, number];
  y?: readonly [number, number];
  z?: readonly [number, number];
}

type Names = string | readonly string[] | RegExp;

/** Which parts a step means. Everything that is given has to hold. */
export interface Where {
  /** Names of meshes. */
  mesh?: Names;
  /** What `stage` in `shapes.ts` said while it was built. */
  stage?: Names;
  /** The middle of the part lies in this box. */
  middle?: Box;
  /** The whole part lies in this box. */
  inside?: Box;
  /** Anything else, such as `(part) => part.sizeMeters > 2`. */
  test?: (part: Part) => boolean;
}

/** One line of the plan: which parts, from when to when, and in which way. */
export interface Step {
  way: string;
  /** For messages. */
  says: string;
  /** Whether each part moves on its own. Otherwise all parts of the step move as one body. */
  apart: boolean;
  /** For designs of many shapes: it is no mistake if no part of this one is meant. */
  mayMiss?: boolean;
  takes: (part: Part) => boolean;
  fields: (bodies: readonly Body[], rest: Body) => Field[];
}

/** What an object may say about its making. Return it from `build` as `making`. */
export interface MakingPlan {
  steps?: readonly Step[];
  /**
   * Meshes that stand only while people build, in the space of the object. Their names begin with
   * "making-", and each needs a step with `goes`.
   */
  temporary?: readonly Mesh[];
  /**
   * What no step names waits until this share of the work, whatever it leans on. Then nothing hangs
   * in a wall that is still wet.
   */
  restFrom?: number;
}

/** Options that every way knows. */
export interface Common {
  /** When the part begins to leave again, as long as it took to come. Only for "making-" parts. */
  goes?: number;
  /**
   * Parts come one after another, in this direction, instead of all as one body. `true` takes the
   * order in which they were built.
   */
  inTurn?: Triple | true;
  /** 0: each waits for the one before. 1: all at once. */
  overlap?: number;
  /** Some variants of the object have nothing of the kind, such as a deck without sandbags. */
  maybe?: boolean;
}

/** Shorter moves look like a jump when years pass quickly. */
export const SHORTEST = 0.02;
/** How deep below the ground flat things wait, in meters, so that no picture shows them. */
export const SINK_METERS = 0.12;
/** The soft share at each end of `makingEase`. */
const SOFT = 0.25;

const within = (value: number, side?: readonly [number, number]): boolean =>
  !side || (value >= side[0] && value <= side[1]);

const holds = (box: Box, { x, y, z }: Vector3): boolean =>
  within(x, box.x) && within(y, box.y) && within(z, box.z);

function named(name: string, names: Names | undefined): boolean {
  if (names === undefined) return true;
  if (names instanceof RegExp) return names.test(name);
  return typeof names === 'string' ? names === name : names.includes(name);
}

function takes({ mesh, stage, middle, inside, test }: Where): (part: Part) => boolean {
  return (part) =>
    // What stands only for a while has to be named, or a step for the whole house would take it.
    (mesh !== undefined || !part.mesh.name.startsWith('making-')) &&
    named(part.mesh.name, mesh) &&
    named(part.stage, stage) &&
    (!middle || holds(middle, part.middle)) &&
    (!inside || (holds(inside, part.low) && holds(inside, part.high))) &&
    (!test || test(part));
}

export type Way = (body: Body, window: Window, rest: Body) => Field;

/** A way of its own, for what no other way can show, such as a skin with a changing section. */
export function byHand(where: Where, window: Window, way: Way, options: Common = {}): Step {
  return step('by hand', where, window, options, way);
}

/** Makes a way of moving into a step. For new ways; a design uses those below. */
export function step(way: string, where: Where, window: Window, common: Common, make: Way): Step {
  const { goes = 2, inTurn, overlap = 0.5, maybe = false } = common;
  const [comes, done] = window;
  if (!(comes >= 0 && done <= 1 && done - comes >= SHORTEST - 1e-9))
    throw new Error(`"${way}" needs at least ${SHORTEST} of the work between 0 and 1`);
  if (goes < done || (goes < 2 && goes + done - comes > 1 + 1e-9))
    throw new Error(`"${way}": what goes at ${goes} would not be gone when the work is done`);
  return {
    way,
    says: `${way} ${JSON.stringify({ ...where, mesh: String(where.mesh ?? 'any'), stage: String(where.stage ?? 'any') })}`,
    apart: inTurn !== undefined,
    mayMiss: maybe,
    takes: takes(where),
    fields: (bodies, rest) => {
      const windows = inTurn ? share(bodies, window, inTurn, overlap) : bodies.map(() => window);
      return bodies.map((body, i) => leaving(make(body, windows[i]!, rest), goes));
    },
  };
}

function leaving(field: Field, goes: number): Field {
  return (x, y, z, out) => {
    field(x, y, z, out);
    out.goes = goes;
  };
}

/** Hands a window out to many bodies in turn. */
function share(
  bodies: readonly Body[],
  [comes, done]: Window,
  order: Triple | true,
  overlap: number,
): Window[] {
  const direction = order === true ? new Vector3() : new Vector3(...order);
  const ranks = bodies
    .map((body, i) => ({ i, at: order === true ? i : body.middle.dot(direction) }))
    .sort((a, b) => a.at - b.at || a.i - b.i);
  const whole = done - comes;
  const alone = whole / (1 + (bodies.length - 1) * (1 - overlap));
  const each = Math.min(whole, Math.max(alone, SHORTEST));
  const windows: Window[] = [];
  ranks.forEach(({ i }, rank) => {
    const start = comes + ((whole - each) * rank) / Math.max(1, bodies.length - 1);
    windows[i] = [start, start + each];
  });
  return windows;
}

/**
 * Times for a front that passes at a steady pace. A corner at `share` of the way leaves so that all
 * who still travel are at the same height, and stops there when the front has reached its place.
 */
export function setFront(out: Move, share: number, [comes, done]: Window, open = 0): void {
  const k = Math.min(1, Math.max(0, share));
  const whole = done - comes;
  const length = Math.max(k * whole * (1 - open), Math.min(whole, SHORTEST));
  out.done = Math.min(
    done,
    Math.max(comes + whole * (SOFT / 2 + k * (1 - SOFT / 2)), comes + length),
  );
  out.comes = Math.max(comes, out.done - length);
}

export interface RiseOptions extends Common {
  /** Which way the layers follow each other. Up, if nothing is said. */
  along?: Triple;
  /**
   * Where the lowest layer starts, in meters along `along`. Without it, all that has not come yet
   * waits flat below the ground.
   */
  base?: number;
  /** A printer goes around this place, and its layers climb by so many meters on each round. */
  around?: readonly [x: number, z: number];
  layerMeters?: number;
  /**
   * What still waits is a flat lid on the walls. With 0.5 it hangs down like a bowl, so that the
   * walls look open at the top. Up to 0.8; the higher, the faster everything comes.
   */
  open?: number;
}

/** Layer by layer. All that is still missing lies flat on the last layer and travels with it. */
export function rises(where: Where, window: Window, options: RiseOptions = {}): Step {
  return step('rises', where, window, options, (body, own) => risen(body, own, options));
}

export function risen(body: Body, window: Window, options: RiseOptions = {}): Field {
  const { along = [0, 1, 0], base, around, layerMeters = 0, open = 0 } = options;
  const up = new Vector3(...along).normalize();
  const [, far] = spanAlong(body, up);
  const start = base ?? Math.min(-SINK_METERS, spanAlong(body, up)[0]);
  const reach = Math.max(far - start, 0.001);
  // The end of a round is one layer higher than its beginning, so it needs that much more time.
  const late = around ? layerMeters / (reach + layerMeters) : 0;
  const [comes, done] = window;
  const core: Window = [comes, done - late * (done - comes)];
  return (x, y, z, out) => {
    const height = x * up.x + y * up.y + z * up.z - start;
    setFront(out, height / reach, core, open);
    if (around) {
      const turn = Math.atan2(z - around[1], x - around[0]) / (2 * Math.PI) + 0.5;
      out.comes += turn * (done - core[1]);
      out.done += turn * (done - core[1]);
    }
    const down = -Math.max(0, height);
    out.x = up.x * down;
    out.y = up.y * down;
    out.z = up.z * down;
  };
}

/** Lowest and highest place of a body along a direction, by the corners of its boxes. */
export function spanAlong(body: Body, direction: Vector3): [number, number] {
  let [low, high] = [Infinity, -Infinity];
  for (const part of body.parts) {
    let [near, far] = [0, 0];
    for (const axis of ['x', 'y', 'z'] as const) {
      const [a, b] = [part.low[axis] * direction[axis], part.high[axis] * direction[axis]];
      near += Math.min(a, b);
      far += Math.max(a, b);
    }
    low = Math.min(low, near);
    high = Math.max(high, far);
  }
  return [low, high];
}

export interface GrowOptions extends Common {
  /** The point that it grows from. Without one, from its own foot: the middle of its lowest side. */
  from?: Triple;
  /** Makes the point a line in this direction. */
  line?: Triple;
  /** What is near comes first, like a pipe that is pushed out. Otherwise the whole grows evenly. */
  outward?: boolean;
}

/** From a point, a line, or its own foot. */
export function grows(where: Where, window: Window, options: GrowOptions = {}): Step {
  return step('grows', where, window, options, (body, own) => grown(body, own, options));
}

const footOf = ({ low, middle }: Body): Triple => [middle.x, low.y, middle.z];

export function grown(body: Body, window: Window, options: GrowOptions = {}): Field {
  const from = new Vector3(...(options.from ?? footOf(body)));
  const line = options.line && new Vector3(...options.line).normalize();
  const start = (x: number, y: number, z: number, out: Vector3): Vector3 => {
    out.set(x, y, z).sub(from);
    if (line) out.addScaledVector(line, -out.dot(line));
    return out;
  };
  const way = new Vector3();
  let reach = 0.001;
  if (options.outward)
    for (const part of body.parts)
      for (let i = 0; i < part.corners.length; i += 1) {
        const { x, y, z } = part.cornerAt(i, way);
        reach = Math.max(reach, start(x, y, z, way).length());
      }
  return (x, y, z, out) => {
    start(x, y, z, way);
    if (options.outward) setFront(out, way.length() / reach, window);
    else [out.comes, out.done] = window;
    out.x = -way.x;
    out.y = -way.y;
    out.z = -way.z;
  };
}

export interface SetDownOptions extends Common {
  /** How high it hangs at first, in meters above its place. */
  height?: number;
  /** Or the place that it comes out of, such as the door of the crate. */
  from?: Triple;
  /**
   * Its size at the start, from 0 to 1. With anything but 0 it is seen there from the first moment,
   * so its start has to be hidden, or it must be right that it lies there.
   */
  size?: number;
}

/** Whole: down from a height, or out of a crate. */
export function setDown(where: Where, window: Window, options: SetDownOptions = {}): Step {
  const { height = 3, from, size = 0 } = options;
  return step('set down', where, window, options, (body, own) => {
    const { middle, high } = body;
    // What hangs on a line opens downward from its hook.
    const start = from ? new Vector3(...from) : new Vector3(middle.x, high.y + height, middle.z);
    const hold = from ? middle : new Vector3(middle.x, high.y, middle.z);
    return (x, y, z, out) => {
      [out.comes, out.done] = own;
      out.x = start.x + (x - hold.x) * size - x;
      out.y = start.y + (y - hold.y) * size - y;
      out.z = start.z + (z - hold.z) * size - z;
    };
  });
}

export interface DrawnOptions extends Common {
  /** The way of the spine, from the crate outward. */
  along: Triple;
  /** Where it lies folded: a place on its first edge. Without one, the middle of that edge. */
  from?: Triple;
  /**
   * How small it lies there: 1 is a point, 0 keeps the whole outline of the edge, which is seen
   * from the first moment on unless something hides it.
   */
  gather?: number;
}

/** A skin along the spine from its folded place. What is still folded travels at the front. */
export function drawnOut(where: Where, window: Window, options: DrawnOptions): Step {
  return step('drawn out', where, window, options, (body, own) => drawn(body, own, options));
}

export function drawn(body: Body, window: Window, options: DrawnOptions): Field {
  const { gather = 1 } = options;
  const along = new Vector3(...options.along).normalize();
  const [near, far] = spanAlong(body, along);
  const edge = options.from ? new Vector3(...options.from) : edgeOf(body, along, near, far);
  const start = edge.dot(along);
  const reach = Math.max(far - start, start - near, 0.001);
  return (x, y, z, out) => {
    const way = x * along.x + y * along.y + z * along.z - start;
    setFront(out, Math.abs(way) / reach, window);
    for (const [axis, value] of [
      ['x', x],
      ['y', y],
      ['z', z],
    ] as const) {
      const across = value - edge[axis] - way * along[axis];
      out[axis] = -way * along[axis] - across * gather;
    }
  };
}

/** The middle of the first tenth of a body along a direction. */
function edgeOf(body: Body, along: Vector3, near: number, far: number): Vector3 {
  const limit = near + Math.max(0.02, (far - near) * 0.1);
  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = new Vector3(-Infinity, -Infinity, -Infinity);
  const place = new Vector3();
  for (const part of body.parts)
    for (let i = 0; i < part.corners.length; i += 1)
      if (part.cornerAt(i, place).dot(along) <= limit) {
        low.min(place);
        high.max(place);
      }
  const middle = low.add(high).multiplyScalar(0.5);
  return middle.addScaledVector(along, near - middle.dot(along));
}

export interface RaiseOptions extends Common {
  /** The hinge. Without one, the middle of the lowest side. */
  foot?: Triple;
  /** The way in which it lay, as [x, z]. */
  toward?: readonly [number, number];
  /** How far it is turned up. 90 lies flat on the ground. */
  degrees?: number;
  /**
   * It lies there from the first moment on with its full thickness. Otherwise it starts as a line
   * without thickness, which no picture shows.
   */
  lies?: boolean;
  /**
   * For the line that pulls: the end that stays, at the winch. The other end is tied to the axis of
   * what is raised, and goes up with it. Give it the same foot, direction, angle, and window.
   */
  hold?: Triple;
}

/**
 * Turned up about its foot. A corner knows one straight way, so a turn takes the short cut across
 * its arc, and halfway up a mast would be 30% too short. It starts longer for that reason, while it
 * is still as thin as a thread. What `lies` in full view cannot do that: keep its turn below 50.
 */
export function raised(where: Where, window: Window, options: RaiseOptions = {}): Step {
  const { hold } = options;
  return step('raised', where, window, options, (body, own) =>
    hold ? pulled(body, own, options, new Vector3(...hold)) : raise(body, own, options),
  );
}

/** The line lies between the winch and where the tied end is, all the way up. */
function pulled(body: Body, window: Window, options: RaiseOptions, hold: Vector3): Field {
  // A line is straight, so its other end is as far beyond the middle as the winch is before it.
  const tied = body.middle.clone().multiplyScalar(2).sub(hold);
  const mast = raise({ ...body, middle: tied }, window, options);
  const moved: Move = { comes: 0, done: 0, goes: 0, x: 0, y: 0, z: 0 };
  mast(tied.x, tied.y, tied.z, moved);
  const line = tied.clone().sub(hold);
  const start = line.clone().add(new Vector3(moved.x, moved.y, moved.z));
  const place = new Vector3();
  return (x, y, z, out) => {
    [out.comes, out.done] = window;
    const share = place.set(x, y, z).sub(hold).dot(line) / line.lengthSq();
    place.copy(start).multiplyScalar(share).add(hold);
    out.x = place.x - x;
    out.y = place.y - y;
    out.z = place.z - z;
  };
}

export function raise(body: Body, window: Window, options: RaiseOptions = {}): Field {
  const { toward = [1, 0], degrees = 90, lies = false } = options;
  const foot = new Vector3(...(options.foot ?? footOf(body)));
  const side = new Vector3(toward[0], 0, toward[1]).normalize();
  const radians = (degrees * Math.PI) / 180;
  const hinge = new Vector3(0, 1, 0).cross(side);
  const turn = new Quaternion().setFromAxisAngle(hinge, radians);
  // Its own line, for a mast that leans.
  const mast = body.middle.clone().sub(foot).normalize();
  const longer = lies ? 1 : 1 + 0.35 * Math.sin(radians / 2) ** 2 * 2;
  const way = new Vector3();
  return (x, y, z, out) => {
    [out.comes, out.done] = window;
    way.set(x, y, z).sub(foot);
    const height = way.dot(mast);
    if (!lies) way.copy(mast).multiplyScalar(height);
    way.multiplyScalar(longer).applyQuaternion(turn).add(foot);
    out.x = way.x - x;
    out.y = way.y - y;
    out.z = way.z - z;
  };
}

export interface LaidOptions extends Common {
  /** The way of the row. */
  along: Triple;
}

/** One after another in a row: boards, bags, plates. Each spreads from the end of the one before. */
export function laid(where: Where, window: Window, options: LaidOptions): Step {
  const along = new Vector3(...options.along).normalize();
  return step('laid', where, window, { inTurn: options.along, ...options }, (body, own) => {
    const [near] = spanAlong(body, along);
    const from = new Vector3(...footOf(body));
    from.addScaledVector(along, near - from.dot(along));
    return grown(body, own, { from: from.toArray() });
  });
}

export interface FitOptions extends Common {
  /** What it slides out of: a direction that points away from there. Otherwise its nearest side. */
  out?: Triple;
}

/** Small things that slide out from what they are fixed to, one after another from low to high. */
export function fits(where: Where, window: Window, options: FitOptions = {}): Step {
  const common = { inTurn: [0, 1, 0] as const, overlap: 0.6, ...options };
  return step('fits', where, window, common, (body, own, rest) => {
    // Without a word from the design, the middle of all other things is where the wall is.
    const away = options.out
      ? new Vector3(...options.out)
      : body.middle.clone().sub(rest.middle).setY(0);
    if (away.lengthSq() < 1e-6) away.set(0, 1, 0);
    away.normalize();
    const [near] = spanAlong(body, away);
    const from = body.middle.clone();
    from.addScaledVector(away, near - from.dot(away));
    return grown(body, own, { from: from.toArray() });
  });
}
