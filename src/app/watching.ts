/**
 * What a visitor is looking at: the colony as it is now, one day of it, its years as they pass, or
 * something told apart from the whole town, which is one life or two futures.
 *
 * Only whoever looks at the colony as it is now sees it go on. The picture, the button beside the
 * years, the memory of the visit, and the next step of the colony all depend on that. So it is said
 * here once, and nobody else puts it together from the day, the life, and the years.
 */

/** Everything that decides what is looked at. */
export interface Watching {
  /** Whether the colony lives by the real calendar. */
  shared: boolean;
  /** Whether the years are passing. */
  playing: boolean;
  /** Whether one life or two futures are told, and not the whole town. */
  apart: boolean;
  day: number;
  /** The last day of what is told. For a life, that may be long ago. */
  lastDay: number;
}

/** What the button beside the years does next. */
export type NextStep = 'pause' | 'go on' | 'begin' | 'back to now';

/** Whether the colony is shown as it is at this moment. */
export function isNow({ shared, playing, apart, day, lastDay }: Watching): boolean {
  return shared && !playing && !apart && day >= lastDay;
}

export function nextStep(watching: Watching): NextStep {
  const { shared, playing, apart, day, lastDay } = watching;
  if (playing) return 'pause';
  if (shared && !apart && !isNow(watching)) return 'back to now';
  return day >= lastDay - 1 ? 'begin' : 'go on';
}

/** What the button says, so that it never promises something else than it does. */
export function wordsFor(watching: Watching): string {
  const step = nextStep(watching);
  if (step === 'pause') return 'Pause';
  if (step === 'back to now') return 'Back to today';
  return watching.shared && !watching.apart ? 'From the landing on' : 'Play';
}
