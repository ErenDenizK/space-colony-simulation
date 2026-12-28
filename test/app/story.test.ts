import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { chooseBeats } from '../../src/app/beats.ts';
import { Story } from '../../src/app/story.ts';
import { Timeline } from '../../src/app/timeline.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { writeReport } from '../../src/core/colony/report.ts';
import { undoingOf } from '../../src/core/colony/undo.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { rehearsalOf, SharedLife } from '../../src/core/shared.ts';
import { buttonsIn, standIn } from './stand-in.ts';

beforeAll(() => void vi.stubGlobal('document', standIn()));
afterAll(() => void vi.unstubAllGlobals());

const life = new SharedLife(rehearsalOf({ world: 'maren', crew: 80, cargoTonnes: 900 }));
const { state } = life.on(5000);
const beats = chooseBeats(state);

/** What the buttons of the story say, moment by moment, while somebody goes through the years. */
function buttonsOf(story: Story): string {
  story.showSoFar(state, beats);
  return beats
    .flatMap(({ day }) => {
      story.move(day);
      return buttonsIn(story.node);
    })
    .join('\n');
}

describe('the story of a colony that still lives', () => {
  const nothing = (): void => {};

  it('asks what could have been different only where something can be changed', () => {
    expect(buttonsOf(new Story(nothing, nothing, nothing))).toContain('What if');
    const shared = buttonsOf(new Story(nothing, null, nothing));
    expect(shared).toContain(beats.at(-1)!.text);
    expect(shared).not.toContain('What if');
  });
});

describe('the story of a colony that has ended', () => {
  const { state: ended, ...rest } = runColony(createExperiment(findPreset('mars'), 1));
  const report = writeReport({ state: ended, ...rest });
  const nothing = (): void => {};

  it('lets a visitor doubt the end and every cause that can be taken out', () => {
    const asked: string[] = [];
    const story = new Story(nothing, null, nothing, {
      why: () => void asked.push('why'),
      whether: (event) => void asked.push(ended.log[event]!.kind),
      stop: nothing,
    });
    story.show(ended, report, chooseBeats(ended));
    const words = buttonsIn(story.node);
    expect(words.filter((word) => word === 'What decided it?')).toHaveLength(1);
    const doubtful = report.chain.filter(
      ({ event }) => event !== null && undoingOf(ended, ended.log[event]!) !== null,
    );
    expect(doubtful.length).toBeGreaterThan(1);
    expect(words.filter((word) => word === 'Did this decide it?')).toHaveLength(doubtful.length);
  });

  it('asks nothing where nobody can try it', () => {
    const story = new Story(nothing, null, nothing);
    story.show(ended, report, chooseBeats(ended));
    expect(buttonsIn(story.node).join()).not.toContain('decide');
  });
});

describe('the line of years', () => {
  const widthOf = (line: Timeline, id: string): number => {
    const { all } = line.node as unknown as {
      all: (
        fits: (one: { tag: string; getAttribute: (name: string) => string | null }) => boolean,
      ) => {
        all: (fits: () => boolean) => { getAttribute: (name: string) => string | null }[];
      }[];
    };
    const [clip] = all.call(
      line.node,
      (one) => one.tag === 'clipPath' && one.getAttribute('id') === id,
    );
    return Number(clip!.all(() => true)[0]!.getAttribute('width'));
  };

  it('keeps what a visitor knows already when they go back in time', () => {
    const line = new Timeline(() => {});
    const marks = beats;
    line.show({ state, years: 0, marks, today: 5000, seen: 5000 });
    line.move(1000);
    expect(widthOf(line, 'seen')).toBe(1000);
    expect(widthOf(line, 'past')).toBe(200);
    // A story that begins shows nothing of what is still to come.
    line.show({ state, years: 0, marks, today: 5000 });
    line.move(1000);
    expect(widthOf(line, 'seen')).toBe(200);
  });
});
