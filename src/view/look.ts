/**
 * Turns a planet into everything the picture needs, and nothing else decides it.
 *
 * Every function here is continuous in the parameters: moving a slider a
 * little changes the picture a little. Sizes are those of the picture, which
 * shows a small planet; colors are linear, and light is relative to the Sun
 * seen from Earth.
 */

import { clamp, exp, lerp, power, smoothstep } from '../core/math.ts';
import { deriveFooting, type Footing } from '../core/planet/footing.ts';
import type { Planet } from '../core/planet/parameters.ts';
import { isAllIce } from '../core/planet/water.ts';
import { RandomStream } from '../core/random.ts';
import {
  blackBodyColor,
  frostCoverAt,
  frostPressureBar,
  groundKelvinAt,
  type PlanetFacts,
} from '../core/planet/physics.ts';
import { dropletMicrometers } from './cloud-deck.ts';
import { stormReach } from './sea.ts';
import { withSmog } from './smog.ts';

export type Rgb = readonly [number, number, number];

/** A medium that thins out evenly with height. */
export interface Medium {
  scaleHeight: number;
  /** Extinction per meter at the ground. */
  extinction: Rgb;
  /** Share of the lost light that is scattered instead of absorbed. */
  albedo: Rgb;
  /** How strongly it scatters forward, from 0 to 1. */
  forward: Rgb;
}

/** The same amount of a medium in a layer of another height. */
export const pressed = (medium: Medium, share: number): Medium => ({
  ...medium,
  scaleHeight: medium.scaleHeight * share,
  extinction: scale(medium.extinction, 1 / share),
});

/**
 * What hangs right over the ground, no higher than a house: sand or snow in the wind, fog over
 * wet soil, crystals of ice in cold air. Low light shines through it from far away.
 */
export interface LowHaze {
  /** Extinction per meter at the ground. 0 without air. */
  extinction: number;
  scaleHeight: number;
  color: Rgb;
  /** How strongly it scatters forward, from 0 to 1. */
  forward: number;
  /** Extinction per meter of the mist that hangs over a coast with surf. */
  spray: number;
}

/** A thin sheet of haze high above the rest, as rockets saw it over Titan and Mars. */
export interface HazeShell {
  height: number;
  /** On this many meters it falls to about a third, upward and downward. */
  thickness: number;
  /** Optical depth, straight down. */
  depth: number;
}

export interface CloudLook {
  /** Share of the sky with cloud. */
  coverage: number;
  /**
   * How many small clouds of a fair day drift over the town, from 0 to 1. The map of the clouds
   * promises the town a clear sky, and without these, no shade would ever cross its land.
   */
  fair: number;
  /** Optical depth through a cloud, straight down. */
  opticalDepth: number;
  base: number;
  top: number;
  color: Rgb;
}

export interface GroundLook {
  /** The quiet color of open ground. */
  plain: Rgb;
  /** A second, close tone for large soft patches. */
  patch: Rgb;
  /** Bands of rock from bottom to top, repeated. */
  strata: readonly Rgb[];
  /** Grains that the wind keeps moving, and so keeps clean of dust. */
  sand: Rgb;
  /** How far such grains differ from the ground around them, from 0 to 1. */
  sandShare: number;
  /** How much of what stands in the open lies under dust that has come down on it, from 0 to 1. */
  coat: number;
  /** Frost or snow at the settlement: 0 is bare, 1 covers everything flat. */
  frost: number;
  frostColor: Rgb;
  /** How lively the volcanoes are, from 0 to 1. Above 0, molten rock shows on them. */
  lava: number;
  /** Cracks between plates of ice, stained by what comes up through them. */
  seamColor: Rgb;
}

/** Which shapes the ground takes. Each runs from 0 to 1, and several can mix. */
export interface Landforms {
  /** Stepped walls of layered rock, laid down by water and wind and cut open later. */
  mesas: number;
  /** Ridges and dark seams where a shell of ice cracked. */
  plates: number;
  /** Mountain ranges, pushed up from below and cut by weather. */
  ranges: number;
  /** Rims of old basins and steps of faults, which need no air: tall, round, and under dust. */
  massifs: number;
  /** Broad volcanoes with a sunken top. */
  volcanoes: number;
  /** How rough the planet is as a whole: 0 is a plain, and from `ROUGH_FROM` on it is 1. */
  rugged: number;
  /** Width of walls, basins, and ranges, where 1 is usual. */
  span: number;
}

/** Small features of open ground, between 10 and 300 meters. Each runs from 0 to 1. */
export interface GrainLook {
  /** Streaks of dust or snow behind the wind. */
  streaks: number;
  /** Small craters, where no air stops small stones. */
  pits: number;
  /** Cracks in the shape of a net, where frozen ground shrinks in the cold. */
  nets: number;
}

/**
 * Snow and sea ice from one end of the planet's axis to the other.
 *
 * On a tidally locked planet the axis points at the star instead, so the last
 * entry is the place where it stands overhead.
 */
export interface ClimateLook {
  /** Share of flat ground under frost or snow, from 0 to 1. */
  snow: readonly number[];
  /** Share of the sea that is frozen over, from 0 to 1. */
  ice: readonly number[];
}

export interface SeaLook {
  kind: 'none' | 'water' | 'methane';
  /** Share of the planet below the sea. */
  coverage: number;
  color: Rgb;
  iceColor: Rgb;
  /** How high the worst storm climbs an open beach, in meters above the still water. */
  stormReach: number;
}

