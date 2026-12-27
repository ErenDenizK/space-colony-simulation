import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { createLook, pressed, type Look, type Medium } from '../../src/view/look.ts';

const lookOf = (planet: Planet): Look => createLook(planet, derivePlanet(planet.parameters));
const depthOf = ({ extinction, scaleHeight }: Medium): number => extinction[1] * scaleHeight;
const brightness = ([red, green, blue]: readonly number[]): number =>
  0.21 * red! + 0.72 * green! + 0.07 * blue!;

describe('dust and sand of a world', () => {
  const mars = lookOf(findPreset('mars'));

  it('lets a wall of rock on Mars keep a third of its contrast across 2.5 km', () => {
    expect(Math.exp(-2_500 * mars.haze.extinction[1])).toBeGreaterThan(0.33);
  });

  it('shows the same dust in a layer as thin as the rim to an eye in space', () => {
    const inSpace = pressed(mars.haze, mars.hazeInSpace);
    expect(inSpace.scaleHeight).toBeLessThan(mars.gas.scaleHeight);
    expect(depthOf(inSpace)).toBeCloseTo(depthOf(mars.haze), 9);
  });

  it('leaves the layer alone where nothing hangs in the air', () => {
    const airless = lookOf(generatePlanet(9322));
    expect(airless.hazeInSpace).toBe(1);
    expect(airless.haze.scaleHeight).toBeLessThan(airless.gas.scaleHeight);
  });

  it('grinds dark sand from basalt, and from nothing else', () => {
    const { plain, sand, sandShare } = mars.ground;
    expect(sandShare).toBeGreaterThan(0.9);
    const darker = brightness(plain) / brightness(sand);
    expect(darker).toBeGreaterThan(2);
    expect(darker).toBeLessThan(2.5);
    // Warm water, ice, and rock without air have none of it.
    for (const planet of [findPreset('maren'), findPreset('titan'), generatePlanet(9322)])
      expect(lookOf(planet).ground.sandShare, planet.id).toBe(0);
  });
});
