/** Says in plain words what decided an end, how often it was tried, and how sure that is. */

import { listOf, spokenDays } from './colony.ts';
import { LONGER_DAYS, whatDecided, type Findings, type Odds, type TriedCause } from './causes.ts';
import { HOW_THEY_DIE } from './report.ts';
import { DAYS_PER_YEAR } from './types.ts';

const yearOf = (day: number): number => Math.floor(day / DAYS_PER_YEAR);
const times = ({ livedOn, of }: Odds): string => `${livedOn} of ${of} times`;
const LONGER = spokenDays(LONGER_DAYS);

/** What the numbers for one event mean. */
function verdictOn({ verdict, undoing, was, least, most }: TriedCause): string {
  const { isGift, label } = undoing;
  switch (verdict) {
    case 'decided':
      return isGift ? `${label}, they would have held on.` : 'This decided it.';
    case 'part':
      return isGift ? 'It would have helped, but not enough.' : 'It had a part in the end.';
    case 'nothing':
      if (was.livedOn < was.of * 0.15) return 'It changed nothing. The town was lost already.';
      return was.livedOn > was.of * 0.85
        ? 'It changed nothing. The town could have got over it.'
        : 'It changed nothing. From here on, luck decided.';
    case 'open': {
      if (was.of < 2) return 'Nobody can tell yet.';
      const worst = Math.max(0, Math.round(most * 10));
      return least > 0
        ? `It seems to have cost them something, up to ${worst} lives in 10. Nobody can tell yet how much.`
        : `Nobody can tell yet. It may have cost them nothing, or up to ${worst} lives in 10.`;
    }
  }
}

/** What took the place of an event in the lives that ended without it. */
function insteadOf({ instead, now, undoing }: TriedCause): string {
  const [first] = instead;
  const ended = now.of - now.livedOn;
  if (!first || ended === 0 || now.livedOn < now.of * 0.15) return '';
  const how = first.end === 'left' ? 'everyone goes home' : `they die ${HOW_THEY_DIE[first.end]}`;
  return ended === 1
    ? `${undoing.label}, it still ends once: ${how} in year ${first.year}.`
    : `${undoing.label}, it still ends ${ended} times. Most often, ${how}, around year ${first.year}.`;
}

/** Everything about one event that somebody has pointed at. */
export function sayCause(cause: TriedCause): string[] {
  const { was, now, undoing } = cause;
  return [
    verdictOn(cause),
    `The town went on from year ${yearOf(undoing.until)} again and again, each time with other luck. As it was, it held on ${times(was)}. ${undoing.label}, it held on ${times(now)}.`,
    insteadOf(cause),
  ].filter(Boolean);
}

/** The answer to the question what decided the end of a town that ended on a day. */
export function sayFindings(findings: Findings, endDay: number): string[] {
  const answer = whatDecided(findings);
  const long = `${LONGER} longer than year ${yearOf(endDay)}`;
  switch (answer.kind) {
    case 'landing': {
      const { livedOn, of } = answer.chance;
      const few = livedOn === 0 ? 'None' : `Only ${livedOn}`;
      return [
        'It was decided on the day of the landing.',
        `${few} of ${of} towns that land here like this one, each with other luck, last ${long}.`,
        ...answer.saves
          .slice(0, 2)
          .map(({ label, now }) => `${label}, ${now.livedOn} of ${now.of} do.`),
      ];
    }
    case 'event': {
      const { livedOn, of } = answer.chance;
      const told = answer.causes.slice(0, 3).map(({ event, was, now, undoing }, i) => {
        const when = `${i === 0 ? 'What decided it came' : 'And once more'} in year ${yearOf(event.day)}`;
        return `${when}: “${event.text}” After it, they held on ${times(was)}. ${undoing.label}, ${times(now)}.`;
      });
      return [
        `On the day of the landing, ${livedOn} of ${of} such towns would have lasted ${long}.`,
        ...told,
      ];
    }
    case 'slowly': {
      const { from, to } = answer;
      const [good, lost] = [yearOf(from.day), yearOf(to.day)];
      const later = good === lost ? `${spokenDays(to.day - from.day)} later` : `in year ${lost}`;
      return [
        'No single thing that we tried decided it.',
        `${from.day === 0 ? 'On the day of the landing' : `In year ${good}`}, they would still have held on ${times(from)}, and ${later} only ${times(to)}. Nothing that we took out of the years between brings that back.`,
      ];
    }
    case 'open':
      return ['Nobody can tell yet what decided it.', soFar(findings, long)].filter(Boolean);
  }
}

/** How the chance fell, as far as a few lives from a few moments show it. */
function soFar({ chances }: Findings, long: string): string {
  if (chances.length < 2) return '';
  // One day of each year, and not more than five of them, spread over the whole time.
  const days = chances.filter(({ day }, i) => i === 0 || yearOf(day) > yearOf(chances[i - 1]!.day));
  const apart = Math.max(1, (days.length - 1) / 4);
  const some = days.filter(
    (_, i) => i === 0 || Math.floor(i / apart) > Math.floor((i - 1) / apart),
  );
  const told = some.map(({ day, livedOn, of }) => {
    const since = day === 0 ? 'from the landing on' : `from year ${yearOf(day)} on`;
    return `${livedOn} of ${of} ${since}`;
  });
  return `So many of them lasted ${long} so far: ${listOf(told)}.`;
}
