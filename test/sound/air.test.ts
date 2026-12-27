import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { NO_AIR, airSoundOf, delayOf, dullBy, swallowed, weakerBy } from '../../src/sound/air.ts';

const airOf = (id: string, moist = 0) => airSoundOf(derivePlanet(findPreset(id).parameters), moist);

describe('the air of Mars', () => {
  const air = airOf('mars');

  it('has two speeds of sound, about 10 m/s apart, as Perseverance found', () => {
    expect(air.slow).toBeGreaterThan(225);
    expect(air.slow).toBeLessThan(248);
    expect(air.fast - air.slow).toBeGreaterThan(3);
    expect(air.fast - air.slow).toBeLessThan(14);
  });

  it('swallows high tones after a few meters', () => {
    // The microphone lost about 40 dB at 8 kHz over 8 m. Spreading alone costs 18 of them.
    const lost = swallowed(air, 8_000) * 8 + 20 * Math.log10(8);
    expect(lost).toBeGreaterThan(33);
    expect(lost).toBeLessThan(48);
    expect(swallowed(air, 125) * 8).toBeLessThan(4);
  });

  it('makes a source of the same power about 20 dB weaker, and a wall that shakes far more', () => {
    expect(weakerBy(air, 'power')).toBeGreaterThan(17);
    expect(weakerBy(air, 'power')).toBeLessThan(24);
    expect(weakerBy(air, 'wall')).toBeCloseTo(2 * weakerBy(air, 'power'), 5);
  });
});

describe('other air', () => {
  it('carries far and clear on Titan', () => {
    const titan = airOf('titan');
    expect(titan.slow).toBeGreaterThan(185);
    expect(titan.slow).toBeLessThan(205);
    expect(weakerBy(titan, 'wall')).toBeLessThan(0);
    expect(dullBy(titan, 100)).toBeGreaterThan(dullBy(airOf('mars'), 100) * 20);
  });

  it('is almost that of Earth on Maren', () => {
    const maren = airOf('maren', 1);
    expect(maren.slow).toBeGreaterThan(330);
    expect(maren.slow).toBeLessThan(360);
    expect(Math.abs(weakerBy(maren, 'wall'))).toBeLessThan(4);
    expect(delayOf(maren, 340)).toBeCloseTo(1, 0);
  });

  it('carries nothing where there is none', () => {
    expect(NO_AIR.carries).toBe(0);
    const facts = derivePlanet(findPreset('mars').parameters);
    const none = airSoundOf({ ...facts, site: { ...facts.site, pressureBar: 0, airDensity: 0 } });
    expect(none.carries).toBe(0);
  });
});
