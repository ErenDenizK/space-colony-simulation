/** How a town at sea is laid out, tried on colonies that the rules have made. */

import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import type { ColonyState, Structure, StructureKind } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import {
  anchorAt,
  marksOf,
  namesOnRail,
  overlook,
  SINKING_DAYS,
  sunkAt,
  windAtSea,
  type RaftLife,
} from '../../src/view/afloat.ts';
import { cellAt, placeOf } from '../../src/core/colony/honeycomb.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { SPAR, STAND_FLOOR } from '../../src/view/objects/watch-spar.ts';
import { deckAt } from '../../src/view/deck-ways.ts';
import { placeOfCell, RAFT_HALF } from '../../src/view/honeycomb.ts';
import { DECK_HEIGHT, RAFT_CORNER } from '../../src/view/objects/rafts.ts';
import { openSides } from '../../src/view/rim-spray.ts';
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
        ...roomOnDeck(structure.kind, parts[0]!.variant, parts[0]!.scale),
      },
    ];
  });
}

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

/** How far the outermost corner of a building lies from the middle of its raft, in meters. */
function cornersOut(b: ReturnType<typeof buildings>[number]): number {
  const [s, c] = [Math.sin(b.heading), Math.cos(b.heading)];
  return Math.max(
    ...[-0.5, 0.5].flatMap((u) =>
      [-0.5, 0.5].map((v) => {
        const [right, ahead] = [u * b.width, v * b.depth];
        return outAt(b.x + right * c + ahead * s, b.z + ahead * c - right * s).out;
      }),
    ),
  );
}

