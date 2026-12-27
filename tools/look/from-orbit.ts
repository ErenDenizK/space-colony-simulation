/**
 * What a planet looks like from orbit, worked out without a graphics card: the light that open sea,
 * land, snow, and clouds send straight up, and the colors that the screen shows for it.
 *
 * It follows `AIR_FRAGMENT` and the programs of the ground, with the mean in place of every pattern.
 * So it knows no glint, no shade of a cloud on the land, no relief, and no foam. Whoever changes the
 * light there has to change it here too. `tools/pixels.ts` tells whether both still agree.
 */

import { clamp, lerp, smoothstep } from '../../src/core/math.ts';
import { deriveFooting } from '../../src/core/planet/footing.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { settle } from '../../src/core/planet/neighbors.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { derivePlanet, lightThrough } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { shareOut, type Sample } from '../../src/view/afar.ts';
import { buildAirTables, lightAtSite, LOWEST_SINE, type AirTable } from '../../src/view/air.ts';
import { BEAM, cloudDepthAt, cloudGrowth, litShare, TATTERED } from '../../src/view/clouds.ts';
import { develop, fromOrbit } from '../../src/view/develop.ts';
import {
  exposureInSpace,
  openedFor,
  openSeaShare,
  starlightInSpace,
} from '../../src/view/exposure.ts';
import { createLook, type Look, type Rgb } from '../../src/view/look.ts';

/** Places within a cloud, from 0 at its edge to 1 in the thickest one, evenly spread. */
export const CLOUD_PLACES = [0.2, 0.6, 0.9] as const;

/** What one kind of surface sends to the eye. */
export interface Seen {
  /** Light after the exposure and before the curve. 1 is about white. */
  light: Rgb;
  /** Red, green, and blue on the screen, from 0 to 255. */
  codes: Rgb;
}

export interface FromOrbit {
  /** Height of the star as a sine where the eye looks. */
  sine: number;
  exposure: number;
  /**
   * Open water. This and the others are null where there is too little to be seen. A closed deck of
   * clouds is `land`, as in `Look`.
   */
  sea: Seen | null;
  /** The same for the sheet on a frozen sea. */
  ice: Seen | null;
  land: Seen | null;
  snow: Seen | null;
  /** One for each of `CLOUD_PLACES`, or null where no cloud can be told from what lies below it. */
  clouds: readonly Seen[] | null;
  /** The thickest of them on a side that faces the star. */
  cloudSide: Seen | null;
  /** Share of the planet that each kind covers, seen from above. Clouds hide what lies below. */
  shares: { sea: number; ice: number; land: number; clouds: number };
}

/** Steps through the air. The light changes smoothly, so more of them change nothing. */
const STEPS = 64;
/** Covers up to this have no map. See `buildCloudMap`. */
const LEAST_COVER = 0.012;
/** Share of the sea from which on a world has no land that anybody could see from orbit. */
const ONLY_SEA = 0.995;
/** Share of the planet from which on open water or ice is large enough to be seen. */
const LEAST_WATER = 0.02;
/** A side of a cloud that faces the star. */
const SIDE = 0.8;
/** Share of the ground under snow from which on snow counts as a surface of its own. */
const LEAST_SNOW = 0.3;
/** Clouds that let more than this by at their thickest are only a veil. */
const LEAST_KEPT = 0.6;
/** Share of the light that still water mirrors straight up. */
const MIRRORED = 0.021;
/** Mean of the small lumps that eat into the border of a cloud. */
const DETAIL = 0.5;
/** Share of the layer that clouds fill, for which `Stage.breathe` spreads their depth. */
const LAYER_FILLED = 0.62;

/**
 * Land for which no mesh is built: places from the crests to the hollows, and slopes as they are spread
 * on the usual world. The steepest are rock.
 */
const PLACES: readonly Sample[] = Array.from({ length: 60 }, (_, i) => ({
  low: ((i * 7) % 60) / 59,
  level: Math.cos(Math.atan(-0.065 * Math.log(1 - (i + 0.5) / 60))),
  wall: 0,
  weight: 1,
  thawed: 1,
}));

const each = (value: (channel: 0 | 1 | 2) => number): Rgb => [value(0), value(1), value(2)];
const mix = (a: Rgb, b: Rgb, share: number): Rgb => each((c) => lerp(a[c], b[c], share));

/** Brightness in linear light, as the eye weighs the colors. */
export const luminance = (c: Rgb): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

/** Light of a color on the screen, from 0 to 1: the way back from `encode`. */
export function linearOf(codes: Rgb): Rgb {
  return each((c) => {
    const value = codes[c] / 255;
    return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
  });
}

