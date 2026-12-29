/** What the way out into the system says, one sentence after another, all of it from values. */

import { spokenDays } from '../core/colony/colony.ts';
import { DAYS_PER_YEAR, type ColonyEvent, type ColonyState } from '../core/colony/types.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { landingsOf } from '../view/company.ts';
import { endOf } from './timeline.ts';

/** Minutes that light takes from the Sun to Earth. */
const LIGHT_MINUTES_PER_AU = 8.317;
/** Ships come a little early or late, by this share of the time between them. */
const EARLY_OR_LATE = 0.07;

/** Something to read on a part of the way, which runs from 0 in orbit to 1 at the end. */
export interface Remark {
  from: number;
  to: number;
  /** The last ones stand together, each on a line of its own. */
  lines: string[];
  small?: boolean;
}

/** What people know about the next ship on a day. */
export type NextShip =
  { kind: 'none' } | { kind: 'flying'; landsIn: number } | { kind: 'waiting'; leavesIn: number };

/** Whether an event says how it goes on with the ships. A visitor can decide that as well. */
const isShipNews = ({ kind, text }: ColonyEvent): boolean =>
  kind === 'support-changed' || (kind === 'intervention' && text.includes('ships'));

/** Whether no other ship will leave after such an event. */
const endsShips = ({ kind, weight, text }: ColonyEvent): boolean =>
  kind === 'support-changed' ? weight === 3 : text.startsWith('The program ends');

/**
 * The next ship, as people know it on a day. A ship that has left lands, whatever happens at home
 * or in the town meanwhile. Until it leaves there is only the plan: nobody knows yet that its
 * money will be cut.
 */
export function nextShip(state: ColonyState, facts: PlanetFacts, day: number): NextShip {
  const { supply } = facts;
  if (!supply) return { kind: 'none' };
  const landings = landingsOf(state, supply.flightDays);
  const landing = landings.find((one) => one >= day);
  if (landing !== undefined && landing - day <= supply.flightDays)
    return { kind: 'flying', landsIn: landing - day };
  const end = endOf(state);
  if (end !== null && day >= end) return { kind: 'none' };
  const news = state.log.findLast((event) => event.day <= day && isShipNews(event));
  if (news && endsShips(news)) return { kind: 'none' };
  // A cut is over with the first ship that has left after it.
  const cut =
    news !== undefined && !landings.some((one) => one < day && one - supply.flightDays > news.day);
  const planned = Math.ceil((day + supply.flightDays) / supply.intervalDays) * supply.intervalDays;
  const near =
    landing !== undefined && Math.abs(landing - planned) < supply.intervalDays * EARLY_OR_LATE;
  const goal = landing !== undefined && (near || cut) ? landing : planned;
  return { kind: 'waiting', leavesIn: Math.max(1, goal - supply.flightDays - day) };
}

/** What people know about the next ship on a day, in words. */
export function aboutShips(state: ColonyState, facts: PlanetFacts, day: number): string {
  const next = nextShip(state, facts, day);
  if (next.kind === 'none') return 'No ship is on its way.';
  if (next.kind === 'waiting') return `The next ship leaves in ${spokenDays(next.leavesIn)}.`;
  const when = next.landsIn < 1 ? 'today' : `in ${spokenDays(next.landsIn)}`;
  const end = endOf(state);
  if (end !== null && day >= end)
    return `A ship is still on its way. It lands ${when}, and nobody will be there.`;
  return `The next ship is on its way. It lands ${when}.`;
}

function yearsInWords(years: number): string {
  return years < 1.95
    ? spokenDays(years * DAYS_PER_YEAR)
    : `${years.toFixed(1).replace('.0', '')} years`;
}

function flightInWords(days: number): string {
  return days < 1000 ? `${Math.round(days)} days` : yearsInWords(days / DAYS_PER_YEAR);
}

/** Minutes, or hours when it takes long. */
function lightTime(minutes: number): string {
  if (minutes < 90) return `${Math.max(1, Math.round(minutes))} minutes`;
  return `${(minutes / 60).toFixed(1).replace('.0', '')} hours`;
}

/**
 * Everything there is to say on the way out. `homeAu` is how far away home is on this day, or
 * null where nobody comes from.
 */
export function remarks(
  facts: PlanetFacts,
  state: ColonyState | null,
  day: number,
  homeAu: number | null,
): Remark[] {
  const { supply, giant, star } = facts;
  const place = giant ? 'on the small point beside the giant' : 'on that small point';
  const all: Remark[] = [];
  // Beside a giant, the moon is a small point only once the eye has passed both.
  const [from, to] = giant ? [0.57, 0.76] : [0.48, 0.64];
  const end = state?.outcome;
  const over = end && end.kind !== 'alive' && end.day <= day;
  const what = over ? 'All that they built' : 'The whole town';
  if (state) all.push({ from, to, lines: [`${what} is ${place}.`] });
  else if (giant)
    all.push({ from, to, lines: ['This world is the small point beside the giant.'] });
  if (homeAu !== null) {
    const minutes = homeAu * LIGHT_MINUTES_PER_AU;
    all.push({
      from: 0.62,
      to: 0.8,
      lines: [
        `Light from home takes ${lightTime(minutes)} to get here. A question and its answer take ${lightTime(2 * minutes)}.`,
      ],
    });
  }
  const last: string[] = [];
  if (supply) {
    if (state) last.push(aboutShips(state, facts, day));
    last.push(
      `The planets line up for a ship once in ${yearsInWords(supply.windowDays / DAYS_PER_YEAR)}.` +
        ` The flight takes ${flightInWords(supply.flightDays)}.`,
    );
  } else if (star) last.push('Home is at another star. Nobody is coming.');
  else
    last.push(
      giant ? 'No star shines here. Nobody is coming.' : 'No star. No neighbors. Nobody is coming.',
    );
  all.push({ from: 0.86, to: 2, lines: last });
  if (star)
    all.push({
      from: 0.86,
      to: 2,
      small: true,
      lines: [
        `Distances are true. The star, the planets${supply ? ', and the ship' : ''} are drawn larger than they are, or you would not see them.`.replace(
          'star, the planets are',
          'star and the planets are',
        ),
      ],
    });
  return all;
}
