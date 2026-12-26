import { describe, expect, it } from 'vitest';
import { readChanges, writeChanges } from '../../src/core/changes.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { checkPlanet } from '../../src/core/planet/check.ts';
import {
  auroraLatitude,
  beltDose,
  beltDoseOutside,
  cutoffGigavolts,
  deriveGiant,
  fieldShield,
  giantRadiusKilometers,
  hiddenHalfTurn,
  outsideShare,
  settle,
  steadyCompanions,
  tidalHeat,
} from '../../src/core/planet/neighbors.ts';
import { deriveSupply, hillShare, moonPeriodHours } from '../../src/core/planet/orbits.ts';
import type { PlanetParameters } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { HOURS_OUTSIDE } from '../../src/core/planet/rays.ts';
import { PRESETS, findPreset } from '../../src/core/planet/presets.ts';

const mars = findPreset('mars').parameters;
const maren = findPreset('maren').parameters;

function moonOf(
  giantMassJupiter: number,
  giantDistanceKm: number,
  massEarth: number,
  moonEccentricity = 0,
): PlanetParameters {
  return { ...mars, giantMassJupiter, giantDistanceKm, massEarth, moonEccentricity };
}
const IO = moonOf(1, 421_700, 0.015, 0.0041);
const EUROPA = moonOf(1, 670_900, 0.008, 0.0094);
const TITAN: PlanetParameters = {
  ...moonOf(0.2994, 1_221_870, 0.0225, 0.0288),
  orbitAu: 9.537,
  axialTiltDegrees: 26.7,
  siteTurnDegrees: 0,
};

/** A moon that circles at a distance given in radii of its giant. */
function moonAt(radii: number, changes: Partial<PlanetParameters> = {}): PlanetParameters {
  return {
    ...mars,
    giantMassJupiter: 3,
    giantDistanceKm: radii * giantRadiusKilometers(3),
    axialTiltDegrees: 0,
    siteAngleDegrees: 0,
    siteTurnDegrees: 0,
    ...changes,
  };
}

describe('tides', () => {
  it('heat Io, Europa, and TRAPPIST-1e as measured or modeled, and Mars not at all', () => {
    const io = tidalHeat(IO, 1821.6);
    expect(io).toBeGreaterThan(1.8);
    expect(io).toBeLessThan(2.7);
    const europa = tidalHeat(EUROPA, 1560.8);
    expect(europa).toBeGreaterThan(0.05);
    expect(europa).toBeLessThan(0.3);
    const trappist = derivePlanet(findPreset('trappist-1e').parameters).tidalHeat;
    expect(trappist).toBeGreaterThan(0.1);
    expect(trappist).toBeLessThan(0.5);
    expect(tidalHeat(mars, 3390)).toBeLessThan(1e-6);
  });

  it('fade 181 times over twice the distance', () => {
    const near = moonOf(1, 900_000, 0.01, 0.003);
    expect(tidalHeat(near, 1500)).toBeLessThan(0.05);
    const far = { ...near, giantDistanceKm: 1_800_000 };
    expect(tidalHeat(near, 1500) / tidalHeat(far, 1500)).toBeCloseTo(181.02, 1);
  });
});

describe('orbits', () => {
  it('give Titan and Io their months', () => {
    expect(Math.abs(moonPeriodHours(0.2994, 1_221_870, 0.0225) / 382.7 - 1)).toBeLessThan(0.01);
    expect(Math.abs(moonPeriodHours(1, 421_700, 0.015) / 42.5 - 1)).toBeLessThan(0.01);
  });

  it('decide when ships fly', () => {
    const supply = (orbitAu: number, homeOrbitAu = 1) =>
      deriveSupply({ ...mars, orbitAu, homeOrbitAu });
    expect(supply(1.524)?.intervalYears).toBeCloseTo(2.13, 2);
    expect(supply(1.524)?.flightDays).toBeCloseTo(259, 0);
    expect(supply(0.7233)?.intervalYears).toBeCloseTo(1.6, 2);
    expect(supply(0.7233)?.flightDays).toBeCloseTo(146, 0);
    // To Saturn, a window opens every year, sooner than the next ship is ready.
    expect(supply(9.537)?.every).toBe(2);
    expect(supply(1.524, 0)).toBeNull();
    expect(deriveSupply({ ...mars, starMassSolar: 0 })).toBeNull();
    for (let home = 0.02; home < 30; home *= 1.07) {
      const { intervalDays, intervalYears, windowDays, every } = supply(1.524, home)!;
      expect(intervalYears).toBeGreaterThanOrEqual(1.2);
      expect(intervalYears).toBeLessThanOrEqual(12);
      expect(intervalDays).toBeCloseTo(every * windowDays, 6);
    }
  });
});

