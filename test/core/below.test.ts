import { describe, expect, it } from 'vitest';
import { foundColony } from '../../src/core/colony/engine.ts';
import { generatorOutput } from '../../src/core/colony/systems/power.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { describeBelow } from '../../src/core/planet/below.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { PRESETS, findPreset } from '../../src/core/planet/presets.ts';

const factsOf = (id: string) => derivePlanet(findPreset(id).parameters);

describe('molten rock below the crust', () => {
  it('lies two kilometers under Maren, and too deep to matter under the others', () => {
    expect(factsOf('maren').moltenKilometers).toBeCloseTo(2, 0);
    expect(describeBelow(factsOf('maren'))).toBe('Two kilometers down, the rock is molten.');
    for (const { id } of PRESETS) if (id !== 'maren') expect(describeBelow(factsOf(id))).toBeNull();
  });

  it('is water wherever ice reaches deeper than the heat', () => {
    const titan = findPreset('titan').parameters;
    const warm = derivePlanet({ ...titan, internalHeat: 1 });
    expect(warm.farRock!.kilometers).toBeGreaterThan(100);
    expect(describeBelow(warm)).toBe('Less than a kilometer down, the ice turns to water.');
    // Under rock, the same heat melts the rock.
    const dry = { waterShare: 0, waterCoverage: 0, groundIceShare: 0 };
    expect(describeBelow(derivePlanet({ ...titan, internalHeat: 1, ...dry }))).toContain('rock');
    for (let seed = 1; seed <= 300; seed += 1) {
      const facts = derivePlanet(generatePlanet(seed).parameters);
      if (facts.farRock) expect(describeBelow(facts) ?? '', `r${seed}`).not.toContain('rock');
    }
  });

  it('is a reason of the landing', () => {
    const reasons = (id: string) =>
      foundColony(createExperiment(findPreset(id), 1))
        .state.log.filter((event) => event.kind === 'landing')
        .flatMap(({ causes }) => causes.map((cause) => ('fact' in cause ? cause.fact : '')))
        .join(' ');
    expect(reasons('maren')).toContain('the rock is molten. A short well');
    expect(reasons('mars')).not.toContain('molten');
  });

  it('gives a strong well, but never one hotter than drills can bear', () => {
    const { maximum, output } = {
      maximum: 700,
      output: generatorOutput(factsOf('maren'), 'heat-well'),
    };
    expect(output).toBeGreaterThan(200);
    const site = factsOf('maren').site.temperatureKelvin;
    expect(output).toBeLessThanOrEqual(1.1 * (maximum - site) * (1 - site / maximum) + 1e-9);
  });
});
