/**
 * Why a day is as long as it is, why it is cold, and where eclipses come from, in words that stand
 * beside what they are about. All of it is worked out from the values of the world.
 */

import { spokenDays } from '../../core/colony/colony.ts';
import type { PlanetParameters } from '../../core/planet/parameters.ts';
import type { PlanetFacts, WaterState } from '../../core/planet/physics.ts';
import { spoken } from '../dom.ts';
import type { Remark } from '../far.ts';
import { foundingFacts } from '../founding.ts';

/** How long something takes, in hours as long as a clock could count them. */
export const inHours = (hours: number): string =>
  hours > 96
    ? spokenDays(hours / 24)
    : hours < 1
      ? 'less than 1 hour'
      : `${Number(hours.toFixed(1))} hours`;

/** Difference between a turn and a day, as a share, that nobody has to hear about. */
const SAME = 0.1;

/** Why the day there is as long as it is. */
export function whyDay(parameters: PlanetParameters, { star, site, giant }: PlanetFacts): string {
  if (!star) return 'No star, so no day';
  if (parameters.tidallyLocked) return 'The same side always faces the star, so no day passes';
  if (site.dayHours <= 0) return 'No sun rises in this season';
  const long = inHours(site.dayHours);
  if (giant) return `Once around the giant is one day: ${long}`;
  const turns = parameters.rotationHours;
  const isOwn = Math.abs(site.dayHours / turns - 1) < SAME;
  if (site.kind === 'floating' && !isOwn)
    return `The wind carries the town around: one day is ${long}`;
  if (isOwn) return `Once around itself is one day: ${long}`;
  // On a world that turns slowly, the star moves on meanwhile, and noon comes earlier or later.
  return `Once around itself takes ${inHours(turns)}, but it also goes around its star: from noon to noon it is ${long}`;
}

/** How much light arrives, against what Earth gets. */
export function lightInWords({ star, insolationEarth: light }: PlanetFacts): string {
  if (!star) return 'None';
  if (light >= 2) return `${spoken(light)} times Earth’s`;
  const percent = light * 100;
  return `${percent < 1 ? spoken(percent) : Math.round(percent)}% of Earth’s`;
}

const WATER: Record<WaterState, string> = {
  sea: 'Flows, as a sea',
  ice: 'Ice, on the ground',
  'ground-ice': 'Ice, in the ground',
  'cloud-droplets': 'Drops, in the clouds',
  scarce: 'Hardly any',
};
export const waterInWords = ({ water }: PlanetFacts): string => WATER[water];

/** A world with everything that follows from its values. */
export type Known = readonly [PlanetParameters, PlanetFacts];

/**
 * What the world asks of the people who land there: the heaviest fact of its founding. Once somebody
 * has moved it, the heaviest one that did not hold before, because that is what the hand has done.
 */
export function forPeople(now: Known, before: Known = now): string {
  const held = new Set(foundingFacts(...before).map(({ text }) => text));
  const all = foundingFacts(...now);
  return (all.find(({ text }) => !held.has(text)) ?? all[0])?.text ?? '';
}

/** How long the giant takes the star away, or null where its shadow never falls on the town. */
export function eclipseInWords({ giant }: PlanetFacts): string | null {
  if (!giant || giant.eclipseHours <= 0) return null;
  return `In its shadow: dark for up to ${inHours(giant.eclipseHours)}`;
}

/** Least rise of the sea, in meters, and least heat in the ground, in watts per square meter, that count. */
const FELT = { meters: 0.1, heat: 0.15 };

/** What the pull of the giant, or of a star that is very near, does to sea and ground. Null where nobody feels it. */
export function tideInWords({ water, tideMeters, tidalHeat }: PlanetFacts): string | null {
  if (water === 'sea' && tideMeters >= FELT.meters)
    return `Its pull lifts the sea by ${Number(tideMeters.toFixed(1))} m`;
  return tidalHeat >= FELT.heat ? 'Its pull kneads the ground and warms it' : null;
}

const DRAWN =
  'Directions are true. Distances are drawn together, and sizes are not to scale, or you would see only points.';

/** What the page says over a system that is drawn together. The rest of it stands beside things. */
export function remarksNear(all: readonly Remark[], isExplained: boolean): Remark[] {
  if (isExplained) return [];
  const last = all.filter(({ from, small }) => from > 0.8 && !small);
  // Without a star, there is nothing that could be drawn together.
  if (!all.some(({ small }) => small)) return last;
  return [...last, { from: 0.86, to: 2, small: true, lines: [DRAWN] }];
}

export const DRAWN_TOGETHER = DRAWN;
