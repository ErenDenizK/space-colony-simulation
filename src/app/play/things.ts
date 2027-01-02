/**
 * What a visitor can hold on to: a building, a person, a stone, or the sky. A thing stays the same
 * while the days pass, although what there is to say about it changes.
 */

import { countOf, spokenDays, structureName, typeOf } from '../../core/colony/colony.ts';
import { type ColonyState, type Person, type Structure } from '../../core/colony/types.ts';
import type { PlanetFacts } from '../../core/planet/physics.ts';
import type { Asked } from '../../view/asking.ts';
import type { RemainKind } from '../../view/objects/remains/kinds.ts';
import { statusAt } from '../../view/windows.ts';
import { answerTo } from '../answers.ts';
import type { Sky } from '../deeds.ts';
import { spoken } from '../dom.ts';
import { aboutShips } from '../far.ts';
import { isHere, knownLine } from '../known.ts';
import { HOW_ONE_DIES } from '../people.ts';
import { ageAndTrade, ageOn, closeTo, homeOn, residentsOf, type Near } from './close-by.ts';
import { pastOf, type ThingPast } from './past-of.ts';
import { aboutRemain, nameOfRemain } from './remain-words.ts';

export type Thing =
  | { readonly kind: 'structure'; readonly structure: number }
  | { readonly kind: 'person'; readonly person: number }
  | { readonly kind: 'stone'; readonly person: number }
  | { readonly kind: 'remain'; readonly event: number; readonly of: RemainKind }
  | Sky;

/** What there is to say about a thing on a day. */
export interface Card {
  readonly title: string;
  /** The verdict, in a few words: "Broken for 12 days", "34, miner". */
  readonly state: string;
  /** Whether something is wrong with it. */
  readonly isTrouble: boolean;
  /** One sentence, or two short ones. Empty where the verdict and the past have said it all. */
  readonly text: string;
  readonly past: ThingPast;
  /** Whoever and whatever belongs to it. */
  readonly near: readonly Near[];
}

export function thingOf(asked: Asked | Sky): Thing {
  switch (asked.kind) {
    case 'walker':
      return { kind: 'person', person: asked.person };
    case 'sitters':
      return { kind: 'person', person: asked.people[0]! };
    default:
      return asked;
  }
}

export function isSame(a: Thing | null, b: Thing | null): boolean {
  if (!a || !b || a.kind !== b.kind) return a === b;
  if (a.kind === 'structure') return a.structure === (b as typeof a).structure;
  if (a.kind === 'remain') return a.event === (b as typeof a).event && a.of === (b as typeof a).of;
  return a.kind === 'sky' || a.person === (b as typeof a).person;
}

const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

// ---------------------------------------------------------------------------
// The verdict

function stateOfStructure(state: ColonyState, structure: Structure, day: number): string {
  switch (statusAt(structure, day)) {
    case 'broken': {
      const { day: since } = structure.timeline.findLast((change) => change.day <= day)!;
      return day - since < 1 ? 'Just broke' : `Broken for ${spokenDays(day - since)}`;
    }
    case 'ruined':
      return 'In ruins';
    case 'unbuilt':
      return 'Not built yet';
    case 'working': {
      if (structure.kind !== 'house') return 'Working';
      const count = state.people.filter(
        (person) => isHere(person, day) && homeOn(person, day) === structure.id,
      ).length;
      return count === 0 ? 'Empty' : countOf(count, 'person', 'people');
    }
  }
}

function stateOfPerson(person: Person, day: number): string {
  if (isHere(person, day)) return ageAndTrade(person, day);
  const { kind, day: gone } = person.end!;
  const age = ageOn(person, gone);
  return kind === 'left' ? `Went home at ${age}` : `Lived ${countOf(age, 'year')}`;
}

/** The name of a thing and its verdict, or null while it is not there. Quick enough for a mouse. */
export function nameOf(
  thing: Thing,
  state: ColonyState,
  day: number,
): Pick<Card, 'title' | 'state' | 'isTrouble'> | null {
  switch (thing.kind) {
    case 'sky': {
      const storm = state.environment.storms.findLast((one) => one.startDay <= day);
      const isTrouble = storm !== undefined && storm.endDay > day;
      return {
        title: 'The sky',
        state: isTrouble ? `Storm for ${spokenDays(Math.max(1, day - storm.startDay))}` : 'Calm',
        isTrouble,
      };
    }
    case 'remain':
      return nameOfRemain(thing, state, day);
    case 'structure': {
      const structure = state.structures[thing.structure];
      if (!structure || structure.builtDay > day) return null;
      return {
        title: structureName(structure),
        state: stateOfStructure(state, structure, day),
        isTrouble: statusAt(structure, day) !== 'working',
      };
    }
    default: {
      const person = state.people[thing.person];
      if (!person || person.arrivedDay > day) return null;
      if (thing.kind === 'stone' && isHere(person, day)) return null;
      return {
        title: person.name,
        state: stateOfPerson(person, day),
        isTrouble: !isHere(person, day),
      };
    }
  }
}

