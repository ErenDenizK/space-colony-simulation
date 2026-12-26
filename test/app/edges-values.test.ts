import { describe, expect, it } from 'vitest';
import { PARAMETER_DEFINITIONS } from '../../src/core/planet/parameters.ts';
import { GAS_NAMES } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { GROUPS, withShare } from '../../src/app/edges/values.ts';

const { air } = findPreset('mars').parameters;
const sum = (mix: typeof air): number => GAS_NAMES.reduce((all, gas) => all + mix[gas], 0);

describe('the panel of a world', () => {
  it('has a line for every value, and only one', () => {
    const shown = GROUPS.flatMap(({ keys }) => keys);
    expect([...shown].sort()).toEqual(PARAMETER_DEFINITIONS.map(({ key }) => key).sort());
  });
});

describe('a gas that is pulled', () => {
  it('gets its share, and the others make room in proportion', () => {
    const mix = withShare(air, 'o2', 0.4);
    expect(mix.o2).toBe(0.4);
    expect(sum(mix)).toBeCloseTo(1, 3);
    expect(mix.co2 / mix.n2).toBeCloseTo(air.co2 / air.n2, 1);
  });

  it('leaves room to something else where it was all there is', () => {
    const only = { co2: 1, n2: 0, o2: 0, h2: 0, ch4: 0 };
    expect(withShare(only, 'co2', 0.7)).toEqual({ ...only, co2: 0.7, n2: 0.3 });
    expect(withShare({ ...only, co2: 0, n2: 1 }, 'n2', 0.5)).toEqual({
      ...only,
      co2: 0.5,
      n2: 0.5,
    });
  });
});
