import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { clearDayFrom, opennessOn, type Sky } from '../../src/view/clear-day.ts';
import { buildCloudMap } from '../../src/view/clouds.ts';
import { createLook } from '../../src/view/look.ts';
import { frameAt } from '../../src/view/terrain.ts';
import type { StormRecord } from '../../src/view/weather.ts';
import { planetNamed } from '../../tools/look/from-orbit.ts';

const storms = (...all: object[]): StormRecord =>
  ({ environment: { storms: all } }) as unknown as StormRecord;

function skyOf(name: string, seed: number, record = storms()): Sky {
  const planet = planetNamed(name);
  const facts = derivePlanet(planet.parameters);
  const look = createLook(planet, facts);
  const frame = frameAt([0.6, 0.36, Math.sqrt(1 - 0.6 ** 2 - 0.36 ** 2)], look.radius);
  const clouds = buildCloudMap(look, planet.parameters, facts, frame, 1);
  return { world: { look, clouds }, facts, seed, record, heading: 0.8 };
}
const isOpen = (sky: Sky, day: number): boolean => opennessOn(sky, day) >= 0.5;

describe('the day of a first visit', () => {
  it('has an open sky, and is the first one that does', () => {
    let [stayed, went] = [0, 0];
    for (const name of ['maren', 'undine', 'trappist-1e', 'r212'])
      for (let seed = 1; seed <= 12; seed += 1) {
        const sky = skyOf(name, seed);
        const day = clearDayFrom(sky, 0, 6);
        expect(day).toBeLessThanOrEqual(6);
        if (day === 0) {
          stayed += 1;
          continue;
        }
        went += 1;
        expect(isOpen(sky, day), `${name}, luck ${seed}`).toBe(true);
        for (let before = 0; before < day; before += 0.25) expect(isOpen(sky, before)).toBe(false);
      }
    // Skies are neither always open nor always closed, or this test would say nothing.
    expect(stayed).toBeGreaterThan(5);
    expect(went).toBeGreaterThan(15);
  });

  it('goes by the part of the sky that the eye sees', () => {
    const sky = skyOf('maren', 1);
    const days = Array.from({ length: 24 }, (_, i) => i / 4);
    const turned = { ...sky, heading: sky.heading + Math.PI };
    const apart = days.map((day) => Math.abs(opennessOn(sky, day) - opennessOn(turned, day)));
    expect(Math.max(...apart)).toBeGreaterThan(0.5);
  });

  it('stays the day that would be shown where no clear one is near', () => {
    const { world, ...rest } = skyOf('maren', 1);
    const closed = { ...world.look, cloud: { ...world.look.cloud, coverage: 1 } };
    expect(clearDayFrom({ ...rest, world: { ...world, look: closed } }, 3, 6)).toBe(3);
  });

  it('is the landing itself on a world without clouds', () => {
    expect(clearDayFrom(skyOf('starless', 1), 0, 6)).toBe(0);
    expect(clearDayFrom(skyOf('mars', 1), 0, 6)).toBe(0);
  });

  it('waits for the end of a storm of dust, but only if it comes soon', () => {
    const until = (endDay: number): Sky =>
      skyOf('mars', 1, storms({ startDay: -20, endDay, opticalDepth: 3 }));
    expect(clearDayFrom(until(40), 0, 6)).toBe(0);
    const day = clearDayFrom(until(-1), 0, 60);
    expect(day).toBeGreaterThan(0);
    expect(clearDayFrom(until(-1), day, 6)).toBe(day);
  });
});
