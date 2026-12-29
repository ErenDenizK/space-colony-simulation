import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { stonesOf } from '../../src/core/colony/stones.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { ErrandRecord } from '../../src/view/errands.ts';
import { Places } from '../../src/view/places.ts';
import { planSettlement } from '../../src/view/settlement.ts';
import { doorOf } from '../../src/view/settling.ts';
import { stretchesOf, waysOf } from '../../src/view/ways.ts';

const { state } = runColony(createExperiment(PRESETS[0]!, 2, {}, 45));
const stones = stonesOf(state);
const plan = planSettlement(state.structures, () => ({ y: 0, steep: false }), 'lanes', 0, 'mars', {
  glow: null,
  giant: null,
  scale: 1,
  stones: stones.map(({ day }) => ({ day, size: 1 })),
});
const ways = waysOf(plan.placements, plan.paths);
const stretches = stretchesOf(ways, () => 1);

/** Meters from a place to the middle of the nearest way. */
const fromWays = (x: number, z: number): number => {
  let least = Infinity;
  for (const { from, to } of stretches) {
    const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
    const t = ((x - from[0]) * dx + (z - from[1]) * dz) / Math.max(1e-9, dx * dx + dz * dz);
    const at = Math.min(1, Math.max(0, t));
    least = Math.min(least, Math.hypot(from[0] + dx * at - x, from[1] + dz * at - z));
  }
  return least;
};

describe('the net of ways', () => {
  it('leads from every home to every other door', () => {
    const places = new Places(plan, stones, () => 0);
    const paths = plan.paths.filter(
      ({ placement }) => plan.placements[placement]!.structure !== null,
    );
    expect(paths.length).toBeGreaterThan(20);
    const [{ points: home }] = paths as [(typeof paths)[0]];
    for (const { points } of paths.slice(1)) {
      const line = places.between(home, points, () => true);
      expect(line.slice(0, 2)).toEqual([...home.slice(0, 2)]);
      expect(line.slice(-2)).toEqual([...points.slice(0, 2)]);
    }
  });

  it('carries everybody who is out for something', () => {
    const places = new Places(plan, stones, () => 0);
    const record = new ErrandRecord(state, stones);
    let walked = 0;
    let beside = 0;
    let farthest = 0;
    for (let day = 3000; day < 16_000; day += 1300)
      for (const { home, to, people } of record.on(day, 0.78).errands) {
        // Among the stones, people step between the slabs, and a ship has a stair.
        if (!('structure' in to)) continue;
        const [from, goal] = [places.of({ structure: home }, 0), places.of(to, people[0]!)];
        if (!from || !goal) continue;
        const line = places.between(from.path, goal.path, () => true);
        for (let i = 0; i + 3 < line.length; i += 2)
          for (let t = 0; t < 1; t += 0.25) {
            const away = fromWays(
              line[i]! + (line[i + 2]! - line[i]!) * t,
              line[i + 1]! + (line[i + 3]! - line[i + 1]!) * t,
            );
            walked += 1;
            if (away > 0.3) beside += 1;
            farthest = Math.max(farthest, away);
          }
      }
    expect(walked).toBeGreaterThan(2000);
    expect(beside / walked).toBeLessThan(0.01);
    expect(farthest).toBeLessThan(1);
  });

  it('uses only ways between buildings that stand', () => {
    const places = new Places(plan, stones, () => 0);
    const [a, b] = plan.paths.filter(
      ({ placement }) => plan.placements[placement]!.kind === 'house',
    ) as [(typeof plan.paths)[0], (typeof plan.paths)[0]];
    const alone = new Set([a.placement, b.placement]);
    const line = places.between(a.points, b.points, (row) => alone.has(row));
    const theirs = stretchesOf(ways, (row) => (alone.has(row) ? 1 : 0));
    for (let i = 0; i < line.length; i += 2) {
      const away = Math.min(
        ...theirs.map(({ from }) => Math.hypot(from[0] - line[i]!, from[1] - line[i + 1]!)),
        ...theirs.map(({ to }) => Math.hypot(to[0] - line[i]!, to[1] - line[i + 1]!)),
      );
      expect(away).toBeLessThan(3);
    }
  });

  it('leads to every mast that stands near the town', () => {
    const masts = plan.placements.flatMap((p, row) => (p.kind === 'mast' ? [{ p, row }] : []));
    expect(masts.length).toBeGreaterThan(0);
    for (const { p, row } of masts) {
      const way = ways.find(({ ends }) => ends.length === 1 && ends[0] === row);
      if (!way) continue;
      expect(Math.hypot(way.points[0]![0] - p.x, way.points[0]![1] - p.z)).toBeLessThan(1);
      // Hardly anybody goes there, so it stays a narrow line.
      expect(way.used).toBeLessThan(0.2);
    }
    expect(ways.some(({ ends }) => masts.some(({ row }) => ends[0] === row))).toBe(true);
  });

  it('has no two ways side by side', () => {
    const corners = [...new Set(ways.flatMap(({ points }) => points.map(String)))].map((text) =>
      text.split(',').map(Number),
    ) as [number, number][];
    const doors = plan.placements.flatMap((p) => doorOf(p) ?? []);
    // Around a door, every way ends at its own place.
    const open = corners.filter(([x, z]) =>
      doors.every((door) => Math.hypot(door.x - x, door.z - z) > 6),
    );
    const close = open.filter(([x, z], i) =>
      open.some(([ax, az], k) => k !== i && Math.hypot(ax - x, az - z) < 0.8),
    );
    expect(open.length).toBeGreaterThan(300);
    expect(close.length / open.length).toBeLessThan(0.08);
  });
});
