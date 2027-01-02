/** SKETCH: all three designs side by side, until one is chosen for each kind. */

import { RandomStream } from '../../core/random.ts';
import type { ObjectModel } from './model.ts';
import { DRAWINGS as ANSWERS } from './remains/answers.ts';
import { DRAWINGS as KEPT } from './remains/kept.ts';
import { REMAIN_KINDS, type RemainKind } from './remains/kinds.ts';
import { DRAWINGS as WRECKS } from './remains/wrecks.ts';
import { Shape } from './shape.ts';
import { modelOf } from './stand-in.ts';

const DESIGNS = [ANSWERS, WRECKS, KEPT];
export const REMAINS_VARIANTS = REMAIN_KINDS.length * DESIGNS.length;
export const remainVariant = (kind: RemainKind, design = 0): number =>
  design * REMAIN_KINDS.length + REMAIN_KINDS.indexOf(kind);

/** What a version tells of. */
export const remainKind = (variant: number): RemainKind =>
  REMAIN_KINDS[variant % REMAIN_KINDS.length]!;

export function remains(variant: number): ObjectModel {
  const kind = REMAIN_KINDS[variant % REMAIN_KINDS.length]!;
  const design = DESIGNS[Math.floor(variant / REMAIN_KINDS.length)]!;
  const shape = new Shape();
  const extent = design[kind](shape, new RandomStream('remains', kind));
  return modelOf({ mesh: shape.build(), ...extent, windows: [] });
}
