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
  hours > 96 ? spokenDays(hours / 24) : hours < 1 ? 'less than 1 hour' : `${spoken(hours)} hours`;

/** Why the day there is as long as it is. */
export function whyDay(parameters: PlanetParameters, { star, site, giant }: PlanetFacts): string {
  if (!star) return 'No star, so no day';
  if (parameters.tidallyLocked) return 'The same side always faces the star, so no day passes';
  if (site.dayHours <= 0) return 'No sun rises in this season';
  const long = inHours(site.dayHours);
  if (giant) return `Once around the giant is one day: ${long}`;
  if (site.kind === 'floating') return `The wind carries the town around: one day is ${long}`;
  return `Once around itself is one day: ${long}`;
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

/** What the world asks of the people who land there: the heaviest facts of its founding. */
export function forPeople(parameters: PlanetParameters, facts: PlanetFacts): string {
  const text = foundingFacts(parameters, facts)[0]?.text ?? '';
  return text;
}

/** How long the giant takes the star away, or null where its shadow never falls on the town. */
export function eclipseInWords({ giant }: PlanetFacts): string | null {
  if (!giant || giant.eclipseHours <= 0) return null;
  return `In its shadow: dark for up to ${inHours(giant.eclipseHours)}`;
}

const DRAWN =
  'Directions are true. Distances are drawn together, and sizes are not to scale, or you would see only points.';

/** What the page says over a system that is drawn together. The rest of it stands beside things. */
export function remarksNear(all: readonly Remark[], isExplained: boolean): Remark[] {
  if (isExplained) return [];
  const last = all.filter(({ from, small }) => from > 0.8 && !small);
  return [...last, { from: 0.86, to: 2, small: true, lines: [DRAWN] }];
}

export const DRAWN_TOGETHER = DRAWN;
