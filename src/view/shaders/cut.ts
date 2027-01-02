/**
 * How a pattern is cut out of the block of noise, so that it never shows a period.
 *
 * The block repeats after its own width, along each of its axes. A read along two of them, with a
 * constant for the third, shows the same picture again after each width: wallpaper. So does a read
 * at a place on the planet, because the town's east is one of the planet's axes. A slanted plane does
 * not help either. Nothing in the block is wider than a quarter of it, so every plane comes so near
 * to a place where it has already been, after two or three widths, that the picture returns by nine
 * tenths.
 *
 * These cuts are slanted, and they rise and fall as well, slowly enough that nothing in them is
 * stretched by more than a third. Where two places would show the same, one of them now lies at
 * another depth. That takes four sines and no read. `test/view/cut.test.ts` measures how much still
 * returns.
 */

import { RandomStream } from '../../core/random.ts';

/** Two sides of the plane and the way across it. Each has the length 1, at right angles. */
const ALONG = [0.8507, 0, 0.5257] as const;
const ASIDE = [-0.1746, 0.9432, 0.2826] as const;
const ACROSS = [-0.4959, -0.3322, 0.8024] as const;
/** Height of the waves in widths of the block, and what makes them long and bent. */
const RISE = 0.55;
const WAVES = [0.97, 2.2, 0.41, 0.79, 2.1, 0.33, 2] as const;
/** On a planet, one of the two waves runs along its z axis and the other one along this line, in x and y. */
const LINE = [0.4, -0.9] as const;

type Place = [x: number, y: number, z: number];

function riseAt(x: number, y: number): number {
  const [a, b, c, d, e, f, g] = WAVES;
  return RISE * (Math.sin(a * x + b * Math.sin(c * y)) + Math.sin(d * y + e * Math.sin(f * x + g)));
}

function sum(x: number, y: number, up: number): Place {
  const on = (i: 0 | 1 | 2): number => x * ALONG[i] + y * ASIDE[i] + up * ACROSS[i];
  return [on(0), on(1), on(2)];
}

/** The place in the block for a place on the ground, both in widths of the block. */
export function cutAt(x: number, y: number): Place {
  return sum(x, y, riseAt(x, y));
}

/** The same for a place on or in a planet, along the planet's own axes. */
export function cutThrough(x: number, y: number, z: number): Place {
  return sum(x, z, y + riseAt(LINE[0] * x + LINE[1] * y, z));
}

/**
 * How much longer the waves are, and how high, where a slope is read out of the block. A steep wave draws
 * a pattern out to two or three times its length in some places. In a color nobody sees that. In
 * the relief of the land it looks as if somebody had combed it. The price: a piece of the pattern returns
 * by up to seven tenths. So something else has to lie over it.
 */
const GENTLE = { along: 0.3, rise: 1.2 } as const;

/** A cut like `cutThrough` that stretches nothing by more than half. */
export function cutGently(x: number, y: number, z: number): Place {
  const k = GENTLE.along;
  return sum(x, z, y + GENTLE.rise * riseAt(k * (LINE[0] * x + LINE[1] * y), k * z));
}

/**
 * The first cut for a pattern that moves on, and begins its way again after so many widths, a whole
 * number. Slant and waves turn a little, so that the picture there is the one at the start.
 */
export function cutAround(x: number, y: number, around: number): Place {
  const whole = (value: number): number => Math.round(value * around) / around;
  const wave = (value: number): number => whole(value / (2 * Math.PI)) * 2 * Math.PI;
  const [a, b, c, d, e, f, g] = WAVES;
  const rise =
    RISE *
    (Math.sin(wave(a) * x + b * Math.sin(wave(c) * y)) +
      Math.sin(wave(d) * y + e * Math.sin(wave(f) * x + g)));
  const on = (i: 0 | 1 | 2): number => x * whole(ALONG[i]) + y * whole(ASIDE[i]) + rise * ACROSS[i];
  return [on(0), on(1), on(2)];
}

/** Where a world begins in the block of noise, in widths of it. Its name decides. */
export function lotsOf(world: string): Place {
  const random = new RandomStream(world, 'lots');
  // In steps that a shader holds exactly.
  const lot = (): number => Math.floor(random.uniform() * 65_536) / 65_536;
  return [lot(), lot(), lot()];
}

const number = (value: number): string => (Number.isInteger(value) ? `${value}.0` : `${value}`);
const vector = (values: readonly number[]): string =>
  `vec${values.length}(${values.map(number).join(', ')})`;
const [A, B, C, D, E, F, G] = WAVES.map(number);

/**
 * The same in the shader. Two patterns that must not know of each other start at different places,
 * and so does each world (`uLots`): towns would stand between the same rocks otherwise, in other
 * colors. Several parts of one program may bring it along.
 */
export const CUT = /* glsl */ `
#ifndef CUT_AT
#define CUT_AT
uniform vec3 uLots; // where this world begins in the block of noise, in widths of it
float riseAt(vec2 q) {
  return ${number(RISE)} * (sin(${A} * q.x + ${B} * sin(${C} * q.y)) + sin(${D} * q.y + ${E} * sin(${F} * q.x + ${G})));
}
vec3 cutAt(vec2 q) {
  return q.x * ${vector(ALONG)} + q.y * ${vector(ASIDE)} + riseAt(q) * ${vector(ACROSS)} + uLots;
}
/** From one place of \`cutAt\` to another one so close that the waves are level between them. */
vec3 cutBeside(vec2 way) { return way.x * ${vector(ALONG)} + way.y * ${vector(ASIDE)}; }
vec3 cutAround(vec2 q, float around) {
  vec4 waves = floor(vec4(${A}, ${C}, ${D}, ${F}) * around / 6.2831853 + 0.5) * 6.2831853 / around;
  float rise = ${number(RISE)} * (sin(waves.x * q.x + ${B} * sin(waves.y * q.y)) + sin(waves.z * q.y + ${E} * sin(waves.w * q.x + ${G})));
  vec3 along = floor(${vector(ALONG)} * around + 0.5) / around;
  vec3 aside = floor(${vector(ASIDE)} * around + 0.5) / around;
  return q.x * along + q.y * aside + rise * ${vector(ACROSS)};
}
vec3 cutThrough(vec3 q) {
  return q.x * ${vector(ALONG)} + q.z * ${vector(ASIDE)} + (q.y + riseAt(vec2(dot(q.xy, ${vector(LINE)}), q.z))) * ${vector(ACROSS)} + uLots;
}
vec3 cutGently(vec3 q) {
  float rise = ${number(GENTLE.rise)} * riseAt(${number(GENTLE.along)} * vec2(dot(q.xy, ${vector(LINE)}), q.z));
  return q.x * ${vector(ALONG)} + q.z * ${vector(ASIDE)} + (q.y + rise) * ${vector(ACROSS)} + uLots;
}
#endif
`;
