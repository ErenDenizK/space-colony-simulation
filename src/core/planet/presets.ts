/**
 * Planets to begin with. Measured values keep their source.
 *
 * Mars calibrates the model. Venus asks for a settlement without ground.
 * TRAPPIST-1e never turns away from its star. The starless planet has no star
 * at all, and its warmth comes from below.
 */

import {
  NO_CALIBRATION,
  type ParameterKey,
  type Planet,
  type PlanetParameters,
  type Provenance,
} from './parameters.ts';

const MARS_SHEET = 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html';
const VENUS_SHEET = 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/venusfact.html';
const AGOL_2021 = 'https://arxiv.org/abs/2010.01074';

function measured(source: string): Provenance {
  return { basis: 'measured', source };
}
function derived(source: string): Provenance {
  return { basis: 'derived', source };
}
function theoretical(source: string): Provenance {
  return { basis: 'theoretical', source };
}

type Sources = Partial<Record<ParameterKey, Provenance>>;

const MARS_PARAMETERS: PlanetParameters = {
  starMassSolar: 1,
  systemAgeGigayears: 4.6,
  orbitAu: 1.524,
  eccentricity: 0.0935,
  axialTiltDegrees: 25.19,
  rotationHours: 24.6229,
  tidallyLocked: false,
  massEarth: 0.1074,
  ironShare: 0.24,
  waterShare: 0,
  internalHeat: 0.019,
  // No global field. I could not reach a source for it, so it counts as invented below.
  magneticField: 0,
  pressureBar: 0.0061,
  air: { co2: 0.951, n2: 0.047, o2: 0.002, h2: 0, ch4: 0 },
  hazeOpticalDepth: 0.5,
  cloudOpticalDepth: 0.03,
  windMetersPerSecond: 7,
  waterCoverage: 0.02,
  groundIceShare: 0.45,
  reliefKilometers: 29.4,
  siteAltitudeKilometers: 0,
  siteAngleDegrees: 40,
  supplyIntervalYears: 2.135,
  supplyCargoTonnes: 100,
  calibration: {
    starLuminosity: 1,
    starRadius: 1,
    planetRadius: 0.954,
    albedo: 1.42,
    greenhouse: 1,
    // Northern midwinter comes about a month after the closest approach.
    winterTurn: 0.045,
  },
};

const MARS_SOURCES: Sources = {
  starMassSolar: measured(MARS_SHEET),
  systemAgeGigayears: measured('https://en.wikipedia.org/wiki/Age_of_Earth'),
  orbitAu: measured(MARS_SHEET),
  eccentricity: measured(MARS_SHEET),
  axialTiltDegrees: measured(MARS_SHEET),
  rotationHours: measured(MARS_SHEET),
  tidallyLocked: measured(MARS_SHEET),
  massEarth: measured(MARS_SHEET),
  ironShare: derived('https://en.wikipedia.org/wiki/Internal_structure_of_Mars'),
  internalHeat: theoretical('https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5377363/'),
  magneticField: measured(MARS_SHEET),
  pressureBar: measured('https://arxiv.org/abs/2511.09743'),
  air: measured(
    'https://eos.org/research-spotlights/curiosity-rover-reveals-oxygen-mystery-in-martian-atmosphere',
  ),
  // Half an optical depth for clear seasons is our own estimate.
  hazeOpticalDepth: { basis: 'theoretical' },
  groundIceShare: derived('https://iopscience.iop.org/article/10.3847/PSJ/ad9b24'),
  reliefKilometers: measured('https://geology.com/articles/highest-point-on-mars.shtml'),
  supplyIntervalYears: derived('http://www.heavens-above.com/mars.aspx'),
  supplyCargoTonnes: theoretical('https://www.nature.com/articles/s41598-024-54012-0'),
};

