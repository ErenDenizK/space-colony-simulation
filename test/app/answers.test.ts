import { describe, expect, it } from 'vitest';
import { answerTo, awayWords, wordOn } from '../../src/app/answers.ts';
import { structureName } from '../../src/core/colony/colony.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { stonesOf } from '../../src/core/colony/stones.ts';
import { DAYS_PER_YEAR, type ColonyEvent, type ColonyState } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { FOUNDING_REHEARSAL, SharedLife, withWorkUnderWay } from '../../src/core/shared.ts';
import { ErrandRecord } from '../../src/view/errands.ts';

const { state } = runColony(createExperiment(PRESETS[0]!, 2, {}, 45));
const stones = stonesOf(state);
const record = new ErrandRecord(state, stones);
const days = Array.from({ length: 89 }, (_, i) => 300 + i * 180);

describe('answers', () => {
  it('say whether whoever is not behind their window is on the way back', () => {
    expect(awayWords(false)).toBe('Out just now.');
    expect(awayWords(true)).toBe('On the way home now.');
  });

  it('say who somebody is and why they are outside, both ways', () => {
    const kinds = new Set<string>();
    for (const day of days)
      for (const clock of [0.33, 0.5, 0.78])
        for (const errand of record.on(day, clock).errands)
          for (const person of errand.people)
            for (const homeward of [true, false]) {
              kinds.add(errand.kind);
              const asked = { kind: 'walker', person, errand, homeward } as const;
              const { text, person: whom } = answerTo(state, asked, day)!;
              const { name, bornDay } = state.people[person]!;
              expect(whom).toBe(person);
              expect(text.startsWith(`${name}, `)).toBe(true);
              expect(text).not.toMatch(/undefined|null|NaN|-\d|\b0 (day|month|year)/);
              expect(text.endsWith('.')).toBe(true);
              if (!['repair', 'newborn'].includes(errand.kind))
                expect(text).toContain(`, ${Math.floor((day - bornDay) / DAYS_PER_YEAR)}, `);
              if (errand.kind.endsWith('stone')) {
                const dead = state.people[errand.about!]!;
                expect(text).toContain(`the stone of `);
                const since = day - dead.end!.day;
                const when =
                  since < 100 ? `${since} day` : `${Math.floor(since / DAYS_PER_YEAR)} year`;
                expect(text).toContain(`${dead.name.split(' ')[0]} died ${when}`);
              }
            }
    expect(kinds.size).toBeGreaterThan(8);
  });

  it('call the house at the end of a way home only of those who live there', () => {
    const day = 9000;
    const { homes } = record.on(day, 0.78);
    const [one, home] = [...homes].find(([, house]) => house >= 0)!;
    const [other, own] = [...homes].find(([, house]) => house >= 0 && house !== home)!;
    const errand = { kind: 'home', people: [one, other], home, to: { structure: home } } as const;
    const textOf = (person: number): string =>
      answerTo(state, { kind: 'walker', person, errand, homeward: true }, day)!.text;
    const nameOf = (house: number): string => structureName(state.structures[house]!);
    expect(textOf(one)).toContain(` goes home to ${nameOf(home)} with `);
    expect(textOf(other)).toContain(` goes to ${nameOf(home)} with `);
    const [name] = state.people[other]!.name.split(' ');
    expect(textOf(other)).toContain(`${name} lives in ${nameOf(own)}.`);
  });

  it('call family by the right word', () => {
    for (const person of state.people)
      for (const id of person.parents ?? []) {
        const parent = state.people[id]!;
        const day = person.bornDay;
        expect(wordOn(state, person, parent, day)).toBe(parent.female ? 'mother' : 'father');
        expect(wordOn(state, parent, person, day)).toBe(person.female ? 'daughter' : 'son');
      }
    const [couple] = state.people.flatMap(({ id, partners }) => partners.map((bond) => [id, bond]));
    const [id, bond] = couple as [number, { id: number; from: number }];
    const [one, other] = [state.people[id]!, state.people[bond.id]!];
    expect(wordOn(state, one, other, bond.from)).toBe('partner');
    expect(wordOn(state, one, other, bond.from - 1)).not.toBe('partner');
    const { a, b, from } = state.ties.friendships.at(-1)!;
    const [first, second] = [state.people[a]!, state.people[b]!];
    expect(wordOn(state, first, second, from)).not.toBe(null);
    expect(wordOn(state, first, second, from - 1)).not.toBe('friend');
  });

  it('tell of every stone, and of every building on any day', () => {
    for (const { person, day } of stones) {
      const { text } = answerTo(state, { kind: 'stone', person }, day)!;
      expect(text).toMatch(/ died .+ in year \d+, aged \d+\.$/);
    }
    for (const { id, builtDay, timeline } of state.structures)
      for (const day of [builtDay, builtDay + 700, ...timeline.map((change) => change.day)]) {
        if (day > state.clock.day) continue;
        const { text } = answerTo(state, { kind: 'structure', structure: id }, day)!;
        expect(text).not.toMatch(/undefined|null|NaN/);
        const { ending } = timeline.findLast((change) => change.day <= day) ?? {};
        if (ending) expect(text).toContain(`year ${Math.floor(timeline.at(-1)!.day / 365)}`);
      }
  });

  it('tell where the crack in a wall comes from, and not before the quake', () => {
    const house = state.structures.find(
      ({ kind, builtDay }) => kind === 'house' && builtDay < 400,
    )!;
    const event = {
      weight: 1 as const,
      text: '',
      people: [],
      structures: [house.id],
      causes: [],
    };
    const quake = state.log.length;
    const shaken = (...quakeDays: number[]): ColonyState => ({
      ...state,
      log: quakeDays.reduce<ColonyEvent[]>(
        (log, day) => [
          ...log,
          { ...event, id: log.length, day, kind: 'quake' },
          { ...event, id: log.length + 1, day, kind: 'failure', causes: [{ event: log.length }] },
        ],
        [...state.log],
      ),
    });
    const asked = { kind: 'structure', structure: house.id } as const;
    const textOf = (one: ColonyState, day: number): string => answerTo(one, asked, day)!.text;
    expect(shaken(400).log[quake]!.kind).toBe('quake');
    expect(textOf(shaken(400), 390)).toBe(textOf(state, 390));
    expect(textOf(shaken(400), 500)).toBe(`${textOf(state, 500)} A quake cracked it in year 1.`);
    expect(textOf(shaken(400, 800), 900)).toContain('cracked it 2 times, the last time in year 2.');
  });

  it('are silent about a figure that nobody is left to be', () => {
    const asked = { kind: 'walker', person: 0, errand: null, homeward: true } as const;
    expect(answerTo(state, asked, 400)).toBe(null);
  });

  it('say what people carry and build in a town that they found', () => {
    const life = new SharedLife(FOUNDING_REHEARSAL);
    const said = (day: number): string[] => {
      const town = structuredClone(withWorkUnderWay(life.on(day)));
      const { errands } = new ErrandRecord(town, stonesOf(town)).on(day, 0.5);
      return errands
        .filter(({ kind }) => kind === 'carry' || kind === 'build')
        .map((errand) => {
          const [person] = errand.people as [number];
          return answerTo(town, { kind: 'walker', person, errand, homeward: false }, day)!.text;
        });
    };
    const first = said(0).join(' ');
    expect(first).toContain('carries wall panels from the hold of the ship to the yard.');
    expect(first).toContain('carries supplies from the hold of the ship to the shelves.');
    expect(first).toContain('measures the ground for House 1');
    expect(said(40).join(' ')).toMatch(/builds House \d/);
  });
});
