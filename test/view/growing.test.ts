import { describe, expect, it } from 'vitest';
import { stonesOf } from '../../src/core/colony/stones.ts';
import { rehearsalOf, SharedLife } from '../../src/core/shared.ts';
import { assignWindows } from '../../src/view/windows.ts';
import { planSettlement, ROOM, type Placement } from '../../src/view/settlement.ts';

/** Ground with gentle hills and a cliff, so that not every place can be built on. */
const hills = (x: number, z: number) => ({
  y: 6 * Math.sin(x / 90) + 4 * Math.cos(z / 70),
  steep: x > 180 && z > 120,
});

describe('the town of a colony that still lives', () => {
  it('keeps every house, stone, and rock in its place while the town grows', () => {
    const life = new SharedLife(rehearsalOf({ world: 'maren', crew: 80, cargoTonnes: 900 }));
    const nameOf = ({ kind, structure, scale }: Placement): string =>
      `${kind} ${structure ?? scale}`;
    let before: Placement[] = [];
    let place = '';
    for (const year of [0, 1, 2, 5, 15, 30]) {
      const { state } = life.on(year * 365);
      const { placements, lookout } = planSettlement(
        state.structures,
        hills,
        'lanes',
        0.7,
        'maren',
        {
          glow: 1.2,
          scale: 0.5 + year / 50,
          stones: stonesOf(state).map(({ day }) => ({ day, size: 1 })),
          growing: true,
        },
      );
      // A new house may clear a rock away. Everything else is still there, exactly.
      const now = new Map<string, Placement[]>();
      for (const one of placements) now.set(nameOf(one), [...(now.get(nameOf(one)) ?? []), one]);
      for (const old of before) {
        // When a new house takes the place of a fallen one is not known before.
        const rest: Partial<Placement> = { ...old };
        delete rest.until;
        const same = now.get(nameOf(old)) ?? [];
        if (old.kind === 'boulder' && same.length === 0) continue;
        expect(same, `${nameOf(old)} in year ${year}`).toContainEqual(
          expect.objectContaining(rest),
        );
      }
      if (place) expect(JSON.stringify(lookout)).toBe(place);
      place = JSON.stringify(lookout);
      before = placements;
    }
    expect(before.filter(({ kind }) => kind === 'stone').length).toBeGreaterThan(5);
    expect(before.filter(({ kind }) => kind === 'boulder').length).toBeGreaterThan(100);
  });

  it('sets no more stones than there is room for', () => {
    const { state } = new SharedLife(
      rehearsalOf({ world: 'maren', crew: 80, cargoTonnes: 900 }),
    ).on(0);
    const stones = Array.from({ length: ROOM.stones + 50 }, (_, day) => ({ day, size: 1 }));
    const heap = { glow: 1.2, scale: 1, stones, growing: true };
    const plan = planSettlement(state.structures, hills, 'lanes', 0.7, 'maren', heap);
    expect(plan.placements.filter(({ kind }) => kind === 'stone')).toHaveLength(ROOM.stones);
  });

  it('leaves nobody without a window between two steps', () => {
    const { state } = new SharedLife(
      rehearsalOf({ world: 'maren', crew: 80, cargoTonnes: 900 }),
    ).on(2000);
    const housed = state.people.filter(({ end, homes }) => !end && homes.at(-1)?.house != null);
    const between = state.clock.day + 9.9;
    const stays = assignWindows(state.people, Infinity);
    for (const { id } of housed)
      expect(
        stays.some((one) => one.person === id && one.from <= between && between < one.to),
      ).toBe(true);
  });
});
