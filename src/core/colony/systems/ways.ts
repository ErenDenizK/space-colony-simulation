/**
 * Lets a town choose its way at a fork, binds it to that for years, and lets it find out.
 *
 * Nobody weighs what would be best. Every grown-up votes by what they are, by what they or their
 * parents have lived through here, by what they grew up with, and a little by what can be counted.
 * So towns with other luck choose otherwise, and a town can be wrong.
 */

import { clamp, power } from '../../math.ts';
import { chanceWithin } from '../../random.ts';
import {
  ageYears,
  countOf,
  eventsOf,
  fate,
  isSpared,
  living,
  luck,
  move,
  ordered,
  record,
  standing,
  structuresOf,
} from '../colony.ts';
import { GENERATORS, HOUSE_CAPACITY, STRUCTURE_TYPES } from '../content.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type Choice,
  type ColonyContext,
  type ColonyEvent,
  type ColonyState,
  type ColonySystem,
  type EventCause,
  type Fork,
  type Occupation,
  type Person,
  type Way,
} from '../types.ts';
import {
  FORKS,
  FORK_WAYS,
  HULL_ELECTRONICS,
  HULL_PARTS,
  WAY_TYPES,
  choiceOf,
  follows,
} from '../ways.ts';
import { yearlyUpkeep } from './industry.ts';

/** A town looks at its forks four times a year. */
const REVIEW_STEPS = 9;
/** Fewer people than this decide everything at one table, from day to day. */
const SMALLEST_TOWN = 14;
/** Nobody asks for a vote about the future in the first years. */
const FIRST_YEARS = 2;
/** Days between two votes, whatever they are about. */
const PAUSE_DAYS = 500;
/** Years for which the narrowest vote binds, and how many more a vote without a no adds. */
const LEAST_YEARS = 10;
const MORE_YEARS = 20;
/** Children of this age keep a memory of their own, as in `systems/rules.ts`. */
const FIRST_MEMORY_YEARS = 5;
const GROWN_UP = 16;
/** What a parent's story is worth, next to having been there. */
const HEARSAY = 0.4;
/** Years after which half of a memory's weight is gone. */
const FADES_YEARS = 18;
/** How far people differ by nature, next to a blow that everybody lived through, which is 1. */
const NATURE = 0.75;
/** What it counts to have grown up with a way, and to have lived with it for years. */
const GREW_UP_WITH = 0.55;
const USED_TO = 0.15;
/** Share of the grown-ups that has to regret a way before anybody says it aloud. */
const REGRETS = 0.75;
/** A blow brings a question up for this long. */
const FRESH_DAYS = 420;

const pull = (way: Way): 1 | -1 => (Object.values(FORK_WAYS).some(([a]) => a === way) ? 1 : -1);

