import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { eventsOf } from '../../src/core/colony/colony.ts';
import { foundColony, runColony, stepColony } from '../../src/core/colony/engine.ts';
import { pastUntil } from '../../src/core/colony/past.ts';
import type { Storm } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { adopt, type Checkpoint } from '../../src/core/shared.ts';

const mars = runColony(createExperiment(findPreset('mars'), 791, {}, 100)).state;
const lonely = runColony(createExperiment(findPreset('trappist-1e'), 1, {}, 60)).state;

describe('the record of blows', () => {
  it('has a strength for every storm, quake, and flare of the log', () => {
    let blows = 0;
    for (const { environment, log } of [mars, lonely])
      for (const [kind, list] of [
        ['storm', environment.storms.map((storm) => ({ ...storm, day: storm.startDay }))],
        ['quake', environment.quakes],
        ['flare', environment.flares],
      ] as const) {
        const told = log.filter((event) => event.kind === kind);
        expect(list.map(({ event }) => event)).toEqual(told.map(({ id }) => id));
        expect(list.map(({ day }) => day)).toEqual(told.map(({ day }) => day));
        for (const { strength } of list) expect(strength).toBeGreaterThan(0.3);
        blows += list.length;
      }
    expect(blows).toBeGreaterThan(30);
  });

  it('keeps to itself how long a storm will last', () => {
    const context = foundColony(createExperiment(findPreset('mars'), 791, {}, 60));
    const { state } = context;
    let seen = 0;
    for (let step = 0; step < 1500; step += 1) {
      stepColony(context);
      if (!state.environment.storm) continue;
      const storms = pastUntil(state, state.clock.day).storms as Storm[];
      expect(storms.at(-1)!.endDay).toBeNull();
      expect(JSON.stringify(storms.at(-1))).not.toContain(String(state.environment.storm.endDay));
      seen += 1;
    }
    expect(seen).toBeGreaterThan(20);
  });

  it('says where every new field of water lies', () => {
    const context = foundColony(createExperiment(findPreset('mars'), 791, {}, 60));
    const { state } = context;
    // No preset uses up a field within a century, so here somebody else has taken the water.
    for (let step = 0; step < 100; step += 1) {
      state.site.waterTaken += 2e6;
      stepColony(context);
    }
    const { depositsOpened, fields } = state.site;
    const told = eventsOf(state, 'deposit').filter(({ text }) => text.includes('Miners open'));
    expect(fields.length).toBe(depositsOpened);
    expect(fields.length).toBeGreaterThan(2);
    expect(told.map(({ day }) => day)).toEqual(fields.map(({ day }) => day));
    for (const { text } of told)
      expect(text).toMatch(/new one \d+ meters to the (north|south|east|west)[a-z]*\.$/);
    fields.forEach(({ meters, degrees }, i) => {
      expect(degrees).toBeGreaterThanOrEqual(0);
      expect(degrees).toBeLessThan(360);
      const before = fields[i - 1];
      if (!before) return;
      expect(meters).toBeGreaterThan(before.meters);
      expect(Math.abs(degrees - before.degrees)).toBeGreaterThan(90);
    });
  });
});

describe('a colony of rules 19', () => {
  const file = new URL('../fixtures/shared-rules-19.json.gz', import.meta.url);
  const before = JSON.parse(gunzipSync(readFileSync(file)).toString()) as Checkpoint;
  const { state } = adopt(before, 'now');

  it('keeps the days of its blows, and does not make up how strong they were', () => {
    const { environment, log } = state;
    const told = log.filter(({ kind }) => kind === 'quake' || kind === 'flare');
    expect(told.length).toBeGreaterThan(0);
    const kept = [...environment.quakes, ...environment.flares];
    expect(kept.map(({ event }) => event).sort((a, b) => a - b)).toEqual(told.map(({ id }) => id));
    for (const { strength } of [...kept, ...environment.storms]) expect(strength).toBeNull();
    expect(state.site.fields).toEqual([]);
  });

  it('knows whether a great failure of the crops lies behind it', () => {
    const great = state.log.filter(({ kind, weight }) => kind === 'blight' && weight === 3);
    expect(state.farm.lastGreat).toBe(great.at(-1)?.day ?? null);
  });
});
