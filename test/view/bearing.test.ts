import { afterEach, describe, expect, it } from 'vitest';
import { GROWN, type Stature } from '../../objects/src/body/stature.ts';
import { waitOf } from '../../objects/src/body/walk.ts';
import { type Frames, solvePose } from '../../objects/src/objects/person/rig.ts';
import type { Person } from '../../src/core/colony/types.ts';
import {
  bearingOf,
  circlesAmong,
  handsOf,
  pairsAmong,
  withBearing,
  type Bearing,
  type Manner,
} from '../../src/view/bearing.ts';
import {
  buildOf,
  chooseFigures,
  colored,
  FIGURE_LOOKS,
  figureAt,
  figureIds,
  figureLook,
} from '../../src/view/figures.ts';
import type { Outsider } from '../../src/view/traffic.ts';

const WAIT = waitOf(
  {
    ...{ key: 3, female: false, ageYears: 30, bornHere: false, yearsHere: 5 },
    ...{ health: 1, morale: 0.7, tired: 0.1, suitKilograms: 40 },
  },
  { gravity: 3.7, airDensity: 0, windSpeed: 0, windHeading: 0, storm: 0, footing: 'soil' },
);
const STILL = { name: 'walk', share: 0, from: { name: 'stand', share: 0, kept: 1 } } as const;

const errand = (kind: string) => ({ kind }) as unknown as Outsider['errand'];
const somebody = (person: number, x: number, more: Partial<Outsider> = {}): Outsider => ({
  ...{ kind: 'walker', variant: 0, structure: null, x, y: 0, z: 0, heading: 0, scale: 1 },
  ...{ figure: person, person, errand: null, homeward: false, there: 'square', motion: STILL },
  ...more,
});
const person = (more: Partial<Person> = {}): Person =>
  ({ bornDay: -12_000, partners: [], parents: null, children: [], ...more }) as unknown as Person;

const bearing = (manner: Manner, more: Partial<Bearing> = {}): Bearing => ({
  ...{ manner, still: 1, looks: [0, 0], bent: 0, lot: 0.4, seconds: 3, ...more },
});
const placeOf = (frames: Frames, bone: keyof Frames): number[] =>
  frames[bone].elements.slice(12, 15);

describe('how people carry themselves', () => {
  it('keeps the foot that carries somebody where it is', () => {
    for (let seconds = 0; seconds < 40; seconds += 0.7) {
      const pose = WAIT.at(seconds);
      const shown = withBearing(pose, bearing('waits', { seconds }));
      const moved = (['L', 'R'] as const).map((side) =>
        Math.hypot(...shown.legs[side].ankle.map((v, i) => v - pose.legs[side].ankle[i]!)),
      );
      expect(Math.min(...moved)).toBe(0);
      expect(Math.max(...moved)).toBeLessThan(0.1);
    }
  });

  it('never stretches a leg, and holds every hand in reach of its shoulder', () => {
    const size: Stature = GROWN;
    const manners: Manner[] = ['walks', 'waits', 'mourns', 'talks', 'listens', 'works'];
    for (const manner of manners)
      for (const lot of [0.1, 0.4, 0.55, 0.7, 0.95])
        for (let seconds = 0; seconds < 30; seconds += 1.3) {
          const pose = withBearing(WAIT.at(seconds), bearing(manner, { lot, seconds, bent: 1 }));
          const frames = solvePose(pose, size);
          for (const side of ['L', 'R'] as const) {
            const foot = placeOf(frames, `foot${side}`);
            expect(Math.hypot(...foot.map((v, i) => v - pose.legs[side].ankle[i]!))).toBeLessThan(
              0.02,
            );
            const hand = placeOf(frames, `hand${side}`);
            expect(Math.hypot(...hand.map((v, i) => v - pose.arms[side].wrist[i]!))).toBeLessThan(
              0.03,
            );
          }
        }
  });

  it('moves without a jump', () => {
    for (const manner of ['waits', 'talks', 'works', 'mourns'] as const) {
      let before = withBearing(WAIT.at(0), bearing(manner, { seconds: 0 }));
      for (let seconds = 1 / 60; seconds < 20; seconds += 1 / 60) {
        const now = withBearing(WAIT.at(seconds), bearing(manner, { seconds }));
        for (const side of ['L', 'R'] as const)
          for (const k of [0, 1, 2] as const) {
            const far = Math.abs(now.arms[side].wrist[k] - before.arms[side].wrist[k]);
            expect(far).toBeLessThan(0.02);
            expect(Math.abs(now.legs[side].ankle[k] - before.legs[side].ankle[k])).toBeLessThan(
              0.02,
            );
          }
        before = now;
      }
    }
  });
});

