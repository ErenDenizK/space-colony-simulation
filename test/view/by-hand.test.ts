import { describe, expect, it } from 'vitest';
import { STRUCTURE_TYPES } from '../../src/core/colony/content.ts';
import type { StructureKind } from '../../src/core/colony/types.ts';
import { FOUNDING_REHEARSAL, SharedLife } from '../../src/core/shared.ts';
import { doneOn, handWorkOf, inWalls, isByHand, partAt, tentsIn } from '../../src/view/by-hand.ts';
import { bulkOf } from '../../src/view/objects/bulk.ts';
import { CATALOG, objectModel } from '../../src/view/objects/catalog.ts';
import { afterActs, MOST_ACTS, Raising, type RaisedModel } from '../../src/view/objects/raising.ts';
import { MOST_STICKS, scaffoldAround } from '../../src/view/objects/scaffold.ts';
import { UNITS, type Placement } from '../../src/view/settlement.ts';
import type { Cover } from '../../src/view/sites.ts';
import { Works, type SiteNow } from '../../src/view/works.ts';
import type { Outsider } from '../../src/view/traffic.ts';
import { frameOf } from '../../src/view/objects/scaffold.ts';

const KINDS = (Object.keys(STRUCTURE_TYPES) as StructureKind[]).filter((kind) => handWorkOf(kind));

/** The scaffold around some things of a kind that stand beside each other. */
function scaffoldOf(kind: StructureKind, variant: number, units: readonly number[]): number {
  const places = UNITS[kind as keyof typeof UNITS];
  const [first] = units as [number];
  return scaffoldAround({
    blocks: units.map((unit) => {
      const model = objectModel(
        kind as 'house',
        (variant + unit) % CATALOG[kind as 'house'].variants,
      );
      const at = places
        ? ([
            places[unit]!.right - places[first]!.right,
            places[unit]!.ahead - places[first]!.ahead,
          ] as const)
        : ([0, 0] as const);
      return { bulk: bulkOf(model), scale: 1, half: [model.width / 2, model.depth / 2], at };
    }),
    isInActs: true,
  });
}

describe('the table of what people build by hand', () => {
  it('has each thing of a building in one part, and stages that follow each other', () => {
    expect(KINDS.length).toBeGreaterThan(8);
    for (const kind of KINDS) {
      const { stages, parts } = handWorkOf(kind)!;
      const { up, builtIn, whole, down } = stages;
      const all = [0, ...up, ...builtIn, whole, ...down, 1];
      expect(all, kind).toEqual([...all].sort((a, b) => a - b));
      const units = parts.flatMap((part) => part.units).sort((a, b) => a - b);
      const count = UNITS[kind as keyof typeof UNITS]?.length ?? 1;
      expect(units, kind).toEqual(Array.from({ length: count }, (_, i) => i));
    }
  });

  it('fits every scaffold and every cloth into the steps of a copy', () => {
    for (const kind of KINDS)
      for (const { units } of handWorkOf(kind)!.parts)
        for (let variant = 0; variant < CATALOG[kind as 'house'].variants; variant += 1) {
          const number = scaffoldOf(kind, variant, units);
          for (const of of ['scaffold', 'site-cloth'] as const) {
            const { acts } = objectModel(of, number) as RaisedModel;
            expect(acts.length, `${of} of ${kind} ${variant}`).toBeLessThanOrEqual(MOST_ACTS);
            expect(acts.length, `${of} of ${kind} ${variant}`).toBeGreaterThan(4);
            for (const { sticks } of acts)
              expect(sticks.length, `${kind} ${variant}`).toBeLessThanOrEqual(MOST_STICKS);
          }
        }
  });

  it('lets all panels of a building into its walls, part after part', () => {
    for (const kind of KINDS) {
      const work = handWorkOf(kind)!;
      let before = 0;
      for (let done = 0; done <= 1.0001; done += 0.01) {
        const now = inWalls(kind, done);
        expect(now).toBeGreaterThanOrEqual(before);
        // Only the part at which people are gets any.
        const part = partAt(work, done);
        expect(now).toBeGreaterThanOrEqual(part / work.parts.length - 1e-9);
        expect(now).toBeLessThanOrEqual((part + 1) / work.parts.length + 1e-9);
        expect(doneOn(work, part, done)).toBeGreaterThanOrEqual(0);
        before = now;
      }
      expect(before).toBeCloseTo(1);
    }
  });

  it('holds for all that a council decides on, and not for what robots have left', () => {
    const { state } = new SharedLife(FOUNDING_REHEARSAL).on(700);
    const all = [...state.structures, ...state.projects];
    const kinds = new Set(all.filter((one) => isByHand(state, one)).map(({ kind }) => kind));
    for (const kind of ['clinic', 'foundry', 'greenhouse', 'house', 'oxygen-plant'] as const)
      expect(kinds).toContain(kind);
    expect(kinds).not.toContain('heat-well');
    // Whoever came to a finished town has never built like that.
    for (const one of all) expect(isByHand({ ...state, ship: null }, one)).toBe(false);
    // What robots have left stood there before.
    for (const one of all) if (one.decision === null) expect(isByHand(state, one)).toBe(false);
    const greenhouse = all.find(({ kind }) => kind === 'greenhouse')!;
    const things = UNITS.greenhouse!.map((): Placement => ({
      ...{ kind: 'greenhouse', variant: 0, structure: null, plot: greenhouse.plot },
      ...{ x: 0, y: 0, z: 0, heading: 0, scale: 1 },
    }));
    const tents = tentsIn(things, state);
    expect([...tents.values()].map(({ part }) => part)).toHaveLength(6);
    expect(tents.get(1)!.rows).toEqual([0, 1]);
    expect(tents.get(0)!.part).toBe(0);
  });
});

