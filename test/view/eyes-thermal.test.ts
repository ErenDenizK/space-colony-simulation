import { BufferAttribute, BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { deriveFooting } from '../../src/core/planet/footing.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { FINISH } from '../../src/view/objects/model.ts';
import { outsideAt } from '../../src/view/eyes/heat.ts';
import { DEEPEST, letsOut, liningOf } from '../../src/view/eyes/lining.ts';
import { atOnce } from '../../src/view/work.ts';
import { fillsOf, Tally, toneOf, TONES } from '../../src/view/eyes/range.ts';
import {
  airNow,
  balanced,
  EMISSIVITY,
  frostKelvin,
  GroundHeat,
  noonLight,
  skyKelvin,
  STEFAN_BOLTZMANN,
  type AirNow,
} from '../../src/view/eyes/thermal.ts';
import { trueDirection } from '../../src/view/sky.ts';

const CLEAR = { coverage: 0, opticalDepth: 0, baseKilometers: 1 };
/** An hour before dawn. */
const LATE = 0.22;

function placeOn(id: string): {
  facts: ReturnType<typeof derivePlanet>;
  ground: GroundHeat;
  airAt: (clock: number) => AirNow;
  openAt: (clock: number) => number;
} {
  const { parameters } = findPreset(id);
  const facts = derivePlanet(parameters);
  const airAt = (clock: number): AirNow => airNow(facts, outsideAt(facts, 0, clock), CLEAR);
  const ground = new GroundHeat(
    facts,
    deriveFooting(parameters, facts),
    airAt(0.5).groundWind,
    noonLight(facts),
    (clock) => (facts.star ? trueDirection(parameters, facts, clock).toArray() : null),
  );
  const mean = outsideAt(facts, 0, null).temperatureKelvin;
  return { facts, ground, airAt, openAt: (clock) => mean + ground.level(1, clock) };
}
const [mars, titan, starless] = ['mars', 'titan', 'starless'].map(placeOn) as [
  ReturnType<typeof placeOn>,
  ReturnType<typeof placeOn>,
  ReturnType<typeof placeOn>,
];

describe('the balance of a point', () => {
  it('gives off exactly what it gets', () => {
    const fourth = (kelvin: number): number => kelvin ** 4;
    for (const place of [mars, titan, starless])
      for (const up of [-1, 0, 1])
        for (const open of [0.3, 1])
          for (const gets of [0, 12, 140]) {
            const [air, ground] = [place.airAt(LATE), place.openAt(LATE)];
            const kelvin = balanced({ up, open, gets }, air, ground);
            // The three steps of the shader against a search for the exact answer.
            const leaves = (t: number): number =>
              EMISSIVITY *
                STEFAN_BOLTZMANN *
                open *
                (fourth(t) - (0.5 + 0.5 * up) * air.sky - (0.5 - 0.5 * up) * fourth(ground)) +
              air.wallWind * (t - air.kelvin);
            let [low, high] = [0, 900];
            for (let i = 0; i < 50; i += 1) {
              const middle = (low + high) / 2;
              if (leaves(middle) < gets) low = middle;
              else high = middle;
            }
            expect(Math.abs(kelvin - low)).toBeLessThan(0.6);
          }
  });

  it('makes a roof under the cold sky of Mars colder than its walls, and both colder than a pane', () => {
    const [air, ground] = [mars.airAt(LATE), mars.openAt(LATE)];
    const wall = balanced({ up: 0, open: 1, gets: 12 }, air, ground);
    const roof = balanced({ up: 1, open: 1, gets: 12 }, air, ground);
    const eave = balanced({ up: 0, open: 0.4, gets: 12 }, air, ground);
    const pane = balanced({ up: 0, open: 1, gets: 0, holds: 1, heldKelvin: 292 }, air, ground);
    expect(wall - roof).toBeGreaterThan(8);
    expect(eave - wall).toBeGreaterThan(5);
    expect(pane - wall).toBeGreaterThan(20);
    // Well filled walls are hardly told from the land. That is no mistake.
    expect(Math.abs(wall - ground)).toBeLessThan(12);
  });

  it('hides a warm wall in the wind of Titan', () => {
    const [air, ground] = [titan.airAt(LATE), titan.openAt(LATE)];
    const wall = balanced({ up: 0, open: 1, gets: 73 }, air, ground);
    expect(wall - air.kelvin).toBeGreaterThan(2);
    expect(wall - air.kelvin).toBeLessThan(6);
  });
});

describe('the sky', () => {
  it('is coldest overhead and as warm as the air along the ground, never warmer', () => {
    for (const place of [mars, titan, starless]) {
      const air = place.airAt(LATE);
      const sines = [1, 0.5, 0.2, 0.05, 0].map((sine) => skyKelvin(air, sine));
      sines.slice(1).forEach((kelvin, i) => expect(kelvin).toBeGreaterThanOrEqual(sines[i]!));
      expect(sines.at(-1)!).toBeLessThanOrEqual(air.kelvin);
      expect(air.sky).toBeLessThan(air.kelvin ** 4);
    }
    expect(mars.airAt(LATE).kelvin - skyKelvin(mars.airAt(LATE), 1)).toBeGreaterThan(50);
    // Nobody sees through the smog of Titan.
    expect(titan.airAt(LATE).kelvin - skyKelvin(titan.airAt(LATE), 0.05)).toBeLessThan(2);
  });

  it('grows warmer with clouds and storms', () => {
    const outside = outsideAt(mars.facts, 0, LATE);
    const clear = airNow(mars.facts, outside, CLEAR);
    const clouded = airNow(mars.facts, outside, { ...CLEAR, coverage: 1, opticalDepth: 8 });
    expect(clouded.sky).toBeGreaterThan(1.5 * clear.sky);
    expect(airNow(mars.facts, outside, CLEAR, 3).sky).toBeGreaterThan(1.5 * clear.sky);
  });
});

describe('the ground', () => {
  it('swings by what the simulation says, and warms after noon', () => {
    const hours = Array.from({ length: 96 }, (_, i) => mars.ground.level(1, i / 96));
    const swing = Math.max(...hours) - Math.min(...hours);
    expect(swing).toBeCloseTo(mars.facts.site.temperatureSwingKelvin, 0);
    const warmest = hours.indexOf(Math.max(...hours)) / 96;
    expect(warmest).toBeGreaterThan(0.5);
    expect(warmest).toBeLessThan(0.6);
    expect(mars.ground.level(1, 0.999)).toBeCloseTo(mars.ground.level(1, 0.001), 0);
  });

  it('keeps the day in stone and loses it in dust', () => {
    const night = [0.5, 1, 1.7, mars.ground.rock].map((slow) => mars.ground.level(slow, LATE));
    night.slice(1).forEach((kelvin, i) => expect(kelvin).toBeGreaterThan(night[i]! + 2));
    // By day the order is the other way around.
    const day = [0.5, 1, 1.7, mars.ground.rock].map((slow) => mars.ground.level(slow, 0.52));
    day.slice(1).forEach((kelvin, i) => expect(kelvin).toBeLessThan(day[i]! - 2));
  });

  it('shows no trace of a day where there is none', () => {
    expect(starless.ground.table.every((value) => value === 0)).toBe(true);
    expect(Math.abs(titan.ground.level(0.5, LATE) - titan.ground.level(3, LATE))).toBeLessThan(0.3);
    expect(starless.ground.shade(1)[0]).toBe(0);
  });

  it('never gets colder than frozen air', () => {
    expect(frostKelvin(mars.facts)).toBeGreaterThan(140);
    expect(frostKelvin(mars.facts)).toBeLessThan(155);
  });
});

/** A box of walls around a smaller box that is a room, each side as two triangles. */
function house(walls: number, room: number, slot = 0): BufferGeometry {
  const position: number[] = [];
  const paint: number[] = [];
  const index: number[] = [];
  for (const [half, finish] of [
    [walls, FINISH.solid],
    [room, FINISH.room],
  ] as const)
    for (const axis of [0, 1, 2])
      for (const side of [-1, 1]) {
        const first = position.length / 3;
        for (const [u, v] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ]) {
          const at = [0, 0, 0];
          at[axis] = side * half;
          at[(axis + 1) % 3] = u! * half;
          at[(axis + 2) % 3] = v! * half;
          position.push(...at);
          paint.push(90, 90, 90, finish);
        }
        index.push(first, first + 1, first + 2, first, first + 2, first + 3);
      }
  const corners = position.length / 3;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(position), 3));
  geometry.setAttribute('paint', new BufferAttribute(Uint8Array.from(paint), 4));
  const four = (one: readonly number[]): number[] =>
    Array.from({ length: corners }, () => one).flat();
  geometry.setAttribute('trait', new BufferAttribute(Uint8Array.from(four([0, slot, 0, 0])), 4));
  geometry.setAttribute('normal', new BufferAttribute(Int8Array.from(four([0, 127, 0, 127])), 4));
  geometry.setIndex(index);
  return geometry;
}

