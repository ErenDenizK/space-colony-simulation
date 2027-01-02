import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { askAt, type Answering, type Pointer } from '../../src/view/asking.ts';

const camera = new PerspectiveCamera(40, 1.6, 0.1, 5000);
camera.position.set(0, 10, 80);
camera.lookAt(0, 2, 0);
camera.updateMatrixWorld();

const [width, height] = [960, 600];
const house = (structure: number, x: number, z: number, heading = 0): Answering => ({
  asked: { kind: 'structure', structure },
  ...{ x, y: 0, z, heading, size: [10, 4, 4] },
});
const walker = (person: number, x: number, z: number): Answering => ({
  asked: { kind: 'walker', person, errand: null, homeward: false },
  ...{ x, y: 0, z, heading: 0, size: [0.7, 1.8, 0.7] },
});
const stone = (person: number, x: number, z: number): Answering => ({
  asked: { kind: 'stone', person },
  ...{ x, y: 0, z, heading: 0, size: [0.6, 1, 0.2] },
});
/** A pointer at a place in the world, and so many pixels to the right of it. */
function at(x: number, y: number, z: number, aside = 0, isFinger = false): Pointer {
  const seen = new Vector3(x, y, z).project(camera);
  return {
    x: ((seen.x + 1) / 2) * width + aside,
    y: ((1 - seen.y) / 2) * height,
    ...{ width, height, isFinger },
  };
}

describe('pointing at the picture', () => {
  it('means the nearest building under the pointer', () => {
    const things = [house(1, 0, 0), house(2, 0, 30)];
    expect(askAt(camera, at(0, 2, 32), things)).toEqual({ kind: 'structure', structure: 2 });
    expect(askAt(camera, at(0, 3, 0), [house(1, 0, 0)])).toEqual({
      kind: 'structure',
      structure: 1,
    });
    expect(askAt(camera, at(20, 2, 0), things)).toBe(null);
  });

  it('means what stands before a wall, and what it is beside it', () => {
    const left: Answering = {
      asked: { kind: 'remain', event: 12, of: 'quake' },
      ...{ x: 0, y: 0, z: 4, heading: 0, size: [3, 2, 2] },
    };
    const things = [house(1, 0, 0), left];
    expect(askAt(camera, at(0, 1, 5), things)).toEqual({ kind: 'remain', event: 12, of: 'quake' });
    expect(askAt(camera, at(3, 2, 2), things)).toEqual({ kind: 'structure', structure: 1 });
    expect(askAt(camera, at(0, 1, 5), [...things, walker(7, 0, 8)])).toMatchObject({ person: 7 });
  });

  it('turns with a building', () => {
    const side = at(0, 1, 4.5);
    expect(askAt(camera, side, [house(1, 0, 0, Math.PI / 2)])).not.toBe(null);
    expect(askAt(camera, at(4.5, 3, 0), [house(1, 0, 0, Math.PI / 2)])).toBe(null);
    expect(askAt(camera, at(4.5, 3, 0), [house(1, 0, 0)])).not.toBe(null);
  });

  it('means somebody close by before the wall behind them', () => {
    const things = [house(1, 0, 0), walker(7, 1, 10), walker(8, 6, 10)];
    expect(askAt(camera, at(1, 1, 10, 15), things)).toMatchObject({ person: 7 });
    expect(askAt(camera, at(1, 1, 10, 28), [walker(7, 1, 10)])).toBe(null);
    expect(askAt(camera, at(1, 1, 10, 28, true), [walker(7, 1, 10)])).toMatchObject({ person: 7 });
  });

  it('does not mean anybody behind a hill', () => {
    const things = [house(1, 0, 0), walker(7, 1, 10)];
    const hill = (_x: number, z: number): number => (z > 20 && z < 50 ? 12 : 0);
    expect(askAt(camera, at(1, 1, 10), things, hill)).toBe(null);
    expect(askAt(camera, at(1, 1, 10), things, () => 0)).toMatchObject({ person: 7 });
  });

  it('does not mean somebody behind a wall', () => {
    const things = [house(1, 0, 0), walker(7, 0, -12)];
    expect(askAt(camera, at(0, 2, 0), things)).toEqual({ kind: 'structure', structure: 1 });
  });

  it('means people before stones', () => {
    const things = [stone(3, 0, 20), walker(7, 0.3, 21)];
    expect(askAt(camera, at(0, 0.5, 20), things)).toMatchObject({ kind: 'walker' });
    expect(askAt(camera, at(0, 0.5, 20), [stone(3, 0, 20)])).toEqual({ kind: 'stone', person: 3 });
  });
});
