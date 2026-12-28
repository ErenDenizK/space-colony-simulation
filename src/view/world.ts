/** Everything heavy about a planet's picture, computed once and away from the main thread. */

import { DataUtils } from 'three';
import type { Planet } from '../core/planet/parameters.ts';
import { derivePlanet, type PlanetFacts } from '../core/planet/physics.ts';
import { frontAtSea } from './afloat.ts';
import { buildAirTables, lightAtSite, type AirTables } from './air.ts';
import { frontAloft } from './aloft.ts';
import { buildCloudMap, type CloudMap } from './clouds.ts';
import { ADAPTATION, adaptedBy, exposureInSpace } from './exposure.ts';
import { createLook, type Look, type Rgb } from './look.ts';
import { lerp, smoothstep } from '../core/math.ts';
import { Noise } from './noise.ts';
import { pageMapOf, type PageMap } from './page-map.ts';
import { tonesOf, type LandTones } from './afar.ts';
import { buildTerrainMesh, type TerrainMeshData } from './terrain-mesh.ts';
import { seaIce, type SeaIce } from './sea-ice.ts';
import { seaCauses, seaScale, seaState, surfPeriod, type SeaCauses } from './sea.ts';
import { layOf, type Lay } from './shore.ts';
import { icesNear, kindsOf, sortByWater, type SeaWork } from './open-sea.ts';
import { highestMark } from './sea-marks.ts';
import { surfDepth } from './water.ts';
import { refineSurf } from './shore-mesh.ts';
import { placesAround, surfaceHeights, type SurfaceHeights } from './rim.ts';
import { chooseSite, type Site } from './site.ts';
import { giantBearing, starDirection } from './sky.ts';
import { bedAt, bedHalf, layBed, lower, type SeaBed } from './sea-bed.ts';
import { surfaceOf, type Surface } from './surface.ts';
import { tideAtSite } from '../core/planet/tide-at.ts';
import {
  LAVA_LAKE,
  Terrain,
  directionFromSite,
  frameAt,
  type SiteFrame,
  type Vector,
  type Volcano,
} from './terrain.ts';

/** Radius of the level ground under a settlement, and where it runs out, in meters. */
const PAD = { inner: 190, outer: 430 };

/** Meshes with at least so many segments get smaller triangles in the surf. */
export const FINE_SEGMENTS = 500;

/** Places all over a planet at which its height is measured, and the meters around each that count. */
const MEASURED = { places: 2000, spacing: 600 };
/** Segments of a mesh that nobody sees. */
const LEAST_SEGMENTS = 24;
/** Hour of the evening toward which a town without ground turns, as a share of the day. */
const EVENING_HOUR = 0.76;

export interface WorldData {
  look: Look;
  air: AirTables;
  /** How far an eye that lives here weakens or strengthens red, green, and blue. */
  adapted: Rgb;
  /** The same for an eye in orbit, which sees the star without any air. */
  adaptedInSpace: Rgb;
  /** How far that eye opens. See `exposure.ts`. */
  exposureInSpace: number;
  frame: SiteFrame;
  /** How high land and sea lie. From space, the clouds come down as low as that lets them. */
  heights: SurfaceHeights;
  mesh: TerrainMeshData;
  /** Where that mesh lies on the map of the pages, or null where clouds or the sea are all there is. */
  pageMap: PageMap | null;
  /** Volcanoes from which lava runs. */
  vents: readonly Volcano[];
  /** The lava lake that the town sees, in its own frame, or null. */
  crater: { at: Vector; radius: number } | null;
  /** Null for a clear sky. */
  clouds: CloudMap | null;
  /** What the ground is made of, and what keeps changing it. */
  surface: Surface;
  /** How the land looks from far above. */
  tones: LandTones;
  /** What moves the sea, or null without one. */
  sea: SeaCauses | null;
  /** What the sheet on that sea is like, where it is frozen. */
  ice: SeaIce;
  /** Distance from the planet's center to the still sea. */
  seaRadius: number;
  /** Direction that the settlement looks toward. The finest view stays behind it. */
  front: number;
  against: Site['against'];
  /** The land around the settlement and the waves that reach it, or null where decks float. */
  lay: Lay | null;
  /** The values of that land in the half numbers that the graphics card wants. */
  layHalves: Uint16Array<ArrayBuffer> | null;
  /** What the tide bares, or null. A trial. */
  bed: SeaBed | null;
  /** Share of the second kind of soil at the settlement, and how it changes per meter along x and z. */
  soil: [number, number, number];
}

