import {
  BufferGeometry,
  Frustum,
  Matrix4,
  PerspectiveCamera,
  Sphere,
  Vector3,
  type IUniform,
  type WebGLRenderer,
} from 'three';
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
import { cornersOnMap, hasLand, pageMapOf, piecesOf } from '../../src/view/page-map.ts';
import { GroundPages } from '../../src/view/ground-pages.ts';
import { buildWorld } from '../../src/view/world.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { PAGE_LEVELS, TABLE_SIDE } from '../../src/view/page-sizes.ts';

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

const ALL = { missing: Infinity, worn: Infinity };
const TEN = { missing: 10, worn: 10 };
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
    const drawn = book.turn(sight, 0, ALL, never);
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
      expect(book.turn(sight, pictures / 60, TEN, never).length).toBeLessThanOrEqual(10);
      pictures += 1;
    }
    expect(book.isWhole).toBe(true);
    expect(pictures).toBeLessThan(120);
    expect(book.turn(sight, pictures / 60, TEN, never)).toEqual([]);
  });

  it('make way for others, and are not found in the table any more', () => {
    const book = bookOf(64);
    const places = Array.from({ length: 12 }, (_, i) =>
      sightFrom(new Vector3(i * 40, 12, 0), new Vector3(i * 40 + 10, 0, 10)),
    );
    for (const [i, sight] of places.entries())
      for (let k = 0; k < 90; k += 1) book.turn(sight, i * 2 + k / 60, TEN, never);
    expect(book.pages.size).toBeLessThanOrEqual(64);
    const layers = new Set([...book.pages.values()].map(({ layer }) => layer));
    expect(layers.size).toBe(book.pages.size);
    let found = 0;
    for (let at = 0; at < book.table.length; at += 4) {
      if (book.table[at + 3] === 0) continue;
      found += 1;
      expect(layers).toContain(book.table[at]! + 256 * (book.table[at + 1]! & 3));
    }
    expect(found).toBeLessThanOrEqual(book.pages.size);
  });

  it('are drawn anew in turn, and none is forgotten', () => {
    const book = bookOf(ROOM);
    const [, sight] = views[0]!;
    const all = book.turn(sight, 0, ALL, never);
    const worn = new Set(all.map(({ key }) => key));
    let pictures = 0;
    while (worn.size > 0 && pictures < 200) {
      for (const { key } of book.turn(sight, 1, TEN, ({ key: one }) => worn.has(one)))
        expect(worn.delete(key)).toBe(true);
      pictures += 1;
    }
    expect(pictures).toBe(Math.ceil(all.length / 10));
  });

  it('take turns under a star that never stands still', () => {
    const book = bookOf(ROOM);
    const [, sight] = views[0]!;
    const all = book.turn(sight, 0, ALL, never);
    const drawn = new Set<number>();
    for (let picture = 0; picture < Math.ceil(all.length / 10); picture += 1)
      for (const { key } of book.turn(sight, picture / 30, TEN, () => true)) drawn.add(key);
    expect(drawn.size).toBe(all.length);
  });

  it('lose shade that is too old little by little, and get it back the same way', () => {
    const book = bookOf(ROOM);
    const [, sight] = views[0]!;
    const [page] = book.turn(sight, 0, ALL, never);
    const freshAt = (now: number, light: number): number => {
      book.turn(sight, now, TEN, never, () => light);
      return page!.fresh;
    };
    expect(freshAt(1, 1)).toBe(1);
    expect(freshAt(1.05, 0)).toBeCloseTo(0.8);
    expect(book.isWhole).toBe(false);
    expect(freshAt(1.4, 0)).toBe(0);
    expect(book.isWhole).toBe(true);
    expect(freshAt(1.45, 1)).toBeCloseTo(0.2);
    // The table keeps it beside the number of the layer.
    const at = book.table.findIndex(
      (value, i) =>
        i % 4 === 0 &&
        book.table[i + 3]! > 0 &&
        value + 256 * (book.table[i + 1]! & 3) === page!.layer,
    );
    expect(book.table[at + 1]! >> 2).toBe(Math.round(0.2 * 63));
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
    const pieces = piecesOf(mesh, corners, look.radius);
    const covers = (x: number, z: number): number => {
      let found = 0;
      for (const { start, count, low, high } of pieces) {
        if (x < low[0] || x > high[0] || z < low[1] || z > high[1]) continue;
        for (let i = start; i < start + count; i += 3) {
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

  it('knows the squares with dry land, and all that they are part of', () => {
    const { mesh, frame, look, pageMap } = buildWorld(
      PRESETS.find(({ id }) => id === 'maren')!,
      120,
    );
    // The worker sends it along, so that the page does not have to go through all triangles.
    expect(pageMap).toEqual(pageMapOf(mesh, { radius: look.radius, distance: frame.distance }));
    const { land } = pageMap!;
    const corners = cornersOnMap(mesh, frame.distance);
    const isLandAt = (x: number, z: number, level: number): boolean => {
      const width = widthOf(level);
      return hasLand(land!, squareAt(level, Math.floor(x / width), Math.floor(z / width)));
    };
    let dry = 0;
    for (const { start, kinds } of mesh.patches.slice(0, 100))
      for (let i = start; i < start + kinds![0]; i += 3 * 97) {
        const [x, z] = [0, 1].map((axis) =>
          [0, 1, 2].reduce((sum, k) => sum + corners[mesh.indices[i + k]! * 2 + axis]! / 3, 0),
        ) as [number, number];
        dry += 1;
        for (const level of [0, 6, 11, PAGE_LEVELS - 1])
          expect(isLandAt(x, z, level), `${x}, ${z}, level ${level}`).toBe(true);
      }
    expect(dry).toBeGreaterThan(100);
    // Most of Maren is water, and nobody draws pages for that.
    const all = 400;
    const wet = Array.from({ length: all }, (_, i) => {
      const [far, turn] = [look.radius * 1.9 * Math.sqrt((i + 0.5) / all), i * 2.39996];
      return isLandAt(far * Math.cos(turn), far * Math.sin(turn), 9);
    }).filter((isLand) => !isLand);
    expect(wet.length).toBeGreaterThan(all / 5);
  });
});

describe('the ground of another world', () => {
  it('gives back that of the one before', () => {
    const { mesh, frame, look, pageMap } = buildWorld(PRESETS[0]!, 24);
    const renderer = { getContext: () => ({ getParameter: () => 64 }) } as unknown as WebGLRenderer;
    const shared = new Proxy({} as Record<string, IUniform>, {
      get: (all, name: string) => (all[name] ??= { value: null }),
    });
    const pages = new GroundPages(renderer, shared, 64);
    const place = { radius: look.radius, distance: frame.distance };
    const gone: string[] = [];
    for (const name of ['first', 'second']) {
      const geometry = new BufferGeometry();
      geometry.addEventListener('dispose', () => gone.push(name));
      pages.setGround(mesh, pageMap!, place, geometry);
    }
    expect(gone).toEqual(['first']);
  });
});