/** What an event teaches about a fork: above 0 for its first way, below 0 for its second. */
function teaches(state: ColonyState, fork: Fork, event: ColonyEvent): number {
  const { kind, weight, shortage, text } = event;
  const cause = kind === 'death' ? state.people[event.people[0]!]?.end?.cause : undefined;
  const dead = kind === 'death' ? event.people.length : 0;
  const many = Math.min(1.5, 0.5 + 0.25 * dead);
  switch (fork) {
    case 'course':
      if (kind === 'support-changed') return weight === 3 ? -1.4 : -0.9;
      if (kind === 'ship-lost') return -0.5;
      if (cause === 'hunger') return -many;
      if (shortage && kind === 'shortage' && weight > 0) {
        if (shortage === 'food') return -0.7;
        if (shortage === 'parts' || shortage === 'electronics') return -0.6;
        if (shortage === 'housing') return -0.3;
      }
      if (text.startsWith('Half of the workshops stand empty')) return 0.8;
      return text.startsWith('The colony draws together') ? 0.6 : 0;
    case 'power': {
      if (text.startsWith(PLANT_STOPS)) return -1.3;
      if (kind === 'shortage' && shortage === 'power' && weight > 0)
        return leansOnOne(state) ? -0.7 : 0.4;
      if (kind === 'storm' && weight > 1) return -0.35;
      if (text.startsWith('The reactors have about')) return -0.5;
      return text.startsWith('Half of the workshops stand empty') ? 0.5 : 0;
    }
    case 'homes':
      if (kind === 'outbreak') return [0, -0.25, -0.7, -1.3][weight]!;
      if (kind === 'blight' && weight > 0) return weight > 1 ? -0.7 : -0.25;
      if (kind === 'fire') return -0.8;
      if (text.includes('The whole row loses its air')) return -1.2;
      if (kind === 'shortage' && weight > 0) {
        if (shortage === 'warmth') return 0.9;
        if (shortage === 'power' || shortage === 'parts') return 0.35;
      }
      return 0;
    case 'depth':
      if (kind === 'impact') return 1;
      if (kind === 'flare') return [0, 0.3, 0.9, 0.9][weight]!;
      if (cause === 'decompression' || cause === 'radiation') return many;
      if (cause === 'cancer') return 0.3;
      if (kind === 'storm') return [0, 0.15, 0.55, 0.55][weight]!;
      if (kind === 'quake') return [0, -0.35, -1, -1][weight]!;
      if (kind === 'unrest' && weight > 1) return -0.4;
      if (kind === 'shortage' && weight > 0) {
        if (shortage === 'warmth') return 0.6;
        if (shortage === 'water') return -0.5;
      }
      return 0;
    case 'teaching':
      if (text.startsWith(CRAFT_LOST)) return 1;
      if (kind === 'knowledge' && weight === 2) return 0.7;
      if (cause === 'illness') return dead > 1 ? -0.5 : 0;
      if (cause === 'accident') {
        const { skill } = state.people[event.people[0]!]!;
        // The best die, and what they knew is gone. The clumsy die, and somebody should have known.
        return skill > 0.75 ? 0.4 : -0.35;
      }
      if (kind === 'shortage' && shortage === 'parts' && weight > 0) return -0.4;
      return kind === 'failure' && / No .+ runs now\.$/.test(text) ? -0.4 : 0;
    case 'hull':
      if (cause === 'cold' || cause === 'suffocation' || cause === 'decompression') return many;
      if (kind === 'storm' && weight > 1) return 0.4;
      if (kind === 'shortage' && weight > 0) {
        if (shortage === 'warmth' || shortage === 'oxygen') return 0.8;
        if (shortage === 'parts' || shortage === 'electronics') return -0.8;
      }
      return text.startsWith('The spare parts in store would last') ? -0.6 : 0;
  }
}

/** Whether nearly all power comes from one kind of source. */
function leansOnOne(state: ColonyState): boolean {
  const counts = GENERATORS.map((kind) => standing(state, kind).length);
  return Math.max(...counts) > 0.8 * counts.reduce((sum, count) => sum + count, 0);
}

interface Lesson {
  event: ColonyEvent;
  /** Above 0 for the first way of the fork. */
  lean: number;
}

/** Years after which nobody speaks of something any more. */
const FORGOTTEN_YEARS = 55;

/** What this town has lived through that bears on a fork. One more of the same teaches less. */
function lessonsOf(state: ColonyState, fork: Fork): Lesson[] {
  const alike = new Map<string, Lesson[]>();
  for (let i = state.log.length - 1; i >= 0; i -= 1) {
    const event = state.log[i]!;
    const years = (state.clock.day - event.day) / DAYS_PER_YEAR;
    if (years > FORGOTTEN_YEARS) break;
    const lean = teaches(state, fork, event) * power(0.5, years / FADES_YEARS);
    if (Math.abs(lean) < 0.05) continue;
    const key = `${event.kind}${event.shortage ?? ''}${Math.sign(lean)}`;
    const list = alike.get(key);
    if (list) list.push({ event, lean });
    else alike.set(key, [{ event, lean }]);
  }
  return [...alike.values()].flatMap((list) =>
    list
      .sort((a, b) => Math.abs(b.lean) - Math.abs(a.lean) || b.event.id - a.event.id)
      .slice(0, 4)
      .map(({ event, lean }, rank) => ({ event, lean: lean * power(0.5, rank) })),
  );
}

/** Whether somebody was there and old enough to remember. */
function sawIt({ arrivedDay, bornDay }: Person, day: number): boolean {
  return arrivedDay <= day && bornDay <= day - FIRST_MEMORY_YEARS * DAYS_PER_YEAR;
}

