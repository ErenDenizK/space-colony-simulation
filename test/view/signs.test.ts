import { describe, expect, it } from 'vitest';
import { FLARE_OUTSIDE } from '../../src/core/colony/systems/environment.ts';
import { eventsOf } from '../../src/core/colony/colony.ts';
import { PARTS_RUN_OUT } from '../../src/core/colony/systems/maintenance.ts';
import { runColonyUntil } from '../../src/core/colony/engine.ts';
import type { ColonyState, Sample, Structure } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { planSettlement, type Placement } from '../../src/view/settlement.ts';
import { SignRecord, bedsAfter, levelOf, outdoorsOn } from '../../src/view/signs.ts';
import { ErrandRecord, RARE } from '../../src/view/errands.ts';
import { assignWindows, statusAt, windowLights } from '../../src/view/windows.ts';
import { MAX_LAMPS } from '../../src/view/objects/model.ts';
import { lived } from '../core/lived.ts';

const RATIONS = 'The council rations food.';

type Shares = Pick<Sample, 'lifeSupport' | 'farming' | 'industry'>;

/**
 * Ten workshops and ten greenhouses in rows, on a day when so much power reaches each group. The
 * first greenhouse has six tunnels and stands in front, where people see it.
 */
function town(power: (day: number) => Shares): SignRecord {
  const kinds = [
    ...Array<'workshop'>(10).fill('workshop'),
    ...Array<'greenhouse'>(10).fill('greenhouse'),
  ];
  const placements = kinds.flatMap((kind, i) =>
    Array.from({ length: i === 10 ? 6 : 1 }, (_, k) => ({
      kind,
      structure: i,
      x: 10 * (i % 10),
      z: 3 * k,
    })),
  );
  const structures = kinds.map((kind, id) => ({ id, kind, builtDay: 0, timeline: [] }));
  const history = Array.from({ length: 100 }, (_, i) => {
    const day = (i + 1) * 100;
    return { day, powerGeneration: 1, powerDemand: 1, ...power(day) };
  });
  return new SignRecord(
    { structures, history, farm: { past: [] } } as unknown as ColonyState,
    placements as unknown as Placement[],
  );
}

const mean = (list: readonly number[]): number =>
  list.reduce((sum, value) => sum + value, 0) / Math.max(1, list.length);

/** Colonies on imagined planets, with the plan of their towns. */
function real(index: number) {
  const { state } = lived(index);
  const { placements } = planSettlement(
    state.structures,
    () => ({ y: 0, steep: false }),
    'lanes',
    0,
    'x',
  );
  return { state, placements, signs: new SignRecord(state, placements) };
}

