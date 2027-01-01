/** The time of the year in which the sun does not rise at all, where it lasts for years. */

import { eventsOf, living, record } from './colony.ts';
import { DAYS_PER_YEAR, type ColonyContext, type ColonyState } from './types.ts';

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const TENS = ['ten', 'eleven', 'twelve'];

export function inWords(count: number): string {
  return [...NUMBERS, ...TENS][count] ?? String(count);
}

/** "almost eight years" or "about three years". */
export function yearsInWords(years: number): string {
  const whole = Math.floor(years);
  const rest = years - whole;
  const nearest = Math.round(years);
  if (rest > 0.95 || rest < 0.15)
    return nearest === 1 ? 'about a year' : `about ${inWords(nearest)} years`;
  if (rest > 0.65) return `almost ${inWords(whole + 1)} years`;
  return whole === 1 ? 'more than a year' : `more than ${inWords(whole)} years`;
}

/** Length of the polar night in years, or 0 where it is no longer than one of ours. */
export function longNight(context: ColonyContext): number {
  const { yearDays, site } = context.facts;
  const night = site.seasons.polarNight;
  if (night === null || yearDays === null) return 0;
  const years = ((night.to - night.from) * yearDays) / DAYS_PER_YEAR;
  return years > 1 ? years : 0;
}

/** Whether the sun stays below the horizon on this day of the colony. */
function isPolarNight(context: ColonyContext): boolean {
  const { yearDays, site } = context.facts;
  const night = site.seasons.polarNight;
  if (night === null || yearDays === null) return false;
  const turn = context.state.clock.day / yearDays;
  const place = turn - Math.floor(turn);
  return place >= night.from && place < night.to;
}

/** Writes down when the sun goes for years, and when it comes back. */
export function watchLongNight(context: ColonyContext): void {
  const { state, facts } = context;
  const { environment } = state;
  const dark = isPolarNight(context);
  if (dark && environment.winter === null) {
    const again = eventsOf(state, 'season').length > 0;
    environment.winter = record(state, {
      kind: 'season',
      weight: 1,
      text: `The sun goes down${again ? ' again' : ''} for ${yearsInWords(longNight(context))}.`,
      causes: [
        {
          fact: `The town stands far from the equator, and a year here lasts ${((facts.yearDays ?? 0) / DAYS_PER_YEAR).toFixed(1)} of ours.`,
        },
      ],
    });
  } else if (!dark && environment.winter !== null) {
    record(state, {
      kind: 'season',
      weight: 1,
      text: `Daylight is back.${firstLight(state, environment.winter)}`,
      causes: [{ event: environment.winter }],
    });
    environment.winter = null;
  }
}

/** Children who were born in the dark and are old enough to say so. */
function firstLight(state: ColonyState, sunset: number): string {
  const since = state.log[sunset]!.day;
  const born = living(state).filter((person) => person.bornHere && person.bornDay >= since);
  const ages = born.map(({ bornDay }) => Math.floor((state.clock.day - bornDay) / DAYS_PER_YEAR));
  const oldest = Math.max(0, ...ages);
  if (oldest < 3) return '';
  const several = ages.filter((age) => age === oldest).length > 1;
  return several
    ? ` Children of ${inWords(oldest)} see it for the first time.`
    : ` A child of ${inWords(oldest)} sees it for the first time.`;
}