/** Height above the storms at which people feel safe, in meters: tides, surges, and doubt (invented). */
const DOUBT_METERS = 2.5;
/** Nobody has seen the worst storm yet, so people count on more than the worst that they expect. */
const CAUTION = 1.4;
/** Height to which wind pushes slabs of ice up a shore, in meters (invented). */
const ICE_PUSH_METERS = 2.2;

/** How high above the still water a sea reaches at its worst, in meters: waves, or ice. */
export function highestReach(
  { sea, climate }: Pick<Look, 'sea' | 'climate'>,
  along: number,
): number {
  return lerp(sea.stormReach, ICE_PUSH_METERS, climateAt(climate.ice, along));
}

/** Height above the sea at which people build, in meters. The number along lies between the poles. */
export function safeHeight(look: Pick<Look, 'sea' | 'climate'>, along: number): number {
  if (look.sea.kind === 'none') return -Infinity;
  return DOUBT_METERS + CAUTION * highestReach(look, along);
}

export interface StarLook {
  color: Rgb;
  /** Light at the top of the air, where 1 is sunlight at Earth. */
  irradiance: number;
  /** Half of its apparent size, in radians. Drawn larger than it is. */
  angularRadius: number;
}

export interface Look {
  /** Identifies the terrain, so that editing the air leaves the hills alone. */
  key: string;
  /** Radius of the planet in the picture, in meters. */
  radius: number;
  /** True where the visible surface is the top of a cloud deck. */
  cloudWorld: boolean;
  /** True where a sea covers all the land, and the town floats on it. */
  landless: boolean;
  /** Height of the settlement above that surface, for floating settlements. */
  floatHeight: number;
  /** Radius of the droplets on top of that deck, in micrometers, or 0. */
  droplets: number;
  /** Belts of cloud from pole to pole. A fast spin splits the winds into more of them. */
  belts: { count: number; contrast: number };
  gas: Medium;
  haze: Medium;
  /** Height of the same haze for an eye in space, as a share of its height near the ground. */
  hazeInSpace: number;
  low: LowHaze;
  shells: readonly HazeShell[];
  /** Share of the sky under thin ice clouds, far above the others. */
  veil: number;
  /** Scale height of the real air, in kilometers. The picture's air is far shallower. */
  scaleHeightKilometers: number;
  /** Radius of the real planet, in kilometers. That of the picture is far smaller. */
  radiusKilometers: number;
  /** Share of the light that meets smog on its way to the ground, from 0 to 1. */
  smog: number;
  /** What the dust of a storm adds to the haze for each unit of its optical depth, per meter. */
  storm: Rgb;
  /**
   * Fog that a great storm whips up, as extinction per meter at the ground. 0 where storms carry dust.
   * Over seas and wet land a storm is made of clouds, and what flies below them is drops. Rain washes
   * the air, so one sees far below its cloud and between two showers. Snow is whirled up again.
   */
  stormFog: number;
  cloud: CloudLook;
  ground: GroundLook;
  climate: ClimateLook;
  sea: SeaLook;
  star: StarLook | null;
  /** Height of the tallest rock steps, in meters. */
  relief: number;
  landforms: Landforms;
  grain: GrainLook;
  pattern: Pattern;
  /** Air pressure at the ground. Without air, no wind draws ripples. */
  surfaceBar: number;
  /** 0 has no craters, 1 is covered with them. */
  craters: number;
  /** Width of the smallest crater, in meters: what makes smaller ones burns up in the air. */
  smallestCrater: number;
  /** In meters per second squared. Under strong gravity, large craters cave in and end up flat. */
  gravity: number;
  /** 0 has no dunes, 1 has them wherever the ground is open. */
  dunes: number;
  /** 0 to 1: how far sand has gathered into dunes as large as hills, in long rows over wide plains. */
  longDunes: number;
  /** 0 to 1: how much darker their sand is than the plain between them. */
  duneShade: number;
  /** Height at which the air no longer shows. */
  airTop: number;
}

const EARTH_RADIUS_KM = 6371;

function mix(a: Rgb, b: Rgb, amount: number): Rgb {
  return [lerp(a[0], b[0], amount), lerp(a[1], b[1], amount), lerp(a[2], b[2], amount)];
}

function scale(a: Rgb, factor: number): Rgb {
  return [a[0] * factor, a[1] * factor, a[2] * factor];
}

function blendWeighted(parts: readonly (readonly [Rgb, number])[]): Rgb {
  let sum = 0;
  const out: [number, number, number] = [0, 0, 0];
  for (const [color, weight] of parts) {
    sum += weight;
    for (let i = 0; i < 3; i += 1) out[i]! += color[i]! * weight;
  }
  return sum > 0 ? [out[0] / sum, out[1] / sum, out[2] / sum] : [0.4, 0.4, 0.4];
}

const RUST: Rgb = [0.53, 0.235, 0.11];
const SAND: Rgb = [0.6, 0.44, 0.27];
const BASALT: Rgb = [0.235, 0.215, 0.205];
/**
 * Sand of ground basalt with a trace of rust, as in the dunes of Mars. It is 2.3 times darker than
 * the dust there.
 */
