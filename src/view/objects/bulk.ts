/**
 * How high a designed object reaches over each square meter of its lot.
 *
 * `tools/objects/` measures it once for every object, so that it is known before any mesh arrives.
 * People need it who put a scaffold around a building that does not stand yet.
 */

import type { ObjectModel } from './model.ts';

/** Heights over squares of one meter. The first one has its corner at `x`, `z`. */
export interface Bulk {
  /** In whole meters from the origin of the object. */
  readonly x: number;
  readonly z: number;
  readonly columns: number;
  readonly rows: number;
  /** In meters, row after row. 0 where nothing stands. */
  readonly heights: readonly number[];
}

/** One letter for each step of the height. */
const LETTERS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_';
const STEP_METERS = 0.25;

/** Writes heights as text, rounded up. Whatever is higher than the last letter gets that one. */
export function packBulk({ x, z, columns, heights }: Bulk): string {
  const letters = heights.map(
    (height) => LETTERS[Math.min(LETTERS.length - 1, Math.ceil(Math.max(0, height) / STEP_METERS))]!,
  );
  return `${x} ${z} ${columns} ${letters.join('')}`;
}

export function unpackBulk(text: string): Bulk {
  const [x, z, columns, letters] = text.split(' ') as [string, string, string, string];
  return {
    ...{ x: Number(x), z: Number(z), columns: Number(columns) },
    rows: letters.length / Number(columns),
    heights: [...letters].map((letter) => LETTERS.indexOf(letter) * STEP_METERS),
  };
}

const measured = new WeakMap<ObjectModel, string>();
const unpacked = new WeakMap<ObjectModel, Bulk>();

/** Remembers what was measured for a model. */
export function setBulk(model: ObjectModel, text: string): void {
  measured.set(model, text);
}

/** What stands over the lot of a model. Without a measure, that is a box of its size. */
export function bulkOf(model: ObjectModel): Bulk {
  const known = unpacked.get(model);
  if (known) return known;
  const text = measured.get(model);
  if (text !== undefined) {
    const bulk = unpackBulk(text);
    unpacked.set(model, bulk);
    return bulk;
  }
  const [x, z] = [-Math.ceil(model.width / 2), -Math.ceil(model.depth / 2)];
  const [columns, rows] = [-2 * x, -2 * z];
  return { x, z, columns, rows, heights: Array<number>(columns * rows).fill(model.height) };
}
