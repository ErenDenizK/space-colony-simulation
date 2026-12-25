/**
 * Blocks of rock that have fallen from the walls around a town and lie on the slope below them.
 *
 * They are part of the ground, in its mesh and its shader, so they share its light, its shadows,
 * and its color. A drawn stone would look like a dash at the low angle from which people see a plain. Blocks
 * between the houses belong to the town, which clears them away.
 */

import { RandomStream } from '../core/random.ts';
import { directionFromSite, type SiteFrame, type Terrain } from './terrain.ts';

export interface Scree {
  positions: number[];
  /** One normal for each corner, from -1 to 1. Every face has corners of its own. */
  normals: number[];
  /** For each corner, how light or dark its block is, from 0 to 1. */
  shades: number[];
  /** For each corner, how much craters add to the height of the ground there, in meters. */
  holes: number[];
  /** Corners of all triangles, and where the blocks of each part of the circle begin. */
  indices: number[];
  starts: number[];
}

/** Where blocks are bodies, in meters from the town. Closer in, the town places its own. */
const FROM = 420;
const TO = 2600;
/** Parts of the circle that are drawn or left out together, and how finely each is looked at. */
const PARTS = 12;
const TURNS = 18;
const RINGS = 60;
/** The most blocks around one town. Where more would lie, all grounds get their share. */
const MOST = 5000;
/** Blocks wider than a meter on 1000 square meters of a heap of nothing else. */
const DENSITY = 60;
/** How much rarer blocks of twice the width are, as a power of the width. */
const RARER = 2.1;
/** A block has to look at least this wide, in radians. Smaller ones are a color of the ground. */
const LEAST_ANGLE = 0.0015;
/**
 * Rise per meter on which a block still comes to rest: 38 degrees. Heaps of broken rock approach 35, and
 * the slope is measured here over several meters, so a little is added (estimated).
 */
const STEEPEST = 0.78;

/** Sides of a block. Broken rock has few. */
const SIDES = 5;

export function layScree(terrain: Terrain, frame: SiteFrame): Scree {
  const scree: Scree = {
    positions: [],
    normals: [],
    shades: [],
    holes: [],
    indices: [],
    starts: [],
  };
  const R = terrain.look.radius;
  const at = (angle: number, r: number) =>
    directionFromSite(frame, Math.sin(angle) * r, 0, Math.cos(angle) * r);
  const radius = (ring: number): number => FROM * Math.pow(TO / FROM, ring / RINGS);
  const turn = (Math.PI * 2) / (PARTS * TURNS);

  // How many blocks each small piece of ground should have.
  const wanted: { ring: number; side: number; count: number; least: number }[] = [];
  let all = 0;
  for (let side = 0; side < PARTS * TURNS; side += 1)
    for (let ring = 0; ring < RINGS; ring += 1) {
      const r = radius(ring + 0.5);
      const { likely, meters } = terrain.blocksAt(at((side + 0.5) * turn, r));
      if (likely < 0.02) continue;
      const least = r * LEAST_ANGLE;
      const area = turn * r * (radius(ring + 1) - radius(ring));
      const count = (area / 1000) * DENSITY * likely * Math.pow(meters / least, RARER);
      wanted.push({ ring, side, count, least });
      all += count;
    }

  const share = Math.min(1, MOST / Math.max(all, 1));
  const random = new RandomStream(terrain.look.key, 'scree');
  let part = 0;
  scree.starts.push(0);
  for (const { ring, side, count, least } of wanted) {
    while (part < Math.floor(side / TURNS)) {
      part += 1;
      scree.starts.push(scree.indices.length);
    }
    for (let i = count * share; i > 0; i -= 1) {
      if (i < 1 && !random.chance(i)) break;
      const angle = (side + random.uniform()) * turn;
      const r = radius(ring + random.uniform());
      const wide = Math.min(11, least * Math.pow(1 - random.uniform(), -1 / RARER));
      // A block that falls on a wall rolls on until it reaches the heap below.
      const spacing = r * 0.012;
      const { height, crater } = terrain.sample(at(angle, r), spacing);
      const out = terrain.sample(at(angle, r + spacing), spacing).height - height;
      const aside = terrain.sample(at(angle + 0.012, r), spacing).height - height;
      if (Math.hypot(out, aside) > STEEPEST * spacing) continue;
      const [x, z] = [Math.sin(angle) * r, Math.cos(angle) * r];
      const y = Math.sqrt(Math.max(0, (R + height) ** 2 - r * r)) - frame.distance;
      addBlock(scree, [x, y, z], wide, random);
      while (scree.holes.length < scree.shades.length) scree.holes.push(crater);
    }
  }
  return scree;
}

/** A block that broke along its cracks: uneven sides, a slanting top, and a third of it in the ground. */
function addBlock(
  scree: Scree,
  [x, y, z]: readonly [number, number, number],
  wide: number,
  random: RandomStream,
): void {
  const turn = random.between(0, Math.PI * 2);
  const high = wide * random.between(0.35, 0.75);
  const long = random.between(1, 1.6);
  const [leanX, leanZ] = [random.between(-0.5, 0.5), random.between(-0.5, 0.5)];
  const ring = (reach: readonly [number, number], up: (a: number, b: number) => number) =>
    Array.from({ length: SIDES }, (_, i) => {
      const angle = ((i + random.between(-0.3, 0.3)) / SIDES) * Math.PI * 2;
      const r = wide * 0.5 * random.between(...reach);
      const [a, b] = [Math.cos(angle) * r * long, Math.sin(angle) * r];
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      return [x + cos * a + sin * b, y + up(a, b), z - sin * a + cos * b] as const;
    });
  const low = ring([0.95, 1.25], () => -high * 0.4);
  const top = ring([0.6, 1.05], (a, b) => high * 0.6 + a * leanX + b * leanZ);
  const shade = random.uniform();
  type Corner = readonly [number, number, number];
  const face = (...corners: Corner[]): void => {
    const [p, q, s] = corners as [Corner, Corner, Corner];
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]] as const;
    const v = [s[0] - p[0], s[1] - p[1], s[2] - p[2]] as const;
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(...n) || 1;
    const first = scree.positions.length / 3;
    for (const corner of corners) {
      scree.positions.push(...corner);
      scree.normals.push(n[0]! / length, n[1]! / length, n[2]! / length);
      scree.shades.push(shade);
    }
    for (let i = 2; i < corners.length; i += 1) scree.indices.push(first, first + i - 1, first + i);
  };
  for (let i = 0; i < SIDES; i += 1) {
    const next = (i + 1) % SIDES;
    face(low[i]!, top[i]!, top[next]!, low[next]!);
  }
  face(...[...top].reverse());
}
