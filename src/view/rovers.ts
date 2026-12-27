/** The rovers of a town. Each of them drives up and down one of the wide tracks. */

import { clamp } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import type { HeightProbe } from './places.ts';
import type { Placement } from './settlement.ts';
import { curveAt, lengthOf, lineOver, pointAt, type Line } from './walk-line.ts';

const MOST_ROVERS = 4;
const PEOPLE_PER_ROVER = 35;
/** Rovers take every so-manyth track. A prime number leads to another track each time. */
const APART = 7;
/** The turning loop of a rover begins this far before the end of its track, in meters. */
const ROVER_BEND = 2;
/** How far to the right of the middle of its track a rover drives, in meters. */
const ROVER_ASIDE = 1.6;
/**
 * Rovers turn this far before the end of a track in the town, in meters. All tracks end on the
 * square, where people meet around the mast.
 */
const BEFORE_SQUARE = 6;
/** Half the width of a rover with some room beside it, in meters. */
const ROVER_HALF = 1.9;
/**
 * From the middle of a rover to whoever is ahead when it stops, and over how many more meters it
 * slows down. So it follows people at their pace instead of driving and stopping in turns.
 */
const ROVER_STOPS = 4;
const SLOWS_WITHIN = 4;
/** How fast a rover stops for people, as a share of its speed in a second. */
const PACE_GAIN = 1.4;

interface Rover {
  /** Along the track and back on its other side. */
  line: Line;
  speed: number;
  began: number;
  /** When its last lap ends, or null while it stays. */
  until: number | null;
  /** How fast it drives because of people, as a share of its speed. */
  pace: number;
}

/** Keeps the rovers on the tracks of one town. */
export class Rovers {
  tracks: readonly Float32Array[] = [];
  private rovers: Rover[] = [];
  private readonly height: HeightProbe;

  constructor(height: HeightProbe) {
    this.height = height;
  }

  get isEmpty(): boolean {
    return this.rovers.length === 0;
  }

  /** Fits their number to that of the people who live there. */
  plan(living: number, seconds: number, anew: boolean): void {
    const wanted = Math.min(MOST_ROVERS, Math.ceil(living / PEOPLE_PER_ROVER), this.tracks.length);
    // While a town shrinks, a rover finishes its lap. When nobody is left, nobody drives it.
    if (anew || living === 0) this.rovers = [];
    this.rovers.forEach((rover, i) => {
      const lap = lengthOf(rover.line) / rover.speed;
      if (i < wanted) rover.until = null;
      else rover.until ??= rover.began + Math.ceil((seconds - rover.began) / lap) * lap;
    });
    // Neighbors in this list lead the same way out, so rovers do not take one after the other.
    const step = this.tracks.length % APART === 0 ? 1 : APART;
    for (let i = this.rovers.length; i < wanted; i += 1) {
      const luck = new RandomStream('rover', i);
      const track = this.tracks[(i * step) % this.tracks.length]!;
      const rover: Rover = {
        line: lineOver(aroundTrack(withoutEnd(track, BEFORE_SQUARE), ROVER_ASIDE), this.height),
        speed: luck.between(2.6, 3.6),
        began: seconds - (anew ? luck.between(0, 900) : 0),
        ...{ until: null, pace: 1 },
      };
      if (lengthOf(rover.line) > 24) this.rovers.push(rover);
    }
  }

  /** Lets rovers wait behind whoever is on their track. */
  makeRoom(bodies: readonly { x: number; z: number }[], seconds: number, passed: number): void {
    for (const rover of this.rovers) {
      const { x, z, heading } = drivenTo(rover, seconds);
      const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
      let least = Infinity;
      for (const body of bodies) {
        const [dx, dz] = [body.x - x, body.z - z];
        const ahead = dx * sin + dz * cos;
        if (ahead > 0 && Math.abs(dz * sin - dx * cos) < ROVER_HALF) least = Math.min(least, ahead);
      }
      const wanted = clamp((least - ROVER_STOPS) / SLOWS_WITHIN, 0, 1);
      const most = PACE_GAIN * passed;
      rover.pace = clamp(wanted, rover.pace - most, rover.pace + most / 2);
      const waited = (1 - rover.pace) * passed;
      rover.began += waited;
      if (rover.until !== null) rover.until += waited;
    }
  }