describe('who holds hands', () => {
  const partners = (id: number) => [{ id, from: 0, until: null }] as unknown as Person['partners'];
  const together = errand('together');

  it('lets partners hold hands, and nobody else who stands as close', () => {
    const people = [person({ partners: partners(1) }), person({ partners: partners(0) }), person()];
    const outside = [
      somebody(0, 0, { errand: together }),
      somebody(1, 0.8, { errand: together }),
      somebody(2, 1.5, { errand: together }),
    ];
    const pairs = pairsAmong(outside, people, 100);
    expect(pairs).toEqual([[0, 1]]);
    const hands = handsOf(outside, pairs);
    // Who looks along z has x to their left.
    expect(hands.get(0)!.grips.L).toEqual(hands.get(1)!.grips.R);
    expect(hands.get(0)!.grips.R).toBeNull();
    expect(hands.has(2)).toBe(false);
  });

  it('lets a small child hold the hand of a parent, and no older one', () => {
    const family = (bornDay: number): Person[] => [
      person({ children: [1] }),
      person({ bornDay, parents: [0, 2] as unknown as Person['parents'] }),
    ];
    const outside = [somebody(0, 0, { errand: together }), somebody(1, 0.7, { errand: together })];
    expect(pairsAmong(outside, family(0), 365 * 5)).toHaveLength(1);
    expect(pairsAmong(outside, family(0), 365 * 12)).toHaveLength(0);
  });

  it('lets go of somebody whose partner is far away or gone', () => {
    const people = [person({ partners: partners(1) }), person({ partners: partners(0) })];
    const far = [somebody(0, 0, { errand: together }), somebody(1, 2, { errand: together })];
    expect(pairsAmong(far, people, 100)).toHaveLength(0);
    const parted = [{ id: 1, from: 0, until: 50 }] as unknown as Person['partners'];
    const close = [somebody(0, 0, { errand: together }), somebody(1, 0.8, { errand: together })];
    expect(pairsAmong(close, [person({ partners: parted }), person()], 100)).toHaveLength(0);
  });
});

describe('who belongs to a circle', () => {
  const inRow = [0, 1, 2].map((id) => somebody(id, 2.5 * id, { errand: errand('together') }));

  it('is the same for all in it, and always has one speaker', () => {
    for (let seconds = 0; seconds < 120; seconds += 1.1) {
      const circles = circlesAmong(inRow, seconds);
      expect(new Set([...circles.values()]).size).toBe(1);
      const about = { ageYears: 30, lot: 0.5, seconds };
      const says = inRow.map((_, row) => bearingOf(inRow, row, about).manner);
      expect(says.filter((manner) => manner === 'talks')).toHaveLength(1);
    }
  });

  it('lets nobody turn their head to somebody behind them, or whip it around', () => {
    const before = inRow.slice(0, 2);
    let last = 0;
    for (let heading = 0; heading < 2 * Math.PI; heading += 0.01) {
      const two = [{ ...before[0]!, heading }, before[1]!];
      const [aside] = bearingOf(two, 0, { ageYears: 30, lot: 0.5, seconds: 2 }).looks;
      if (heading > 0) expect(Math.abs(aside - last)).toBeLessThan(0.03);
      last = aside;
    }
  });
});

describe('hands that let go', () => {
  it('do so on both sides at once, and do not take and let go by turns', () => {
    const at = (x: number, heading: number): Outsider[] => [
      somebody(0, 0, { heading }),
      somebody(1, x),
    ];
    const held = new Set<string>();
    const hold = (heading: number): number => handsOf(at(0.8, heading), [[0, 1]], held).size;
    expect(hold(0)).toBe(2);
    // Turned so far that the other one is 25 cm aside: whoever holds on still does.
    const turned = Math.acos(0.25 / 0.8);
    expect(hold(turned)).toBe(2);
    expect(hold(Math.PI / 2)).toBe(0);
    expect(hold(turned)).toBe(0);
  });
});

describe('what somebody does', () => {
  const about = { ageYears: 30, lot: 0.5, seconds: 2 };

  it('tells mourners, talkers, and walkers apart', () => {
    const mourner = somebody(0, 0, { errand: errand('new stone'), there: 'stone' });
    expect(bearingOf([mourner], 0, about).manner).toBe('mourns');
    const walker = somebody(0, 0, { motion: { name: 'walk', share: 0.2 } });
    expect(bearingOf([walker], 0, about).manner).toBe('walks');
  });

  it('lets one of a circle speak while all others look at them', () => {
    const circle = [0, 1, 2].map((id) =>
      somebody(id, id, { errand: errand('together'), heading: 0 }),
    );
    for (let seconds = 0; seconds < 60; seconds += 2) {
      const says = circle.map((_, row) => bearingOf(circle, row, { ...about, seconds }).manner);
      expect(says.filter((manner) => manner === 'talks')).toHaveLength(1);
      expect(says.filter((manner) => manner === 'listens')).toHaveLength(2);
    }
  });
});

describe('the switch between looks', () => {
  afterEach(() => chooseFigures(null));

  it('shows the look of today unless somebody asks for another one', () => {
    for (const name of [null, undefined, '', 'nonsense']) {
      chooseFigures(name);
      expect(figureLook()).toBe('today');
      expect(figureIds()).toEqual(['walker', 'walker-five', 'walker-ten']);
      expect([figureAt(0, 80), colored(0.3, 77), buildOf(0.9)]).toEqual([0, 0.3, 1]);
    }
  });

  it('has a figure of their own for the old in each new look', () => {
    for (const look of FIGURE_LOOKS.slice(1)) {
      chooseFigures(look);
      expect(figureIds()).toHaveLength(4);
      expect(figureAt(0, 80)).toBe(3);
      expect(figureAt(0, 40)).toBe(0);
      expect(figureAt(1, 5)).toBe(1);
    }
  });

  it('packs the colors of a person beside the shade of their suit', () => {
    chooseFigures('weight');
    const packed = Math.fround(colored(0.4321, 4095));
    expect(Math.floor(packed)).toBe(4095);
    expect(packed % 1).toBeCloseTo(0.4321, 3);
    expect(Math.floor(colored(1, 12))).toBe(12);
  });
});
