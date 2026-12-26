import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Eye } from '../../src/app/play/eye.ts';
import type { Visit } from '../../src/app/visit.ts';

const RADIUS = 33_000;

/** As much of a visit as the eye reads, with a free camera that sees a picture of some height. */
function visitAt(size: number, focus = new Vector3(), isFlying = false) {
  const at = {
    scale: size < 5 ? 'window' : size < 40 ? 'home' : size < 3000 ? 'town' : 'planet',
    size,
    heading: Math.PI / 2,
    followed: null as { person: number } | null,
    focus,
  };
  const camera = { isFree: true, isFlying, at, goTo: () => (camera.isFlying = true) };
  const visit = {
    ...{ isTravelling: false, worldReady: true, mayGoOut: true, run: {}, restOn: 0.6 },
    ...{ isOutside: false, isDown: false, isInOrbit: false },
    view: { camera, position: 0.6, radius: RADIUS },
    goTo: () => undefined,
    redraw: () => undefined,
  };
  return { eye: new Eye(visit as never as Visit), camera, visit };
}

describe('the eye', () => {
  it('rests on a distance while it is near it, and lies between two on the way', () => {
    const depth = (size: number): number => visitAt(size).eye.now.depth;
    expect([3, 9, 106, 260, 400].map(depth)).toEqual([0, 0, 1, 1, 1]);
    expect(depth(2.5 * RADIUS)).toBe(2);
    expect(depth(1e9)).toBe(3);
    const sizes = Array.from({ length: 60 }, (_, i) => 3 * 1.4 ** i);
    const depths = sizes.map(depth);
    expect(depths).toEqual(depths.toSorted((a, b) => a - b));
  });

  it('is where it has been sent from the first picture on, until it arrives', () => {
    const { eye, camera } = visitAt(260);
    eye.goTo('system');
    expect(eye.now).toMatchObject({ scale: 'system', depth: 3 });
    // A hand that takes hold of the land ends the flight, and with it the wish.
    camera.isFlying = false;
    expect(eye.now).toMatchObject({ scale: 'town', depth: 1 });
  });

  it('knows when the town has slid out of the picture', () => {
    expect(visitAt(260, new Vector3(200, 0, 100)).eye.now.isAstray).toBe(false);
    expect(visitAt(260, new Vector3(4000, 0, 100)).eye.now.isAstray).toBe(true);
  });

  it('follows the film from the system down to a window', () => {
    const { eye, visit, camera } = visitAt(260);
    camera.isFree = false;
    const depthAt = (position: number): number => {
      visit.view.position = position;
      return eye.now.depth;
    };
    expect([-1, 0, 0.6, 1].map(depthAt)).toEqual([3, 2, 1, 0]);
    expect(eye.now.heading).toBeNull();
  });
});
