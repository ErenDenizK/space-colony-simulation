/** Causes that are tried and not only told: one event is taken out, and the town lives again. */

import { describe, expect, it } from 'vitest';
import {
  sayCause,
  sayFindings,
  sayPhase,
  whatHoldingOnMeans,
} from '../../src/core/colony/cause-words.ts';
import {
  costOf,
  judge,
  whatDecided,
  type Findings,
  type TriedCause,
  type TriedLanding,
} from '../../src/core/colony/causes.ts';
import { runColony, runColonyUntil } from '../../src/core/colony/engine.ts';
import { EVENT_TYPES } from '../../src/core/colony/events.ts';
import type { Life } from '../../src/core/colony/second-lives.ts';
import type { ColonyEvent, EventKind } from '../../src/core/colony/types.ts';
import { undoingOf } from '../../src/core/colony/undo.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { RandomStream } from '../../src/core/random.ts';

const PAIRS = 20;

describe('taking an event out of the past', () => {
  const towns = [
    createExperiment(findPreset('mars'), 2, {}, 25),
    createExperiment(findPreset('venus'), 2, {}, 15),
    createExperiment(generatePlanet(9), 1, {}, 40),
  ].map((experiment) => ({ experiment, state: runColony(experiment).state }));

  /** The first event of a kind that can be taken out, in any of the towns. */
  function find(kind: EventKind) {
    for (const { experiment, state } of towns)
      for (const event of state.log) {
        const undoing = event.kind === kind ? undoingOf(state, event) : null;
        if (undoing && undoing.event === event.id) return { experiment, state, event, undoing };
      }
    throw new Error(`No ${kind} that can be taken out in any of these towns.`);
  }

  it.each([
    'storm',
    'blight',
    'outbreak',
    'failure',
    'death',
    'election',
    'support-changed',
  ] as const)('makes one %s not happen, and leaves everything before it as it was', (kind) => {
    const { experiment, state, event, undoing } = find(kind);
    const interventions = [undoing.intervention];
    const { log } = runColonyUntil({ ...experiment, interventions }, undoing.until).state;
    const before = ({ day }: ColonyEvent): boolean => day <= undoing.day;
    expect(log.filter(before)).toEqual(state.log.filter(before));
    expect(log.some(({ day, text }) => day === event.day && text === event.text)).toBe(false);
  });

  it('leaves alone what only follows from something else', () => {
    const { state } = towns[0]!;
    for (const event of state.log)
      if (['landing', 'birth', 'built', 'repaired', 'end'].includes(event.kind))
        expect(undoingOf(state, event)).toBeNull();
  });

  it('has a case for every kind of event, and refuses one that nobody has thought of', () => {
    const { state } = towns[0]!;
    const [some] = state.log;
    // If this fails, a new kind of event has no case in `undoingOf()` in src/core/colony/undo.ts.
    for (const kind of Object.keys(EVENT_TYPES) as EventKind[])
      expect(() => undoingOf(state, { ...some!, kind }), kind).not.toThrow('has no case');
    const unknown = { ...some!, kind: 'meteor of cheese' } as unknown as ColonyEvent;
    expect(() => undoingOf(state, unknown)).toThrow(
      'undoingOf() has no case for events of the kind "meteor of cheese"',
    );
  });

  it('puts a question beside everything that can be taken out', () => {
    for (const { state } of towns)
      for (const event of state.log) {
        const undoing = undoingOf(state, event);
        if (!undoing) continue;
        expect(undoing.question).toMatch(/^(Did|Would|Was) .+\?$/);
        expect(undoing.label).toMatch(/^With(out)? [^.]+$/);
      }
  });
});

