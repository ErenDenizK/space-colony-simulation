import { describe, expect, it } from 'vitest';
import type { ColonyState, Person } from '../../src/core/colony/types.ts';
import { landingMillis, millisOfDay, rehearsalOf, SharedLife } from '../../src/core/shared.ts';
import {
  greet,
  greetBeforeLanding,
  inThePast,
  whoToVisit,
  type Arrival,
  type Greeting,
  type Visit,
} from '../../src/app/visit-words.ts';

const plan = rehearsalOf({ world: 'maren', crew: 80, cargoTonnes: 900 });
const { begins } = plan;
/** The day of the first visit, and how many real days later somebody comes back. */
const FIRST = 304;
const GAPS = [0, 1, 7, 60, 400];
const life = new SharedLife(plan);
const states = new Map(
  GAPS.map((gap) => [gap, structuredClone(life.on(FIRST + gap * 30).state)] as const),
);
const afterWeek = (): ColonyState => structuredClone(states.get(7)!);
const WEEK_LATER = FIRST + 210;

function visit(state: ColonyState, day: number, before: Partial<Visit> | null): Greeting {
  const arrival: Arrival = {
    state,
    world: 'the giant’s moon',
    begins,
    now: millisOfDay(begins, day),
    before: before && { begins, day: FIRST, person: null, ...before },
  };
  return greet(arrival);
}

/** Somebody with a home, who lived there on the day of the first visit and still does. */
function neighbor(state: ColonyState): Person {
  return state.people.find(
    (one) => one.end === null && one.homes.length === 1 && one.homes[0]!.day < FIRST,
  )!;
}

function nobodyElse(state: ColonyState): void {
  state.log = [];
  state.people = state.people.filter(({ bornDay, end }) => bornDay <= FIRST && !end);
  state.people.forEach((person, id) => Object.assign(person, { id, children: [], partners: [] }));
}