const BASALT_SAND: Rgb = [0.175, 0.115, 0.08];
/** Bright rock with little iron, as in the highlands of the Moon. */
const PALE_ROCK: Rgb = [0.47, 0.445, 0.415];
/** Rock rich in iron that never rusted. */
const DARK_ROCK: Rgb = [0.15, 0.138, 0.135];
/** Olivine and its dust, on dry worlds with some air. */
const OLIVE: Rgb = [0.245, 0.262, 0.166];
const LOAM: Rgb = [0.34, 0.285, 0.215];
const RED_CLAY: Rgb = [0.44, 0.2, 0.115];
const BLACK_SAND: Rgb = [0.13, 0.125, 0.135];
const LIME: Rgb = [0.56, 0.515, 0.43];
const GRAY_GREEN: Rgb = [0.225, 0.25, 0.205];
const TAR: Rgb = [0.36, 0.215, 0.1];
const SULFUR: Rgb = [0.68, 0.565, 0.25];
const LAVA: Rgb = [0.062, 0.057, 0.06];
const ICE_ROCK: Rgb = [0.4, 0.43, 0.47];
const SNOW: Rgb = [0.78, 0.82, 0.87];

/**
 * How people set out their homes.
 *
 * - `lanes`: curved lanes with doors on both sides, at the foot of a wall of rock.
 * - `ring`: the same lanes closed around a square, on open plains without shelter.
 * - `strand`: rows that follow the water's edge.
 * - `rows`: straight rows that turn their backs to a strong wind.
 * - `yards`: small horseshoes around a shared yard, where warmth is precious.
 * - `street`: wall to wall under one long bank of soil, where no air stops the rays.
 */
export type Pattern = 'lanes' | 'ring' | 'strand' | 'rows' | 'yards' | 'street';

/** Wind pressure, in pascals, from which people build in the lee of each other. */
const PUSHING_WIND = 4;

/** Lets the land around the settlement change the pattern that the climate asks for. */
export function fitPattern(pattern: Pattern, against: 'shore' | 'wall' | 'nothing'): Pattern {
  if (against === 'shore') return pattern === 'yards' || pattern === 'street' ? pattern : 'strand';
  return against === 'nothing' && pattern === 'lanes' ? 'ring' : pattern;
}

function choosePattern(planet: Planet, facts: PlanetFacts): Pattern {
  const { pressureBar, temperatureKelvin, airDensity } = facts.site;
  if (pressureBar < 0.001) return 'street';
  if (temperatureKelvin < 195) return 'yards';
  const wind = planet.parameters.windMetersPerSecond;
  return 0.5 * airDensity * wind * wind > PUSHING_WIND ? 'rows' : 'lanes';
}

/**
 * Optical depth overhead as the picture shows it. Beyond about one, a sky is pale all over, and more
 * of it hardly changes that. But the air of the picture is a tenth as high as real air, so a level
 * look crosses ten times too much of it, and a town 200 m away would drown in 20 bar or in heavy
 * dust. In nature one sees for kilometers there.
 */
function skyDepth(real: number, { clear, most }: { clear: number; most: number }): number {
  return real <= clear ? real : most - (most - clear) * exp((clear - real) / (most - clear));
}
/** Titan, with the densest clear air of the presets, has 1.15 in green. */
const GAS_SHOWN = { clear: 1.2, most: 2.2 };
/** The dustiest calm air among them has 0.6. */
const HAZE_SHOWN = { clear: 0.8, most: 1.7 };

