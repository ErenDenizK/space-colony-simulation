/** The year at the settlement: how light and warmth rise and fall with the orbit. */

import { DEGREES, PI, TAU, acos, clamp, cos, exp, log, sin } from '../math.ts';
import type { PlanetParameters } from './parameters.ts';

/** Moments of the year that are worked out ahead of time. */
const SAMPLES = 24;
/** Moments of the year that are tried to find the first and the last day without sun. */
const NIGHT_STEPS = 480;
/** Shorter years pass within a step or two, so nobody builds for their winter. */
const SHORTEST_YEAR_DAYS = 60;

export interface Seasons {
  /** Starlight relative to the mean of the year, evenly spaced in time. */
  light: readonly number[];
  /** Warmer or colder than the mean of the year, in kelvin. */
  kelvin: readonly number[];
  /** The darkest moment, relative to the mean. 1 means that there is no winter. */
  winterLight: number;
  /** How far the year swings from its mean, in kelvin. */
  swingKelvin: number;
  /** What makes the winter. */
  reason: 'none' | 'tilt' | 'orbit';
  /** When the sun does not rise at all, as shares of the year from its first day, or null. */
  polarNight: { from: number; to: number } | null;
}

const NO_SEASONS: Seasons = {
  light: [1],
  kelvin: [0],
  winterLight: 1,
  swingKelvin: 0,
  reason: 'none',
  polarNight: null,
};

export interface SeasonInputs {
  yearDays: number | null;
  meanKelvin: number;
  pressureBar: number;
  /** How little heavy air follows the year, from `heavyAir`. 1 up to air as heavy as Earth's. */
  evenness: number;
}

/** Works out the year from the shape of the orbit and the lean of the axis. */
export function deriveSeasons(parameters: PlanetParameters, inputs: SeasonInputs): Seasons {
  const { yearDays, meanKelvin, pressureBar, evenness } = inputs;
  if (yearDays === null || yearDays < SHORTEST_YEAR_DAYS) return NO_SEASONS;
  const eccentricity = clamp(parameters.eccentricity, 0, 0.9);
  const lean = parameters.axialTiltDegrees;
  // More than 90 degrees means that the planet spins backward. Its seasons are those of the rest.
  const tilt = parameters.tidallyLocked ? 0 : (lean > 90 ? 180 - lean : lean) * DEGREES;
  // Each half of a planet has the same year, half a year apart, and settlers land in their own spring.
  const latitude = Math.min(Math.abs(parameters.siteAngleDegrees), 89) * DEGREES;

  // The settlement leans away from the star most at midwinter.
  const declinationOf = (mean: number): number =>
    -tilt * cos(mean - TAU * parameters.calibration.winterTurn);
  const dayOf = (mean: number): { near: number; share: number; energy: number } => {
    // Kepler's equation, by Newton's method.
    let anomaly = mean + eccentricity * sin(mean);
    for (let round = 0; round < 12; round += 1) {
      anomaly -= (anomaly - eccentricity * sin(anomaly) - mean) / (1 - eccentricity * cos(anomaly));
    }
    const distance = 1 - eccentricity * cos(anomaly);
    return { near: 1 / (distance * distance), ...daylight(latitude, declinationOf(mean)) };
  };
  const nearness: number[] = [];
  const dayShares: number[] = [];
  const panel: number[] = [];
  const warmth: number[] = [];
  for (let i = 0; i < SAMPLES; i += 1) {
    const { near, ...day } = dayOf((TAU * i) / SAMPLES);
    nearness.push(near);
    dayShares.push(day.share);
    panel.push(near * day.share);
    warmth.push(log(Math.max(near * day.energy, 0.02)));
  }
  const average = (values: readonly number[]): number =>
    values.reduce((sum, value) => sum + value, 0) / values.length;
  const meanPanel = Math.max(average(panel), 1e-6);
  const meanWarmth = average(warmth);
  // Air and seas remember the warmth of the last months; bare ground does not (theoretical).
  const response =
    (0.28 * evenness + 0.42 * exp(-pressureBar / 0.1)) *
    (1 - 0.5 * parameters.waterCoverage) *
    clamp(Math.sqrt(yearDays / 365), 0.3, 1.2);
  // Settlers land when the days begin to grow, so the year starts just after its darkest day.
  let darkest = panel.indexOf(Math.min(...panel));
  // Where the sun stays away for long, they wait for the end of that night.
  for (
    let i = 0;
    i < SAMPLES && panel[darkest] === 0 && panel[(darkest + 1) % SAMPLES] === 0;
    i += 1
  )
    darkest = (darkest + 1) % SAMPLES;
  const fromSpring = (values: readonly number[]): number[] =>
    values.map((_, i) => values[(darkest + 2 + i) % SAMPLES] ?? 0);
  const light = fromSpring(panel).map((value) => value / meanPanel);
  const kelvin = fromSpring(warmth).map((value) =>
    clamp((value - meanWarmth) * 0.25 * meanKelvin * response, -0.3 * meanKelvin, 0.3 * meanKelvin),
  );
  const winterLight = Math.min(...light);
  const swingKelvin = Math.max(...kelvin.map((value) => Math.abs(value)));
  if (winterLight > 0.9 && swingKelvin < 5) return { ...NO_SEASONS, light, kelvin };
  // The samples are too coarse to say on which day the sun is gone, so this looks closer.
  const first = (darkest + 2) / SAMPLES;
  const isDark = (turn: number): boolean =>
    daylight(latitude, declinationOf(TAU * ((first + turn) % 1))).share === 0;
  // Only beyond a polar circle can the sun stay away for a day.
  const moments =
    latitude + tilt < PI / 2 - 0.01
      ? []
      : Array.from({ length: NIGHT_STEPS }, (_, i) => i / NIGHT_STEPS).filter(isDark);
  const polarNight =
    moments.length > 0 && moments.length < NIGHT_STEPS
      ? { from: moments[0]!, to: moments.at(-1)! + 1 / NIGHT_STEPS }
      : null;
  const dip = (values: readonly number[]): number => Math.min(...values) / average(values);
  const reason = dip(nearness) < dip(dayShares) ? 'orbit' : 'tilt';
  return { light, kelvin, winterLight, swingKelvin, reason, polarNight };
}

/** Share of the day that is light, and energy relative to a day with the star overhead. */
function daylight(latitude: number, declination: number): { share: number; energy: number } {
  const high = sin(latitude) * sin(declination);
  const wide = cos(latitude) * cos(declination);
  const half = acos(clamp(-high / Math.max(wide, 1e-6), -1, 1));
  return { share: half / PI, energy: Math.max(0, (half * high + sin(half) * wide) / PI) };
}

/** Light and warmth on one day, between the prepared moments of the year. */
export function seasonOn(
  seasons: Seasons,
  yearDays: number | null,
  day: number,
): { light: number; kelvin: number } {
  const count = seasons.light.length;
  if (yearDays === null || count < 2) return { light: 1, kelvin: 0 };
  const turn = day / yearDays;
  const place = (turn - Math.floor(turn)) * count;
  const index = Math.floor(place) % count;
  const next = (index + 1) % count;
  const share = place - Math.floor(place);
  const between = (values: readonly number[]): number =>
    (values[index] ?? 0) * (1 - share) + (values[next] ?? 0) * share;
  return { light: between(seasons.light), kelvin: between(seasons.kelvin) };
}
