import { Frustum, Matrix4, PerspectiveCamera, Sphere, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  PageBook,
  onMap,
  parentOf,
  squareAt,
  texelOf,
  widthOf,
  type Sight,
} from '../../src/view/pages.ts';
import { cornersOnMap, withoutFarSide } from '../../src/view/ground-pages.ts';
import { GROUND_PATCHES } from '../../src/view/terrain-mesh.ts';
import { buildWorld } from '../../src/view/world.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { PAGE_LEVELS, TABLE_SIDE } from '../../src/view/shaders/pages.ts';

type Triangle = [number, number, number];

const RADIUS = 34_000;
const HEIGHT = 1350;
/** As many as medium quality has. */
const ROOM = 768;

/** An eye above a smooth planet. */
function sightFrom(eye: Vector3, target: Vector3, angle = 36): Sight {
  const camera = new PerspectiveCamera(angle, 1.6, 0.1, 1e6);
  camera.position.copy(eye);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const frustum = new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
  return {
    eye: eye.toArray(),
    perRadian: HEIGHT / 2 / Math.tan((angle * Math.PI) / 360),
    sees: (middle, radius) => frustum.intersectsSphere(new Sphere(new Vector3(...middle), radius)),
  };
}

function bookOf(room: number): PageBook {
  const book = new PageBook(room);
  book.setGround({
    radius: RADIUS,
    distance: RADIUS,
    heightAt: (x, z) => Math.sqrt(Math.max(RADIUS ** 2 - x * x - z * z, 0)) - RADIUS,
  });
  return book;
}

const never = (): boolean => false;

/** The eye above the town, up to the whole planet. */
const views: [string, Sight][] = [
  ['a person', sightFrom(new Vector3(9, 1.7, 10), new Vector3(0, 1.5, 0))],
  ['a hill', sightFrom(new Vector3(361, 17, -4), new Vector3(0, 2, 0))],
  ['95 m', sightFrom(new Vector3(80, 95, 80), new Vector3(0, 0, 0), 50)],
  ['straight down', sightFrom(new Vector3(0, 60, 0.1), new Vector3(0, 0, 0))],
  ['2 km', sightFrom(new Vector3(2000, 2000, 0), new Vector3(0, 0, 0))],
  ['orbit', sightFrom(new Vector3(20_000, 90_000, 0), new Vector3(0, -RADIUS, 0))],
  ['the far side', sightFrom(new Vector3(0, -150_000, 100), new Vector3(0, -RADIUS, 0))],
];

describe('pages of the land', () => {
  it.each(views)('find room for all that %s sees', (_, sight) => {
    const book = bookOf(ROOM);
    const drawn = book.turn(sight, 0, Infinity, never);
    expect(book.isWhole).toBe(true);
    expect(drawn.length).toBeGreaterThan(3);
    expect(drawn.length).toBeLessThan(ROOM);
    // A few more would not hurt, but texels twice as wide as a pixel would.
    expect(book.bias).toBeLessThan(0.9);
    const keys = new Set(drawn.map(({ key }) => key));
    // Whatever a page falls back to while it is missing is there as well.
    for (const page of drawn)
      if (page.level < PAGE_LEVELS - 1) expect(keys).toContain(parentOf(page).key);
    expect(new Set(drawn.map(({ layer }) => layer)).size).toBe(drawn.length);
  });

  it('come a few at a time, and are complete after a while', () => {
    const book = bookOf(ROOM);
    const [, sight] = views[2]!;
    let pictures = 0;
    while (!book.isWhole && pictures < 500) {
      expect(book.turn(sight, pictures / 60, 10, never).length).toBeLessThanOrEqual(10);
      pictures += 1;
    }
    expect(book.isWhole).toBe(true);
    expect(pictures).toBeLessThan(120);
    expect(book.turn(sight, pictures / 60, 10, never)).toEqual([]);
  });

  it('make way for others, and are not found in the table any more', () => {
    const book = bookOf(64);
    const places = Array.from({ length: 12 }, (_, i) =>
      sightFrom(new Vector3(i * 40, 12, 0), new Vector3(i * 40 + 10, 0, 10)),
    );
    for (const [i, sight] of places.entries())
      for (let k = 0; k < 90; k += 1) book.turn(sight, i * 2 + k / 60, 10, never);
    expect(book.pages.size).toBeLessThanOrEqual(64);
    const layers = new Set([...book.pages.values()].map(({ layer }) => layer));
    expect(layers.size).toBe(book.pages.size);
    let found = 0;
    for (let at = 0; at < book.table.length; at += 4) {
      if (book.table[at + 3] === 0) continue;
      found += 1;
      expect(layers).toContain(book.table[at]! + 256 * book.table[at + 1]!);
    }
    expect(found).toBeLessThanOrEqual(book.pages.size);
  });

  it('are drawn anew in turn, and none is forgotten', () => {
    const book = bookOf(ROOM);
    const [, sight] = views[0]!;
    const all = book.turn(sight, 0, Infinity, never);
    const worn = new Set(all.map(({ key }) => key));
    let pictures = 0;
    while (worn.size > 0 && pictures < 200) {
      for (const { key } of book.turn(sight, 1, 10, ({ key: one }) => worn.has(one)))
        expect(worn.delete(key)).toBe(true);
      pictures += 1;
    }
    expect(pictures).toBe(Math.ceil(all.length / 10));
  });

  it('lie on a map that keeps places near the town and areas far away', () => {
    expect(onMap(120, -0.2, -40, RADIUS)).toEqual([120, -40]);
    const [x, z] = onMap(0, -RADIUS, RADIUS, RADIUS);
    expect(x).toBe(0);
    expect(z).toBeCloseTo(RADIUS * Math.SQRT2, 3);
  });

  it('are told apart by the table wherever two of them could meet in one picture', () => {
    // The mark in the table repeats after 16 widths of the table.
    const span = widthOf(0) * TABLE_SIDE * 16;
    expect(span).toBeGreaterThan(1000);
    expect(widthOf(PAGE_LEVELS - 1)).toBeGreaterThan(2 * 2 * RADIUS);
    expect(texelOf(0)).toBeCloseTo(0.01);
    expect(squareAt(3, -1, 5).key).not.toBe(squareAt(3, 5, -1).key);
  });
});

describe('the ground on the map of the pages', () => {
  it('covers each place once, although a planet has a far side', () => {
    const { mesh, frame, look } = buildWorld(
      PRESETS.find(({ id }) => id === 'mars')!,
      64,
    );
    const corners = cornersOnMap(mesh, frame.distance);
    const covers = (x: number, z: number): number => {
      let found = 0;
      for (const patch of mesh.patches.slice(0, GROUND_PATCHES)) {
        const end = patch.start + withoutFarSide(mesh, patch, corners, look.radius);
        for (let i = patch.start; i < end; i += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => mesh.indices[i + k]! * 2) as Triangle;
          const side = (from: number, to: number): number =>
            (corners[to]! - corners[from]!) * (z - corners[from + 1]!) -
            (corners[to + 1]! - corners[from + 1]!) * (x - corners[from]!);
          const sides = [side(a, b), side(b, c), side(c, a)].map(Math.sign);
          if (sides.every((one) => one === sides[0])) found += 1;
        }
      }
      return found;
    };
    const places = [
      [5.1, 5.3],
      [-5.2, -5.7],
      [40.3, -41.7],
      [-303, 291],
      [9000, -12_345],
      [-45_000, 1234],
    ] as const;
    for (const [x, z] of places) expect(covers(x, z), `${x}, ${z}`).toBe(1);
  });
});
