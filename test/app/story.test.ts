import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { chooseBeats } from '../../src/app/beats.ts';
import { Story } from '../../src/app/story.ts';
import { Timeline } from '../../src/app/timeline.ts';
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
