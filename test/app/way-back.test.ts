import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { chooseBeats } from '../../src/app/beats.ts';
import { SecondLine } from '../../src/app/edges/second-line.ts';
import { WayBack } from '../../src/app/edges/last-lamp.ts';
import { lastLampOf } from '../../src/app/last-lamp.ts';
import type { Progress } from '../../src/app/search.ts';
import { Story } from '../../src/app/story.ts';
import type { Visit } from '../../src/app/visit.ts';
import type { Doubt } from '../../src/app/why.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { Inquiry } from '../../src/core/colony/inquiry.ts';
import { writeReport } from '../../src/core/colony/report.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { buttonsIn, press, standIn } from './stand-in.ts';

beforeAll(() => void vi.stubGlobal('document', standIn()));
afterAll(() => void vi.unstubAllGlobals());

const context = runColony(createExperiment(findPreset('mars'), 1));
const { state } = context;
const report = writeReport(context);
const vote = state.log.find(({ text }) => text.startsWith('The colony votes to go home'))!;
const nothing = (): void => {};

/** The end of a town whose search finds that the vote decided, with the visit around it. */
function endThere() {
  const inquiry = new Inquiry(context, { most: 20 });
  const asked: unknown[] = [];
  let tell: (progress: Progress) => void = nothing;
  const doubt: Doubt = {
    ask: (event, listen) => {
      asked.push(event);
      for (let all = inquiry.wanted(); all.length > 0; all = inquiry.wanted())
        for (const errand of all) {
          const livesOn = errand.without === vote.id || errand.day < vote.day - 100;
          const day = livesOn ? errand.goal : errand.day + 300;
          inquiry.learn(errand, { livesOn, day, end: livesOn ? null : 'left' });
        }
      tell = listen;
    },
    findings: () => inquiry.findings(),
    phase: { kind: 'landing' },
    causeOf: (event) => inquiry.causeOf(event),
    suggest: () => null,
    rest: nothing,
    stop: nothing,
  };
  const story = new Story(nothing, null, nothing, () => doubt);
  story.show(state, report, chooseBeats(state));
  const visit = { run: { state, report }, other: null, shared: null } as unknown as Visit;
  const went: (number | null)[] = [];
  const lines = new SecondLine(visit, () => state.clock.day);
  // The lives of the second line are tried in `without.test.ts`, and need a worker.
  const taken: number[] = [];
  lines.of = (event) => {
    taken.push(event.id);
    return document.createElement('figure');
  };
  const way = WayBack.of(visit, story, lines, {
    goToLamp: ({ house }) => went.push(house),
    goToStop: ({ event }) => went.push(event),
  })!;
  return { way, story, lines, visit, asked, went, taken, finish: () => tell('done') };
}

it('names the last one at once, and the turn only once the search is over', () => {
  const { way, story, asked, finish } = endThere();
  expect(way.node.textContent).toContain(lastLampOf(state)!.title);
  expect(way.node.textContent).not.toContain('Here it could still have turned.');
  story.doubts!.findOut();
  story.doubts!.findOut();
  expect(asked).toEqual([null]);
  finish();
  expect(way.node.textContent).toContain('Here it could still have turned.');
  expect(way.node.textContent).not.toContain('Looking for');
  // The story says the same, and nobody lives it all once more.
  expect(story.verdict).not.toBeNull();
  story.doubts!.findOut();
  expect(asked).toHaveLength(1);
});

it('listens to whoever looks for the turn after the story has begun anew', () => {
  const { way, story, lines, visit } = endThere();
  const run = visit.run!;
  expect(way.isOf(run, story)).toBe(true);
  // Another life of the town was shown meanwhile, and then this one again.
  const other = structuredClone(state);
  story.show(other, report, chooseBeats(other));
  story.show(state, report, chooseBeats(state));
  expect(way.isOf(run, story)).toBe(false);
  const next = WayBack.of(visit, story, lines, { goToLamp: nothing, goToStop: nothing })!;
  story.doubts!.findOut();
  story.doubts!.onFailure();
  expect(next.node.textContent).toContain('Something went wrong here');
});

it('leads to each stop, and lays the second line below the one that was touched', () => {
  const { way, story, went, taken, finish } = endThere();
  story.doubts!.findOut();
  finish();
  expect(way.isWalked).toBe(false);
  const stop = buttonsIn(way.node).find((words) => words.includes('votes to go home'))!;
  press(way.node, stop);
  expect(way.isWalked).toBe(true);
  expect(went).toEqual([vote.id]);
  expect(taken).toEqual([vote.id]);
});
