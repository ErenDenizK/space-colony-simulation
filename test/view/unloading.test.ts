/** People who carry crates out of the hold of their ship. */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ColonyState } from '../../src/core/colony/types.ts';
import {
  FOUNDING_REHEARSAL,
  sharedExperiment,
  SharedLife,
  withWorkUnderWay,
} from '../../src/core/shared.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { CRATE, CRATE_FOLDS } from '../../src/view/objects/haulage.ts';
import type { Place } from '../../src/view/places.ts';
import type { Placement } from '../../src/view/settlement.ts';
import type { Survey } from '../../src/view/survey/survey.ts';
import type { Outsider } from '../../src/view/traffic.ts';
import { ALONE, FULL, Unloading, type Stowed } from '../../src/view/unloading.ts';
import { Living, placeOn, Watcher } from './living.ts';

const survey = JSON.parse(readFileSync('shared/founding-trial.json', 'utf8')) as Survey;
const life = new SharedLife(FOUNDING_REHEARSAL);
const place = { ...placeOn(sharedExperiment(FOUNDING_REHEARSAL).planet), survey };
const stateOn = (day: number): ColonyState => structuredClone(withWorkUnderWay(life.on(day)));
/** A week there takes an hour in front of the quiet window. */
const DAYS_PER_SECOND = 7 / 3600;
const SLOW = 300_000;

const isFlat = ({ variant }: Placement): boolean => variant % CRATE_FOLDS === CRATE_FOLDS - 1;
/** Whether two things that stand upright are in each other, by more than they may touch. */
function overlap(one: Placement, other: Placement, touch = 0.012): boolean {
  const sizeOf = ({ kind, variant }: Placement): { width: number; depth: number; height: number } =>
    objectModel(kind, variant);
  const [a, b] = [sizeOf(one), sizeOf(other)];
  if (one.y + a.height - touch <= other.y || other.y + b.height - touch <= one.y) return false;
  const corners = (p: Placement, { width, depth }: typeof a): [number, number][] =>
    [-1, 1].flatMap((i) =>
      [-1, 1].map((k): [number, number] => {
        const [x, z] = [(i * width) / 2, (k * depth) / 2];
        const [sin, cos] = [Math.sin(p.heading), Math.cos(p.heading)];
        return [p.x + cos * x + sin * z, p.z - sin * x + cos * z];
      }),
    );
  // They are apart where a line along a side of one of them has each on its own side.
  return [one.heading, other.heading].every((heading) =>
    [heading, heading + Math.PI / 2].every((angle) => {
      const along = ([x, z]: [number, number]): number => x * Math.sin(angle) + z * Math.cos(angle);
      const [p, q] = [corners(one, a).map(along), corners(other, b).map(along)];
      return Math.min(...p) < Math.max(...q) - touch && Math.min(...q) < Math.max(...p) - touch;
    }),
  );
}
const cratesIn = (things: readonly Placement[]): Stowed[] =>
  things.filter((one): one is Stowed => one.kind === 'small-crate');