export function createLook(planet: Planet, facts: PlanetFacts): Look {
  const parameters = planet.parameters;
  const kelvin = facts.surfaceKelvin;
  const bar = facts.surfacePressureBar;
  const floating = facts.site.kind === 'floating';
  const dry = 1 - smoothstep(0.05, 0.5, parameters.waterCoverage);

  // The picture planet is small, but a larger world still looks larger.
  const radius = clamp(
    46_000 * Math.sqrt(facts.radiusKilometers / EARTH_RADIUS_KM),
    26_000,
    60_000,
  );
  // Thin air makes a thin rim. How much light it takes on the way down stays the same.
  const dense = lerp(
    0.5,
    1,
    smoothstep(-2.3, 0, Math.log10(Math.max(facts.site.pressureBar, 1e-6))),
  );
  const gasHeight = clamp(560 + 29 * facts.scaleHeightKilometers, 600, 1_500) * dense;

  // Gas scatters blue light most. Its optical depth is the planet's own, as far as a sky can show it.
  const overhead = facts.rayleighOpticalDepth[1];
  const gas: Medium = {
    scaleHeight: gasHeight,
    extinction: scale(
      facts.rayleighOpticalDepth,
      (floating ? 1 : skyDepth(overhead, GAS_SHOWN) / Math.max(overhead, 1e-9)) / gasHeight,
    ),
    albedo: [1, 1, 1],
    forward: [0, 0, 0],
  };

  const climate = climateLook(planet, facts);
  const site = Math.cos((parameters.siteAngleDegrees * Math.PI) / 180);
  const landforms = landformsOf(planet, facts);
  const ground = groundLook(
    planet,
    facts,
    landforms,
    dry,
    climateAt(climate.snow, parameters.tidallyLocked ? site : Math.sqrt(1 - site * site)),
  );

  // What hangs in the air: dust of the ground, sea mist, or acid haze. Smog comes on top.
  const acid = smoothstep(2, 20, bar) * facts.air.co2 * smoothstep(330, 480, kelvin);
  const mist = (1 - dry) * smoothstep(150, 262, kelvin);
  const rime = smoothstep(140, 60, kelvin);
  const dust = Math.max(0, 1 - acid - mist - rime);
  const peak = Math.max(...ground.plain);
  // Only rust is strong enough to color a whole sky. Dust of gray or pale ground stays gray.
  const rusty = smoothstep(1.6, 3.2, ground.plain[0] / Math.max(ground.plain[2], 1e-3));
  const dustColor = mix([1, 1, 1], scale(ground.plain, 1 / peak), 0.05 + 0.23 * rusty);
  const hazeColor = blendWeighted([
    [scale(dustColor, 0.975), dust + 0.001],
    [[0.992, 0.993, 0.996], mist],
    [[0.999, 0.985, 0.9], acid],
    [[0.985, 0.99, 0.998], rime],
  ]);
  const hazeForward = blendWeighted([
    [[0.62, 0.68, 0.77], dust + 0.001],
    [[0.74, 0.74, 0.75], mist],
    [[0.7, 0.72, 0.74], acid],
    [[0.66, 0.67, 0.69], rime],
  ]);
  const hazeSlope = blendWeighted([
    [[0.97, 1, 1.03], dust + 0.001],
    [[1, 1, 1], mist],
    [[1, 1, 1.02], acid],
    [[0.94, 1, 1.08], rime],
  ]);
  // Dust is mixed through all of the air, whose real height hardly depends on its pressure. Only the rim
  // that one sees from space was made thinner above. Dust that followed it down would lie so shallow
  // that a level look crosses nothing else, and a wall of rock 2.5 km away would drown in it. From
  // space it still does, see `hazeInSpace`. Where there is nearly no air, nothing hangs in it.
  const mixed = lerp(1, 1 / dense, smoothstep(0.0005, 0.004, facts.site.pressureBar));
  const hazeHeight =
    gasHeight *
    blendWeighted([
      [[0.95 * mixed, 0, 0], dust + 0.001],
      [[0.6, 0, 0], mist],
      [[1, 0, 0], acid],
      [[0.6, 0, 0], rime],
    ])[0];
  // Level sight lines cross far more haze here than on a real planet for the same depth
  // overhead, because the picture's air is so shallow. A share of it is left out for that.
  const shown = floating ? 0.45 : 0.62;
  const hazeDepth = skyDepth(facts.hazeOpticalDepth, HAZE_SHOWN) * shown;
  const haze = withSmog(
    {
      scaleHeight: hazeHeight,
      extinction: scale(hazeSlope, hazeDepth / hazeHeight),
      albedo: hazeColor,
      forward: hazeForward,
    },
    facts,
    gasHeight,
  );

  const coverage = floating ? 0 : clamp(1 - exp(-facts.cloudOpticalDepth * 0.42), 0, 1);
  const cloudColor = blendWeighted([
    [[0.985, 0.988, 0.995], 1],
    [[0.98, 0.93, 0.78], acid * 4],
  ]);
  const cloudBase = gasHeight * 1.05;
  const cloud: CloudLook = {
    coverage,
    // Under a star that never moves, the town was given a clear view of it for good.
    fair: parameters.tidallyLocked
      ? 0
      : smoothstep(0.08, 0.45, coverage) * (1 - smoothstep(0.75, 0.95, coverage)),
    // From a depth of about 16 on, a cloud looks the same, and only its edges get harder.
    opticalDepth: coverage > 0 ? Math.min(16, facts.cloudOpticalDepth) / coverage : 0,
    base: cloudBase,
    top:
      cloudBase +
      gasHeight *
        (0.35 + 0.35 * smoothstep(1, 12, facts.cloudOpticalDepth)) *
        (1 + 0.7 * smoothstep(0.4, 0.8, coverage)),
    color: cloudColor,
  };

  const footing = deriveFooting(parameters, facts);
  const hasSea =
    !floating &&
    !isAllIce(facts.water, parameters.waterCoverage) &&
    parameters.waterCoverage > 0.12 &&
    kelvin < 390 &&
    (kelvin <= 268 || bar > 0.01);

  // Where it rains methane, it gathers in the basins that water ice would fill elsewhere.
  const methane = !floating && parameters.waterCoverage > 0.12 && methaneRuns(facts);

  const sand = floating ? 0 : dry * longDunesOf(footing, facts.site.pressureBar);
  // Half a dune is only a bump, so there are rows or there are none.
  const longDunes = sand < 0.15 ? 0 : sand;

  const relief =
    lerp(PLAIN_RELIEF, 190 + 330 * Math.sqrt(parameters.reliefKilometers / 30), landforms.rugged) *
    // Strong gravity keeps rock low.
    clamp(power(9.8 / facts.gravity, 0.2), 0.7, 1.35);

  const unburied = unburiedBy(facts.heatFromBelow);

  return {
    key: planet.id,
    radius,
    cloudWorld: floating,
    landless: facts.landless,
    floatHeight: floating ? 900 : 0,
    droplets: floating ? dropletMicrometers(facts) : 0,
    belts: {
      count: clamp(2.2 * power(240 / Math.max(parameters.rotationHours, 5), 0.42), 1.2, 9),
      contrast: 0.45 + 0.55 * smoothstep(1000, 30, parameters.rotationHours),
    },
    gas: floating ? thinForFloating(gas, facts) : gas,
    haze,
    hazeInSpace: lerp(1, 1 / mixed, dust / Math.max(dust + mist + acid + rime, 1e-3)),
    low: { ...lowHaze(footing, facts, ground, dustColor), spray: hasSea ? sprayOver(facts) : 0 },
    // Sunlight breaks up gas high above the haze, where it gathers in sheets. Thick smog has more.
    shells:
      floating || bar < 1e-3
        ? []
        : hazeShells(
            gasHeight,
            haze.scaleHeight,
            1 - exp(-facts.site.smogAbove),
            haze.extinction[1] * haze.scaleHeight,
          ),
    // Clouds that tower high spread out into ice where they stop.
    veil: floating
      ? 0
      : 0.62 *
        smoothstep(0.25, 0.7, coverage) *
        smoothstep(330, 290, kelvin) *
        smoothstep(0.02, 0.3, bar),
    scaleHeightKilometers: facts.scaleHeightKilometers,
    radiusKilometers: facts.radiusKilometers,
    smog: 1 - exp(-facts.site.smogAbove),
    storm: scale(hazeSlope, shown / haze.scaleHeight),
    // `isDusty` in the colony's environment draws the same line.
    stormFog:
      floating || parameters.waterCoverage < 0.3
        ? 0
        : footing.liquid
          ? STORM_FOG.rains
          : STORM_FOG.snows,
    cloud,
    ground: floating ? cloudDeckGround(cloudColor, facts) : ground,
    climate: methane ? { ...climate, ice: climate.ice.map(() => 0) } : climate,
    sea: {
      kind: methane ? 'methane' : hasSea ? 'water' : 'none',
      coverage: methane
        ? Math.min(parameters.waterCoverage, MOST_METHANE)
        : hasSea
          ? parameters.waterCoverage
          : 0,
      color: methane ? METHANE_SEA : seaColor(facts, ground.plain),
      iceColor: mix([0.3, 0.43, 0.53], ground.frostColor, 0.25),
      stormReach: stormReach({ kind: methane ? 'methane' : hasSea ? 'water' : 'none' }, facts),
    },
    star: starLook(planet, facts),
    relief: floating ? 420 : relief,
    landforms,
    grain: {
      streaks: smoothstep(0.0005, 0.006, bar) * smoothstep(0.5, 6, parameters.windMetersPerSecond),
      pits: smoothstep(0.012, 0.0008, bar) * unburied,
      nets:
        smoothstep(262, 215, kelvin) *
        smoothstep(0.08, 0.5, Math.max(parameters.groundIceShare, parameters.waterCoverage)),
    },
    craters: floating
      ? 0
      : clamp(exp(-facts.columnGrams / 120) * (1 - 0.6 * (1 - dry)), 0, 1) * unburied,
    smallestCrater: 0.1 * facts.columnGrams,
    gravity: facts.gravity,
    dunes: floating
      ? 0
      : dry * smoothstep(0.001, 0.01, bar) * smoothstep(1, 7, parameters.windMetersPerSecond),
    longDunes,
    // Grains that smog has rained down are dark. On Titan, brighter ice lies between the rows. How
    // much darker is invented.
    duneShade: longDunes * lerp(0.1, 0.5, smoothstep(0.003, 0.02, facts.air.ch4)),
    pattern: choosePattern(planet, facts),
    surfaceBar: bar,
    airTop: Math.max(gasHeight * 7, haze.scaleHeight * 4),
  };
}