/** How deep a building stands in the others, in meters. */
function deepestIn(
  a: ReturnType<typeof buildings>[number],
  others: ReturnType<typeof buildings>,
): number {
  const [s, c] = [Math.sin(a.heading), Math.cos(a.heading)];
  let deepest = 0;
  for (let u = -0.5; u <= 0.5; u += 1 / 32)
    for (let v = -0.5; v <= 0.5; v += 1 / 32) {
      const [right, ahead] = [u * a.width, v * a.depth];
      const [x, z] = [a.x + right * c + ahead * s, a.z + ahead * c - right * s];
      const within = Math.min(a.width * (0.5 - Math.abs(u)), a.depth * (0.5 - Math.abs(v)));
      for (const b of others)
        if (b !== a) deepest = Math.max(deepest, Math.min(inside(b, x, z), within));
    }
  return deepest;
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
      for (const b of buildings(state, plan.placements)) {
        // Beside a foundry, the last tunnel of a greenhouse reaches over the rail with its corner.
        expect(cornersOut(b), `${b.structure.kind} ${b.structure.id}`).toBeLessThan(
          RAFT_HALF + 0.9,
        );
      }
  });

  it('lets no building stand in another one', () => {
    for (const { state, plan } of towns) {
      const all = buildings(state, plan.placements);
      for (const a of all) {
        const others = all.filter((b) => meet(a.structure, b.structure));
        expect(deepestIn(a, others), `${a.structure.kind} ${a.structure.id}`).toBeLessThan(0.3);
      }
    }
  });

  it('never closes the open sea beside its rim', () => {
    for (const { plan } of towns) {
      const { eye, target } = overlook(FRONT, plan.fleet!.corner, level);
      const view = Math.atan2(target[0] - eye[0], target[2] - eye[2]);
      for (const p of plan.placements) {
        if (p.kind === 'watch-spar' || p.kind === 'spar-walk' || p.kind === 'name-plate') continue;
        const { width, depth, height } = objectModel(p.kind, p.variant);
        // It lies on the water like a line, and the sea is seen over it.
        if (p.kind === 'breakwater') {
          expect(height).toBeLessThan(1.5);
          continue;
        }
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
          // The rim lies in the middle of the picture. On its left half, there is only water, and
          // the arm of a lantern that hangs over it.
          const most = p.kind === 'deck-lamp' ? 0.09 : 0.07;
          if (Math.abs(left) < 1.2) expect(left, p.kind).toBeLessThan(most);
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

  it('shows the visitor a window of whoever keeps the watch', () => {
    for (const { state, plan } of towns) {
      const { corner, rafts } = plan.fleet!;
      const { eye, target } = overlook(FRONT, corner, level);
      const outermost = rafts.find(({ cell, from }) => cell === cellAt(...corner) && from === 0)!;
      const home = state.structures.find(
        ({ kind, raft }) => kind === 'house' && raft === outermost.id,
      )!;
      const p = plan.placements.find(({ structure }) => structure === home.id)!;
      const { center } = objectModel('house', p.variant).windows[0]!;
      const [s, c] = [Math.sin(p.heading), Math.cos(p.heading)];
      const [x, z] = [p.x + center[0] * c + center[2] * s, p.z + center[2] * c - center[0] * s];
      const [dx, dz] = [eye[0] - x, eye[2] - z];
      // It looks at the eye, stands in the picture, and nothing stands before it.
      expect((dx * s + dz * c) / Math.hypot(dx, dz)).toBeGreaterThan(0.95);
      const beside = Math.atan2(-dx, -dz) - Math.atan2(target[0] - eye[0], target[2] - eye[2]);
      expect(Math.abs(Math.atan2(Math.sin(beside), Math.cos(beside)))).toBeLessThan(0.43);
      const walls = buildings(state, plan.placements).filter(({ structure }) => structure !== home);
      for (let share = 0.05; share < 0.7; share += 0.01)
        for (const wall of walls)
          expect(inside(wall, x + dx * share, z + dz * share)).toBeLessThan(0);
    }
  });

  it('has room at the outer rail, and a way there from the first raft', () => {
    for (const { state, plan } of towns) {
      expect(plan.rail!.length).toBeGreaterThan(4);
      const walls = buildings(state, plan.placements);
      const [bench] = plan.fleet!.benches;
      for (const { x, z, path } of plan.rail!) {
        const { out } = outAt(x, z);
        expect(out).toBeLessThan(RAFT_HALF - 0.8);
        expect(out).toBeGreaterThan(RAFT_HALF - 1.5);
        expect([path[0], path[1]]).toEqual([Math.fround(x), Math.fround(z)]);
        expect(Math.hypot(path.at(-2)!, path.at(-1)!)).toBeLessThan(RAFT_HALF);
        expect(walls.some((wall) => inside(wall, x, z) > -0.4)).toBe(false);
        expect(Math.hypot(bench!.x - x, bench!.z - z)).toBeGreaterThan(1.8);
      }
      expect(walls.some((wall) => inside(wall, bench!.x, bench!.z) > -1)).toBe(false);
    }
  });

  it('leads everybody over decks and bridges, and around walls', () => {
    for (const { state, plan } of towns) {
      const walls = buildings(state, plan.placements);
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

describe('a full raft', () => {
  // Combinations that no rule makes today. The rules count places on a raft, and know no lengths.
  const companies: StructureKind[][] = [
    ['foundry', 'electronics-works', 'school'],
    ['clinic', 'school', 'greenhouse'],
    ['clinic', 'house', 'greenhouse'],
    ['greenhouse', 'greenhouse'],
    ['house', 'school', 'workshop', 'foundry'],
    ['workshop', 'workshop', 'clinic'],
    ['water-plant', 'oxygen-plant', 'reactor', 'battery-bank'],
    ['solar-field'],
    ['wind-turbine', 'wind-turbine', 'workshop', 'house'],
    ['wind-turbine', 'greenhouse', 'house'],
  ];
  it.each(companies)('holds %s %s %s %s, each beside the others', (...company) => {
    const { state } = towns[0]!;
    const kinds = company.filter((kind) => kind !== undefined);
    const [any] = state.structures.filter(({ kind }) => kind === 'house');
    const host = state.structures.find(({ kind, cell }) => kind === 'raft' && cell === 3)!;
    const others = state.structures.map((one) =>
      one.kind === 'raft' ? one : { ...one, raft: null },
    );
    const own = kinds.map((kind, i): Structure => {
      const lasts = { clearedDay: null, sunkDay: null, builtDay: 100 * i };
      return { ...any!, ...lasts, id: others.length + i, kind, raft: host.id };
    });
    const all = [...others, ...own];
    const { placements } = planSettlement(all, flat, 'sea', FRONT, 'undine');
    const stand = buildings({ ...state, structures: own }, placements);
    expect(stand).toHaveLength(kinds.length);
    for (const b of stand) {
      expect(cornersOut(b), b.structure.kind).toBeLessThan(RAFT_HALF + 0.9);
      expect(deepestIn(b, stand), b.structure.kind).toBeLessThan(0.45);
    }
  });
});

describe('a wind turbine', () => {
  /** The blocks that hold its ropes, and the corners of the house of its machine, in meters. */
  const feet = [
    [0, 11.3],
    [0, -11.3],
    [-11.3, 0],
    ...[9.7, 14.3].flatMap((right) => [-5.5, 0.3, 6.1].map((ahead) => [right, ahead] as const)),
  ] as const;

  it('stands on its raft with everything that holds it, and in no other building', () => {
    let count = 0;
    for (const { state, plan } of towns) {
      const all = buildings(state, plan.placements);
      for (const p of plan.placements) {
        if (p.kind !== 'wind-turbine') continue;
        const own = all.find(({ structure }) => structure.id === p.structure)!;
        const raft = plan.fleet!.rafts.find(({ id }) => id === own.structure.raft)!;
        const others = all.filter((b) => b !== own && meet(b.structure, own.structure));
        const [s, c] = [Math.sin(p.heading), Math.cos(p.heading)];
        for (const [right, ahead] of feet) {
          const x = p.x + p.scale * (right * c + ahead * s);
          const z = p.z + p.scale * (ahead * c - right * s);
          expect(cellAt(...nearestCell(x, z, FRONT))).toBe(raft.cell);
          expect(outAt(x, z).out).toBeLessThan(RAFT_HALF);
          for (const b of others) {
            const [dx, dz] = [x - b.x, z - b.z];
            const across = Math.abs(dx * Math.cos(b.heading) - dz * Math.sin(b.heading));
            const along = Math.abs(dx * Math.sin(b.heading) + dz * Math.cos(b.heading));
            const isInside = across < b.width / 2 && along < b.depth / 2;
            expect(isInside, `${b.structure.kind} at a foot`).toBe(false);
          }
        }
        count += 1;
      }
    }
    expect(count).toBeGreaterThan(5);
  });
});

describe('a town that has lost a raft', () => {
  it('leads nobody over the gap, even if the raft lay next to the first one', () => {
    const { state } = runColony(createExperiment(undine, 4, {}, 90));
    const lost = state.structures.find(({ kind, cell, sunkDay }) => {
      return kind === 'raft' && cell === 4 && sunkDay !== null;
    })!;
    const plan = planSettlement(state.structures, flat, 'sea', FRONT, 'undine');
    const day = lost.sunkDay! + 1;
    let ways = 0;
    for (const { placement, points } of plan.paths) {
      const one = state.structures[plan.placements[placement]!.structure!]!;
      if (one.builtDay > day || (one.clearedDay ?? one.sunkDay ?? Infinity) <= day) continue;
      ways += 1;
      for (let i = 0; i + 1 < points.length; i += 2)
        expect(cellAt(...nearestCell(points[i]!, points[i + 1]!, FRONT))).not.toBe(4);
    }
    expect(ways).toBeGreaterThan(20);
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

/** A raft in a cell, from one day to another. */
const raftIn = (id: number, cell: number, from = 0, until = Infinity): RaftLife => ({
  ...{ id, cell, from, until },
  ...placeOfCell(placeOf(cell), FRONT),
});

describe('spray at the rim', () => {
  it('flies where waves meet a raft, and neither behind the town nor between its rafts', () => {
    const wind = windAtSea(FRONT);
    const rafts = Array.from({ length: 13 }, (_, cell) => raftIn(cell, cell));
    const sides = openSides(rafts, FRONT, wind);
    expect(sides.length).toBeGreaterThan(4);
    for (const { x, z, out } of sides) {
      // Two steps farther out, there is no raft, and the wind comes from there.
      const beyond = cellAt(...nearestCell(x + 8 * Math.sin(out), z + 8 * Math.cos(out), FRONT));
      expect(beyond).not.toBeLessThan(13);
      expect(Math.cos(out - wind)).toBeLessThan(0.1);
    }
    // Where one goes down, the raft behind it lies open.
    const left = openSides(
      rafts.filter(({ cell }) => cell !== 11),
      FRONT,
      wind,
    );
    const inner = rafts[4]!;
    const ofInner = (all: typeof sides): number =>
      all.filter(({ x, z }) => Math.hypot(x - inner.x, z - inner.z) < RAFT_CORNER).length;
    expect(ofInner(left)).toBeGreaterThanOrEqual(ofInner(sides));
    expect(left.length).toBeGreaterThan(sides.length - 3);
  });
});

describe('a gap', () => {
  it('gets a buoy that somebody beside it tends, until a new raft comes', () => {
    const rafts = [raftIn(0, 0), raftIn(1, 1, 0, 1000), raftIn(2, 2, 0, 9000)];
    const [mark] = marksOf(rafts);
    // Of its two neighbors, the one tends it that will be there for longer.
    expect(mark!.tended).toBe(0);
    expect(mark!.from).toBeGreaterThan(1000 + SINKING_DAYS);
    expect(mark!.until).toBe(Infinity);
    expect(cellAt(...nearestCell(mark!.x, mark!.z, FRONT))).toBe(1);
    const [short] = marksOf([...rafts, raftIn(3, 1, 3000)]);
    expect(short!.until).toBeLessThan(3000);
    expect(marksOf([raftIn(1, 1, 0, 1000)])).toHaveLength(0);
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

  const { state } = runColony(createExperiment(undine, 1, {}, 90));
  const { placements } = planSettlement(state.structures, flat, 'sea', FRONT, 'undine');
  const [lost] = state.structures.filter(
    ({ kind, sunkDay }) => kind === 'raft' && sunkDay !== null,
  );
  const sunkDay = lost!.sunkDay!;
  const middle = placeOfCell(placeOf(lost!.cell!), FRONT);

  it('keeps its bridges for as long as its deck is above the water', () => {
    const links = placements.filter(({ kind }) => kind === 'raft-link');
    const ends = links
      .filter(({ x, z }) => Math.hypot(x - middle.x, z - middle.z) < RAFT_HALF + 5)
      // A torn or mended bridge takes the place of the one before it, so that one does not end.
      .filter(
        ({ x, z, until }) =>
          !links.some((next) => next.x === x && next.z === z && next.from === until),
      )
      .map(({ until }) => until!);
    expect(ends.length).toBeGreaterThan(2);
    for (const until of ends) {
      const { depth } = sunkAt(sunkDay, until);
      expect(until).toBeGreaterThan(sunkDay + 10);
      expect(depth).toBeLessThan(DECK_HEIGHT);
    }
  });

  it('leaves wreckage in the gap, on the side to which the wind blows, and people take it out', () => {
    const wind = windAtSea(FRONT);
    const pieces = placements.filter(({ kind }) => kind === 'flotsam');
    expect(pieces.length).toBeGreaterThan(4);
    for (const { x, z, from, until } of pieces) {
      expect(cellAt(...nearestCell(x, z, FRONT))).toBe(lost!.cell);
      expect((x - middle.x) * Math.sin(wind) + (z - middle.z) * Math.cos(wind)).toBeGreaterThan(0);
      // Until then, the raft itself lies in this cell and would take them down with it.
      expect(from).toBeGreaterThanOrEqual(sunkDay + SINKING_DAYS);
      expect(until! - from!).toBeLessThan(500);
    }
    expect(new Set(pieces.map(({ until }) => until)).size).toBe(pieces.length);
  });
});
