/**
 * A picture of a whole planet, a few dozen pixels wide.
 *
 * What does not change with the hour is worked out once: the ground, the clouds, and the air. Each
 * hour then only has to light it. The picture depends on nothing but the planet and the hour.
 */

import { clamp, lerp, smoothstep } from '../../core/math.ts';
import type { PlanetParameters } from '../../core/planet/parameters.ts';
import { exposureInSpace, starlightInSpace } from '../../view/exposure.ts';
import type { Look, Rgb } from '../../view/look.ts';
import type { Vector } from '../../view/terrain.ts';
import { GlobeAir, SINES, columnOf, keptIn, viewRowOf, type Glow } from './globe-air.ts';
import { eyeOver, nightSideOf, seenFrom, type Eye, type Side } from './globe-eye.ts';
import { groundUnder, lookingAtGround, type Ground } from './globe-ground.ts';
import { Tone } from './globe-tone.ts';

/** Room between the planet and the border of its picture, in pixels. */
const MARGIN = 0.75;
/** Light of the stars, as in the large picture, and how strong it is on the night side. */
const NIGHT_BLUE: Rgb = [0.27, 0.48, 1.05];
const NIGHT = 0.045;
/** Around a planet without a star, the eye opens until it sees something. */
const DARK_NIGHT = 0.3;
/** Ground at least so bright needs no help to be seen at night. */
const PALE = 0.35;
/** Share of the night's light that air turns toward the eye. */
const NIGHT_IN_AIR = 0.42;
/** At night the eye loses most color, and sees all clouds alike. */
const COLOR_LOST = 0.72;
const CLOUD_AT_NIGHT = 0.6;
/** Share of the star's light that a cloud still lets through to the ground. */
const THROUGH_CLOUD = 0.25;
/** Light that a cloud sends back: from the side that faces the star, from everywhere, from the sky. */
const CLOUD_FACING = 0.52;
const CLOUD_ALL = 0.32;
const CLOUD_SKY = 0.6;
/** Cloud lets light in and scatters it on, so on a deck what turns away from the star still glows. */
const DECK_GLOW = 0.17;
/** Mean square slope of the waves, and how strongly they mirror the star. */
const WAVES = 0.006;
const GLINT = 0.32;
/** Molten rock in a picture that is already exposed. */
const EMBER: Rgb = [1.5, 0.26, 0.035];
/** How much of its color light takes on where smog lies thickest. */
const SMOG_TINT = 0.5;

/** Pixels beside the disc, and those that its edge cuts. */
interface Rim {
  places: Int32Array;
  /** Share of the pixel that the ground covers. */
  solid: Float32Array;
  /** Where the sight line passes the planet: which way from the middle, and in which row of the air. */
  right: Float32Array;
  up: Float32Array;
  rows: Float32Array;
  /** How much of the air is drawn. It fades out toward the border of the picture. */
  strength: Float32Array;
}

/** What each pixel of the ground does to light on its way to the eye, whatever the hour. */
interface Layers {
  /** Row of the air above the pixel. */
  rows: Float32Array;
  /** Share of the light that ground, clouds, and night send to the eye, in three channels. */
  ground: Float32Array;
  clouds: Float32Array | null;
  night: Float32Array;
  /** What smog does to the light that comes out of it. */
  smog: Float32Array | null;
}

export class GlobePicture {
  /** Red, green, blue, and how much of the background is hidden, from 0 to 255, row by row. */
  readonly data: Uint8ClampedArray<ArrayBuffer>;
  readonly pixels: number;

  private readonly look: Look;
  private readonly eye: Eye;
  readonly ground: Ground;
  private readonly layers: Layers;
  readonly air: GlobeAir;
  private readonly tone: Tone;
  private readonly rim: Rim;
  /** Light of the star, as strong as the eye sees it, and what of it arrives by its height. */
  private readonly starlight: Rgb;
  private readonly arriving: Record<'sun' | 'sky' | 'sunOnClouds' | 'skyOnClouds', Float32Array>;

