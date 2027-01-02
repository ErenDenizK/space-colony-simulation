/**
 * Why a reading is as it is, in the words of the record: what happened, and what came before it.
 * At most two sentences, because the whole story has a place of its own. A reading of which the
 * record says nothing gets no reason, and nothing is made up for it.
 */

import { FUEL_LASTS } from '../../../core/colony/fuel.ts';
import { FLARES_THAT_KEEP_IN } from '../../../core/colony/systems/environment.ts';
import { NO_CHILDREN } from '../../../core/colony/systems/population.ts';
import {
  DAYS_PER_YEAR,
  type ColonyEvent,
  type EventKind,
  type ShortageKind,
} from '../../../core/colony/types.ts';
import type { PlanetFacts } from '../../../core/planet/physics.ts';
import type { MeasureName } from '../measures.ts';
import type { Past } from './past.ts';
import {
  blightTold,
  fuelWarningOn,
  isWinterOn,
  leaderOn,
  outbreakOn,
  stormOn,
  strikeOn,
  voteOn,
} from './trouble.ts';

const YEAR = DAYS_PER_YEAR;

/** Where one sentence ends and the next begins. A number such as 1.5 does not end one. */
const BETWEEN = /(?<=[.!?])\s+(?=[\p{Lu}\d])/u;

/** What says that something is over. The record gives as its cause how it began. */
const IS_OVER = /\bagain\b|\blifts\b|\bstays\b|is over|are healthy/;

/** Tells only the event, in at most two sentences. */
const alone = ({ text }: ColonyEvent): string => text.split(BETWEEN).slice(0, 2).join(' ');

/**
 * Tells an event with a cause. The record puts the most important one first, but for one that
 * says the most about this reading. A shortage that is over by now explains nothing any more, and
 * another reading shows that it is over.
 */
function told(past: Past, event: ColonyEvent, day: number, best: RegExp = /./): string {
  const { log } = past.state;
  const holds = ({ shortage }: ColonyEvent): boolean =>
    !shortage || past.lack(shortage, day) !== null;
  const [first = '', second] = event.text.split(BETWEEN);
  if (IS_OVER.test(first)) return alone(event);
  const causes = event.causes
    .map((cause) => {
      if ('fact' in cause) return cause.fact;
      const before = log[cause.event];
      return before && holds(before) ? before.text : '';
    })
    .map((text) => text.split(BETWEEN)[0]!)
    .filter((text) => text && text !== first);
  const cause = causes.find((text) => best.test(text)) ?? causes[0];
  return [first, cause ?? second].filter(Boolean).join(' ');
}

type Reason = (past: Past, day: number, facts: PlanetFacts) => string | null;

/** The first reason that has something to say. */
const first =
  (...reasons: readonly Reason[]): Reason =>
  (past, day, facts) => {
    for (const reason of reasons) {
      const text = reason(past, day, facts);
      if (text) return text;
    }
    return null;
  };

/** What is short now, the worst first. */
const lack =
  (...kinds: readonly ShortageKind[]): Reason =>
  (past, day) => {
    for (const kind of kinds) {
      const lacking = past.lack(kind, day);
      if (lacking) return told(past, lacking.told, day);
    }
    return null;
  };

/** What was short until not long ago. */
const relief =
  (...kinds: readonly ShortageKind[]): Reason =>
  (past, day) => {
    for (const kind of kinds) {
      const over = past.relief(kind, day, YEAR);
      if (over) return alone(over);
    }
    return null;
  };

const shortage = (...kinds: readonly ShortageKind[]): Reason =>
  first(lack(...kinds), relief(...kinds));

/** The last event of a kind that speaks of something, as long as it is news. */
const news =
  (kind: EventKind, within: number, about: RegExp = /./): Reason =>
  (past, day) => {
    const event = past.last(kind, day, within, ({ text }) => about.test(text));
    return event && told(past, event, day);
  };

/** Something that goes on. */
const going =
  (find: (past: Past, day: number) => ColonyEvent | null): Reason =>
  (past, day) => {
    const event = find(past, day);
    return event && told(past, event, day);
  };

/** The day in the last year that took the most people, by death or by ship. */
function worstLoss(past: Past, day: number, kinds: readonly EventKind[]): ColonyEvent | null {
  let worst: ColonyEvent | null = null;
  for (const kind of kinds)
    for (const event of past.recent(kind, day, YEAR))
      if (event.people.length > (worst?.people.length ?? 0)) worst = event;
  return worst;
}

/** Share of the people whose loss on one day comes before everything else, as in `society.ts`. */
const EMPTY_STREETS = 0.06;

