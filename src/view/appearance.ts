/**
 * What the picture shows of somebody outside: how old they are, how tall, in which figure and suit.
 *
 * Age tells who is a child, and never height. A short woman is shorter than many a boy of fourteen,
 * and still she has the body of a woman.
 */

import { growthAt, outlineFor } from '../../objects/src/body/stature.ts';
import { GROWN } from './errands.ts';

export interface Appearance {
  readonly ageYears: number;
  /** Height at this age, compared with the 1.75 m of the grown figure. */
  readonly height: number;
  /** Shade of the suit. See `shades.ts`. */
  readonly shade: number;
}

export const isChild = ({ ageYears }: Pick<Appearance, 'ageYears'>): boolean => ageYears < GROWN;

/** How far somebody has grown up, as a share of the height that they come to. */
export const growthOf = ({ ageYears }: Pick<Appearance, 'ageYears'>): number =>
  ageYears < GROWN ? growthAt(ageYears) : 1;

/** The figure for somebody who has grown up so far, and the size of its copy at their height. */
export function figureFor(growth: number, height: number): { variant: number; size: number } {
  const { stature, size } = outlineFor(growth);
  return { variant: stature.version, size: (size * height) / growth };
}