/** How far the tide has fallen, as a share of all that it falls at this place. */
export interface Tide {
  fallen: number;
}

/** What is being worked out about a world, in this order. A sea of clouds has no land. */
export type WorldStep = 'place' | 'air' | 'site' | 'land' | 'surf' | 'clouds';

/** Works out a world. `tell` hears of each step as it begins. */
export function buildWorld(
  planet: Planet,
  segments: number,
  { tide, tell = () => {} }: { tide?: Tide; tell?: (step: WorldStep) => void } = {},
): WorldData {
  tell('place');
  const facts = derivePlanet(planet.parameters);
  const look = createLook(planet, facts);
  const terrain = new Terrain(look);
  const { siteAngleDegrees, tidallyLocked } = planet.parameters;
  const giant = giantBearing(planet.parameters, facts);
  const site = chooseSite(terrain, siteAngleDegrees, tidallyLocked, giant);
  const { up, against } = site;
  const front = look.landless
    ? frontAtSea(eveningAt(planet, facts))
    : look.cloudWorld
      ? frontAloft(eveningAt(planet, facts))
      : site.front;
  const frame = prepareSite(terrain, up);
  terrain.bringVolcano(frame, volcanoBearing(front, against, giant));
  tell('air');
  const air = buildAirTables(look);
  const surface = surfaceOf(planet, facts, { front, against });
  const sea = seaCauses(
    look.sea,
    facts,
    surface.wind,
    (openWater(terrain, frame, front) * facts.radiusKilometers * 1000) / look.radius,
  );
  if (!look.cloudWorld) tell('site');
  const bed =
    sea && tide && !look.landless && !look.cloudWorld
      ? bareBed(planet, facts, terrain, frame, front, sea)
      : null;
  if (bed && tide) {
    lower(bed, bed.tide * tide.fallen);
    terrain.bed = { map: bed, frame };
  }
  const ebb = bed?.ebb ?? 0;
  const lay = look.landless
    ? openLay(frame.distance, sea)
    : look.cloudWorld
      ? null
      : layAround(terrain, frame, sea);
  if (!look.cloudWorld) tell('land');
  // The picture draws clouds without a mesh. See `shaders/cloud-deck.ts`.
  const rings = buildTerrainMesh(terrain, frame, look.cloudWorld ? LEAST_SEGMENTS : segments);
  const breaks = sea !== null && lay !== null && segments >= FINE_SEGMENTS;
  if (breaks) tell('surf');
  const reach = bed
    ? { ebb, reach: Math.hypot(...bed.middle) + bed.half, at: baredAt(terrain, frame, bed) }
    : undefined;
  const mesh = breaks ? refineSurf(rings, lay, reach) : rings;
  const ice = seaIce(look.key, facts, look.grain.pits);
  const sorted = sea
    ? sortByWater(mesh, kindsOf(mesh, look, frame, lay, workOf(sea, lay, ice, look, frame, bed)))
    : mesh;
  tell('clouds');
  const clouds = buildCloudMap(look, planet.parameters, frame);
  return {
    look,
    air,
    adapted: adaptedTo(look, air),
    adaptedInSpace: look.star ? adaptedBy(look.star.color, ADAPTATION) : [1, 1, 1],
    exposureInSpace: exposureInSpace(look, tidallyLocked),
    frame,
    heights: heightsOf(terrain),
    mesh: sorted,
    pageMap:
      look.cloudWorld || look.landless
        ? null
        : pageMapOf(sorted, { radius: look.radius, distance: frame.distance }),
    vents: terrain.vents,
    crater: craterOf(terrain, frame),
    clouds,
    surface,
    tones: tonesOf(look, rings, frame),
    sea,
    ice,
    seaRadius: look.radius + terrain.seaLevel - ebb,
    bed,
    front,
    against,
    soil: soilAround(terrain, frame),
    lay,
    layHalves: lay && Uint16Array.from(lay.values, (value) => DataUtils.toHalfFloat(value)),
  };
}

