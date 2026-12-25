/**
 * The parameters of a planet: everything that has to be stated about a world.
 *
 * Everything else, such as gravity or the color of the sky, is derived from
 * them in `physics.ts`. A planet is data, so a new one never needs new code.
 */

/** Where a value comes from. Shown next to every number. */
export type Basis = 'measured' | 'derived' | 'theoretical' | 'invented';

export interface Provenance {
  basis: Basis;
  /** Link or citation, where one exists. */
  source?: string;
}

/** Mole fractions of the air. They are normalized before use. */
export interface AirMix {
  co2: number;
  n2: number;
  o2: number;
  h2: number;
  ch4: number;
}

/**
 * Ratios between measured values and the general relations in `physics.ts`.
 *
 * They are 1 for imagined planets. For a real planet they keep the measured
 * value exact, and they stay in force when someone edits a parameter.
 */
export interface Calibration {
  starLuminosity: number;
  starRadius: number;
  planetRadius: number;
  albedo: number;
  greenhouse: number;
  /**
   * Not a ratio: the share of the year between the closest approach to the star
   * and midwinter at the settlement. A quarter for imagined planets.
   */
  winterTurn: number;
}

export interface PlanetParameters {
  /** Mass of the star in solar masses. Zero means that there is no star. */
  starMassSolar: number;
  systemAgeGigayears: number;
  orbitAu: number;
  eccentricity: number;
  axialTiltDegrees: number;
  /** Time for one turn on its axis. Ignored when the planet is tidally locked. */
  rotationHours: number;
  /** One face always points at the star. */
  tidallyLocked: boolean;

  massEarth: number;
  /** Share of the mass in the iron core. */
  ironShare: number;
  /** Share of the mass that is water or ice. */
  waterShare: number;
  /** Heat flowing out of the ground, in watts per square meter. */
  internalHeat: number;
  /** Strength of the magnetic field relative to Earth's. */
  magneticField: number;

  /** Surface pressure of all the gas, before any of it freezes out. */
  pressureBar: number;
  air: AirMix;
  /** How much dust or mist hangs in the air in calm weather (optical depth). Smog is not in it. */
  hazeOpticalDepth: number;
  /** Mean thickness of the clouds (optical depth). */
  cloudOpticalDepth: number;
  /** Mean wind near the settlement. */
  windMetersPerSecond: number;

  /** Share of the surface under liquid water or ice. */
  waterCoverage: number;
  /** Share of ice or water in the ground that the settlement can reach. */
  groundIceShare: number;
  /** Height difference between basins and peaks. */
  reliefKilometers: number;

  /** Zero for a settlement on the ground, otherwise how high it floats. */
  siteAltitudeKilometers: number;
  /**
   * Degrees from the equator. On a tidally locked planet, degrees from the
   * point directly under the star, so 90 is the ring of permanent twilight.
   */
  siteAngleDegrees: number;

  /** Years between supply ships. Zero means that nobody will ever come. */
  supplyIntervalYears: number;
  /** Cargo that each supply ship lands, in tonnes. */
  supplyCargoTonnes: number;

  calibration: Calibration;
}

export interface Planet {
  id: string;
  name: string;
  /** One sentence that says what makes this place special. */
  summary: string;
  parameters: PlanetParameters;
  /** Where each parameter comes from. Missing entries count as invented. */
  provenance: Partial<Record<ParameterKey, Provenance>>;
  /** The first ship, where the usual one would settle the outcome before the start. */
  mission?: { crew: number; cargoTonnes: number };
}

export type NumericParameterKey = {
  [K in keyof PlanetParameters]: PlanetParameters[K] extends number ? K : never;
}[keyof PlanetParameters];

export type ParameterKey = Exclude<keyof PlanetParameters, 'calibration'>;

export interface ParameterDefinition {
  key: NumericParameterKey;
  label: string;
  unit: string;
  minimum: number;
  maximum: number;
  /** Spread the control evenly over orders of magnitude. */
  logarithmic?: boolean;
  /** What changes for the colony when this value moves. */
  effect: string;
  group: 'star' | 'body' | 'air' | 'ground' | 'site';
}