describe('the lining of a room', () => {
  it('lies as deep in a wall as it was built', () => {
    const lining = atOnce(liningOf(house(2, 1.5), null))!;
    const [nx, ny, nz] = lining.cells;
    const depthAt = (...at: [number, number, number]): number => {
      const [i, j, k] = at.map((value, axis) =>
        Math.round(((value - lining.low[axis]!) / lining.size[axis]!) * (lining.cells[axis]! - 1)),
      ) as [number, number, number];
      return (lining.depths[(k * ny + j) * nx + i]! / 255) * DEEPEST;
    };
    expect(nx * ny * nz).toBe(lining.depths.length);
    // In the middle of a wall, at its foot, and in a corner of the house.
    expect(depthAt(2, 0, 0)).toBeCloseTo(0.5, 1);
    expect(depthAt(1.5, 0, 0)).toBeLessThan(0.08);
    expect(depthAt(2, 2, 2)).toBeCloseTo(0.5 * Math.sqrt(3), 1);
    expect(lining.area).toBeCloseTo(6 * 16, 3);
  });

  it('spreads the heat of a house over its skin and loses none of it', () => {
    const thin = atOnce(liningOf(house(2, 1.9), null))!;
    const thick = atOnce(liningOf(house(2, 1), null))!;
    expect(thin.letsOutAll).toBeGreaterThan(3 * thick.letsOutAll);
    expect(thin.letsOutAll).toBeLessThanOrEqual(letsOut(0) * thin.area);
    // Whatever goes in comes out: the factor of the shader turns the mean into places.
    const mean = thin.spread.reduce((sum, one) => sum + one, 0) / thin.spread.length;
    expect(mean).toBeGreaterThan(0.9);
    expect(mean).toBeLessThan(1.1);
    expect(thin.letsOutAll / thin.area).toBeGreaterThan(letsOut(0.3));
    expect(letsOut(0.1)).toBeGreaterThan(letsOut(0.5));
    expect(letsOut(DEEPEST)).toBeLessThan(0.1);
  });

  it('is not found where nobody heats', () => {
    expect(atOnce(liningOf(house(2, 1.5, 3), 3))).toBeNull();
    expect(atOnce(liningOf(house(2, 1.5, 3), 2))).not.toBeNull();
    // A lock of 1.6 by 1.6 meters has no heater of its own.
    expect(atOnce(liningOf(house(2, 0.8), null))).toBeNull();
  });
});