/** What each trade wants for itself, for the first way of each fork. */
const TRADE_LEANS: Record<Fork, Partial<Record<Occupation, number>>> = {
  course: { builder: 0.2, miner: 0.1, engineer: -0.2 },
  power: { engineer: 0.25, grower: -0.15, builder: -0.1 },
  homes: { grower: -0.3, teacher: 0.15, medic: -0.1, engineer: 0.15 },
  depth: { miner: 0.3, grower: -0.25, medic: 0.15 },
  teaching: { teacher: 0.25, engineer: -0.2, medic: -0.2, builder: 0.15 },
  hull: { medic: 0.25, builder: -0.2, engineer: -0.1 },
};

interface Situation {
  lean: number;
  fact: string;
}

/** What everybody can count, without having lived through it. */
function situationOf(context: ColonyContext, fork: Fork): Situation {
  const { state, facts } = context;
  const people = living(state).length;
  const { site } = facts;
  switch (fork) {
    case 'course': {
      if (state.supply.nextShipDay === null)
        return { lean: 0, fact: `No ship comes here. ${people} people are all there is.` };
      const since = eventsOf(state, 'ship-lost').at(-1)?.day ?? 0;
      const cut = eventsOf(state, 'support-changed').at(-1)?.day ?? 0;
      const landed = eventsOf(state, 'ship-arrived').filter(
        ({ day }) => day > Math.max(since, cut),
      ).length;
      return {
        lean: clamp(0.12 * landed, 0, 0.8),
        fact: `${countOf(landed, 'ship has', 'ships have')} landed in a row.`,
      };
    }
    case 'power': {
      const kinds = GENERATORS.filter((kind) => standing(state, kind).length > 0).length;
      return {
        lean: kinds > 1 ? -0.25 : 0.25,
        fact:
          kinds > 1
            ? `${kinds} kinds of generators run here already.`
            : 'One kind of generator has fed the town so far.',
      };
    }
    case 'homes': {
      const cold = Math.round(site.temperatureKelvin - 273);
      return {
        lean: clamp((250 - site.temperatureKelvin) / 200, -0.3, 0.5),
        fact: `It is ${cold} °C outside on a mean day.`,
      };
    }
    case 'depth': {
      const dose = Math.round(site.radiationMilliSievertPerYear);
      return {
        lean: clamp(dose / 400 - 0.25 - 0.2 * Number(facts.water === 'sea'), -0.4, 0.5),
        fact: `Whoever stands outside gets ${dose} mSv in a year.`,
      };
    }
    case 'teaching':
      return {
        lean: clamp(0.4 - people / 200, -0.4, 0.4),
        fact:
          people < 80
            ? `${people} people live here, and hardly any trade has three of them.`
            : `${people} people live here, enough for one who does nothing but pumps.`,
      };
    case 'hull': {
      const years = state.stocks.parts / Math.max(1, yearlyUpkeep(context).parts);
      return {
        lean: clamp((years - 2) / 4, -0.5, 0.4),
        fact: `The spare parts last ${years < 1.5 ? 'about a year' : `about ${Math.round(years)} years`}.`,
      };
    }
  }
}

interface Vote {
  way: Way;
  votes: number;
  against: number;
  /** What moved those who won, the strongest first. */
  reasons: { event: ColonyEvent; weight: number; witnesses: number }[];
  situation: Situation;
  speaker: Person;
  opponent: Person | null;
  /** Share of the grown-ups who have never lived with anything but the way that won. */
  grewUp: number;
}