describe('a model with more acts than a copy can show', () => {
  it('joins acts of one stage, and leaves every part still between two of them', () => {
    const raising = new Raising();
    const count = 2 * MOST_ACTS + 7;
    for (let i = 0; i < count; i += 1) {
      const order = (i < 20 ? 0 : 1000) + i;
      raising.act = { order, at: [i, 0, 0], out: [0, 1] };
      raising.shape.use({ color: [1, 1, 1], gloss: 0 });
      raising.bar(i, [i, 0, 0], [i, 2, 0], 0.05, 4);
    }
    const turns = raising.build().geometry.getAttribute('origin').array;
    const { acts } = raising;
    expect(acts).toHaveLength(MOST_ACTS);
    expect(acts.reduce((sum, { sticks }) => sum + sticks.length, 0)).toBe(count);
    // The short stage keeps all of its acts.
    expect(acts.filter(({ order }) => order < 1000)).toHaveLength(20);
    for (let done = 0; done <= acts.length; done += 1) {
      const share = afterActs(done, acts.length);
      for (let i = 3; i < turns.length; i += 4) {
        const begins = -Math.ceil(turns[i]!) / 1000;
        const takes = -(turns[i]! % 1);
        expect(share <= begins + 1e-3 || share >= begins + takes - 1e-3).toBe(true);
      }
    }
  });
});

describe('a site whose scaffold gets another shape', () => {
  const at = { x: 0, y: 0, z: 0, heading: 0, scale: 1, structure: null };
  const coverOf = (kind: 'house' | 'oxygen-plant'): Cover => {
    const variant = scaffoldOf(kind, 0, [0]);
    return {
      ...{ at: { ...at, variant }, frame: frameOf(variant) },
      ...{ scaffold: 0, cover: 0, over: 0, row: 0 },
    };
  };
  it('lets its people drop what they are at, and goes on with the new one', () => {
    const works = new Works(() => 0);
    const yard = {
      ...{ racks: [], panels: 0, way: [30, 30, 60, 60] },
      gate: { spot: [30, 30], heading: 0 },
    } as const;
    const site = (cover: Cover, done: number): SiteNow => ({
      ...{ plot: 1, work: handWorkOf('house')!, done, panels: 0, cover, part: 0, racks: [] },
      ...{
        ground: { x: 0, z: 0, heading: 0, half: 8, front: 5 },
        walls: [],
        whole: [],
        way: [0, 7, 0, 20],
      },
    });
    const follow = (now: SiteNow, atOnce = false): void =>
      works.follow([now], yard, () => [0, 7, 0, 20, 30, 30], atOnce);
    follow(site(coverOf('house'), 0.08), true);
    works.settle();
    follow(site(coverOf('house'), 0.16));
    const place = { key: 'way', path: [0, 7, 0, 20], passage: null, heading: 0, staySeconds: 1 };
    const step = works.next(7, { site: 1 }, place)!;
    expect(step).not.toBeNull();
    const there = (key: string): Outsider =>
      ({
        ...{ figure: 0, person: 7, homeward: false, there: key },
        ...{ errand: { kind: 'build', people: [7], home: 0, to: { site: 1 } } },
        ...{ kind: 'walker', variant: 0, heading: step.place.heading, scale: 1, structure: null },
        ...{ x: step.place.path[0]!, y: 0, z: step.place.path[1]! },
      }) as unknown as Outsider;
    works.at(1, [there(step.place.key)]);
    works.at(2, [there(step.place.key)]);
    expect(works.busy.has(7)).toBe(true);

    follow(site(coverOf('oxygen-plant'), 0.16));
    expect(works.busy.has(7)).toBe(false);
    const { moving } = works.at(3, [there('way')]);
    // Nothing that they had in their hands is left in the air, and the wagon is still there.
    expect(moving.filter(({ kind }) => kind === 'scaffold-stick')).toHaveLength(0);
    expect(moving.filter(({ kind }) => kind === 'gear-wagon')).toHaveLength(4);
    expect(works.next(7, { site: 1 }, place)).not.toBeNull();
  });
});
