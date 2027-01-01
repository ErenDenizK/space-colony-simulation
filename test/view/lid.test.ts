import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { buildAirTables } from '../../src/view/air.ts';
import {
  brighterOn,
  dampUnder,
  deepOver,
  drawnUnder,
  gloomAfter,
  lampsBy,
  lampsByDay,
  letsBy,
  LID,
  luxOf,
  mistGlow,
  NO_LID,
  paneOf,
  poolOver,
  shineOf,
  tintOf,
  waterBehind,
} from '../../src/view/lid.ts';
import { createLook, type Look } from '../../src/view/look.ts';
import type { Vector } from '../../src/view/terrain.ts';

const lookOf = (id: string): Look => {
  const planet = PRESETS.find((one) => one.id === id)!;
  return createLook(planet, derivePlanet(planet.parameters));
};
const maren = lookOf('maren');
const CLOSED = (): number => 1;
const OPEN = (): number => 0;

describe('lampsBy', () => {
  it('leaves lamps off on a bright day and has all of them on in the dark', () => {
    expect(lampsBy(20_000)).toBe(0);
    expect(lampsBy(10_000)).toBeCloseTo(0, 6);
    expect(lampsBy(2500)).toBeCloseTo(1, 6);
    expect(lampsBy(0)).toBe(1);
  });

  it('switches on more of them the darker it gets', () => {
    const lamps = [9000, 7000, 5000, 4000, 3000].map(lampsBy);
    lamps.slice(1).forEach((now, i) => expect(now).toBeGreaterThan(lamps[i]!));
  });

  it('gives way to the habits of the evening once the star has set', () => {
    expect(lampsByDay(500, 0.5)).toBe(1);
    expect(lampsByDay(500, -0.1)).toBe(0);
  });

  it('never lets lamps go out where it gets darker and no evening comes', () => {
    // From the day side of a locked world over its edge into the night, light only gets less.
    const places = [0.2, 0.1, 0.05, 0, -0.03, -0.06, -0.2];
    const look = lookOf('trappist-1e');
    const tables = buildAirTables(look);
    const lamps = places.map((sine) => lampsByDay(luxOf(look, tables, sine, 0, 1), sine, false));
    lamps.slice(1).forEach((now, i) => expect(now).toBeGreaterThanOrEqual(lamps[i]! - 1e-9));
    expect(lamps.at(-1)).toBe(1);
    // A world without a star is such a place as well.
    expect(lampsByDay(0, 0, false)).toBe(1);
  });
});

describe('luxOf', () => {
  const noon = (id: string, closed: number, lets: number): number => {
    const look = lookOf(id);
    return luxOf(look, buildAirTables(look), 0.6, closed, lets);
  };

  it('needs no lamp at noon under an open sky, near its star', () => {
    for (const id of ['maren', 'mars']) expect(lampsBy(noon(id, 0, 1))).toBeLessThan(0.05);
  });

  it('asks for lamps at noon under the deepest deck, and always under the smog of Titan', () => {
    expect(lampsBy(noon('maren', 1, letsBy(1)))).toBeGreaterThan(0.9);
    expect(noon('titan', 0, 1)).toBeLessThan(500);
  });
});

describe('drawnUnder', () => {
  it('gets darker with a deeper deck, and keeps what the picture leaves of the clear sky', () => {
    const [sky, onClouds] = [
      [0.1, 0.12, 0.2],
      [0.6, 0.6, 0.7],
    ] as const;
    const light = [1, 0.5, 0.14, 0].map((lets) => drawnUnder(maren, sky, onClouds, lets));
    light.slice(1).forEach((now, i) => expect(now).toBeLessThan(light[i]!));
    expect(light[3]).toBeGreaterThan(0);
    expect(drawnUnder({ ...maren, star: null }, sky, onClouds, 1)).toBe(0);
  });
});

describe('deepOver', () => {
  it('knows a lid from an open sky, and from a world without clouds', () => {
    expect(deepOver(CLOSED, maren)).toBeGreaterThan(0.95);
    expect(deepOver(OPEN, maren)).toBe(0);
    expect(deepOver(CLOSED, { ...maren, cloud: { ...maren.cloud, coverage: 0 } })).toBe(0);
  });
});