const VENUS_PARAMETERS: PlanetParameters = {
  starMassSolar: 1,
  systemAgeGigayears: 4.6,
  orbitAu: 0.7233,
  eccentricity: 0.0068,
  axialTiltDegrees: 177.36,
  rotationHours: 5832.5,
  tidallyLocked: false,
  massEarth: 0.815,
  ironShare: 0.31,
  waterShare: 0,
  internalHeat: 0.03,
  magneticField: 0,
  pressureBar: 92,
  air: { co2: 0.965, n2: 0.035, o2: 0, h2: 0, ch4: 0 },
  hazeOpticalDepth: 0.6,
  cloudOpticalDepth: 30,
  windMetersPerSecond: 1,
  waterCoverage: 0,
  groundIceShare: 0,
  reliefKilometers: 13,
  siteAltitudeKilometers: 54,
  siteAngleDegrees: 10,
  supplyIntervalYears: 1.6,
  supplyCargoTonnes: 60,
  calibration: {
    starLuminosity: 1,
    starRadius: 1,
    planetRadius: 0.998,
    albedo: 1.025,
    greenhouse: 1.03,
    winterTurn: 0.25,
  },
};

const VENUS_SOURCES: Sources = {
  starMassSolar: measured(VENUS_SHEET),
  systemAgeGigayears: measured('https://en.wikipedia.org/wiki/Age_of_Earth'),
  orbitAu: measured(VENUS_SHEET),
  eccentricity: measured(VENUS_SHEET),
  axialTiltDegrees: measured(VENUS_SHEET),
  rotationHours: measured(VENUS_SHEET),
  tidallyLocked: measured(VENUS_SHEET),
  massEarth: measured(VENUS_SHEET),
  magneticField: measured(VENUS_SHEET),
  pressureBar: measured('https://nssdc.gsfc.nasa.gov/planetary/factsheet/ves.html'),
  air: measured('https://en.wikipedia.org/wiki/Venus'),
  cloudOpticalDepth: measured('https://ntrs.nasa.gov/citations/19780050700'),
  windMetersPerSecond: measured('https://en.wikipedia.org/wiki/Atmosphere_of_Venus'),
  reliefKilometers: measured('https://en.wikipedia.org/wiki/Venus'),
  supplyIntervalYears: derived('https://en.wikipedia.org/wiki/Venus'),
};

const TRAPPIST_PARAMETERS: PlanetParameters = {
  starMassSolar: 0.0898,
  systemAgeGigayears: 7.6,
  orbitAu: 0.02925,
  eccentricity: 0.005,
  axialTiltDegrees: 0,
  rotationHours: 146.4,
  tidallyLocked: true,
  massEarth: 0.692,
  ironShare: 0.25,
  waterShare: 0.01,
  internalHeat: 0.12,
  magneticField: 0.2,
  pressureBar: 0.9,
  air: { co2: 0.06, n2: 0.94, o2: 0, h2: 0, ch4: 0 },
  hazeOpticalDepth: 0.12,
  cloudOpticalDepth: 2.5,
  windMetersPerSecond: 9,
  waterCoverage: 0.55,
  groundIceShare: 0.5,
  reliefKilometers: 11,
  siteAltitudeKilometers: 0,
  siteAngleDegrees: 81,
  supplyIntervalYears: 0,
  supplyCargoTonnes: 60,
  calibration: {
    starLuminosity: 0.694,
    starRadius: 1.043,
    planetRadius: 0.993,
    albedo: 1,
    greenhouse: 1,
    winterTurn: 0.25,
  },
};

const TRAPPIST_SOURCES: Sources = {
  // From the light of the star, and from orbits. About four fifths sure in the second digit.
  starMassSolar: derived(AGOL_2021),
  systemAgeGigayears: derived('https://en.wikipedia.org/wiki/TRAPPIST-1'),
  orbitAu: measured('https://en.wikipedia.org/wiki/TRAPPIST-1e'),
  eccentricity: derived('https://en.wikipedia.org/wiki/TRAPPIST-1e'),
  axialTiltDegrees: theoretical('https://en.wikipedia.org/wiki/Tidal_locking'),
  rotationHours: theoretical('https://en.wikipedia.org/wiki/Tidal_locking'),
  tidallyLocked: theoretical('https://en.wikipedia.org/wiki/Tidal_locking'),
  massEarth: measured(AGOL_2021),
  ironShare: derived(AGOL_2021),
};

