import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { dropletMicrometers, gloryOf } from '../../src/view/cloud-deck.ts';

const degrees = (radians: number): number => (radians * 180) / Math.PI;

describe('the ring of light around the shadow of a town', () => {
  it('is as wide on Venus as Venus Express saw it', () => {
    const micrometers = dropletMicrometers(derivePlanet(findPreset('venus').parameters));
    expect(micrometers).toBeCloseTo(1.2, 1);
    // It saw the ring at 11 to 13 degrees around the point opposite the sun, in violet and beyond
    // red light.
    const [red, green, blue] = gloryOf(micrometers);
    expect(degrees(green)).toBeGreaterThan(11);
    expect(degrees(green)).toBeLessThan(14);
    expect(red).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(blue);
  });

  it('is narrower over larger drops, as over clouds on Earth', () => {
    const [, green, , strength] = gloryOf(10);
    expect(degrees(green)).toBeGreaterThan(1);
    expect(degrees(green)).toBeLessThan(3);
    expect(strength).toBeGreaterThan(0);
  });

  it('is not there over crystals of ice', () => {
    expect(gloryOf(0)[3]).toBe(0);
  });
});
