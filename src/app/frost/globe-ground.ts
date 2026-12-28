/**
 * What a very small planet shows under each of its pixels, whatever the hour: colors of the ground,
 * its slopes, seas, ice, clouds, and molten rock.
 *
 * Land, coasts, craters, and clouds are those of the large picture, asked at fewer places. The
 * colors are mixed as its shader for the ground does it (`view/shaders/terrain.ts`), without all
 * that is smaller than a pixel here.
 *
 * Whatever takes long is asked at the corners of a net over the disc, a little coarser than the
 * pixels. Only what has a sharp border is decided for each pixel: coasts, clouds, and craters.
 */

import { clamp, lerp, smoothstep } from '../../core/math.ts';
import type { PlanetParameters } from '../../core/planet/parameters.ts';
import { cloudFieldOf } from '../../view/clouds.ts';
import { climateAt, type Look, type Rgb } from '../../view/look.ts';
import { Noise } from '../../view/noise.ts';
import { Terrain, type GroundSample, type Vector } from '../../view/terrain.ts';
import { around } from '../../view/weather-field.ts';
import { atOnce } from '../../view/work.ts';
import { cratersUnder, raysOf } from './globe-craters.ts';
import { lookAt, type Eye, type Place } from './globe-eye.ts';

/** One entry, or three, for every pixel that the planet touches, row by row. */
export interface Ground {
  /** Where the pixels stand in the picture. */
  places: Int32Array;
  /** Direction from the middle of the planet, and which way its ground faces. */
  directions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  /** Share of open water, which mirrors the star. */
  water: Float32Array;
  /** How much molten rock shows. */
  heat: Float32Array;
  /** Share of cloud, how bright it is, and which way its top faces. Null under a clear sky. */
  clouds: { cover: Float32Array; bright: Float32Array; normals: Float32Array } | null;
  /** How thick smog lies, from 0 to 1. Null in clearer air. */
  smog: Float32Array | null;
}

/** Width of a mesh of the net, in pixels, and the limits for the number of its corners. */
const PIXELS_PER_MESH = 1.9;
const FEWEST_CORNERS = 28;
const MOST_CORNERS = 84;
/** Slopes are drawn this much steeper than they are, as on a map. Else no mountain would show. */
const STEEPER = 1.7;
/** Towers of a deck of clouds would look like a crust on it, so only its slow swells remain. */
const DECK_STEEPER = 0.5;
/** Height of the thickest clouds above the thinnest, in radii of the planet, as they are drawn. */
const CLOUD_RELIEF = 0.07;
/** Within so much of the edge, slopes are too narrow to be seen, and would only make it rough. */
const SMOOTH_EDGE = 0.45;
/** From how many places the share of the sky under clouds is counted. */
const SKY_SAMPLES = 300;
/** So many corners of the net, or pixels, are one piece of work. */
const CORNERS_IN_PIECE = 300;
const PIXELS_IN_PIECE = 1500;
const FRESH_ROCK: Rgb = [0.022, 0.02, 0.021];
/** Radius of the glow of a volcano, as a share of the volcano. */
const GLOWING = 0.16;

/** Numbers at the corners of a net over the disc, one mesh wider than the disc on each side. */
interface Net {
  /** Corners along each side, and the width of a mesh in radii of the planet. */
  side: number;
  step: number;
  height: Float32Array;
  aboveSea: Float32Array;
  /** Color of the land, with its snow. */
  red: Float32Array;
  green: Float32Array;
  blue: Float32Array;
  heat: Float32Array;
  /** Share of a sea that is frozen, and how bright the ice is. */
  ice: Float32Array;
  drifts: Float32Array;
  /** Rank of a place among all, by how early clouds form there, and how bright a cloud is there. */
  cloud: Float32Array;
  bright: Float32Array;
  smog: Float32Array;
}

/** Smooth noise from 0 to 1, about as evenly spread as the block of noise that the shaders read. */
function evenly(noise: Noise, d: Vector, size: number, shift = 0): number {
  return smoothstep(-0.6, 0.6, noise.value(d[0] * size + shift, d[1] * size, d[2] * size));
}

