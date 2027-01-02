import { describe, expect, it } from 'vitest';
import {
  eclipseInWords,
  forPeople,
  lightInWords,
  tideInWords,
  whyDay,
  type Known,
} from '../../src/app/edges/reasons.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';

const reasonOn = (id: string): string => {
  const { parameters } = findPreset(id);
  return whyDay(parameters, derivePlanet(parameters));
};

describe('why a day is as long as it is', () => {
  it('follows from what the planet does, and not from its name', () => {
    expect(reasonOn('mars')).toBe('Once around itself is one day: 24.7 hours');
    expect(reasonOn('maren')).toBe('Once around the giant is one day: 60.1 hours');
    expect(reasonOn('venus')).toContain('The wind carries the town around');
    expect(reasonOn('trappist-1e')).toContain('always faces the star');
    expect(reasonOn('starless')).toBe('No star, so no day');
  });

  it('tells a turn and a day apart where the world turns slowly', () => {
    const { parameters } = findPreset('mars');
    const slow = { ...parameters, rotationHours: 1408, orbitAu: 0.387 };
    const words = whyDay(slow, derivePlanet(slow));
    expect(words).toContain('Once around itself takes 2 months');
    expect(words).toContain('from noon to noon it is 6 months');
  });

  it('has words for every imagined world, and no number that means nothing', () => {
    const planets = [...PRESETS, ...Array.from({ length: 300 }, (_, i) => generatePlanet(i + 1))];
    for (const { parameters } of planets) {
      const facts = derivePlanet(parameters);
      const words = [
        whyDay(parameters, facts),
        lightInWords(facts),
        eclipseInWords(facts) ?? 'none',
      ];
      for (const one of words) expect(one).not.toMatch(/NaN|Infinity|undefined|^$/);
    }
  });
});

describe('what a moved orbit means for the people', () => {
  const at = (id: string, orbitAu?: number): Known => {
    const { parameters } = findPreset(id);
    const moved = { ...parameters, orbitAu: orbitAu ?? parameters.orbitAu };
    return [moved, derivePlanet(moved)];
  };

  it('tells what has become true, and not what held before', () => {
    const before = at('undine');
    expect(forPeople(before)).toContain('only sea');
    const near = forPeople(at('undine', 0.3), before);
    expect(near).toMatch(/°C outside/);
    expect(near).not.toBe(forPeople(before));
  });

  it('says nothing of a pull that nobody feels', () => {
    expect(tideInWords(at('mars')[1])).toBeNull();
    expect(tideInWords(at('maren')[1])).toMatch(/lifts the sea by \d/);
  });
});
