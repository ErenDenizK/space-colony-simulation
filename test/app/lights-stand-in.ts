/** A town and a canvas for the tests of the lights, without a simulation and without a browser. */

import type { Life } from '../../src/app/lights/places.ts';
import { hashKey } from '../../src/core/random.ts';

const DAYS = 36_500;

function luck(id: number, purpose: string): number {
  return hashKey('stand-in', purpose, id) / 4294967296;
}

/**
 * A town that grows for a hundred years. Every fifth person comes with a ship, the others are born
 * to somebody who came before. About two thirds live to its last day.
 */
export function townOf(count: number): Life[] {
  const comings = Array.from({ length: count }, (_, i) => {
    const day = Math.floor(Math.sqrt(i / count) * DAYS);
    const isBorn = i > 40 && i % 5 !== 0;
    return { isBorn, arrivedDay: isBorn ? day : Math.floor(day / 780) * 780 };
  });
  // Numbers are given out in the order in which people come, as the simulation does.
  comings.sort((a, b) => a.arrivedDay - b.arrivedDay);
  return comings.map(({ isBorn, arrivedDay }, id): Life => {
    const parent = Math.floor(id * (0.5 + 0.45 * luck(id, 'parent')));
    const goneOn = arrivedDay + 200 + Math.floor(luck(id, 'years') * 32_000);
    return {
      id,
      arrivedDay,
      parents: isBorn ? [parent, parent] : null,
      end: goneOn < DAYS ? { day: goneOn, kind: 'died', cause: 'old age', event: 0 } : null,
    };
  });
}

/** What a canvas shows, and how much of it has been handed over how often. */
export class Shown {
  bytes = new Uint8ClampedArray(0);
  width = 0;
  height = 0;
  /** The width and the height of everything that was put on the canvas. */
  puts: [number, number][] = [];

  /** Red, green, blue, and opacity of a pixel. */
  at(x: number, y: number): number[] {
    const from = (Math.floor(y) * this.width + Math.floor(x)) * 4;
    return [...this.bytes.subarray(from, from + 4)];
  }

  /** The bounds of everything that is not dark: left, top, right, bottom. */
  get bounds(): [number, number, number, number] {
    let [left, top, right, bottom] = [this.width, this.height, 0, 0];
    for (let y = 0; y < this.height; y += 1)
      for (let x = 0; x < this.width; x += 1) {
        if (this.bytes[(y * this.width + x) * 4 + 3] === 0) continue;
        [left, right] = [Math.min(left, x), Math.max(right, x + 1)];
        [top, bottom] = [Math.min(top, y), Math.max(bottom, y + 1)];
      }
    return [left, top, right, bottom];
  }
}

/** A canvas that only remembers what is put on it. */
export function standInCanvas(): { canvas: HTMLCanvasElement; shown: Shown } {
  const shown = new Shown();
  const context = {
    createImageData: (width: number, height: number) => ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }),
    putImageData: (
      image: { width: number; height: number; data: Uint8ClampedArray },
      _toX: number,
      _toY: number,
      left: number,
      top: number,
      width: number,
      height: number,
    ) => {
      if (shown.bytes.length !== image.data.length) {
        shown.bytes = new Uint8ClampedArray(image.data.length);
        shown.width = image.width;
        shown.height = image.height;
      }
      shown.puts.push([width, height]);
      for (let y = top; y < top + height; y += 1) {
        const from = (y * image.width + left) * 4;
        shown.bytes.set(image.data.subarray(from, from + width * 4), from);
      }
    },
  };
  const canvas = { width: 0, height: 0, getContext: () => context };
  Object.assign(context, { canvas });
  return { canvas: canvas as unknown as HTMLCanvasElement, shown };
}