/**
 * Dunes a hundred meters high take air that lifts loose grains and is dense enough to carry many of
 * them. Low weight helps, so on Titan a wind below 1 m/s does it. In the thin air of Mars, a dune of
 * that size would need far longer than the ground around the town stays as it is. All limits are invented.
 */
function longDunesOf({ windReach, loose, snow }: Footing, bar: number): number {
  const lifted = smoothstep(0.25, 0.45, windReach) * smoothstep(0.2, 0.5, loose);
  return lifted * smoothstep(0.02, 0.4, bar) * (1 - snow);
}

/**
 * Mist that surf beats out of an open sea, as extinction per meter at the ground. It fills the
 * lowest tens of meters, so the feet of far hills grow pale and their tops stay clear.
 */
function sprayOver({ site }: PlanetFacts): number {
  const open = smoothstep(262, 278, site.temperatureKelvin);
  return 0.0005 * open * smoothstep(0.05, 0.6, site.pressureBar);
}

function lowHaze(
  footing: Footing,
  facts: PlanetFacts,
  ground: GroundLook,
  dust: Rgb,
): Omit<LowHaze, 'spray'> {
  const { pressureBar, temperatureKelvin, smogAbove } = facts.site;
  const { wet, snow, loose, windReach } = footing;
  const air = smoothstep(0.002, 0.3, pressureBar);
  const blown = smoothstep(0.6, 2.6, windReach) * loose * (1 - wet);
  const crystals = snow * smoothstep(272, 240, temperatureKelvin);
  // Smog is thickest where it sinks, so the far end of a town already fades into its light.
  const sunk = 1 - exp(-smogAbove);
  return {
    extinction: air * (0.0008 + 0.005 * blown + 0.0034 * wet + 0.0026 * crystals + 0.0052 * sunk),
    scaleHeight: 1.7 + 2.6 * wet + 1.6 * crystals,
    color: mix(
      mix(dust, scale(ground.plain, 1.7), 0.5 * blown),
      [0.98, 0.985, 0.99],
      Math.max(wet, snow) * 0.8,
    ),
    forward: lerp(0.72, 0.8, crystals),
  };
}

function hazeShells(gas: number, haze: number, smog: number, depth: number): HazeShell[] {
  const thick = 0.25 + 3.4 * smog;
  return [
    {
      height: Math.max(gas * 3.1, haze * 1.95),
      thickness: gas * 0.8,
      depth: 0.05 * thick * smoothstep(0, 0.4, depth),
    },
    {
      height: Math.max(gas * 4.3, haze * 2.35),
      thickness: gas * 0.8,
      depth: 0.024 * thick * smoothstep(0, 0.4, depth),
    },
  ];
}

/**
 * Kilometers of relief below which a planet begins to turn into a plain, and the least that the dial
 * knows. Of real worlds with solid ground, hardly one is smoother than the first (Titan, Europa).
 */