/** Asks every grown-up. */
function holdVote(context: ColonyContext, fork: Fork): Vote | null {
  const { state, experiment } = context;
  const voters = living(state).filter((person) => ageYears(state, person) >= GROWN_UP);
  if (voters.length === 0) return null;
  const lessons = lessonsOf(state, fork);
  const situation = situationOf(context, fork);
  const now = choiceOf(state, fork);
  const standsFor = now ? pull(now.way) : 0;
  const { leader } = state.society.council;
  const moved = lessons.map(() => [0, 0]);
  const leans = voters.map((person) => {
    let lean = situation.lean + NATURE * fate(experiment, 'way', fork, person.id).normal();
    lean += (person.occupation && TRADE_LEANS[fork][person.occupation]) ?? 0;
    if (fork === 'course') lean += clamp((38 - ageYears(state, person)) / 80, -0.3, 0.25);
    if (now) {
      const grewUp = person.bornDay + 12 * DAYS_PER_YEAR > now.since && person.bornHere;
      lean += standsFor * (grewUp ? GREW_UP_WITH : USED_TO);
    }
    const heard = lessons.map(({ event, lean: taught }, index) => {
      const saw = sawIt(person, event.day);
      const told = !saw && person.parents?.some((id) => sawIt(state.people[id]!, event.day));
      const part = taught * (saw ? 1 : told ? HEARSAY : 0);
      moved[index]![part > 0 ? 0 : 1]! += Math.abs(part);
      return part;
    });
    return lean + heard.reduce((sum, part) => sum + part, 0);
  });
  const lead = voters.findIndex(({ id }) => id === leader);
  // Whoever leads the council brings a few of the undecided with them.
  const sway = lead < 0 ? 0 : 0.12 * Math.sign(leans[lead]!);
  const yes = leans.filter((lean) => lean + sway > 0).length;
  const first = yes * 2 >= voters.length;
  const side = first ? 1 : -1;
  const at = (sign: number): Person | null => {
    let best = -1;
    for (let i = 0; i < voters.length; i += 1)
      if (leans[i]! * sign > 0 && (best < 0 || leans[i]! * sign > leans[best]! * sign)) best = i;
    return voters[best] ?? null;
  };
  const way = FORK_WAYS[fork][first ? 0 : 1];
  return {
    way,
    votes: first ? yes : voters.length - yes,
    against: first ? voters.length - yes : yes,
    reasons: lessons
      .map(({ event, lean }, index) => ({
        event,
        weight: Math.sign(lean) === side ? moved[index]![first ? 0 : 1]! / voters.length : 0,
        witnesses: voters.filter((person) => sawIt(person, event.day)).length,
      }))
      .filter(({ weight }) => weight > 0.06)
      .sort((a, b) => b.weight - a.weight),
    situation,
    speaker: at(side) ?? voters[0]!,
    opponent: at(-side),
    grewUp:
      now?.way === way
        ? voters.filter(
            (person) => person.bornHere && person.bornDay + 12 * DAYS_PER_YEAR > now.since,
          ).length / voters.length
        : 0,
  };
}

/** Why a vote went as it did, in the words of those who won it. */
function whyThey(vote: Vote, occasion: EventCause[]): EventCause[] {
  const { reasons, situation, way } = vote;
  const [first] = reasons;
  const all = vote.votes + vote.against;
  return [
    ...reasons.slice(0, 2).map(({ event }) => ({ event: event.id })),
    ...(first
      ? [
          {
            fact:
              first.witnesses === all
                ? 'Everybody who voted had lived through it.'
                : first.witnesses === 0
                  ? 'Nobody who voted had lived through it. They had it from their parents.'
                  : `Of ${all} grown-ups, ${first.witnesses} had lived through it.`,
          },
        ]
      : []),
    ...(situation.lean * pull(way) > 0.05 ? [{ fact: situation.fact }] : []),
    ...occasion,
    ...(vote.opponent
      ? [{ fact: `${vote.opponent.name} spoke against it, and ${vote.against} voted no.` }]
      : [{ fact: 'Nobody spoke against it.' }]),
  ];
}