/** A disaster takes people on many days. The reading counts a year of them, and so do its words. */
function inAll(past: Past, { kind, text }: ColonyEvent, day: number): string {
  const [, how] = /^\d+ (people die .*)$/s.exec(text) ?? [];
  if (!how) return text;
  const same = past.recent(kind, day, YEAR).filter((event) => event.text.endsWith(how));
  const count = same.reduce((sum, { people }) => sum + people.length, 0);
  return same.length > 1 ? `In the last year, ${count} ${how}` : text;
}

const loss =
  (kinds: readonly EventKind[], leastShare = 0): Reason =>
  (past, day) => {
    const worst = worstLoss(past, day, kinds);
    if (!worst || worst.people.length <= leastShare * past.people.on(day - YEAR)) return null;
    // Whoever goes home after a death says so.
    if (/ died\b/.test(worst.text)) return alone(worst);
    return told(past, { ...worst, text: inAll(past, worst, day) }, day);
  };

/** A number that was worth a note. By now it is another one, so it is told with its year. */
const milestone: Reason = (past, day) => {
  const about = /people live here now/;
  const event = past.last('milestone', day, 3 * YEAR, ({ text }) => about.test(text));
  if (!event) return null;
  return told(past, event, day).replace(
    about,
    `people lived here in year ${Math.floor(event.day / YEAR)}`,
  );
};

/** How the colony grew: by a ship, or by children until there was something to celebrate. */
const growth: Reason = (past, day, facts) => {
  const landed = past.arrivals.within(day, YEAR);
  return landed > past.births.within(day, YEAR)
    ? news('ship-arrived', YEAR, /newcomer|people/)(past, day, facts)
    : milestone(past, day, facts);
};

const people: Reason = (past, day, facts) => {
  if (past.people.on(day) === 0) return news('end', Infinity)(past, day, facts);
  const change = past.people.on(day) - past.people.on(Math.max(0, day - YEAR));
  return first(going(voteOn), change < 0 ? loss(['death', 'departure'], 0.02) : growth)(
    past,
    day,
    facts,
  );
};

/** What takes the most from everybody's mood, the worst first, as in `society.ts`. */
const HARDSHIPS: readonly ShortageKind[] = [
  'oxygen',
  'lift',
  'warmth',
  'food',
  'water',
  'rafts',
  'housing',
  'power',
  'nitrogen',
  'parts',
  'electronics',
];

/** What damaged many machines at once in the last year. */
const damage: Reason = (past, day) => {
  let most = 1;
  let worst: ColonyEvent | null = null;
  for (const kind of ['flare', 'quake'] as const)
    for (const event of past.recent(kind, day, YEAR)) {
      const count = Number(/(\d+) (?:machines|buildings)/.exec(event.text)?.[1] ?? 0);
      if (count > most) [most, worst] = [count, event];
    }
  return worst && told(past, worst, day);
};

/** What wears out machines on this world, as the log says it of the last one. */
const wear: Reason = (past, day) => {
  for (const { causes } of past.recent('failure', day, YEAR))
    for (const cause of causes)
      if ('fact' in cause && !cause.fact.includes('years old')) return cause.fact;
  return null;
};

const later = (a: ColonyEvent | null, b: ColonyEvent | null): ColonyEvent | null =>
  a && b ? (a.id > b.id ? a : b) : (a ?? b);

/** Why no ship comes any more, or bad news about one until the next one lands. */
const noShips: Reason = (past, day) => {
  const decided = (text: string): ColonyEvent | null =>
    past.last('intervention', day, Infinity, (event) => event.text.startsWith(text));
  const ended = later(
    past.last('support-changed', day, Infinity, ({ weight }) => weight === 3),
    decided('The program ends'),
  );
  if (ended && later(ended, decided('The people at home promise')) === ended)
    return told(past, ended, day);
  const bad = later(past.last('support-changed', day), past.last('ship-lost', day));
  return bad && later(bad, past.last('ship-arrived', day)) === bad ? told(past, bad, day) : null;
};

const weather: Reason = (past, day) => {
  const storm = stormOn(past, day);
  return storm && told(past, past.state.log[storm.event]!, day);
};

const winter: Reason = (past, day, facts) =>
  isWinterOn(facts, day) ? news('season', Infinity)(past, day, facts) : null;

/** What takes light from the panels, where there are any. */
const dimmed: Reason = (past, day, facts) => {
  if (past.works(day, 'solar-field') === 0) return null;
  const dust = past.last('climate', day);
  const isDusty = dust && !dust.text.includes('settles');
  return (
    weather(past, day, facts) || (isDusty && told(past, dust, day)) || winter(past, day, facts)
  );
};

