/**
 * The colors of the suits that people wear outside.
 *
 * Undyed canvas has the color of dry ground, and whoever wears it is gone after fifty steps.
 * Where one wrong turn in fog or dust can cost a life, people dye what they go out in, as crews
 * in the Antarctic do. They take what differs most from the ground that they live on.
 */

import { Vector2 } from 'three';
import { BONES } from '../../objects/src/body/bones.ts';
import type { Look, Rgb } from './look.ts';
import type { ObjectModel } from './objects/model.ts';

/** A person in a suit, whose cloth gets the dye of this world. */
export interface SuitedModel extends ObjectModel {
  suited: true;
  /** Whether it has one of the looks of `figures.ts`, whose cloth says by itself what takes a dye. */
  colored?: boolean;
}

/** The shade of somebody whom nobody knows, from 0 to 1. See `shades.ts`. */
export const PLAIN_SHADE = 0.5;

/** Meters from the hem of a hood to its top. */
const HOOD_METERS = 0.34;

/**
 * Where the hood is, which keeps the color of its canvas: the number of the joint that carries it,
 * and for somebody who only sits, and has no joints, the height at which it begins.
 */
export function hoodOf({ joints, height }: Pick<SuitedModel, 'joints' | 'height'>): Vector2 {
  if (!joints) return new Vector2(-1, height - HOOD_METERS);
  // Joint 0 stands still, so the shader counts from 1.
  return new Vector2((joints.bones ?? []).indexOf(BONES.indexOf('head')) + 1 || -1, Infinity);
}

/** What a small workshop can make from minerals and simple chemistry, as linear colors. */
const DYES: readonly Rgb[] = [
  // Red lead, saffron, verdigris, and cobalt.
  [0.66, 0.115, 0.026],
  [0.74, 0.37, 0.03],
  [0.04, 0.33, 0.33],
  [0.075, 0.15, 0.46],
];
/** Clouds and shade change how bright a thing is, but hardly its hue. So hue counts for more. */
const HUE_COUNTS = 2.5;

/** A color as the eye sorts it: how light it is, and how far to red and to yellow (Oklab). */
function seen([r, g, b]: Rgb): Rgb {
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b);
  const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b);
  const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [
    0.2105 * l + 0.7936 * m - 0.0041 * s,
    1.978 * l - 2.4286 * m + 0.4506 * s,
    0.0259 * l + 0.7828 * m - 0.8087 * s,
  ];
}

/** How far apart two colors are for somebody who looks from far away. */
function contrast(a: Rgb, b: Rgb): number {
  const [[la, xa, ya], [lb, xb, yb]] = [seen(a), seen(b)];
  return Math.hypot(la - lb, HUE_COUNTS * (xa - xb), HUE_COUNTS * (ya - yb));
}

/** Meters of air through which most of the light in the shade has come. */
const SHADE_METERS = 3000;

/** The ground where only the sky lights it. In dense air, that light is blue. */
function shadeOn(ground: Rgb, gas: Rgb): Rgb {
  const most = Math.max(...gas);
  const share = 1 - Math.exp(-most * SHADE_METERS);
  const [r, g, b] = ground.map((value, i) => value * (1 + (gas[i]! / (most || 1) - 1) * share));
  return [r!, g!, b!];
}

/**
 * The dye that most people here wear, and the one that some prefer. Both stand out from the ground
 * in the light of the star and in the shade.
 */
export function suitDyes({
  ground: { plain, frost, frostColor },
  gas,
}: Pick<Look, 'ground' | 'gas'>): readonly [Rgb, Rgb] {
  const [r, g, b] = plain.map((value, i) => value + (frostColor[i]! - value) * frost);
  const ground: Rgb = [r!, g!, b!];
  const behind = [ground, shadeOn(ground, gas.extinction)];
  const standsOut = (dye: Rgb): number => Math.min(...behind.map((color) => contrast(dye, color)));
  const [first, second] = DYES.toSorted((one, other) => standsOut(other) - standsOut(one));
  return [first!, second!];
}
