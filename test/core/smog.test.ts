import { describe, expect, it } from 'vitest';
import { lerp } from '../../src/core/math.ts';
import { smallBodyFactor } from '../../src/core/planet/body.ts';
import { checkPlanet } from '../../src/core/planet/check.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { NO_CALIBRATION, type PlanetParameters } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS, findPreset } from '../../src/core/planet/presets.ts';
import { NO_SMOG, smogDepthAt } from '../../src/core/planet/smog.ts';
import { createLook } from '../../src/view/look.ts';
import { evenSmog } from '../../src/view/smog.ts';

const TITAN = findPreset('titan').parameters;
const titan = derivePlanet(TITAN);

const PLUTO: PlanetParameters = {
  ...TITAN,
  orbitAu: 39.48,
  eccentricity: 0.2488,
  axialTiltDegrees: 119.6,
  rotationHours: 153.29,
  massEarth: 0.00218,
  waterShare: 0.33,
  internalHeat: 0.003,
  pressureBar: 0.3,
  air: { co2: 0, n2: 0.995, o2: 0, h2: 0, ch4: 0.005 },
  cloudOpticalDepth: 0,
  siteAngleDegrees: 25,
  calibration: NO_CALIBRATION,
};

/** Earth as it may have been, with so much methane for each molecule of carbon dioxide. */
function earlyEarth(perCarbonDioxide: number): PlanetParameters {
  const co2 = 0.01;
  const ch4 = co2 * perCarbonDioxide;
  return {
    ...findPreset('mars').parameters,
    orbitAu: 1.12,
    massEarth: 1,
    ironShare: 0.33,
    internalHeat: 0.2,
    pressureBar: 1,
    air: { co2, n2: 1 - co2 - ch4, o2: 0, h2: 0, ch4 },
    waterCoverage: 0.8,
    cloudOpticalDepth: 3,
    calibration: NO_CALIBRATION,
  };
}

function within(value: number, expected: number, share: number): void {
  expect(value).toBeGreaterThan(expected * (1 - share));
  expect(value).toBeLessThan(expected * (1 + share));
}

describe('Titan', () => {
  it('comes out as the probe found it', () => {
    within(titan.radiusKilometers, 2575, 0.01);
    within(titan.gravity, 1.352, 0.01);
    within(titan.surfacePressureBar, 1.467, 0.007);
    expect(Math.abs(titan.surfaceKelvin - 93.65)).toBeLessThan(1.5);
    expect(checkPlanet(TITAN, titan)).toEqual([]);
    // The year is long, but the air is heavy, so the seasons hardly change its warmth.
    expect(titan.site.seasons.swingKelvin).toBeLessThan(5);
  });

  it('has its smog from methane and starlight, and nobody typed it in', () => {
    expect(TITAN.hazeOpticalDepth).toBe(0);
    expect(Math.abs(smogDepthAt(titan.smog, 550) - 4.3)).toBeLessThan(0.3);
    expect(Math.abs(smogDepthAt(titan.smog, 531) - 4.5)).toBeLessThan(0.4);
    expect(Math.abs(smogDepthAt(titan.smog, 939) - 2)).toBeLessThan(0.3);
    const [red, green, blue] = titan.smog.scattered;
    expect(red).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(blue);
  });

  it('needs a mask outside but no pressure suit, and stands on ice', () => {
    expect(titan.site.suit).toBe('mask');
    expect(titan.iceBedrock).toBe(true);
    expect(titan.water).toBe('ice');
    expect(derivePlanet(findPreset('mars').parameters).site.suit).toBe('pressure');
  });
});

