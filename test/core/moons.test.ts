import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { traceCauses } from '../../src/core/colony/report.ts';
import { giantSystem } from '../../src/core/colony/systems/giant.ts';
import { landedShare } from '../../src/core/colony/systems/supply.ts';
import type { ColonyContext } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { checkPlanet, tearingKilometers } from '../../src/core/planet/check.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { giantRadiusKilometers, hasGiant } from '../../src/core/planet/neighbors.ts';
import { hillShare } from '../../src/core/planet/orbits.ts';
import type { Planet, PlanetParameters } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const maren = findPreset('maren');

/** An airless moon of Jupiter at a distance in radii of the giant, with nothing else changed. */
function bareMoon(radii: number): Planet {
  const parameters: PlanetParameters = {
    ...maren.parameters,
    giantMassJupiter: 1,
    giantDistanceKm: radii * giantRadiusKilometers(1),
    moonEccentricity: 0,
    massEarth: 0.02,
    pressureBar: 0,
    waterCoverage: 0,
    groundIceShare: 0.4,
    internalHeat: 0.06,
  };
  return { ...maren, parameters };
}

function live(planet: Planet, seed: number, years: number): ColonyContext {
  return runColony(createExperiment(planet, seed, { crew: 80, cargoTonnes: 900 }, years));
}

describe('a colony under a giant', () => {
  it('hears of the rays before anything is blamed on them', () => {
    const { state } = live(bareMoon(9), 1, 12);
    const told = state.log.find((event) => event.kind === 'giant' && event.weight > 0)!;
    expect(told.weight).toBe(2);
    expect(told.day).toBe(10);
    expect(told.text).toContain('machines do the work outside');
    const blaming = state.log.filter((event) =>
      event.causes.some((cause) => 'event' in cause && cause.event === told.id),
    );
    expect(blaming.length).toBeGreaterThan(0);
    for (const event of blaming) expect(event.id).toBeGreaterThan(told.id);
    const far = live(bareMoon(20), 1, 1).state.log;
    expect(far.some((event) => event.kind === 'giant' && event.weight > 0)).toBe(false);
  });

  it('gets less done outside, and more rays there', () => {
    const [near, far] = [live(bareMoon(9), 1, 2), live(bareMoon(20), 1, 2)];
    expect(near.state.labor.coverage.engineer).toBeLessThan(far.state.labor.coverage.engineer);
    const site = derivePlanet(bareMoon(9).parameters).site;
    expect(site.beltAtWorkMilliSievertPerYear).toBe(50);
    expect(derivePlanet(bareMoon(20).parameters).site.outsideShare).toBe(1);
  });

  it('sees the first eclipse once, on its day', () => {
    const eclipses = (planet: Planet) =>
      live(planet, 1, 3).state.log.filter(({ text }) => text.startsWith('The giant covers'));
    const [first, ...others] = eclipses(maren);
    expect(others).toHaveLength(0);
    expect(first!.weight).toBe(0);
    expect(first!.text).toMatch(/It is dark for \d(\.\d)? hours\.$/);
    const behind = { ...maren.parameters, siteTurnDegrees: 120 };
    expect(eclipses({ ...maren, parameters: behind })).toHaveLength(0);
  });

  it('traces a quake back to the giant, and to nothing of the kind on Mars', () => {
    const rootOf = (context: ColonyContext): string | undefined => {
      const quake = context.state.log.find((event) => event.kind === 'quake')!;
      return traceCauses(context.state, quake.id).at(-1)?.text;
    };
    expect(rootOf(live(maren, 1, 10))).toBe(
      'The giant pulls at this moon as it circles, and kneads it. That warms the ground, and it shakes the ground.',
    );
    const mars = live(findPreset('mars'), 1, 60);
    for (const event of mars.state.log)
      for (const cause of event.causes)
        if ('fact' in cause) expect(cause.fact).not.toContain('kneads');
    expect(giantSystem.writes).toEqual(['log']);
  });

  it('gets less from a ship that has to brake in the pull of the giant', () => {
    const [near, far] = [9, 26].map((radii) =>
      landedShare(derivePlanet(bareMoon(radii).parameters)),
    );
    const alone = landedShare(derivePlanet({ ...bareMoon(9).parameters, giantMassJupiter: 0 }));
    expect(near! / alone).toBeGreaterThan(0.42);
    expect(near! / alone).toBeLessThan(0.55);
    expect(far! / alone).toBeGreaterThan(0.55);
    expect(far!).toBeLessThan(alone);
    // Air does the braking for nothing.
    const airy = { ...bareMoon(9).parameters, pressureBar: 0.8 };
    expect(landedShare(derivePlanet(airy))).toBeCloseTo(
      landedShare(derivePlanet({ ...airy, giantMassJupiter: 0 })),
      6,
    );
  });
});

describe('drawn worlds', () => {
  it('hold moons that last, and neighbors that keep a world kneaded', () => {
    let moons = 0;
    let kneaded = 0;
    for (let seed = 1; seed <= 400; seed += 1) {
      const { parameters, companions = [], summary } = generatePlanet(seed);
      const facts = derivePlanet(parameters);
      if (hasGiant(parameters)) {
        moons += 1;
        expect(hillShare(parameters)).toBeLessThan(1);
        expect(parameters.giantDistanceKm).toBeGreaterThan(tearingKilometers(parameters, facts));
        expect(facts.tidalHeat).toBeLessThan(3);
        expect(summary).toMatch(/^A moon of a giant/);
      } else if (facts.tidalHeat > 0.8) {
        kneaded += 1;
        const turns = companions.map(({ orbitAu }) => {
          const ratio = Math.pow(orbitAu / parameters.orbitAu, 1.5);
          return Math.max(ratio, 1 / ratio);
        });
        expect(
          turns.some((turn) => Math.min(Math.abs(turn - 1.5), Math.abs(turn - 2)) < 0.01),
        ).toBe(true);
      }
      const issues = checkPlanet(parameters, facts, companions);
      expect(issues.filter(({ severity }) => severity === 'impossible')).toEqual([]);
    }
    expect(moons / 400).toBeGreaterThan(0.05);
    expect(moons / 400).toBeLessThan(0.12);
    expect(kneaded).toBeGreaterThan(2);
  });
});
