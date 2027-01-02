import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { chooseBeats } from '../../src/app/beats.ts';
import { Story } from '../../src/app/story.ts';
import { Timeline } from '../../src/app/timeline.ts';
import type { Progress } from '../../src/app/search.ts';
import type { Doubt } from '../../src/app/why.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { Inquiry } from '../../src/core/colony/inquiry.ts';
import { writeReport } from '../../src/core/colony/report.ts';
import type { ColonyEvent } from '../../src/core/colony/types.ts';
import { undoingOf } from '../../src/core/colony/undo.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { rehearsalOf, SharedLife } from '../../src/core/shared.ts';
import { buttonsIn, press, standIn } from './stand-in.ts';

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
  const context = runColony(createExperiment(findPreset('mars'), 1));
  const { state: ended } = context;
  const report = writeReport(context);
  const nothing = (): void => {};

  /** A search that has lived 20 pairs of everything, and finds that the vote decided. */
  function askThere() {
    const asked: (ColonyEvent | null)[] = [];
    const inquiry = new Inquiry(context, { most: 20 });
    const vote = ended.log.find(({ text }) => text.startsWith('The colony votes to go home'))!;
    let tell: (progress: Progress) => void = nothing;
    const doubt: Doubt = {
      ask: (event, listen) => {
        asked.push(event);
        for (;;) {
          const errands = event ? inquiry.wantedFor(event) : inquiry.wanted();
          if (errands.length === 0) break;
          for (const errand of errands) {
            const livesOn = errand.without === vote.id || errand.day < vote.day - 100;
            const day = livesOn ? errand.goal : errand.day + 300;
            inquiry.learn(errand, { livesOn, day, end: livesOn ? null : 'left' });
          }
        }
        tell = listen;
        listen('growing');
      },
      findings: () => inquiry.findings(),
      phase: { kind: 'landing' },
      causeOf: (event) => inquiry.causeOf(event),
      suggest: () => inquiry.likeliest(),
      rest: nothing,
      stop: nothing,
    };
    const story = new Story(nothing, null, nothing, () => doubt);
    story.show(ended, report, chooseBeats(ended));
    return { asked, vote, story, words: () => story.node.textContent!, finish: () => tell('done') };
  }

  const doubtful = [
    ...new Map(
      report.chain
        .flatMap(({ event }) => (event === null ? [] : [undoingOf(ended, ended.log[event]!)]))
        .flatMap((undoing) => (undoing ? [[undoing.event, undoing] as const] : [])),
    ).values(),
  ];

  it('begins with what nobody knows yet, and calls no step a reason', () => {
    const { words } = askThere();
    expect(words()).toMatch(/^Nobody knows yet why Perch ended\./);
    expect(words()).toContain('What led to what, back to the beginning');
    expect(words()).not.toMatch(/last push|Why it ended/);
  });

  it('offers one question about the end, and one beside every step that can be taken out', () => {
    const { story } = askThere();
    const buttons = buttonsIn(story.node);
    expect(buttons.filter((word) => word === 'What decided it?')).toHaveLength(1);
    expect(doubtful.length).toBeGreaterThan(1);
    // The vote and the ship that came for them are one question and not two.
    expect(buttons.filter((word) => /^(Did|Would|Was) /.test(word)).sort()).toEqual(
      doubtful.map(({ question }) => question).sort(),
    );
    expect(story.node.textContent!.split('Best asked first')).toHaveLength(2);
  });

  it('answers beside the step, and takes its answer back nowhere', () => {
    const { story, asked, vote, words, finish } = askThere();
    expect(press(story.node, 'Did this vote decide it?')).toBe(true);
    expect(asked).toEqual([vote]);
    finish();
    expect(words()).toContain('None of 20 such towns held on. With a vote to stay, 20 did.');
    press(story.node, 'Did this vote decide it?');
    expect(asked).toHaveLength(1);
  });

  it('leads whoever asked in vain to a better question', () => {
    const { story, asked, vote, words, finish } = askThere();
    press(story.node, 'Did the storm decide it?');
    finish();
    expect(words()).toContain('No. ');
    expect(press(story.node, 'Ask this next: Did this vote decide it?')).toBe(true);
    expect(asked.at(-1)).toBe(vote);
  });

  it('puts the answer in place of the first sentence once the search is over', () => {
    const { story, asked, words, finish } = askThere();
    press(story.node, 'What decided it?');
    expect(asked).toEqual([null]);
    expect(words()).toMatch(/^Nobody knows yet/);
    finish();
    expect(words()).not.toContain('Nobody knows yet');
    expect(words()).toMatch(/^Perch (was lost in year \d|could have held on)\./);
  });

  it('keeps what somebody has found out while they look at something else', () => {
    const { story, asked, words, finish } = askThere();
    expect(story.verdict).toBeNull();
    press(story.node, 'What decided it?');
    // Whoever leaves before the end of the search can ask again.
    story.showInstead(ended, 0, [], document.createElement('div'));
    expect(story.verdict).toBeNull();
    story.show(ended, report, chooseBeats(ended));
    expect(words()).toContain('You left before this was known.');
    press(story.node, 'What decided it?');
    finish();
    const { verdict } = story;
    expect(verdict).toMatch(/^Perch /);
    story.showInstead(ended, 0, [], document.createElement('div'));
    expect(story.verdict).toBeNull();
    story.show(ended, report, chooseBeats(ended));
    expect(story.verdict).toBe(verdict);
    expect(words().startsWith(verdict!)).toBe(true);
    press(story.node, 'What decided it?');
    expect(asked).toEqual([null, null]);
  });

  it('lays what a face shows of an event below the moment that was touched', () => {
    const { story, vote } = askThere();
    story.besides = (event) =>
      Object.assign(document.createElement('div'), { textContent: `[${event.text}]` });
    story.move(ended.clock.day);
    expect(story.node.textContent).not.toContain('[');
    const moment = chooseBeats(ended).find(({ event }) => event === vote.id)!;
    expect(press(story.node, moment.text)).toBe(true);
    const count = (): number => story.node.textContent!.split(`[${vote.text}]`).length - 1;
    expect(count()).toBe(1);
    // A second touch takes it away, and never lays another one below it.
    press(story.node, moment.text);
    expect(count()).toBe(0);
    press(story.node, moment.text);
    expect(count()).toBe(1);
  });

  it('asks nothing where nobody can try it', () => {
    const story = new Story(nothing, null, nothing);
    story.show(ended, report, chooseBeats(ended));
    expect(buttonsIn(story.node).join()).not.toContain('decide');
    expect(story.node.textContent).not.toContain('Nobody knows');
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