// ---------------------------------------------------------------------------
// The sentence

/** Why a thing stands still, and whether somebody is on it. */
function aboutBreak(state: ColonyState, { id, timeline }: Structure, day: number): string {
  const change = timeline.findLast((one) => one.day <= day)!;
  const event = state.log.find(
    (one) => one.day === change.day && one.kind === 'failure' && one.structures.includes(id),
  );
  const facts = (event?.causes ?? []).flatMap((cause) => ('fact' in cause ? [cause.fact] : []));
  const reason = facts.at(-1) ?? (event?.text.includes('quake') ? 'A quake cracked it.' : '');
  const waits = day < (change.workFrom ?? 0) ? 'It waits for parts.' : 'Somebody is mending it.';
  return `${reason} ${waits}`.trim();
}

function aboutStructure(state: ColonyState, structure: Structure, day: number): string {
  const type = typeOf(structure);
  switch (statusAt(structure, day)) {
    case 'broken':
      return aboutBreak(state, structure, day);
    case 'ruined': {
      const name = structureName(structure);
      const text = answerTo(state, { kind: 'structure', structure: structure.id }, day)?.text ?? '';
      // Its name stands over the sentence already, and the line of its past ends in that year.
      const said = capital(text.replace(name, 'it').replace(/ in year \d+(, [^.]*)?/, ''));
      return said === 'It fell into ruin.' ? '' : said;
    }
    default:
      if (structure.kind === 'house') return '';
      return `For ${type.use}.${type.power > 0 ? ` Takes ${spoken(type.power)} kW.` : ''}`;
  }
}

/** What somebody is out for at this very hour, as the picture shows it. */
function aboutErrand(state: ColonyState, person: Person, asked: Asked, day: number): string {
  if (asked.kind === 'sitters') return 'Looks at the town from the bench.';
  const text = answerTo(state, asked, day)?.text ?? '';
  // "Lucia Fischer, 35, goes home." The name and the age stand over the sentence already.
  const [name, ...rest] = [person.name, ...text.slice(person.name.length).split(', ')];
  if (!text.startsWith(name)) return text;
  const isAside = (part: string): boolean => /^(\d+|[a-z]+)$/.test(part);
  const said = rest[0] === '' && isAside(rest[1] ?? '') ? rest.slice(2) : rest;
  return capital(said.join(', ').trim());
}

/** How somebody died, and who still knows them. The line of their past says in which year. */
function aboutGone(state: ColonyState, person: Person, day: number): string {
  const { kind, cause } = person.end!;
  const fate = kind === 'left' ? '' : `Died ${HOW_ONE_DIES[cause!]}.`;
  // While it is news, the memory begins with the end that stands here already.
  const memory = knownLine(state, person, day).replace(/^\S+ (died|went home) in [^.]*\. ?/, '');
  return `${fate} ${memory}`.trim();
}

/**
 * What there is to say about a thing on a day, or null while it is not there. `asked` is what a
 * person does in the picture at this hour. Without it, they are at home, or the days pass too
 * quickly to say.
 */
export function cardOf(
  thing: Thing,
  state: ColonyState,
  facts: PlanetFacts,
  day: number,
  asked: Asked | null = null,
): Card | null {
  const name = nameOf(thing, state, day);
  if (!name) return null;
  const past = pastOf(state, thing, day);
  switch (thing.kind) {
    case 'sky':
      return { ...name, past, near: [], text: aboutShips(state, facts, day) };
    case 'remain':
      return { ...name, past, near: [], text: aboutRemain(thing, state) };
    case 'structure': {
      const structure = state.structures[thing.structure]!;
      const near = structure.kind === 'house' ? residentsOf(state, structure.id, day) : [];
      return { ...name, past, near, text: aboutStructure(state, structure, day) };
    }
    default: {
      const person = state.people[thing.person]!;
      const text = !isHere(person, day)
        ? aboutGone(state, person, day)
        : asked
          ? aboutErrand(state, person, asked, day)
          : '';
      return { ...name, past, near: closeTo(state, person, day), text };
    }
  }
}