describe('lamps that go out in an order', () => {
  it('light as large a part of a row as there is power', () => {
    for (const left of [0, 0.2, 0.5, 0.77, 1]) {
      const lit = town(() => ({ lifeSupport: 1, farming: left, industry: left })).lit(5000);
      const levels = Array.from({ length: 25 }, (_, row) => lit.get(row)!);
      const [works, front, others] = [levels.slice(0, 10), levels.slice(10, 16), levels.slice(16)];
      for (const row of [works, front, others]) {
        expect(Math.abs(mean(row) - left)).toBeLessThan(0.09);
        // Those next to the homes keep their light the longest.
        for (let i = 1; i < row.length; i += 1) expect(row[i]).toBeLessThanOrEqual(row[i - 1]!);
      }
    }
    for (const rank of [0, 0.3, 1]) {
      expect(levelOf(rank, 0)).toBe(0);
      expect(levelOf(rank, 1)).toBe(1);
    }
  });

  it('burn in the lanterns on a deck only once the work is done', () => {
    const { state, signs } = real(0);
    const lantern = { kind: 'deck-lamp', structure: null, x: 0, z: 0 } as Placement;
    const at = (clock: number | null): number =>
      windowLights({
        placements: [lantern],
        structures: state.structures,
        stays: [],
        signs,
        populated: true,
        day: 3000,
        clock,
      })[0]!;
    expect(at(0.5)).toBe(0);
    expect(at(0.85)).toBeGreaterThan(0.2);
    // Where the star never sets, no hour of the day tells anybody to put them out.
    expect(at(null)).toBe(at(0.85));
  });

  it('take the works first, then the greenhouses, and the homes last', () => {
    const { state, placements } = real(0);
    const day = 3000;
    const stays = assignWindows(state.people, state.clock.day);
    const levels = (shares: Shares): Record<'works' | 'gardens' | 'homes', number> => {
      const history = state.history.map((sample) => ({ ...sample, ...shares }));
      const signs = new SignRecord({ ...state, history }, placements);
      const lights = windowLights({
        placements,
        structures: state.structures,
        stays,
        signs,
        populated: true,
        day,
        clock: null,
      });
      const full = windowLights({
        placements,
        structures: state.structures,
        stays,
        signs: new SignRecord({ ...state, history: [] }, placements),
        populated: true,
        day,
        clock: null,
      });
      const share = (kinds: readonly string[]): number => {
        const lamps = placements
          .flatMap(({ kind }, row) =>
            kinds.includes(kind)
              ? Array.from({ length: MAX_LAMPS }, (_, slot) => row * MAX_LAMPS + slot)
              : [],
          )
          .filter((lamp) => full[lamp]! > 0);
        expect(lamps.length).toBeGreaterThan(0);
        return mean(lamps.map((lamp) => lights[lamp]! / full[lamp]!));
      };
      return {
        works: share(['workshop', 'foundry']),
        gardens: share(['greenhouse']),
        homes: share(['house']),
      };
    };
    for (const shares of [
      { lifeSupport: 1, farming: 1, industry: 0.5 },
      { lifeSupport: 1, farming: 0.6, industry: 0 },
      { lifeSupport: 0.9, farming: 0.2, industry: 0.1 },
      { lifeSupport: 0.5, farming: 0, industry: 0 },
    ]) {
      const { works, gardens, homes } = levels(shares);
      expect(works).toBeLessThanOrEqual(gardens + 1e-6);
      expect(gardens).toBeLessThanOrEqual(homes + 1e-6);
    }
    expect(levels({ lifeSupport: 1, farming: 1, industry: 0 })).toEqual({
      works: 0,
      gardens: 1,
      homes: 1,
    });
  });

  it('do not jump, and do not blink', () => {
    let switches = 0;
    let widest = 0;
    let lampYears = 0;
    for (let i = 0; i < 8; i += 1) {
      const { state, placements, signs } = real(i);
      const works = new Map(
        placements.flatMap(({ kind, structure }, row): [number, Structure][] =>
          kind === 'workshop' ? [[row, state.structures[structure!]!]] : [],
        ),
      );
      let last = signs.lit(0);
      for (let day = 10; day < state.outcome!.day; day += 10) {
        const now = signs.lit(day);
        let moved = 0;
        let standing = 0;
        for (const [row, level] of now) {
          const workshop = works.get(row);
          if (workshop && ['working', 'broken'].includes(statusAt(workshop, day))) {
            lampYears += 10 / 365;
            if (level > 0.5 !== last.get(row)! > 0.5) switches += 1;
          }
          // Ruins keep their number in the row, but have no lamps.
          const status = statusAt(state.structures[placements[row]!.structure!]!, day);
          if (status === 'unbuilt' || status === 'ruined') continue;
          standing += 1;
          widest = Math.max(widest, Math.abs(level - last.get(row)!));
          // What breaks goes dark for a reason. The others must not move with it.
          const { timeline } = state.structures[placements[row]!.structure!]!;
          const broke = timeline.some(
            (change, i) =>
              change.status === 'broken' &&
              change.day < day &&
              day < (timeline[i + 1]?.day ?? Infinity) + 60,
          );
          if (!broke) moved += level - last.get(row)!;
        }
        expect(Math.abs(moved) / Math.max(5, standing)).toBeLessThan(0.08);
        last = now;
      }
    }
    expect(widest).toBeLessThan(0.5);
    // Read raw, each lamp would switch about sixteen times in a hundred years.
    expect((100 * switches) / lampYears).toBeLessThan(8);
  });

  it('are the same whether time runs forward or backward', () => {
    const { signs } = real(1);
    const forward = [1000, 2000, 3000].map((day) => [...signs.lit(day)]);
    const backward = [3000, 2000, 1000].map((day) => [...signs.lit(day)]);
    expect(backward.reverse()).toEqual(forward);
  });
});

