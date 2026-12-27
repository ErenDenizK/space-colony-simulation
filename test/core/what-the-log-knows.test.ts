import { describe, expect, it } from 'vitest';
import { eventsOf } from '../../src/core/colony/colony.ts';
import { townsCount } from '../../src/core/colony/counted.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { questionAbout, readQuestion, writeQuestion } from '../../src/core/colony/questions.ts';
import type { ColonyEvent, ColonyState } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';

const states = PRESETS.flatMap((planet) =>
  [1, 2].map((luck) => runColony(createExperiment(planet, luck, {}, 100)).state),
);
const facts = ({ causes }: ColonyEvent): string[] =>
  causes.flatMap((cause) => ('fact' in cause ? [cause.fact] : []));

describe('a town that has seen a blow', () => {
  it('counts only what it has seen', () => {
    const say = (before: number[], today: number): unknown => townsCount('storm', before, today);
    expect(say([], 100)).toEqual({ fact: 'It is the first storm since the landing.' });
    expect(say([100], 110)).toEqual({ fact: 'It is the second storm in 10 days.' });
    expect(say([100, 200], 300)).toEqual({ fact: 'It is the third storm in a year.' });
    expect(say([100, 200], 2300)).toEqual({ fact: 'It is the third storm in 6 years.' });
    expect(say([100], 5575)).toEqual({ fact: 'The last storm came 15 years ago.' });
    const many = Array.from({ length: 21 }, (_, i) => i * 10);
    expect(say(many.slice(0, 11), 110)).toEqual({ fact: 'It is the 12th storm in a year.' });
    expect(say(many, 210)).toEqual({ fact: 'It is the 22nd storm in a year.' });
  });

  it('knows no rate, and least of all on the first day', () => {
    let blows = 0;
    for (const state of states)
      for (const kind of ['storm', 'quake', 'flare', 'climate'] as const) {
        const events = eventsOf(state, kind);
        for (const event of events)
          for (const words of [event.text, ...facts(event)])
            expect(words).not.toMatch(/times a year|once (a|in)|every \d|decade/);
        const [first] = events;
        if (!first) continue;
        expect(facts(first).join(' ')).not.toMatch(/\d/);
        blows += events.length;
      }
    expect(blows).toBeGreaterThan(200);
  });
});

describe('the first line about a storm', () => {
  it('calls it great for its strength, and never for a length that nobody knows', () => {
    let great = 0;
    let longAndWeak = 0;
    for (const { environment, log } of states)
      for (const { event, startDay, endDay, strength } of environment.storms) {
        const { text, weight } = log[event]!;
        if (text.includes('great')) {
          expect(strength).toBeGreaterThan(1.4);
          great += 1;
        } else if (endDay - startDay > 110) {
          expect(weight).toBeLessThan(2);
          longAndWeak += 1;
        }
      }
    expect(great).toBeGreaterThan(3);
    expect(longAndWeak).toBeGreaterThan(5);
  });

  it('leaves its length to the last one', () => {
    const ends = states.flatMap(({ log }) => log.filter(({ kind }) => kind === 'storm-ended'));
    expect(ends.length).toBeGreaterThan(50);
    for (const { text } of ends) expect(text).toMatch(/^The storm is over after \d+ (days|months)/);
  });
});

describe('a disease in the beds', () => {
  const linesOf = (state: ColonyState, source: number): ColonyEvent[] => {
    const { past } = state.farm;
    const mine = past.filter((stretch) => stretch.source === source);
    const end = mine.at(-1)!.endDay;
    const last = state.log.find(
      ({ kind, day, text }) => kind === 'blight' && day >= end && text.includes('beds are healthy'),
    );
    return [...mine.map(({ event }) => state.log[event]!), ...(last ? [last] : [])];
  };

  it('is no more than a disease on its first day, and says what it took when that is known', () => {
    const loss = /nearly all|most|half|a third/;
    let seen = 0;
    for (const state of states)
      for (const source of new Set(state.farm.past.map((stretch) => stretch.source))) {
        const [first, ...later] = linesOf(state, source);
        expect(first!.weight).toBe(1);
        expect(first!.text).not.toMatch(loss);
        expect(facts(first!).join(' ')).not.toContain('every bed drinks');
        for (const { text } of later) expect(text).toMatch(loss);
        seen += 1;
      }
    expect(seen).toBeGreaterThan(10);
  });

  it('is said to be worse than the last time only when that harvest is in', () => {
    const inWords = (share: number): string =>
      share > 0.8 ? 'nearly all' : share > 0.6 ? 'most' : share > 0.4 ? 'half' : 'a third';
    let great = 0;
    for (const state of states)
      for (const source of new Set(state.farm.past.map((stretch) => stretch.source))) {
        const stretches = state.farm.past.filter((stretch) => stretch.source === source);
        const lines = linesOf(state, source);
        // Each line tells of the harvest before it, and none of the one that has just been sown.
        lines.slice(1).forEach(({ day, text, weight }, i) => {
          const { startDay, share } = stretches[i]!;
          expect(day).toBeGreaterThan(startDay);
          expect(text).toContain(`took ${inWords(share)}`);
          const isWorse = i > 0 && share > stretches[i - 1]!.share;
          expect(text.includes('more than the last time')).toBe(isWorse);
          expect(weight === 3).toBe(isWorse);
        });
        if (stretches.length > 1) great += 1;
        for (const { text } of lines) expect(text).not.toMatch(/worse|next sowing|will/);
      }
    expect(great).toBeGreaterThan(1);
  });

  it('is asked about on its first day, whichever of its lines somebody opens', () => {
    let asked = 0;
    for (const state of states)
      for (const source of new Set(state.farm.past.map((stretch) => stretch.source))) {
        const lines = linesOf(state, source).filter(({ weight }) => weight > 0);
        for (const line of lines) {
          const question = questionAbout(state, line);
          if (!question) continue;
          expect(question.intervention.day).toBe(state.log[source]!.day);
          expect(readQuestion(state, writeQuestion(question))).toEqual(question);
          asked += 1;
        }
      }
    expect(asked).toBeGreaterThan(10);
  });
});
