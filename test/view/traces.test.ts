import { describe, expect, it } from 'vitest';
import type { ColonyEvent, ColonyState, Structure } from '../../src/core/colony/types.ts';
import { deriveFooting, type Footing } from '../../src/core/planet/footing.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { TraceRecord, type Lying } from '../../src/view/traces.ts';

const YEAR = 365;
const footingOf = (id: string): Footing => {
  const { parameters } = PRESETS.find((preset) => preset.id === id)!;
  return deriveFooting(parameters, derivePlanet(parameters));
};
const mars = footingOf('mars');
const maren = footingOf('maren');
/** Ground like that of the Moon: no air, no rain, and only small impacts that turn it over. */
const moon: Footing = {
  ...mars,
  ...{ wet: 0, liquid: null, snow: 0, windReach: 0, sinkMillimeters: 10, printDays: 3.65e9 },
};

const structures = [0, 1, 2].map(
  (id) =>
    ({
      id,
      kind: id === 2 ? 'solar-field' : 'house',
      builtDay: 0,
      timeline: [
        { day: 100, status: 'broken' },
        { day: 300, status: 'working' },
      ],
    }) as unknown as Structure,
);
const event = (
  id: number,
  day: number,
  kind: ColonyEvent['kind'],
  hit: number[],
  causes: ColonyEvent['causes'] = [],
): ColonyEvent => ({ id, day, kind, weight: 1, text: '', causes, people: [], structures: hit });
const placements: Placement[] = structures.map(({ id, kind }) => ({
  ...{ kind, variant: 0, structure: id, x: 60 * id, y: 0, z: 20, heading: 0.4, scale: 1 },
}));
const recordOf = (log: ColonyEvent[], footing: Footing, places = placements): TraceRecord =>
  new TraceRecord({ structures, log } as unknown as ColonyState, places, footing, 'test');

const fire = [event(0, 100, 'fire', [0])];
const impact = [event(0, 100, 'impact', [1])];
const quake = [
  event(0, 100, 'quake', []),
  event(1, 100, 'failure', [0], [{ event: 0 }]),
  event(2, 100, 'failure', [2], [{ event: 0 }]),
  event(3, 150, 'failure', [1], [{ fact: 'A pump wears out.' }]),
];
const leftAfter = (log: ColonyEvent[], footing: Footing, years: number): number =>
  recordOf(log, footing).on(100 + years * YEAR)[0]?.left ?? 0;

describe('the traces of disasters', () => {
  it('are not there before their day, and lie at what was hit', () => {
    for (const [log, hit] of [
      [fire, 0],
      [impact, 1],
      [quake, 0],
    ] as const) {
      const traces = recordOf(log, moon);
      expect(traces.on(100)).toEqual([]);
      const lying = traces.on(130);
      expect(lying.length).toBeGreaterThan(0);
      const { x, z } = placements[hit]!;
      for (const trace of lying) {
        expect(trace.left).toBeCloseTo(1, 3);
        // A visitor who points at it learns what happened to this building.
        expect(trace.structure).toBe(hit);
        expect(Math.hypot(trace.x - x, trace.z - z)).toBeLessThan(25);
      }
    }
  });

  it('stay for good without air, and go within years where dust, rain, or snow falls', () => {
    for (const log of [fire, impact, quake])
      expect(leftAfter(log, moon, 1_000)).toBeGreaterThan(0.9);
    for (const footing of [mars, maren]) {
      expect(leftAfter(fire, footing, 0.2)).toBeGreaterThan(0.3);
      expect(leftAfter(fire, footing, 40)).toBe(0);
      // A hole is far deeper than a film of soot.
      expect(leftAfter(impact, footing, 5)).toBeGreaterThan(0.4);
      expect(leftAfter(quake, footing, 200)).toBe(0);
    }
  });

  it('open an old crack again in the same place, and do not dig it twice as deep', () => {
    const again = [
      ...quake,
      event(4, 500, 'quake', []),
      event(5, 500, 'failure', [0], [{ event: 4 }]),
    ];
    const traces = recordOf(again, maren);
    const [before] = traces.on(500) as [Lying];
    const after = traces.on(530);
    expect(after).toHaveLength(1);
    expect(after[0]!.left).toBeGreaterThan(before.left);
    expect(after[0]!.left).toBeLessThanOrEqual(1);
    expect(after[0]).toMatchObject({ x: before.x, z: before.z, chance: before.chance });
  });

  it('are the same on a day, whichever day was shown before', () => {
    const log = [...quake, event(4, 700, 'fire', [1]), event(5, 900, 'impact', [0])];
    const days = [90, 105, 130, 710, 920, 5_000];
    const [forward, back] = [recordOf(log, mars), recordOf(log, mars)];
    const there = days.map((day) => [forward.on(day), forward.keyOn(day)]);
    expect(
      days
        .toReversed()
        .map((day) => [back.on(day), back.keyOn(day)])
        .toReversed(),
    ).toEqual(there);
  });

  it('make way for whatever people build there', () => {
    const cleared = placements.map((p) => (p.structure === 1 ? { ...p, until: 900 } : p));
    const traces = recordOf(impact, moon, cleared);
    expect(traces.on(700)).toHaveLength(1);
    expect(traces.on(900)).toEqual([]);
  });

  it('throw blocks on open ground only, after the impact', () => {
    const { blocks } = recordOf(impact, moon);
    expect(blocks.length).toBeGreaterThan(3);
    for (const { from, structure, scale } of blocks) {
      expect(from).toBeGreaterThan(100);
      expect(structure).toBeNull();
      expect(scale).toBeLessThan(1.3);
    }
    expect(recordOf([...fire, ...quake], moon).blocks).toEqual([]);
  });
});