const ROUGH_FROM = 1.5;
const LEAST_RELIEF = 0.2;
/** What is left of `Look.relief` on a plain, in meters. */
const PLAIN_RELIEF = 60;

/**
 * Share of its craters that a surface still shows. Io gives off about 2.5 W/m2 and has not one known
 * crater, because lava buries each faster than the next one comes. Where the burying begins is a guess.
 */
function unburiedBy(heatFromBelow: number): number {
  return 1 - 0.97 * smoothstep(0.3, 1.5, heatFromBelow);
}

/** Decides from heat, water, and air which shapes the ground takes. */
function landformsOf(planet: Planet, facts: PlanetFacts): Landforms {
  const { parameters } = planet;
  const bar = facts.surfacePressureBar;
  const heat = facts.heatFromBelow;
  const shell = isAllIce(facts.water, parameters.waterCoverage)
    ? 1
    : smoothstep(195, 120, facts.surfaceKelvin) *
      smoothstep(0.15, 0.6, Math.max(parameters.waterCoverage, parameters.groundIceShare));
  const weather = smoothstep(0.0008, 0.005, bar);
  const rugged = smoothstep(
    Math.log(LEAST_RELIEF),
    Math.log(ROUGH_FROM),
    Math.log(Math.max(parameters.reliefKilometers, 1e-3)),
  );
  const ranges = smoothstep(0.05, 0.2, heat) * (1 - shell) * smoothstep(0.004, 0.2, bar) * rugged;
  // Water lays down rock in layers. Wind alone does it too, though less.
  const layers = lerp(0.4, 1, waterPast(planet));
  return {
    mesas: weather * layers * (1 - 0.45 * shell) * (1 - 0.7 * ranges) * rugged,
    plates: shell * lerp(0.4, 1, smoothstep(0.02, 0.2, heat)),
    ranges,
    // Impacts and faults raise mountains everywhere. Weather turns them into the other kinds.
    massifs: (1 - weather) * (1 - 0.6 * shell) * rugged,
    rugged,
    volcanoes: smoothstep(0.08, 0.6, heat) * (1 - 0.8 * shell),
    // Weak gravity lets the same rock stand farther apart and higher.
    span: clamp(power(6 / facts.gravity, 0.45), 0.65, 1.5),
  };
}

/** How much water the ground has seen, as far as today's planet tells. */
function waterPast(planet: Planet): number {
  const { waterCoverage, groundIceShare } = planet.parameters;
  return smoothstep(0.004, 0.06, waterCoverage + groundIceShare * 0.15);
}

/** The gas above a floating settlement: only the share of the column that is overhead. */
function thinForFloating(gas: Medium, facts: PlanetFacts): Medium {
  const share = clamp(facts.site.pressureBar / Math.max(facts.surfacePressureBar, 1e-6), 0, 1);
  // The deck hides everything below it, so the column starts there, at about twice the pressure.
  return { ...gas, extinction: scale(gas.extinction, share * 1.8) };
}

/** See `Look.stormFog`. Where nothing liquid falls, one sees for a kilometer or two (estimates). */
const STORM_FOG = { rains: 0.00008, snows: 0.0013 };
/** Clouds take their color from what condenses in them and from what sunlight makes above them. */
function cloudDeckGround(cloudColor: Rgb, facts: PlanetFacts): GroundLook {
  const kelvin = facts.site.temperatureKelvin;
  const { air } = facts;
  // Hydrogen worlds with methane: ammonia is white, and what rises from below is tan and brown.
  const tan = smoothstep(0.2, 0.7, air.h2) * smoothstep(330, 200, kelvin);
  // Methane swallows red light, so cold decks under much of it turn pale blue-green.
  const teal = smoothstep(0.01, 0.06, air.ch4) * smoothstep(0.2, 0.7, air.h2 + air.n2);
  // Sulfuric acid is colorless, but sulfur from below stains it yellow.
  const sulfur = air.co2 * smoothstep(5, 40, facts.surfacePressureBar);
  const warm = blendWeighted([
    [mix(cloudColor, [0.82, 0.84, 0.88], 0.6), 0.5],
    [[0.72, 0.5, 0.31], tan * 1.4],
    [[0.46, 0.66, 0.68], teal * 1.4],
    [[0.87, 0.7, 0.42], sulfur],
  ]);
  return {
    plain: scale(mix(cloudColor, warm, 0.12), 0.86),
    patch: scale(warm, 0.68),
    strata: [cloudColor, warm],
    sand: warm,
    sandShare: 0,
    coat: 0,
    frost: 0,
    lava: 0,
    frostColor: SNOW,
    seamColor: warm,
  };
}

const CLIMATE_STEPS = 128;

/** Reads a climate band. `along` runs from -1 to 1 on the planet's axis. */
export function climateAt(band: readonly number[], along: number): number {
  const at = clamp((along * 0.5 + 0.5) * (band.length - 1), 0, band.length - 1);
  const low = Math.floor(at);
  return lerp(band[low]!, band[Math.min(low + 1, band.length - 1)]!, at - low);
}