/** The same, drawn out along the equator as winds do it. */
function windblown(noise: Noise, d: Vector, size: number, narrow: number, shift = 0): number {
  const n = noise.value(d[0] * size + shift, d[1] * size * narrow, d[2] * size);
  return smoothstep(-0.6, 0.6, n);
}

/** Clouds by rank: 0 is where they form last, 1 where they form first. */
function rankedClouds(
  look: Look,
  parameters: PlanetParameters,
  turn: number,
  finest: number,
): (d: Vector) => number {
  const field = cloudFieldOf(look, parameters);
  const sorted = Float32Array.from({ length: SKY_SAMPLES }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / SKY_SAMPLES;
    return field(around([Math.sqrt(1 - y * y), y, 0], i * 2.399963229728653), finest);
  }).sort();
  return (d) => {
    const value = field(around(d, turn), finest);
    let low = 0;
    let high = SKY_SAMPLES;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (sorted[middle]! < value) low = middle + 1;
      else high = middle;
    }
    const before = sorted[Math.max(low - 1, 0)]!;
    const after = sorted[Math.min(low, SKY_SAMPLES - 1)]!;
    const between = after > before ? clamp((value - before) / (after - before), 0, 1) : 0;
    return (low + between - 0.5) / SKY_SAMPLES;
  };
}

/** Mixes the colors of land and of decks of clouds. The last one that was asked for stays here. */
class Paint {
  red = 0;
  green = 0;
  blue = 0;
  heat = 0;
  private readonly look: Look;
  private readonly terrain: Terrain;
  private readonly noise: Noise;
  /** Radius of the planet, in pixels. */
  private readonly radius: number;
  private readonly rock: Rgb;

  constructor(terrain: Terrain, noise: Noise, radius: number) {
    this.look = terrain.look;
    this.terrain = terrain;
    this.noise = noise;
    this.radius = radius;
    // Layers of a wall are far thinner than a pixel, so only their mean is seen.
    const { strata } = this.look.ground;
    this.rock = [0, 1, 2].map(
      (c) => strata.reduce((sum, layer) => sum + layer[c]!, 0) / strata.length,
    ) as unknown as Rgb;
  }

  private mix(color: Rgb, share: number): void {
    this.red += (color[0] - this.red) * share;
    this.green += (color[1] - this.green) * share;
    this.blue += (color[2] - this.blue) * share;
  }

  /** `along` is the place between the poles, with the border of the snow made ragged. */
  landAt(d: Vector, { patch, rock, dune }: GroundSample, along: number): void {
    const { ground, climate, duneShade, landforms } = this.look;
    [this.red, this.green, this.blue] = ground.plain;
    this.mix(ground.patch, smoothstep(0.35, 0.85, patch) * 0.6 + 0.16);
    this.mix(this.rock, 0.8 * rock);
    const shade = 1 - duneShade * dune;
    this.red *= shade;
    this.green *= shade;
    this.blue *= shade;
    this.mix(ground.seamColor, 0.62 * dune * landforms.plates);
    this.mix(ground.frostColor, climateAt(climate.snow, along) * (1 - 0.1 * patch));
    this.meltAt(d);
  }

  /** Belts of a deck of clouds, whose borders wave and curl. */
  deckAt(d: Vector, streak: number): void {
    const { belts, ground, radius } = this.look;
    const wave = (windblown(this.noise, d, radius / 7500, 2.2) - 0.5) * 0.4;
    const phase = (d[1] + (wave / belts.count) * 2.4) * belts.count * Math.PI * 2 + 0.8;
    const belt = 0.5 + 0.5 * Math.sin(phase);
    [this.red, this.green, this.blue] = ground.plain;
    // Seen whole, belts have to carry the picture alone, so they stand out more than from close by.
    this.mix(
      ground.patch,
      1.8 * belts.contrast * (1 - smoothstep(0, 1, belt * 0.65 + streak * 0.5)),
    );
  }