/** Reads a table between its cells, as the card does. */
function read({ width, height, data }: AirTable, u: number, v: number): Rgb {
  const x = Math.min(Math.max(u, 0), 1) * (width - 1);
  const y = Math.min(Math.max(v, 0), 1) * (height - 1);
  const [left, low] = [Math.min(Math.floor(x), width - 2), Math.min(Math.floor(y), height - 2)];
  const at = (row: number, column: number, c: number): number =>
    data[(row * width + column) * 4 + c]!;
  return each((c) =>
    lerp(
      lerp(at(low, left, c), at(low, left + 1, c), x - left),
      lerp(at(low + 1, left, c), at(low + 1, left + 1, c), x - left),
      y - low,
    ),
  );
}

function lobe(g: number, cosine: number): number {
  return (1 - g * g) / (4 * Math.PI * Math.pow(1 + g * g - 2 * g * cosine, 1.5));
}

type Tables = ReturnType<typeof buildAirTables>;

/** Light that a surface or a cloud sends up, and what it lets by from below. */
interface Layer {
  height: number;
  light: Rgb;
  kept: number;
}

/** The air of a world under a star at one height, and all that is lit in it. */
class Column {
  private readonly look: Look;
  private readonly tables: Tables;
  private readonly sine: number;
  private readonly star: Rgb;
  /** How wet the open ground is, from 0 to 1. */
  private readonly wet: number;
  /** How the clouds grow from edge to core. */
  private readonly growth: number;

  constructor(planet: Planet, look: Look, tables: Tables, sine: number) {
    this.look = look;
    this.sine = sine;
    this.tables = tables;
    this.star = starlightInSpace(look);
    this.growth = cloudGrowth(look.cloud);
    this.wet = deriveFooting(planet.parameters, derivePlanet(planet.parameters)).wet;
  }

  private get column(): number {
    return (this.sine - LOWEST_SINE) / (1 - LOWEST_SINE);
  }

  /** Share of the starlight that reaches a height. */
  private direct(height: number): Rgb {
    return lightAtSite(this.look, this.tables, height, this.sine).direct;
  }

  /** Light of the whole sky on level ground, per unit of starlight. */
  private sky(height: number): Rgb {
    return read(this.tables.sky, this.column, Math.sqrt(height / (this.look.airTop * 0.6)));
  }

  /** What dull ground sends up. The clouds around it take a part of its sky and give their own light. */
  ground(color: Rgb, ofStar = 1): Rgb {
    const { cloud } = this.look;
    const { sine } = this;
    const direct = this.direct(0);
    const above = this.direct(cloud.top);
    const clear = this.sky(0);
    const overcast = cloud.coverage * (1 - Math.exp(-0.35 * cloud.opticalDepth));
    const sky = each((c) => lerp(clear[c], (above[c] * sine + clear[c]) * 0.45 * 1.65, overcast));
    const lean = Math.hypot(0.55 + sine, Math.sqrt(1 - sine * sine));
    const toward = 0.5 + (0.5 * (0.55 + sine)) / lean;
    const dome = lerp(1, 1.25 * toward * toward, 0.75 * overcast);
    return each(
      (c) => (color[c] * this.star[c] * (direct[c] * sine * ofStar + sky[c] * dome)) / Math.PI,
    );
  }

  /** Open ground. See `landAfar`, `seenAfar`, and `answered`. */
  land(): Rgb {
    const { color } = shareOut(this.look, PLACES);
    const back = this.sine;
    const dust = (0.86 + 0.5 * back ** 5 + 0.75 * back ** 60) / 1.026;
    const grains = (1 + 0.3 * back + 0.12 * back ** 12) / 1.217;
    return this.ground(color, lerp(dust, grains, this.wet));
  }

  snow(): Rgb {
    const { frostColor } = this.look.ground;
    const { sine } = this;
    const lit = this.ground(frostColor);
    const direct = this.direct(0);
    const wrap = Math.max((sine + 0.55) / 1.55 - sine, 0);
    const tint: Rgb = [0.5, 0.78, 1];
    return each(
      (c) => lit[c] + (frostColor[c] * tint[c] * this.star[c] * direct[c] * wrap * 0.42) / Math.PI,
    );
  }

  /** The sheet on a frozen sea, without its snow and its cracks. See `iceLook`. */
  ice(): Rgb {
    const { ground, sea, grain } = this.look;
    // Where hardly any air protects it, dust as gray as the land lies on it.
    const gray = ground.plain[0] * 0.3 + ground.plain[1] * 0.5 + ground.plain[2] * 0.2;
    const dust = mix(ground.plain, [gray, gray, gray], 0.4);
    return this.ground(each((c) => 0.9 * lerp(sea.iceColor[c], dust[c], 0.86 * grain.pits)));
  }

  /** Deep, open water beside the glint of the star. */
  sea(): Rgb {
    const body = this.ground(this.look.sea.color);
    const sky = this.ground([1, 1, 1], 0);
    return each((c) => lerp(body[c], sky[c], MIRRORED));
  }

