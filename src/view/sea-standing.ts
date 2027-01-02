/**
 * What stands in the water around a town, as one small map that the sea reads
 * ([0104](../../docs/decisions/0104-water-answers.md)). A boulder, a boat, a hull, and a breakwater all
 * look the same to it: how far off the nearest side is, how large, and which way leads out. So none of them needs code of its
 * own in the shaders, and there may be as many of them as there are.
 */

import {
  ClampToEdgeWrapping,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  RGBAFormat,
} from 'three';
import { clamp, smoothstep } from '../core/math.ts';
import { RAFT_HALF } from './honeycomb.ts';
import type { ObjectKind } from './objects/catalog.ts';
import { HULL, HULL_SLICES } from './objects/rafts.ts';
import type { Placement } from './settlement.ts';
import { STANDING_FAR, STANDING_HALF } from './shaders/sea-standing.ts';
import { coastAt, type Lay } from './shore.ts';
import type { WorldData } from './world.ts';

/** Places along each side of the map. */
export const STANDING_SIZE = 1024;

/** Ground that lies higher above the still sea than this is out of reach of its waves, in meters. */
const HIGHEST_GROUND = 1.2;
/** Half the width of a boulder and its height, as shares of its scale. */
const BOULDER = { half: 0.45, height: 0.6 };
/** Nobody sees what a stone of this half width does to the water, in meters. */
const SMALLEST = 0.15;
/** What a thing is where it cuts the surface, in meters. */
interface Cut {
  /** Half its width and half its length. */
  half: readonly [across: number, along: number];
  /** How far this part lies ahead of the middle of the thing. */
  ahead?: number;
  isBox?: boolean;
}
/** Oars, lines, and weed make the boxes of these larger than what holds the water back. */
const CUTS: Partial<Record<ObjectKind, Cut>> = {
  'wreck-buoy': { half: [0.9, 0.9] },
  'watch-spar': { half: [0.6, 0.6] },
  flotsam: { half: [0.45, 0.6] },
  skiff: { half: [0.78, 3.4] },
  // A bar on floats before a field of weed.
  breakwater: { half: [6.8, 0.45], ahead: 6.2, isBox: true },
};

/** Share of the waves that still comes around right behind a raft. */
const SHELTERED = 0.12;

/** One thing as the map draws it: a box, or one whose ends are round. */
export interface Standing {
  x: number;
  z: number;
  heading: number;
  /** Half its width and half its length, in meters. */
  half: readonly [across: number, along: number];
  isBox: boolean;
  /** Share of the waves that reach it. Less do behind a raft. */
  met: number;
}

/** Height of the still sea at a place, as the town measures heights. */
export function stillSea({ seaRadius, frame }: WorldData, x: number, z: number): number {
  return Math.sqrt(Math.max(seaRadius * seaRadius - x * x - z * z, 0)) - frame.distance;
}

/** Distance from a place to the side of a thing in meters, below 0 inside of it, and the way out. */
export function offSide(
  { x, z, heading, half, isBox }: Omit<Standing, 'met'>,
  atX: number,
  atZ: number,
): [off: number, outX: number, outZ: number] {
  const [dx, dz] = [atX - x, atZ - z];
  const [s, c] = [Math.sin(heading), Math.cos(heading)];
  const round = isBox ? 0 : Math.min(half[0], half[1]);
  const [right, ahead] = [dx * c - dz * s, dx * s + dz * c];
  const across = Math.abs(right) - half[0] + round;
  const along = Math.abs(ahead) - half[1] + round;
  // Outside, the way leads from the nearest place on the side. Inside, it leads to it.
  let a = Math.max(across, 0);
  let b = Math.max(along, 0);
  const far = Math.hypot(a, b);
  const off = far + Math.min(Math.max(across, along), 0) - round;
  if (far > 0) [a, b] = [a / far, b / far];
  else [a, b] = across > along ? [1, 0] : [0, 1];
  a *= Math.sign(right);
  b *= Math.sign(ahead);
  return [off, a * c + b * s, b * c - a * s];
}

/** How a placement cuts the surface of the water, or null if it does not. */
function standingOf(p: Placement, world: WorldData, lay: Lay): Omit<Standing, 'met'> | null {
  if (Math.max(Math.abs(p.x), Math.abs(p.z)) > STANDING_HALF) return null;
  const { kind, scale, heading } = p;
  const cut = CUTS[kind];
  if (!cut && kind !== 'boulder' && kind !== 'ship-hull') return null;
  const coast = coastAt(lay, p.x, p.z);
  if (!coast || coast.sea > HIGHEST_GROUND) return null;
  if (kind === 'boulder') {
    const foot = p.y - stillSea(world, p.x, p.z);
    const height = BOULDER.height * scale;
    if (foot + height < -0.3) return null;
    // It narrows toward its top, and only what the surface cuts counts.
    const under = clamp(-foot / height, 0, 0.95);
    const half = BOULDER.half * scale * Math.sqrt(1 - under * under);
    if (half < SMALLEST) return null;
    return { x: p.x, z: p.z, heading, half: [half, half], isBox: false };
  }
  let ahead = (cut?.ahead ?? 0) * scale;
  let half: readonly [number, number];
  if (cut) half = [cut.half[0] * scale, cut.half[1] * scale];
  else {
    const long = (HULL.length * clamp(p.variant, 1, HULL_SLICES)) / HULL_SLICES;
    // People cut it up from its stern, so its bow stays where it was.
    ahead = (HULL.length - long) / 2;
    half = [Math.min(HULL.radius * 0.95, long / 2), long / 2];
  }
  return {
    x: p.x + ahead * Math.sin(heading),
    z: p.z + ahead * Math.cos(heading),
    ...{ heading, half, isBox: cut?.isBox ?? false },
  };
}