const STARLESS_PARAMETERS: PlanetParameters = {
  starMassSolar: 0,
  systemAgeGigayears: 2.1,
  orbitAu: 1,
  eccentricity: 0,
  axialTiltDegrees: 0,
  rotationHours: 31,
  tidallyLocked: false,
  massEarth: 2.4,
  ironShare: 0.35,
  waterShare: 0.03,
  internalHeat: 0.26,
  magneticField: 1,
  pressureBar: 0.6,
  air: { co2: 0.05, n2: 0.87, o2: 0, h2: 0.08, ch4: 0 },
  hazeOpticalDepth: 0.18,
  cloudOpticalDepth: 0,
  windMetersPerSecond: 2,
  waterCoverage: 0.7,
  groundIceShare: 0.8,
  reliefKilometers: 7,
  siteAltitudeKilometers: 0,
  siteAngleDegrees: 20,
  supplyIntervalYears: 0,
  supplyCargoTonnes: 60,
  calibration: NO_CALIBRATION,
};

const STARLESS_SOURCES: Sources = {
  starMassSolar: theoretical('https://arxiv.org/abs/2310.07502'),
  internalHeat: theoretical('https://arxiv.org/abs/1102.1108'),
};

const MOON_SHEET = 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html';

/**
 * The Moon's south pole, on a ridge beside the permanent shadows.
 *
 * The Moon turns once in 655.72 hours and circles the Sun with the Earth, so the model
 * computes a day of 708.7 hours by itself: the real synodic month. The settlement stands as
 * near the pole as the controls allow, at 88 degrees; Shackleton's rim lies at 89.4.
 */
const MOON_PARAMETERS: PlanetParameters = {
  starMassSolar: 1,
  systemAgeGigayears: 4.6,
  // The Moon circles the Sun with the Earth. These are Earth's heliocentric values, not the
  // Moon's orbit around the Earth, which the fact sheet gives as 0.3844 million km and e = 0.0549.
  orbitAu: 1,
  eccentricity: 0.0167,
  // To the ecliptic, which is what counts for the light at the pole, not the 6.68 to its orbit.
  axialTiltDegrees: 1.54,
  rotationHours: 655.72,
  // Locked to the Earth, and not to the Sun, so the Sun still rises and sets here.
  tidallyLocked: false,
  massEarth: 0.0123,
  // The core holds at most 1.5% of the mass, far less than any rocky planet's.
  ironShare: 0.015,
  waterShare: 0,
  internalHeat: 0.012,
  magneticField: 0,
  pressureBar: 3e-15,
  // Argon, helium, and sodium, which this model has no place for. At a femtobar, nothing of it
  // matters: Mars counts its argon as nitrogen, and the Moon counts all of it as nitrogen.
  air: { co2: 0, n2: 1, o2: 0, h2: 0, ch4: 0 },
  // Nothing hangs in a vacuum. What dust there is, people carry in on their suits.
  hazeOpticalDepth: 0,
  cloudOpticalDepth: 0,
  windMetersPerSecond: 0,
  waterCoverage: 0,
  // Ice lies in the permanent shadows, a few kilometers away and a hundred kelvin colder.
  groundIceShare: 0.056,
  reliefKilometers: 19.8,
  siteAltitudeKilometers: 0,
  // The controls stop at 88. The ridges of near-constant light are at 89.4; see docs/model.md.
  siteAngleDegrees: 88,
  supplyIntervalYears: 0.5,
  supplyCargoTonnes: 13,
  calibration: {
    starLuminosity: 1,
    starRadius: 1,
    // Zeng's relation is meant for whole planets, and the Moon has an eightieth of Earth's mass.
    planetRadius: 0.839,
    // A ground albedo of 0.17 would be far too bright: the Moon sends back a ninth of the light
    // that falls on it, and the model's own ground is nearly twice as bright.
    albedo: 0.647,
    greenhouse: 1,
    // Invented. A tilt of 1.5 degrees gives the pole almost no year of its own: what moves the
    // light here is the 18.6-year swing of the Moon's orbital nodes, which the model has no
    // place for. Any value does about as little; 0.03 leaves midwinter near perihelion.
    winterTurn: 0.03,
  },
};

