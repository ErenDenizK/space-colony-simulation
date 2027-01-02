/**
 * What the picture answers when a visitor points at somebody, at a stone, or at a building.
 *
 * Every sentence states what the record holds. Only that somebody is on the way at this very hour
 * is how the picture reads it, as it does for the lamps in the rooms.
 */

import { countOf, listOf, structureName, tradeOn } from '../core/colony/colony.ts';
import { tiesOf } from '../core/colony/ties.ts';
import {
  DAYS_PER_YEAR,
  type ColonyState,
  type Occupation,
  type Person,
  type Structure,
} from '../core/colony/types.ts';
import type { Asked } from '../view/asking.ts';
import { stillIn, type Circle } from '../view/circles.ts';
import { ABOARD, type Errand, type Goal } from '../view/errands.ts';
import type { Playing } from '../view/play.ts';
import { GROWN } from '../view/stance.ts';
import { cracksOf } from '../view/marks.ts';
import { statusAt } from '../view/windows.ts';
import { howItBegan, sleepsAboard } from './building-words.ts';
import { ageAt, HOW_ONE_DIES } from './people.ts';

export interface Reply {
  readonly text: string;
  /** Whose life can be followed from here on. */
  readonly person: number | null;
}

/** What each trade does, for whoever is on the way to it. */
const TRADES: Record<Occupation, string> = {
  grower: 'grows the food',
  medic: 'looks after the sick',
  teacher: 'teaches the children',
  miner: 'digs in the ground',
  engineer: 'keeps the machines running',
  builder: 'builds the houses',
};
const SMALL = ['Nobody', 'One person', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];

const yearOf = (day: number): number => Math.floor(day / DAYS_PER_YEAR);
const firstName = ({ name }: Person): string => name.split(' ')[0]!;
const ageOn = ({ bornDay }: Person, day: number): number =>
  Math.floor((day - bornDay) / DAYS_PER_YEAR);
const homeOn = ({ homes }: Person, day: number): number | null =>
  homes.findLast((home) => home.day <= day)?.house ?? null;
const isHere = ({ arrivedDay, bornDay, end }: Person, day: number): boolean =>
  arrivedDay <= day && bornDay <= day && (!end || end.day > day);

/** A stretch of time in the unit that says it best. */
function span(days: number): string {
  if (days < 100) return countOf(Math.max(1, Math.round(days)), 'day');
  if (days < DAYS_PER_YEAR) return countOf(Math.floor(days / 30.4), 'month');
  return countOf(Math.floor(days / DAYS_PER_YEAR), 'year');
}
const ago = (days: number): string => (days < 1 ? 'today' : `${span(days)} ago`);

/**
 * What somebody is to a person on a day, in one word, or null for strangers. `wordFor` in `ties.ts`
 * knows no day, and would tell of friends and partners before they are.
 */
export function wordOn(
  { ties }: ColonyState,
  person: Person,
  other: Person,
  day: number,
): string | null {
  const [woman, man] = [other.female, !other.female];
  if (person.children.includes(other.id)) return woman ? 'daughter' : 'son';
  if (person.parents?.includes(other.id)) return woman ? 'mother' : 'father';
  if (person.parents?.some((id) => other.parents?.includes(id))) return man ? 'brother' : 'sister';
  const isPartner = person.partners.some(
    ({ id, from, until, end }) =>
      id === other.id && from <= day && (until === null || until > day || end === 'died'),
  );
  if (isPartner) return 'partner';
  const isFriend = person.friends.some((id) => {
    const { a, b, from } = ties.friendships[id]!;
    return from <= day && (a === other.id || b === other.id);
  });
  return isFriend ? 'friend' : null;
}

/** Writes the sentences of one day of one record. */
class Words {
  private readonly state: ColonyState;
  private readonly day: number;

  constructor(state: ColonyState, day: number) {
    this.state = state;
    this.day = day;
  }

  private person(id: number): Person {
    return this.state.people[id]!;
  }

  /** "his mother Mei", or the whole name of a stranger. */
  private relative(person: Person, other: Person): string {
    const word = wordOn(this.state, person, other, this.day);
    return word ? `${person.female ? 'her' : 'his'} ${word} ${firstName(other)}` : other.name;
  }

