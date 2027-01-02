import { describe, expect, it } from 'vitest';
import { deriveFooting } from '../../src/core/planet/footing.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { arrivesAfter, frontLawOf, risenOf, type FrontMoment } from '../../src/view/dust-front.ts';
import { createLook } from '../../src/view/look.ts';
import { ColonyView } from '../../src/view/view.ts';

const mars = findPreset('mars');
const facts = derivePlanet(mars.parameters);
const footing = deriveFooting(mars.parameters, facts);
const law = frontLawOf(createLook(mars, facts), facts, { footing, wind: 0 }, 'wall')!;
const START = 100;
const ARRIVES = START + arrivesAfter(law) / 24;

/** What the page does with fronts, over a colony with one storm and without a card. */
function page() {
  const town = {};
  const stands = new Map<object, FrontMoment | null>();
  const storms = [{ startDay: START, endDay: START + 40, opticalDepth: 4 }];
  const view = Object.assign(Object.create(ColonyView.prototype) as object, {
    ...{ dustFront: 'wall', playing: false, skims: false, livesAt: null, day: ARRIVES },
    ...{ fronts: new Map(), frontShows: 0, place: { facts } },
    colonies: [{ town, state: { environment: { storms }, clock: { day: 200 }, outcome: null } }],
    stage: {
      frontLaw: () => law,
      setDustFront: (of: object, front: FrontMoment | null) => stands.set(of, front),
    },
  }) as unknown as {
    day: number;
    playing: boolean;
    dustFront: string | null;
    blowFront(share: number): boolean;
    calmFront(town: object): void;
  };
  const height = (): number => {
    const front = stands.get(town);
    return front ? risenOf(front) : 0;
  };
  return { view, town, height };
}

describe('the front of a storm on the page', () => {
  it('is there on the days of the record, and the page rests while nothing moves', () => {
    const { view, height } = page();
    view.day = START - 0.01;
    view.blowFront(1);
    expect(height()).toBe(0);
    view.day = ARRIVES;
    expect(view.blowFront(1)).toBe(true);
    expect(height()).toBe(1);
    expect(view.blowFront(1)).toBe(false);
    // A second of a colony that lives thirty times as fast.
    view.day += 1 / 86_400;
    expect(view.blowFront(1)).toBe(false);
    view.day += 1 / 24 / 60;
    expect(view.blowFront(1)).toBe(true);
  });

  it('fades when years begin to race, and comes back as softly', () => {
    const { view, height } = page();
    view.blowFront(1);
    let last = height();
    for (const playing of [true, false]) {
      view.playing = playing;
      for (let i = 0; i < 200; i += 1) {
        if (playing) view.day += 0.5;
        else view.day = ARRIVES;
        view.blowFront(0.05);
        expect(Math.abs(height() - last)).toBeLessThan(0.08);
        last = height();
      }
      expect(height()).toBe(playing ? 0 : 1);
    }
  });

  it('goes with the town and with the switch', () => {
    const { view, town, height } = page();
    view.blowFront(1);
    view.calmFront(town);
    expect(height()).toBe(0);
    expect(view.blowFront(1)).toBe(true);
    view.dustFront = null;
    view.blowFront(1);
    expect(height()).toBe(0);
    expect(view.blowFront(1)).toBe(false);
  });
});