  constructor(
    look: Look,
    parameters: PlanetParameters,
    { site, cloudTurn }: Side,
    pixels: number,
    eye = eyeOver(site, parameters),
    known?: Pick<GlobePicture, 'air' | 'ground'>,
  ) {
    this.look = look;
    this.eye = eye;
    this.pixels = pixels;
    this.data = new Uint8ClampedArray(pixels * pixels * 4);
    this.air = known?.air ?? new GlobeAir(look);
    const radius = radiusIn(pixels, this.air);
    this.ground = known?.ground ?? groundUnder(look, parameters, cloudTurn, eye, pixels, radius);
    this.layers = layersOf(look, this.ground, this.air, eye);
    this.rim = rimAround(this.air, pixels, radius);
    this.tone = new Tone(look);
    const exposure = exposureInSpace(look, parameters.tidallyLocked);
    const [red, green, blue] = starlightInSpace(look);
    this.starlight = [red * exposure, green * exposure, blue * exposure];
    const { starlight, air } = this;
    const lit = (table: Float32Array): Float32Array =>
      table.map((share, at) => share * starlight[at % 3]!);
    this.arriving = {
      sun: lit(air.direct),
      sky: lit(air.sky),
      sunOnClouds: lit(air.directOnClouds),
      skyOnClouds: lit(air.skyOnClouds),
    };
  }

  /** Works out a picture in pieces, for a page that has others to draw meanwhile. */
  static *making(
    look: Look,
    parameters: PlanetParameters,
    side: Side,
    pixels: number,
  ): Generator<void, GlobePicture> {
    const eye = eyeOver(side.site, parameters);
    const air = new GlobeAir(look);
    yield;
    const radius = radiusIn(pixels, air);
    const ground = yield* lookingAtGround(look, parameters, side.cloudTurn, eye, pixels, radius);
    yield;
    return new GlobePicture(look, parameters, side, pixels, eye, { air, ground });
  }

  /** Draws the planet with its star in a direction, given along the planet's own axes, or none. */
  light(star: Vector | null): void {
    if (star) this.lightByDay(star);
    else this.lightByNight(nightSideOf(this.eye));
    this.lightRim(seenFrom(this.eye, star ?? nightSideOf(this.eye)), star !== null);
  }

  private lightByDay(star: Vector): void {
    const { ground, layers, air, tone, look, starlight } = this;
    const { places, directions, normals, water, heat, clouds } = ground;
    const { rows, smog, night } = layers;
    const [sx, sy, sz] = star;
    const phase = seenFrom(this.eye, star)[2];
    const { sun, sky, sunOnClouds, skyOnClouds } = this.arriving;
    const glow = air.glowOf(air.overGround, phase, starlight);
    const glowOverClouds = clouds ? air.glowOf(air.overClouds, phase, starlight) : glow;
    const deck = look.cloudWorld ? DECK_GLOW : 0;
    // The sea mirrors the star where it faces the middle between the star and the eye.
    const { toward } = this.eye;
    const length = Math.sqrt(2 + 2 * phase) || 1;
    const hx = (sx + toward[0]) / length;
    const hy = (sy + toward[1]) / length;
    const hz = (sz + toward[2]) / length;
    const mirrored = (GLINT * (0.02 + 0.98 * Math.pow(1 - length / 2, 5))) / (8 * Math.PI * WAVES);
    const color: [number, number, number] = [0, 0, 0];
    for (let k = 0; k < places.length; k += 1) {
      const at = k * 3;
      const dx = directions[at]!;
      const dy = directions[at + 1]!;
      const dz = directions[at + 2]!;
      const sine = dx * sx + dy * sy + dz * sz;
      const column = columnOf(sine);
      const low = Math.min(column | 0, SINES - 2);
      const w = column - low;
      const cover = clouds ? clouds.cover[k]! : 0;
      let facing = normals[at]! * sx + normals[at + 1]! * sy + normals[at + 2]! * sz;
      if (deck > 0) facing = Math.max(facing, 0) + deck * Math.max(facing + sine, 0);
      const lit = facing > 0 ? facing * (1 - (1 - THROUGH_CLOUD) * cover) : 0;
      let glint = 0;
      if (water[k]! > 0 && sine > 0) {
        const c = dx * hx + dy * hy + dz * hz;
        if (c > 0.9)
          glint = water[k]! * (1 - cover) * mirrored * Math.exp((1 - 1 / (c * c)) / (2 * WAVES));
      }
      for (let c = 0; c < 3; c += 1) {
        const from = low * 3 + c;
        const straight = sun[from]! + (sun[from + 3]! - sun[from]!) * w;
        const around = sky[from]! + (sky[from + 3]! - sky[from]!) * w;
        color[c] =
          layers.ground[at + c]! * (straight * lit + around) + straight * glint + night[at + c]!;
      }
      let clear = 1;
      if (cover > 0) {
        clear = 1 - cover;
        const { normals: tops } = clouds!;
        const top = tops[at]! * sx + tops[at + 1]! * sy + tops[at + 2]! * sz;
        // Light goes around in a cloud, so its top stays bright until the star is low.
        const litTop = CLOUD_FACING * Math.max(top, 0) + CLOUD_ALL * smoothstep(0, 0.4, sine);
        for (let c = 0; c < 3; c += 1) {
          const from = low * 3 + c;
          const straight = sunOnClouds[from]! + (sunOnClouds[from + 3]! - sunOnClouds[from]!) * w;
          const around = skyOnClouds[from]! + (skyOnClouds[from + 3]! - skyOnClouds[from]!) * w;
          color[c]! += layers.clouds![at + c]! * (straight * litTop + CLOUD_SKY * around);
        }
        addGlow(color, glowOverClouds, rows[k]!, low, w, cover);
      }
      if (clear > 0) addGlow(color, glow, rows[k]!, low, w, clear);
      if (smog) for (let c = 0; c < 3; c += 1) color[c]! *= smog[at + c]!;
      if (heat[k]! > 0) {
        // By day, nobody would see it glow.
        const ember = heat[k]! * (1 - cover) * smoothstep(0.2, -0.12, sine);
        for (let c = 0; c < 3; c += 1) color[c]! += EMBER[c]! * ember;
      }
      tone.develop(color[0], color[1], color[2]);
      this.put(places[k]! * 4, 1, 1);
    }
  }

