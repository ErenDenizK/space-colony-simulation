import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { airOnWay } from '../../src/view/air.ts';
import { TORN, tornRank } from '../../src/view/clouds.ts';
import { CLOUDS } from '../../src/view/shaders/air.ts';
import {
  bowAngles,
  bowBlur,
  deepAt,
  thinsAt,
  throughPart,
  throughWater,
} from '../../src/view/storm-light.ts';

const factsOf = (id: string): ReturnType<typeof derivePlanet> =>
  derivePlanet(PRESETS.find((one) => one.id === id)!.parameters);
const degrees = (angle: number): number => (angle * 180) / Math.PI;

describe('bowAngles', () => {
  it('knows the bows of water at 42 and 51 degrees, with red outside of the first one', () => {
    const [red, green, blue] = bowAngles('water', 1).map(degrees) as [number, number, number];
    expect(red).toBeCloseTo(42.3, 0);
    expect(blue).toBeGreaterThan(40);
    expect(red).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(blue);
    const [outerRed, , outerBlue] = bowAngles('water', 2).map(degrees) as [number, number, number];
    expect(outerRed).toBeCloseTo(50.5, 0);
    expect(outerBlue).toBeGreaterThan(outerRed);
  });

  it('puts the bow of methane at 49 degrees', () => {
    expect(degrees(bowAngles('methane', 1)[1])).toBeCloseTo(49.4, 0);
  });
});

describe('bowBlur', () => {
  it('gets wider with a large star and with small drops', () => {
    const usual = bowBlur(0.0047, 1.5e-3);
    expect(degrees(usual)).toBeLessThan(0.5);
    expect(bowBlur(0.032, 1.5e-3)).toBeGreaterThan(5 * usual);
    // In fog, no color is left of it.
    expect(degrees(bowBlur(0.0047, 1e-5))).toBeGreaterThan(3);
  });
});

describe('throughWater', () => {
  it('turns light teal below much water, and leaves that of a light shower alone', () => {
    const [red, green, blue] = throughWater('water', 35);
    expect(red).toBeLessThan(0.65 * green);
    expect(green).toBeLessThan(blue);
    const [lightRed, , lightBlue] = throughWater('water', 2);
    expect(lightRed / lightBlue).toBeGreaterThan(0.9);
  });

  it('gets darker with every millimeter', () => {
    const sums = [1, 5, 20, 60].map((peak) => throughWater('water', peak)[1]);
    sums.slice(1).forEach((now, i) => expect(now).toBeLessThanOrEqual(sums[i]!));
    expect(sums.at(-1)).toBeLessThan(0.5);
  });
});

describe('throughPart', () => {
  it('leaves the edge of a cloud gray, and gives the core all of its color', () => {
    const core = throughWater('water', 35);
    const [red, , blue] = throughPart(core, deepAt(-0.12));
    expect(red).toBeCloseTo(blue, 5);
    throughPart(core, deepAt(0.45)).forEach((share, i) => expect(share).toBeCloseTo(core[i]!, 5));
  });

  it('has no step on the way over the town', () => {
    const core = throughWater('water', 35);
    let before = throughPart(core, deepAt(-0.3))[0];
    for (let part = -0.3; part < 1.3; part += 0.01) {
      const [now] = throughPart(core, deepAt(part));
      expect(Math.abs(now - before)).toBeLessThan(0.03);
      before = now;
    }
  });
});

describe('thinsAt', () => {
  it('lets all light through where the cloud ends, and no more than its core at its front', () => {
    expect(0.3 * thinsAt(0.3, 1.2)).toBeCloseTo(1, 5);
    expect(thinsAt(0.3, 0)).toBe(1);
    expect(thinsAt(0.3, 0.9)).toBeGreaterThan(1.3);
  });
});

describe('airOnWay', () => {
  it('is 1 straight up, and 38 at the horizon of Earth', () => {
    expect(airOnWay(1, 6371 / 8.5)).toBeCloseTo(1, 1);
    // Kasten and Young 1989: 37.9.
    expect(airOnWay(0, 6371 / 8.5)).toBeGreaterThan(33);
    expect(airOnWay(0, 6371 / 8.5)).toBeLessThan(40);
  });

  it('gives a small planet in the picture less than half of the way that the real one has', () => {
    const { radiusKilometers, scaleHeightKilometers } = factsOf('maren');
    const real = airOnWay(0, radiusKilometers / scaleHeightKilometers);
    expect(real).toBeGreaterThan(2 * airOnWay(0, 35));
  });
});

describe('tornRank', () => {
  it('opens a deck wherever its border lies, and leaves tatters where it was deep', () => {
    for (const coverage of [0.2, 0.45, 0.7]) {
      const border = 1 - coverage;
      const deep = border + 0.3 * coverage;
      expect(tornRank(deep, coverage, 0)).toBe(deep);
      expect(tornRank(deep, coverage, 1)).toBeLessThan(border);
    }
    expect(tornRank(1, 0.45, 1)).toBeGreaterThan(tornRank(0.6, 0.45, 1));
  });

  it('is what the shader of the clouds does', () => {
    expect(CLOUDS).toContain(
      `(1.0 - uCloud.x) * (${TORN.share.toFixed(4)} + ${TORN.left.toFixed(4)} * (weather.x - 0.5))`,
    );
  });
});
