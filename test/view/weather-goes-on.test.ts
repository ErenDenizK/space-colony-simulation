import { UnsignedByteType, type WebGLRenderTarget } from 'three';
import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { buildCloudMap } from '../../src/view/clouds.ts';
import { createLook } from '../../src/view/look.ts';
import { frameAt } from '../../src/view/terrain.ts';
import { rankOf } from '../../src/view/weather-ranks.ts';
import { around, WeatherField } from '../../src/view/weather-field.ts';
import { WeatherMap, type Runs, type WeatherMoment } from '../../src/view/weather-map.ts';
import { planetNamed } from '../../tools/look/from-orbit.ts';

const planet = planetNamed('maren');
const facts = derivePlanet(planet.parameters);
const look = createLook(planet, facts);
const frame = frameAt([0.6, 0.36, Math.sqrt(1 - 0.6 ** 2 - 0.36 ** 2)], look.radius);
const clouds = buildCloudMap(look, planet.parameters, facts, frame, 1)!;

const at = (day: number, seconds: number, runs: Runs, seed = 1): WeatherMoment => ({
  ...{ day, seconds, runs, seed },
  stormsOn: (on) => (on > 300 ? [{ begins: 300, comes: 301, leaves: null }] : []),
});
/** Weather over the town and beside it, as a day by itself would have it. */
const PLACES = [frame.up, around(frame.up, 0.4), around(frame.up, -0.3)];
/** Directions that are spread evenly over a planet. */
const SPREAD_OUT = Array.from({ length: 1000 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 1000;
  return around([Math.sqrt(1 - y * y), y, 0], i * 2.39996);
});
const exactly = (day: number, seed = 1, earlier?: WeatherMoment['stormsOn']): number[] => {
  const map = new WeatherMap({ value: null }, 64);
  map.setWorld(clouds, facts, look.radius);
  const moment = at(day, 0, 'stands', seed);
  map.leap({ ...moment, stormsOn: earlier ?? moment.stormsOn });
  return PLACES.map((place) => map.rankAt(place));
};

/** A page that draws pictures, without a card. */
function page(first: number) {
  const map = new WeatherMap({ value: null }, 64);
  map.setWorld(clouds, facts, look.radius);
  const halves: (0 | 1 | undefined)[] = [];
  const draw = (_: unknown, __: WebGLRenderTarget, half?: 0 | 1): void => void halves.push(half);
  map.follow(at(first, 0, 'stands'));
  map.draw(draw);
  let most = 0;
  let seen = PLACES.map((place) => map.rankAt(place));
  return {
    map,
    halves,
    /** The largest change from one picture to the next since the last question. */
    leap(): number {
      const answer = most;
      most = 0;
      return answer;
    },
    show(day: number, seconds: number, runs: Runs, more: Partial<WeatherMoment> = {}): void {
      const [share, turn] = [map.share, map.turn];
      map.follow({ ...at(day, seconds, runs), ...more });
      halves.length = 0;
      if (map.isDrawing) map.draw(draw, map.stripsNow);
      // Nobody may see a half of the map while it is drawn.
      for (const half of halves) if (half !== undefined) expect(map.share).toBe(1 - half);
      expect(Math.abs(map.share - share)).toBeLessThan(0.25);
      const turned = Math.abs(Math.sin((map.turn - turn) / 2)) * 2;
      expect(turned).toBeLessThan(0.0301 * seconds + 1e-9);
      const now = PLACES.map((place) => map.rankAt(place));
      most = Math.max(most, ...now.map((value, i) => Math.abs(value - seen[i]!)));
      seen = now;
    },
    get seen() {
      return seen;
    },
  };
}

const WEEK_AN_HOUR = 7 / 3600;
const YEAR_AN_HOUR = 365 / 3600;