describe('eclipses', () => {
  const inputs = { starlight: 1000, starKelvin: 5772, yearDays: 687 };

  /** Follows star and giant across the sky of one year, minute by minute. */
  function watched(x: number, tiltDegrees: number, turnDegrees: number) {
    const [lean, turn] = [(tiltDegrees * Math.PI) / 180, (turnDegrees * Math.PI) / 180];
    let [lost, all, days] = [0, 0, 0];
    for (let day = 0; day < 360; day += 1) {
      const sine = Math.sin(lean) * Math.sin((2 * Math.PI * (day + 0.5)) / 360);
      const cosine = Math.sqrt(1 - sine * sine);
      let dark = false;
      for (let minute = 0; minute < 2880; minute += 1) {
        const hour = -Math.PI + (2 * Math.PI * (minute + 0.5)) / 2880;
        const together = cosine * Math.cos(hour - turn);
        const hidden = together > 0 && Math.sqrt(1 - together * together) < 1 / x;
        dark ||= hidden;
        const height = Math.max(0, cosine * Math.cos(hour));
        all += height;
        if (hidden) lost += height;
      }
      if (dark) days += 1;
    }
    return { loss: lost / all, season: days / 360 };
  }

  it('take as much light as a sky that is watched for a year', () => {
    for (const [x, tilt, turn] of [
      [10.28, 0, 0],
      [10.28, 4, -75],
      [10.28, 20, 40],
      [21, 26.7, 0],
    ] as const) {
      const giant = deriveGiant(
        moonAt(x, { axialTiltDegrees: tilt, siteTurnDegrees: turn }),
        inputs,
      )!;
      const seen = watched(x, tilt, turn);
      expect(Math.abs(giant.eclipseLoss - seen.loss)).toBeLessThan(0.001);
      expect(Math.abs(giant.eclipseSeason - seen.season)).toBeLessThan(0.01);
    }
  });

  it('cost 9.7% below the giant and nothing where it never rises', () => {
    expect(deriveGiant(moonAt(10.28), inputs)?.eclipseLoss).toBeCloseTo(0.097, 3);
    const behind = deriveGiant(moonAt(10.28, { siteTurnDegrees: 100 }), inputs)!;
    expect(behind.eclipseLoss).toBe(0);
    expect(behind.heightDegrees).toBeLessThan(0);
    expect(hiddenHalfTurn(10, 0.11)).toBe(0);
  });

  it('come to Titan in a small part of its year', () => {
    const season = derivePlanet(TITAN).giant?.eclipseSeason ?? 0;
    expect(season).toBeGreaterThan(0.05);
    expect(season).toBeLessThan(0.09);
  });
});

describe('fields and belts', () => {
  it('shield an airless world as Earth shields its low orbits', () => {
    const open = (cutoff: number) => 336 * fieldShield(0, cutoff);
    expect(fieldShield(100, 0)).toBe(1);
    const cutoff = (latitude: number) =>
      cutoffGigavolts({ ...mars, magneticField: 1, siteAngleDegrees: latitude }, 6371);
    expect(open(cutoff(0))).toBeCloseTo(35, 0);
    expect(open(cutoff(45))).toBeCloseTo(129, 0);
    expect(open(cutoff(65))).toBeCloseTo(296, 0);
    // Below one bar, the rays that a field could stop have been stopped by the air.
    expect(fieldShield(1033, 14.9)).toBeGreaterThan(0.4);
  });

  it('close the outside of Io, Europa, and Ganymede, and none of Callisto', () => {
    const share = (radii: number) =>
      outsideShare(beltDoseOutside(beltDose(1, radii), 0, HOURS_OUTSIDE));
    expect(share(5.9)).toBe(0.25);
    expect(share(9.4)).toBe(0.25);
    expect(share(15)).toBe(0.25);
    expect(share(20)).toBeGreaterThan(0.9);
    expect(share(26.3)).toBe(1);
  });

  it('put the lights over 72 degrees on Earth and 42 on Ganymede', () => {
    expect(auroraLatitude({ ...mars, orbitAu: 1, magneticField: 1 }, 1)).toBeCloseTo(71.6, 1);
    const ganymede = { ...moonOf(1, 1_070_400, 0.025), orbitAu: 5.2, magneticField: 0.024 };
    expect(auroraLatitude(ganymede, 1)).toBeCloseTo(42, 0);
    expect(auroraLatitude(mars, 1)).toBeNull();
  });
});

describe('a giant', () => {
  it('that is not there changes nothing, bit for bit', () => {
    for (const { parameters } of PRESETS) {
      if (parameters.giantMassJupiter > 0) continue;
      expect(settle(parameters)).toBe(parameters);
      const small = { ...parameters, giantMassJupiter: 0.049, giantDistanceKm: 150_000 };
      expect(derivePlanet(small)).toEqual(derivePlanet(parameters));
    }
  });

  it('sets the day, and a link does not repeat it', () => {
    expect(maren.rotationHours).toBeCloseTo(59.3, 1);
    const { colony } = createExperiment(findPreset('maren'), 1);
    const before = { parameters: maren, colony };
    const text = writeChanges(before, {
      parameters: settle({ ...maren, giantDistanceKm: 900_000 }),
      colony,
    });
    expect(text).toBe('giantDistanceKm_900000');
    expect(readChanges(text, before).parameters.rotationHours).toBeCloseTo(76.4, 1);
  });

  it('loses, tears, or melts a moon in the wrong place', () => {
    const says = (parameters: PlanetParameters): string =>
      checkPlanet(settle(parameters), derivePlanet(parameters))
        .filter(({ severity }) => severity === 'impossible')
        .map(({ message }) => message)
        .join(' ');
    expect(says(maren)).toBe('');
    expect(hillShare(maren)).toBeLessThan(0.2);
    expect(says({ ...maren, giantDistanceKm: 3_000_000, orbitAu: 0.3 })).toContain(
      'pull this moon',
    );
    expect(says({ ...maren, giantDistanceKm: 150_000 })).toContain('torn into a ring');
    expect(says({ ...maren, moonEccentricity: 0.01 })).toContain('would melt');
  });
});

describe('neighbors', () => {
  it('keep their distance, or one of them is gone', () => {
    const { parameters, companions } = findPreset('trappist-1e');
    expect(steadyCompanions(parameters, companions)).toHaveLength(6);
    const close = { ...parameters, orbitAu: 0.0375 };
    expect(steadyCompanions(close, companions)).toHaveLength(5);
    const notes = checkPlanet(close, derivePlanet(close), companions);
    expect(notes.some(({ message }) => message.includes('paths of two planets'))).toBe(true);
  });
});
