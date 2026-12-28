import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { courseOn, LAYER_DAYS } from '../../src/core/planet/weather-course.ts';
import { RandomStream } from '../../src/core/random.ts';
import type { Vector } from '../../src/view/terrain.ts';
import { buildCloudMap, cloudFieldOf, openToward } from '../../src/view/clouds.ts';
import { createLook } from '../../src/view/look.ts';
import { frameAt } from '../../src/view/terrain.ts';
import { around, WeatherField } from '../../src/view/weather-field.ts';
import { rankOf } from '../../src/view/weather-ranks.ts';
import { knownStorms, stormCover, stormDepthOn, type StormRecord } from '../../src/view/weather.ts';
import { planetNamed } from '../../tools/look/from-orbit.ts';

/** From worlds with a third of the sky under clouds up to those that are closed all around. */
const NAMES = ['maren', 'undine', 'trappist-1e', 'r18', 'r24', 'r32', 'r43', 'r244'];
const STORM = { startDay: 200, endDay: 226, opticalDepth: 4 };
const record = (storms: readonly (typeof STORM)[]): StormRecord =>
  ({ environment: { storms } }) as unknown as StormRecord;

function skyOf(name: string, storms: readonly (typeof STORM)[] = []) {
  const planet = planetNamed(name);
  const { parameters } = planet;
  const facts = derivePlanet(parameters);
  const look = createLook(planet, facts);
  const frame = frameAt([0.6, 0.36, Math.sqrt(1 - 0.6 ** 2 - 0.36 ** 2)], look.radius);
  const { kind, ranks } = buildCloudMap(look, parameters, facts, frame, 1)!;
  const on = (day: number, seed = 1): WeatherField => {
    const key = [...kind.key, seed];
    const courses = knownStorms(look, record(storms), day).flatMap(
      (storm) => courseOn(key, parameters, facts, kind.winds, storm, day) ?? [],
    );
    return new WeatherField({ ...kind, key }, day, courses, ranks);
  };
  return { look, on, edge: 1 - look.cloud.coverage, frame, winds: kind.winds };
}
const skies = new Map(NAMES.map((name) => [name, skyOf(name, [STORM])]));

/** Directions that are spread evenly over a planet. */
const PLACES = Array.from({ length: 400 }, (_, i): Vector => {
  const y = 1 - (2 * (i + 0.5)) / 400;
  return around([Math.sqrt(1 - y * y), y, 0], i * 2.39996);
});

describe('the weather of a day', () => {
  it('is the same, whoever asks and in whatever order', () => {
    for (const [name, { on }] of skies) {
      const seen = (day: number): number[] => PLACES.slice(0, 60).map((at) => on(day).normalAt(at));
      const days = [812.25, 204.5, 3, 227.75];
      const once = days.map(seen);
      expect(days.toReversed().map(seen).toReversed(), name).toEqual(once);
    }
  });

  it('never leaps from one moment to the next', () => {
    const random = new RandomStream('moments');
    const step = 1e-4;
    for (const [name, { on }] of skies) {
      const days = [
        // Where layers, lows, and storms begin and end.
        ...[0, 1, 2, 3].map((half) => 300 + (half * LAYER_DAYS) / 2),
        ...[200, 226, 200.5, 228],
        ...Array.from({ length: 24 }, () => random.between(0, 900)),
      ];
      for (const day of days) {
        const [before, after] = [on(day - step / 2), on(day + step / 2)];
        for (const at of PLACES.slice(0, 80)) {
          const moved = Math.abs(after.normalAt(at) - before.normalAt(at));
          // At a week in an hour, this step takes a twentieth of a second.
          expect(moved, `${name} on ${day} at ${at.join()}`).toBeLessThan(0.02);
        }
      }
    }
  });

  it('changes within some days, and is another one for another luck', () => {
    const { on } = skies.get('maren')!;
    const likeness = (a: WeatherField, b: WeatherField): number => {
      const [x, y] = [a, b].map((field) => PLACES.map((at) => field.normalAt(at)));
      return x!.reduce((sum, value, i) => sum + value * y![i]!, 0) / PLACES.length;
    };
    const today = on(500);
    expect(likeness(today, on(500.1))).toBeGreaterThan(0.8);
    expect(likeness(today, on(500 + 1.5 * LAYER_DAYS))).toBeLessThan(0.35);
    expect(likeness(today, on(500, 2))).toBeLessThan(0.35);
  });

  it('keeps the share of the sky under clouds, over many days', () => {
    for (const [name, { on, edge }] of skies) {
      let covered = 0;
      const days = 40;
      for (let i = 0; i < days; i += 1) {
        const field = on(1000 + i * 17.3);
        for (const at of PLACES) if (rankOf(field.normalAt(at)) > edge) covered += 1;
      }
      const share = covered / days / PLACES.length;
      expect(Math.abs(share - (1 - edge)), name).toBeLessThan(0.03);
    }
  });

  it('gives a town open days, gray days, and everything between', () => {
    const { on, edge } = skies.get('maren')!;
    const days = Array.from({ length: 200 }, (_, i) => 1000 + i * 1.7);
    const above = days.map((day) => {
      const field = on(day);
      return rankOf(field.normalAt(field.town.up)) - edge;
    });
    const share = (test: (value: number) => boolean): number =>
      above.filter(test).length / days.length;
    expect(share((value) => value < -0.1)).toBeGreaterThan(0.2);
    expect(share((value) => value > 0.15)).toBeGreaterThan(0.15);
    expect(share((value) => value > -0.1 && value < 0.15)).toBeGreaterThan(0.1);
  });
});