/** Snow lies where it is cold enough for the planet's own water or air to freeze. */
function climateLook(planet: Planet, facts: PlanetFacts): ClimateLook {
  const { parameters } = planet;
  const bar = facts.surfacePressureBar;
  const wet = smoothstep(0.1, 0.5, parameters.waterCoverage) * 0.85;
  // Water leaves warm ground and settles in the coldest places, as at the poles of Mars.
  const moving =
    clamp(parameters.waterCoverage * 8 + parameters.groundIceShare * 1.6, 0, 1) *
    smoothstep(0.0003, 0.004, bar);
  const snow: number[] = [];
  const ice: number[] = [];
  for (let i = 0; i < CLIMATE_STEPS; i += 1) {
    const along = (i / (CLIMATE_STEPS - 1)) * 2 - 1;
    const height = parameters.tidallyLocked ? along : Math.sqrt(1 - along * along);
    const kelvin = groundKelvinAt(parameters, facts, height);
    const cold = smoothstep(268, 240, kelvin);
    const trap =
      smoothstep(0.915, 0.845, kelvin / facts.surfaceKelvin) * smoothstep(262, 230, kelvin);
    let air = frostCoverAt(facts, kelvin);
    for (const gas of ['co2', 'n2', 'ch4'] as const) {
      const partial = facts.air[gas] * bar;
      const settles = smoothstep(0.75, 1.5, partial / frostPressureBar(gas, kelvin));
      air = Math.max(air, settles * smoothstep(0.0002, 0.004, partial));
    }
    snow.push(clamp(Math.max(cold * wet, trap * moving, air), 0, 1));
    ice.push(bar > 0.006 ? smoothstep(271, 262, kelvin) : 1);
  }
  return { snow, ice };
}

/**
 * Soil of mild worlds with water. Warm rain leaves red clay behind, iron-rich crust breaks down
 * to black sand and iron-poor crust to pale lime, and without oxygen, iron stays gray-green, as
 * it did on the early Earth.
 */
function wetSoil(planet: Planet, facts: PlanetFacts): Rgb {
  const kelvin = facts.site.temperatureKelvin;
  const iron = planet.parameters.ironShare;
  const oxygen = smoothstep(0.01, 0.12, facts.air.o2);
  let soil = mix(LOAM, GRAY_GREEN, 0.85 * (1 - oxygen));
  soil = mix(soil, LIME, 0.85 * smoothstep(0.3, 0.2, iron));
  soil = mix(soil, RED_CLAY, smoothstep(287, 306, kelvin) * (0.35 + 0.65 * oxygen));
  return mix(soil, BLACK_SAND, 0.9 * smoothstep(0.33, 0.44, iron));
}

/**
 * Whether methane can lie open on the ground: above its melting point at 90.7 K, and with enough of
 * it in the air that a sea does not dry up. The pressure of its vapor follows Clausius and
 * Clapeyron from the boiling point, 111.7 K at 1.013 bar, with 8.2 kJ/mol (textbook values).
 */
function methaneRuns({ surfaceKelvin, surfacePressureBar, air }: PlanetFacts): boolean {
  if (surfaceKelvin < 90.7 || surfaceKelvin > 125) return false;
  const saturated = 1.013 * exp(986 * (1 / 111.7 - 1 / surfaceKelvin));
  return air.ch4 * surfacePressureBar > 0.4 * saturated;
}

/**
 * Largest share of a planet under methane. Starlight takes it apart within millions of years, so
 * there is never enough of it to drown all land, and a town always finds a shore (invented).
 */
const MOST_METHANE = 0.75;

/** Methane itself is clear. Titan's seas look black, stained by what the smog drops into them. */
const METHANE_SEA: Rgb = [0.02, 0.013, 0.006];

/** Water is blue where it is deep and clear, and green or dull where it carries life or rust. */
function seaColor(facts: PlanetFacts, soil: Rgb): Rgb {
  const warm = smoothstep(280, 312, facts.surfaceKelvin);
  // Of the light that enters deep water, only a few hundredths come back (Morel 1988, from memory).
  const clear = mix([0.003, 0.016, 0.04], [0.003, 0.019, 0.027], warm);
  return mix(clear, scale(soil, 0.12), 0.16);
}

/** Number of layers that a wall of rock repeats. */
const LAYERS = 8;

/**
 * What the walls are made of, bottom to top. Each kind of layer records something that happened
 * here, and its share follows from how likely that was.
 */
function bedsOf(
  planet: Planet,
  facts: PlanetFacts,
  { bedrock, rust, dry }: { bedrock: Rgb; rust: number; dry: number },
): [Rgb, number][] {
  const { groundIceShare, waterCoverage } = planet.parameters;
  const { heatFromBelow } = facts;
  const water = waterPast(planet);
  const oxygen = smoothstep(0.01, 0.12, facts.air.o2);
  const rusted = Math.max(rust, oxygen);
  const cold = smoothstep(235, 175, facts.surfaceKelvin);
  return [
    [scale(bedrock, 0.85), 0.6],
    [scale(LAVA, 1.4), 0.35 + 2.4 * Math.min(1, heatFromBelow)],
    [[0.46, 0.37, 0.26], 0.9 * water], // Ash and sulfate that settled in lakes.
    [[0.5, 0.485, 0.45], 0.45 * water * dry], // Salt of a sea that dried out.
    [[0.4, 0.135, 0.07], 1.5 * rusted], // Sand that rusted.
    [[0.21, 0.26, 0.255], 0.9 * water * (1 - rusted)], // Clay that never met oxygen.
    // Buried ice, or nothing but ice.
    [[0.38, 0.46, 0.53], isAllIce(facts.water, waterCoverage) ? 12 : 1.5 * cold * groundIceShare],
    [SULFUR, 1.2 * smoothstep(0.5, 1.8, heatFromBelow)],
  ];
}

