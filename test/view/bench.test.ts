/** The bench from which people look at their town. */

import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { benchOn, feelLikeSitting, isEvening, pennantAt, sittersOn } from '../../src/view/bench.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { chooseLookout, heightWithHeap, standOn } from '../../src/view/lookout.ts';
import { Living, placeOn } from './living.ts';

const TOWN = [-60, 0, 60].map((x) => ({ x, y: 0, z: 0, radius: 9, home: true }));
const lookout = chooseLookout(TOWN, 0, null, () => ({ y: 0, firm: true }))!;
const calm = { sitters: [], pennant: { variant: 1 as const }, wind: 0 };

describe('the bench', () => {
  it('stands in sight of the eye, once the heap is large enough', () => {
    expect(benchOn(lookout, 0.1, () => 0, calm)).toEqual([]);
    for (const scale of [0.5, 0.9, 1.5]) {
      const [bench] = benchOn(lookout, scale, () => 0, calm);
      const { eye, target } = standOn(lookout, scale, () => 0);
      const [dx, dz] = [bench!.x - eye[0], bench!.z - eye[2]];
      expect(Math.hypot(dx, dz)).toBeCloseTo(Math.hypot(5, 2.2), 1);
      expect(Math.abs(eye[1] - 1.65 - bench!.y)).toBeLessThan(0.8);
      const ahead = [target[0] - eye[0], target[2] - eye[2]] as const;
      const straight = (dx * ahead[0] + dz * ahead[1]) / Math.hypot(...ahead);
      expect(straight).toBeGreaterThan(4.5);
    }
  });

  it('lets no cord of the pennant end in the air, though the heap rounds off there', () => {
    for (const scale of [0.5, 0.8, 1.2])
      for (const wind of [0, 1, 2.5]) {
        const pole = benchOn(lookout, scale, () => 0, { ...calm, wind }).find(
          ({ kind }) => kind === 'pennant',
        )!;
        for (const part of [1, 3, 5]) {
          const angle = wind + (part * Math.PI) / 3;
          const [x, z] = [pole.x + 0.95 * Math.sin(angle), pole.z + 0.95 * Math.cos(angle)];
          const ground = heightWithHeap(lookout, scale, x, z, () => 0);
          expect(pole.y).toBeLessThanOrEqual(ground + 1e-9);
          expect(ground - pole.y).toBeLessThan(1.2);
        }
      }
  });

  it('carries people who live in the town, and nobody after the end', () => {
    const { state } = runColony(createExperiment(findPreset('mars'), 791, {}, 60));
    for (let year = 0; year <= 60; year += 1) {
      const day = year * DAYS_PER_YEAR;
      const here = state.people.filter(
        (person) => person.arrivedDay <= day && (!person.end || person.end.day > day),
      ).length;
      const sitters = sittersOn(state, day);
      expect(sitters.length).toBeLessThanOrEqual(here);
      for (const { person } of sitters) {
        const { arrivedDay, end } = state.people[person]!;
        expect(arrivedDay <= day && (!end || end.day > day)).toBe(true);
      }
      if (here === 0) expect(sitters).toEqual([]);
    }
  });

  it('stays empty when people have lost heart, or must not be outside', () => {
    expect(feelLikeSitting(0.65, 1)).toBe(true);
    expect(feelLikeSitting(0.44, 1)).toBe(false);
    expect(feelLikeSitting(0.65, 0)).toBe(false);
    expect(feelLikeSitting(0.65, 0.4)).toBe(true);
  });

  it('is used in the evening, and at any time where no evening comes', () => {
    expect([0.1, 0.5, 0.78, 0.95, null].map(isEvening)).toEqual([false, false, true, false, true]);
  });
});

describe('whoever sits on the bench', () => {
  it('comes in from their errand first, and is nowhere else until they have left', () => {
    const { planet } = createExperiment(findPreset('mars'), 7, {}, 12);
    const { state } = runColony(createExperiment(findPreset('mars'), 7, {}, 12));
    let [seated, walkedBefore] = [0, 0];
    for (const day of [900, 1500, 2100]) {
      // A day is as long as five minutes here.
      const living = new Living(placeOn(planet), state, day, 1 / 300);
      living.skipTo(0.55);
      const walked = new Set<number>();
      const sat = new Set<number>();
      living.watch(125, () => {
        const outside = living.people.map(({ person }) => person);
        for (const { person, figure } of living.people) if (figure >= 0) walked.add(person);
        const sitters = living.colony
          .answering()
          .flatMap(({ asked }) => (asked.kind === 'sitters' ? asked.people.slice(0, 1) : []));
        for (const id of sitters) sat.add(id);
        const all = [...outside, ...sitters];
        expect(new Set(all).size, `twice on day ${living.day}`).toBe(all.length);
      });
      seated += sat.size;
      walkedBefore += [...sat].filter((id) => walked.has(id)).length;
    }
    expect(seated).toBeGreaterThan(2);
    expect(walkedBefore).toBeGreaterThan(0);
  }, 120_000);
});

describe('the pennant', () => {
  it('flies only when the wind can lift the cloth', () => {
    const flies = (airDensity: number, windMetersPerSecond: number, gravity: number): boolean => {
      const { variant, motion } = pennantAt({ airDensity, windMetersPerSecond }, gravity, 3);
      const known = objectModel('pennant', variant).joints?.motions ?? {};
      if (motion) expect(known).toHaveProperty((motion as { name: string }).name);
      return motion !== undefined;
    };
    // A breeze on Earth lifts it. On Mars that takes a wind of about 7 meters per second.
    expect(flies(1.2, 4, 9.8)).toBe(true);
    expect(flies(0.02, 4, 3.7)).toBe(false);
    expect(flies(0.02, 9, 3.7)).toBe(true);
  });
});
