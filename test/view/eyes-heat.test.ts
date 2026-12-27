import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { climateKilowatts } from '../../src/core/colony/systems/power.ts';
import type { ColonyState } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import {
  groundWarmth,
  HeatRecord,
  keptWarm,
  outsideAt,
  supplyOf,
  throughPane,
  type Warmth,
} from '../../src/view/eyes/heat.ts';
import { planSettlement, type Placement } from '../../src/view/settlement.ts';
import { SignRecord } from '../../src/view/signs.ts';
import { SKIN } from '../../src/view/warmth.ts';

const GLASS = 5;

function townOn(
  id: string,
  years = 12,
): {
  facts: ReturnType<typeof derivePlanet>;
  state: ColonyState;
  placements: Placement[];
  heat: (state?: ColonyState) => HeatRecord;
} {
  const planet = findPreset(id);
  const facts = derivePlanet(planet.parameters);
  const { state } = runColony(createExperiment(planet, 1, {}, years));
  const level = (): { y: number; steep: boolean } => ({ y: 0, steep: false });
  const { placements } = planSettlement(state.structures, level, 'yards', 0, id);
  const heat = (of = state): HeatRecord =>
    new HeatRecord(of, facts, placements, new SignRecord(of, placements), ({ kind }) => ({
      glass: kind === 'house' ? GLASS : 0,
      width: 10,
      depth: 8,
    }));
  return { facts, state, placements, heat };
}

const titan = townOn('titan');
const DAY = 10 * 365;

/** The rows of all working houses on a day. */
function houses({ state, placements }: typeof titan, rows: readonly Warmth[], day = DAY): Warmth[] {
  return placements.flatMap(({ kind, structure }, row) => {
    if (kind !== 'house' || structure === null) return [];
    const { builtDay, timeline } = state.structures[structure]!;
    const now = timeline.findLast((change) => change.day <= day)?.status ?? 'working';
    const calm = timeline.every((change) => change.day > day || day - change.day > 400);
    return builtDay < day - 400 && now === 'working' && calm ? [rows[row]!] : [];
  });
}

describe('warmth that leaves a house', () => {
  it('adds up to what the simulation spends on it, panes and walls together', () => {
    const { rows } = titan.heat().at(DAY, 0.5);
    const outside = outsideAt(titan.facts, DAY, null);
    const all = 1000 * climateKilowatts(outside.temperatureKelvin, titan.facts.site.airDensity);
    const known = houses(titan, rows);
    expect(known.length).toBeGreaterThan(3);
    for (const { wall, pane } of known) {
      expect(wall * SKIN + pane * GLASS).toBeGreaterThan(0.9 * all);
      expect(wall * SKIN + pane * GLASS).toBeLessThanOrEqual(all * 1.0001);
    }
  });

  it('is largest where the air is cold and dense', () => {
    const undine = townOn('undine');
    const one = houses(titan, titan.heat().at(DAY, 0.5).rows)[0]!;
    const mild = houses(undine, undine.heat().at(DAY, 0.5).rows)[0]!;
    expect(one.wall).toBeGreaterThan(20 * Math.abs(mild.wall));
    expect(one.pane).toBeGreaterThan(one.wall);
  });

  it('ends some weeks after its heater breaks, and nobody has to be told', () => {
    const { state, placements, heat } = titan;
    const row = placements.findIndex(
      ({ kind, structure }) => kind === 'house' && state.structures[structure!]!.builtDay <= 0,
    );
    const broken = structuredClone(state);
    broken.structures[placements[row]!.structure!]!.timeline = [{ day: DAY, status: 'broken' }];
    const at = (day: number): Warmth => heat(broken).at(day, 0.5).rows[row]!;
    const before = at(DAY - 1);
    expect(before.wall).toBeGreaterThan(10);
    expect(at(DAY + 3).wall).toBeLessThan(before.wall);
    expect(at(DAY + 3).wall).toBeGreaterThan(0.3 * before.wall);
    expect(at(DAY + 120).wall).toBeLessThan(0.02 * before.wall);
    const cold = outsideAt(titan.facts, DAY, null).temperatureKelvin;
    expect(before.roomKelvin).toBeCloseTo(292, 0);
    expect(at(DAY + 120).roomKelvin - cold).toBeLessThan(0.02 * (before.roomKelvin - cold));
  });
});