describe('a storm of the record in the weather', () => {
  it('closes the sky over the town for as long as the record darkens it', () => {
    for (const [name, { on, look, edge }] of skies)
      for (const seed of [1, 2, 3])
        for (let day = 200; day < 245; day += 0.25) {
          const cover = stormCover(look, stormDepthOn(record([STORM]), day));
          if (cover < 0.85) continue;
          const field = on(day, seed);
          expect(
            rankOf(field.normalAt(field.town.up)),
            `${name}, luck ${seed}, day ${day}`,
          ).toBeGreaterThan(edge + 0.05);
        }
  });

  it('leaves the weather of all other days alone', () => {
    for (const name of NAMES) {
      const calm = skyOf(name);
      const { on } = skies.get(name)!;
      for (const day of [150, 199.99, 270])
        for (const at of PLACES.slice(0, 40))
          expect(on(day).normalAt(at), `${name} ${day}`).toBe(calm.on(day).normalAt(at));
    }
  });

  it('is forgotten only once nothing is left to see of it', () => {
    // Fast weather, and the slowest there is. The last lows leave turned air behind them.
    for (const name of [...NAMES, 'r49', 'r328']) {
      const { on } = skies.get(name) ?? skyOf(name, [STORM]);
      let [there, gone] = [STORM.endDay, STORM.endDay + 60];
      expect(on(gone).courses, name).toEqual([]);
      while (gone - there > 1e-3) {
        const middle = (there + gone) / 2;
        if (on(middle).courses.length > 0) there = middle;
        else gone = middle;
      }
      const [before, after] = [on(there), on(gone)];
      for (const at of PLACES)
        expect(
          Math.abs(after.normalAt(at) - before.normalAt(at)),
          `${name} on ${gone}`,
        ).toBeLessThan(0.02);
    }
  });

  it('does not tell its end before that has come', () => {
    const { on } = skies.get('maren')!;
    const longer = skyOf('maren', [{ ...STORM, endDay: 290 }]);
    for (const day of [201, 214.5, 225.9])
      for (const at of PLACES.slice(0, 40))
        expect(on(day).normalAt(at)).toBe(longer.on(day).normalAt(at));
  });

  it('opens no sky that is closed all around the planet', () => {
    for (const name of ['r18', 'r24', 'r43']) {
      const { on, edge } = skies.get(name)!;
      const calm = skyOf(name);
      for (const day of [202, 210, 219]) {
        const [stormy, usual] = [on(day), calm.on(day)];
        for (const at of PLACES)
          expect(rankOf(stormy.normalAt(at)), `${name} ${day}`).toBeGreaterThan(
            Math.min(rankOf(usual.normalAt(at)), edge) - 0.05,
          );
      }
    }
  });
});

describe('the weather of a whole planet', () => {
  it('has no tear along the rim of a low', () => {
    for (const name of ['maren', 'undine', 'r244']) {
      const field = skies.get(name)!.on(210);
      const STEP = 1e-4;
      let steepest = 0;
      for (const longitude of [0.4, 1.7, 3.1, 4.6]) {
        const at = (latitude: number): number =>
          field.rawAt(around([Math.cos(latitude), Math.sin(latitude), 0], longitude));
        let last = at(-1.2);
        for (let latitude = -1.2 + STEP; latitude < 1.2; latitude += STEP) {
          const next = at(latitude);
          steepest = Math.max(steepest, Math.abs(next - last));
          last = next;
        }
      }
      // Where lows squeeze the weather, it rises by 200 per radian, so by 0.02 here. A tear is a step
      // of 0.08, however close two places are.
      expect(steepest, name).toBeLessThan(0.04);
    }
  });

  it('leaves out what a small picture could not show', () => {
    const planet = planetNamed('maren');
    const { parameters } = planet;
    const field = cloudFieldOf(createLook(planet, derivePlanet(parameters)), parameters);
    const differs = PLACES.map((at) => Math.abs(field(at, 0.05) - field(at)));
    expect(Math.max(...differs)).toBeGreaterThan(0.02);
    expect(Math.max(...differs)).toBeLessThan(0.4);
  });
});

describe('openToward', () => {
  const { on, look, frame, winds } = skies.get('maren')!;
  const day = 211;
  const field = on(day);
  const rankAt = ([a, b, c]: Vector): number =>
    rankOf(
      field.normalAt(
        around(
          [0, 1, 2].map(
            (i) => frame.east[i]! * a + frame.up[i]! * b + frame.south[i]! * c,
          ) as unknown as Vector,
          -winds.drift * day,
        ),
      ),
    );

  it('lets no star through a closed storm, and a low one in where the sky is open', () => {
    expect(openToward(rankAt, look, [0, 1, 0])).toBeLessThan(0.05);
    const low = Array.from({ length: 16 }, (_, i) => {
      const angle = (i * Math.PI) / 8;
      return openToward(rankAt, look, [Math.sin(angle), 0.001, Math.cos(angle)]);
    });
    expect(Math.min(...low)).toBeLessThan(0.2);
    expect(Math.max(...low)).toBeGreaterThan(0.3);
  });
});
