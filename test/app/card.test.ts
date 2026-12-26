import { describe, expect, it } from 'vitest';
import { between, joined } from '../../src/app/edges/thing-line.ts';
import { cameOf } from '../../src/app/play/came-of.ts';
import { closeTo, inGroups, residentsOf } from '../../src/app/play/close-by.ts';
import { commandsFor } from '../../src/app/play/commands.ts';
import { pastOf } from '../../src/app/play/past-of.ts';
import { cardOf, nameOf, type Thing } from '../../src/app/play/things.ts';
import { DEED_TOOLS, ordersAt, toolFor } from '../../src/app/play/tools.ts';
import { isHere } from '../../src/app/known.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { questionsAt, type Question } from '../../src/core/colony/questions.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { statusAt } from '../../src/view/windows.ts';

const experiment = createExperiment(findPreset('mars'), 3, {}, 40);
const { state, facts } = runColony(experiment);
const day = 26 * DAYS_PER_YEAR;
const here = state.people.filter((person) => isHere(person, day));
const dead = state.people.filter(({ end }) => end?.kind === 'died' && end.day <= day);
const standing = state.structures.filter(({ builtDay }) => builtDay <= day);

describe('the way from card to card', () => {
  it('leads from a house to everybody who lives there, and from them back home', () => {
    const houses = standing.filter(({ kind }) => kind === 'house');
    let count = 0;
    for (const { id } of houses)
      for (const { thing } of residentsOf(state, id, day)) {
        count += 1;
        if (thing.kind !== 'person') throw new Error('Somebody who lives here has a stone.');
        const [home] = closeTo(state, state.people[thing.person]!, day);
        expect(home!.thing).toEqual({ kind: 'structure', structure: id });
      }
    expect(count).toBeGreaterThan(100);
  });

  it('leads from the dead to their family, and names nobody twice', () => {
    const parent = dead.find(({ children }) =>
      children.some((id) => here.includes(state.people[id]!)),
    )!;
    const near = closeTo(state, parent, day);
    expect(near.some(({ word, isGone }) => /son|daughter/.test(word) && !isGone)).toBe(true);
    for (const person of [...here, ...dead]) {
      const things = closeTo(state, person, day).map(({ thing }) => JSON.stringify(thing));
      expect(new Set(things).size).toBe(things.length);
    }
  });

  it('knows nobody who is not born yet', () => {
    for (const person of here)
      for (const { thing } of closeTo(state, person, day))
        if (thing.kind === 'person')
          expect(state.people[thing.person]!.arrivedDay).toBeLessThanOrEqual(day);
  });

  it('says a word once for all whom it fits', () => {
    const one = (word: string, name: string) =>
      ({ word, name }) as Parameters<typeof inGroups>[0][number];
    const words = (...near: ReturnType<typeof one>[]): string[] =>
      inGroups(near).map(({ word }) => word);
    expect(words(one('home', 'House 3'), one('son', 'Lars'), one('friend', 'Vera'))).toEqual([
      'home',
      'son',
      'friend',
    ]);
    expect(words(one('son', 'Lars'), one('son', 'Pavel'))).toEqual(['sons']);
    expect(words(one('son', 'Lars'), one('daughter', 'Mei'))).toEqual(['children']);
    expect(words(one('', 'Lars'), one('', 'Mei'))).toEqual(['']);
  });
});

describe('two people with one first name', () => {
  it('get a letter more in the same list', () => {
    for (const person of here) {
      const names = closeTo(state, person, day).map(({ name }) => name);
      const firsts = names.map((name) => name.replace(/ \w\.$/, ''));
      names.forEach((name, i) => {
        const isShared = firsts.filter((one) => one === firsts[i]).length > 1;
        expect(name.endsWith('.')).toBe(isShared);
      });
    }
  });
});

describe('the line of the past', () => {
  it('leaves no crumb between two gaps or at an end', () => {
    const ends: [number, number] = [0, 100];
    const gaps = joined(
      [
        [40, 40],
        [2, 10],
        [45, 50],
        [97, 98],
      ],
      ends,
    );
    expect(gaps).toEqual([
      [0, 10],
      [38, 50],
      [95.5, 100],
    ]);
    expect(between(gaps, ends)).toEqual([
      [10, 38],
      [50, 95.5],
    ]);
    expect(between([], ends)).toEqual([ends]);
  });
});