describe('dampUnder', () => {
  it('keeps mist below a deck without an end, and lets dry air in where it ends on one side', () => {
    const endsInTheEast = ([x]: Vector): number => (x > 0 ? 0 : 1);
    expect(dampUnder(CLOSED, maren)).toBe(1);
    expect(dampUnder(endsInTheEast, maren)).toBe(0);
  });
});

describe('tintOf', () => {
  const { ground } = maren;
  const bare = { ...ground, frost: 0 };
  const snowy = { ...ground, frost: 1 };

  it('takes red out of the light, the more the deeper the water', () => {
    const [thin, deep] = [10, 25].map((held) => tintOf('water', held, bare, 1));
    expect(thin![0]).toBeLessThan(1);
    expect(deep![0]).toBeLessThan(thin![0]);
    expect(Math.max(...deep!)).toBe(1);
  });

  it('is bluer over snow, because light crosses the deck more often there', () => {
    const [rock, snow] = [bare, snowy].map((one) => tintOf('water', 10, one, 1));
    expect(snow![0] / snow![2]).toBeLessThan(rock![0] / rock![2]);
  });

  it('leaves the light alone that comes in beneath the deck', () => {
    expect(tintOf('water', 25, bare, 0)).toEqual([1, 1, 1]);
  });
});

describe('waterBehind', () => {
  it('is the water that makes the deck as dark as it is', () => {
    expect(waterBehind(0.14)).toBeGreaterThan(waterBehind(0.5));
    // A deep gray deck on Earth holds one to three millimeters, and only storms hold ten and more.
    expect(waterBehind(letsBy(1))).toBeGreaterThan(1);
    expect(waterBehind(letsBy(1))).toBeLessThan(3);
  });
});

describe('the color below a deck', () => {
  const under = (id: string, frost: number): readonly number[] =>
    tintOf('water', waterBehind(letsBy(1)), { ...lookOf(id).ground, frost }, 1);

  it('is gray and not teal, and differs with the ground', () => {
    const [sand, snow] = [under('maren', 0), under('maren', 1)];
    for (const one of [sand, snow]) expect(Math.min(...one)).toBeGreaterThan(0.75);
    // Pale sand sends up warm light, and snow sends up that of the sky.
    expect(sand[0]! / sand[2]!).toBeGreaterThan(1.1);
    expect(snow[0]! / snow[2]!).toBeLessThan(1);
  });
});

describe('mistGlow', () => {
  it('makes mist paler over snow than over sand', () => {
    const { ground } = maren;
    expect(mistGlow({ ...ground, frost: 1 })).toBeGreaterThan(mistGlow({ ...ground, frost: 0 }));
  });
});

describe('a dull day without a deck', () => {
  /** A world like another one, at the distance from its star where so much light falls. */
  const dimmed = (id: string, irradiance: number): Look => {
    const look = lookOf(id);
    return { ...look, star: { ...look.star!, irradiance } };
  };
  const at = (look: Look, tables = buildAirTables(look)): number => luxOf(look, tables, 0.8, 0, 1);

  it('lights lamps at noon near a faint or far star, on any world', () => {
    for (const id of ['mars', 'maren', 'trappist-1e']) {
      expect(lampsBy(at(dimmed(id, 0.004)))).toBeGreaterThan(0.95);
      expect(lampsBy(at(dimmed(id, 1)))).toBe(0);
    }
  });

  it('lights them in a storm of dust as soon as it takes the day away', () => {
    const mars = lookOf('mars');
    const { extinction, scaleHeight } = mars.haze;
    const inDust = (depth: number): number => {
      const more = (extinction[1] * scaleHeight + depth) / (extinction[1] * scaleHeight);
      const thicker = extinction.map((one) => one * more) as unknown as typeof extinction;
      return at(mars, buildAirTables({ ...mars, haze: { ...mars.haze, extinction: thicker } }));
    };
    const lux = [0, 2, 6, 15, 40].map(inDust);
    lux.slice(1).forEach((now, i) => expect(now).toBeLessThan(lux[i]!));
    expect(lampsBy(lux[0]!)).toBe(0);
    expect(lampsBy(lux[4]!)).toBeGreaterThan(0.9);
  });

  it('counts no clouds over a town that floats above them', () => {
    const below = { ...maren, cloud: { ...maren.cloud, coverage: 1, opticalDepth: 20 } };
    const tables = buildAirTables(below);
    expect(at({ ...below, floatHeight: 1 }, tables)).toBeGreaterThan(2 * at(below, tables));
  });
});