/** What the sea at a town can do to the ground, in any weather. */
function workOf(
  sea: SeaCauses,
  lay: Lay | null,
  ice: SeaIce,
  { climate }: Look,
  { up }: SiteFrame,
  bed: SeaBed | null,
): SeaWork {
  return {
    surfDepth: lay ? surfDepth(sea, lay) : 0,
    highestMark: lay
      ? highestMark(sea, lay, ice, icesNear(climate, up[1]), bed !== null)
      : Infinity,
    ebb: bed?.ebb ?? 0,
  };
}

/**
 * Where a volcano belongs, as an angle around y, so that whoever looks at the town sees it too. By
 * the water, the only firm place for the heap is along the beach. Elsewhere the eye looks at the
 * homes from in front.
 */
function volcanoBearing(front: number, against: Site['against'], giant: number | null): number {
  const side = giant !== null && Math.sin(giant - front) < 0 ? -1 : 1;
  // Beside a giant, not in front of it.
  return against === 'shore' ? front + side * 1.45 : front + Math.PI + side * 0.4;
}

function heightsOf(terrain: Terrain): SurfaceHeights {
  // A deck of clouds rises and sinks around the radius.
  if (terrain.look.cloudWorld) return { mean: 0, high: 0 };
  const sea = terrain.look.sea.kind === 'none' ? -Infinity : terrain.seaLevel;
  return surfaceHeights(
    Array.from(placesAround(MEASURED.places), (place) =>
      Math.max(sea, terrain.sample(place, MEASURED.spacing).height),
    ),
  );
}

function craterOf(terrain: Terrain, frame: SiteFrame): WorldData['crater'] {
  const volcano = terrain.vents[0];
  if (!volcano) return null;
  const { direction, radius } = volcano;
  const far = terrain.look.radius + terrain.sample(direction, 60).height;
  const along = (axis: Vector): number =>
    (direction[0] * axis[0] + direction[1] * axis[1] + direction[2] * axis[2]) * far;
  return {
    at: [along(frame.east), along(frame.up) - frame.distance, along(frame.south)],
    radius: radius * LAVA_LAKE,
  };
}

/** Sine of the height at which a star gives the light that people there call white. */
const WHITE_SINE = 0.5;

/**
 * Whoever lives under a red star sees white walls as white, as people do under an old light bulb.
 * The reference is the light at noon, so evenings still turn warm and nights blue.
 */
function adaptedTo(look: Look, tables: AirTables): Rgb {
  if (!look.star) return [1, 1, 1];
  const { color } = look.star;
  const { direct, sky } = lightAtSite(look, tables, look.floatHeight, WHITE_SINE);
  const air: Rgb = [0, 1, 2].map((i) => direct[i]! * 0.7 + sky[i]! + 1e-6) as unknown as Rgb;
  // The stronger the tint, the more of it an eye forgets, but orange smog never turns white.
  const forHaze = lerp(0.43, 0.37, smoothstep(0.55, 0.9, look.haze.albedo[2]));
  const forAir = lerp(forHaze, 0.24, look.smog);
  const lamp = adaptedBy(color, ADAPTATION);
  return adaptedBy(air, forAir).map((g, i) => g * lamp[i]!) as unknown as Rgb;
}

