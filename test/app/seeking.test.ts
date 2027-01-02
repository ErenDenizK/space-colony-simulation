import { describe, expect, it } from 'vitest';
import { Seeking } from '../../src/app/edges/seeking.ts';
import type { Play } from '../../src/app/play/play.ts';
import type { Thing } from '../../src/app/play/things.ts';

const SOMEBODY: Thing = { kind: 'person', person: 7 };

/** A town in which a flight ends at once, and somebody is only found by the flight with a number. */
function town(foundBy: number) {
  const play = {
    thing: null as Thing | null,
    flights: 0,
    eye: { isTravelling: false },
    choose: (thing: Thing) => (play.thing = thing),
    goThere: () => (play.flights += 1),
    spot: () => ({ isSeen: play.flights >= foundBy }),
  };
  const seeking = new Seeking(play as unknown as Play);
  const pass = (): void => {
    for (let i = 0; i < 100; i += 1) seeking.advance(0.05);
  };
  return { play, seeking, pass };
}

describe('bringing the eye to somebody', () => {
  it('flies once to whoever is there', () => {
    const { play, seeking, pass } = town(1);
    seeking.goTo(SOMEBODY);
    pass();
    expect(play.flights).toBe(1);
  });

  it('follows whoever has gone home meanwhile, and gives up in the end', () => {
    for (const [foundBy, flights] of [
      [2, 2],
      [99, 3],
    ] as const) {
      const { play, seeking, pass } = town(foundBy);
      seeking.goTo(SOMEBODY);
      pass();
      expect(play.flights).toBe(flights);
    }
  });

  it('waits while the eye still flies, and stops once somebody else is chosen', () => {
    const { play, seeking, pass } = town(99);
    seeking.goTo(SOMEBODY);
    play.eye.isTravelling = true;
    pass();
    expect(play.flights).toBe(1);
    play.eye.isTravelling = false;
    play.thing = { kind: 'person', person: 8 };
    pass();
    expect(play.flights).toBe(1);
  });
});