describe('shineOf', () => {
  it('lets lamps stand out under a deck and in faint light, and never where none burn', () => {
    expect(shineOf({ deep: 1, lux: 2500, lamps: 1 })).toBe(1);
    expect(shineOf({ deep: 0, lux: 300, lamps: 1 })).toBeCloseTo(1, 6);
    expect(shineOf({ deep: 0, lux: 3000, lamps: 0.9 })).toBeCloseTo(0, 6);
    expect(shineOf({ deep: 1, lux: 300, lamps: 0 })).toBe(0);
    expect(shineOf({ deep: 0, lux: 0, lamps: 1 })).toBe(1);
    expect(shineOf(NO_LID)).toBe(0);
  });
});

describe('brighterOn', () => {
  const [day, lamp] = [5, 2];
  const on = (lux: number, lamps = 1, deep = 1): number =>
    brighterOn({ deep, lux, lamps }, day, lamp);

  it('lets a pool add the more to the day, the darker that is', () => {
    const pools = [30, 300, 3000, 10_000].map(poolOver);
    pools.slice(1).forEach((now, i) => expect(now).toBeLessThan(pools[i]!));
    // Two meters before a door, one sees it at a glance under the deepest deck.
    expect(poolOver(3000)).toBeGreaterThan(0.5);
  });

  it('adds as much to the day on a bright world as on a dim one', () => {
    for (const scale of [0.01, 1, 40])
      expect(brighterOn({ deep: 1, lux: 1500, lamps: 1 }, day * scale, lamp * scale)).toBeCloseTo(
        on(1500),
        9,
      );
  });

  it('leaves lamps alone where they do not burn for the day, and in the night', () => {
    expect(on(20_000, 0)).toBe(1);
    expect(on(0, 1, 0)).toBe(1);
    expect(on(3, 1, 0)).toBe(1);
    expect(brighterOn(NO_LID, day, lamp)).toBe(1);
  });

  it('holds panes back and not the light that falls out of them', () => {
    expect(paneOf(1)).toBe(1);
    expect(2 * paneOf(2)).toBe(2);
    expect(8 * paneOf(8)).toBe(LID.pane);
  });
});

describe('lamps while clouds move', () => {
  const tables = buildAirTables(maren);
  /** What a town asks for under clouds that have closed so far. */
  const asked = (rank: number): number => {
    const deep = deepOver(() => rank, maren);
    return lampsByDay(luxOf(maren, tables, 0.6, deep, letsBy(deep)), 0.6);
  };
  const ranks = Array.from({ length: 2001 }, (_, k) => k / 2000);

  it('asks for more without a leap while a deck closes', () => {
    const lamps = ranks.map(asked);
    expect(lamps[0]).toBe(0);
    expect(lamps.at(-1)).toBeGreaterThan(0.9);
    lamps.slice(1).forEach((now, i) => {
      expect(now).toBeGreaterThanOrEqual(lamps[i]! - 1e-9);
      expect(now - lamps[i]!).toBeLessThan(0.05);
    });
  });

  it('switches nothing back and forth when the clouds only waver', () => {
    for (let k = 0; k <= 200; k += 1) {
      const middle = k / 200;
      let lit = gloomAfter(null, middle);
      let switched = 0;
      for (let step = 0; step < 50; step += 1) {
        const next = gloomAfter(
          lit,
          Math.min(1, Math.max(0, middle + 0.03 * Math.sin(step * 2.1))),
        );
        if (next !== lit) switched += 1;
        lit = next;
      }
      expect(switched).toBeLessThanOrEqual(1);
    }
  });

  it('gives the page the lamps of a single picture, to within one step, however it got there', () => {
    for (const way of [ranks, ranks.toReversed()]) {
      let lit = 0;
      for (const rank of way) {
        lit = gloomAfter(lit, asked(rank));
        expect(Math.abs(lit - gloomAfter(null, asked(rank)))).toBeLessThanOrEqual(0.125);
      }
      expect(lit).toBe(gloomAfter(null, asked(way.at(-1)!)));
    }
  });
});