/** How far the water in front of a town goes on, on average, in meters of the picture. */
function openWater(terrain: Terrain, frame: SiteFrame, front: number): number {
  if (terrain.look.sea.kind === 'none') return 0;
  const farthest = terrain.look.radius * 0.5;
  let sum = 0;
  const rays = [-0.7, -0.35, 0, 0.35, 0.7];
  for (const turn of rays) {
    const [x, z] = [Math.sin(front + turn), Math.cos(front + turn)];
    let start = 0;
    for (let r = 100; r < farthest; r *= 1.15) {
      const wet = terrain.sample(directionFromSite(frame, x * r, 0, z * r), r * 0.1).aboveSea < 0;
      if (wet) start = start || r;
      else if (start > 0) {
        sum += (r - start) / rays.length;
        break;
      } else if (r > 1500) break;
      if (r * 1.15 >= farthest) sum += farthest / rays.length;
    }
  }
  // A town that sees no water has no say in how far the next sea reaches.
  return sum > 0 ? sum : farthest * terrain.look.sea.coverage;
}

/** Where the star stands in the evening, as an angle around y. Null if it is not there then. */
function eveningAt({ parameters }: Planet, facts: PlanetFacts): number | null {
  if (!facts.star) return null;
  const { x, y, z } = starDirection(parameters, facts, EVENING_HOUR);
  return y > -0.5 && Math.hypot(x, z) > 0.1 ? Math.atan2(x, z) : null;
}

/** Nothing but deep water. `shelter.ts` lays the town over it. */
function openLay(distance: number, sea: SeaCauses | null): Lay {
  const size = 96;
  const half = 600;
  const heights = new Float32Array(size * size);
  for (let at = 0; at < heights.length; at += 1) {
    const x = (((at % size) + 0.5) / size - 0.5) * 2 * half;
    const z = ((Math.floor(at / size) + 0.5) / size - 0.5) * 2 * half;
    heights[at] = Math.sqrt(distance * distance - x * x - z * z) - distance;
  }
  const plane =
    sea &&
    layOf(new Float32Array(4), new Float32Array(4).fill(-100), 2, half, {
      heading: sea.heading,
      gravity: sea.gravity,
      period: surfPeriod(seaScale(sea)),
    }).plane;
  const lay = layOf(
    heights,
    heights.map(() => -100),
    size,
    half,
    null,
  );
  for (let at = 0; at < heights.length; at += 1) lay.values[at * 4 + 3] = 1;
  return { ...lay, plane: plane ?? lay.plane };
}

function layAround(terrain: Terrain, frame: SiteFrame, sea: SeaCauses | null): Lay {
  // Far enough for the heap of soil outside a large town, and for a flat that the tide leaves.
  const half = terrain.bed ? 900 : 600;
  const size = (400 * half) / 600;
  const heights = new Float32Array(size * size);
  const aboveSea = new Float32Array(size * size);
  for (let row = 0; row < size; row += 1)
    for (let i = 0; i < size; i += 1) {
      const x = ((i + 0.5) / size - 0.5) * 2 * half;
      const z = ((row + 0.5) / size - 0.5) * 2 * half;
      const ground = terrain.sample(directionFromSite(frame, x, 0, z), 3);
      const at = row * size + i;
      heights[at] = inFrame(terrain, frame, x, z, ground.height);
      aboveSea[at] = ground.aboveSea;
    }
  const arriving = sea && {
    heading: sea.heading,
    gravity: sea.gravity,
    period: surfPeriod(seaScale(sea)),
  };
  return layOf(heights, aboveSea, size, half, arriving);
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
  if (world.vents[0]) terrain.moveVolcano(world.vents[0]);
  if (world.bed) terrain.bed = { map: world.bed, frame: world.frame };
  return terrain;
}

/** Height of the ground at a place near the settlement, in the settlement's own frame. */
export function groundAt(world: WorldData, terrain: Terrain, x: number, z: number): number {
  return heightAt(terrain, world.frame, x, z, 2);
}

function heightAt(
  terrain: Terrain,
  frame: SiteFrame,
  x: number,
  z: number,
  spacing: number,
): number {
  const { height } = terrain.sample(directionFromSite(frame, x, 0, z), spacing);
  return inFrame(terrain, frame, x, z, height);
}

