import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchHands, type Hands } from '../../tools/flow/answers.ts';

type Listener = (event: object) => void;

/** As much of a page as `watchHands` asks for. */
class Element {
  readonly name: string;
  constructor(name: string) {
    this.name = name;
  }
  closest(): Element | null {
    return null;
  }
  getAttribute(): string {
    return this.name;
  }
  getBoundingClientRect(): { width: number; height: number } {
    return { width: 10, height: 10 };
  }
}

describe('the answer to a hand', () => {
  const key = new Element('Settle here');
  const clock = new Element('the clock');
  let listeners: Record<string, Listener>;
  let change: (changes: object[]) => void;
  let hands: Hands;
  /** The eye goes on by itself, by so much a picture. */
  let eye = 0;
  const pictures = (from: number, to: number, pace = 0.001): void => {
    for (let now = from; now <= to; now += 20) {
      eye += pace;
      hands.look(now, { eye: [eye], day: now / 100 });
    }
  };
  const at = (now: number, target: Element): void => {
    vi.spyOn(performance, 'now').mockReturnValue(now);
    change([{ target, attributeName: null }]);
  };

  beforeEach(() => {
    listeners = {};
    vi.stubGlobal('Element', Element);
    vi.stubGlobal('document', {});
    vi.stubGlobal('addEventListener', (name: string, one: Listener) => (listeners[name] = one));
    vi.stubGlobal(
      'MutationObserver',
      class {
        constructor(tell: typeof change) {
          change = tell;
        }
        observe(): void {}
      },
    );
    eye = 0;
    hands = watchHands(() => 'land');
    pictures(0, 2000);
    at(1500, clock);
    listeners['click']!({ timeStamp: 2010, target: key });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is no picture in which only goes on what went on before', () => {
    at(2100, clock);
    pictures(2020, 3000);
    expect(hands.end(3000)).toEqual([
      ...[{ step: 'land', kind: 'click', on: 'Settle here', at: 2010, ms: 990, isAnswered: false }],
    ]);
  });

  it('is a thing that had kept still until then', () => {
    pictures(2020, 2200);
    at(2205, key);
    pictures(2220, 2300);
    expect(hands.end(3000)).toMatchObject([{ ms: 210, isAnswered: true }]);
  });

  it('is a turn in the way of the eye', () => {
    pictures(2020, 2100);
    pictures(2120, 2200, -0.001);
    expect(hands.end(3000)).toMatchObject([{ ms: 110, isAnswered: true }]);
  });

  it('is not looked for while the eye is still under way from the hand before', () => {
    hands.end(2010);
    // By a thousandth in 20 ms, it is slow enough. By a hundredth, nobody can tell what it follows.
    pictures(2020, 4000, 0.01);
    listeners['wheel']!({ timeStamp: 4010, target: key });
    expect(hands.end(5000)).toEqual([]);
    pictures(5000, 8000, 0);
    listeners['wheel']!({ timeStamp: 8010, target: key });
    expect(hands.end(9000)).toMatchObject([{ kind: 'wheel', isAnswered: false }]);
  });

  it('is a leap in the years', () => {
    pictures(2020, 2100);
    hands.look(2120, { eye: [(eye += 0.001)], day: 9000 });
    expect(hands.end(3000)).toMatchObject([{ ms: 110, isAnswered: true }]);
  });
});
