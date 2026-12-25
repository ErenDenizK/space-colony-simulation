/**
 * The frames in which every direction of the look is judged: four worlds, three places to look
 * from, and three hours. Nobody changes them for one direction alone, or nothing can be compared.
 *
 * Where a planet never turns away from its star, an hour is a place. Noon, dusk, and night on
 * TRAPPIST-1e are three towns: on the side of the star, near the ring of twilight, and beyond it.
 */

import type { LabShot } from '../../src/app/lab.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { deriveUnseen } from '../../src/core/planet/unseen.ts';
import {
  NO_CALIBRATION,
  type Planet,
  type PlanetParameters,
} from '../../src/core/planet/parameters.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

export const HOURS = ['noon', 'dusk', 'night'] as const;
export type Hour = (typeof HOURS)[number];
export const PLACES = ['space', 'town', 'window'] as const;
export type FramePlace = (typeof PLACES)[number];

interface Setting {
  planet: Planet;
  seed: number;
  crew: number;
  year: number;
  shot: Pick<LabShot, 'clock' | 'sine'>;
  town: NonNullable<LabShot['near']>;
  window: NonNullable<LabShot['near']>;
}

export interface World {
  id: string;
  hours: Record<Hour, Setting>;
}

const MARS = findPreset('mars').parameters;

/** Saturn's moon. Values from https://nssdc.gsfc.nasa.gov/planetary/factsheet/saturniansatfact.html. */
const TITAN: Planet = {
  id: 'titan',
  name: 'Titan',
  summary: 'Dense, cold air full of orange smog. The Sun is a rumor.',
  provenance: {},
  mission: { crew: 60, cargoTonnes: 400 },
  parameters: {
    ...MARS,
    orbitAu: 9.58,
    eccentricity: 0.0565,
    axialTiltDegrees: 26.7,
    rotationHours: 382.7,
    massEarth: 0.02253,
    ironShare: 0,
    waterShare: 0.4,
    internalHeat: 0.005,
    magneticField: 0,
    pressureBar: 1.47,
    air: { co2: 0, n2: 0.95, o2: 0, h2: 0, ch4: 0.05 },
    hazeOpticalDepth: 5,
    cloudOpticalDepth: 0.15,
    windMetersPerSecond: 1,
    waterCoverage: 0.08,
    groundIceShare: 0.8,
    reliefKilometers: 2,
    siteAngleDegrees: 20,
    supplyIntervalYears: 3,
    calibration: { ...NO_CALIBRATION, planetRadius: 0.863 },
  },
};

/**
 * The far side of the Moon, where the Earth never rises. Values from
 * https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html.
 */
const MOON: Planet = {
  id: 'moon',
  name: 'The far side of the Moon',
  summary: 'No air, no sound, and a night of two weeks.',
  provenance: {},
  mission: { crew: 60, cargoTonnes: 400 },
  parameters: {
    ...MARS,
    orbitAu: 1,
    eccentricity: 0.0167,
    axialTiltDegrees: 1.54,
    rotationHours: 708.7,
    massEarth: 0.0123,
    ironShare: 0.02,
    internalHeat: 0.018,
    magneticField: 0,
    pressureBar: 0,
    hazeOpticalDepth: 0,
    cloudOpticalDepth: 0,
    windMetersPerSecond: 0,
    waterCoverage: 0,
    groundIceShare: 0.1,
    reliefKilometers: 16,
    siteAngleDegrees: 62,
    supplyIntervalYears: 1,
    calibration: { ...NO_CALIBRATION, planetRadius: 0.84 },
  },
};

/** Drawn by the generator: a frozen sea under hydrogen, far from a white star. */
const NERAL_SEED = 2540;

function at(planet: Planet, changes: Partial<PlanetParameters>): Planet {
  return { ...planet, parameters: { ...planet.parameters, ...changes } };
}

/** Eyes are placed in the space of the house that the pictures are about: x right, z out of its front. */
const BESIDE: Setting['window'] = { from: [-7.5, 1.6, 10.5], to: [1.2, 1, 2.4], fov: 38 };
const ACROSS: Setting['window'] = { from: [4.5, 2.3, 12.5], to: [-0.9, 0.9, 3], fov: 42 };
const FACING: Setting['window'] = { from: [-1.2, 1.3, 13], to: [0.4, 1.6, 2], fov: 44 };
const FROM_THE_HEAP: Setting['town'] = { from: [70, 16, 75], to: [0, 2, -10], fov: 30 };
const FROM_THE_SIDE: Setting['town'] = { from: [-80, 9, 60], to: [0, 4, -20], fov: 28 };
const AT_THE_GABLE: Setting['town'] = { from: [-32, 1.7, 20], to: [6, 4.4, -8], fov: 38 };

type Eyes = Pick<Setting, 'town' | 'window'>;

const DAY: Record<Hour, Setting['shot']> = {
  noon: { clock: 0.5 },
  dusk: { sine: 0.075 },
  night: { sine: -0.3 },
};

