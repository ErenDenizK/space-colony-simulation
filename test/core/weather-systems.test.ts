import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import {
  frontOf,
  lightBeneath,
  movedBy,
  passedOver,
  spellOn,
  whirlsOf,
  type Front,
} from '../../src/core/planet/weather-systems.ts';
import { RandomStream } from '../../src/core/random.ts';

const fronts = PRESETS.map(({ id, parameters }): [string, Front] => [
  id,
  frontOf(parameters, derivePlanet(parameters)),
]);
const maren = PRESETS.find(({ id }) => id === 'maren')!;
const facts = derivePlanet(maren.parameters);

describe('the front of a storm', () => {
  it('lies over the town with exactly the part that its shower has reached', () => {
    for (const [name, front] of fronts)
      for (const part of [-0.8, -0.2, 0, 0.3, 0.83, 1, 1.9])
        expect(passedOver(front, -movedBy(front, part), 0), `${name} ${part}`).toBeCloseTo(part, 4);
  });

  it('always moves on while its shower does', () => {
    for (const [name, front] of fronts) {
      let last = -Infinity;
      for (let part = -0.8; part <= 1.9; part += 0.05) {
        const moved = movedBy(front, part);
        expect(moved, `${name} ${part}`).toBeGreaterThan(last);
        last = moved;
      }
    }
  });

  it('is smaller on a planet that turns faster, and winds around its low there', () => {
    const at = (rotationHours: number): Front => {
      const parameters = { ...maren.parameters, rotationHours };
      return frontOf(parameters, derivePlanet(parameters));
    };
    expect(at(30).reach).toBeLessThan(at(60).reach);
    expect(at(60).wound).toBe(1);
    expect(at(6000).wound).toBe(0);
  });

  it('turns the other way south of the equator', () => {
    const south = { ...maren.parameters, siteAngleDegrees: -20 };
    expect(frontOf(maren.parameters, facts).turns).toBe(1);
    expect(frontOf(south, derivePlanet(south)).turns).toBe(-1);
  });

  it('lets a star shine in beneath its edge, and not through its middle', () => {
    const front = frontOf(maren.parameters, facts);
    const moved = movedBy(front, 0.8);
    expect(lightBeneath(front, moved, 0, 0)).toBe(0);
    expect(lightBeneath(front, moved, -0.5, 0)).toBe(1);
  });
});

describe('spellOn', () => {
  const storms = [
    { startDay: 100, opticalDepth: 2 },
    { startDay: 300, opticalDepth: 4 },
  ];

  it('knows no storm before it begins', () => {
    expect(spellOn(storms, 99, maren.parameters, facts)).toBeNull();
    expect(spellOn(storms, 299, maren.parameters, facts)!.begins).toBe(100);
    expect(spellOn(storms, 300, maren.parameters, facts)!.begins).toBe(300);
  });
});

describe('whirlsOf', () => {
  it('gives a planet its own whirls, the same ones every time', () => {
    const drawn = (key: number): unknown =>
      whirlsOf(new RandomStream(key, 'clouds'), maren.parameters);
    expect(drawn(1)).toEqual(drawn(1));
    expect(drawn(1)).not.toEqual(drawn(2));
  });
});