describe('smog', () => {
  it('needs methane, light, and air without oxygen', () => {
    const air = TITAN.air;
    expect(derivePlanet({ ...TITAN, air: { ...air, ch4: 0 } }).smog).toEqual(NO_SMOG);
    expect(derivePlanet({ ...TITAN, air: { ...air, o2: 0.002 } }).smog).toEqual(NO_SMOG);
    expect(derivePlanet({ ...TITAN, starMassSolar: 0 }).smog).toEqual(NO_SMOG);
    expect(derivePlanet(earlyEarth(0.049)).smog).toEqual(NO_SMOG);
    for (const planet of PRESETS) {
      if (planet.id !== 'titan') expect(derivePlanet(planet.parameters).smog).toEqual(NO_SMOG);
    }
  });

  it('forms under carbon dioxide where it did in the laboratory', () => {
    const depth = (ratio: number): number => derivePlanet(earlyEarth(ratio)).smog.opticalDepth[1];
    expect(Math.abs(depth(0.2) - 0.4)).toBeLessThan(0.2);
    expect(Math.abs(depth(1) - 1.1)).toBeLessThan(0.3);
  });

  it('gives Pluto a thin blue haze by the same rule', () => {
    const pluto = derivePlanet(PLUTO);
    const [, green, blue] = pluto.smog.opticalDepth;
    // Measured are 0.28 to 0.35% of methane and a depth of 0.013 to 0.018.
    within(pluto.air.ch4, 0.0031, 0.2);
    expect(green).toBeGreaterThan(0.01);
    expect(green).toBeLessThan(0.03);
    expect(blue / green).toBeGreaterThan(1.8);
    within(pluto.surfacePressureBar, 1.05e-5, 0.4);
  });

  it('changes step by step with methane, light, water, and weight', () => {
    const smooth = (
      of: (share: number) => PlanetParameters,
      grows: boolean,
      step = 0.045,
    ): void => {
      const depths = Array.from(
        { length: 201 },
        (_, i) => derivePlanet(of(i / 200)).smog.opticalDepth[1],
      );
      const most = Math.max(...depths);
      expect(most).toBeGreaterThan(0.5);
      for (let i = 1; i < depths.length; i += 1) {
        const change = depths[i]! - depths[i - 1]!;
        expect(Math.abs(change)).toBeLessThan(step * most);
        if (grows) expect(change).toBeGreaterThanOrEqual(0);
      }
    };
    // Without carbon dioxide, a trace of methane is enough, so the first drop of it is a real step.
    smooth((share) => ({ ...TITAN, air: { ...TITAN.air, ch4: lerp(0.001, 0.12, share) } }), true);
    // With carbon dioxide, the share of methane decides.
    smooth((share) => earlyEarth(share), true);
    smooth((share) => ({ ...TITAN, orbitAu: 12 - 6 * share }), true);
    // Here ice gives way to rain within a few steps, and rain washes the air.
    smooth((share) => ({ ...earlyEarth(1), waterCoverage: share }), false, 0.09);
    smooth((share) => ({ ...TITAN, massEarth: lerp(0.02, 0.3, share) }), false);
  });

  it('is orange over the ground of Titan, in the colors that the picture gets', () => {
    const planet = findPreset('titan');
    const look = createLook(planet, titan);
    const depth = look.haze.extinction.map((each) => each * look.haze.scaleHeight);
    const { opticalDepth, albedo } = evenSmog(titan);
    opticalDepth.forEach((each, i) => within(depth[i]!, each, 0.001));
    albedo.forEach((each, i) => within(look.haze.albedo[i]!, each, 0.001));
    // It hangs about three times as high as the gas.
    within(look.haze.scaleHeight / look.gas.scaleHeight, 65 / 21, 0.05);
  });
});

describe('small bodies', () => {
  const radiusOf = (changes: Partial<PlanetParameters>): number =>
    derivePlanet({ ...findPreset('mars').parameters, pressureBar: 0, ...changes }).radiusKilometers;

  it('come out at their size without a calibration', () => {
    const bare = { calibration: NO_CALIBRATION };
    within(radiusOf(bare), 3389.5, 0.01);
    within(radiusOf({ ...bare, massEarth: 0.0123, ironShare: 0.02 }), 1737, 0.04);
    within(radiusOf({ ...bare, massEarth: 0.0553, ironShare: 0.65 }), 2440, 0.04);
    within(
      radiusOf({ ...bare, massEarth: 0.00804, ironShare: 0.15, waterShare: 0.08 }),
      1561,
      0.04,
    );
    within(derivePlanet(PLUTO).radiusKilometers, 1188, 0.04);
  });

  it('meet the relation for planets without a jump', () => {
    expect(smallBodyFactor(0.2266)).toBeCloseTo(1, 6);
    expect(smallBodyFactor(0.2265)).toBeCloseTo(1, 3);
    expect(smallBodyFactor(1)).toBe(1);
  });
});

describe('heavy air', () => {
  it('gives Venus the warmth and pressure that probes met at the clouds', () => {
    const venus = findPreset('venus').parameters;
    const at = (siteAltitudeKilometers: number) =>
      derivePlanet({ ...venus, siteAltitudeKilometers }).site;
    expect(Math.abs(derivePlanet(venus).surfaceKelvin - 737)).toBeLessThan(5);
    expect(at(54).temperatureKelvin).toBeGreaterThan(300);
    expect(at(54).temperatureKelvin).toBeLessThan(312);
    expect(at(54).pressureBar).toBeGreaterThan(0.5);
    expect(at(54).pressureBar).toBeLessThan(0.62);
    expect(Math.abs(at(55).temperatureKelvin - 302)).toBeLessThan(6);
  });

  it('leaves drawn towns above hot ground at a height where people can live', () => {
    let seen = 0;
    for (let seed = 1; seed <= 150; seed += 1) {
      const facts = derivePlanet(generatePlanet(seed).parameters);
      if (facts.site.kind !== 'floating' || facts.surfaceKelvin < 400) continue;
      seen += 1;
      expect(facts.site.temperatureKelvin, `seed ${seed}`).toBeGreaterThan(255);
      expect(facts.site.temperatureKelvin, `seed ${seed}`).toBeLessThan(330);
    }
    expect(seen).toBeGreaterThan(6);
  });
});

describe('the wind that kites reach', () => {
  const windOf = (changes: Partial<PlanetParameters>, id = 'titan') =>
    derivePlanet({ ...findPreset(id).parameters, ...changes }).highWind;

  it('blows far above Titan, and nowhere without a star, thick air, or ground', () => {
    const wind = windOf({});
    expect(Math.abs(wind.kilometers - 30)).toBeLessThan(3);
    // Between what the ground knows and what one probe suggests. The value itself is invented.
    expect(wind.metersPerSecond).toBeGreaterThan(8);
    expect(wind.metersPerSecond).toBeLessThan(18);
    for (const id of ['mars', 'venus', 'starless']) {
      expect(windOf({}, id).metersPerSecond, id).toBe(0);
    }
  });
});