/** Every number that a visitor can edit, with its limits. */
export const PARAMETER_DEFINITIONS: readonly ParameterDefinition[] = [
  {
    key: 'starMassSolar',
    label: 'Star mass',
    unit: 'solar masses',
    minimum: 0,
    maximum: 1.6,
    effect: 'Brightness, color, and flares. Zero removes the star.',
    group: 'star',
  },
  {
    key: 'systemAgeGigayears',
    label: 'Age',
    unit: 'billion years',
    minimum: 0.3,
    maximum: 12,
    effect: 'Young stars flare more often. A planet does not cool with it. Set its heat below.',
    group: 'star',
  },
  {
    key: 'orbitAu',
    label: 'Distance to the star',
    unit: 'au',
    minimum: 0.01,
    maximum: 12,
    logarithmic: true,
    effect: 'Sunlight, temperature, and the length of the year.',
    group: 'star',
  },
  {
    key: 'eccentricity',
    label: 'Orbit eccentricity',
    unit: '',
    minimum: 0,
    maximum: 0.6,
    effect: 'How strongly sunlight changes over a year.',
    group: 'star',
  },
  {
    key: 'axialTiltDegrees',
    label: 'Axial tilt',
    unit: 'degrees',
    minimum: 0,
    maximum: 180,
    effect: 'Seasons. Beyond 90 degrees, the planet spins backward.',
    group: 'star',
  },
  {
    key: 'rotationHours',
    label: 'Rotation period',
    unit: 'hours',
    minimum: 5,
    maximum: 6000,
    logarithmic: true,
    effect: 'The length of the night that power storage has to bridge.',
    group: 'star',
  },
  {
    key: 'massEarth',
    label: 'Planet mass',
    unit: 'Earth masses',
    minimum: 0.002,
    maximum: 8,
    logarithmic: true,
    effect: 'Gravity, and whether the planet can hold on to its air.',
    group: 'body',
  },
  {
    key: 'ironShare',
    label: 'Iron core',
    unit: 'share of mass',
    minimum: 0,
    maximum: 0.7,
    effect: 'A denser planet is smaller and pulls harder.',
    group: 'body',
  },
  {
    key: 'waterShare',
    label: 'Water in the planet',
    unit: 'share of mass',
    minimum: 0,
    maximum: 0.5,
    effect: 'A wetter planet is larger and pulls less.',
    group: 'body',
  },
  {
    key: 'internalHeat',
    label: 'Heat from below',
    unit: 'W/m²',
    minimum: 0.001,
    maximum: 3,
    logarithmic: true,
    effect: 'Geothermal power, quakes, and the warmth of a starless planet.',
    group: 'body',
  },
  {
    key: 'magneticField',
    label: 'Magnetic field',
    unit: 'times Earth',
    minimum: 0,
    maximum: 1,
    effect: 'Shelter from radiation. A stronger field than Earth’s would help no further.',
    group: 'body',
  },
  {
    key: 'pressureBar',
    label: 'Air pressure',
    unit: 'bar',
    minimum: 0,
    maximum: 200,
    logarithmic: true,
    effect: 'Haze, warmth, radiation shelter, and the load on every wall.',
    group: 'air',
  },
  {
    key: 'hazeOpticalDepth',
    label: 'Dust and haze',
    unit: 'optical depth',
    minimum: 0,
    maximum: 4,
    effect: 'Dust and mist. Smog from methane comes by itself.',
    group: 'air',
  },
  {
    key: 'cloudOpticalDepth',
    label: 'Clouds',
    unit: 'optical depth',
    minimum: 0,
    maximum: 40,
    effect: 'Cools the planet and hides the star.',
    group: 'air',
  },
  {
    key: 'windMetersPerSecond',
    label: 'Mean wind',
    unit: 'm/s',
    minimum: 0,
    maximum: 40,
    effect: 'Wind power in thick air, and storms.',
    group: 'air',
  },
  {
    key: 'waterCoverage',
    label: 'Seas or ice sheets',
    unit: 'share of surface',
    minimum: 0,
    maximum: 1,
    effect: 'Water supply, and how bright the planet looks.',
    group: 'ground',
  },
  {
    key: 'groundIceShare',
    label: 'Ice near the settlement',
    unit: 'share of ground',
    minimum: 0,
    maximum: 1,
    effect: 'How much work every liter of water costs.',
    group: 'ground',
  },
  {
    key: 'reliefKilometers',
    label: 'Relief',
    unit: 'km',
    minimum: 0.2,
    maximum: 30,
    effect: 'The height of cliffs and mountains.',
    group: 'ground',
  },
  {
    key: 'siteAltitudeKilometers',
    label: 'Settlement height',
    unit: 'km above ground',
    minimum: 0,
    maximum: 80,
    effect: 'Zero stands on the ground. Higher floats, where the air can carry it.',
    group: 'site',
  },
  {
    key: 'siteAngleDegrees',
    label: 'Settlement latitude',
    unit: 'degrees',
    minimum: 0,
    maximum: 88,
    effect: 'How high the star stands. On a locked planet, distance from the hot side.',
    group: 'site',
  },
  {
    key: 'supplyIntervalYears',
    label: 'Years between supply ships',
    unit: 'years',
    minimum: 0,
    maximum: 12,
    effect: 'Zero means that the colony is alone for good.',
    group: 'site',
  },
  {
    key: 'supplyCargoTonnes',
    label: 'Cargo per supply ship',
    unit: 'tonnes',
    minimum: 5,
    maximum: 300,
    logarithmic: true,
    effect: 'Spare parts, fuel, and machines that the colony cannot make.',
    group: 'site',
  },
];

export const NO_CALIBRATION: Calibration = {
  starLuminosity: 1,
  starRadius: 1,
  planetRadius: 1,
  albedo: 1,
  greenhouse: 1,
  winterTurn: 0.25,
};

/** Returns the same mix with fractions that add up to one. */
export function normalizeAir(air: AirMix): AirMix {
  const total = air.co2 + air.n2 + air.o2 + air.h2 + air.ch4;
  if (total <= 0) return { co2: 1, n2: 0, o2: 0, h2: 0, ch4: 0 };
  return {
    co2: air.co2 / total,
    n2: air.n2 / total,
    o2: air.o2 / total,
    h2: air.h2 / total,
    ch4: air.ch4 / total,
  };
}