/** Moments that bring a question up without a blow, because the town has come to it. */
function momentOf(context: ColonyContext, fork: Fork): EventCause[] | null {
  const { state } = context;
  const people = living(state).length;
  const houses = standing(state, 'house');
  const now = choiceOf(state, fork);
  if (now?.regret != null) return [{ event: now.regret }];
  switch (fork) {
    case 'course': {
      const beds = houses.length * HOUSE_CAPACITY;
      return people >= 0.92 * beds
        ? [
            {
              fact: `${people} people live here, and there are ${beds} beds. For whom are the next houses?`,
            },
          ]
        : null;
    }
    case 'power': {
      const all = GENERATORS.flatMap((kind) => [...standing(state, kind)]);
      const worn = all.filter(({ condition }) => condition < 0.35).length;
      if (all.length > 0 && worn >= all.length / 3)
        return [{ fact: `${worn} of ${all.length} generators are nearly worn out.` }];
      return state.power.generation < 1.1 * state.power.demand
        ? [{ fact: 'The next house needs more power than there is.' }]
        : null;
    }
    case 'homes':
      return houses.length >= 1.5 * state.ways.firstHouses + 2
        ? [{ fact: `The town has ${houses.length} houses, and the first circle is full.` }]
        : null;
    case 'depth': {
      const worn = houses.filter(({ condition }) => condition < 0.5).length;
      return worn >= Math.max(2, houses.length / 4)
        ? [{ fact: `${worn} of ${houses.length} houses have to be built anew.` }]
        : null;
    }
    case 'teaching': {
      const oldest = living(state).find(
        (person) => person.bornHere && ageYears(state, person) >= 13,
      );
      // Only the first one of them brings it up. For the others there is a custom by then.
      return oldest && !now && ageYears(state, oldest) < 18
        ? [
            {
              fact: `${oldest.name} is ${Math.floor(ageYears(state, oldest))}, was born here, and has to learn a trade.`,
            },
          ]
        : null;
    }
    case 'hull': {
      const upkeep = yearlyUpkeep(context);
      return state.stocks.parts < 1.6 * upkeep.parts ||
        state.stocks.electronics < 1.6 * upkeep.electronics
        ? [{ fact: 'The shelves are getting empty, and a whole ship stands beside them.' }]
        : null;
    }
  }
}

/** Whether a fork exists here at all. */
function isOpenHere({ state, facts }: ColonyContext, fork: Fork): boolean {
  if (fork === 'depth') return facts.site.kind === 'ground';
  // A hull that is gone, or that people still sleep in, is no question.
  if (fork === 'hull') return !follows(state, 'strip-hull') && (state.ship?.isOver ?? true);
  return true;
}

/** The fork that the town comes to now, with what brought it up. */
function forkNow(context: ColonyContext): { fork: Fork; occasion: EventCause[] } | null {
  const { state } = context;
  const { day } = state.clock;
  let best: { fork: Fork; occasion: EventCause[]; press: number } | null = null;
  for (const fork of FORKS) {
    const now = choiceOf(state, fork);
    if ((now && day < now.bound) || !isOpenHere(context, fork)) continue;
    const blow = lessonsOf(state, fork)
      .filter(({ event }) => day - event.day < FRESH_DAYS)
      .reduce<Lesson | null>(
        (one, other) => (one && Math.abs(one.lean) >= Math.abs(other.lean) ? one : other),
        null,
      );
    const moment = momentOf(context, fork);
    const press = Math.max(blow ? Math.abs(blow.lean) : 0, moment ? 0.35 : 0);
    if (press < 0.35 || (best && best.press >= press)) continue;
    best = { fork, press, occasion: moment ?? [] };
  }
  return best;
}

/** Shortages in which nobody has time for a vote. */
const EMERGENCIES = ['oxygen', 'water', 'warmth', 'lift'] as const;

function choose(context: ColonyContext, fork: Fork, occasion: EventCause[]): void {
  const { state } = context;
  const { ways, clock } = state;
  const vote = holdVote(context, fork);
  if (!vote) return;
  const other = ordered(context, 'other-way');
  const isTurned = other?.fork === fork;
  if (isTurned) {
    const [first, second] = FORK_WAYS[fork];
    vote.way = vote.way === first ? second : first;
    [vote.votes, vote.against] = [vote.against, vote.votes];
    [vote.speaker, vote.opponent] = [vote.opponent ?? vote.speaker, vote.speaker];
  }
  const { way, votes, against, speaker } = vote;
  const before = choiceOf(state, fork);
  const stays = before?.way === way;
  const custom = stays && vote.grewUp > 0.5;
  const all = votes + against;
  const margin = Math.abs(votes - against) / all;
  const years = way === 'strip-hull' ? 1000 : Math.round(LEAST_YEARS + MORE_YEARS * margin);
  const until = Math.floor(clock.day / DAYS_PER_YEAR) + years;
  const { votes: asks, goesOn } = WAY_TYPES[way];
  const text = custom
    ? `The town goes on as before and ${goesOn}. Most of them have never lived otherwise.`
    : stays
      ? `The town goes on as before and ${goesOn}, ${votes} votes to ${against}.`
      : `The town votes to ${asks}, ${votes} to ${against}. ${speaker.name} spoke for it.${
          way === 'strip-hull' ? '' : ` It holds until year ${until}.`
        }`;
  const event = record(state, {
    kind: 'way',
    weight: custom ? 1 : stays ? 0 : 2,
    text,
    causes: isTurned
      ? [{ fact: 'You changed this.' }]
      : [...whyThey(vote, occasion), ...(stays ? [{ event: before.event }] : [])],
    people: [speaker.id],
  });
  if (before) before.until = clock.day;
  const choice: Choice = {
    fork,
    way,
    since: clock.day,
    bound: clock.day + years * DAYS_PER_YEAR,
    until: null,
    event,
    votes,
    against,
    custom,
    regret: null,
  };
  ways.past.push(choice);
  if (!stays) begin(context, way);
}