describe('the measure of doubt', () => {
  it('agrees with Agresti and Min on a pair of outcomes', () => {
    // Half a pair is added to each of the four outcomes: 11.5 and 0.5 of 22.
    const { cost, least, most } = costOf({ of: 20, saved: 11, spoiled: 0 });
    expect(cost).toBeCloseTo(0.55);
    expect((least + most) / 2).toBeCloseTo(0.5);
    expect((most - least) / 2).toBeCloseTo((1.96 * Math.sqrt(12 - 11 * 0.5)) / 22);
  });

  it('says nothing from a few lives', () => {
    expect(judge({ of: 5, saved: 5, spoiled: 0 })).toBe('open');
    expect(judge({ of: 8, saved: 3, spoiled: 1 })).toBe('open');
  });

  it('tells a clear cause from none', () => {
    expect(judge({ of: PAIRS, saved: 19, spoiled: 0 })).toBe('decided');
    expect(judge({ of: PAIRS, saved: 0, spoiled: 0 })).toBe('nothing');
    expect(judge({ of: 100, saved: 18, spoiled: 3 })).toBe('part');
  });

  it('hardly ever blames what did nothing, although it looks after every pair', () => {
    let blamed = 0;
    for (let town = 0; town < 400; town += 1) {
      const random = new RandomStream(town, 'doubt');
      const pairs = { of: 0, saved: 0, spoiled: 0 };
      while (judge(pairs) === 'open' && pairs.of < 100) {
        const [was, now] = [random.chance(0.5), random.chance(0.5)];
        pairs.of += 1;
        if (now && !was) pairs.saved += 1;
        if (was && !now) pairs.spoiled += 1;
      }
      if (judge(pairs) === 'decided') blamed += 1;
    }
    expect(blamed / 400).toBeLessThan(0.04);
  });
});

