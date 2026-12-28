import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { showerClimate } from '../../src/core/planet/showers.ts';
import type { Course } from '../../src/core/planet/weather-course.ts';
import { frontOf } from '../../src/core/planet/weather-systems.ts';
import { besideDay, DAY_SECONDS, LightningSky, type StormySky } from '../../src/view/lightning.ts';
import { fallingNow } from '../../src/view/rain.ts';
import { rainFactsOf } from '../../src/view/rains.ts';
import { buildWorld } from '../../src/view/world.ts';

const planet = PRESETS.find(({ id }) => id === 'maren')!;
const facts = derivePlanet(planet.parameters);
const world = buildWorld(planet, 24);
const { look, frame, clouds } = world;
const front = frontOf(planet.parameters, facts);
const { hours } = showerClimate(facts, 'water');

/** A shower that begins on day 100, `part` of which has passed. */
function skyAt(part: number, changes: Partial<StormySky> = {}): StormySky {
  const day = 100 + (part * hours) / 24;
  const wet = { rate: 20, peak: 30, begins: 2400, part, tears: 0, hours, water: 1, eaves: 1 };
  return {
    ...{ seed: 5, day, second: day * DAY_SECONDS, isLiving: true, isStill: false },
    shower: fallingNow({ ...wet, closes: 1, shown: 1 }, 'water', rainFactsOf({ facts })),
    band: { front, way: 1.2 },
    ...{ coursesOn: () => [], clouds: clouds!, frame, turn: 0 },
    ...{ radius: look.radius, base: look.cloud.base },
    ...changes,
  };
}
const parts = Array.from({ length: 3000 }, (_, i) => i / 3000);
const horizon = Math.sqrt(2 * look.radius * look.cloud.base);

describe('LightningSky', () => {
  it('shows the same flashes at a moment, whatever was asked for before', () => {
    const forward = new LightningSky(facts, 'water');
    const backward = new LightningSky(facts, 'water');
    const first = parts.map((part) => forward.at(skyAt(part)));
    const second = parts.toReversed().map((part) => backward.at(skyAt(part)));
    expect(second.reverse()).toEqual(first);
    expect(first.flat().length).toBeGreaterThan(20);
  });

  it('takes the storm of a slot from the day on which the slot begins', () => {
    // A low that grows from moment to moment, as those of the record do.
    const coursesOn = (day: number): Course[] => [
      {
        ...{ front, way: 1.2, speed: 0, behind: -1, ahead: 1, strength: 1 },
        lows: [{ ahead: 0.4, twists: [0, 1], strength: 0.4 + 0.6 * ((day * 97) % 1) }],
      },
    ];
    const asked = parts.map((part) => skyAt(part, { shower: null, band: null, coursesOn }));
    const forward = new LightningSky(facts, 'water');
    const backward = new LightningSky(facts, 'water');
    const first = asked.map((sky) => forward.at(sky));
    const second = asked.toReversed().map((sky) => backward.at(sky));
    expect(second.reverse()).toEqual(first);
    expect(first.flat().length).toBeGreaterThan(20);
  });

  it('never lets two clouds flash at once in the sky of the town', () => {
    const sky = new LightningSky(facts, 'water');
    for (const part of parts) {
      const near = sky
        .at(skyAt(part))
        .filter(({ at: [x, y, z] }) => y > -look.radius && Math.hypot(x, z) < horizon);
      expect(near.length).toBeLessThanOrEqual(1);
    }
  });

  it('keeps a stroke where it is, and lets a glow wander', () => {
    const sky = new LightningSky(facts, 'water');
    const seen = new Map<number, { strikes: boolean; places: number[] }>();
    for (const part of parts)
      for (const { at, shape, strikes } of sky.at(skyAt(part)))
        (seen.get(shape) ?? seen.set(shape, { strikes, places: [] }).get(shape)!).places.push(
          at[0],
        );
    const spans = (strikes: boolean): number[] =>
      [...seen.values()]
        .filter((one) => one.strikes === strikes && one.places.length > 3)
        .map(({ places }) => Math.max(...places) - Math.min(...places));
    expect(Math.max(...spans(true))).toBe(0);
    expect(Math.max(...spans(false))).toBeGreaterThan(100);
  });

  it('goes by the seconds of the visitor while the calendar stands', () => {
    const sky = new LightningSky(facts, 'water');
    const lit = Array.from({ length: 600 }, (_, i) =>
      sky.at(skyAt(0.4, { isLiving: false, second: 5000 + i / 10 })),
    );
    expect(lit.some((one) => one.length > 0)).toBe(true);
    expect(lit.some((one) => one.length === 0)).toBe(true);
  });

  it('only glows softly for somebody who wants no flashes', () => {
    const sky = new LightningSky(facts, 'water');
    const bright = Array.from({ length: 300 }, (_, i) =>
      sky
        .at(skyAt(0.4, { isLiving: false, isStill: true, second: 5000 + i / 10 }))
        .reduce((sum, { power }) => sum + power, 0),
    );
    expect(Math.max(...bright)).toBeGreaterThan(0);
    bright.slice(1).forEach((now, i) => expect(Math.abs(now - bright[i]!)).toBeLessThan(0.02));
  });

  it('stays dark where no drop of water falls', () => {
    const titan = derivePlanet(PRESETS.find(({ id }) => id === 'titan')!.parameters);
    expect(new LightningSky(titan, 'methane').color).toBeNull();
    expect(new LightningSky(facts, null).at(skyAt(0.4))).toEqual([]);
  });
});

describe('besideDay', () => {
  it('leaves a flash whole by night, and little of it under an open sky by day', () => {
    expect(besideDay(-0.5, 0)).toBe(1);
    expect(besideDay(0.8, 0)).toBeLessThan(0.1);
    expect(besideDay(0.8, 1)).toBeGreaterThan(0.4);
  });
});
