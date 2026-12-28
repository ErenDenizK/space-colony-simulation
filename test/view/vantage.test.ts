import { describe, expect, it } from 'vitest';
import {
  MET,
  Surroundings,
  chooseVantage,
  vantagesOf,
  type Eye,
  type Scene,
  type Solid,
} from '../../src/view/vantage.ts';

const box = (x: number, z: number, more: Partial<Solid> = {}): Solid => ({
  ...{ x, y: 0, z, heading: 0, width: 8, height: 5, depth: 8 },
  ...{ kind: 'home', lit: true, group: -1 },
  ...more,
});
const plain = (solids: Solid[], star: Scene['star'] = null): Scene => ({
  groundAt: () => ({ y: 0, wet: false }),
  ...{ solids, star, passers: [], taken: [], air: 1 },
  subject: { x: 0, y: 0, z: 0, reach: 30 },
});
const LOW = Math.sin(0.15);
const [EAST, WEST] = [
  [Math.cos(0.15), LOW, 0],
  [-Math.cos(0.15), LOW, 0],
] as const;
const lightOn = (scene: Scene, eye: Eye): number => {
  const { met, lit } = new Surroundings(scene).look(eye);
  const walls = [...met.keys()].filter((at) => met[at] === MET.indexOf('home'));
  return walls.reduce((sum, at) => sum + lit[at]!, 0) / walls.length;
};
const fromEast: Eye = { from: [20, 1.65, 0], to: [0, 1.65, 0], fov: 40 };
const fromWest: Eye = { from: [-20, 1.65, 0], to: [0, 1.65, 0], fov: 40 };

describe('places to look from', () => {
  it('sees light on the walls that face the star, and on no others', () => {
    expect(lightOn(plain([box(0, 0)], EAST), fromEast)).toBeGreaterThan(0.9);
    expect(lightOn(plain([box(0, 0)], EAST), fromWest)).toBe(0);
    expect(lightOn(plain([box(0, 0)], WEST), fromEast)).toBe(0);
    expect(lightOn(plain([box(0, 0)], WEST), fromWest)).toBeGreaterThan(0.9);
  });

  it('puts what a hill hides from the star into shade, however far the hill is', () => {
    const scene: Scene = {
      ...plain([box(0, 0)], EAST),
      groundAt: (x) => ({ y: x > 2200 && x < 2600 ? 600 : 0, wet: false }),
    };
    expect(lightOn(scene, fromEast)).toBe(0);
  });

  const town = plain(
    Array.from({ length: 16 }, (_, i) => box((i % 4) * 26 - 39, Math.floor(i / 4) * 24 - 36)),
    EAST,
  );

  it('finds the same eyes for the same key', () => {
    expect(vantagesOf(town, 'a')).toEqual(vantagesOf(town, 'a'));
  });

  it('never stands inside of a wall, in a spot that is taken, or in water', () => {
    const scene: Scene = {
      ...town,
      groundAt: (x) => ({ y: 0, wet: x < -60 }),
      taken: [{ x: 60, z: 0, reach: 30 }],
    };
    const around = new Surroundings(scene);
    const found = vantagesOf(scene, 'b');
    expect(found.length).toBeGreaterThan(40);
    for (const { eye } of found) {
      const [x, y, z] = eye.from;
      expect(around.roomAt(x, y, z)).toBeGreaterThan(1);
      expect(Math.hypot(x - 60, z)).toBeGreaterThan(30);
      expect(x).toBeGreaterThan(-64);
    }
  });

  it('looks past the star where air glows, and beside it where nothing does', () => {
    const aside = (air: number): number => {
      const best = vantagesOf({ ...town, air }, 'd').slice(0, 10);
      const sum = best.reduce((all, { eye }) => {
        const [x, z] = [eye.to[0] - eye.from[0], eye.to[2] - eye.from[2]];
        return all + Math.acos(x / Math.hypot(x, z));
      }, 0);
      return sum / best.length;
    };
    expect(aside(1)).toBeLessThan(1.1);
    expect(aside(0)).toBeGreaterThan(1.1);
  });

  it('answers with nothing where there is no home to see', () => {
    expect(chooseVantage(vantagesOf(plain([]), 'c'))).toBeNull();
  });
});