  /** Where they are after some seconds. */
  at(seconds: number): Placement[] {
    this.rovers = this.rovers.filter(({ until }) => until === null || seconds < until);
    return this.rovers.map((rover): Placement => {
      const { x, z, heading } = drivenTo(rover, seconds);
      const y = this.height(x, z);
      return {
        ...{ kind: 'rover', variant: 0, structure: null },
        ...{ x, y, z, heading, scale: 1 },
      };
    });
  }
}

/** Two corners of a track, as x and z. */
type Corners = [ax: number, az: number, bx: number, bz: number];

/** A track that ends some meters earlier. */
function withoutEnd(track: Float32Array, meters: number): Float32Array {
  let left = meters;
  for (let i = track.length - 2; i >= 2; i -= 2) {
    const [ax, az, bx, bz] = [...track.subarray(i - 2, i + 2)] as Corners;
    const length = Math.hypot(bx - ax, bz - az);
    if (length > left) {
      const share = 1 - left / length;
      const end = [ax + (bx - ax) * share, az + (bz - az) * share];
      return Float32Array.from([...track.subarray(0, i), ...end]);
    }
    left -= length;
  }
  return track;
}

/** The corners of a loop along a track and back, always on the right side of its middle. */
function aroundTrack(track: Float32Array, aside: number): number[] {
  const count = track.length / 2;
  const side = (i: number, sign: 1 | -1): [number, number] => {
    const [a, b] = [Math.max(0, i - 1), Math.min(count - 1, i + 1)];
    const [dx, dz] = [track[2 * b]! - track[2 * a]!, track[2 * b + 1]! - track[2 * a + 1]!];
    const by = (sign * aside) / Math.max(1e-3, Math.hypot(dx, dz));
    return [track[2 * i]! - dz * by, track[2 * i + 1]! + dx * by];
  };
  const rows = Array.from({ length: count }, (_, i) => i);
  const corners = [...rows.map((i) => side(i, 1)), ...rows.toReversed().map((i) => side(i, -1))];
  return [...corners, corners[0]!].flat();
}

/** Where a rover is after some seconds. It drives around and around. */
function drivenTo(
  { line, speed, began }: Rover,
  seconds: number,
): Record<'x' | 'z' | 'heading', number> {
  const length = lengthOf(line);
  const at = ((((seconds - began) * speed) % length) + length) % length;
  const around = (meters: number): [number, number] => {
    const [ax, , az] = pointAt(line, (meters - ROVER_BEND + length) % length);
    const [bx, , bz] = pointAt(line, (meters + ROVER_BEND) % length);
    return [bx - ax, bz - az];
  };
  const [dx, dz] = around(at);
  const isAtSeam = at < ROVER_BEND || at > length - ROVER_BEND;
  const [x, z] = isAtSeam ? acrossSeam(line, at, ROVER_BEND) : curveAt(line, at, ROVER_BEND);
  return { x, z, heading: Math.atan2(dx, dz) };
}

/** The same as `curveAt` where a closed line begins anew. */
function acrossSeam(line: Line, at: number, reach: number): [number, number] {
  const length = lengthOf(line);
  const from = (at - reach + length) % length;
  const to = (at + reach) % length;
  const before = length - from;
  const [ax, az] = curveAt(line, from + before / 2, before / 2);
  const [bx, bz] = curveAt(line, to / 2, to / 2);
  const share = before / (before + to);
  return [ax * share + bx * (1 - share), az * share + bz * (1 - share)];
}
