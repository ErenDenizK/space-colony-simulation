/** Finds combinations of parameters that nature would not allow, and says why. */

import { power } from '../math.ts';
import { GAS_NAMES, type GasName, type PlanetFacts } from './physics.ts';
import { fallenGases } from './frost.ts';
import { giantRadiusKilometers, hasGiant, steadyCompanions } from './neighbors.ts';
import { hillShare } from './orbits.ts';
import { landlessShare, steamBar } from './water.ts';
import type { Companion, PlanetParameters } from './parameters.ts';

export interface PlanetIssue {
  /** `impossible` breaks a law. `unlikely` needs a good story. `note` only explains. */
  severity: 'impossible' | 'unlikely' | 'note';
  message: string;
}

export const GAS_LABELS: Record<GasName, string> = {
  co2: 'carbon dioxide',
  n2: 'nitrogen',
  o2: 'oxygen',
  h2: 'hydrogen',
  ch4: 'methane',
};

const MOLAR_KILOGRAMS: Record<GasName, number> = {
  co2: 0.04401,
  n2: 0.02801,
  o2: 0.032,
  h2: 0.002016,
  ch4: 0.01604,
};

/** Temperature of the thin outermost air, where gas escapes (rough estimate). */
function escapeTemperature(facts: PlanetFacts): number {
  return Math.max(facts.surfaceKelvin * 0.6, 40 + 700 * Math.sqrt(facts.insolationEarth));
}

/** Escape speed divided by the speed of a gas's molecules. Below about 6, the gas is lost. */
export function gasRetention(gas: GasName, facts: PlanetFacts): number {
  const speed = Math.sqrt((3 * 8.314 * escapeTemperature(facts)) / MOLAR_KILOGRAMS[gas]);
  return (facts.escapeVelocityKms * 1000) / speed;
}

/**
 * Starlight received, relative to the most that a planet of this escape speed
 * survives with its air intact. After the cosmic shoreline of Zahnle and
 * Catling 2017 (https://arxiv.org/abs/1702.03386), anchored loosely at Mars.
 */
export function airLossPressure(facts: PlanetFacts): number {
  if (!facts.star) return 0;
  const activity = power(facts.star.luminositySolar, -0.3);
  const holds = 20 * power(facts.escapeVelocityKms / 11.19, 4);
  return (facts.insolationEarth * activity) / holds;
}

/** Years until tides stop a planet's spin relative to its star (Gladman et al. 1996). */
export function tidalLockYears(parameters: PlanetParameters, facts: PlanetFacts): number {
  if (!facts.star) return Infinity;
  const spin = 6.2832 / (12 * 3600);
  const orbit = parameters.orbitAu * 1.496e11;
  const mass = parameters.massEarth * 5.972e24;
  const radius = facts.radiusKilometers * 1000;
  const star = parameters.starMassSolar * 1.989e30;
  const inertia = 0.4 * mass * radius * radius;
  const seconds =
    ((spin * power(orbit / 1e10, 6) * inertia * 100) /
      (3 * 6.674e-11 * star * star * 0.3 * power(radius, 5))) *
    1e60;
  return seconds / 3.156e7;
}

/** Greatest height difference that rock can carry, in kilometers. */
export function highestRelief(gravity: number): number {
  return Math.min(30, 24 * (9.81 / gravity));
}

/** Lift of each cubic meter of a light gas in the surrounding air, in kilograms. */
export function liftPerCubicMeter(facts: PlanetFacts): number {
  return facts.site.airDensity * Math.max(0, 1 - 4 / facts.meanMolarMass);
}

/**
 * Distance at which a giant tears its moon apart, in kilometers. Closer in, its pull on the near
 * side outweighs what holds the moon together (derived, Roche's limit for a body that flows).
 */
export function tearingKilometers(parameters: PlanetParameters, facts: PlanetFacts): number {
  const radius = giantRadiusKilometers(parameters.giantMassJupiter);
  // Jupiter has 1.33 grams in each cubic centimeter.
  const density = (1.326 * parameters.giantMassJupiter) / power(radius / 69_911, 3);
  return 2.44 * radius * power(density / facts.densityGramsPerCubicCentimeter, 1 / 3);
}

/** What the giant would do to its moon, or the moon's ground to its people. */
function checkMoon(parameters: PlanetParameters, facts: PlanetFacts): PlanetIssue[] {
  const issues: PlanetIssue[] = [];
  if (hillShare(parameters) > 1) {
    issues.push({
      severity: 'impossible',
      message: 'So far out, the star would pull this moon away from the giant.',
    });
  }
  if (parameters.giantDistanceKm < tearingKilometers(parameters, facts)) {
    issues.push({
      severity: 'impossible',
      message: 'So close to the giant, this moon would be torn into a ring.',
    });
  }
  if (parameters.massEarth > parameters.giantMassJupiter * 0.3178) {
    issues.push({ severity: 'unlikely', message: 'Giants rarely have moons this heavy.' });
  }
  return issues;
}

/** From here on, `physics.ts` knows no sea either, however heavy the air. */
const SEA_ENDS_KELVIN = 390;

/** Most heat from tides under which the ground still carries a town, in watts per square meter. */
export const MELTING_HEAT = 3;