  /** "his son Daniel", "her children Daniel and Tomas", or each one's own word. */
  private pupils(person: Person, others: readonly Person[]): string {
    const areOwn = others.every(({ id }) => person.children.includes(id));
    if (others.length < 2 || !areOwn)
      return listOf(others.map((other) => this.relative(person, other)));
    return `${person.female ? 'her' : 'his'} children ${listOf(others.map(firstName))}`;
  }

  private place(structure: number): string {
    return structure === ABOARD ? 'the ship' : structureName(this.state.structures[structure]!);
  }

  /** The building that stands on a plot, or that people build there. */
  private onPlot(plot: number): string {
    const { projects, structures } = this.state;
    const site = [...projects, ...structures].find((one) => one.plot === plot);
    return site ? structureName(site) : 'a building';
  }

  /** What somebody carries, from where, and to where. */
  private load(from: Goal | undefined, to: Goal): string {
    const isFromHold = !!from && 'place' in from && from.place === 'hold';
    // Nobody carries a wall panel out of the hold in their arms.
    const what = isFromHold ? 'supplies' : 'wall panels';
    const source = isFromHold ? 'the hold of the ship' : 'the yard';
    const goal = 'site' in to ? this.onPlot(to.site) : 'place' in to ? `the ${to.place}` : 'there';
    return `${what} from ${source} to ${goal}`;
  }

  /** Whose place in a circle is empty, and since when. " His friend Mei died 12 days ago." */
  private whoIsMissing(person: Person, other: Person): string {
    const { day, kind } = other.end!;
    const who = this.relative(person, other);
    const went = kind === 'died' ? 'died' : 'went home by ship';
    return ` ${who[0]!.toUpperCase()}${who.slice(1)} ${went} ${ago(this.day - day)}.`;
  }

