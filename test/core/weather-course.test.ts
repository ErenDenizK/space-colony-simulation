import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import {
  bandFront,
  courseOn,
  LAYER_DAYS,
  layersOn,
  lowsOn,
  windsOf,
  type Course,
  type KnownStorm,
} from '../../src/core/planet/weather-course.ts';
import { passedOver, turnedBy } from '../../src/core/planet/weather-systems.ts';

const worlds = PRESETS.map(({ id, parameters }) => {
  const facts = derivePlanet(parameters);
  return { id, parameters, facts, winds: windsOf(parameters, facts, 0.4, 1) };
});
type World = (typeof worlds)[number];

const courseOf = (
  { parameters, facts, winds }: World,
  storm: KnownStorm,
  day: number,
  luck = 1,
): Course | null => courseOn(['course', luck], parameters, facts, winds, storm, day);

describe('the layers of the weather', () => {
  it('come and go without a leap, and always hold as much weather together', () => {
    let before = layersOn(99.999);
    for (let day = 100; day < 100 + 3 * LAYER_DAYS; day += 0.001) {
      const now = layersOn(day);
      expect(now[0].weight ** 2 + now[1].weight ** 2).toBeCloseTo(1, 9);
      now.forEach((layer, i) => {
        const last = before[i]!;
        // One that gives way to another is not there at that moment.
        if (layer.number !== last.number) expect(last.weight + layer.weight).toBeLessThan(0.002);
        else expect(Math.abs(layer.weight - last.weight)).toBeLessThan(0.001);
      });
      before = now;
    }
  });
});

describe('the lows of a planet', () => {
  it('are the same on a day, whoever asks and in whatever order', () => {
    for (const { id, parameters, winds } of worlds) {
      const on = (day: number): unknown => lowsOn([id, 7], parameters, winds, day);
      const days = [3.2, 5000.71, 40, 0];
      const once = days.map(on);
      expect(days.toReversed().map(on).toReversed(), id).toEqual(once);
      expect(lowsOn([id, 8], parameters, winds, 40), id).not.toEqual(once[2]);
    }
  });
});

describe('the course of a storm', () => {
  const begins = 400;
  const ends = 440;
  const without: KnownStorm = { begins, comes: 401.2, leaves: null };
  const ended: KnownStorm = { ...without, leaves: { ends, day: 446 } };

  it('is not known before its first day, and tells nothing of its last one', () => {
    for (const world of worlds) {
      expect(courseOf(world, without, begins - 0.01), world.id).toBeNull();
      for (const day of [400.1, 403, 420, 439.99, 440])
        expect(courseOf(world, ended, day), `${world.id} ${day}`).toEqual(
          courseOf(world, without, day),
        );
    }
  });

  it('comes to the town on its day, stands over it, and leaves downwind', () => {
    for (const world of worlds) {
      const on = (day: number): Course => courseOf(world, ended, day)!;
      expect(on(400.5).ahead, world.id).toBeLessThan(0);
      expect(on(401.2).ahead, world.id).toBeCloseTo(0, 6);
      for (let day = 402.2; day < ends; day += 0.5) {
        expect(on(day).ahead, `${world.id} ${day}`).toBeGreaterThan(0.5);
        expect(on(day).behind, `${world.id} ${day}`).toBeLessThan(-1.5);
      }
      expect(on(446).behind, world.id).toBeCloseTo(0, 6);
      expect(courseOf(world, ended, 480), world.id).toBeNull();
    }
  });

  it('sends one low after the other past the town for as long as it lasts', () => {
    const maren = worlds.find(({ id }) => id === 'maren')!;
    for (let day = 404; day < ends; day += 0.25) {
      const near = courseOf(maren, without, day)!.lows.filter(({ ahead }) => Math.abs(ahead) < 1.6);
      expect(near.length, `${day}`).toBeGreaterThan(0);
    }
  });

  it('never leaps', () => {
    const step = 0.002;
    for (const world of worlds) {
      let last = courseOf(world, ended, begins)!;
      for (let day = begins + step; day < 470; day += step) {
        const now = courseOf(world, ended, day);
        if (!now) break;
        const near = `${world.id} ${day}`;
        expect(Math.abs(now.strength - last.strength), near).toBeLessThan(0.02);
        expect(Math.abs(now.behind - last.behind), near).toBeLessThan(0.02);
        expect(Math.abs(now.ahead - last.ahead), near).toBeLessThan(0.02);
        // Lows come and go only where nothing is to be seen of them.
        const seen = (course: Course): number =>
          course.lows.reduce((sum, { strength }) => sum + strength, 0);
        expect(Math.abs(seen(now) - seen(last)), near).toBeLessThan(0.02);
        last = now;
      }
    }
  });
});

describe('bandFront', () => {
  it('leaves the part of a shower over the town as it is, wherever its low travels', () => {
    for (const world of worlds) {
      const course = courseOf(world, { begins: 10, comes: 11, leaves: null }, 17.3)!;
      for (const days of [0, 0.1, 0.4]) {
        const { front } = bandFront([course], course.front, course.way, days);
        for (const part of [-0.3, 0.4, 1.1])
          expect(passedOver(front, 0, 0, turnedBy(part)), world.id).toBeCloseTo(part, 4);
      }
    }
  });
});