function inFrame(terrain: Terrain, frame: SiteFrame, x: number, z: number, height: number): number {
  const R = terrain.look.radius + height;
  // The ground falls away with distance, because the planet is round.
  return Math.sqrt(Math.max(0, R * R - x * x - z * z)) - frame.distance;
}

/** Whether a place near the settlement lies under water or ice, and how high it is above both. */
export function shoreAt(
  world: WorldData,
  terrain: Terrain,
  x: number,
  z: number,
): { wet: boolean; aboveSea: number } {
  // People build, and stones gather, by the high water, wherever the sea stands now.
  const aboveSea =
    terrain.sample(directionFromSite(world.frame, x, 0, z), 2).aboveSea - (world.bed?.ebb ?? 0);
  return { wet: aboveSea < 0, aboveSea };
}

/** Height of the ground, or of the high water over it, for whoever plans a town. */
export function planGroundAt(world: WorldData, terrain: Terrain, x: number, z: number): number {
  const { height } = terrain.sample(directionFromSite(world.frame, x, 0, z), 2);
  return inFrame(
    terrain,
    world.frame,
    x,
    z,
    world.bed ? Math.max(height, terrain.seaLevel) : height,
  );
}

/** The middle of the bed's map lies this share of its half width before the town. */
const BED_AHEAD = 0.68;

function bareBed(
  planet: Planet,
  facts: PlanetFacts,
  terrain: Terrain,
  frame: SiteFrame,
  front: number,
  sea: SeaCauses,
): SeaBed | null {
  const tide = tideAtSite(planet.parameters, facts.radiusKilometers);
  if (tide < 1) return null;
  const half = bedHalf(tide);
  const middle = [Math.sin(front) * BED_AHEAD * half, Math.cos(front) * BED_AHEAD * half] as const;
  const cells = 256;
  const natural = new Float32Array(cells * cells);
  for (let row = 0; row < cells; row += 1)
    for (let i = 0; i < cells; i += 1) {
      const x = middle[0] + ((i + 0.5) / cells - 0.5) * 2 * half;
      const z = middle[1] + ((row + 0.5) / cells - 0.5) * 2 * half;
      natural[row * cells + i] = terrain.sample(directionFromSite(frame, x, 0, z), 6).aboveSea;
    }
  const bed = layBed(natural, cells, middle, half, {
    key: planet.id,
    tide,
    waves: seaState(sea, seaScale(sea), 0).heightMeters,
  });
  bed.skyline.set(skylineFrom(terrain, frame, 250 * Math.sin(front), 250 * Math.cos(front)));
  return bed;
}

/** How high the land stands in each direction, seen from the level of the sea. See `SeaBed.skyline`. */
function skylineFrom(terrain: Terrain, frame: SiteFrame, x0: number, z0: number): Float32Array {
  const heights = new Float32Array(360);
  const own = inFrame(terrain, frame, x0, z0, terrain.seaLevel);
  for (let degree = 0; degree < 360; degree += 1) {
    const [s, c] = [Math.sin((degree * Math.PI) / 180), Math.cos((degree * Math.PI) / 180)];
    let highest = -Math.PI / 2;
    for (let away = 120; away < 40_000; away *= 1.07) {
      const [x, z] = [x0 + s * away, z0 + c * away];
      const { height } = terrain.sample(directionFromSite(frame, x, 0, z), Math.max(4, away / 60));
      highest = Math.max(highest, Math.atan2(inFrame(terrain, frame, x, z, height) - own, away));
    }
    heights[degree] = highest;
  }
  return heights;
}

/** The ground between high and low water, as the finer mesh needs it. */
function baredAt(
  terrain: Terrain,
  frame: SiteFrame,
  bed: SeaBed,
): (x: number, z: number) => { y: number; sea: number } | null {
  return (x, z) => {
    const own = bedAt(bed, x, z);
    if (own === null || own >= 0) return null;
    const height = terrain.seaLevel + Math.max(own, -bed.ebb);
    return { y: inFrame(terrain, frame, x, z, height), sea: own + bed.ebb };
  };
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
          noise.value(u * f + shift, v * f, w * f, f);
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