describe('the hold of a ship that people empty', () => {
  // Nearly full, when what hides people there is about to go, and nearly empty.
  it.each([12, 30, 110])(
    'loses crates on day %i that somebody carries to a pallet, and none of them comes from nowhere',
    (day) => {
      const living = new Living(place, stateOn(day), day + 0.2, DAYS_PER_SECOND);
      living.colony.near = { x: -65, z: -30 };
      living.skipTo(0.4);
      const watcher = new Watcher(living);
      const { points } = living.colony.hold!;
      const [[x, , z], sill] = [points.at(-1)!, points[2]!];
      const isInHold = (one: Placement): boolean => Math.hypot(one.x - x, one.z - z) < 1;
      let known: Map<number, Stowed> | null = null;
      const problems = new Set<string>();
      let [carried, empty, brought] = [0, 0, 0];
      living.watch(260, () => {
        watcher.look();
        const crates = cratesIn(living.told.moving);
        const pallets = living.told.moving.filter(({ kind }) => kind === 'pallet');
        expect(pallets).toHaveLength(5);
        const now = new Map(crates.map((one) => [one.figure, one]));
        for (const [id, one] of known ?? now)
          if (!now.has(id) && !isInHold(one)) problems.add(`crate ${id} is gone`);
        for (const [id, one] of now)
          if (known && !known.has(id) && !isInHold(one)) problems.add(`crate ${id} comes`);
        for (const by of living.people) {
          if (by.errand?.kind !== 'carry' || !by.leg || by.there) continue;
          const { from, to } = by.leg;
          // Another one who carries something may pass close by, so this asks whose hands hold it.
          const own = living.crateOf(by.person);
          const drawn = crates.find(({ figure }) => figure === own?.id);
          if (own && !(drawn && Math.hypot(drawn.x - by.x, drawn.z - by.z) < 0.45))
            problems.add(`${by.person} has crate ${own.id} beside their hands`);
          if (from.startsWith('hold') && to.includes('pallet')) {
            carried += 1;
            if (own?.folded !== 0) problems.add(`${by.person} carries no whole crate`);
          } else if (from.includes('pallet') && to.startsWith('hold')) {
            empty += 1;
            if (own && !(own.folded === 1 && isFlat(drawn!)))
              problems.add(`${by.person} takes a whole crate back`);
          }
        }
        // On the ramp and in the hold, one waits for the other.
        for (const by of living.people)
          for (const other of living.people)
            if (by !== other && Math.hypot(by.x - other.x, by.z - other.z) < 0.35)
              if (Math.hypot(by.x - sill[0], by.z - sill[2]) < 4.2)
                problems.add(`${by.person} is in ${other.person}`);
        for (const by of living.people)
          for (const pallet of pallets)
            if (Math.hypot(by.x - pallet.x, by.z - pallet.z) < 0.6)
              problems.add(`${by.person} walks over a pallet`);
        // Whatever has wheels waits or drives beside them.
        for (const pallet of pallets)
          for (const other of living.told.moving)
            if (/rover|cart|wagon/.test(other.kind) && overlap(pallet, other))
              problems.add(`a pallet is in a ${other.kind}`);
        crates.forEach((one, i) => {
          for (const other of [...crates.slice(i + 1), ...pallets])
            if (overlap(one, other)) problems.add(`crate ${one.figure} is in a ${other.kind}`);
        });
        brought = Math.max(brought, crates.length - (known?.size ?? crates.length));
        known = now;
      });
      expect([...problems]).toEqual([]);
      expect(watcher.jumps.filter(({ what }) => /crate|pallet|comes|goes/.test(what))).toEqual([]);
      expect([carried > 500, empty > 500, brought]).toEqual([true, true, 1]);
    },
    SLOW,
  );
});

/** Somebody who walks between a hold and one pallet, as `Traffic` tells of them. */
const AWAY = 12;
const pallet: Place = {
  ...{ key: 'yard pallet 0', path: [0, 0, 0, -3], passage: null, heading: 0, staySeconds: 7.5 },
};
function carrier(
  z: number,
  heading: number,
  from: string,
  to: string,
  there: string | null,
): Outsider {
  return {
    ...{ structure: null, kind: 'walker', variant: 0, x: 0, y: 0, z, heading, scale: 1 },
    ...{ figure: 1, person: 7, homeward: false, there, leg: { from, to } },
    errand: {
      ...{ kind: 'carry', people: [7], home: 0 },
      ...{ from: { place: 'hold' }, to: { place: 'yard' } },
    },
  };
}

