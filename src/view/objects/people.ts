/** A plain figure, so that every scene has a human scale. A stand-in, not the final person. */

import type { Rgb } from '../look.ts';
import { FINISH } from './model.ts';
import type { Paint, Point, Shape } from './shape.ts';

export interface FigureColors {
  skin: Rgb;
  hair: Rgb;
  top: Rgb;
  legs: Rgb;
}

/**
 * Adds a standing figure, 1.7 m tall, that faces along +x of the current place.
 * With \`watering\`, it holds a can out in front.
 */
export function addFigure(
  shape: Shape,
  place: (p: Point) => Point,
  colors: FigureColors,
  base: Omit<Paint, 'color'>,
  watering: boolean,
): void {
  const bar = (a: Point, b: Point, r: number, end = r): void => {
    shape.bar(place(a), place(b), r, 10, end);
  };
  shape.use({ ...base, color: colors.legs });
  bar([0.02, 0.08, 0.09], [0, 0.86, 0.1], 0.062, 0.088);
  bar([-0.02, 0.08, -0.09], [0, 0.86, -0.1], 0.062, 0.088);
  shape.use({ ...base, color: [0.05, 0.045, 0.04] });
  bar([-0.06, 0.045, 0.09], [0.16, 0.045, 0.09], 0.048, 0.04);
  bar([-0.09, 0.045, -0.09], [0.13, 0.045, -0.09], 0.048, 0.04);
  shape.use({ ...base, color: colors.top });
  shape.ball(place([0, 0.93, 0]), [0.145, 0.16, 0.19], 14);
  shape.ball(place([0.01, 1.16, 0]), [0.13, 0.27, 0.195], 16);
  shape.ball(place([0, 1.33, 0]), [0.105, 0.12, 0.2], 14);
  if (watering) {
    bar([0, 1.34, 0.18], [0.2, 1.1, 0.2], 0.055, 0.045);
    bar([0.2, 1.1, 0.2], [0.44, 1.14, 0.1], 0.043, 0.034);
    bar([0, 1.34, -0.18], [0.16, 1.12, -0.2], 0.055, 0.045);
    bar([0.16, 1.12, -0.2], [0.36, 1.24, -0.12], 0.043, 0.034);
  } else {
    bar([0, 1.34, 0.19], [0.03, 1.06, 0.25], 0.055, 0.045);
    bar([0.03, 1.06, 0.25], [0.12, 0.84, 0.23], 0.043, 0.034);
    bar([0, 1.34, -0.19], [0.03, 1.06, -0.25], 0.055, 0.045);
    bar([0.03, 1.06, -0.25], [0.12, 0.84, -0.23], 0.043, 0.034);
  }
  shape.use({ ...base, color: colors.skin });
  bar([0.005, 1.4, 0], [0.02, 1.5, 0], 0.048, 0.045);
  shape.ball(place([0.025, 1.59, 0]), [0.092, 0.115, 0.082], 16);
  shape.ball(place([0.115, 1.575, 0]), [0.018, 0.02, 0.014], 8);
  if (watering) {
    shape.ball(place([0.46, 1.145, 0.09]), 0.04, 10);
    shape.ball(place([0.38, 1.25, -0.11]), 0.04, 10);
  } else {
    shape.ball(place([0.13, 0.81, 0.23]), 0.04, 10);
    shape.ball(place([0.13, 0.81, -0.23]), 0.04, 10);
  }
  shape.use({ ...base, color: colors.hair });
  shape.ball(place([-0.012, 1.625, 0]), [0.1, 0.1, 0.092], 16);
  shape.ball(place([-0.075, 1.72, 0]), [0.05, 0.048, 0.05], 12);
  if (watering) {
    shape.use({ ...base, color: [0.33, 0.12, 0.06], gloss: 0.5 });
    const can = place([0.55, 1.03, 0.06]);
    shape.lathe(
      [
        [0.001, 0],
        [0.088, 0],
        [0.095, 0.02],
        [0.075, 0.17],
        [0.06, 0.18],
      ],
      14,
      can,
    );
    bar([0.62, 1.07, 0.05], [0.83, 1.17, 0.02], 0.018, 0.012);
    bar([0.47, 1.18, 0.07], [0.55, 1.23, 0.06], 0.012);
  }
}

/** Colors for a figure, spread so that neighbors differ. */
export function figureColors(pick: (count: number) => number): FigureColors {
  const skins: Rgb[] = [
    [0.44, 0.25, 0.16],
    [0.6, 0.38, 0.26],
    [0.2, 0.1, 0.06],
    [0.33, 0.18, 0.105],
  ];
  const hairs: Rgb[] = [
    [0.022, 0.016, 0.014],
    [0.07, 0.035, 0.02],
    [0.25, 0.25, 0.25],
  ];
  const tops: Rgb[] = [
    [0.42, 0.085, 0.035],
    [0.08, 0.17, 0.24],
    [0.45, 0.32, 0.09],
    [0.12, 0.2, 0.13],
  ];
  return {
    skin: skins[pick(skins.length)]!,
    hair: hairs[pick(hairs.length)]!,
    top: tops[pick(tops.length)]!,
    legs: [0.055, 0.065, 0.1],
  };
}

export const ROOM_FINISH = FINISH.room;
