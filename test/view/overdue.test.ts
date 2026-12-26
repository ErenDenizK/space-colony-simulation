/** Maps of shadows that catch up with a town, one in each picture. */

import { Sphere, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Overdue } from '../../src/view/overdue.ts';

const ball = (x: number): Sphere => new Sphere(new Vector3(x, 0, 0), 5);

describe('maps that are out of date', () => {
  it('take turns until each of them has seen every change', () => {
    const overdue = new Overdue(3);
    overdue.add([ball(1)]);
    const first = overdue.next()!;
    // The town changes again before the others had their turn.
    overdue.add([ball(2)]);
    const rest = [overdue.next()!, overdue.next()!, overdue.next()!];
    expect([first, ...rest].map(({ map }) => map)).toEqual([0, 1, 2, 0]);
    expect(rest.map(({ balls }) => balls.map(({ center }) => center.x))).toEqual([
      [1, 2],
      [1, 2],
      [2],
    ]);
    expect(overdue.isAny).toBe(false);
    expect(overdue.next()).toBeNull();
  });

  it('are drawn as a whole once the ground has sunk, whatever else has changed', () => {
    const overdue = new Overdue(3);
    overdue.add([ball(1)]);
    overdue.addWhole(2);
    expect([overdue.next(), overdue.next(), overdue.next()]).toEqual([
      { map: 0, whole: true, balls: [] },
      { map: 1, whole: true, balls: [] },
      { map: 2, whole: false, balls: [ball(1)] },
    ]);
  });

  it('owe nothing once they have been drawn anew for another reason', () => {
    const overdue = new Overdue(3);
    overdue.add([ball(1)]);
    overdue.settle(2);
    expect(overdue.next()!.map).toBe(2);
    expect(overdue.isAny).toBe(false);
  });
});