describe('the range of the camera', () => {
  const night = (hot = 0): Tally => {
    const tally = new Tally();
    tally.add(130, 0.2, 8);
    tally.add(186, 0.6, 3);
    tally.add(181, 0.15, 6);
    tally.add(212, 0.02, 3);
    tally.add(400, hot, 10);
    return tally;
  };

  it('spends its grays on what fills the picture', () => {
    const curve = night().curve();
    const tone = (kelvin: number): number => toneOf(curve, kelvin);
    for (let i = 0; i < TONES; i += 1) expect(curve.tones[i + 1]!).toBeGreaterThan(curve.tones[i]!);
    // Three kelvin of ground are worth more than as many of the sky.
    expect(tone(188) - tone(185)).toBeGreaterThan(2 * (tone(142) - tone(139)));
    expect(tone(186)).toBeGreaterThan(0.35);
    expect(tone(186)).toBeLessThan(0.65);
    expect(tone(212)).toBeGreaterThan(0.85);
    expect(tone(120)).toBeLessThan(0.1);
  });

  it('keeps the town in sight when something red-hot comes into the picture', () => {
    const [without, withIt] = [night().curve(), night(0.02).curve()];
    expect(toneOf(withIt, 400)).toBeGreaterThan(0.95);
    expect(toneOf(withIt, 186)).toBeGreaterThan(0.6 * toneOf(without, 186));
    expect(toneOf(withIt, 212) - toneOf(withIt, 186)).toBeGreaterThan(0.08);
  });

  it('does not turn a few tenths of a kelvin into black and white', () => {
    const tally = new Tally();
    tally.add(93, 1, 0.3);
    const curve = tally.curve();
    expect(toneOf(curve, 93.5) - toneOf(curve, 92.5)).toBeLessThan(0.2);
    expect(toneOf(curve, 93)).toBeCloseTo(0.5, 1);
  });

  it('knows how much of the picture a house fills, also for whoever walks past it', () => {
    // A house of 12 by 5 meters, for a lens of 46 degrees in a picture of 8 by 5.
    const size = [12 * 1.47, 5 * 2.36] as const;
    const seenAt = (right: number, ahead: number): number =>
      fillsOf({ x: right * 1.47, y: 0, w: ahead }, Math.hypot(right, ahead), size);
    expect(seenAt(0, 5)).toBeGreaterThan(0.9);
    expect(seenAt(0, 14)).toBeGreaterThan(0.08);
    expect(seenAt(0, 14)).toBeLessThan(0.3);
    expect(seenAt(0, 300)).toBeLessThan(0.001);
    expect(seenAt(0, -5)).toBe(0);
    let before = seenAt(9, 30);
    for (let ahead = 30; ahead > -10; ahead -= 0.1) {
      const now = seenAt(9, ahead);
      expect(Math.abs(now - before)).toBeLessThan(0.02);
      before = now;
    }
  });

  it('leaves space around a planet black', () => {
    const tally = new Tally();
    tally.add(0, 0.6);
    tally.add(288, 0.4, 3);
    const curve = tally.curve();
    expect(toneOf(curve, 0)).toBeLessThan(0.03);
    expect(toneOf(curve, 290)).toBeGreaterThan(0.4);
  });

  it('follows the scene without a jump', () => {
    let before = toneOf(night(0).curve(), 195);
    for (let hot = 0.00025; hot < 0.02; hot += 0.00025) {
      const now = toneOf(night(hot).curve(), 195);
      expect(Math.abs(now - before)).toBeLessThan(0.03);
      before = now;
    }
  });
});