function turning(planet: Planet, eyes: Eyes, dusk = DAY.dusk): World['hours'] {
  const base = { planet, seed: 3, crew: 60, year: 18, ...eyes };
  return {
    noon: { ...base, shot: DAY.noon },
    dusk: { ...base, shot: dusk },
    night: { ...base, shot: DAY.night },
  };
}

/** TRAPPIST-1e: the angle from the point below the star stands for the hour. */
function locked(planet: Planet, eyes: Eyes, angles: Record<Hour, number>): World['hours'] {
  const base = { seed: 3, crew: 60, year: 18, ...eyes, shot: {} };
  const town = (hour: Hour): Setting => ({
    ...base,
    planet: at(planet, { siteAngleDegrees: angles[hour] }),
  });
  return { noon: town('noon'), dusk: town('dusk'), night: town('night') };
}

export const WORLDS: readonly World[] = [
  {
    id: 'trappist-1e',
    hours: locked(
      findPreset('trappist-1e'),
      { town: FROM_THE_SIDE, window: ACROSS },
      { noon: 38, dusk: 81, night: 112 },
    ),
  },
  { id: 'titan', hours: turning(TITAN, { town: FROM_THE_HEAP, window: BESIDE }) },
  // The town lies in a crater. A star lower than this would leave all of it in the shade of the rim.
  { id: 'moon', hours: turning(MOON, { town: FROM_THE_SIDE, window: BESIDE }, { sine: 0.17 }) },
  {
    id: 'neral',
    // Far enough north for a low star at noon, and close to the ring of auroras.
    hours: turning(at(generatePlanet(NERAL_SEED), { siteAngleDegrees: 64 }), {
      town: AT_THE_GABLE,
      window: FACING,
    }),
  },
];

/** By day the whole globe, at dusk the line between day and night, at night a thin crescent. */
export const SPACE: Record<Hour, NonNullable<LabShot['space']>> = {
  noon: { radii: 2.5, height: 38, fromStar: 48, toMiddle: 0.86, fov: 34, shift: [0, 0] },
  dusk: { radii: 1.25, height: 50, fromStar: 104, toMiddle: 0.42, fov: 40, shift: [0.03, 0.02] },
  night: { radii: 1.9, height: 34, fromStar: 146, toMiddle: 0.72, fov: 38, shift: [0, 0] },
};

export interface Frame {
  name: string;
  world: string;
  place: FramePlace;
  hour: Hour;
  setting: Setting;
  shot: LabShot;
}

/** Frames that are also drawn for an eye that sees fields and rays, from the same place. */
const UNSEEN: readonly [FramePlace, Hour][] = [
  ['space', 'dusk'],
  ['town', 'night'],
];

/**
 * The same eye in the same place, turned toward what it now sees: up from the town, and in space
 * toward the side that the star's wind comes from, or to the rim, where rays meet the air.
 */
function towardUnseen({ setting, shot }: Frame): LabShot {
  const { parameters } = setting.planet;
  const unseen = deriveUnseen(parameters, derivePlanet(parameters));
  const sheltered = unseen.doseAt(0) < unseen.doseInSpace / 2;
  if (shot.near) {
    const { from, to, fov = 36 } = shot.near;
    const far = Math.hypot(to[0] - from[0], to[2] - from[2]);
    // Where the rays end high above the town, the eye has to look up to see it.
    const raised: typeof to = [to[0], to[1] + (sheltered ? 0.2 : 0.07) * far, to[2]];
    return { ...shot, near: { ...shot.near, to: raised, fov: fov * 1.25 } };
  }
  const edge = unseen.standoffRadii ?? 0;
  // The eye goes back until the place where the wind is held fits into the picture, or, if that
  // is too far out, until the lines close around the planet. Without a field, it only
  // goes back a little, to where the sky around the planet shows.
  const aim =
    edge > 8
      ? { radii: 2, toMiddle: 0.75, fov: 50 }
      : edge > 1
        ? { radii: 1.35 * edge, toMiddle: 1, toStar: 7, fov: 50 }
        : { radii: 1.5, toMiddle: 0.3, fov: 48 };
  return { ...shot, space: { ...shot.space!, ...aim, shift: [0, 0] } };
}

const SEEN: readonly Frame[] = WORLDS.flatMap(({ id, hours }) =>
  HOURS.flatMap((hour) =>
    PLACES.map((place): Frame => {
      const setting = hours[hour];
      const eye: LabShot =
        place === 'space' ? { space: SPACE[hour] } : { near: { ...setting[place] } };
      return {
        name: `${id}-${place}-${hour}`,
        world: id,
        place,
        hour,
        setting,
        shot: { year: setting.year, ...setting.shot, ...eye },
      };
    }),
  ),
);

export const FRAMES: readonly Frame[] = SEEN.flatMap((frame) =>
  UNSEEN.some(([place, hour]) => frame.place === place && frame.hour === hour)
    ? [
        frame,
        { ...frame, name: `${frame.name}-unseen`, shot: { ...towardUnseen(frame), unseen: true } },
      ]
    : [frame],
);