/** Cables for a new net, as a share of the parts in all generators. */
const NEW_NET = 0.08;
const CRAFTS: readonly Occupation[] = ['engineer', 'grower', 'medic', 'miner'];

/** What a new way costs or brings on its first day. */
function begin(context: ColonyContext, way: Way): void {
  const { state, experiment } = context;
  if (way === 'strip-hull') {
    const kilograms = experiment.colony.cargoTonnes * 1000;
    move(state, 'old ship', {
      parts: kilograms * HULL_PARTS,
      electronics: kilograms * HULL_ELECTRONICS,
    });
  }
  if (way === 'one-heart' || way === 'many-hearths') {
    const parts = GENERATORS.reduce(
      (sum, kind) => sum + standing(state, kind).length * STRUCTURE_TYPES[kind].parts,
      0,
    );
    move(state, 'cables', { parts: -Math.min(state.stocks.parts * 0.4, parts * NEW_NET) });
    state.ways.dark = null;
  }
  if (way === 'everybody') state.ways.masters = [];
  if (way === 'masters')
    state.ways.masters = CRAFTS.flatMap((occupation) => {
      const best = bestOf(state, occupation);
      return best ? [{ occupation, person: best.id, gapUntil: null, event: null }] : [];
    });
}

function bestOf(state: ColonyState, occupation: Occupation): Person | null {
  return living(state).reduce<Person | null>(
    (best, person) =>
      person.occupation === occupation && (!best || person.skill > best.skill) ? person : best,
    null,
  );
}

const CRAFT_LOST = 'With ';
const KNEW: Partial<Record<Occupation, string>> = {
  engineer: 'how the machines of this town really run',
  grower: 'what the beds need',
  medic: 'how to operate here',
  miner: 'where the rock gives way',
};

/** A craft that one person holds goes with that person, until somebody has found it out again. */
function followMasters(context: ColonyContext): void {
  const { state } = context;
  for (const master of state.ways.masters) {
    const { day } = state.clock;
    if (master.gapUntil === null) {
      const { end, name } = state.people[master.person]!;
      if (!end) continue;
      const heir = bestOf(state, master.occupation);
      const years = clamp(9 * (1 - (heir?.skill ?? 0)), 0.8, 7);
      master.gapUntil = day + years * DAYS_PER_YEAR;
      state.society.technology = Math.max(0, state.society.technology - 0.03);
      master.event = record(state, {
        kind: 'knowledge',
        weight: years > 1.5 ? 2 : 1,
        text: `${CRAFT_LOST}${name}, the only one is gone who knew ${KNEW[master.occupation]}.${
          heir ? ` ${heir.name} has to find it out again.` : ' Nobody is left in that trade.'
        }`,
        causes: [{ event: end.event }, { event: choiceOf(state, 'teaching')!.event }],
        people: heir ? [master.person, heir.id] : [master.person],
      });
    } else if (day >= master.gapUntil) {
      const heir = bestOf(state, master.occupation);
      if (!heir) continue;
      const lost = state.people[master.person]!;
      record(state, {
        kind: 'knowledge',
        weight: 1,
        text: `${heir.name} now knows what ${lost.name} knew.`,
        causes: [{ event: master.event! }],
        people: [heir.id],
      });
      Object.assign(master, { person: heir.id, gapUntil: null, event: null });
    }
  }
}

