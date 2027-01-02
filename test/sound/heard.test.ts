import { describe, expect, it } from 'vitest';
import { runColonyUntil } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { Hearing, type Hearer, type TownNow } from '../../src/view/heard.ts';
import { planSettlement } from '../../src/view/settlement.ts';
import { probeOf } from '../../src/view/ground-probe.ts';
import { SignRecord } from '../../src/view/signs.ts';
import { assignWindows, windowLights } from '../../src/view/windows.ts';
import { buildWorld, terrainOf } from '../../src/view/world.ts';

const planet = findPreset('maren');
const facts = derivePlanet(planet.parameters);
const world = buildWorld(planet, 24);
const terrain = terrainOf(world);
const { state } = runColonyUntil(createExperiment(planet, 1), 8 * DAYS_PER_YEAR);
const { placements } = planSettlement(
  state.structures,
  probeOf(world, terrain),
  'lanes',
  world.front,
  planet.id,
);
const signs = new SignRecord(state, placements);
const stays = assignWindows(state.people, state.clock.day);

function townAt(day: number, change: Partial<TownNow> = {}): TownNow {
  const hour = 0.82;
  const { structures } = state;
  const lit = { placements, structures, stays, signs, populated: true, day, clock: hour };
  return {
    state,
    placements,
    day,
    hour,
    stays,
    signs,
    lights: windowLights(lit),
    rotors: [],
    populated: true,
    walked: 0,
    doors: new Map(),
    stands: () => true,
    ...change,
  };
}
const { day: today } = state.clock;
const evening = townAt(today);
const at = (change: Partial<Hearer> = {}): Hearer => ({
  town: evening,
  eye: { x: 0, y: 3, z: 0 },
  facing: 0,
  storm: 0,
  seaSeconds: 100,
  playing: false,
  ...change,
});

describe('what the view hears', () => {
  const hearing = new Hearing(facts, world, terrain);

  it('finds machines that run and homes where somebody is awake', () => {
    const { machines, rooms, bell } = hearing.at(at());
    expect(machines.some(({ kind, runs }) => kind === 'house' && runs > 0.5)).toBe(true);
    expect(rooms.length).toBeGreaterThan(0);
    expect(rooms.every(({ people }) => people > 0)).toBe(true);
    expect(bell).not.toBeNull();
  });

  it('counts a town only once while its day stands still', () => {
    expect(hearing.at(at()).machines).toBe(hearing.at(at({ seaSeconds: 101 })).machines);
  });

  it('hears nothing run in an empty town', () => {
    const { machines, bell } = hearing.at(at({ town: townAt(today, { populated: false }) }));
    expect(machines.every(({ runs }) => runs === 0)).toBe(true);
    expect(bell).toBeNull();
  });

  it('hears each wave break once, in the rhythm of the sea', () => {
    const [first] = hearing.at(at()).breakers;
    expect(first).toBeDefined();
    const { inSeconds, period, wave } = first!;
    expect(inSeconds).toBeGreaterThanOrEqual(0);
    expect(inSeconds).toBeLessThanOrEqual(period);
    const [next] = hearing.at(at({ seaSeconds: 100 + inSeconds + 0.01 })).breakers;
    expect(next!.wave).toBe(wave + 1);
    expect(next!.inSeconds).toBeCloseTo(period, 1);
  });

  it('finds the same shore in many short looks as in a long one', () => {
    const slow = new Hearing(facts, world, terrain, 12);
    const all = hearing.at(at()).breakers;
    expect(all.length).toBeGreaterThan(0);
    expect(slow.at(at()).breakers).toEqual([]);
    for (let look = 0; look < 60; look += 1) slow.at(at());
    expect(slow.at(at()).breakers).toEqual(all);
  });

  it('leaves the air behind in orbit', () => {
    const { ear } = hearing.at(at({ eye: { x: 0, y: 60_000, z: 0 } }));
    expect(ear.airShare).toBe(0);
  });

  it('misses nothing that happened while years passed between two looks', () => {
    const heard = new Set<number>();
    const fresh = new Hearing(facts, world, terrain);
    const quakes = Array.from({ length: 12 }, (_, i) => ({
      ...state.log[0]!,
      id: 1_000 + i,
      day: 60 + 230 * i,
      kind: 'quake' as const,
      weight: 2 as const,
    }));
    const shaken = { ...state, log: quakes };
    for (let day = 0; day <= today; day += 70)
      for (const { id } of fresh.at(at({ town: townAt(day, { state: shaken }), playing: true }))
        .happened)
        heard.add(id);
    expect(heard.size).toBe(12);
  });
});