const MOON_SOURCES: Sources = {
  starMassSolar: measured(MOON_SHEET),
  systemAgeGigayears: measured('https://en.wikipedia.org/wiki/Age_of_Earth'),
  // Earth's orbit stands in for the Moon's: see the note above.
  orbitAu: derived(MOON_SHEET),
  eccentricity: derived(MOON_SHEET),
  axialTiltDegrees: measured('https://en.wikipedia.org/wiki/Moon'),
  rotationHours: measured(MOON_SHEET),
  tidallyLocked: measured(MOON_SHEET),
  massEarth: measured(MOON_SHEET),
  // The core holds at most 1.5% of the mass, from the Apollo seismic data read again.
  ironShare: derived('https://ntrs.nasa.gov/citations/20130013614'),
  // 21 and 16 mW/m2 at the Apollo 15 and 17 holes, corrected to 18 and 12 for their regions.
  // Nearer the south pole the same work gives 5 to 6, so 12 is on the warm side for this site.
  internalHeat: derived(
    'https://www.depts.ttu.edu/artsandsciences/images/faculty_staff/geosciences/seiich_nagihara/moon/Nagihara2018reserchJE005579.pdf',
  ),
  pressureBar: measured(MOON_SHEET),
  // The night side holds argon, helium, and sodium; this model has only five gases, so all of
  // it counts as nitrogen, as Mars's argon does.
  air: derived(MOON_SHEET),
  // 5.6 +- 2.9 percent by mass at the LCROSS impact site in Cabeus. Later work gives 4 to 8.
  groundIceShare: measured(
    'https://www.chem.uci.edu/~unicorn/old/H2A/handouts/PDFs/LCROSSPaper.pdf',
  ),
  // Kaguya's altimeter: 19.81 km from the Dirichlet-Jackson rim to the floor of Antoniadi.
  reliefKilometers: measured('https://arxiv.org/pdf/0908.0369'),
  // Two cargo landers of 12 to 15 tonnes are planned, from Artemis VII on.
  supplyCargoTonnes: theoretical(
    'https://www.nasa.gov/wp-content/uploads/2024/06/acr24-lunar-surface-cargo.pdf',
  ),
};

export const PRESETS: readonly Planet[] = [
  {
    id: 'mars',
    name: 'Mars',
    summary: 'Thin air, dust, and ice, with a supply ship every 26 months.',
    parameters: MARS_PARAMETERS,
    provenance: MARS_SOURCES,
  },
  {
    id: 'moon-south-pole',
    name: "The Moon's south pole",
    summary: 'A fortnight of night, ice in shadows that never see the Sun, and dust that cuts.',
    // With 20 people and one cargo lander, all eight seeds go home within 18 years: water costs
    // 4.2 kWh a kilogram here and the night runs for 15 days. About seven landers' worth of cargo
    // and 28 people stand at the edge, where 2 of 8 colonies live through a century.
    mission: { crew: 28, cargoTonnes: 100 },
    parameters: MOON_PARAMETERS,
    provenance: MOON_SOURCES,
  },
  {
    id: 'venus',
    name: 'Venus, 54 km up',
    summary: 'A floating settlement in acid clouds. There is no ground to stand on.',
    parameters: VENUS_PARAMETERS,
    provenance: VENUS_SOURCES,
  },
  {
    id: 'trappist-1e',
    name: 'TRAPPIST-1e',
    summary: 'The star never sets and never rises. Nobody will ever send help.',
    // A mild world. With 40 people every colony lives, and with 20 almost none does.
    mission: { crew: 28, cargoTonnes: 300 },
    parameters: TRAPPIST_PARAMETERS,
    provenance: TRAPPIST_SOURCES,
  },
  {
    id: 'starless',
    name: 'The starless planet',
    summary: 'No star at all. Heat comes from below, and the only light is in the windows.',
    mission: { crew: 100, cargoTonnes: 1_000 },
    parameters: STARLESS_PARAMETERS,
    provenance: STARLESS_SOURCES,
  },
];

export function findPreset(id: string): Planet {
  const planet = PRESETS.find((candidate) => candidate.id === id);
  if (!planet) throw new Error(`Unknown planet: ${id}`);
  return planet;
}
