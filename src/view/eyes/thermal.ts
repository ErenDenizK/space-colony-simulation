/**
 * How warm each place outside is, as a balance of heat.
 *
 * A thermal camera sees temperature, and `heat.ts` knows how many watts leave a building. In between
 * stands the balance of a point: what comes from inside, from the sky, from the ground, from the air,
 * and from the star is what it gives off again. The shaders solve it for every pixel. This file has
 * the numbers of one place and one hour that they need, and the same balance for the range of the
 * camera.
 *
 * Decision 0050 says what of this is computed, what follows from it, and what is only assumed.
 */

import { clamp } from '../../core/math.ts';
import {
  frostPressureBar,
  GAS_NAMES,
  type GasName,
  type PlanetFacts,
} from '../../core/planet/physics.ts';
import type { Footing } from '../../core/planet/footing.ts';
import { shadeOf } from '../../core/planet/smog.ts';
import type { Outside } from '../warmth.ts';

/** Watts that one square meter radiates at one kelvin, to the fourth power. */
export const STEFAN_BOLTZMANN = 5.67e-8;
/** Share of that which walls, cloth, and ground give off, and glass where one looks at it straight. */
export const EMISSIVITY = 0.95;
/** Dust stops this share of the heat that it stops of visible light (assumed, from Mars). */
const DUST_IN_INFRARED = 0.25;
/** The way of heat through a flat layer of air, averaged over all directions. */
const SLANT = 1.66;
/** Heat that a thick body still gives off some time after its surface turned cold, from the exact answer. */
const PASSES = Math.sqrt(Math.PI) / 2;

const fourth = (kelvin: number): number => kelvin ** 4;

/** What the air of one hour does to the warmth of things. */
export interface AirNow {
  kelvin: number;
  /** Heat that the whole sky sends down, as the fourth power of a temperature. */
  sky: number;
  /** How much of the infrared the air above stops, straight up, as an optical depth. */
  depth: number;
  /** Share of the sky that clouds close, and the fourth power of their temperature. */
  clouds: number;
  cloudKelvin: number;
  /** Watts per square meter and kelvin that the wind takes from walls and from the ground. */
  wallWind: number;
  groundWind: number;
}

/** What is known about the clouds of a place. Heights are in kilometers. */
export interface CloudsAbove {
  coverage: number;
  opticalDepth: number;
  baseKilometers: number;
}

/**
 * The sky that warmth meets. How much heat its gas sends down follows from the same balance that
 * gave the planet its temperature: what the ground gets from star and depth is what gets out.
 */
export function airNow(
  facts: PlanetFacts,
  outside: Outside,
  clouds: CloudsAbove,
  stormDepth = 0,
): AirNow {
  const { site } = facts;
  const { temperatureKelvin: kelvin } = outside;
  const arrives = (facts.starlight * (1 - facts.albedo)) / 4;
  const gas =
    site.kind === 'floating'
      ? 1 - (0.5 * arrives) / STEFAN_BOLTZMANN / fourth(site.temperatureKelvin)
      : 1 -
        (arrives * (1 - shadeOf(facts.smog).swallowedHigh) + facts.heatFromBelow) /
          (STEFAN_BOLTZMANN * fourth(facts.surfaceKelvin));
  const dust = DUST_IN_INFRARED * Math.max(0, site.hazeAbove - site.smogAbove + stormDepth);
  const depth = -Math.log(1 - clamp(gas, 0.02, 0.98)) / SLANT + dust;
  const share = 1 - Math.exp(-SLANT * depth);
  const cloudKelvin = kelvin - Math.min(60, facts.lapseRate * clouds.baseKilometers);
  const closed =
    site.kind === 'floating' ? 0 : clouds.coverage * (1 - Math.exp(-0.5 * clouds.opticalDepth));
  // The same exchange with the wind as in `warmth.ts`. A building breaks it and loses twice as much.
  const groundWind =
    (0.003 * outside.windMetersPerSecond * 3.5 * outside.pressureBar * 1e5) / kelvin;
  return {
    kelvin,
    sky: share * fourth(kelvin) + (1 - share) * closed * fourth(cloudKelvin),
    depth,
    clouds: closed,
    cloudKelvin,
    wallWind: 2 * groundWind,
    groundWind,
  };
}