describe('sick beds', () => {
  const blight = { source: 7, event: 7, share: 0.5, startDay: 1000, endDay: 1150 };
  const ranks = Array.from({ length: 20 }, (_, i) => (i + 0.5) / 20);

  it('turn to straw as far as the harvest is lost, are cut, and grow back', () => {
    const sum = (day: number, part: 'straw' | 'bare'): number =>
      mean(ranks.map((rank) => bedsAfter(blight, rank, day)[part]));
    expect(sum(1000, 'straw')).toBe(0);
    expect(sum(1060, 'straw')).toBeCloseTo(0.5, 1);
    expect(sum(1060, 'bare')).toBe(0);
    expect(sum(1150, 'bare')).toBeCloseTo(0.5, 1);
    expect(sum(1210, 'straw')).toBe(0);
    expect(sum(1210, 'bare')).toBeGreaterThan(0.1);
    expect(sum(1270, 'bare')).toBe(0);
  });

  it('never jump', () => {
    for (const rank of ranks) {
      let last = bedsAfter(blight, rank, 999);
      for (let day = 1000; day < 1300; day += 1) {
        const now = bedsAfter(blight, rank, day);
        // Whoever stops the time sees every day.
        expect(Math.abs(now.straw - last.straw)).toBeLessThan(0.25);
        expect(Math.abs(now.bare - last.bare)).toBeLessThan(0.25);
        last = now;
      }
    }
  });

  it('dark ones, or wrecks mostly show months before the council rations food', () => {
    let rations = 0;
    let warned = 0;
    for (let i = 0; i < 8; i += 1) {
      const { state, placements, signs } = real(i);
      const gardens = placements.flatMap(({ kind }, row) => (kind === 'greenhouse' ? [row] : []));
      for (const { day, text } of state.log) {
        if (text !== RATIONS) continue;
        rations += 1;
        const lit = signs.lit(day - 100);
        const beds = signs.beds(day - 100);
        const fell = (row: number): number =>
          state.structures[placements[row]!.structure!]!.timeline.find(
            ({ status }) => status === 'ruined',
          )?.day ?? Infinity;
        // Wrecks of the last five years count. An older one is no sign of what comes now.
        const known = gardens.filter(
          (row) =>
            state.structures[placements[row]!.structure!]!.builtDay <= day - 100 &&
            fell(row) > day - 100 - 5 * 365,
        );
        const lost = known.map((row) => {
          if (fell(row) <= day - 100) return 1;
          const { straw, bare } = beds.get(row) ?? { straw: 0, bare: 0 };
          return Math.max(1 - lit.get(row)!, straw, bare);
        });
        // In a town with ten greenhouses, one that is dark or gone is a sign.
        if (mean(lost) > 0.09) warned += 1;
      }
    }
    expect(rations).toBeGreaterThan(5);
    expect(warned / rations).toBeGreaterThan(0.5);
  });
});

describe('days on which people stay in', () => {
  const quiet = { log: [], environment: { storms: [] } } as unknown as ColonyState;
  const logged = (
    ...log: [day: number, kind: string, weight: number, text?: string][]
  ): ColonyState =>
    ({
      ...quiet,
      log: log.map(([day, kind, weight, text]) => ({ day, kind, weight, text })),
    }) as unknown as ColonyState;

  it('are those after a flare, in a deep storm, and in an outbreak', () => {
    expect(outdoorsOn(quiet, 100)).toBe(1);
    const flare = logged([100, 'flare', 1, FLARE_OUTSIDE]);
    expect([99, 100, 104, 105].map((day) => outdoorsOn(flare, day))).toEqual([1, 0, 0, 1]);
    const harmless = 'The star flares. Lights dim, and machines behave strangely.';
    expect(outdoorsOn(logged([100, 'flare', 1, harmless]), 101)).toBe(1);
    const plague = logged([100, 'outbreak', 2], [200, 'outbreak-ended', 0]);
    expect([99, 150, 200].map((day) => outdoorsOn(plague, day))).toEqual([1, 0.4, 1]);
    expect(outdoorsOn(logged([100, 'outbreak', 1]), 150)).toBe(1);
    const storm = (opticalDepth: number): ColonyState =>
      ({
        ...quiet,
        environment: { storms: [{ startDay: 100, endDay: 160, opticalDepth }] },
      }) as unknown as ColonyState;
    expect(outdoorsOn(storm(0.8), 130)).toBe(1);
    expect(outdoorsOn(storm(2.5), 130)).toBeCloseTo(0.5, 5);
    expect(outdoorsOn(storm(6), 130)).toBe(0);
  });

  it('are all days under a giant whose rays keep people below', () => {
    const planet = Array.from({ length: 40 }, (_, i) => generatePlanet(i + 1)).find(
      ({ parameters }) => derivePlanet(parameters).site.outsideShare < 0.3,
    )!;
    const { state, facts } = runColonyUntil(createExperiment(planet, 1), 400);
    expect(state.log.map(({ text }) => text).join()).toContain('People stay below');
    const { outsideShare } = facts.site;
    const errands = new ErrandRecord(state, []);
    for (const day of [100, 200, 390]) {
      expect(outdoorsOn(state, day, outsideShare)).toBe(0);
      for (const clock of [0.33, 0.5, 0.78]) {
        const out = errands.on(day, clock, outdoorsOn(state, day, outsideShare)).errands;
        expect(out.filter(({ kind }) => !RARE.has(kind))).toEqual([]);
      }
    }
    // Where nobody may work outside for long, fewer people walk, and a plague makes them fewer still.
    expect(outdoorsOn(quiet, 100, 0.6)).toBeCloseTo(0.6, 5);
    expect(outdoorsOn(logged([100, 'outbreak', 2]), 150, 0.5)).toBeCloseTo(0.2, 5);
  });
});

