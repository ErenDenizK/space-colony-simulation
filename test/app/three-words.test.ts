import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { onlyNote } from '../../src/app/account.ts';
import { whileAway } from '../../src/app/edges/while-away.ts';
import { newsOfThree, plainWords, threeSince } from '../../src/app/three-words.ts';
import type { Moment } from '../../src/app/visit-words.ts';
import { runColonyUntil } from '../../src/core/colony/engine.ts';
import type { ColonyState } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { buttonsIn, press, standIn } from './stand-in.ts';

beforeAll(() => void vi.stubGlobal('document', standIn()));
afterAll(() => void vi.unstubAllGlobals());

interface Reading {
  readonly state: ColonyState;
  readonly from: number | null;
  readonly text: string;
  readonly people: readonly number[];
}

/** Three visits each to towns on known and drawn worlds, half of them built by their people. */
const readings: Reading[] = Array.from({ length: 12 }, (_, i) => i).flatMap((i) => {
  const planet = i % 2 === 0 ? PRESETS[(i / 2) % PRESETS.length]! : generatePlanet(60 + i);
  const founding = i % 4 < 2 ? ('gradual' as const) : ('finished' as const);
  const experiment = { ...createExperiment(planet, 40 + i, {}, 100), founding };
  const days = [
    [170, 500, 1180],
    [2520, 2860, 3530],
  ][i % 2]!;
  return days.flatMap((day, visit) => {
    const { state } = runColonyUntil(experiment, day);
    if (state.outcome) return [];
    const from = days[visit - 1] ?? null;
    const news = newsOfThree(state, from);
    return [{ state, from, text: plainWords(news).join('\n'), people: news.people }];
  });
});

describe('the news of three people', () => {
  it('names all three, and only people who live there as being there', () => {
    expect(readings.length).toBeGreaterThan(25);
    for (const { state, text, people } of readings) {
      expect(people).toHaveLength(3);
      for (const id of people) {
        expect(state.people[id]!.end).toBeNull();
        expect(text).toContain(state.people[id]!.name);
      }
    }
  });

  it('is whole sentences, and few enough to read', () => {
    for (const { text } of readings) {
      expect(text).not.toMatch(/undefined|NaN|null| {2}|,,|\.\.|,\.| \.| ,/);
      for (const sign of ['\u0001', '\u0002', '\u0003']) expect(text).not.toContain(sign);
      expect(text.split(/\s+/).length).toBeLessThan(140);
      for (const sentence of text.split(/(?<=\.)\s/)) expect(sentence).toMatch(/^[A-Z0-9].*\.$/);
    }
  });

  it('says no sentence twice', () => {
    for (const { text } of readings) {
      const sentences = text.split(/(?<=\.)\s/);
      expect(new Set(sentences).size, text).toBe(sentences.length);
    }
  });

  it('only reads, and says the same whenever it is asked', () => {
    for (const { state, from, text } of readings.slice(0, 8)) {
      const before = JSON.stringify(state);
      expect(plainWords(newsOfThree(state, from)).join('\n')).toBe(text);
      expect(JSON.stringify(state)).toBe(before);
    }
  });

  it('says that somebody leads only of the one who does', () => {
    let told = 0;
    for (const { state, text } of readings)
      for (const { name, id } of state.people) {
        if (!text.includes(`${name}, who leads the council,`)) continue;
        expect(state.society.council.leader).toBe(id);
        told += 1;
      }
    expect(told).toBeGreaterThan(10);
  });

  it('is silent once a town has come to its end', () => {
    const { state } = readings[0]!;
    const outcome = { kind: 'died-out' as const, day: state.clock.day, event: 0 };
    expect(threeSince({ ...state, outcome }, null)).toBeNull();
    expect(threeSince(state, null)?.people).toHaveLength(3);
  });
});

describe('the three people in the account', () => {
  it('can be met by their names, today', () => {
    const { state, from, people } = readings[1]!;
    const news = newsOfThree(state, from);
    const gone: Moment[] = [];
    const ways = { goTo: (moment: Moment) => gone.push(moment), recall: null, close: () => {} };
    const node = whileAway(onlyNote(null), ways, news);
    const names = buttonsIn(node).slice(0, -1);
    expect(names.length).toBeGreaterThanOrEqual(3);
    for (const name of names) press(node, name);
    expect(new Set(gone.map(({ person }) => person))).toEqual(new Set(people));
    for (const { day, event } of gone) expect([day, event]).toEqual([state.clock.day, null]);
  });
});
