import { Color } from 'three';
import { gray } from '../../../../buildings/resident/cloth';

/**
 * `buildings/` and `objects/` each find a three.js of their own, so a color of one is no `Color` for
 * the other, and sculptors ask with `instanceof`. Both classes learn to know a color by its mark.
 * It can go once the bundler joins the two (`resolve.dedupe: ['three']`).
 */
const isColor = (value: unknown): boolean =>
  (value as { isColor?: boolean } | null)?.isColor === true;

for (const kind of new Set([Color, gray(1).constructor]))
  Object.defineProperty(kind, Symbol.hasInstance, { value: isColor, configurable: true });