describe('the words for a returning visitor', () => {
  it('says how long it has been, here and there', () => {
    const opening = (gap: number): string =>
      visit(states.get(gap)!, FIRST + gap * 30, { person: null }).opening;
    expect(opening(0)).toBe('You were here today. Nothing has changed but the light.');
    expect(opening(1)).toBe('You were here yesterday. A month has passed there.');
    expect(opening(7)).toBe('You were here seven days ago. Seven months have passed there.');
    expect(opening(60)).toBe('You were here two months ago. Five years have passed there.');
    expect(opening(400)).toBe('You were here 13 months ago. 33 years have passed there.');
  });

  it('says at most four things and names nobody twice', () => {
    for (const gap of GAPS.slice(1)) {
      const state = states.get(gap)!;
      const known = state.people.filter(
        ({ arrivedDay, homes }) => arrivedDay < FIRST && homes.length > 0,
      );
      for (const person of known.slice(0, 40)) {
        const { lines } = visit(state, FIRST + gap * 30, { person: person.id });
        expect(lines.length).toBeGreaterThan(0);
        expect(lines.length).toBeLessThanOrEqual(4);
        expect(lines[0]).toContain(person.name);
        for (const { name } of state.people)
          expect(lines.join(' ').split(name).length, name).toBeLessThanOrEqual(2);
        expect(lines.join(' ')).not.toMatch(/undefined|NaN|null/);
      }
    }
  });

  it('tells first what became of the person behind the window', () => {
    const state = afterWeek();
    nobodyElse(state);
    const [ada, akin, mei] = state.people as [Person, Person, Person];
    const say = (): string => visit(state, WEEK_LATER, { person: ada.id }).lines[0]!;
    const known = `${ada.name}, whose window you looked into,`;
    Object.assign(ada, { bornDay: -40 * 365 - 100, homes: [{ house: 3, day: 0 }], female: true });
    akin.homes = [{ house: 3, day: 0 }];
    mei.homes = [{ house: 4, day: 0 }];
    for (const other of state.people.slice(3)) other.homes = [{ house: 5, day: 0 }];
    expect(say()).toBe(`${ada.name} is still there. She is 41.`);

    ada.homes.push({ house: 4, day: 400 });
    expect(say()).toBe(`${known} has moved to another house.`);
    ada.homes.pop();

    ada.partners = [{ id: akin.id, from: 400, until: null, end: null }];
    expect(say()).toBe(`${known} and ${akin.name} are a couple now.`);

    Object.assign(mei, { bornDay: 420, bornHere: true, arrivedDay: 420, female: true });
    ada.children = [mei.id];
    expect(say()).toBe(`${known} has a daughter now, ${mei.name.split(' ')[0]}.`);

    ada.end = { day: 450, kind: 'died', cause: 'old age', event: 0 } as Person['end'];
    expect(say()).toBe(`${known} died. She was 41. ${akin.name} still lives there.`);
    expect(whoToVisit(state, { begins, day: FIRST, person: ada.id }, WEEK_LATER)).toBe(akin.id);
    akin.homes = [{ house: 5, day: 0 }];
    expect(say()).toMatch(/Nobody lives there now\.$/);
    expect(whoToVisit(state, { begins, day: FIRST, person: ada.id }, WEEK_LATER)).toBeNull();
  });

  it('tells of everybody of their own whom somebody has lost, in one breath', () => {
    const state = afterWeek();
    nobodyElse(state);
    const [ada, akin, ...others] = state.people as [Person, Person, ...Person[]];
    Object.assign(ada, { bornDay: -40 * 365, female: true, homes: [{ house: 3, day: 0 }] });
    const children = others.slice(0, 4);
    const first = ({ name }: Person): string => name.split(' ')[0]!;
    const gone = (one: Person, day: number, cause: string): void =>
      void (one.end = { day, kind: 'died', cause, event: 0 } as Person['end']);
    const parentOf = (parents: Person[], child: Person): void => {
      Object.assign(child, { parents: parents.map(({ id }) => id), female: false });
    };
    ada.children = children.map(({ id }) => id);
    for (const child of children) parentOf([ada, akin], child);
    const say = (): string[] => visit(state, WEEK_LATER, { person: ada.id }).lines;
    const known = `${ada.name}, whose window you looked into,`;

    gone(children[0]!, 400, 'illness');
    expect(say()[0]).toBe(`${known} has lost her son ${first(children[0]!)}.`);

    for (const child of children.slice(1)) gone(child, 420, 'hunger');
    const [one, two, three, four] = children.map(first);
    expect(say()[0]).toBe(
      `${known} has lost four children, ${one}, ${two}, ${three}, and ${four}.`,
    );
    // None of them is one of the strangers who died.
    expect(say().slice(1).join(' ')).not.toMatch(/died/);

    for (const child of children.slice(1)) child.end = null;
    ada.partners = [{ id: akin.id, from: 0, until: 410, end: 'died' }];
    gone(akin, 410, 'illness');
    expect(say()[0]).toBe(
      `${known} has lost ${first(akin)}, who died of illness, and their son ${one}.`,
    );
    parentOf([ada], children[0]!);
    expect(say()[0]).toMatch(new RegExp(`, and her son ${one}\\.$`));

    // A new love or an illness takes nothing from it.
    const next = others[4]!;
    ada.partners.push({ id: next.id, from: 480, until: null, end: null });
    expect(say()[0]).toMatch(new RegExp(` She and ${next.name} are a couple now\\.$`));
    state.log = [
      { id: 0, day: 500, kind: 'illness', weight: 1, text: '', causes: [], people: [ada.id] },
    ] as unknown as ColonyState['log'];
    expect(say()[0]).toMatch(/ has lost .+\. She is seriously ill\.$/);
  });

  it('calls a time quiet only if nothing was finished and nobody grew up', () => {
    const state = afterWeek();
    nobodyElse(state);
    const person = neighbor(state);
    const say = (): string[] => visit(state, WEEK_LATER, { person: person.id }).lines;
    const built = state.structures.filter(({ builtDay }) => builtDay > FIRST);
    expect(built.length).toBeGreaterThan(0);
    expect(say()).toHaveLength(2);
    expect(say()[1]).toMatch(/^They have finished .+\.$/);

    for (const structure of built) Object.assign(structure, { builtDay: 0 });
    const others = state.people.filter((one) => one !== person);
    for (const one of state.people) one.bornDay = Math.min(one.bornDay, -20 * 365);
    expect(say()[1]).toBe('It was a quiet time.');

    const [child, sister] = others as [Person, Person];
    for (const one of [child, sister]) one.trades = [{ occupation: 'grower', day: 400 }];
    child.bornDay = 400 - 16 * 365;
    expect(say()[1]).toBe(`${child.name} is grown up now, and works as a grower.`);
    sister.bornDay = child.bornDay;
    expect(say()[1]).toMatch(/^\S+ and \S+ are grown up now, and work\.$/);
  });

  it('says that nobody lives there any more, and nothing else', () => {
    const state = afterWeek();
    state.outcome = { day: 480, kind: 'died-out', event: 0 } as ColonyState['outcome'];
    for (const person of state.people) person.end ??= { day: 480, kind: 'died' } as Person['end'];
    const there = visit(state, WEEK_LATER, { person: 1 });
    expect(there.opening).toMatch(/^You were here seven days ago\. \S+ people lived here then\.$/);
    expect(there.lines).toHaveLength(1);
    expect(there.lines[0]).toMatch(/^Nobody lives here now\. The last of them died on /);
    // Whoever comes back once more hears it again, but not how many lived there before.
    const again = visit(state, WEEK_LATER + 60, { day: WEEK_LATER });
    expect(again.opening).toBe('You were here two days ago.');
    expect(again.lines).toEqual(there.lines);
    expect(visit(state, WEEK_LATER, null).lines).toEqual(there.lines);
  });

  it('greets a stranger without news, and whoever comes too early with the date', () => {
    const { opening, lines } = visit(states.get(7)!, WEEK_LATER, null);
    expect(opening).toMatch(
      /^People landed on the giant’s moon on June \d, 2026\. For them, that was a year ago\.$/,
    );
    expect(lines).toEqual([
      'One day for us is a month for them. Nobody can change what happens here.',
    ]);
    expect(greetBeforeLanding('the giant’s moon', begins).opening).toMatch(
      /^A ship is on its way to the giant’s moon\. It lands on June \d, 2026\.$/,
    );
    expect(landingMillis(begins)).toBeLessThan(millisOfDay(begins, 1));
  });

  it('takes no news from another colony or from a clock that was ahead', () => {
    const stranger = visit(states.get(7)!, WEEK_LATER, null);
    expect(visit(states.get(7)!, WEEK_LATER, { begins: '2027-03-20' })).toEqual(stranger);
    expect(visit(states.get(7)!, WEEK_LATER, { day: WEEK_LATER + 1 })).toEqual(stranger);
  });

  it('turns the sentences of the log into the past', () => {
    for (const [now, then] of [
      ['The ground shakes, and 2 buildings crack.', 'The ground shook, and two buildings cracked.'],
      [
        'The mildew is back and takes half of the crops.',
        'The mildew came back and took half of the crops.',
      ],
      [
        'The mildew took a third of the crops, and the new beds sicken as well.',
        'The mildew took a third of the crops, and the new beds sickened as well.',
      ],
      [
        'The mildew took half of the crops. New beds are sown, and it is still among them.',
        'The mildew took half of the crops. New beds were sown, and it was still among them.',
      ],
      [
        'Mei Sato with her son Luca Sato move from the ship into House 1. Ada Kaya moves in with them.',
        'Mei Sato with her son Luca Sato moved from the ship into House 1. Ada Kaya moved in with them.',
      ],
      ['5 people die of hunger.', 'Five people died of hunger.'],
      ['A great storm rises and hides the sky.', 'A great storm rose and hid the sky.'],
      [
        'The colony votes to go home. Everybody will leave on the next ship.',
        'The colony voted to go home. Everybody will leave on the next ship.',
      ],
      ['Ada Kaya is elected to lead Lantern.', 'Ada Kaya leads the council now.'],
      ['The program ends. No more ships will come.', 'The program ended. No more ships will come.'],
    ] as const)
      expect(inThePast(now)).toBe(then);
  });
});