  /** Lights a planet that has no star: one side of its sky is a little brighter than the other. */
  private lightByNight([sx, sy, sz]: Vector): void {
    const { ground, layers, tone } = this;
    const { places, normals, heat } = ground;
    const { night } = layers;
    for (let k = 0; k < places.length; k += 1) {
      const at = k * 3;
      const facing = normals[at]! * sx + normals[at + 1]! * sy + normals[at + 2]! * sz;
      const light = darkness(facing);
      const ember = heat[k]!;
      tone.develop(
        night[at]! * light + EMBER[0] * ember,
        night[at + 1]! * light + EMBER[1] * ember,
        night[at + 2]! * light + EMBER[2] * ember,
      );
      this.put(places[k]! * 4, 1, 1);
    }
  }

  /** Lights the air beside the planet, and mixes it with the pixels that the edge cuts. */
  private lightRim([starX, starY, phase]: Vector, isDay: boolean): void {
    const { rim, air, tone } = this;
    const glow = air.glowOf(air.beside, phase, this.starlight);
    const color: [number, number, number] = [0, 0, 0];
    for (let k = 0; k < rim.places.length; k += 1) {
      const sine = rim.right[k]! * starX + rim.up[k]! * starY;
      const column = columnOf(sine);
      const low = Math.min(column | 0, SINES - 2);
      const nightly = NIGHT_IN_AIR * (isDay ? NIGHT : DARK_NIGHT * darkness(sine));
      let hidden = 0;
      for (let c = 0; c < 3; c += 1) {
        const lost = 1 - keptIn(air.beside, rim.rows[k]!, c);
        hidden += lost / 3;
        color[c] = NIGHT_BLUE[c]! * nightly * lost;
      }
      addGlow(color, glow, rim.rows[k]!, low, column - low, 1);
      const strength = rim.strength[k]!;
      tone.develop(color[0] * strength, color[1] * strength, color[2] * strength);
      const bright = Math.max(tone.red, tone.green, tone.blue) / 255;
      this.put(rim.places[k]! * 4, 1 - rim.solid[k]!, Math.max(bright, hidden * strength));
    }
  }

  /**
   * Writes the color that was just developed into a share of a pixel. `hides` says how much of the
   * background it covers. Light that hides little is added to what lies behind.
   */
  private put(place: number, share: number, hides: number): void {
    const { data, tone } = this;
    const before = (1 - share) * (share < 1 ? 1 : 0);
    const cover = before + share * hides;
    if (cover <= 0) {
      data[place + 3] = 0;
      return;
    }
    data[place] = (data[place]! * before + tone.red * share) / cover;
    data[place + 1] = (data[place + 1]! * before + tone.green * share) / cover;
    data[place + 2] = (data[place + 2]! * before + tone.blue * share) / cover;
    data[place + 3] = 255 * cover;
  }
}

