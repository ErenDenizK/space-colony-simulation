/** The skin of the ground, drawn for a page before anybody has looked for the prints on it. */

import { Vector3, WebGLArrayRenderTarget, type Scene, type WebGLRenderer } from 'three';
import { expect, it } from 'vitest';
import type { Footing } from '../../src/core/planet/footing.ts';
import { Floor } from '../../src/view/floor.ts';
import type { Way } from '../../src/view/ways.ts';
import { Work } from '../../src/view/work.ts';

const footing: Footing = {
  loose: 1,
  frozen: 0,
  wet: 0,
  liquid: null,
  snow: 0,
  crusted: 0,
  sinkMillimeters: 14,
  printDays: 4000,
  windReach: 1,
  rippleMeters: 0.1,
  grainMillimeters: 0.1,
  holdsEdges: 0.5,
  clings: 0.5,
};

/** A busy way straight through the middle. */
const way: Way = {
  ends: [0, 1],
  points: [
    [-60, 0],
    [0, 1],
    [60, 0],
  ],
  used: 30,
  half: 0.6,
  loads: 0,
  gate: null,
};

/** Draws one page and returns how many meshes with prints went to the graphics card. */
function printsDrawn(floor: Floor, place: Vector3, isPatient: boolean): number {
  let meshes = 0;
  const renderer = {
    setRenderTarget: () => undefined,
    render: (scene: Scene) => {
      for (const { name } of scene.children) if (name === 'prints') meshes += 1;
    },
  } as unknown as WebGLRenderer;
  const target = new WebGLArrayRenderTarget(4, 4, 2);
  floor.sketch(renderer, target, 0, place, 0.01, true, isPatient);
  return meshes;
}

function walkedOn(work: Work | null): Floor {
  const floor = new Floor({}, 4);
  floor.work = work;
  floor.setWalks([{ what: way, used: 1 }], [], footing);
  floor.takeChanges();
  return floor;
}

it('draws a page without prints first, and tells once they are there', () => {
  const work = new Work();
  const floor = walkedOn(work);
  const page = new Vector3(4, 0, 6);
  const elsewhere = new Vector3(300, 300, 6);
  expect(printsDrawn(floor, page, false)).toBe(0);
  expect(floor.takeChanges()).toBeNull();
  work.finish();
  const isTouched = floor.takeChanges();
  expect(isTouched?.(page.clone())).toBe(true);
  expect(isTouched?.(elsewhere)).toBe(false);
  expect(floor.takeChanges()).toBeNull();
  expect(printsDrawn(floor, page, false)).toBeGreaterThan(0);
  work.finish();
  expect(floor.takeChanges()).toBeNull();
});

it('looks for the prints of a second page after the first search has ended', async () => {
  const work = new Work();
  const floor = walkedOn(work);
  printsDrawn(floor, new Vector3(4, 0, 6), false);
  work.finish();
  await Promise.resolve();
  await Promise.resolve();
  floor.takeChanges();
  const other = new Vector3(48, 0, 6);
  printsDrawn(floor, other, false);
  work.finish();
  expect(floor.takeChanges()?.(other)).toBe(true);
});

it('waits for the prints where every picture has to be whole', () => {
  expect(printsDrawn(walkedOn(new Work()), new Vector3(4, 0, 6), true)).toBeGreaterThan(0);
  expect(printsDrawn(walkedOn(null), new Vector3(4, 0, 6), false)).toBeGreaterThan(0);
});
