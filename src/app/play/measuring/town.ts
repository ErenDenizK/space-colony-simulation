/** Who lives here, how they are, and what they decide. */

import { HOUSE_CAPACITY } from '../../../core/colony/content.ts';
import { DAYS_PER_YEAR } from '../../../core/colony/types.ts';
import {
  amount,
  COUNTED,
  inYears,
  lastYear,
  lastingSince,
  NOW,
  percent,
  shared,
  SO_FAR,
  type Draft,
  type Moment,
} from './draft.ts';
import { GROWN_UP_YEARS } from './past.ts';
import { leaderOn, outbreakOn, strikeOn, voteOn } from './trouble.ts';

export function readPeople({ past, day }: Moment): Draft {
  return {
    name: 'people',
    label: 'People',
    value: amount(past.people.on(day)),
    telling: 1,
    past: past.dailyLineOf('people', day, (on) => past.people.on(on)),
  };
}

export function readTown(moment: Moment): Draft[] {
  const { past, facts, day, sample } = moment;
  const people = past.people.on(day);
  const drafts: Draft[] = [readPeople(moment)];
  if (sample)
    drafts.push({
      name: 'mood',
      label: 'Mood',
      value: percent(sample.morale),
      unit: '%',
      when: COUNTED,
      level: sample.morale,
      telling: 0.6,
      past: past.lineOf('mood', day, ({ morale }) => morale),
      says: shared,
    });
  const vote = voteOn(past, day);
  if (vote)
    drafts.push({
      name: 'leaving',
      label: 'Giving up',
      ...lastingSince(vote.day, day),
      when: 'since the vote',
    });
  const strike = strikeOn(past, day);
  if (strike)
    drafts.push({
      name: 'strike',
      label: 'Strike',
      ...lastingSince(strike.day, day),
      when: SO_FAR,
    });
  const outbreak = outbreakOn(past, day);
  if (outbreak)
    drafts.push({
      name: 'illness',
      label: 'Illness',
      ...lastingSince(outbreak.day, day),
      when: SO_FAR,
    });

  const yearly = (name: 'births' | 'deaths' | 'arrivals' | 'departures', label: string): void => {
    const days = past[name];
    drafts.push({
      name,
      label,
      value: amount(days.within(day, DAYS_PER_YEAR)),
      when: lastYear(day),
      past: past.dailyLineOf(name, day, (on) => days.within(on, DAYS_PER_YEAR)),
    });
  };
  yearly('births', 'Born');
  yearly('deaths', 'Died');
  if (facts.supply || past.arrivals.until(day) > 0) yearly('arrivals', 'Came by ship');
  if (facts.supply || past.departures.until(day) > 0) yearly('departures', 'Went home');

  const children = past.children.on(day);
  const natives = past.natives.on(day);
  drafts.push(
    {
      name: 'children',
      label: 'Children',
      value: amount(children),
      unit: `under ${GROWN_UP_YEARS}`,
      past: past.dailyLineOf('children', day, (on) => past.children.on(on)),
    },
    {
      name: 'natives',
      label: 'Born here',
      value: percent(natives / people),
      unit: '% of the people',
      level: natives / people,
      past: past.dailyLineOf(
        'natives',
        day,
        (on) => past.natives.on(on) / Math.max(1, past.people.on(on)),
      ),
      says: shared,
    },
    {
      name: 'age',
      label: 'Average age',
      value: String(Math.round(past.meanAge(day))),
      unit: 'years old',
      past: past.dailyLineOf('age', day, (on) => past.meanAge(on)),
      says: inYears,
    },
  );
  const houses = past.works(day, 'house');
  drafts.push({
    name: 'houses',
    label: 'Houses',
    value: amount(houses),
    unit: `with room for ${amount(houses * HOUSE_CAPACITY)}`,
    level: Math.min(1, (houses * HOUSE_CAPACITY) / people),
    past: past.dailyLineOf('houses', day, (on) => past.works(on, 'house')),
  });

  const lead = leaderOn(past, day);
  drafts.push({
    name: 'council',
    label: 'Council',
    value: lead?.person.name ?? 'Everyone',
    when: lead ? `since year ${Math.floor(lead.election.day / DAYS_PER_YEAR)}` : NOW,
  });
  if (sample)
    drafts.push(
      {
        name: 'caution',
        label: 'Caution',
        value: percent(sample.caution),
        unit: '%',
        when: COUNTED,
        level: sample.caution,
        past: past.lineOf('caution', day, ({ caution }) => caution),
        says: shared,
      },
      {
        name: 'knowledge',
        label: 'Knowledge',
        value: percent(sample.technology),
        unit: '%',
        when: COUNTED,
        level: sample.technology,
        past: past.lineOf('knowledge', day, ({ technology }) => technology),
        says: shared,
      },
    );
  return drafts;
}
