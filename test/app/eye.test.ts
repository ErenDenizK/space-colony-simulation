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
    ...{ isTravelling: false, worldReady: true, mayGoOut: true, run: {} },
    ...{ isOutside: false, isDown: false, isInOrbit: false },
    view: { camera },
    goTo: () => undefined,
    redraw: () => undefined,
  };
  return { eye: new Eye(visit as never as Visit), camera, visit };
}

describe('the eye', () => {
  it('is always at one of the four distances, and never between two', () => {
    const scaleAt = (size: number): string => visitAt(size).eye.scale;
    expect([3, 9, 106, 2000, 2.5 * RADIUS].map(scaleAt)).toEqual([
      ...['window', 'window', 'town', 'town'],
      'planet',
    ]);
  });

  it('is where it has been sent from the first picture on, until it arrives', () => {
    const { eye, camera } = visitAt(260);
    eye.goTo('system');
    expect(eye.now).toMatchObject({ scale: 'system' });
    // A hand that takes hold of the land ends the flight, and with it the wish.
    camera.isFlying = false;
    expect(eye.now).toMatchObject({ scale: 'town' });
  });

  it('leaves the way to a system that is drawn together to the film, and the way back', () => {
    const { visit } = visitAt(260);
    const sent: string[] = [];
    const camera = { ...visit.view.camera, goTo: () => sent.push('free') > 0 };
    const at = (isOutside: boolean): Eye =>
      new Eye({
        ...{ ...visit, isOutside, goTo: (scale: string) => sent.push(scale) },
        view: { camera, filmsSystem: true },
      } as never as Visit);
    at(false).goTo('system');
    at(true).goTo('planet');
    at(false).goTo('planet');
    expect(sent).toEqual(['system', 'planet', 'free']);
  });

  it('knows when the town has slid out of the picture', () => {
    expect(visitAt(260, new Vector3(200, 0, 100)).eye.now.isAstray).toBe(false);
    expect(visitAt(260, new Vector3(4000, 0, 100)).eye.now.isAstray).toBe(true);
  });

  it('follows the film from the system down to a window', () => {
    const { eye, visit, camera } = visitAt(260);
    camera.isFree = false;
    expect(eye.now).toMatchObject({ scale: 'town', heading: null });
    const ends = { isOutside: 'system', isInOrbit: 'planet', isDown: 'window' } as const;
    for (const [flag, scale] of Object.entries(ends))
      expect(new Eye({ ...visit, [flag]: true } as never as Visit).scale).toBe(scale);
  });
});