export function checkPlanet(
  parameters: PlanetParameters,
  facts: PlanetFacts,
  companions: readonly Companion[] = [],
): PlanetIssue[] {
  const issues: PlanetIssue[] = hasGiant(parameters) ? checkMoon(parameters, facts) : [];
  if (facts.tidalHeat > MELTING_HEAT) {
    issues.push({
      severity: 'impossible',
      message: hasGiant(parameters)
        ? 'The giant kneads this moon so hard that its ground would melt.'
        : 'The star kneads this planet so hard that its ground would melt.',
    });
  }
  if (facts.star && steadyCompanions(parameters, companions).length < companions.length) {
    issues.push({
      severity: 'note',
      message: 'At this distance the paths of two planets would cross. One of them would be gone.',
    });
  }

  for (const gas of GAS_NAMES) {
    // A trace that is left alone in the sky after all else has frozen was never the air.
    const all = facts.surfacePressureBar + facts.frostBar;
    const own = facts.air[gas] * facts.surfacePressureBar + facts.frozenBar[gas];
    if (facts.air[gas] < 0.01 || own < 0.01 * all || facts.surfacePressureBar < 1e-6) continue;
    if (gasRetention(gas, facts) < 5) {
      issues.push({
        severity: 'impossible',
        message: `This planet is too light or too warm to hold ${GAS_LABELS[gas]}. It would drift off into space.`,
      });
    }
  }

  if (facts.surfacePressureBar > 0.02 && airLossPressure(facts) > 4) {
    issues.push({
      severity: 'unlikely',
      message: 'So close to this star, a planet this size has probably lost its air.',
    });
  }

  for (const { gas, bar, leftBar, isLiquid, isHere } of fallenGases(parameters, facts)) {
    const amount = `${bar > leftBar ? 'most' : 'some'} of the ${GAS_LABELS[gas]} lies`;
    const state = isLiquid ? 'liquid' : 'frozen';
    // The mean of a planet says nothing about the side that never sees its star.
    const kelvin = parameters.tidallyLocked ? facts.site.temperatureKelvin : facts.surfaceKelvin;
    const where = isHere
      ? `At ${Math.round(kelvin)} K, ${amount} ${state} on the ground`
      : `On the night side, ${amount} ${state}`;
    issues.push({
      severity: 'note',
      message: `${where}${leftBar > 1e-4 ? '' : ', and almost none is left in the air'}.`,
    });
  }

  if (facts.site.kind === 'floating') {
    if (liftPerCubicMeter(facts) < 0.15) {
      issues.push({
        severity: 'impossible',
        message: 'The air at this height is too thin to carry a settlement.',
      });
    }
    // Nitrogen and heavier gases turn to rain long before 60 K. Hydrogen does not.
    if (facts.site.temperatureKelvin < 60 && facts.meanMolarMass > 10) {
      issues.push({
        severity: 'impossible',
        message: `At ${Math.round(facts.site.temperatureKelvin)} K, the air at this height would freeze and fall.`,
      });
    }
  }
  if (facts.site.temperatureKelvin > 420) {
    const place =
      facts.site.kind === 'floating'
        ? 'The air at this height'
        : facts.landless
          ? 'The sea'
          : 'The ground';
    issues.push({
      severity: 'impossible',
      message: `${place} is ${Math.round(facts.site.temperatureKelvin)} K hot. No machine lasts there, so nobody can settle.`,
    });
  } else if (facts.site.pressureBar > 60) {
    issues.push({
      severity: 'impossible',
      message: 'The air would crush any building of a useful size.',
    });
  }

  // Steam that presses harder than all the air lifts the sea away. Beyond the last limit, its
  // steam would hold back so much warmth that no air is heavy enough (rounded).
  const isOpen = parameters.waterCoverage > 0.05 && facts.surfaceKelvin > 273.16;
  const boils = steamBar(facts.surfaceKelvin) > facts.surfacePressureBar;
  if (isOpen && (boils || facts.surfaceKelvin > SEA_ENDS_KELVIN)) {
    issues.push({ severity: 'impossible', message: 'The seas would boil away.' });
  }

  if (facts.landless) {
    issues.push({ severity: 'note', message: 'There is no land here. The town will float.' });
  } else if (facts.water === 'sea' && landlessShare(parameters.waterShare) === 1) {
    issues.push({
      severity: 'note',
      message: 'With so much water in the planet, the sea would leave no land.',
    });
  }

  if (parameters.air.o2 > 0.05) {
    // Light splits steam, hydrogen leaves, and oxygen stays behind.
    const lostSea =
      facts.star !== null && parameters.waterCoverage < 0.1 && facts.insolationEarth > 0.9;
    const alive = facts.water === 'sea';
    issues.push({
      severity: lostSea || alive ? 'note' : 'unlikely',
      message: alive
        ? 'Something alive in the sea has to keep making this oxygen.'
        : lostSea
          ? 'This oxygen is what is left of a sea that boiled away.'
          : 'Free oxygen needs life, or a sea that was lost, to explain it.',
    });
  }

  const lockYears = tidalLockYears(parameters, facts);
  if (
    facts.star &&
    !parameters.tidallyLocked &&
    !hasGiant(parameters) &&
    lockYears < parameters.systemAgeGigayears * 1e8
  ) {
    issues.push({
      severity: 'unlikely',
      message: 'This close to its star, the planet should always show it the same face.',
    });
  }

  if (parameters.reliefKilometers > highestRelief(facts.gravity) * 1.15) {
    issues.push({
      severity: 'unlikely',
      message: 'Mountains this high would sink under their own weight.',
    });
  }
  return issues;
}
