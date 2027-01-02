/**
 * People indoors: which figure shows somebody, and in which colors.
 *
 * `buildings/resident/` designs about twenty figures, and each shows one kind of
 * person doing one thing. Skin, hair, and clothes have no color of their own
 * there. Every person brings four colors from the lists here, so no two
 * neighbors look the same, and the same person always looks the same.
 */

import type { Rgb } from '../look.ts';

/** The last one is for hard times: a coat, and arms wrapped around it. */
export type Pose = 'watering' | 'working' | 'cup' | 'book' | 'talking' | 'cold';
export type Build = 'woman' | 'man' | 'old woman' | 'old man' | 'child' | 'small child';

export interface Resident {
  build: Build;
  pose: Pose;
  seated: boolean;
}
const figure = (build: Build, pose: Pose, seated = false): Resident => ({ build, pose, seated });

/** Every figure there is. The number of a version is its place in this list. */
export const RESIDENTS: readonly Resident[] = [
  figure('woman', 'watering'),
  figure('woman', 'working'),
  figure('woman', 'cup', true),
  figure('woman', 'book', true),
  figure('woman', 'talking'),
  figure('woman', 'cold'),
  figure('man', 'watering'),
  figure('man', 'working'),
  figure('man', 'cup', true),
  figure('man', 'book', true),
  figure('man', 'talking'),
  figure('man', 'cold'),
  figure('old woman', 'watering'),
  figure('old woman', 'cup', true),
  figure('old man', 'book', true),
  figure('old man', 'cold', true),
  figure('child', 'book', true),
  figure('child', 'talking'),
  figure('small child', 'talking'),
  figure('small child', 'cold'),
  // On a seat for grown people, with feet that do not reach the floor.
  figure('small child', 'book', true),
];

/** What can be told about a person from across the street. */
export interface Appearance {
  /** Any whole number. The same person always gets the same one. */
  key: number;
  /** Place in the list of skins, from pale to deep. */
  skin: number;
  female: boolean;
  ageYears: number;
}

/** From pale to deep. The lamps of a room are bright, so all of it is a little darker than life. */
const SKINS: readonly Rgb[] = [
  [0.45, 0.28, 0.2],
  [0.41, 0.24, 0.16],
  [0.36, 0.195, 0.12],
  [0.3, 0.165, 0.095],
  [0.24, 0.125, 0.07],
  [0.165, 0.08, 0.043],
  [0.1, 0.048, 0.027],
  [0.058, 0.029, 0.018],
];
/** The first two suit every skin, the next two all but the deep ones, and two only pale ones. */
const HAIRS: readonly Rgb[] = [
  [0.012, 0.01, 0.0095],
  [0.027, 0.016, 0.011],
  [0.058, 0.031, 0.017],
  [0.1, 0.055, 0.027],
  [0.115, 0.036, 0.014],
  [0.23, 0.145, 0.066],
  // Those of the old.
  [0.13, 0.125, 0.12],
  [0.3, 0.29, 0.27],
];
const GRAYS = 6;
/** Dyed with what grows and lies around here: ochre, rust, green, slate, and undyed wool. */
const TOPS: readonly Rgb[] = [
  [0.27, 0.15, 0.045],
  [0.21, 0.066, 0.032],
  [0.05, 0.088, 0.055],
  [0.07, 0.096, 0.12],
  [0.36, 0.3, 0.21],
  [0.24, 0.135, 0.095],
  [0.115, 0.115, 0.055],
  [0.105, 0.055, 0.05],
];
const TROUSERS: readonly Rgb[] = [
  [0.036, 0.046, 0.06],
  [0.068, 0.044, 0.03],
  [0.056, 0.056, 0.036],
  [0.1, 0.09, 0.074],
];

/** The colors of a person, in the order of the finishes from `skin` to `trousers`. */
export const DYES = [SKINS, HAIRS, TOPS, TROUSERS] as const;
/** Each choice takes the place of this many in a packed number. */
export const DYE_STEP = 8;