  /**
   * Black flows around the volcanoes that are awake, and the glow in the middle of them. A lake of
   * lava is smaller than a pixel, so its light is spread over the pixels around it.
   */
  private meltAt(d: Vector): void {
    this.heat = 0;
    const planet = this.look.radius;
    for (const { direction, radius } of this.terrain.vents) {
      const x = d[0] - direction[0];
      const y = d[1] - direction[1];
      const z = d[2] - direction[2];
      const r = (Math.sqrt(x * x + y * y + z * z) * planet) / radius;
      if (r > 1) continue;
      const torn = evenly(this.noise, d, (3 * planet) / radius, 9);
      this.mix(FRESH_ROCK, 0.85 * smoothstep(0.35 + 0.5 * torn, 0.1, r));
      const wide = Math.max(GLOWING, (1.4 * planet) / (radius * this.radius));
      this.heat = Math.max(this.heat, (Math.exp(-((r / wide) ** 2)) * GLOWING) / wide);
    }
  }
}

function* castNet(
  terrain: Terrain,
  parameters: PlanetParameters,
  cloudTurn: number,
  eye: Eye,
  radius: number,
): Generator<void, Net> {
  const { look } = terrain;
  const { sea, climate, cloud, cloudWorld } = look;
  const side = Math.round(clamp((2 * radius) / PIXELS_PER_MESH, FEWEST_CORNERS, MOST_CORNERS)) + 3;
  const step = 2 / (side - 3);
  const layer = (): Float32Array => new Float32Array(side * side);
  const net: Net = {
    side,
    step,
    height: layer(),
    aboveSea: layer(),
    red: layer(),
    green: layer(),
    blue: layer(),
    heat: layer(),
    ice: layer(),
    drifts: layer(),
    cloud: layer(),
    bright: layer(),
    smog: layer(),
  };
  const noise = new Noise(look.key, 'globe');
  const paint = new Paint(terrain, noise, radius);
  const clouds =
    cloud.coverage > 0.01 ? rankedClouds(look, parameters, cloudTurn, 1 / radius) : null;
  const smoggy = isSmoggy(look);
  const d: Place = [0, 0, 0];
  let asked = 0;
  for (let row = 0; row < side; row += 1)
    for (let column = 0; column < side; column += 1) {
      const x = (column - 1) * step - 1;
      const y = (row - 1) * step - 1;
      // Nobody reads the corners of the square.
      if (Math.sqrt(x * x + y * y) > 1 + 2 * step) continue;
      if ((asked += 1) % CORNERS_IN_PIECE === 0) yield;
      lookAt(eye, x, y, d);
      const at = row * side + column;
      // Asked for a little less detail than the net could hold, walls do not end in single corners.
      const sample = terrain.sample(d, 1.5 * step * look.radius);
      net.height[at] = sample.height;
      net.aboveSea[at] = sample.aboveSea;
      // Weather and hills make the borders of snow and ice ragged.
      const ragged = evenly(noise, d, look.radius / 5200);
      const along = d[1] + (ragged - 0.5) * 0.14;
      if (cloudWorld) paint.deckAt(d, sample.dune);
      else paint.landAt(d, sample, along);
      net.red[at] = paint.red;
      net.green[at] = paint.green;
      net.blue[at] = paint.blue;
      net.heat[at] = paint.heat;
      if (sea.kind !== 'none') {
        const cold = climateAt(climate.ice, along) * 1.3 - 0.15;
        // Only where the ice ends does it break up into floes.
        const floes = cold > 0.1 && cold < 0.9 ? evenly(noise, d, 23, 5) - 0.5 : 0;
        net.ice[at] = smoothstep(0.42, 0.58, cold + floes * 0.5);
        // Old ice and new ice, bare ice and drifts: a frozen sea is never of one tone.
        net.drifts[at] = 0.835 + 0.18 * evenly(noise, d, 5, 2) + 0.12 * ragged;
      }
      if (clouds) {
        net.cloud[at] = clouds(d);
        net.bright[at] = brightnessOf(look, noise, net.cloud[at], d, radius);
      }
      if (smoggy) net.smog[at] = bankOf(look.radius, noise, d);
    }
  return net;
}

/** Share of the sky under cloud where the map of clouds has a value. The shader has the same edge. */
function coverOf(coverage: number, value: number): number {
  return smoothstep(0.94 - coverage, 1.4 - coverage, value);
}

/**
 * The low parts of a deck lie in the shade of the rest, and fibers of ice drift high above it. Both
 * give a shape to a sky that is nearly closed.
 */