  /**
   * A cloud with borders at its place on the map, as `marchCloud` lights it far above. `facing` is how
   * steeply it rises away from the star. See `litShare`.
   */
  cloud(place: number, facing = 0): Layer {
    const { cloud } = this.look;
    const { sine } = this;
    const border = (place * cloud.coverage + 0.06) / 0.46;
    const over = smoothstep(0.4, 0.8, cloud.coverage);
    const rank = 1 - cloud.coverage * (1 - place);
    const low = 0.3 + 0.7 * smoothstep(0, 1, border);
    const high = 0.22 + 0.78 * smoothstep((1 - cloud.coverage) * 0.8, 1, rank);
    const tall = lerp(low, high, over);
    const base = 0.08 * over;
    /** How far a height within the layer lies inside of the cloud, and its share of the full density. */
    const insideAt = (h: number): number => {
      const sides = [border, (h - base) / 0.16, (tall - h) / (tall * lerp(0.55, 0.3, over))];
      const least = Math.min(...sides.map((side) => 0.5 + (side - 0.5) * 1.45));
      return clamp((least * 1.2 - (1 - DETAIL) * 0.42 - 0.02) / 0.73, 0, 1);
    };
    const density = (h: number): number => smoothstep(0, 1, insideAt(h));
    const slopes = lerp(1, 0.66 + 0.42 * smoothstep(0.2, 0.95, tall), over);
    const falls = litShare(sine, facing);
    const layer = cloud.top - cloud.base;
    const steps = 40;
    const light: [number, number, number] = [0, 0, 0];
    let kept = 1;
    let at = 0;
    for (let i = 0; i < steps; i += 1) {
      const h = 1 - (i + 0.5) / steps;
      const inside = insideAt(h);
      const deep = cloudDepthAt(Math.min(lerp(place, inside, TATTERED), 1.6 * inside), this.growth);
      const stays = Math.exp((-density(h) * BEAM * deep) / (LAYER_FILLED * steps));
      if (stays >= 1) continue;
      let shade = 0;
      for (const k of [1, 2, 3]) {
        const up = h + 0.28 * k * sine;
        if (up <= 1) shade += density(up);
      }
      shade *= (cloud.opticalDepth / LAYER_FILLED) * 0.28;
      const height = cloud.base + h * layer;
      const direct = this.direct(height);
      const sky = this.sky(height);
      const hides = Math.max(1 - Math.exp(-BEAM * deep), 1e-4);
      const ofStar =
        falls *
        (1 - lightThrough(0, deep, falls)) *
        slopes *
        (0.65 + 0.35 * Math.exp(-0.35 * shade)) *
        1.1;
      const ofSky = 1 - lightThrough(0, deep, 0.6);
      for (const c of [0, 1, 2] as const) {
        const sent = (direct[c] * ofStar + sky[c] * ofSky) / (Math.PI * hides);
        light[c] += cloud.color[c] * this.star[c] * sent * (1 - stays) * kept;
      }
      at += height * kept * (1 - stays);
      kept *= stays;
    }
    return { height: kept < 1 ? at / (1 - kept) : cloud.base, light, kept };
  }

  /**
   * The light that leaves the air straight up, with one cloud on the way or none. `bright` is how
   * much of the surface below is not open sea. See `scatteredAt`.
   */
  through(ground: Rgb, cloud: Layer | null, bright: number): Rgb {
    const { gas, haze, airTop } = this.look;
    const { sine, star } = this;
    const cosine = -sine;
    const gasPhase = (3 / (16 * Math.PI)) * (1 + cosine * cosine);
    // Thick smog gives light that stays long in it more of its color.
    const smoggy = smoothstep(1, 3, haze.extinction[1] * haze.scaleHeight);
    const filtered = each((c) => Math.pow(haze.albedo[c], smoggy * 0.45));
    const light: [number, number, number] = [0, 0, 0];
    const kept: [number, number, number] = [1, 1, 1];
    const dt = airTop / STEPS;
    let passed = cloud === null;
    for (let i = 0; i < STEPS; i += 1) {
      const height = airTop - (i + 0.5) * dt;
      if (!passed && height <= cloud!.height) {
        for (const c of [0, 1, 2] as const) {
          light[c] += kept[c] * cloud!.light[c];
          kept[c] *= cloud!.kept;
        }
        passed = true;
      }
      const direct = this.direct(height);
      const up = Math.sqrt(height / airTop);
      const many = mix(
        read(this.tables.scatterOverDark, this.column, up),
        read(this.tables.scatter, this.column, up),
        bright,
      );
      const thin = Math.exp(-height / gas.scaleHeight);
      const low = Math.exp(-height / haze.scaleHeight);
      for (const c of [0, 1, 2] as const) {
        const ofGas = gas.extinction[c] * thin;
        const lost = Math.max(ofGas + haze.extinction[c] * low, 1e-9);
        const dust = haze.extinction[c] * low * haze.albedo[c];
        const straight = dust * 0.75 * haze.forward[c];
        const hazePhase = 0.82 * lobe(haze.forward[c], cosine) + 0.18 * lobe(-0.25, cosine);
        const often =
          (many[c] * filtered[c] * (ofGas + dust - straight) * lost) /
          Math.max(lost - straight, 1e-12);
        const source = star[c] * (direct[c] * (ofGas * gasPhase + dust * hazePhase) + often);
        const stays = Math.exp(-lost * dt);
        light[c] += (kept[c] * source * (1 - stays)) / lost;
        kept[c] *= stays;
      }
    }
    return each((c) => light[c] + kept[c] * ground[c]);
  }
}

