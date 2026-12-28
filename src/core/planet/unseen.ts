/**
 * What surrounds a planet and no eye can see: its magnetic field, the wind of its star, and the
 * rays between the stars. A picture of them has to be drawn from these numbers.
 */

import { clamp, cos, exp, power, sin } from '../math.ts';
import type { PlanetParameters } from './parameters.ts';
import { cosmicDose, type PlanetFacts } from './physics.ts';

type Triple = readonly [number, number, number];

export interface Unseen {
  /** Strength of the field at the magnetic equator, relative to Earth's. 0 without a field. */
  field: number;
  /**
   * Direction of the magnetic axis in the frame of the settlement: x east, y up, z south. The
   * model has no tilt between the two axes, so it is the axis on which the planet turns.
   */
  axis: Triple;
  /** Push of the star's wind, relative to what Earth feels. 0 without a star. */
  windPressure: number;
  /**
   * Distance from the planet's middle to where the field stops the star's wind, on the side of
   * the star, in radii of the planet. 1 or less means that the wind reaches the ground or the
   * air. Null without a star, because nothing presses on the field then.
   */
  standoffRadii: number | null;
  /**
   * Magnetic latitude, in degrees, where field lines stop closing and begin to trail off with
   * the wind. Auroras stand in a ring here. Null without a field or without a star.
   */
  auroraLatitudeDegrees: number | null;
  /** Magnetic latitude of the settlement, in degrees. */
  siteLatitudeDegrees: number;
  /** Dose from cosmic rays at a height above the ground, in millisieverts per year. */
  doseAt(altitudeKilometers: number): number;
  /** The same outside all air, with what the field keeps away. */
  doseInSpace: number;
  /** Height, in kilometers, below which less than a tenth of `doseInSpace` is left. 0 if none is. */
  shelterKilometers: number;
  /** Mass of air over the settlement, in grams per square centimeter. 1,000 on Earth. */
  columnGrams: number;
  /** Strong flares of the star per Earth year, and how hard each one hits this planet. */
  flaresPerYear: number;
  flareReach: number;
}

/** Radii from Earth's middle to the edge of its field, on the side of the Sun, on a calm day. */
const EARTH_STANDOFF_RADII = 10;
const DEGREES = Math.PI / 180;

/** Angle in degrees whose squared cosine is given. */
function angleOfSquaredCosine(square: number): number {
  let [low, high] = [0, 90];
  for (let i = 0; i < 30; i += 1) {
    const middle = (low + high) / 2;
    if (cos(middle * DEGREES) * cos(middle * DEGREES) > square) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/**
 * Wind pressure, relative to Earth, is an estimate: a star loses mass in proportion to its
 * surface, and the push thins with the square of the distance. The edge of the field lies where
 * both push equally hard, so its distance grows with the sixth root of field squared over wind
 * (https://en.wikipedia.org/wiki/Magnetopause). A field line that crosses the equator at a
 * distance of L radii meets the ground where the squared cosine of the latitude is 1 / L.
 */
export function deriveUnseen(parameters: PlanetParameters, facts: PlanetFacts): Unseen {
  const { star, site } = facts;
  const { magneticField: field, orbitAu, tidallyLocked, siteAngleDegrees } = parameters;
  const windPressure = star ? (star.radiusSolar * star.radiusSolar) / (orbitAu * orbitAu) : 0;
  const standoffRadii =
    windPressure > 0 ? EARTH_STANDOFF_RADII * power((field * field) / windPressure, 1 / 6) : null;
  const doseAt = (altitudeKilometers: number): number =>
    cosmicDose(
      facts.columnGrams * exp(-altitudeKilometers / Math.max(facts.scaleHeightKilometers, 1e-3)),
      site.cutoffGigavolts,
      star !== null,
    );
  const doseInSpace = cosmicDose(0, site.cutoffGigavolts, star !== null);
  let shelterKilometers = 0;
  if (doseAt(0) < doseInSpace / 10) {
    let [low, high] = [0, 40 * facts.scaleHeightKilometers];
    for (let i = 0; i < 40; i += 1) {
      const middle = (low + high) / 2;
      if (doseAt(middle) < doseInSpace / 10) low = middle;
      else high = middle;
    }
    shelterKilometers = low;
  }
  // The star stands over one point of a locked planet for good, and the planet turns once per
  // orbit, so its axis is square to the star. The town is placed on the equator.
  const latitude = tidallyLocked ? 0 : clamp(siteAngleDegrees, -90, 90);
  return {
    field,
    axis: tidallyLocked ? [1, 0, 0] : [0, sin(latitude * DEGREES), -cos(latitude * DEGREES)],
    windPressure,
    standoffRadii,
    auroraLatitudeDegrees:
      field > 0 && standoffRadii !== null
        ? angleOfSquaredCosine(1 / Math.max(standoffRadii, 1))
        : null,
    siteLatitudeDegrees: latitude,
    doseAt,
    doseInSpace,
    shelterKilometers,
    columnGrams: (site.pressureBar * 1e5) / facts.gravity / 10,
    flaresPerYear: star?.strongFlaresPerYear ?? 0,
    flareReach: star?.flareReach ?? 0,
  };
}
