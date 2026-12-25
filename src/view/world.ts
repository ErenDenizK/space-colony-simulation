/** Everything heavy about a planet's picture, computed once and away from the main thread. */

import type { Planet } from '../core/planet/parameters.ts';
import { derivePlanet } from '../core/planet/physics.ts';
import { buildAirTables, type AirTables } from './air.ts';
import { buildCloudMap, type CloudMap } from './clouds.ts';
import { createLook, type Look } from './look.ts';
import { Noise } from './noise.ts';
import { buildTerrainMesh, type TerrainMeshData } from './terrain-mesh.ts';
import {
  Terrain,
  directionFromSite,
  findSite,
  frameAt,
  type SiteFrame,
  type Vector,
} from './terrain.ts';

/** Radius of the level ground under a settlement, and where it runs out, in meters. */
const PAD = { inner: 330, outer: 820 };

export interface WorldData {
  look: Look;
  air: AirTables;
  frame: SiteFrame;
  mesh: TerrainMeshData;
  /** Null for a clear sky. */
  clouds: CloudMap | null;
  /** Direction that homes look toward: away from the finest view, which stays behind them. */
  front: number;
  /** Share of the second kind of soil at the settlement, and how it changes per meter along x and z. */
  soil: [number, number, number];
}

export function buildWorld(planet: Planet, segments: number): WorldData {
  const facts = derivePlanet(planet.parameters);
  const look = createLook(planet, facts);
  const terrain = new Terrain(look);
  const { siteAngleDegrees, tidallyLocked } = planet.parameters;
  const up = findSite(terrain, siteAngleDegrees, tidallyLocked);
  const frame = prepareSite(terrain, up);
  return {
    look,
    air: buildAirTables(look),
    frame,
    mesh: buildTerrainMesh(terrain, frame, segments),
    clouds: buildCloudMap(look, planet.parameters, frame),
    front: chooseFront(terrain, frame, tidallyLocked),
    soil: soilAround(terrain, frame),
  };
}

function soilAround(terrain: Terrain, frame: SiteFrame): [number, number, number] {
  const reach = 220;
  const at = (x: number, z: number): number =>
    terrain.sample(directionFromSite(frame, x, 0, z), 20).patch;
  return [
    at(0, 0),
    (at(reach, 0) - at(-reach, 0)) / (2 * reach),
    (at(0, reach) - at(0, -reach)) / (2 * reach),
  ];
}

function prepareSite(terrain: Terrain, up: Vector): SiteFrame {
  terrain.prepare(up, PAD.inner, PAD.outer);
  const height = terrain.look.cloudWorld ? terrain.look.floatHeight : terrain.sample(up, 1).height;
  return frameAt(up, terrain.look.radius + height);
}

/** The terrain of a finished world, for standing things on it. */
export function terrainOf(world: WorldData): Terrain {
  const terrain = new Terrain(world.look);
  if (!world.look.cloudWorld) terrain.prepare(world.frame.up, PAD.inner, PAD.outer);
  return terrain;
}

/** Height of the ground at a place near the settlement, in the settlement's own frame. */
export function groundAt(world: WorldData, terrain: Terrain, x: number, z: number): number {
  const s = terrain.sample(directionFromSite(world.frame, x, 0, z), 2);
  const R = world.look.radius + s.height;
  // The ground falls away with distance, because the planet is round.
  return Math.sqrt(Math.max(0, R * R - x * x - z * z)) - world.frame.distance;
}

function chooseFront(terrain: Terrain, frame: SiteFrame, tidallyLocked: boolean): number {
  if (terrain.look.cloudWorld) return 0.6;
  const parts = 24;
  const center = frame.distance - terrain.look.radius;
  const walls: number[] = [];
  for (let i = 0; i < parts; i += 1) {
    const angle = (i / parts) * Math.PI * 2;
    let highest = 0;
    for (const r of [900, 1300, 1800, 2500, 3300]) {
      const d = directionFromSite(frame, Math.sin(angle) * r, 0, Math.cos(angle) * r);
      const rise = terrain.sample(d, 120).height - center - (r * r) / (2 * terrain.look.radius);
      highest = Math.max(highest, rise / r);
    }
    walls.push(highest < 0.13 ? highest : Math.max(0, 0.13 - (highest - 0.13) * 2));
  }
  let best = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < parts; i += 1) {
    const angle = (i / parts) * Math.PI * 2;
    let score = 0;
    for (let k = -3; k <= 3; k += 1) {
      const behind = walls[(i + parts / 2 + k + parts) % parts]!;
      const ahead = walls[(i + k + parts) % parts]!;
      score += (behind - ahead * 0.6) * (4 - Math.abs(k));
    }
    // A star that never moves stands in the north. Homes turn their windows to the shade, and
    // the star's glow stays in the picture, to one side.
    if (tidallyLocked) score += 4 * Math.cos(angle - 0.6);
    if (score > bestScore) {
      bestScore = score;
      best = angle;
    }
  }
  return best;
}

/** Four kinds of smooth noise in one repeating block, from 0 to 1 with an even spread. */
export function buildNoiseBlock(size: number): Uint8Array<ArrayBuffer> {
  const a = new Noise('block', 1);
  const b = new Noise('block', 2);
  const values = [0, 1, 2, 3].map(() => new Float32Array(size * size * size));
  let at = 0;
  for (let z = 0; z < size; z += 1)
    for (let y = 0; y < size; y += 1)
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const v = y / size;
        const w = z / size;
        const n = (noise: Noise, f: number, shift: number): number =>
          noise.sample(u * f + shift, v * f, w * f, f);
        values[0]![at] = n(a, 4, 0) + 0.5 * n(b, 8, 0) + 0.28 * n(a, 16, 0) + 0.12 * n(b, 32, 0);
        values[1]![at] = n(b, 5, 0) + 0.55 * n(a, 10, 0) + 0.3 * n(b, 20, 0);
        values[2]![at] =
          Math.abs(n(a, 6, 0)) + 0.5 * Math.abs(n(b, 12, 0)) + 0.25 * Math.abs(n(a, 24, 0));
        values[3]![at] = n(a, 9, 0) + 0.5 * n(b, 18, 0);
        at += 1;
      }
  const block = new Uint8Array(size * size * size * 4);
  values.forEach((channel, c) => {
    // Ranks instead of raw values, so that a threshold of 0.3 always covers 30 percent.
    const order = Float32Array.from(channel).sort();
    const last = order.length - 1;
    for (let i = 0; i < channel.length; i += 1) {
      const value = channel[i]!;
      let low = 0;
      let high = last;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (order[middle]! < value) low = middle + 1;
        else high = middle;
      }
      block[i * 4 + c] = Math.round((low / last) * 255);
    }
  });
  return block;
}