  /** Why one of the people on an errand is outside. */
  walker(
    id: number,
    { kind, people, to, from: source, about, home, ...errand }: Errand,
    homeward: boolean,
  ): string {
    const { day } = this;
    const person = this.person(id);
    const name = `${person.name}, ${ageOn(person, day)},`;
    const others = people.filter((other) => other !== id).map((other) => this.person(other));
    const company =
      others.length > 0
        ? ` with ${listOf(others.map((other) => this.relative(person, other)))}`
        : '';
    const goes = homeward ? 'comes from' : 'goes to';
    const target = about === undefined ? null : this.person(about);
    const house = homeOn(person, day);
    const lives =
      house !== null
        ? ` ${firstName(person)} lives in ${this.place(house)}.`
        : sleepsAboard(this.state, house, day)
          ? ` ${firstName(person)} sleeps aboard the ship.`
          : '';
    switch (kind) {
      case 'new stone':
      case 'old stone':
        return `${name} ${homeward ? 'comes' : 'goes'}${company} ${homeward ? 'from' : 'to'} the stone of ${this.relative(person, target!)}. ${firstName(target!)} died ${ago(day - target!.end!.day)}.`;
      case 'from the ship':
        return `${name} came by ship ${ago(day - person.arrivedDay)}${company}.${lives}`;
      case 'move in':
        return `${name} moves from the ship into ${this.place(home)}${company}.`;
      case 'to the ship':
        return `${name} goes home by ship in ${span(person.end!.day - day)}${company}, after ${span(day - Math.max(0, person.bornHere ? person.bornDay : person.arrivedDay))} here.`;
      case 'repair': {
        const broken = this.state.structures[(to as { structure: number }).structure]!;
        const since = broken.timeline.findLast((change) => change.day <= day)!.day;
        return `${person.name}, ${tradeOn(person, day)}, ${goes} ${structureName(broken)}${company}. It broke ${ago(day - since)}.`;
      }
      case 'newborn': {
        const where = this.place((to as { structure: number }).structure);
        return `${person.name}, medic, ${goes} ${where}. ${firstName(target!)}, who lives there, was born ${ago(day - target!.bornDay)}.`;
      }
      case 'build': {
        const { site: plot } = to as { site: number };
        const begunDay = this.state.projects.find((one) => one.plot === plot)?.begunDay ?? day;
        const does = begunDay > day ? 'measures the ground for' : 'builds';
        return `${name} ${homeward ? 'comes from the site of' : does} ${this.onPlot(plot)}${company}.${lives}`;
      }
      case 'carry':
        return `${name} ${homeward ? 'has carried' : 'carries'} ${this.load(source, to)}${company}.${lives}`;
      case 'school': {
        if (ageOn(person, day) < GROWN)
          return `${name} ${homeward ? 'comes home from' : 'goes to'} school${company}.`;
        const pupils = this.pupils(person, others);
        return `${name} ${homeward ? 'brings' : 'takes'} ${pupils} ${homeward ? 'home from' : 'to'} school.`;
      }
      case 'visit': {
        const where = this.place((to as { structure: number }).structure);
        if (wordOn(this.state, person, target!, day) !== null) {
          const whom = `${this.relative(person, target!)} in ${where}${company}`;
          return `${name} ${homeward ? 'was with' : 'visits'} ${whom}.`;
        }
        const [host] = others;
        return `${name} ${goes} ${where}${company}. ${firstName(host!)}’s ${wordOn(this.state, host!, target!, day) ?? 'family'} ${firstName(target!)} lives there.`;
      }
      case 'play': {
        const { play } = to as { play: Playing };
        const mates = (errand.comers ?? play.members)
          .filter((one) => one !== id)
          .map((one) => this.relative(person, this.person(one)));
        return `${name} ${homeward ? 'has played' : 'plays'} with ${listOf(mates)} near the school.`;
      }
      case 'together': {
        const { circle } = to as { circle: Circle };
        const { at, missing = [] } = circle;
        // Nobody meets those who are ill this evening, or needed elsewhere.
        const comers = errand.comers ?? stillIn(circle);
        const mates = comers.filter((one) => one !== id).map((one) => this.person(one));
        // Whether they stand before a door or on the square is for the picture to show.
        const where = typeof at === 'string' ? '' : ` in ${this.place(at.inside)}`;
        if (mates.length === 0) {
          const does = where ? (homeward ? 'has eaten' : 'eats') : homeward ? 'was out' : 'is out';
          return `${name} ${does} alone${where}.`;
        }
        // Whoever comes along knows some of the others only through their friends.
        const known = mates.filter((one) => wordOn(this.state, person, one, day) !== null);
        const strange = mates.filter((one) => !known.includes(one));
        const named = [
          ...known.map((one) => this.relative(person, one)),
          ...strange.map(({ name: other }) => other),
        ];
        const ties = tiesOf(this.state, id, day);
        const [oldest] = ties
          .filter(({ person: one, relation }) => relation === 'friend' && comers.includes(one))
          .sort((a, b) => a.since - b.since);
        const since = oldest
          ? ` ${firstName(person)} and ${firstName(this.person(oldest.person))} have been friends for ${span(day - oldest.since)}.`
          : '';
        const gone = missing.map((one) => this.whoIsMissing(person, this.person(one))).join('');
        return `${name} ${homeward ? 'was with' : 'meets'} ${listOf(named)}${where}.${since}${gone}`;
      }
      case 'square': {
        const [mate] = others;
        const { from } = person.partners.findLast((bond) => bond.id === mate?.id)!;
        return `${name} ${goes} the square${company}. They have been a couple for ${span(day - from)}.`;
      }
      case 'work': {
        const where = this.place((to as { structure: number }).structure);
        const occupation = tradeOn(person, day);
        const trade = occupation ? TRADES[occupation] : 'works';
        return `${name} ${trade}, and ${goes} ${where}${company}.`;
      }
      case 'home': {
        // Those who were out together part behind one door, and some of them live elsewhere.
        const goesHome = (house ?? ABOARD) === home;
        const where = this.place(home);
        return `${name} ${goesHome ? `goes home to ${where}${company}.` : `goes to ${where}${company}.${lives}`}${
          ageOn(person, day) >= GROWN && tiesOf(this.state, id, day).length === 0
            ? ` ${person.female ? 'She' : 'He'} has no family here, and no friend.`
            : ''
        }`;
      }
    }
  }

