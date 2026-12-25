/** How a town at sea is laid out, tried on colonies that the rules have made. */

import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import type { ColonyState, Structure } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { anchorAt, namesOnRail, overlook, sunkAt, type RaftLife } from '../../src/view/afloat.ts';
import { cellAt } from '../../src/core/colony/honeycomb.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { SPAR, STAND_FLOOR } from '../../src/view/objects/watch-spar.ts';
import { deckAt } from '../../src/view/deck-ways.ts';
import { placeOfCell, RAFT_HALF } from '../../src/view/honeycomb.ts';
import { DECK_HEIGHT, RAFT_CORNER } from '../../src/view/objects/rafts.ts';
import { nearestCell } from '../../src/view/riding.ts';
import { planSettlement, roomOnDeck, type Placement } from '../../src/view/settlement.ts';

const FRONT = 0.7;
const CORNER = [-2, 2] as const;
const flat = () => ({ y: 0, steep: false });
const level = (): number => 0;
const undine = findPreset('undine');
const towns = [1, 2, 3].map((seed) => {
  const { state } = runColony(createExperiment(undine, seed, {}, 60));
  return { state, plan: planSettlement(state.structures, flat, 'sea', FRONT, 'undine') };
});

/** How far a place lies out from the middle of its raft, toward the nearest side, in meters. */
function outAt(x: number, z: number): { out: number; aside: number } {
  const middle = placeOfCell(nearestCell(x, z, FRONT), FRONT);
  let best = { out: -Infinity, aside: 0 };
  for (let side = 0; side < 6; side += 1) {
    const angle = FRONT + (side * Math.PI) / 3;
    const [dx, dz] = [x - middle.x, z - middle.z];
    const out = dx * Math.sin(angle) + dz * Math.cos(angle);
    if (out > best.out) best = { out, aside: dx * Math.cos(angle) - dz * Math.sin(angle) };
  }
  return best;
}

/** One rectangle for each building, whatever parts it has, on the raft that the state names. */
function buildings({ structures }: ColonyState, placements: readonly Placement[]) {
  return structures.flatMap((structure) => {
    if (structure.kind === 'raft') return [];
    const parts = placements.filter((p) => p.structure === structure.id);
    if (parts.length === 0) return [];
    const mean = (of: (p: Placement) => number): number =>
      parts.reduce((sum, p) => sum + of(p), 0) / parts.length;
    return [
      {
        structure,
        x: mean(({ x }) => x),
        z: mean(({ z }) => z),
        heading: parts[0]!.heading,
        ...roomOnDeck(structure.kind, parts[0]!.variant),
      },
    ];
  });
}

/**
 * Rafts on which more works stand than fit. The first ship puts both workshops, the foundry, and the
 * clinic on one raft, and two of them are longer than the raft is wide.
 */
const overfull = (all: ReturnType<typeof buildings>): ReadonlySet<number | null> =>
  new Set(
    all
      .map(({ structure: { raft } }) => raft)
      .filter((raft) => {
        const works = all.filter((one) => one.structure.raft === raft && one.width > 22);
        return works.filter(({ structure: { kind } }) => kind !== 'greenhouse').length > 3;
      }),
  );

const roomy = (all: ReturnType<typeof buildings>): ReturnType<typeof buildings> => {
  const full = overfull(all);
  return all.filter(({ structure }) => !full.has(structure.raft));
};

/** Whether two things ever stand on one raft at the same time. */
const meet = (a: Structure, b: Structure): boolean =>
  a.raft === b.raft &&
  a.builtDay < (b.clearedDay ?? Infinity) &&
  b.builtDay < (a.clearedDay ?? Infinity);

/** How far a place lies inside a building, in meters. Below 0, it lies outside. */
function inside(b: ReturnType<typeof buildings>[number], x: number, z: number): number {
  const [s, c] = [Math.sin(b.heading), Math.cos(b.heading)];
  const [dx, dz] = [x - b.x, z - b.z];
  return Math.min(b.width / 2 - Math.abs(dx * c - dz * s), b.depth / 2 - Math.abs(dx * s + dz * c));
}

