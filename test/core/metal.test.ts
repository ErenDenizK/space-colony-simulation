import { describe, expect, it } from 'vitest';
import { STRUCTURE_TYPES } from '../../src/core/colony/content.ts';
import { foundColony, runColony, stepColony } from '../../src/core/colony/engine.ts';
import { endHalt, haltBuilding, metalInStore, metalShare } from '../../src/core/colony/metal.ts';
import { traceCauses } from '../../src/core/colony/report.ts';
import { PARTS_RUN_OUT } from '../../src/core/colony/systems/maintenance.ts';
import type { ColonyContext } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS, findPreset } from '../../src/core/planet/presets.ts';

/** A town on Titan to which no ship will ever come. */
const CUT_OFF = {
  ...createExperiment(findPreset('titan'), 2, { crew: 60, cargoTonnes: 500 }, 45),
  interventions: [{ kind: 'end-ships' as const, day: 5 }],
};

/** All metal that a town could still use, in kilograms: in store and in what stands or is built. */
function allMetal({ state }: ColonyContext): number {
  const upright = state.structures.filter(({ status }) => status !== 'ruined');
  return [...upright, ...state.projects].reduce(
    (sum, { kind }) => sum + STRUCTURE_TYPES[kind].parts * metalShare(state),
    metalInStore(state),
  );
}

describe('the nearest rock', () => {
  it('is out of reach in the clouds, on ice as deep as that of Titan, and under a deep sea', () => {
    const far = (id: string) => derivePlanet(findPreset(id).parameters).farRock;
    expect(far('titan')!.through).toBe('ice');
    expect(far('titan')!.kilometers).toBeGreaterThan(450);
    expect(far('titan')!.kilometers).toBeLessThan(550);
    expect(far('venus')).toEqual({ through: 'air', kilometers: 54 });
    for (const { id, parameters, name } of PRESETS) {
      if (id === 'undine') expect(derivePlanet(parameters).farRock!.through).toBe('sea');
      else if (id !== 'titan' && id !== 'venus')
        expect(derivePlanet(parameters).farRock, name).toBeNull();
    }
  });

  it('is under every town that has land beside it', () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const { parameters } = generatePlanet(seed);
      const { farRock, site, iceBedrock, landless } = derivePlanet(parameters);
      if (site.kind === 'floating' || iceBedrock || landless)
        expect(farRock, String(seed)).not.toBeNull();
      else if (parameters.waterCoverage < 0.9) expect(farRock, String(seed)).toBeNull();
    }
  });
});

describe('metal on a world with rock', () => {
  it('is no question, and wrecks stay where they fell', () => {
    const { state } = runColony(createExperiment(findPreset('mars'), 1, {}, 30));
    expect(state.metal).toBeNull();
    expect(state.stocks.scrap).toBe(0);
    expect(state.structures.every(({ clearedDay }) => clearedDay === null)).toBe(true);
    expect(state.history.every(({ metalShare }) => metalShare === null)).toBe(true);
  });
});

