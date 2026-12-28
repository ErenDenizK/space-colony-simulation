import { expect, it } from 'vitest';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { fitPattern } from '../../src/view/look.ts';
import { planSettlement } from '../../src/view/settlement.ts';
import { probeOf } from '../../src/view/ground-probe.ts';
import { buildWorld, terrainOf } from '../../src/view/world.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { appendFileSync } from 'node:fs';
const say = (...all: unknown[]) => appendFileSync(process.env.OUT!, all.join(' ') + '\n');
it('counts', () => {
  for (const planet of [...PRESETS, ...[18, 22, 327].map((s) => generatePlanet(s))]) {
    const world = buildWorld(planet, planet.id==='maren'?192:24);
    const { sea, landless, cloudWorld } = world.look;
    if (sea.kind === 'none' || landless || cloudWorld) continue;
    const terrain = terrainOf(world);
    const probe = probeOf(world, terrain);
    const { state } = runColony(createExperiment(planet, 1, {}, 30));
    for (const n of [5, 40]) for (const growing of [false, true]) {
      const plan = planSettlement(state.structures, probe, fitPattern(world.look.pattern, world.against), world.front, planet.id,
        { glow: 1.2, scale: 0.6, growing, bySea: true, stones: Array.from({ length: n }, (_, day) => ({ day, size: 1 })) });
      const s = plan.placements.filter(({ kind }) => kind === 'stone');
      const h = s.map(({ x, z }) => probe(x, z));
      say(planet.id, !!(state as {ship?:unknown}).ship, n, growing, 'stones', s.length, 'flooded', h.filter((p) => p.flooded).length, 'lowest', Math.min(...h.map((p) => p.aboveSea ?? 99)).toFixed(1), 'first', s[0]?.x.toFixed(0), s[0]?.z.toFixed(0));
    }
  }
  expect(1).toBe(1);
}, 900000);