/** What the council that leads now has promised. */
const council: Reason = (past, day) => {
  const lead = leaderOn(past, day);
  return lead && alone(lead.election);
};

/** Disasters teach caution, and quiet years unlearn it down to what the council wants. */
const lessons: Reason = (past, day, facts) => {
  if ((past.sampleOn(day)?.caution ?? 0) < 0.5) return council(past, day, facts);
  const [death, shortage] = (['death', 'shortage'] as const).map((kind) =>
    past.last(kind, day, 3 * YEAR, ({ weight }) => weight >= 2),
  );
  const lesson = (death?.id ?? -1) > (shortage?.id ?? -1) ? death : shortage;
  return lesson ? told(past, lesson, day) : council(past, day, facts);
};

const SILENCE = new RegExp(NO_CHILDREN);

const REASONS: Partial<Record<MeasureName, Reason>> = {
  people,
  mood: first(
    loss(['death'], EMPTY_STREETS),
    going(strikeOn),
    lack(...HARDSHIPS),
    relief('oxygen', 'lift', 'warmth', 'food', 'water'),
    news('unrest', YEAR),
  ),
  births: first(
    (past, day, facts) =>
      past.births.until(day) === 0 ? news('milestone', Infinity, SILENCE)(past, day, facts) : null,
    news('birth', YEAR, /the first child/),
  ),
  deaths: loss(['death']),
  arrivals: news('ship-arrived', YEAR, /newcomer|people/),
  departures: loss(['departure']),
  leaving: going(voteOn),
  strike: going(strikeOn),
  illness: going(outbreakOn),
  houses: first(shortage('housing'), news('decision', 5 * YEAR, /no more houses|stops building/)),
  council,
  caution: lessons,
  knowledge: news('knowledge', Infinity),

  // The log says when rations begin, and they can go on for longer than a year.
  food: first(shortage('food'), going(blightTold), news('decision', 2 * YEAR, /rations food/)),
  water: first(shortage('water'), (past, day) => {
    const deposit = past.last('deposit', day, 10 * YEAR);
    return deposit && alone(deposit);
  }),
  oxygen: first(shortage('oxygen'), news('decision', YEAR, /to save air/)),
  nitrogen: first(
    (past, day) => {
      const lacking = past.lack('nitrogen', day);
      return lacking && told(past, lacking.told, day, /^Leaks/);
    },
    relief('nitrogen'),
    news('decision', 10 * YEAR, /nitrogen/),
    news('milestone', Infinity, /the rooms is nitrogen/),
  ),
  parts: first(
    shortage('parts'),
    news('milestone', 2 * YEAR, /spare parts in store|workshops stand empty/),
    news('ship-arrived', YEAR, /spare parts|spares/),
  ),
  electronics: first(shortage('electronics'), news('ship-arrived', YEAR, /electronics|spares/)),
  metal: first(
    news('decision', 5 * YEAR, /[Mm]etal/),
    news('milestone', Infinity, /ship is (?:gone|used up)|no rock|no metal/),
  ),

  power: first(shortage('power'), going(fuelWarningOn), dimmed),
  'power-homes': lack('power'),
  'power-greenhouses': lack('power'),
  'power-works': lack('power'),
  reactors: news('ship-arrived', 2 * YEAR, /reactor/),
  solar: dimmed,
  kites: news('built', Infinity, /The first kite/),
  greenhouses: going(blightTold),
  fuel: first(going(fuelWarningOn), news('ship-arrived', 2 * YEAR, /reactor/), () =>
    'fact' in FUEL_LASTS ? FUEL_LASTS.fact : null,
  ),
  frost: shortage('warmth'),
  crops: going(blightTold),
  buildings: first(damage, shortage('parts')),
  breakdowns: first(damage, wear),
  repairs: damage,
  waiting: shortage('parts', 'electronics'),
  balloons: shortage('lift'),
  rafts: first(shortage('rafts'), news('abandoned', YEAR, /sinks/)),

  storm: weather,
  'storm-strength': weather,
  wind: weather,
  waves: weather,
  daylight: winter,
  radiation: first(
    news('flare', 20, new RegExp(FLARES_THAT_KEEP_IN.join('|'))),
    news('giant', Infinity, /rays/),
  ),
  ship: noShips,
  ships: news('ship-arrived', Infinity),
};

/** Why a reading is as it is on a day, or an empty text where the record has nothing to tell. */
export function reasonOf(name: MeasureName, past: Past, facts: PlanetFacts, day: number): string {
  return REASONS[name]?.(past, day, facts) ?? '';
}