describe('the shelves for spare parts', () => {
  it('are half empty by the time the log says that parts run out, and never jump', () => {
    const left: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      const { state } = lived(i);
      const signs = new SignRecord(state, []);
      const first = eventsOf(state, 'shortage').find(({ text }) => text === PARTS_RUN_OUT);
      if (first) left.push(signs.stores(first.day));
      let last = signs.stores(0);
      let widest = 0;
      for (let day = 25; day <= state.clock.day; day += 25) {
        const now = signs.stores(day);
        widest = Math.max(widest, Math.abs(now - last));
        last = now;
      }
      expect(widest).toBeLessThan(0.2);
    }
    expect(left.length).toBeGreaterThan(1);
    expect(mean(left)).toBeLessThan(0.5);
  });
});

describe('the workshop beside the homes', () => {
  it('goes on in the evening while there is power, and then goes dark', () => {
    const { state, placements } = real(0);
    const day = 3000;
    const workshops = placements.flatMap(({ kind, structure }, row) =>
      kind === 'workshop' && statusAt(state.structures[structure!]!, day) === 'working'
        ? [row]
        : [],
    );
    expect(workshops.length).toBeGreaterThan(0);
    const evening = (industry: number): number => {
      const power = { lifeSupport: 1, farming: 1, industry };
      const history = state.history.map((sample) => ({ ...sample, ...power }));
      const signs = new SignRecord({ ...state, history }, placements);
      const { structures } = state;
      const inputs = { placements, structures, stays: [], signs, populated: true, day };
      return windowLights({ ...inputs, clock: 0.8 })[workshops[0]! * MAX_LAMPS]!;
    };
    expect(evening(1)).toBeGreaterThan(0.5);
    expect(evening(0.75)).toBeLessThan(evening(1));
    expect(evening(0.75)).toBeGreaterThan(0);
    expect(evening(0.6)).toBe(0);
  });
});

describe('a dark day', () => {
  it('leaves a lamp in every home for whoever is out, by day only and only with people', () => {
    const { state, placements } = real(0);
    const day = 3000;
    const { structures } = state;
    const signs = new SignRecord(state, placements);
    const stays = assignWindows(state.people, state.clock.day);
    const inputs = { placements, structures, stays, signs, populated: true, day };
    const homes = placements.flatMap(({ kind }, row) => (kind === 'house' ? [row] : []));
    const lit = (clock: number, gloom: number): number => {
      const lights = windowLights({ ...inputs, clock, gloom });
      return homes.filter((row) => lights[row * MAX_LAMPS]! > 0).length;
    };
    const lived = new Set(
      stays.filter(({ from, to }) => day >= from && day < to).map(({ house }) => house),
    );
    expect(lit(0.5, 1)).toBeGreaterThan(lit(0.5, 0));
    expect(lit(0.5, 1)).toBeLessThanOrEqual(lived.size);
    expect(lit(0.95, 1)).toBe(lit(0.95, 0));
  });
});
