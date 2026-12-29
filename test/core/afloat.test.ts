import { describe, expect, it } from 'vitest';
import { jointWork, stormWind } from '../../src/core/colony/afloat.ts';
import { foundColony, runColony, stepColony } from '../../src/core/colony/engine.ts';
import { structureName } from '../../src/core/colony/colony.ts';
import { SLOTS, slotsOf } from '../../src/core/colony/honeycomb.ts';
import type { ColonyState } from '../../src/core/colony/types.ts';
import { traceCauses } from '../../src/core/colony/report.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS, findPreset } from '../../src/core/planet/presets.ts';

const UNDINE = findPreset('undine');
const facts = derivePlanet(UNDINE.parameters);
const work = (wind: number, row = 0, gravity = 9.81): number =>
  jointWork({ ...facts, gravity }, wind, row);

describe('waves at the joints of a raft', () => {
  it('wear them out with the wind, up to a point where the waves only get longer', () => {
    expect(work(16) / work(7)).toBeGreaterThan(50);
    expect(work(29) / work(16)).toBeLessThan(3);
    expect(work(0)).toBe(0);
  });

  it('load them more where everything weighs more', () => {
    expect(work(20, 0, 14) / work(20, 0, 6)).toBeGreaterThan(8);
  });

  it('hardly reach the second row, and the third even less', () => {
    for (const wind of [10, 16, 25]) {
      expect(work(wind, 1)).toBeLessThan(work(wind) / 4);
      expect(work(wind, 2)).toBeLessThan(work(wind, 1) / 3);
    }
  });

  it('come from a storm that has a hardest wind', () => {
    expect(stormWind(9, 1)).toBeCloseTo(16.2);
    expect(stormWind(30, 2.8)).toBe(35);
    expect(stormWind(40, 1)).toBe(40);
  });
});

/** What a state must keep true about its rafts. */
function checkRafts(state: ColonyState): void {
  const floating = state.structures.filter(
    ({ kind, status }) => kind === 'raft' && status !== 'ruined',
  );
  expect(new Set(floating.map(({ cell }) => cell)).size).toBe(floating.length);
  const used = new Map<number, number>();
  for (const one of state.structures) {
    if (one.kind === 'raft') {
      expect(one.raft).toBeNull();
      expect(one.cell).not.toBeNull();
      continue;
    }
    expect(one.cell).toBeNull();
    const raft = state.structures[one.raft!]!;
    expect(raft.kind).toBe('raft');
    if (one.sunkDay !== null) expect(raft.sunkDay).toBe(one.sunkDay);
    // What had been cleared away before the raft went down did not go down with it.
    else if (raft.sunkDay !== null) expect(one.clearedDay).toBeLessThanOrEqual(raft.sunkDay);
    else if (one.clearedDay === null)
      used.set(raft.id, (used.get(raft.id) ?? 0) + slotsOf(one.kind));
  }
  for (const [raft, slots] of used) expect(slots, `raft ${raft}`).toBeLessThanOrEqual(SLOTS);
}

/** How many workshops, foundries, clinics, and schools each raft carries that has one. */
function hallsByRaft(state: ColonyState): number[] {
  const halls = new Map<number, number>();
  for (const { kind, raft, clearedDay, sunkDay } of state.structures) {
    if (!['workshop', 'foundry', 'clinic', 'school'].includes(kind)) continue;
    if (raft === null || clearedDay !== null || sunkDay !== null) continue;
    halls.set(raft, (halls.get(raft) ?? 0) + 1);
  }
  return [...halls.values()];
}