/** Radius of the solid disc in a picture, in pixels. The air around it needs some room. */
function radiusIn(pixels: number, air: GlobeAir): number {
  return (pixels / 2 - MARGIN) / (1 + air.rim);
}

/** Light on ground that faces the brighter side of a sky without any star nearby. */
function darkness(facing: number): number {
  return facing > 0 ? 0.07 + 0.93 * facing * Math.sqrt(facing) : 0.07;
}

/** Adds the light of the air, read between two rows and two columns. */
function addGlow(
  color: [number, number, number],
  glow: Glow,
  row: number,
  column: number,
  w: number,
  share: number,
): void {
  const low = Math.min(row | 0, glow.length / (SINES * 3) - 2);
  const v = row - low;
  const near = (low * SINES + column) * 3;
  const far = near + SINES * 3;
  for (let c = 0; c < 3; c += 1) {
    const first = glow[near + c]! + (glow[near + 3 + c]! - glow[near + c]!) * w;
    const second = glow[far + c]! + (glow[far + 3 + c]! - glow[far + c]!) * w;
    color[c]! += (first + (second - first) * v) * share;
  }
}

function layersOf(look: Look, ground: Ground, air: GlobeAir, eye: Eye): Layers {
  const { directions, colors, clouds, smog } = ground;
  const count = ground.places.length;
  const { toward } = eye;
  const rows = new Float32Array(count);
  const layers: Layers = {
    rows,
    ground: new Float32Array(count * 3),
    clouds: clouds ? new Float32Array(count * 3) : null,
    night: new Float32Array(count * 3),
    smog: smog ? new Float32Array(count * 3) : null,
  };
  const { plain } = look.ground;
  // An eye that has only dark ground before it opens further.
  const opened = clamp((3 * PALE) / (plain[0] + plain[1] + plain[2]), 1, 2.5);
  const nightly = (look.star ? NIGHT : DARK_NIGHT) * opened;
  for (let k = 0; k < count; k += 1) {
    const at = k * 3;
    const climb =
      directions[at]! * toward[0] +
      directions[at + 1]! * toward[1] +
      directions[at + 2]! * toward[2];
    const row = viewRowOf(climb);
    rows[k] = row;
    const cover = clouds ? clouds.cover[k]! : 0;
    const gray = 0.25 * colors[at]! + 0.5 * colors[at + 1]! + 0.25 * colors[at + 2]!;
    for (let c = 0; c < 3; c += 1) {
      const own = colors[at + c]!;
      const kept = keptIn(air.overGround, row, c);
      layers.ground[at + c] = ((1 - cover) * own * kept) / Math.PI;
      const dim = lerp(lerp(own, gray, COLOR_LOST), CLOUD_AT_NIGHT, cover);
      layers.night[at + c] = NIGHT_BLUE[c]! * nightly * (dim * kept + (1 - kept) * NIGHT_IN_AIR);
      if (clouds)
        layers.clouds![at + c] =
          (cover * clouds.bright[k]! * look.cloud.color[c]! * keptIn(air.overClouds, row, c)) /
          Math.PI;
      if (smog) layers.smog![at + c] = Math.pow(look.haze.albedo[c]!, SMOG_TINT * smog[k]!);
    }
  }
  return layers;
}

function rimAround(air: GlobeAir, pixels: number, radius: number): Rim {
  const places: number[] = [];
  const solid: number[] = [];
  const right: number[] = [];
  const up: number[] = [];
  const rows: number[] = [];
  const strength: number[] = [];
  const middle = pixels / 2;
  const reach = radius * (1 + air.rim) + 0.5;
  for (let row = 0; row < pixels; row += 1)
    for (let column = 0; column < pixels; column += 1) {
      const x = column + 0.5 - middle;
      const y = middle - row - 0.5;
      const away = Math.sqrt(x * x + y * y);
      if (away <= radius - 0.5 || away >= reach) continue;
      const distance = Math.max(away / radius, 1);
      places.push(row * pixels + column);
      solid.push(clamp(radius - away + 0.5, 0, 1));
      right.push(x / away);
      up.push(y / away);
      rows.push(air.rimRowOf(distance));
      strength.push(air.isSeen ? 1 - smoothstep(0.55, 1.05, (distance - 1) / air.rim) : 0);
    }
  return {
    places: new Int32Array(places),
    solid: new Float32Array(solid),
    right: new Float32Array(right),
    up: new Float32Array(up),
    rows: new Float32Array(rows),
    strength: new Float32Array(strength),
  };
}