describe('the answer in words', () => {
  const town = { name: 'Kestrel', day: 5110 };
  /** Twenty lives, of which some hold on, and the others starve in year 9. */
  const lives = (livedOn: number, of = 20): Life[] =>
    Array.from({ length: of }, (_, i) =>
      i < livedOn
        ? { livesOn: true, day: 8760, end: null }
        : { livesOn: false, day: 9.5 * 365, end: 'hunger' },
    );
  const chance = (day: number, livedOn: number) => ({ day, lives: lives(livedOn) });
  const nothing: Findings = { chances: [], causes: [], landings: [] };
  const undoing = {
    label: 'Without the fever',
    question: 'Did the fever decide it?',
    event: 7,
    day: 700,
    until: 730,
    isGift: false,
  };
  const event = { id: 7, day: 720, kind: 'outbreak', text: 'A fever spreads.' };
  const cause = (was: number, now: number, verdict: TriedCause['verdict'], more = {}) =>
    ({
      undoing: { ...undoing, ...more },
      event,
      was: lives(was),
      now: lives(now),
      pairs: { of: 20, saved: Math.max(0, now - was), spoiled: 0 },
      cost: (now - was) / 20,
      verdict,
      after: new Set<number>(),
    }) as unknown as TriedCause;
  const landing = (now: number, verdict: TriedLanding['verdict']) =>
    ({
      label: 'With twice the cargo',
      was: lives(0),
      now: lives(now),
      verdict,
    }) as unknown as TriedLanding;

  it('counts towns, as a visitor would say it', () => {
    expect(sayCause(cause(3, 18, 'decided'), town)).toEqual([
      'It made the difference.',
      'Three of 20 such towns held on. Without the fever, 18 did.',
    ]);
    expect(whatHoldingOnMeans(town)).toBe(
      'To hold on is to live 10 years longer than Kestrel did, to year 24.',
    );
  });

  it('says what ended the others where a cause changed nothing', () => {
    expect(sayCause(cause(0, 0, 'nothing'), town)).toEqual([
      'No. They were lost already.',
      'None of 20 such towns held on. Without the fever, none did either.',
      'All 20 ended when the food ran out, around year 9.',
      'And yet Kestrel went on living for 12 years after that day.',
    ]);
    expect(sayCause(cause(19, 20, 'nothing'), town)).toEqual([
      'No. The town could have got over it.',
      'Nineteen of 20 such towns held on. Without the fever, 20 did.',
      'Whatever ended the town came later.',
    ]);
    expect(sayCause(cause(9, 12, 'open'), town)[0]).toBe('Too close to call.');
  });

  it('never says a share, a range, or how long the computer took', () => {
    const all = [
      ...sayCause(cause(3, 9, 'part'), town),
      ...sayFindings({ ...nothing, chances: [chance(0, 18), chance(3650, 2)] }, town, true).lines,
      ...sayFindings({ ...nothing, chances: [chance(0, 0)] }, town, true).lines,
      sayPhase({ kind: 'years', from: 3650 }, { ...nothing, chances: [chance(0, 18)] }),
    ];
    for (const told of all) {
      const line = typeof told === 'string' ? told : `${told.text} ${told.counts}`;
      expect(line).not.toMatch(/%|percent|between \d|seconds|\d+ to \d+|up to/);
      expect(line, line).toMatch(/^[A-Z0-9].*[.?]$/);
    }
  });

  it('says nothing as long as nothing is known', () => {
    expect(whatDecided(nothing, false).kind).toBe('open');
    expect(sayFindings(nothing, town, false)).toEqual({ headline: '', lines: [] });
  });

  it('says when a town was lost on the day of its landing, and how long it lived all the same', () => {
    const findings = { ...nothing, chances: [chance(0, 0)], landings: [landing(17, 'decided')] };
    expect(sayFindings(findings, town, true)).toEqual({
      headline: 'Kestrel was lost on the day it landed.',
      lines: [
        'We let 20 such towns land, each with other luck. None held on.',
        'All 20 ended when the food ran out, around year 9. Kestrel went on living for 14 years, so its people did better than most.',
        'With twice the cargo, 17 of 20 held on.',
      ],
    });
    const hopeless = { ...findings, landings: [landing(0, 'nothing')] };
    expect(sayFindings(hopeless, town, true).lines.at(-1)).toBe(
      'We also landed them with twice the cargo. None of it was enough.',
    );
  });

  it('does not call a town lost at its landing that lived for more than 25 years', () => {
    const findings = { ...nothing, chances: [chance(0, 1)] };
    const { headline, lines } = sayFindings(findings, { ...town, day: 52 * 365 }, true);
    expect(headline).toBe('Few towns like Kestrel last much longer.');
    expect(lines[1]).toContain('Kestrel itself lived for 52 years');
  });

  it('names the year in which a town was lost, and how many years it went on living', () => {
    const chances = [chance(0, 18), chance(730, 1), chance(2000, 0)];
    const { headline, lines } = sayFindings(
      { ...nothing, chances, causes: [cause(1, 18, 'decided')] },
      town,
      true,
    );
    expect(headline).toBe('Kestrel was lost in year 2.');
    expect(lines).toEqual([
      'We let 20 such towns land, each with other luck. Eighteen held on.',
      {
        year: 1,
        text: 'A fever spreads.',
        counts: 'After that, one of 20 held on. Without the fever, 18 did.',
      },
      'Kestrel went on living for 12 years after that.',
    ]);
  });

  it('leaves the headline open until the search is over', () => {
    const findings = { ...nothing, chances: [chance(0, 18)], causes: [cause(1, 18, 'decided')] };
    expect(sayFindings(findings, town, false).headline).toBe('');
    const landed = { ...nothing, chances: [chance(0, 3)] };
    expect(sayFindings(landed, town, false).headline).toBe('');
    expect(sayFindings(landed, town, true).headline).toContain('on the day it landed');
  });

  it('blames nobody who died of what decided the end', () => {
    const storm = cause(1, 18, 'decided');
    const death = {
      ...cause(1, 17, 'decided', { event: 8 }),
      event: { ...event, id: 8, kind: 'death' },
      after: new Set([7]),
    } as unknown as TriedCause;
    const answer = whatDecided(
      { ...nothing, chances: [chance(0, 18)], causes: [storm, death] },
      true,
    );
    expect(answer.kind === 'event' && answer.causes).toEqual([storm]);
  });

  it('says so where the chance fades and no single thing takes it', () => {
    const chances = [chance(0, 18), chance(3650, 16), chance(7300, 3)];
    const findings = { ...nothing, chances };
    const { headline, lines } = sayFindings(findings, { ...town, day: 9000 }, true);
    expect(headline).toBe('Kestrel was lost little by little.');
    expect(lines[0]).toBe(
      'In year 10, 16 of 20 such towns still held on. In year 20, only three did.',
    );
    // As long as something could still have done it, nobody says that nothing did.
    expect(whatDecided(findings, false).kind).toBe('open');
  });

  it('calls luck what nothing explains', () => {
    const findings = { ...nothing, chances: [chance(0, 11), chance(3650, 9)] };
    expect(sayFindings(findings, town, true).headline).toBe('It hung on luck.');
  });
});