/** All that the sea of a town has to know about. `grown` is how much of each row stands. */
export function standingIn(
  placements: readonly Placement[],
  grown: readonly number[],
  world: WorldData,
): Standing[] {
  const { lay, sea } = world;
  if (!sea || !lay) return [];
  const stands = placements.filter((_, row) => (grown[row] ?? 1) > 0);
  const rafts = stands.filter(({ kind }) => kind === 'raft');
  return stands.flatMap((p) => {
    const one = standingOf(p, world, lay);
    return one ? { ...one, met: metBehind(one, rafts, sea.heading) } : [];
  });
}

/** Share of the waves that reaches a place behind rafts, for waves that run toward `heading`. */
function metBehind(
  { x, z }: Pick<Standing, 'x' | 'z'>,
  rafts: readonly Pick<Standing, 'x' | 'z'>[],
  heading: number,
): number {
  const [s, c] = [Math.sin(heading), Math.cos(heading)];
  return Math.min(
    1,
    ...rafts.map((raft) => {
      const [dx, dz] = [x - raft.x, z - raft.z];
      const behind = dx * s + dz * c;
      const aside = Math.abs(dx * c - dz * s);
      if (behind <= 0) return 1;
      // The waves close again behind it, from both sides.
      const open = smoothstep(RAFT_HALF - 8, RAFT_HALF + 4, aside);
      const far = smoothstep(RAFT_HALF, RAFT_HALF + 120, behind);
      return Math.max(SHELTERED, open, far);
    }),
  );
}

/** How far a thing of a size changes the water around it, in meters. The shaders use the same rule. */
const reachOf = (size: number): number => Math.min(5 + 4 * size, STANDING_FAR);
/** Half the width that a thing sets against the waves, in meters. A long side counts for more. */
const sizeOf = ({ half }: Standing): number =>
  Math.min(Math.sqrt(half[0] * half[1]), 2.5 * Math.min(...half) + 1, 6);

/**
 * Draws the map, four numbers for each place: distance to the nearest side in meters, size of that
 * thing, and the way out from it along x and z, as long as the share of the waves that reach it.
 */
export function drawStanding(things: readonly Standing[]): Float32Array<ArrayBuffer> {
  const values = new Float32Array(STANDING_SIZE * STANDING_SIZE * 4);
  for (let i = 0; i < values.length; i += 4) values[i] = STANDING_FAR;
  const step = (2 * STANDING_HALF) / STANDING_SIZE;
  for (const thing of things) {
    const size = sizeOf(thing);
    const reach = reachOf(size);
    const outer = Math.hypot(...thing.half) + reach;
    const from = (middle: number): number =>
      clamp(Math.floor((middle - outer + STANDING_HALF) / step), 0, STANDING_SIZE);
    const to = (middle: number): number =>
      clamp(Math.ceil((middle + outer + STANDING_HALF) / step), 0, STANDING_SIZE);
    for (let row = from(thing.z); row < to(thing.z); row += 1)
      for (let column = from(thing.x); column < to(thing.x); column += 1) {
        const x = (column + 0.5) * step - STANDING_HALF;
        const z = (row + 0.5) * step - STANDING_HALF;
        const [off, outX, outZ] = offSide(thing, x, z);
        const at = (row * STANDING_SIZE + column) * 4;
        if (off >= reach || off >= values[at]!) continue;
        values[at] = off;
        values[at + 1] = size;
        values[at + 2] = outX * thing.met;
        values[at + 3] = outZ * thing.met;
      }
  }
  return values;
}

function textureOf(data: Uint16Array<ArrayBuffer>, size: number): DataTexture {
  const texture = new DataTexture(data, size, size, RGBAFormat, HalfFloatType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** The place of a map where nothing stands, as numbers of 16 bits. */
const NOTHING = Uint16Array.from([STANDING_FAR, 0, 0, 0], (value) => DataUtils.toHalfFloat(value));
/** For a town whose water holds nothing. */
export const nothingStands = (): DataTexture => textureOf(NOTHING.slice(), 1);

/** Most of a map is empty water, so only what differs from that is worked out. */
function fillHalves(halves: Uint16Array, values: Float32Array): void {
  for (let at = 0; at < values.length; at += 4) {
    const isEmpty = values[at] === STANDING_FAR;
    for (let i = 0; i < 4; i += 1)
      halves[at + i] = isEmpty ? NOTHING[i]! : DataUtils.toHalfFloat(values[at + i]!);
  }
}

/** The map of one town, drawn anew whenever something else stands in its water. */
export class StandingMap {
  private drawn: DataTexture | null = null;
  private key = '';

  /** Null where nothing stands that the sea has to know about. */
  get texture(): DataTexture | null {
    return this.key === '' ? null : this.drawn;
  }

  set(things: readonly Standing[]): void {
    const key = things
      .map(({ x, z, heading, half, met }) =>
        [x, z, heading, ...half, met].map((value) => value.toFixed(2)).join(),
      )
      .join(';');
    if (key === this.key) return;
    this.key = key;
    if (key === '') return;
    this.drawn ??= textureOf(new Uint16Array(STANDING_SIZE * STANDING_SIZE * 4), STANDING_SIZE);
    fillHalves(this.drawn.image.data as Uint16Array, drawStanding(things));
    this.drawn.needsUpdate = true;
  }

  dispose(): void {
    this.drawn?.dispose();
    this.drawn = null;
    this.key = '';
  }
}