describe('a town that freezes', () => {
  it('has no warm house on the days on which people die of cold', () => {
    const mars = townOn('mars', 4);
    const cold = mars.state.log.filter(
      ({ kind, people }) =>
        kind === 'death' && people.some((id) => mars.state.people[id]!.end?.cause === 'cold'),
    );
    expect(cold.length).toBeGreaterThan(0);
    const record = mars.heat();
    for (const { day } of cold) {
      const { rows } = record.at(day, 0.5);
      const outside = outsideAt(mars.facts, day, null);
      const all = 1000 * climateKilowatts(outside.temperatureKelvin, mars.facts.site.airDensity);
      mars.placements.forEach(({ kind }, row) => {
        if (kind === 'house') expect(rows[row]!.wall * SKIN).toBeLessThan(0.62 * all);
      });
    }
  });

  it('is short of exactly what the record misses', () => {
    const { state } = townOn('mars', 4);
    const spans = supplyOf(state);
    let from = 0;
    for (const { day, lifeSupport } of state.history) {
      const mean = spans.reduce(
        (sum, one) =>
          sum + (one.level ?? 1) * Math.max(0, Math.min(day, one.to) - Math.max(from, one.from)),
        0,
      );
      // A frost never leaves more than the share below which people freeze.
      expect(mean / (day - from)).toBeLessThanOrEqual(lifeSupport + 1e-6);
      expect(mean / (day - from)).toBeGreaterThan(lifeSupport - 0.4);
      from = day;
    }
  });
});

describe('the parts of the answer', () => {
  it('cools and warms by the same clock', () => {
    const spans = [
      { from: 0, to: 100 },
      { from: 130, to: 1000 },
    ];
    expect(keptWarm(spans, 50, 10)).toBeCloseTo(1, 6);
    expect(keptWarm(spans, 110, 10)).toBeCloseTo(Math.exp(-1), 6);
    expect(keptWarm(spans, 130, 10)).toBeCloseTo(Math.exp(-3), 6);
    expect(keptWarm(spans, 200, 10)).toBeGreaterThan(0.99);
    expect(keptWarm(spans, -5, 10)).toBe(0);
  });

  it('knows the hour where a day has one', () => {
    const { parameters } = findPreset('mars');
    const mars = derivePlanet(parameters);
    const noon = outsideAt(mars, 300, 0.56).temperatureKelvin;
    const night = outsideAt(mars, 300, 0.06).temperatureKelvin;
    expect(noon - night).toBeCloseTo(mars.site.temperatureSwingKelvin, 6);
    const still = derivePlanet(findPreset('trappist-1e').parameters);
    expect(outsideAt(still, 300, 0.1)).toEqual(outsideAt(still, 300, 0.6));
  });

  it('lets warmth in where it is hotter outside than in the room', () => {
    const outside = { temperatureKelvin: 320, pressureBar: 0.6, windMetersPerSecond: 1 };
    expect(throughPane(292, outside)).toBeLessThan(0);
    expect(throughPane(292, { ...outside, temperatureKelvin: 292 })).toBeCloseTo(0, 6);
  });

  it('keeps the land dark where nothing warms it, and brightest at the source', () => {
    const outside = { temperatureKelvin: 46, pressureBar: 0.05, windMetersPerSecond: 2 };
    const ground = groundWarmth({
      outside,
      sources: [{ x: 10, z: -20, watts: 3e5, wall: 900, width: 6, depth: 6, heading: 0.4 }],
    });
    const { half, size, values } = ground;
    const at = (x: number, z: number): number => {
      const cell = (value: number): number => Math.floor(((value + half) / (2 * half)) * size);
      return values[cell(z) * size + cell(x)]!;
    };
    expect(at(10, -20)).toBeGreaterThan(at(25, -20));
    expect(at(25, -20)).toBeGreaterThan(at(45, -20));
    expect(at(half - 1, half - 1)).toBe(0);
    expect(groundWarmth({ outside, sources: [] }).values.every((value) => value === 0)).toBe(true);
  });
});