describe('the map of the weather', () => {
  it('keeps each number of the large map in one byte', () => {
    const { map } = page(10);
    // With two bytes, the whole page was over its limit of memory on the card.
    expect(map.texture.type).toBe(UnsignedByteType);
  });

  it('shows a day at once to whoever wants a single picture', () => {
    const map = new WeatherMap({ value: null }, 64);
    map.setWorld(clouds, facts, look.radius);
    for (const day of [320.4, 12.1]) {
      map.leap(at(day, 0, 'stands'));
      expect(map.isDrawn).toBe(false);
      map.draw(() => {});
      expect(map.isDrawn).toBe(true);
      expect(PLACES.map((place) => map.rankAt(place))).toEqual(exactly(day));
    }
  });

  it('shows the card the other half before anybody needs it, and never the one in the picture', () => {
    const map = new WeatherMap({ value: null }, 64);
    map.setWorld(clouds, facts, look.radius);
    const halves: (0 | 1 | undefined)[] = [];
    const draw = (_: unknown, __: WebGLRenderTarget, half?: 0 | 1): void => void halves.push(half);
    map.rehearse(draw);
    expect(halves, 'without a moment').toEqual([]);
    map.follow(at(12, 0, 'stands'));
    map.draw(draw);
    halves.length = 0;
    map.rehearse(draw);
    expect(halves).toEqual([1 - map.share]);
    expect([map.isDrawn, map.isDrawing]).toEqual([true, false]);
  });

  it('goes on with the clock and stays true to the day', () => {
    for (const [pace, off, leap] of [
      [WEEK_AN_HOUR, 0.02, 0.01],
      [YEAR_AN_HOUR, 0.12, 0.05],
    ] as const) {
      const shown = page(299.5);
      let day = 299.5;
      for (let picture = 0; picture < 1200; picture += 1) {
        day += pace / 30;
        shown.show(day, 1 / 30, 'lives');
        if (picture % 100 === 99)
          exactly(day).forEach((value, i) =>
            expect(Math.abs(shown.seen[i]! - value), `day ${day}`).toBeLessThan(off),
          );
      }
      expect(shown.leap()).toBeLessThan(leap);
    }
  });

  it('asks a page that rests for few pictures', () => {
    // From space, the page draws when its clock has gone on, and makes that picture finer until then.
    const shown = page(50);
    let [day, asked, last] = [50, 0, 0];
    for (let i = 0; i < 60 * 60; i += 1) {
      day += WEEK_AN_HOUR / 60;
      const isDue = i % 42 === 0;
      if (isDue || shown.map.isChanging) {
        shown.show(day, (i - last) / 60, 'lives');
        if (!isDue) asked += 1;
        last = i;
      } else shown.show(day, 0, 'lives');
    }
    expect(asked).toBeLessThan(150);
    expect(shown.leap()).toBeLessThan(0.02);
    exactly(day).forEach((value, i) => expect(Math.abs(shown.seen[i]! - value)).toBeLessThan(0.02));
  });

  it('rests with a clock that stands', () => {
    const shown = page(100);
    let day = 100;
    for (let i = 0; i < 300; i += 1) shown.show((day += WEEK_AN_HOUR / 30), 1 / 30, 'lives');
    shown.leap();
    for (let i = 0; i < 300; i += 1) shown.show(day, 1 / 30, 'stands');
    expect(shown.leap()).toBeLessThan(0.01);
    expect(shown.map.isChanging).toBe(false);
    const rests = shown.seen;
    for (let i = 0; i < 30; i += 1) shown.show(day, 1 / 30, 'stands');
    expect(shown.seen).toEqual(rests);
    exactly(day).forEach((value, i) => expect(shown.seen[i]).toBeCloseTo(value, 1));
  });

  it('melts into the sky of another luck or record while the clock stands', () => {
    const day = 100.3;
    const stormy: WeatherMoment['stormsOn'] = () => [{ begins: 90, comes: 91, leaves: null }];
    // After days that have passed slowly, the picture stands between two moments.
    for (const passes of [0, 300]) {
      const shown = page(day - passes * (WEEK_AN_HOUR / 30));
      for (let i = passes - 1; i >= 0; i -= 1)
        shown.show(day - i * (WEEK_AN_HOUR / 30), 1 / 30, 'lives');
      for (const [seed, record] of [[2], [1], [1, stormy], [1]] as const) {
        const more = { seed, ...(record && { stormsOn: record }) };
        for (let i = 0; i < 240; i += 1) shown.show(day, 1 / 30, 'stands', more);
        exactly(day, seed, record).forEach((value, i) =>
          expect(shown.seen[i], `luck ${seed}, ${passes}`).toBeCloseTo(value, 6),
        );
        expect(shown.map.isChanging).toBe(false);
      }
      expect(shown.leap()).toBeLessThan(0.08);
    }
  });

  it('melts into a day far away, and then shows exactly that', () => {
    const shown = page(100);
    for (let i = 0; i < 120; i += 1) shown.show(640.3, 1 / 30, 'stands');
    expect(shown.leap()).toBeLessThan(0.08);
    expect(shown.map.isChanging).toBe(false);
    exactly(640.3).forEach((value, i) => expect(shown.seen[i]).toBeCloseTo(value, 6));
  });

  it('melts from weather to weather while years race by, and ends on the last day', () => {
    const shown = page(0);
    let day = 0;
    // The page passes on days only now and then.
    for (let i = 0; i < 600; i += 1) {
      if (i % 3 === 0) day += 40;
      shown.show(day, 1 / 30, 'races');
    }
    expect(shown.leap()).toBeLessThan(0.08);
    for (let i = 0; i < 200; i += 1) shown.show(day, 1 / 30, 'stands');
    exactly(day).forEach((value, i) => expect(shown.seen[i]).toBeCloseTo(value, 6));
  });

  it('has caught up seconds after a page has slept', () => {
    // Such a page tells the day of now, but never that a picture has taken longer than a tenth of a second.
    for (const slept of [30, 60, 100, 3600]) {
      const shown = page(203);
      let day = 203;
      for (let i = 0; i < 930; i += 1) shown.show((day += WEEK_AN_HOUR / 30), 1 / 30, 'lives');
      shown.leap();
      day += WEEK_AN_HOUR * slept;
      shown.show(day, 0.1, 'lives');
      for (let i = 0; i < 5 * 30; i += 1) shown.show((day += WEEK_AN_HOUR / 30), 1 / 30, 'lives');
      expect(shown.leap(), `${slept}`).toBeLessThan(0.08);
      exactly(day).forEach((value, i) =>
        expect(Math.abs(shown.seen[i]! - value), `${slept}`).toBeLessThan(0.05),
      );
    }
  });

  it('keeps as many clouds halfway between two skies as those have', () => {
    // Few clouds are the first to go. The star of r263 never moves, so its skies stay alike.
    for (const name of ['r409', 'r199', 'r263', 'r175']) {
      const other = planetNamed(name);
      const its = derivePlanet(other.parameters);
      const sight = createLook(other, its);
      const map = new WeatherMap({ value: null }, 64);
      map.setWorld(buildCloudMap(sight, other.parameters, its, frame, 1)!, its, sight.radius);
      const covered = (): number =>
        SPREAD_OUT.filter((place) => map.rankAt(place) > 1 - sight.cloud.coverage).length / 1000;
      map.follow(at(20, 0, 'stands'));
      map.draw(() => {});
      let lack = 0;
      const days = 12;
      for (let day = 1; day <= days; day += 1) {
        const before = covered();
        const between: number[] = [];
        do {
          map.follow(at(20 + day * 9, 1 / 10, 'stands'));
          map.draw(() => {});
          if (Math.abs(map.share - 0.5) < 0.2) between.push(covered());
        } while (map.isChanging);
        const mean = between.reduce((sum, value) => sum + value, 0) / between.length;
        lack += (mean / ((before + covered()) / 2) - 1) / days;
      }
      expect(Math.abs(lack), name).toBeLessThan(0.15);
    }
  });

  it('keeps up with few pictures in a second', () => {
    const shown = page(50);
    let day = 50;
    for (let i = 0; i < 240; i += 1) shown.show((day += WEEK_AN_HOUR / 12), 1 / 12, 'lives');
    exactly(day).forEach((value, i) => expect(Math.abs(shown.seen[i]! - value)).toBeLessThan(0.02));
  });

  it('gives its room on the card back', () => {
    const map = new WeatherMap({ value: null }, 64);
    map.setWorld(clouds, facts, look.radius);
    map.leap(at(1, 0, 'stands'));
    let disposed = 0;
    map.draw((_, target) => {
      target.addEventListener('dispose', () => (disposed += 1));
    }, 5);
    map.setWorld(null, null, 1);
    expect(disposed).toBeGreaterThan(1);
    expect(map.isDrawn).toBe(true);
    expect(map.isChanging).toBe(false);
  });
});

it('asks for one place in far less than a millisecond', () => {
  const kind = { ...clouds.kind, key: ['pace'] };
  const field = new WeatherField(kind, 4.2, [], clouds.ranks);
  const start = performance.now();
  for (let i = 0; i < 2000; i += 1) rankOf(field.normalAt(around(frame.up, i / 100)));
  expect((performance.now() - start) / 2000).toBeLessThan(0.2);
});