function groundLook(
  planet: Planet,
  facts: PlanetFacts,
  landforms: Landforms,
  dry: number,
  frost: number,
): GroundLook {
  const kelvin = facts.surfaceKelvin;
  const bar = facts.surfacePressureBar;
  const { ironShare } = planet.parameters;
  const { heatFromBelow } = facts;
  // Iron rusts where there was water or oxygen and some air, and shows where it is dry.
  // What froze out was air when the rust came, and the rust has stayed.
  const airy = smoothstep(0.0005, 0.004, bar + facts.frostBar) * smoothstep(420, 330, kelvin);
  const past = clamp(facts.air.co2 * 0.8 * waterPast(planet) + facts.air.o2 * 3, 0, 1);
  const rust = past * dry * airy;
  const olive = dry * airy * (1 - past) * 0.9;
  const sand = (0.25 + dry) * smoothstep(0.03, 1.5, bar) * smoothstep(170, 260, kelvin);
  const bedrock = mix(PALE_ROCK, DARK_ROCK, smoothstep(0.17, 0.42, ironShare));
  const basalt = 0.3 + smoothstep(0.004, 0.0005, bar) + smoothstep(330, 480, kelvin);
  const loam = (1 - dry) * smoothstep(250, 275, kelvin) * 1.4;
  const tar = smoothstep(0.005, 0.05, facts.air.ch4) * 1.6;
  const sulfur = smoothstep(0.5, 1.8, heatFromBelow) * 1.5;
  const isSheet = isAllIce(facts.water, planet.parameters.waterCoverage);
  const { waterCoverage, waterShare } = planet.parameters;
  // Cold ground is ice only where the planet has water for it. What lies buried does not show.
  const watery = Math.max(waterCoverage, smoothstep(0.0005, 0.05, waterShare));
  const ice = isSheet ? 3 : smoothstep(190, 70, kelvin) * smoothstep(0.05, 0.3, watery) * 1.6;
  const materials: [Rgb, number][] = [
    [RUST, rust * 2],
    [SAND, sand * 0.8],
    [bedrock, basalt * 0.45],
    [OLIVE, olive],
    [wetSoil(planet, facts), loam],
    [TAR, tar],
    [SULFUR, sulfur],
    [ICE_ROCK, ice],
  ];
  // One material rules the plains and another shows in the bare regions. An even mix of
  // everything would give every world the same beige.
  const ruling = materials.map(([color, share]): [Rgb, number] => [color, share ** 2]);
  const plain = blendWeighted(ruling);
  const strongest = Math.max(...materials.map(([, share]) => share));
  const second = blendWeighted(
    ruling.filter(([, share]) => share < strongest * strongest).concat([[bedrock, 0.05]]),
  );
  const rock = mix(scale(plain, 0.82), BASALT, 0.18);
  // Dust rich in iron comes from basalt. Where water stayed frozen, the grains that are too heavy to
  // fly have kept its dark color. Warm water would have turned them into clay and left pale quartz.
  // On the coldest worlds, the crust is ice and not basalt.
  const sandShare =
    clamp(rust + olive, 0, 1) * smoothstep(272, 245, kelvin) * smoothstep(120, 180, kelvin);
  // Old frozen gas turns faintly pink under radiation, as on Pluto.
  const aged = smoothstep(90, 40, kelvin);
  // Without fresh snow or air above it, ice gathers dust and darkens, as on Ganymede.
  const dirt = 0.62 * smoothstep(0.02, 0.0005, bar);
  // Broken rock without layers has one color; layered rock shows its bands.
  const banded = clamp(0.3 + landforms.mesas, 0, 1);
  const lava = smoothstep(0.7, 1.8, heatFromBelow) * (1 - landforms.plates);
  const beds = bedsOf(planet, facts, { bedrock, rust, dry });
  const layers = new RandomStream(planet.id, 'layers');
  const bed = (): Rgb => {
    const [color] = beds[layers.weighted(beds.map(([, share]) => share))]!;
    // Rubble and dust from above lie on every ledge.
    return mix(color, plain, 0.22);
  };
  return {
    plain,
    // Another kind of ground shows in the basins: old lava, or whatever lies below the soil.
    patch: mix(
      mix(mix(bed(), scale(second, 0.8), 0.55), plain, 0.18 + 0.72 * frost),
      LAVA,
      // Without air nothing has covered the old lava in the basins, as in the seas of the Moon.
      Math.max(lava * 0.94, 0.42 * smoothstep(0.0005, 0.00001, bar)),
    ),
    strata: Array.from({ length: LAYERS }, () => mix(rock, bed(), banded)),
    sand: BASALT_SAND,
    sandShare,
    // The rust in it is as fine as smoke and clings to everything, as the rovers on Mars show.
    coat: 0.72 * rust * (1 - frost),
    frost,
    lava,
    seamColor: mix(scale(plain, 0.5), [0.32, 0.2, 0.13], 0.55),
    frostColor: mix(mix(SNOW, [0.8, 0.74, 0.69], aged * 0.45), scale(plain, 1.5), dirt),
  };
}

function starLook(planet: Planet, facts: PlanetFacts): StarLook | null {
  if (!facts.star) return null;
  const color = blackBodyColor(facts.star.temperatureKelvin);
  return {
    // Eyes get used to colored light, though not completely.
    color: [power(color[0], 0.52), power(color[1], 0.52), power(color[2], 0.52)],
    irradiance: facts.insolationEarth,
    angularRadius: clamp(
      ((facts.star.radiusSolar * 0.00465) / planet.parameters.orbitAu) * 1.7,
      0.007,
      0.07,
    ),
  };
}