function brightnessOf(
  { cloud, veil }: Look,
  noise: Noise,
  value: number,
  d: Vector,
  radius: number,
): number {
  const over = smoothstep(0.35, 0.7, cloud.coverage);
  const deep = 0.55 + 0.5 * smoothstep(0.6 - 0.55 * cloud.coverage, 1, value);
  // In a smaller picture they would be specks, so there the sheet is even.
  const drawn = smoothstep(14, 40, radius);
  const fibers = veil > 0 && drawn > 0 ? windblown(noise, d, 8, 2.6, 3) : 0.5;
  return lerp(1, deep, over) * (1 - veil * (0.22 + 0.62 * lerp(0.5, fibers, drawn)));
}

function isSmoggy({ haze }: Look): boolean {
  return haze.extinction[1] * haze.scaleHeight > 1;
}

/** Smog lies thicker in some wide bands than in others. */
function bankOf(radius: number, noise: Noise, d: Vector): number {
  const thick =
    0.6 * windblown(noise, d, radius / 20_000, 3.4, 1) +
    0.4 * windblown(noise, d, radius / 9_000, 3.4, 6);
  return smoothstep(0.1, 0.9, thick);
}

/** Pixels that the disc touches, row by row. */
function placesIn(pixels: number, radius: number): Int32Array {
  const places: number[] = [];
  const middle = pixels / 2;
  const reach = (radius + 0.5) ** 2;
  for (let row = 0; row < pixels; row += 1)
    for (let column = 0; column < pixels; column += 1) {
      const x = column + 0.5 - middle;
      const y = row + 0.5 - middle;
      if (x * x + y * y < reach) places.push(row * pixels + column);
    }
  return Int32Array.from(places);
}

/**
 * Writes which way something faces that rises to the right and upward across the picture, and by
 * `more` along the axes of the planet.
 */
function face(
  into: Float32Array,
  at: number,
  { right, up }: Eye,
  d: Vector,
  riseX: number,
  riseY: number,
  more: Vector,
): void {
  const gx = right[0] * riseX + up[0] * riseY + more[0];
  const gy = right[1] * riseX + up[1] * riseY + more[1];
  const gz = right[2] * riseX + up[2] * riseY + more[2];
  // Only what runs along the ground is a slope.
  const upward = 1 + gx * d[0] + gy * d[1] + gz * d[2];
  const nx = d[0] * upward - gx;
  const ny = d[1] * upward - gy;
  const nz = d[2] * upward - gz;
  const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
  into[at] = nx / length;
  into[at + 1] = ny / length;
  into[at + 2] = nz / length;
}

const LEVEL: Vector = [0, 0, 0];

/** Looks at the planet once. `radius` is that of its solid disc in a square picture, in pixels. */
export function groundUnder(...eyes: Parameters<typeof lookingAtGround>): Ground {
  return atOnce(lookingAtGround(...eyes));
}