describe('a town at sea', () => {
  const landed = foundColony(createExperiment(UNDINE, 3)).state;
  const town = foundColony(createExperiment(UNDINE, 3));
  const { state } = town;

  it('gives every building its place on a raft that floats, its whole life long', () => {
    checkRafts(landed);
    while (!state.outcome) {
      stepColony(town);
      if (state.clock.step % 90 !== 0) continue;
      checkRafts(state);
      expect(Math.max(0, ...hallsByRaft(state))).toBeLessThanOrEqual(2);
    }
    checkRafts(state);
    expect(state.structures.filter(({ kind }) => kind === 'raft').length).toBeGreaterThan(5);
  });

  it('steps onto the first raft, and puts the first house in the middle', () => {
    expect(landed.afloat!.waveMeters).toBeGreaterThan(1);
    expect(landed.structures[0]).toMatchObject({ kind: 'raft', cell: 0 });
    expect(landed.structures.find(({ kind }) => kind === 'house')!.raft).toBe(0);
    expect(landed.log[0]!.text).toContain('step onto the first raft');
  });

  it('lands its workshops, its foundry, and its clinic on different rafts', () => {
    // A work crew: children need a school as well, and then there are more halls than rafts.
    for (let seed = 1; seed <= 6; seed += 1) {
      const { state } = foundColony(
        createExperiment(UNDINE, seed, { crew: 60, cargoTonnes: 600, party: 'crew' }),
      );
      const halls = hallsByRaft(state);
      expect(halls.length).toBeGreaterThan(3);
      expect(Math.max(...halls)).toBe(1);
    }
  });

  it('loses a raft in a storm only after one of its joints has broken', () => {
    const lost = state.log.filter(({ text }) => text.includes('tears loose and sinks'));
    expect(lost.length).toBeGreaterThan(0);
    for (const { causes, structures } of lost) {
      const [first] = causes;
      const joint = state.log[(first as { event: number }).event]!;
      expect(joint.text).toMatch(/^A joint of Raft \d+ breaks/);
      expect(joint.structures).toContain(structures[0]);
    }
  });

  it('never gets back what went down', () => {
    for (const { sunkDay, status, clearedDay, timeline } of state.structures) {
      if (sunkDay === null) continue;
      expect(status).toBe('ruined');
      expect(clearedDay).toBeNull();
      expect(timeline.at(-1)!.day).toBeLessThanOrEqual(sunkDay);
    }
  });
});

describe('a town that older rules had put on ground that is not there', () => {
  it('finds itself on rafts, and lives on', () => {
    const maren = findPreset('maren');
    const drowned = { ...maren.parameters, waterCoverage: 1, waterShare: 0.01 };
    const context = foundColony(createExperiment(maren, 1));
    context.experiment.planet = { ...maren, parameters: drowned };
    context.facts = derivePlanet(drowned);
    expect(context.facts.site.kind).toBe('sea');
    const told = context.state.log.length;
    stepColony(context);
    checkRafts(context.state);
    expect(context.state.afloat).not.toBeNull();
    expect(context.state.log.slice(told).filter(({ text }) => /raft/i.test(text))).toEqual([]);
    for (let i = 0; i < 200; i += 1) stepColony(context);
    checkRafts(context.state);
  });
});

describe('a town on land or in the air', () => {
  it('knows nothing of rafts', () => {
    for (const planet of PRESETS) {
      if (planet.id === 'undine') continue;
      const context = runColony(createExperiment(planet, 1, {}, 3));
      expect(context.facts.site.kind, planet.name).not.toBe('sea');
      expect(context.state.afloat, planet.name).toBeNull();
      for (const { kind, raft, cell, sunkDay } of context.state.structures)
        expect([kind === 'raft', raft, cell, sunkDay]).toEqual([false, null, null, null]);
    }
  });
});

describe('the log of a town at sea that died', () => {
  // A work crew, whose towns were counted. None that landed with so little for so many has lived
  // for a century yet.
  const { state } = runColony(
    createExperiment(UNDINE, 4, { crew: 60, cargoTonnes: 240, party: 'crew' }),
  );

  it('leads back to a raft or to the metal', () => {
    expect(state.outcome!.kind).toBe('died-out');
    const trail = traceCauses(state, state.outcome!.event).map(({ text }) => text);
    expect(trail.join(' ')).toMatch(/Raft \d+ .*sinks|ship is used up|no rock here/);
  });

  it('says that a third of the ship is gone when it is', () => {
    const told = state.log.find(({ text }) => text.startsWith('A third of the ship is gone'))!;
    const after = state.history.find(({ day }) => day >= told.day)!;
    const before = state.history.findLast(({ day }) => day < told.day)!;
    expect(before.metalShare!).toBeGreaterThan(2 / 3);
    expect(after.metalShare!).toBeLessThanOrEqual(2 / 3);
    expect(after.metalShare!).toBeGreaterThan(0.55);
  });

  it('names whatever went down with a raft', () => {
    for (const { kind, text, structures } of state.log) {
      if (kind !== 'abandoned' || !text.includes('sinks')) continue;
      const [raft, ...cargo] = structures;
      expect(text).toContain(structureName(state.structures[raft!]!));
      for (const id of cargo) {
        const one = state.structures[id]!;
        if (one.timeline.at(-1)!.ending === 'sunk') expect(text).toContain(structureName(one));
      }
    }
  });
});