describe('a pallet', () => {
  it('is never more than full, and then whoever comes folds an empty crate and takes it along', () => {
    const unloading = new Unloading(() => 0);
    unloading.lay({ yard: [pallet], shelves: [] }, true);
    const back: number[] = [];
    let seconds = 0;
    let before = new Map<number, Stowed>();
    const see = (by: Outsider | null): Stowed[] => {
      seconds += 1 / 12;
      const { carried, hands } = unloading.at(seconds, by ? [by] : []);
      const crates = cratesIn(carried);
      crates.forEach((one, i) => {
        for (const other of [
          ...crates.slice(i + 1),
          carried.find(({ kind }) => kind === 'pallet')!,
        ])
          expect(overlap(one, other), `${seconds}: ${one.figure} in ${other.kind}`).toBe(false);
        const old = before.get(one.figure);
        if (old) expect(Math.hypot(one.x - old.x, one.y - old.y, one.z - old.z)).toBeLessThan(0.3);
      });
      const grips = hands.get(7)?.grips;
      // Arms of 0.55 m and the palms reach what they hold, from shoulders that go down with the back.
      for (const side of by && grips ? (['L', 'R'] as const) : []) {
        const { stoop } = hands.get(7)!;
        const [x, y, z] = grips![side]!;
        const [sin, cos] = [Math.sin(by!.heading), Math.cos(by!.heading)];
        const left = cos * (x - by!.x) - sin * (z - by!.z) - (side === 'L' ? 0.2 : -0.2);
        const ahead = sin * (x - by!.x) + cos * (z - by!.z) - 0.04 - 0.42 * stoop;
        expect(Math.hypot(left, y - 1.36 + 0.45 * stoop, ahead)).toBeLessThan(0.63);
      }
      before = new Map(crates.map((one) => [one.figure, one]));
      return crates;
    };
    for (let round = 0; round < 9; round += 1) {
      for (let z = -AWAY; z < 0; z += 0.1) {
        const [first] = see(carrier(z, 0, 'hold ', pallet.key, null)).toReversed();
        expect(first).toBeDefined();
      }
      for (let t = 0; t < pallet.staySeconds; t += 1 / 12)
        expect(see(carrier(0, 0, 'hold ', pallet.key, pallet.key)).length).toBeLessThanOrEqual(
          FULL + 1,
        );
      const left = see(carrier(0, 0, pallet.key, 'hold ', null));
      for (let turn = 0; turn < Math.PI; turn += 0.2)
        see(carrier(0, turn, pallet.key, 'hold ', null));
      for (let z = 0; z > -AWAY; z -= 0.1) see(carrier(z, Math.PI, pallet.key, 'hold ', null));
      back.push(left.filter(isFlat).length);
      expect(unloading.busy).toEqual(back.at(-1) ? [7] : []);
      const stacked = see(null);
      expect(stacked.length).toBeLessThanOrEqual(FULL - back.at(-1)!);
      for (const { y } of stacked) expect(y).toBeLessThan(0.3 + 3 * CRATE.height);
      for (let i = 0; i < 60; i += 1) see(null);
    }
    expect(back[0]).toBe(0);
    expect(back.slice(-4)).toEqual([1, 1, 1, 1]);
  });
});

describe('what is left in the hold and on the shelves', () => {
  it('changes one step at a time while somebody is in the hold, or after a while alone', () => {
    const unloading = new Unloading(() => 0);
    unloading.lay({ yard: [pallet], shelves: [] }, true);
    expect(unloading.loadAt(0, 0, false)).toBe(0);
    expect(unloading.loadAt(2, 1, false)).toBe(0);
    unloading.at(2, [carrier(-5, Math.PI, pallet.key, 'hold ', null)]);
    expect(unloading.loadAt(2, 3, false)).toBe(0);
    unloading.at(4, []);
    expect(unloading.loadAt(2, 5, false)).toBe(1);
    unloading.at(6, [carrier(-5, 0, 'hold ', pallet.key, null)]);
    expect(unloading.loadAt(2, 7, false)).toBe(1);
    expect(unloading.loadAt(2, 5 + ALONE, false)).toBe(2);
    // Nobody has seen what was before a jump.
    expect(unloading.loadAt(5, 51, true)).toBe(5);
  });

  it('changes on the shelves while somebody puts a crate down before them', () => {
    const unloading = new Unloading(() => 0);
    expect(unloading.shelvesAt([6, 3], 0, false)).toEqual([6, 3]);
    expect(unloading.shelvesAt([6, 4], 1, false)).toEqual([6, 3]);
    unloading.at(2, [carrier(0, 0, 'hold ', 'shelves pallet 0', 'shelves pallet 0')]);
    expect(unloading.shelvesAt([6, 4], 3, false)).toEqual([6, 4]);
  });
});