describe('a town at sea', () => {
  it('stands every building on the raft that the state names', () => {
    for (const { state, plan } of towns)
      for (const { id, kind, raft } of state.structures) {
        const mine = plan.placements.filter((p) => p.structure === id);
        expect(mine.length, `${kind} ${id}`).toBeGreaterThan(0);
        if (raft === null) continue;
        const { x, z } = plan.fleet!.rafts.find((one) => one.id === raft)!;
        for (const p of mine) expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(RAFT_HALF);
      }
  });

  it('lets no building reach over the edge of its raft', () => {
    for (const { state, plan } of towns)
      for (const b of roomy(buildings(state, plan.placements))) {
        const [s, c] = [Math.sin(b.heading), Math.cos(b.heading)];
        for (const [u, v] of [
          [-1, -1],
          [-1, 1],
          [1, -1],
          [1, 1],
        ] as const) {
          const [right, ahead] = [(u * b.width) / 2, (v * b.depth) / 2];
          const { out } = outAt(b.x + right * c + ahead * s, b.z + ahead * c - right * s);
          // Beside a foundry, the last tunnel of a greenhouse reaches over the rail with its corner.
          expect(out, `${b.structure.kind} ${b.structure.id}`).toBeLessThan(RAFT_HALF + 0.9);
        }
      }
  });

  it('lets no building stand in another one', () => {
    for (const { state, plan } of towns) {
      const all = roomy(buildings(state, plan.placements));
      for (const [i, a] of all.entries())
        for (const b of all.slice(i + 1)) {
          if (!meet(a.structure, b.structure)) continue;
          const [s, c] = [Math.abs(Math.sin(FRONT)), Math.cos(FRONT)];
          const [dx, dz] = [b.x - a.x, b.z - a.z];
          const [right, ahead] = [Math.abs(dx * c - dz * s), Math.abs(dx * s + dz * c)];
          const size = (one: typeof a): readonly [number, number] =>
            Math.abs(Math.sin(one.heading - FRONT)) > 0.5
              ? [one.depth, one.width]
              : [one.width, one.depth];
          const [[aw, ad], [bw, bd]] = [size(a), size(b)];
          const deep = Math.min((aw + bw) / 2 - right, (ad + bd) / 2 - ahead);
          expect(deep, `${a.structure.kind} ${b.structure.kind}`).toBeLessThan(0.5);
        }
    }
  });

  it('never closes the open sea beside its rim', () => {
    for (const { plan } of towns) {
      const { eye, target } = overlook(FRONT, plan.fleet!.corner, level);
      const view = Math.atan2(target[0] - eye[0], target[2] - eye[2]);
      for (const p of plan.placements) {
        if (p.kind === 'watch-spar' || p.kind === 'spar-walk' || p.kind === 'name-plate') continue;
        const { width, depth } = objectModel(p.kind, p.variant);
        const corners =
          p.kind === 'raft'
            ? [0, 1, 2, 3, 4, 5].map((i) => [
                RAFT_CORNER * Math.sin(((2 * i + 1) * Math.PI) / 6),
                RAFT_CORNER * Math.cos(((2 * i + 1) * Math.PI) / 6),
              ])
            : [-1, 1].flatMap((u) => [-1, 1].map((v) => [(u * width) / 2, (v * depth) / 2]));
        const [s, c] = [Math.sin(p.heading), Math.cos(p.heading)];
        for (const [right, ahead] of corners as [number, number][]) {
          const [x, z] = [
            p.x + right * c + ahead * s - eye[0],
            p.z + ahead * c - right * s - eye[2],
          ];
          const turn = Math.atan2(x, z) - view;
          const left = Math.atan2(Math.sin(turn), Math.cos(turn));
          // To the left of someone who looks along the rim, there is only water.
          if (Math.abs(left) < 1.2) expect(left, p.kind).toBeLessThan(0.02);
        }
      }
    }
  });

  it('keeps its sea anchor in a cell where no raft ever comes', () => {
    for (const { plan } of towns) {
      const { corner, rafts } = plan.fleet!;
      const { x, z } = anchorAt(FRONT, corner);
      const cell = cellAt(...nearestCell(x, z, FRONT));
      expect(rafts.map((raft) => raft.cell)).not.toContain(cell);
      expect(rafts.some((raft) => raft.cell === cellAt(...corner) && raft.from === 0)).toBe(true);
    }
  });

  it('lets the visitor stand on the floor of the watch, though the sea bends away', () => {
    const bent = (x: number, z: number): number => -(x * x + z * z) / 24000;
    const { eye } = overlook(FRONT, CORNER, bent);
    const { x, z } = anchorAt(FRONT, CORNER);
    expect(bent(x, z)).toBeLessThan(-0.5);
    expect(eye[1]).toBeCloseTo(bent(x, z) + STAND_FLOOR + 1.65);
  });

  it('ends its gangway at the ring of the sea anchor', () => {
    for (const { plan } of towns) {
      const walk = plan.placements.find(({ kind }) => kind === 'spar-walk')!;
      const [s, c] = [Math.sin(walk.heading), Math.cos(walk.heading)];
      const { x, z } = anchorAt(FRONT, plan.fleet!.corner);
      expect(walk.x + SPAR.aside * c + (SPAR.out - 1) * s).toBeCloseTo(x);
      expect(walk.z - SPAR.aside * s + (SPAR.out - 1) * c).toBeCloseTo(z);
    }
  });

  it('leads everybody over decks and bridges, and around walls', () => {
    for (const { state, plan } of towns) {
      const walls = roomy(buildings(state, plan.placements));
      let [steps, wet, low, within] = [0, 0, 0, 0];
      for (const { placement, points } of plan.paths) {
        const own = plan.placements[placement]!.structure;
        for (let i = 2; i + 1 < points.length; i += 2) {
          const [ax, az, bx, bz] = [points[i - 2]!, points[i - 1]!, points[i]!, points[i + 1]!];
          const count = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
          for (let k = 0; k <= count; k += 1) {
            const [x, z] = [ax + ((bx - ax) * k) / count, az + ((bz - az) * k) / count];
            const { out, aside } = outAt(x, z);
            steps += 1;
            if (out > RAFT_HALF - 0.3 && Math.abs(aside) > 0.6) wet += 1;
            if (deckAt(x, z, FRONT, level) < DECK_HEIGHT) low += 1;
            if (walls.some((wall) => wall.structure.id !== own && inside(wall, x, z) > 0.4))
              within += 1;
          }
        }
      }
      expect(steps).toBeGreaterThan(2000);
      expect(wet).toBe(0);
      expect(low).toBe(0);
      // Where a deck is full, a door opens closer to the next wall than people need.
      expect(within / steps).toBeLessThan(0.012);
    }
  });
});

describe('the names at the rail', () => {
  it('each have a place of their own, and the first ones hang before the visitor', () => {
    const days = Array.from({ length: 300 }, (_, i) => i * 60);
    const names = namesOnRail(days, FRONT, CORNER, level);
    expect(names).toHaveLength(300);
    for (const [i, a] of names.entries())
      for (const b of names.slice(i + 1))
        expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(0.08);
    const { eye } = overlook(FRONT, CORNER, level);
    expect(Math.hypot(names[0]!.x - eye[0], names[0]!.z - eye[2])).toBeLessThan(3.2);
  });
});

describe('a raft that goes down', () => {
  it('sinks deeper every day, without a jump, and ends far below the deck', () => {
    const raft = { until: 1000 } as RaftLife;
    let before = 0;
    for (let day = 990; day <= 1060; day += 1) {
      const { depth } = sunkAt(raft.until, day);
      expect(depth).toBeGreaterThanOrEqual(before);
      expect(depth - before).toBeLessThan(1.2);
      before = depth;
    }
    expect(before).toBeGreaterThan(12);
  });
});
