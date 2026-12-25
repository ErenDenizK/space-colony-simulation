/** Maps of shadows that keep what stands still, and draw anew only where something has left. */

import { Matrix4, OrthographicCamera, Sphere, Vector3, Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { beamOf, partsOf } from '../../src/view/kept-depths.ts';

const HALF = 120;
const SIZE = 2048;

const camera = new OrthographicCamera(-HALF, HALF, HALF, -HALF, 0, 800);
camera.position.set(200, 90, -310);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();

/** Where a point lands on the map, in texels. */
function texelOf(point: Vector3): [x: number, y: number] {
  const at = point
    .clone()
    .applyMatrix4(
      new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
  return [(at.x * 0.5 + 0.5) * SIZE, (at.y * 0.5 + 0.5) * SIZE];
}

const isIn = ({ x, y, z, w }: Vector4, [u, v]: [number, number]): boolean =>
  u >= x && u <= x + z && v >= y && v <= y + w;

describe('parts of a map that are drawn anew', () => {
  it('hold the whole ball that something can reach', () => {
    const ball = new Sphere(new Vector3(31, 4, -18), 9);
    const [part, ...more] = partsOf([ball], camera, HALF, SIZE);
    expect(more).toEqual([]);
    for (const [x, y, z] of [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ] as const)
      expect(isIn(part!, texelOf(ball.center.clone().add(new Vector3(x, y, z).setLength(9))))).toBe(
        true,
      );
    // Not much more than that, or it would save little.
    expect(part!.z * part!.w).toBeLessThan(1.2 * ((18 / 240) * SIZE) ** 2);
  });

  it('leave out what lies beside the map, and cut off at its border', () => {
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const at = (meters: number): Sphere => new Sphere(right.clone().multiplyScalar(meters), 5);
    expect(partsOf([at(HALF + 6)], camera, HALF, SIZE)).toEqual([]);
    const [edge] = partsOf([at(HALF)], camera, HALF, SIZE);
    expect(edge!.x + edge!.z).toBe(SIZE);
  });

  it('become one if there are many', () => {
    const balls = [-60, -20, 20, 60].map((x) => new Sphere(new Vector3(x, 0, 0), 5));
    const parts = partsOf(balls, camera, HALF, SIZE);
    expect(parts).toHaveLength(1);
    for (const { center } of balls) expect(isIn(parts[0]!, texelOf(center))).toBe(true);
  });

  it('are seen by a beam that holds all that can land on them, and little else', () => {
    const [part] = partsOf([new Sphere(new Vector3(31, 4, -18), 9)], camera, HALF, SIZE);
    const beam = beamOf(camera, part, SIZE);
    const whole = beamOf(camera);
    let inside = 0;
    for (let x = -100; x <= 100; x += 4)
      for (let z = -100; z <= 100; z += 4) {
        const point = new Vector3(x, 2, z);
        if (!whole.containsPoint(point)) continue;
        expect(beam.containsPoint(point)).toBe(isIn(part!, texelOf(point)));
        if (beam.containsPoint(point)) inside += 1;
      }
    expect(inside).toBeGreaterThan(10);
  });
});