/** Looks and tables of the air that were worked out before. They do not depend on the star's height. */
const known = new WeakMap<Planet, { look: Look; tables: Tables }>();

function airOf(planet: Planet): { look: Look; tables: Tables } {
  let air = known.get(planet);
  if (!air) {
    const look = createLook(planet, derivePlanet(planet.parameters));
    air = { look, tables: buildAirTables(look) };
    known.set(planet, air);
  }
  return air;
}

/** Colors straight below an eye in orbit, with the star at a height that is given as a sine. */
export function seenFromOrbit(planet: Planet, sine: number): FromOrbit {
  const { look, tables } = airOf(planet);
  const exposure = exposureInSpace(look, planet.parameters.tidallyLocked) * openedFor(sine);
  const development = fromOrbit(look.star?.color ?? null);
  const column = new Column(planet, look, tables, sine);
  const seen = (ground: Rgb, bright: number, cloud: Layer | null = null): Seen => {
    const arrives = column.through(ground, cloud, bright);
    const light = each((c) => arrives[c] * exposure);
    return { light, codes: develop(light, development) };
  };
  const { sea, climate, cloud } = look;
  const hasLand = !look.landless && sea.coverage < ONLY_SEA;
  const land = column.land();
  const open = openSeaShare(look);
  const water = sea.kind === 'none' ? 0 : sea.coverage;
  const wet = water > 0 ? mix(column.ice(), column.sea(), open / water) : land;
  const below = mix(land, wet, water);
  const bright = 1 - open;
  const clouds = CLOUD_PLACES.map((place) => column.cloud(place));
  const areClouds = cloud.coverage > LEAST_COVER && clouds.at(-1)!.kept < LEAST_KEPT;
  return {
    sine,
    exposure,
    sea: open > LEAST_WATER ? seen(column.sea(), 0) : null,
    ice: water - open > LEAST_WATER ? seen(column.ice(), 1) : null,
    land: hasLand ? seen(land, 1) : null,
    snow: hasLand && Math.max(...climate.snow) > LEAST_SNOW ? seen(column.snow(), 1) : null,
    clouds: areClouds ? clouds.map((layer) => seen(below, bright, layer)) : null,
    cloudSide: areClouds ? seen(below, bright, column.cloud(CLOUD_PLACES.at(-1)!, SIDE)) : null,
    shares: {
      sea: open * (1 - cloud.coverage),
      ice: (water - open) * (1 - cloud.coverage),
      land: (1 - water) * (1 - cloud.coverage),
      clouds: cloud.coverage,
    },
  };
}

/** A planet as the lab loads it: the id of a preset, or `r` and a number for an imagined one. */
export function planetNamed(name: string, changes: object = {}): Planet {
  const planet = PRESETS.find(({ id }) => id === name) ?? generatePlanet(Number(name.slice(1)));
  return { ...planet, parameters: settle({ ...planet.parameters, ...changes }) };
}

/** Most light of the sea beside the core of the clouds. In a photograph it is a dark thing. */
export const DARKEST = 0.25;

/**
 * What is wrong with the order of a photograph: the sea is darker than the land, and the land is
 * darker than a thick cloud. Snow may be brighter than any cloud. Where no star shines, all is black.
 */
export function complaintsAbout({ sea, land, clouds }: FromOrbit): string[] {
  if ([sea, land].every((seen) => !seen || Math.max(...seen.light) === 0)) return [];
  const shown = (seen: Seen): number => luminance(linearOf(seen.codes));
  const core = clouds?.at(-1);
  return [
    ...(sea && land && shown(sea) >= shown(land) ? ['land is no brighter than the sea'] : []),
    ...(land && core && shown(land) >= shown(core) ? ['no cloud is brighter than the land'] : []),
    ...(sea && core && shown(sea) >= DARKEST * shown(core) ? ['the sea is pale'] : []),
  ];
}