/** Kelvin of the clear sky, seen at a sine over the horizon through one gray layer of air. */
export function skyKelvin(air: AirNow, sine: number): number {
  return air.kelvin * (1 - Math.exp(-air.depth / Math.hypot(sine, HORIZON))) ** 0.25;
}
/** Even level sight lines leave the air at last, after about thirty times its height. */
export const HORIZON = 0.035;

/** The coldest that anything gets, because the air freezes on it and gives off heat, in kelvin. */
export function frostKelvin(facts: PlanetFacts): number {
  const freezes = (gas: GasName): number => {
    const own = facts.air[gas] * facts.site.pressureBar;
    if (own <= 1e-7) return 0;
    let [low, high] = [5, 400];
    for (let i = 0; i < 30; i += 1) {
      const middle = (low + high) / 2;
      if (frostPressureBar(gas, middle) < own) low = middle;
      else high = middle;
    }
    return low;
  };
  // Only what the air has much of can hold a temperature.
  return Math.max(0, ...GAS_NAMES.filter((gas) => facts.air[gas] > 0.3).map(freezes));
}

/** One point of a surface. */
export interface Point {
  /** Up is 1, a wall is 0, and what faces the ground is -1. */
  up: number;
  /** Share of the view that nothing of its own body hides. */
  open: number;
  /** Watts per square meter from inside and from the star. */
  gets: number;
  /** Watts per square meter and kelvin toward something that keeps its temperature, and that. */
  holds?: number;
  heldKelvin?: number;
}

/**
 * Kelvin of a point. What hides its view is about as warm as the point itself, so folds and the walls
 * under eaves stay warmer without a word about them. The shaders do the same, see `BALANCE`.
 */
export function balanced(
  { up, open, gets, holds = 0, heldKelvin = 0 }: Point,
  air: AirNow,
  groundKelvin: number,
): number {
  const own = EMISSIVITY * STEFAN_BOLTZMANN * Math.max(open, LEAST_OPEN);
  const around = fourth(groundKelvin) + (air.sky - fourth(groundKelvin)) * (0.5 + 0.5 * up);
  const into = own * around + air.wallWind * air.kelvin + holds * heldKelvin + gets;
  const even = air.wallWind + holds;
  let kelvin = Math.max(air.kelvin, 0.8 * (Math.max(gets, 0) / STEFAN_BOLTZMANN) ** 0.25);
  for (let i = 0; i < 3; i += 1)
    kelvin -= (own * fourth(kelvin) + even * kelvin - into) / (4 * own * kelvin ** 3 + even);
  return kelvin;
}
/** In thin air, a deep fold in a warm wall would find no way to get rid of its heat. */
export const LEAST_OPEN = 0.2;

/** Rows and columns of the table of the ground. */
export const GROUND_HOURS = 48;
export const GROUND_KINDS = 10;
/** The first kind of ground follows the star this much faster than loose ground, each other slower. */
export const FASTEST = 0.4;
export const SLOWER = 1.45;
/** Parts of the day that a table is made of: its mean, one wave, two waves, and so on. */
const HARMONICS = 16;
/** Seconds after which the ground in a new shadow is looked at (assumed). */
const IN_SHADE_SECONDS = 7200;
/** Share of the starlight that ground and walls take in. Paint is left out on purpose. */
export const TAKES_IN = 0.75;

type Complex = readonly [number, number];
type Direction = readonly [number, number, number];

/** Watts per kelvin that loose grains conduct over a meter, after Presley and Christensen 1997 (from memory). */
function grainsConduct({ grainMillimeters, wet, frozen }: Footing, bar: number): number {
  const torr = clamp(bar * 750, 1e-3, 100);
  const dry =
    0.0015 * torr ** 0.6 * (grainMillimeters * 1000) ** (-0.11 * Math.log10(torr / 81_000));
  return clamp(dry, 0.003, 0.3) + 1.2 * wet + 2 * frozen ** 2;
}