/** The same in pieces, for a page that has pictures to draw meanwhile. */
export function* lookingAtGround(
  look: Look,
  parameters: PlanetParameters,
  cloudTurn: number,
  eye: Eye,
  pixels: number,
  radius: number,
): Generator<void, Ground> {
  const terrain = new Terrain(look);
  yield;
  const net = yield* castNet(terrain, parameters, cloudTurn, eye, radius);
  const places = placesIn(pixels, radius);
  const count = places.length;
  const { sea, cloud } = look;
  const directions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const water = new Float32Array(count);
  const heat = new Float32Array(count);
  const smog = isSmoggy(look) ? new Float32Array(count) : null;
  const clouds =
    cloud.coverage > 0.01
      ? {
          cover: new Float32Array(count),
          bright: new Float32Array(count),
          normals: new Float32Array(count * 3),
        }
      : null;
  yield;
  const dug = yield* cratersUnder(terrain, eye, pixels, radius);
  const rays = raysOf(terrain);
  const hot = terrain.vents.length > 0;
  const middle = pixels / 2;
  const pixel = 1 / radius;
  const { side, step } = net;
  // Rise of the ground over a mesh, as a slope.
  const steep = (look.cloudWorld ? DECK_STEEPER : STEEPER) / (step * look.radius);
  const d: Place = [0, 0, 0];
  const crater: Place = [0, 0, 0];
  for (let k = 0; k < count; k += 1) {
    if (k % PIXELS_IN_PIECE === 0) yield;
    const place = places[k]!;
    const at = k * 3;
    let x = ((place % pixels) + 0.5 - middle) * pixel;
    let y = (middle - Math.floor(place / pixels) - 0.5) * pixel;
    // A pixel at the edge shows the last of the planet that lies in it.
    const out = Math.sqrt(x * x + y * y);
    if (out > 0.995) {
      x *= 0.995 / out;
      y *= 0.995 / out;
    }
    lookAt(eye, x, y, d);
    directions[at] = d[0];
    directions[at + 1] = d[1];
    directions[at + 2] = d[2];
    const seen = smoothstep(0, SMOOTH_EDGE, Math.sqrt(1 - x * x - y * y));

    // The four corners of the mesh around the pixel, and the share of each.
    const u = (x + 1) / step + 1;
    const v = (y + 1) / step + 1;
    const column = u | 0;
    const row = v | 0;
    const a = u - column;
    const b = v - row;
    const p = row * side + column;
    const q = p + side;
    const pp = (1 - a) * (1 - b);
    const p1 = a * (1 - b);
    const qq = (1 - a) * b;
    const q1 = a * b;
    const blend = (of: Float32Array): number =>
      of[p]! * pp + of[p + 1]! * p1 + of[q]! * qq + of[q + 1]! * q1;
    const riseX = (of: Float32Array): number =>
      (of[p + 1]! - of[p]!) * (1 - b) + (of[q + 1]! - of[q]!) * b;
    const riseY = (of: Float32Array): number =>
      (of[q]! - of[p]!) * (1 - a) + (of[q + 1]! - of[p + 1]!) * a;

    let red = blend(net.red);
    let green = blend(net.green);
    let blue = blend(net.blue);
    let land = 1;
    if (sea.kind !== 'none') {
      const { aboveSea } = net;
      // The coast is as wide as the ground needs to climb through a pixel.
      const edge =
        (0.4 * pixel * (Math.abs(riseX(aboveSea)) + Math.abs(riseY(aboveSea)))) / step + 1;
      const wet = smoothstep(edge, -edge, blend(aboveSea));
      if (wet > 0) {
        const ice = blend(net.ice);
        const bright = ice * blend(net.drifts);
        red += wet * (sea.color[0] * (1 - ice) + sea.iceColor[0] * bright - red);
        green += wet * (sea.color[1] * (1 - ice) + sea.iceColor[1] * bright - green);
        blue += wet * (sea.color[2] * (1 - ice) + sea.iceColor[2] * bright - blue);
        water[k] = wet * (1 - ice);
        land = 1 - wet;
      }
    }
    if (dug) {
      // Craters end where the sea begins.
      for (let c = 0; c < 3; c += 1) crater[c] = dug[place * 4 + c]! * land * seen;
      const fresh = 1 + dug[place * 4 + 3]! * land;
      red *= fresh;
      green *= fresh;
      blue *= fresh;
    }
    const thrown = rays ? 0.8 * rays(d) * land : 0;
    if (thrown > 0) {
      red += thrown * (Math.min(red * 1.3 + 0.1, 0.72) - red);
      green += thrown * (Math.min(green * 1.3 + 0.1, 0.72) - green);
      blue += thrown * (Math.min(blue * 1.3 + 0.1, 0.72) - blue);
    }
    colors[at] = red;
    colors[at + 1] = green;
    colors[at + 2] = blue;
    const lean = steep * seen * land;
    face(normals, at, eye, d, riseX(net.height) * lean, riseY(net.height) * lean, crater);
    if (hot) heat[k] = blend(net.heat) * seen * land;
    if (smog) smog[k] = blend(net.smog) * seen;
    if (clouds) {
      const tall = CLOUD_RELIEF / step;
      clouds.cover[k] = coverOf(cloud.coverage, blend(net.cloud));
      clouds.bright[k] = blend(net.bright);
      face(clouds.normals, at, eye, d, riseX(net.cloud) * tall, riseY(net.cloud) * tall, LEVEL);
    }
  }
  return { places, directions, normals, colors, water, heat, clouds, smog };
}
