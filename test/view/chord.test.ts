import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { buildAirTables } from '../../src/view/air.ts';
import { chordAt, lumaOf } from '../../src/view/chord.ts';
import { createLook } from '../../src/view/look.ts';

const planet = findPreset('trappist-1e');
const facts = derivePlanet(planet.parameters);
const look = createLook(planet, facts);
const tables = buildAirTables(look);

describe('the chord of a world', () => {
  it('gives the shade another hue than the light, and changes no brightness', () => {
    const { light, shade } = chordAt(look, tables, [1, 1, 1], 0.2);
    expect(shade[2] / shade[0]).toBeGreaterThan((2 * light[2]) / light[0]);
    expect(lumaOf(light)).toBeCloseTo(1);
    expect(lumaOf(shade)).toBeCloseTo(1);
  });
});
