/**
 * What goes on in a colony on a day: a storm, an illness, a strike. The record writes down when
 * such a thing began, and some of them also when it will end. Nobody there knows that, so nothing
 * here tells it before the day has come.
 */

import { EMPTY_AT } from '../../../core/colony/fuel.ts';
import { STRUCTURE_TYPES } from '../../../core/colony/content.ts';
import { FUEL_LEFT } from '../../../core/colony/systems/power.ts';
import {
  DAYS_PER_YEAR,
  type ColonyEvent,
  type PastBlight,
  type Person,
  type Storm,
} from '../../../core/colony/types.ts';
import { seasonOn } from '../../../core/planet/seasons.ts';
import type { PlanetFacts } from '../../../core/planet/physics.ts';
import type { Past } from './past.ts';
import { upTo } from './spans.ts';

export function stormOn({ state }: Past, day: number): Storm | null {
  const { storms } = state.environment;
  const storm = storms[upTo(storms, day, ({ startDay }) => startDay) - 1];
  return storm && storm.endDay > day ? storm : null;
}

/**
 * The disease of the crops on a day. Its share is what the harvest will have lost when it is in, so
 * nobody knows it yet: `lossTold` says what can be shown.
 */
function blightOn({ state }: Past, day: number): PastBlight | null {
  const { past } = state.farm;
  const blight = past[upTo(past, day, ({ startDay }) => startDay) - 1];
  return blight && blight.endDay > day ? blight : null;
}

/** The day on which the disease in the beds began that people have to do with on a day. */
export function blightSince(past: Past, day: number): number | null {
  const blight = blightOn(past, day);
  return blight && past.state.log[blight.source]!.day;
}

/**
 * Share of the last harvest that the disease in the beds took, as soon as the log has told it.
 * While it is in the beds for the first time, nobody knows.
 */
export function lossTold(past: Past, day: number): number | null {
  const blight = blightOn(past, day);
  if (!blight || blight.event === blight.source) return null;
  const stretches = past.state.farm.past;
  return stretches[stretches.indexOf(blight) - 1]!.share;
}

/** What the log says of the disease of the crops on a day. */
export function blightTold(past: Past, day: number): ColonyEvent | null {
  const blight = blightOn(past, day);
  return blight && past.state.log[blight.event]!;
}

/** An event that began something, as long as nothing has ended it. */
function begun(
  start: ColonyEvent | null,
  ...ends: readonly (ColonyEvent | null)[]
): ColonyEvent | null {
  return start && ends.some((end) => end && end.id > start.id) ? null : start;
}

export function outbreakOn(past: Past, day: number): ColonyEvent | null {
  return begun(past.last('outbreak', day), past.last('outbreak-ended', day));
}

export function strikeOn(past: Past, day: number): ColonyEvent | null {
  return begun(
    past.last('unrest', day, Infinity, ({ weight }) => weight === 2),
    past.last('unrest', day, Infinity, ({ weight }) => weight < 2),
  );
}

const VOTED = 'The colony votes to go home';
/** Whether the council has thought again, or no ship is left to go home with. */
const isOff = ({ text }: ColonyEvent): boolean =>
  /decides to stay|votes again, and stays|must stay|No more ships will come/.test(text);

/** The vote to give the colony up, for as long as it holds. */
export function voteOn(past: Past, day: number): ColonyEvent | null {
  const vote = past.last('decision', day, Infinity, ({ text }) => text.startsWith(VOTED));
  if (!vote) return null;
  const since = day - vote.day + 1;
  return begun(
    vote,
    past.last('decision', day, since, isOff),
    past.last('departure', day, since, isOff),
    past.last('intervention', day, since, isOff),
  );
}

/** Who leads the council, and how they came to it. Null while the crew rules itself. */
export function leaderOn(
  past: Past,
  day: number,
): { person: Person; election: ColonyEvent } | null {
  const election = past.last('election', day);
  const person = past.state.people[election?.people[0] ?? -1];
  if (!election || !person || (person.end && person.end.day <= day)) return null;
  return { person, election };
}

const FUEL_DAYS = (1 - EMPTY_AT) * STRUCTURE_TYPES.reactor.lifetimeYears * DAYS_PER_YEAR;

/** For how long people still speak of the fuel once the last reactor is gone. */
const FUEL_IS_NEWS = DAYS_PER_YEAR;

/** Days until the last reactor has burned its fuel, or null where nobody waits for that. */
export function fuelDaysOn(past: Past, day: number): number | null {
  const reactor = past.lastReactor(day);
  if (!reactor || reactor.to + FUEL_IS_NEWS <= day) return null;
  return reactor.to > day ? Math.max(0, reactor.from + FUEL_DAYS - day) : 0;
}

/** What the log has said about the end of the fuel, if no new reactor has come since. */
export function fuelWarningOn(past: Past, day: number): ColonyEvent | null {
  if (fuelDaysOn(past, day) === null) return null;
  return past.last(
    'milestone',
    day,
    day - past.lastReactor(day)!.from,
    ({ text }) => isLastFuel(text) || text.startsWith(FUEL_LEFT),
  );
}

/** Whether the log says that the town cannot live on what is left once the fuel is gone. */
export const isLastFuel = (text: string): boolean => text.includes('the last reactor goes dark');

/** Years that are shorter than this pass without a word about their winter, in days. */
const TOLD_YEAR = 200;

/** Whether the year is in its dark part, by the limits after which the log says so. */
export function isWinterOn({ site, yearDays }: PlanetFacts, day: number): boolean {
  const { winterLight, polarNight } = site.seasons;
  if (yearDays === null || yearDays < TOLD_YEAR || winterLight > 0.8) return false;
  // A night without a sunrise is told as winter only where it lasts for more than a year.
  if (polarNight && (polarNight.to - polarNight.from) * yearDays > DAYS_PER_YEAR) {
    const turn = day / yearDays;
    const place = turn - Math.floor(turn);
    return place >= polarNight.from && place < polarNight.to;
  }
  return seasonOn(site.seasons, yearDays, day).light < 1 - 0.6 * (1 - winterLight);
}