export interface Figure {
  /** Place in `RESIDENTS`. */
  variant: number;
  scale: number;
  /** Choices from `DYES` in one number. */
  dyes: number;
}

const isOld = (build: Build): boolean => build.startsWith('old');

/** Age that each kind of figure was drawn at, and the ages that it can stand for. */
function buildsFor({ female, ageYears }: Appearance): Partial<Record<Build, number>> {
  if (ageYears < 7.5) return { 'small child': 0, child: 10 };
  if (ageYears < 14) return { child: 0, 'small child': 10 };
  const [own, other]: [Build, Build] = female ? ['woman', 'man'] : ['man', 'woman'];
  const old = ageYears > 58 ? 0 : 30;
  // A wrong sex shows more than another way to pass the evening.
  return {
    [own]: 14 - old * 0.4,
    [other]: 40,
    [`old ${own}`]: old,
    [`old ${other}`]: old + 6,
  } as Partial<Record<Build, number>>;
}

/** How well a figure shows somebody. 0 is just right. */
function missOf(figure: Resident, builds: Partial<Record<Build, number>>, pose: Pose): number {
  const build = builds[figure.build] ?? 100;
  if (figure.pose === pose) return build;
  // Somebody who freezes must not look at ease, nor the other way around.
  return build + (pose === 'cold' || figure.pose === 'cold' ? 45 : 4);
}

/** Tall and short people, and children on the way from one figure to the next. */
function heightOf({ key, female, ageYears }: Appearance, build: Build): number {
  if (build === 'small child') return Math.min(1.15, 0.67 + 0.06 * ageYears);
  if (build === 'child') return Math.min(1.16, 0.62 + 0.038 * ageYears);
  const grown = ageYears < 17 ? 0.95 + 0.0167 * (ageYears - 14) : 1;
  const drawn = female && !build.includes('woman') ? 0.95 : 1;
  return grown * drawn * (0.97 + 0.01 * ((key * 5 + (key >> 2)) % 7));
}

/**
 * The figure that shows a person, and what makes it theirs. Without a wish for a seat, the best one
 * for the pose is taken.
 */
export function figureOf(person: Appearance, pose: Pose, seated?: boolean): Figure {
  const { key, skin, ageYears } = person;
  const builds = buildsFor(person);
  let variant = 0;
  let least = Infinity;
  RESIDENTS.forEach((figure, i) => {
    const miss =
      missOf(figure, builds, pose) + (seated === undefined || figure.seated === seated ? 0 : 60);
    if (miss < least) [variant, least] = [i, miss];
  });
  const figure = RESIDENTS[variant]!;
  let scale = heightOf(person, figure.build);
  // Seats and tables have one height for all.
  if (figure.seated || figure.pose === 'working') scale = Math.min(1.03, Math.max(0.97, scale));

  const choices = skin < 3 ? 6 : skin < 5 ? 4 : 2;
  const hair = isOld(figure.build) || ageYears > 58
    ? GRAYS + ((key >> 1) + (ageYears > 70 ? 1 : 0)) % 2
    : (key * 5 + (key >> 3)) % choices;
  const top = (key * 7 + (key >> 2)) % TOPS.length;
  const trousers = (key * 5 + (key >> 1)) % TROUSERS.length;
  const dyes = [skin, hair, top, trousers].reduceRight((packed, choice) => packed * DYE_STEP + choice, 0);
  return { variant, scale, dyes };
}

const topIn = (dyes: number): number => Math.floor(dyes / DYE_STEP ** 2) % DYE_STEP;

/**
 * The same colors with another top, if somebody in the room wears this one already. Two people with
 * one haircut and one sweater look like the same person twice.
 */
export function unlike(dyes: number, others: readonly number[]): number {
  const worn = new Set(others.map(topIn));
  const top = topIn(dyes);
  for (let step = 0; step < TOPS.length; step += 1) {
    const other = (top + step * 3) % TOPS.length;
    if (!worn.has(other)) return dyes + (other - top) * DYE_STEP ** 2;
  }
  return dyes;
}
