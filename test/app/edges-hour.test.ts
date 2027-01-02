import { describe, expect, it } from 'vitest';
import { lightOfDay } from '../../src/app/edges/hour.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';

const lightsOf = (id: string): number[] => {
  const { parameters } = PRESETS.find((one) => one.id === id)!;
  const light = lightOfDay(parameters, derivePlanet(parameters));
  return [...light.matchAll(/\/ ([\d.]+)\)/g)].map(([, share]) => Number(share));
};

describe('the strip of the hour', () => {
  it.each(
    PRESETS.filter(({ parameters }) => {
      const { star } = derivePlanet(parameters);
      return star && !parameters.tidallyLocked;
    }).map(({ id }) => id),
  )('is dark at midnight and brightest at noon on %s', (id) => {
    const lights = lightsOf(id);
    const noon = lights[(lights.length - 1) / 2]!;
    expect(noon).toBe(Math.max(...lights));
    expect(lights[0]).toBe(Math.min(...lights));
    expect(lights.at(-1)).toBe(lights[0]);
    expect(noon).toBeGreaterThan(lights[0]! + 0.3);
  });
});