describe('metal without rock', () => {
  const town = foundColony(CUT_OFF);
  const { state } = town;
  const lying: string[] = [];
  let risen = 0;
  while (!state.outcome) {
    const before = allMetal(town);
    stepColony(town);
    if (state.outcome) break;
    // A wreck no longer counts as standing, so what it gives back is new to the count.
    const back = state.structures
      .filter(({ clearedDay }) => clearedDay === state.clock.day)
      .reduce((sum, { kind }) => sum + STRUCTURE_TYPES[kind].parts, 0);
    risen = Math.max(risen, allMetal(town) - before - back);
    for (const { status, clearedDay, timeline, kind, number } of state.structures) {
      const { day } = timeline.at(-1)!;
      if (status !== 'ruined' || clearedDay !== null || kind === 'reactor') continue;
      if (state.clock.day - day > 420) lying.push(`${kind} ${number}`);
    }
  }

  it('never grows when no ship comes', () => {
    expect(state.supply.shipsArrived).toBe(0);
    // A building that is taken apart gives some of its parts back to the stores on that day.
    expect(risen).toBeLessThan(2_500);
    const shares = state.history.map(({ metalShare }) => metalShare!);
    for (const [i, share] of shares.entries())
      expect(share).toBeLessThanOrEqual(shares[i - 1] ?? 1);
    expect(shares.at(-1)).toBeLessThan(0.7);
  });

  it('is taken out of every wreck, so that none lies there for long', () => {
    const gone = state.structures.filter(({ clearedDay }) => clearedDay !== null);
    expect(gone.length).toBeGreaterThan(0);
    expect(lying).toEqual([]);
    const told = state.log.filter(({ kind }) => kind === 'cleared').map((e) => e.structures[0]);
    expect(new Set(told)).toEqual(new Set(gone.map(({ id }) => id)));
    expect(told).toHaveLength(gone.length);
  });

  it('is told to be scarce before the spare parts run out', () => {
    const first = state.log.slice(0, 6).find(({ text }) => text.startsWith('There is no rock'));
    expect(first?.day).toBe(0);
    const scarce = state.log.findIndex(({ text }) => text.startsWith('Metal is getting scarce'));
    const out = state.log.findIndex(({ text }) => text === PARTS_RUN_OUT);
    expect(scarce).toBeGreaterThan(0);
    if (out >= 0) expect(scarce).toBeLessThan(out);
  });

  it('stops the council only on days when it begins nothing', () => {
    const on = (day: number) => state.log.filter((event) => event.day === day);
    const stops = state.log.filter(({ text }) => text.startsWith('The council stops building'));
    expect(stops.length).toBeGreaterThan(0);
    for (const { day } of stops)
      expect(on(day).filter(({ text }) => text.includes('decides to build'))).toEqual([]);
  });

  it('is scarce because of whoever ended the ships', () => {
    const venus = createExperiment(findPreset('venus'), 1, {}, 5);
    const { state } = runColony({ ...venus, interventions: [{ kind: 'end-ships', day: 1090 }] });
    const scarce = state.log.find(({ text }) => text.startsWith('Metal is getting scarce'))!;
    const chain = traceCauses(state, scarce.id).map(({ text }) => text);
    expect(chain).toContain('The program ends. No more ships will come.');
  });

  it('keeps the council waiting while a ship is still to come', () => {
    const context = foundColony(createExperiment(findPreset('titan'), 1));
    expect(context.state.supply.nextShipDay).not.toBeNull();
    const last = () => context.state.log.at(-1)!.text;
    haltBuilding(context, 1000);
    expect(last()).toBe('The council waits for the next ship before it builds again.');
    const told = context.state.log.length;
    haltBuilding(context, 1000);
    expect(context.state.log).toHaveLength(told);
    context.state.supply.nextShipDay = null;
    haltBuilding(context, 1000);
    expect(last()).toMatch(/^The council stops building/);
    // Without ships, a little metal more does not end it, but full stores do.
    endHalt(context, metalInStore(context.state));
    expect(context.state.metal!.halted).not.toBeNull();
    endHalt(context, 0);
    expect(context.state.metal!.halted).toBeNull();
  });

  it('does not end because the last foundry was taken apart for a workshop', () => {
    // Such a town once had scrap for seventy tonnes of parts, and nothing to mix into them.
    const { state } = runColony(createExperiment(generatePlanet(6), 1));
    expect(state.metal).not.toBeNull();
    for (const { kind, timeline } of state.structures) {
      if (kind !== 'foundry' || timeline.at(-1)!.ending !== 'taken apart') continue;
      const { day } = timeline.at(-1)!;
      const others = state.structures.filter((other) => {
        const end = other.timeline.at(-1)!;
        const upright = other.status !== 'ruined' || end.day > day;
        return other.kind === 'foundry' && other.timeline[0]!.day <= day && upright;
      });
      expect(others.length).toBeGreaterThan(0);
    }
  });
});
