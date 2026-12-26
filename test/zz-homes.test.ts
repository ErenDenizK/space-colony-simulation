import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { PRESETS } from '../src/core/planet/presets.ts';
import { runColony } from '../src/core/colony/engine.ts';
import { createExperiment } from '../src/core/experiment.ts';
import { derivePlanet } from '../src/core/planet/physics.ts';
import { builtFor, planHome } from '../objects/src/homes/plan.ts';
it('counts', () => {
  const out: string[] = [];
  for (const [i, planet] of PRESETS.entries()) {
    const facts = derivePlanet(planet.parameters);
    const { state } = runColony(createExperiment(planet, planet.id === 'mars' ? 924 : i + 1, {}, 40)) as any;
    const crew = state.people.filter((p: any) => !p.bornHere && p.bornDay < 0 && p.homes?.[0]?.day < 30).length;
    out.push(`${planet.id} crew ${crew} ${JSON.stringify(state.outcome)}`);
    const houses = state.structures.filter((s: any) => s.kind === 'house');
    out.push('keys ' + Object.keys(houses[0] ?? {}).join(','));
    const { site } = facts as any;
    const world = { gravity: facts.gravity, outsideBar: site.pressureBar, kelvin: site.temperatureKelvin, milliSievertPerYear: site.radiationMilliSievertPerYear, floats: site.kind === 'floating', icy: facts.water === 'ice', dry: facts.water === 'scarce' };
    for (const until of [4, 18, 39]) {
      const c: Record<string, number> = {};
      houses.forEach((h: any, number: number) => {
        const born = h.builtDay ?? h.day ?? h.finishedDay ?? h.readyDay ?? 0;
        if (born > until * 365) return;
        const p = planHome(world as any, { number, crew, bornHere: builtFor(h.id, state.people) ?? 0 });
        const k = `${p.way}/${p.hands}`; c[k] = (c[k] ?? 0) + 1;
      });
      out.push(`  y${until} ${JSON.stringify(c)}`);
    }
  }
  writeFileSync('/tmp/claude-0/s/104269722786/scratchpad/exp.txt', out.join('\n'));
}, 600000);
