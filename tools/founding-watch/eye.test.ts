import { readFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { allArrived, setReader } from '../../src/view/objects/library.ts';
import { besideOf } from '../../src/view/routes.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { Living } from '../../test/view/living.ts';
import { makeObjects } from '../objects/make.ts';
import { Eye } from './eye.ts';
import { Ledger, type Sort } from './ledger.ts';
import { solidOf } from './solids.ts';
import { foundingOn, type Founding } from './worlds.ts';

/** On this day, people put up the first house. */
const DAY = 13.2;
const SECONDS = 20;
let founding: Founding;

beforeAll(async () => {
  const { files } = await makeObjects();
  setReader(async (file) => Uint8Array.from(await readFile(files.get(file)!)).buffer);
  founding = foundingOn('maren', 0);
}, 240_000);

/** What the eye finds in a town in which somebody has changed something before every picture. */
async function found(change: (living: Living) => void, where = ''): Promise<Map<Sort, string[]>> {
  const living = new Living(founding.place, founding.on(10), DAY, 7 / 3600);
  living.colony.near = { x: -53.5, z: -5 };
  living.watch(2);
  for (const { kind, variant } of living.colony.plan.placements)
    if (kind !== 'boulder') solidOf(kind, variant);
  await allArrived();
  const ledger = new Ledger();
  const eye = new Eye(living, ledger, DAY, 0);
  living.watch(SECONDS, () => {
    change(living);
    eye.look();
  });
  const sorts = new Map<Sort, string[]>();
  for (const { sort, what, where: at } of ledger.all())
    if (at.includes(where)) sorts.set(sort, [...(sorts.get(sort) ?? []), what]);
  return sorts;
}

/** Changes things in hands for the eye alone. The town tells all of them anew for every picture. */
const change = (living: Living, how: (one: Placement) => Placement | null): void => {
  living.told.moving = living.told.moving.flatMap((one) => how(one) ?? []);
};

describe('the eye', { timeout: 240_000 }, () => {
  it('finds nothing at a house that people build by hand', async () => {
    expect([...(await found(() => undefined, 'house'))]).toEqual([]);
  });

  it('sees what moves, and that nobody is there', async () => {
    const all = await found((living) => {
      Object.defineProperty(living, 'people', { value: [], configurable: true });
    });
    expect(all.get('alone')?.length).toBeGreaterThan(0);
  });

  it('sees what appears and jumps', async () => {
    let pictures = 0;
    const all = await found((living) => {
      pictures += 1;
      change(living, (one) => {
        if (one.kind === 'cart' && pictures === 30) return { ...one, x: one.x + 1 };
        return one.kind === 'gear-wagon' && pictures < 60 ? null : one;
      });
    });
    expect(all.get('pops')).toContain('cart jumps, in meters');
    expect(all.get('pops')).toContain('gear-wagon appears');
  });

  it('sees who is in a wall, a leg of the ship, or a cart', async () => {
    const at = async (place: (living: Living) => { x: number; z: number }): Promise<string[]> => {
      const all = await found((living) => {
        const [one] = living.colony.outside.filter(({ kind }) => kind === 'walker');
        Object.defineProperty(living, 'people', {
          value: [{ ...one!, ...place(living) }],
          configurable: true,
        });
      });
      return all.get('inside') ?? [];
    };
    const placed = (kind: string) => (living: Living) =>
      living.colony.plan.placements.find((one) => one.kind === kind)!;
    expect(await at(placed('water-plant'))).toContain('somebody in the walls of a water-plant');
    const leg = (living: Living): { x: number; z: number } => {
      const ship = placed('home-ship')(living);
      const solid = solidOf('home-ship', ship.variant)!;
      const spots = Array.from(
        { length: 4000 },
        (_, i) => [(i % 80) / 4 - 10, i / 320 - 6] as const,
      );
      const inLeg = spots.filter(([right, ahead]) => solid.stops(right, ahead, 0));
      // Its hull comes down to the ground, and between that and a leg there is room to walk.
      expect(inLeg.length).toBeGreaterThan(4);
      expect(solid.stops(-8, 4, 0)).toBe(false);
      const [x, z] = besideOf(ship, ...inLeg[0]!);
      return { x, z };
    };
    expect(await at(leg)).toContain('somebody in the walls of a home-ship');
    expect(await at(placed('panels'))).toContain('somebody in a rack');
    expect(await at((living) => living.told.moving.find(({ kind }) => kind === 'cart')!)).toContain(
      'somebody in a cart',
    );
    expect(await at((living) => living.colony.covers[0]!.at)).toContain(
      'somebody in a scaffold or its cloth',
    );
  });

  it('sees a scaffold in the air, and one that goes through a building', async () => {
    const moved = async (way: (at: Placement, living: Living) => Partial<Placement>) =>
      found((living) => {
        for (const cover of living.colony.covers)
          cover.at = { ...cover.at, ...way(cover.at as Placement, living) };
      });
    const high = await moved(({ x, z }, { colony }) => ({ y: colony.floorAt(x, z) + 2 }));
    expect(high.get('floats')?.[0]).toMatch(/^scaffold of a .* above the ground/);
    const through = await moved((_, living) => {
      const { x, z } = living.colony.plan.placements.find(({ kind }) => kind === 'water-plant')!;
      return { x: x + 3, z };
    });
    expect(through.get('through')?.join()).toContain('through a water-plant');
  });
});
