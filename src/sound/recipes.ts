/**
 * What each voice is made of: a loop, and the filter behind it. The player builds it, and the ear
 * reads here how much of a voice lies in some band, because only what is alike hides a sound.
 */

import type { HitName, LoopName } from './samples.ts';

/** Everything that goes on and on. Each has one loop of samples and one filter in the player. */
export const LASTING = [
  'rush',
  'left',
  'right',
  'front',
  'rope',
  'kite',
  'grains',
  'rain',
  'roof',
  'surf',
  'fans',
  'pumps',
  'works',
  'rotor',
  'talk',
  'street',
  'ship',
  'suit',
] as const;
export type Lasting = (typeof LASTING)[number];

export interface Recipe {
  loop: LoopName;
  filter: 'lowpass' | 'bandpass';
  /** How narrow the filter is. */
  q: number;
  /** Filters in a row, each like the first. */
  times: number;
  /** Makes up for what a narrow filter takes from noise. */
  lift: number;
  /** Seconds in which it follows a change. */
  follows: number;
}

const lasting = (
  loop: LoopName,
  filter: Recipe['filter'],
  { q = 0.5, times = 1, lift = 1, follows = 0.15 } = {},
): Recipe => ({ loop, filter, q, times, lift, follows });

export const RECIPES: Record<Lasting, Recipe> = {
  rush: lasting('wind', 'lowpass', { times: 2, follows: 0.25 }),
  left: lasting('pink', 'bandpass', { q: 0.75, lift: 1.8, follows: 0.25 }),
  right: lasting('pink', 'bandpass', { q: 0.75, lift: 1.8, follows: 0.25 }),
  front: lasting('wind', 'lowpass', { lift: 1.3, follows: 0.8 }),
  rope: lasting('pink', 'bandpass', { q: 14, times: 2, lift: 10, follows: 0.3 }),
  kite: lasting('pink', 'bandpass', { q: 26, times: 2, lift: 14, follows: 0.5 }),
  grains: lasting('grains', 'lowpass', { follows: 0.12 }),
  rain: lasting('rain', 'lowpass', { follows: 0.6 }),
  roof: lasting('roof', 'lowpass', { follows: 0.4 }),
  surf: lasting('pink', 'lowpass', { q: 0.4, follows: 0.6 }),
  fans: lasting('fans', 'lowpass', { follows: 0.12 }),
  pumps: lasting('pumps', 'lowpass', { follows: 0.12 }),
  works: lasting('works', 'lowpass', { follows: 0.12 }),
  rotor: lasting('pink', 'bandpass', { q: 0.9, lift: 1.9, follows: 0.07 }),
  talk: lasting('talk', 'lowpass', { times: 2, follows: 0.4 }),
  street: lasting('street', 'lowpass', { follows: 0.4 }),
  ship: lasting('ship', 'lowpass', { follows: 0.4 }),
  suit: lasting('suit', 'lowpass', { follows: 0.8 }),
};

/** Middles of the bands in which sounds are compared, in hertz. Each is a third of an octave wide. */
export const BANDS = [125, 250, 500, 1_000, 2_000, 4_000, 8_000] as const;

/**
 * Decibels of each sound in each of the bands, against the whole of it. Measured from the samples,
 * and `recipes.test.ts` measures them again. A loop counts with the mean of its octave, and a single
 * sound with the strongest third, in its loudest tenth of a second.
 */
export const COLORS: Record<LoopName | HitName, readonly number[]> = {
  wind: [-12, -13, -15, -17, -19, -21, -21],
  pink: [-16, -15, -15, -15, -15, -15, -14],
  grains: [-32, -28, -25, -19, -10, -8, -15],
  rain: [-34, -30, -26, -14, -12, -8, -12],
  roof: [-24, -11, -7, -14, -17, -29, -26],
  fans: [-9, -13, -13, -15, -17, -20, -25],
  pumps: [-8, -13, -14, -17, -19, -23, -26],
  works: [-10, -15, -19, -25, -32, -40, -46],
  talk: [-11, -9, -10, -22, -60, -60, -60],
  street: [-16, -11, -10, -12, -14, -29, -29],
  ship: [-11, -13, -15, -17, -18, -19, -20],
  suit: [-15, -13, -13, -13, -13, -15, -18],
  slap: [-7, -18, -15, -9, -19, -24, -32],
  creak: [-17, -3, -7, -12, -20, -35, -45],
  blow: [-53, -13, -6, -10, -33, -36, -60],
  grind: [-42, -32, -19, -13, -10, -10, -11],
  door: [-24, -26, -9, -15, -14, -27, -33],
  shut: [-19, -23, -12, -18, -19, -31, -47],
  step: [-28, -18, -16, -14, -12, -12, -15],
  flap: [-9, -13, -9, -13, -15, -19, -28],
  string: [-5, -10, -26, -34, -27, -26, -26],
  bell: [-15, -8, -4, -12, -23, -60, -60],
  quake: [-9, -18, -26, -48, -58, -60, -60],
  thump: [-22, -36, -35, -34, -37, -38, -60],
};

/** Only these have two sides of their own. Anything else is shared between both ears, 3 dB each. */
const WIDE: ReadonlySet<LoopName | HitName> = new Set(['wind', 'pink']);
const SHARED = -3;

/** Share of a sound in a band when its loop runs faster or slower, in decibels. */
function colorAt(name: LoopName | HitName, hertz: number, rate: number): number {
  const color = COLORS[name];
  const sides = WIDE.has(name) ? 0 : SHARED;
  const place = Math.log2(hertz / rate / BANDS[0]);
  const at = Math.max(0, Math.min(color.length - 1.001, place));
  const low = Math.floor(at);
  return sides + color[low]! + (at - low) * (color[low + 1]! - color[low]!);
}

/** What a filter of the browser leaves of a tone, in decibels. */
function through(filter: Recipe['filter'], q: number, at: number, hertz: number): number {
  const ratio = hertz / at;
  return filter === 'lowpass'
    ? -10 * Math.log10(1 + ratio ** 4)
    : -10 * Math.log10(1 + (q * (ratio - 1 / ratio)) ** 2);
}

/** Decibels of a voice in a band, against how loud the whole loop would be without its filter. */
export function voiceIn(
  name: Lasting,
  { hertz, rate }: { hertz: number; rate: number },
  band: number,
): number {
  const { loop, filter, q, times, lift } = RECIPES[name];
  return (
    colorAt(loop, band, rate) + times * through(filter, q, hertz, band) + 20 * Math.log10(lift)
  );
}

/** The same for a single sound, which goes through one filter that takes out high tones. */
export const hitIn = (
  name: HitName,
  { hertz, rate }: { hertz: number; rate: number },
  band: number,
): number => colorAt(name, band, rate) + through('lowpass', 0, hertz, band);