/**
 * How the ground of a place follows the star through the day.
 *
 * Fine dust cools within an hour, and a boulder still has the warmth of the afternoon at dawn. For a
 * day that repeats, each wave of the light has an exact answer in the ground. The strength of the
 * light is chosen so that loose ground swings by exactly as much as the simulation says.
 */
export class GroundHeat {
  /** Thermal inertia of loose ground, and how often that of solid rock is this. */
  readonly loose: number;
  readonly rock: number;
  /** The same for each meter of the radius of a stone. */
  readonly rockPerMeter: number;
  /** Watts per square meter and kelvin that level ground gives off. */
  readonly passes: number;
  /** Watts per square meter that it takes in from a star overhead. */
  readonly noon: number;
  /** Kelvin over the mean of the day, and for a slope to the east, up, and south. By kind and hour. */
  readonly table: Float32Array;
  private readonly secondsOfDay: number;

  constructor(
    { site }: PlanetFacts,
    footing: Footing,
    groundWind: number,
    noonLight: number,
    starAt: (clock: number) => Direction | null,
  ) {
    const { temperatureKelvin: kelvin, temperatureSwingKelvin: swing } = site;
    const isIce = kelvin < 150;
    // Joules for each kelvin and cubic meter: ice in the cold, grains of rock elsewhere (from memory).
    const holds = isIce ? 5e5 * (kelvin / 94) : 1.05e6 * (kelvin / 220);
    this.loose = Math.sqrt(grainsConduct(footing, site.pressureBar) * holds * (1 + footing.wet));
    const solid = isIce
      ? Math.sqrt((567 / kelvin) * 8.3e5 * (kelvin / 94))
      : Math.sqrt(2 * 2.2e6 * (kelvin / 240) ** 0.6);
    this.rock = Math.max(1, solid / this.loose);
    this.secondsOfDay = site.dayHours * 3600;
    const turns = (2 * Math.PI) / Math.max(this.secondsOfDay, 1);
    this.rockPerMeter = (2.2e6 * Math.sqrt(turns)) / 3 / this.loose;
    this.passes = 4 * EMISSIVITY * STEFAN_BOLTZMANN * kelvin ** 3 + groundWind;
    this.table = new Float32Array(GROUND_HOURS * GROUND_KINDS * 4);

    const still = starAt(0.5);
    if (this.secondsOfDay <= 0 || !still) {
      // A star that never moves warms the slopes that face it, for good.
      this.noon = still ? TAKES_IN * noonLight : 0;
      const each = this.noon / this.passes;
      for (let i = 0; i < this.table.length; i += 4)
        this.table.set([0, ...(still ?? [0, 0, 0]).map((v) => v * each)], i);
      return;
    }
    const drives = [0, 1, 2].map((axis) =>
      wavesOf((clock) => {
        const star = starAt(clock)!;
        return star[1] > 0 ? star[axis]! : 0;
      }),
    );
    const answer = (drive: readonly Complex[], slow: number, clock: number): number =>
      drive.reduce((sum, [re, im], n) => {
        if (n === 0) return sum;
        const g = this.loose * slow * Math.sqrt((n * turns) / 2);
        const [a, b] = [this.passes + g, g];
        const angle = 2 * Math.PI * n * clock;
        const over = a * a + b * b;
        const [x, y] = [(re * a + im * b) / over, (im * a - re * b) / over];
        return sum + x * Math.cos(angle) - y * Math.sin(angle);
      }, 0);
    let [low, high] = [Infinity, -Infinity];
    for (let i = 0; i < 96; i += 1) {
      const value = answer(drives[1]!, 1, i / 96);
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    this.noon = high > low ? swing / (high - low) : 0;
    for (let kind = 0; kind < GROUND_KINDS; kind += 1)
      for (let hour = 0; hour < GROUND_HOURS; hour += 1) {
        const slow = FASTEST * SLOWER ** kind;
        const clock = (hour + 0.5) / GROUND_HOURS;
        const swings = drives.map((drive) => answer(drive, slow, clock));
        const means = drives.map((drive) => drive[0]![0] / this.passes);
        this.table.set(
          [swings[1]!, ...swings.map((value, axis) => value + means[axis]!)].map(
            (value) => value * this.noon,
          ),
          (kind * GROUND_HOURS + hour) * 4,
        );
      }
  }

  /** Kelvin of level ground over the mean of the day. `slow` is 1 for loose ground, more for rock. */
  level(slow: number, clock: number): number {
    const row = clamp(Math.log(slow / FASTEST) / Math.log(SLOWER), 0, GROUND_KINDS - 1);
    const column = (((clock * GROUND_HOURS - 0.5) % GROUND_HOURS) + GROUND_HOURS) % GROUND_HOURS;
    const at = (kind: number, hour: number): number =>
      this.table[(Math.min(kind, GROUND_KINDS - 1) * GROUND_HOURS + (hour % GROUND_HOURS)) * 4]!;
    const [kind, hour] = [Math.floor(row), Math.floor(column)];
    const [down, along] = [row - kind, column - hour];
    return (
      (at(kind, hour) * (1 - along) + at(kind, hour + 1) * along) * (1 - down) +
      (at(kind + 1, hour) * (1 - along) + at(kind + 1, hour + 1) * along) * down
    );
  }

  /** Kelvin that ground is warmer where it sees no sky at all, but walls as warm as itself. */
  hiddenWarms(air: AirNow, nightHours: number): number {
    const lost = EMISSIVITY * STEFAN_BOLTZMANN * Math.max(0, fourth(air.kelvin) - air.sky);
    const kept =
      this.secondsOfDay > 0 ? (PASSES * this.loose) / Math.sqrt(Math.max(nightHours, 1) * 1800) : 0;
    return lost / (this.passes + kept);
  }

  /** What a new shadow takes from the ground, for `kelvin = x / (y + z * slow)`. */
  shade(sine: number): Direction {
    const watts = this.noon * Math.max(0, sine);
    return [watts, this.passes, (PASSES * this.loose) / Math.sqrt(IN_SHADE_SECONDS)];
  }

  /** Watts per kelvin with which a heavy wall still holds on to the mean of the day (assumed). */
  heavyHolds(): number {
    if (this.secondsOfDay <= 0) return 0;
    return (PASSES * HEAVY_WALL) / Math.sqrt(this.secondsOfDay / 4);
  }
}
/** Thermal inertia of a wall of earth or ice (from memory). */
const HEAVY_WALL = 1000;

/** The waves that a day is made of, for a function of the hour. */
function wavesOf(value: (clock: number) => number): Complex[] {
  const steps = 240;
  const values = Array.from({ length: steps }, (_, i) => value((i + 0.5) / steps));
  return Array.from({ length: HARMONICS + 1 }, (_, n): Complex => {
    let [re, im] = [0, 0];
    values.forEach((one, i) => {
      const angle = (2 * Math.PI * n * (i + 0.5)) / steps;
      re += one * Math.cos(angle);
      im -= one * Math.sin(angle);
    });
    const share = (n > 0 ? 2 : 1) / steps;
    return [re * share, im * share];
  });
}

/** Watts per square meter from the star at noon, on something that faces it. */
export function noonLight({ site, starlight }: PlanetFacts): number {
  // `panelLight` is the mean of day and night. Half of a day is dark, and the star rises and sinks.
  return Math.min(starlight, site.dayHours > 0 ? Math.PI * site.panelLight : site.panelLight);
}

/**
 * Where somebody outside loses the heat of a body, in watts per square meter (assumed, but the sum is
 * what the simulation lets people eat). A pressure suit has a radiator on the back of its pack. With
 * only a mask, nearly all leaves through the clothes.
 */
export function suitLoss(
  bodyWatts: number,
  isSealed: boolean,
): { cloth: number; radiator: number } {
  const share = isSealed ? 0.5 : 0.15;
  return {
    cloth: ((1 - share) * bodyWatts) / (SUIT_SKIN * USUAL_PART),
    radiator: (share * bodyWatts) / RADIATOR_AREA,
  };
}
/** Skin of the figure as it is drawn and of the plate on its back, in square meters. */
const SUIT_SKIN = 3.1;
const RADIATOR_AREA = 0.1;
/** Mean of the shares in `SUIT_PARTS`, by area. */
const USUAL_PART = 0.93;