/** How the log begins when the one plant of a town stands still. */
export const PLANT_STOPS = 'The one plant stops';
/** Stops of a new plant with full crews in a year, and how many more a worn one adds. */
const STOPS_PER_YEAR = [0.022, 0.16] as const;

/** One hall, one control room, one main cable. Whatever hits it hits everybody. */
function followPlant(context: ColonyContext): void {
  const { state } = context;
  const { ways, clock } = state;
  if (ways.dark) {
    if (clock.day < ways.dark.endDay) return;
    record(state, {
      kind: 'repaired',
      weight: 1,
      text: 'The one plant runs again, and the lamps come on in every house.',
      causes: [{ event: ways.dark.event }],
    });
    ways.dark = null;
    return;
  }
  if (!follows(state, 'one-heart') || isSpared(context)) return;
  const running = GENERATORS.flatMap((kind) => [...structuresOf(state, kind)]);
  if (running.length === 0) return;
  const worn = running.reduce((sum, { condition }) => sum + 1 - condition, 0) / running.length;
  const { storm } = state.environment;
  const hands = state.labor.coverage.engineer;
  const rate =
    (STOPS_PER_YEAR[0] + STOPS_PER_YEAR[1] * worn * worn) *
    (storm && (storm.strength ?? 0) > 1 ? 2 : 1) *
    (2 - hands);
  const random = luck(context, 'plant');
  if (!random.chance(chanceWithin(rate, STEP_DAYS))) return;
  const days = random.between(8, 42) * (1.8 - 0.8 * hands);
  const event = record(state, {
    kind: 'failure',
    weight: 2,
    text: `${PLANT_STOPS}, and every house in the town goes dark.`,
    causes: [
      { event: choiceOf(state, 'power')!.event },
      ...(storm ? [{ event: storm.event }] : []),
      {
        fact:
          worn > 0.4
            ? 'Its machines are badly worn, and there is no second one.'
            : 'A short in the main hall, and there is no second one.',
      },
    ],
  });
  ways.dark = { event, endDay: clock.day + days };
}

/** Says once that most would have chosen otherwise, and that it is too late for now. */
function noticeRegret(context: ColonyContext): void {
  const { state } = context;
  for (const fork of FORKS) {
    const now = choiceOf(state, fork);
    if (!now || now.regret !== null || now.way === 'strip-hull') continue;
    if (state.clock.day < now.since + 2 * DAYS_PER_YEAR || state.clock.day >= now.bound) continue;
    const vote = holdVote(context, fork);
    if (!vote || vote.way === now.way || vote.reasons.length === 0) continue;
    const all = vote.votes + vote.against;
    if (vote.votes < REGRETS * all || vote.reasons[0]!.event.day <= now.since) continue;
    const { had, binds } = WAY_TYPES[now.way];
    now.regret = record(state, {
      kind: 'way',
      weight: 1,
      text: `The town had ${had}. Today ${vote.votes} of ${all} would choose otherwise, but it is bound until year ${Math.floor(now.bound / DAYS_PER_YEAR)}.`,
      causes: [
        ...vote.reasons.slice(0, 2).map(({ event }) => ({ event: event.id })),
        { event: now.event },
        { fact: binds },
      ],
    });
  }
}

export const waysSystem: ColonySystem = {
  id: 'ways',
  purpose: 'Lets a town choose its way at a fork, and binds it to that for years.',
  reads: [
    'clock',
    'people',
    'structures',
    'environment',
    'shortages',
    'labor',
    'power',
    'supply',
    'ship',
  ],
  writes: ['ways', 'society', 'stocks', 'flows', 'log'],
  step(context) {
    const { state } = context;
    if (living(state).length === 0) return;
    followPlant(context);
    followMasters(context);
    const { step, day } = state.clock;
    if (step % REVIEW_STEPS !== 4 || day < FIRST_YEARS * DAYS_PER_YEAR) return;
    if (living(state).length < SMALLEST_TOWN) return;
    if (state.society.leaving !== null || state.society.strike) return;
    if (step % (4 * REVIEW_STEPS) === 4) noticeRegret(context);
    if (EMERGENCIES.some((kind) => state.shortages[kind])) return;
    const last = state.ways.past.at(-1);
    if (last && day - last.since < PAUSE_DAYS) return;
    const next = forkNow(context);
    if (next) choose(context, next.fork, next.occasion);
  },
};
