import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { descentPose, riseOver, type DescentPath } from '../../src/view/descent.ts';
import { lensOver, onCanvas, orbitLens, placeOf, type Lens } from '../../src/view/orbit-view.ts';

const NONE = { left: 0, right: 0, top: 0, bottom: 0 };
const PLAIN: DescentPath = {
  window: new Vector3(4, 2, 30),
  heading: 0.4,
  orbitHeading: -1.6,
  radius: 46_000,
  airTop: 7_000,
  floating: false,
  ground: () => 0,
};
const RISE = riseOver(new Vector3(0.9, 0.15, -0.4).normalize(), 0.097)!;

/** Where a point of the view, as tangents from the middle of the lens, comes to lie on a canvas. */
function drawnAt({ fieldOfView, shift }: Lens, x: number, y: number, wide: number, high: number) {
  const camera = new PerspectiveCamera(fieldOfView, wide / high);
  camera.updateProjectionMatrix();
  // As `Stage.render` does it.
  camera.projectionMatrix.elements[8]! += shift[0] * 2;
  camera.projectionMatrix.elements[9]! += shift[1] * 2;
  const at = new Vector3(x, y, -1).applyMatrix4(camera.projectionMatrix);
  return { x: ((at.x + 1) / 2) * wide, y: ((1 - at.y) / 2) * high };
}

describe('the eye in orbit', () => {
  it.each([0.46, 0.75, 1, 1.33, 1.6, 2.2])('begins the film at %s to 1', (aspect) => {
    for (const [path, rising] of [
      [PLAIN, null],
      [{ ...PLAIN, rise: RISE }, RISE.fieldOfView],
    ] as const) {
      const { fieldOfView, shift } = descentPose(path, 0, aspect);
      const lens = orbitLens(aspect, rising);
      expect(lens.fieldOfView).toBeCloseTo(fieldOfView, 6);
      expect(lens.shift[0]).toBeCloseTo(shift[0], 6);
      expect(lens.shift[1]).toBeCloseTo(shift[1], 6);
    }
  });

  it('puts a picture of part of the view where the canvas draws that part', () => {
    const reach = { left: 0.7, right: 0.9, up: 0.6, down: 0.4 };
    for (const margins of [NONE, { ...NONE, left: 0.25 }, { ...NONE, bottom: 0.58 }]) {
      const [wide, high] = [1512, 860];
      const lens = onCanvas(orbitLens(1.3, null), margins);
      const { x, y, width, height } = placeOf(reach, lens, wide, high);
      const first = drawnAt(lens, -reach.left, reach.up, wide, high);
      const last = drawnAt(lens, reach.right, -reach.down, wide, high);
      expect([x, y, x + width, y + height].map(Math.round)).toEqual(
        [first.x, first.y, last.x, last.y].map(Math.round),
      );
    }
  });

  it('draws exactly the part that a still picture is to show', () => {
    const reach = { left: 0.7, right: 0.9, up: 0.6, down: 0.4 };
    const { x, y, width, height } = placeOf(reach, lensOver(reach), 1600, 1000);
    expect([x, y, width, height].map((one) => Math.round(one) + 0)).toEqual([0, 0, 1600, 1000]);
  });
});