describe('what came of a deed', () => {
  /** Does something on the shown day, and lives through the years after it. */
  function after(kind: string): { question: Question; came: (days: number) => string } {
    const question = questionsAt(state, experiment, day).findLast(
      (one) => one.intervention.kind === kind && one.day >= day - 20,
    )!;
    const interventions = [...experiment.interventions, question.intervention];
    const { state: then } = runColony({ ...experiment, interventions });
    return { question, came: (days) => cameOf(then, question, question.intervention.day + days) };
  }

  it('is first what the record says, and later what it has led to', () => {
    const { came } = after('burn-stores');
    expect(came(0)).toMatch(/^\d+ tonnes of parts are gone\.$/);
    const later = Array.from({ length: 100 }, (_, i) => came(i * 10));
    expect(later.some((text) => /^Now \d+ machines? waits? for parts\.$/.test(text))).toBe(true);
  });

  it('is nothing before the deed, and never repeats it', () => {
    const { came } = after('send-home');
    expect(came(-1)).toBe('');
    expect(came(0)).toMatch(/^\d+ stay\.$/);
  });
});

describe('the hint of a key', () => {
  it('goes on after "Hold to" where the key has to be held', () => {
    for (const { effect, isHeavy } of DEED_TOOLS)
      expect(effect).toMatch(isHeavy ? /^[a-z].*[^.]$/ : /^[A-Z].*\.$/);
  });
});

describe('the small past of a thing', () => {
  it('has a gap for every breakdown up to the shown day', () => {
    for (const { id, timeline } of standing) {
      const breaks = timeline.filter((one) => one.status === 'broken' && one.day <= day);
      const past = pastOf(state, { kind: 'structure', structure: id }, day);
      expect(past.marks.filter(({ kind }) => kind === 'loss')).toHaveLength(breaks.length);
    }
  });

  it('tells nothing that has not happened yet', () => {
    const things = [
      ...standing.map(({ id }) => ({ kind: 'structure', structure: id }) as const),
      ...here.map(({ id }) => ({ kind: 'person', person: id }) as const),
      ...dead.map(({ id }) => ({ kind: 'stone', person: id }) as const),
      { kind: 'sky' } as const,
    ];
    for (const thing of things) {
      const { from, until, marks } = pastOf(state, thing, day);
      expect(until).toBeLessThanOrEqual(day);
      for (const mark of marks) {
        expect(mark.day).toBeGreaterThanOrEqual(from);
        expect(mark.until ?? mark.day).toBeLessThanOrEqual(until);
      }
    }
  });
});

describe('the words of a card', () => {
  it('never repeat the name that stands over them', () => {
    for (const { id } of standing) {
      const card = cardOf({ kind: 'structure', structure: id }, state, facts, day)!;
      expect(card.text).not.toContain(card.title);
    }
    for (const { id } of dead) {
      const card = cardOf({ kind: 'stone', person: id }, state, facts, day)!;
      expect(card.text).toMatch(/^Died [^.]+\./);
      expect(card.text.match(/\bdied in\b/)).toBeNull();
    }
  });

  it('say why something stands still', () => {
    const broken = standing.filter((one) => statusAt(one, day) === 'broken');
    for (const { id } of broken) {
      const card = cardOf({ kind: 'structure', structure: id }, state, facts, day)!;
      expect(card.isTrouble).toBe(true);
      expect(card.text).toMatch(/It waits for parts\.|Somebody is mending it\./);
    }
  });

  it('are nothing for a thing that is not there yet', () => {
    const later = state.structures.find(({ builtDay }) => builtDay > day)!;
    expect(nameOf({ kind: 'structure', structure: later.id }, state, day)).toBeNull();
    expect(nameOf({ kind: 'stone', person: here[0]!.id }, state, day)).toBeNull();
  });
});

describe('the commands at a thing', () => {
  const commandsAt = (thing: Thing) => commandsFor(thing, state, experiment, day);
  const idOf = (kind: string): number =>
    standing.find((one) => one.kind === kind && statusAt(one, day) === 'working')!.id;

  it('are blows for a house, and more for a machine', () => {
    const wordsAt = (structure: number): string[] =>
      commandsAt({ kind: 'structure', structure }).map(({ words }) => words);
    expect(wordsAt(idOf('house'))).toEqual(['Tear open', 'Strike']);
    expect(wordsAt(idOf('workshop'))).toEqual(expect.arrayContaining(['Break', 'Renew']));
  });

  it('never tell somebody what to do', () => {
    const { id } = state.people.find((person) => isHere(person, day))!;
    expect(commandsAt({ kind: 'person', person: id })).toEqual([]);
  });

  it('ask to be held only for what nobody can make good', () => {
    const all = [
      ...commandsAt({ kind: 'structure', structure: idOf('workshop') }),
      ...commandsAt({ kind: 'sky' }),
    ];
    const heavy = all.filter(({ isHeavy }) => isHeavy).map(({ words }) => words);
    expect(heavy).toEqual(['Tear open', 'Strike', 'End ships']);
  });

  it('all have a tool with a name of its own', () => {
    for (const at of ['sky', 'star', 'ground', 'people', 'pad', idOf('workshop')] as const)
      for (const order of ordersAt(at, state, experiment, day))
        expect(toolFor(order), order.order).toBeDefined();
  });
});
