/**
 * What the two layouts that only wait for a comparison say about a thing. They are frozen, so they
 * keep the words of the day on which they were judged. This goes together with them.
 */

import { countOf, typeOf } from '../../core/colony/colony.ts';
import { DAYS_PER_YEAR, type ColonyState, type Structure } from '../../core/colony/types.ts';
import type { PlanetFacts } from '../../core/planet/physics.ts';
import type { Asked } from '../../view/asking.ts';
import { statusAt } from '../../view/windows.ts';
import { answerTo } from '../answers.ts';
import { answerOfSky, deedsFor, type Deed, type Sky } from '../deeds.ts';
import { spoken } from '../dom.ts';
import { isHere } from '../known.ts';
import { portrait } from '../people.ts';
import type { Play } from '../play/play.ts';
import type { Thing } from '../play/things.ts';

/** Somebody who belongs to a thing, such as whoever lives in a house. */
export interface Somebody {
  readonly person: number;
  readonly name: string;
  readonly note: string;
}

/** What there is to say about a thing on a day. */
export interface Card {
  readonly title: string;
  /** How it is, in a few words: "Broken for 12 days", "Miner, 34". */
  readonly state: string;
  /** Whether something is wrong with it. */
  readonly isTrouble: boolean;
  /** One to three sentences from the record. */
  readonly text: string;
  readonly rows: readonly (readonly [label: string, value: string])[];
  readonly people: readonly Somebody[];
}

const ageOn = (bornDay: number, day: number): number => Math.floor((day - bornDay) / DAYS_PER_YEAR);

const homeOn = (homes: readonly { day: number; house: number | null }[], day: number) =>
  homes.findLast((home) => home.day <= day)?.house ?? null;

/** Everybody who lives in a house on a day, the oldest first. */
function residentsOf(state: ColonyState, house: number, day: number): Somebody[] {
  return state.people
    .filter((person) => isHere(person, day) && homeOn(person.homes, day) === house)
    .sort((a, b) => a.bornDay - b.bornDay)
    .map(({ id, name, bornDay, occupation }) => {
      const age = ageOn(bornDay, day);
      return {
        person: id,
        name,
        note: occupation && age >= 16 ? `${age}, ${occupation}` : String(age),
      };
    });
}

const STATES = {
  unbuilt: 'Not built yet',
  working: 'Working',
  broken: 'Broken',
  ruined: 'In ruins',
} as const;

function aboutStructure(state: ColonyState, structure: Structure, day: number): Card {
  const status = statusAt(structure, day);
  const type = typeOf(structure);
  const people = structure.kind === 'house' ? residentsOf(state, structure.id, day) : [];
  const breaks = structure.timeline.filter(
    (change) => change.day <= day && change.status === 'broken',
  ).length;
  const rows: [string, string][] = [
    [
      'Built',
      structure.builtDay >= 1
        ? `Year ${yearOf(structure.builtDay)}`
        : state.ship
          ? 'By robots'
          : 'With the first ship',
    ],
  ];
  if (structure.kind !== 'house') rows.push(['For', type.use]);
  if (breaks > 0) rows.push(['Broke down', countOf(breaks, 'time')]);
  if (type.power > 0) rows.push(['Draws', `${spoken(type.power)} kW`]);
  return {
    title: `${type.label} ${structure.number}`,
    state:
      structure.kind === 'house' && status === 'working'
        ? people.length === 0
          ? 'Empty'
          : countOf(people.length, 'person', 'people')
        : STATES[status],
    isTrouble: status !== 'working',
    text: answerTo(state, { kind: 'structure', structure: structure.id }, day)?.text ?? '',
    rows,
    people,
  };
}

const yearOf = (day: number): number => Math.floor(day / DAYS_PER_YEAR);

/** What there is to say about a thing on a day, or null while it is not there. */
function cardOf(thing: Thing, state: ColonyState, facts: PlanetFacts, day: number): Card | null {
  const plain = { isTrouble: false, rows: [], people: [] };
  switch (thing.kind) {
    case 'sky': {
      const storm = state.environment.storms.findLast((one) => one.startDay <= day);
      const isStorm = storm !== undefined && storm.endDay > day;
      const { text } = answerOfSky(state, facts, day);
      return {
        ...plain,
        title: 'The sky',
        state: isStorm ? 'Storm' : 'Calm',
        isTrouble: isStorm,
        text,
      };
    }
    case 'structure': {
      const structure = state.structures[thing.structure];
      if (!structure || structure.builtDay > day) return null;
      return aboutStructure(state, structure, day);
    }
    case 'stone': {
      const person = state.people[thing.person]!;
      if (isHere(person, day)) return null;
      const reply = answerTo(state, { kind: 'stone', person: thing.person }, day);
      return { ...plain, title: person.name, state: 'A stone', text: reply?.text ?? '' };
    }
    case 'person': {
      const person = state.people[thing.person];
      if (!person || person.arrivedDay > day) return null;
      const { name, lines } = portrait(state, thing.person, day);
      const gone = !isHere(person, day);
      const [first = '', ...rest] = lines;
      return {
        ...plain,
        title: name,
        state: gone
          ? person.end!.kind === 'left'
            ? 'Went home'
            : 'Dead'
          : first.replace(/\.$/, ''),
        isTrouble: gone,
        text: (gone ? lines : rest).join(' '),
      };
    }
  }
}

/** What there is to say about the chosen thing. */
export function cardIn({ thing, future, visit }: Play): Card | null {
  const state = future === 1 ? visit.other?.state : visit.run?.state;
  return thing && state ? cardOf(thing, state, visit.facts, visit.day) : null;
}

/** What can be done to it. */
export function deedsIn({ thing, visit }: Play): readonly Deed[] {
  const { run, other, followed, shared, running, experiment, day } = visit;
  const mayAct = run && !other && !followed && !shared && !running;
  return mayAct && thing && thing.kind !== 'person'
    ? deedsFor(thing as Asked | Sky, run.state, experiment, day)
    : [];
}

/** Does it. What these layouts say afterwards is their own. */
export const doDeed = (play: Play, { question }: Pick<Deed, 'question'>): Promise<void> =>
  play.do({ question, did: '' });
