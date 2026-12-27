import { BoxGeometry, CylinderGeometry, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import { footOf } from '../../src/view/foot.ts';
import type { ObjectModel } from '../../src/view/objects/model.ts';

const footOfMesh = (geometry: BufferGeometry, width: number, depth: number) =>
  footOf({
    ...{ width, depth, height: 3 },
    levels: [{ mesh: { geometry } }],
  } as unknown as ObjectModel)!;

describe('the foot of a thing', () => {
  it('has the corners that its walls have', () => {
    const box = footOfMesh(new BoxGeometry(8, 3, 6).translate(0, 1.5, 0), 8, 6);
    expect(box.round).toBeLessThan(0.2);
    expect(box.across[1] - box.across[0]).toBeCloseTo(8, 0);
    const tower = footOfMesh(new CylinderGeometry(4, 4, 3, 32).translate(0, 1.5, 0), 8, 8);
    expect(tower.round).toBeGreaterThan(0.6);
    // A house around a yard has no round corners, however much is missing from its box.
    const parts = [
      new BoxGeometry(12, 3, 2).translate(0, 1.5, -3),
      new BoxGeometry(2, 3, 6).translate(-5, 1.5, 1),
      new BoxGeometry(2, 3, 6).translate(5, 1.5, 1),
    ];
    expect(footOfMesh(mergeGeometries(parts), 12, 8).round).toBeLessThan(0.2);
  });

  it('lets the wind blow through below a floor on posts', () => {
    const onGround = footOfMesh(new BoxGeometry(8, 3, 6).translate(0, 1.5, 0), 8, 6);
    const onPosts = footOfMesh(new BoxGeometry(8, 2.4, 6).translate(0, 1.8, 0), 8, 6);
    expect(onPosts.height).toBeLessThan(0.6 * onGround.height);
  });
});