  /** Those on the bench above the town. */
  sitters(ids: readonly number[]): string {
    const [one, other] = ids.map((id) => this.person(id)) as [Person, Person?];
    const name = `${one.name}, ${ageOn(one, this.day)},`;
    return other
      ? `${name} and ${this.relative(one, other)} look at their town.`
      : `${name} looks at the town.`;
  }

  stone(id: number): string {
    const person = this.person(id);
    const { day, cause } = person.end!;
    return `${person.name} died ${HOW_ONE_DIES[cause!]} in year ${yearOf(day)}, ${ageAt(person, day, 'aged')}.`;
  }

  structure(structure: Structure): string {
    const { day, state } = this;
    const name = structureName(structure);
    const change = structure.timeline.findLast((one) => one.day <= day);
    if (change?.ending) {
      const year = yearOf(change.day);
      switch (change.ending) {
        case 'taken apart':
          return `People took ${name} apart in year ${year} and kept its parts.`;
        case 'spent':
          return structure.kind === 'foundry'
            ? `${name} stands still. ${howItBegan(state, structure)}`
            : `${name} burned the last of its fuel in year ${year}.`;
        case 'struck':
          return `A meteorite destroyed ${name} in year ${year}.`;
        case 'burned': {
          const others = (state.log[structure.brokenBy ?? -1]?.structures.length ?? 1) - 1;
          return `Fire ran through ${name}${others > 0 ? ` and ${countOf(others, 'building')} next to it` : ''} in year ${year}. It burned out in minutes.`;
        }
        case 'fallen':
        case 'cut loose':
          return `${name} fell into ruin in year ${year}, ${span(change.day - structure.builtDay)} after it was built.`;
      }
    }
    const built = howItBegan(state, structure);
    // The crack is still to be seen, so whoever asks should learn where it comes from.
    const cracks = (cracksOf(state).get(structure.id) ?? []).filter((one) => one.day <= day);
    const last = cracks.at(-1);
    const cracked = !last
      ? ''
      : !last.isQuake
        ? ` A wall of it tore open in year ${yearOf(last.day)}.`
        : cracks.length === 1
          ? ` A quake cracked it in year ${yearOf(last.day)}.`
          : ` Quakes cracked it ${cracks.length} times, the last time in year ${yearOf(last.day)}.`;
    if (statusAt(structure, day) === 'broken') {
      const since = ago(day - change!.day);
      if (last?.day === change!.day)
        return `${name}. ${last.isQuake ? 'A quake cracked it' : 'A wall of it tore open'} ${since}.`;
      return `${name}. It broke ${since}.${cracked}`;
    }
    if (structure.kind !== 'house') return `${name}. ${built}${cracked}`;
    const residents = state.people.filter(
      (person) => isHere(person, day) && homeOn(person, day) === structure.id,
    ).length;
    const count = SMALL[residents] ?? `${residents} people`;
    return `${name}. ${built} ${count}${residents > 1 && residents < SMALL.length ? ' people' : ''} ${residents > 1 ? 'live' : 'lives'} here.${cracked}`;
  }
}

/** What the page adds about somebody whose window it shows while they are not behind it. */
export const awayWords = (homeward: boolean): string =>
  homeward ? 'On the way home now.' : 'Out just now.';

/** One or two sentences about what a visitor points at, or null if the record holds none. */
export function answerTo(state: ColonyState, asked: Asked, day: number): Reply | null {
  const words = new Words(state, day);
  switch (asked.kind) {
    case 'walker': {
      const { person, errand, homeward } = asked;
      return errand && { text: words.walker(person, errand, homeward), person };
    }
    case 'sitters':
      return { text: words.sitters(asked.people), person: asked.people[0]! };
    case 'stone':
      return { text: words.stone(asked.person), person: asked.person };
    case 'remain':
      return { text: state.log[asked.event]!.text, person: null };
    case 'structure':
      return { text: words.structure(state.structures[asked.structure]!), person: null };
  }
}
