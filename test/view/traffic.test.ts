import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { planSettlement } from '../../src/view/settlement.ts';
import { planTraffic, trafficAt } from '../../src/view/traffic.ts';
import { assignWindows, awakeAtHome } from '../../src/view/windows.ts';

describe('people outside', () => {
  const { state } = runColony(createExperiment(PRESETS[0]!, 924, {}, 40));
  const plan = planSettlement(state.structures, () => ({ y: 0, steep: false }), 'lanes', 0, 'mars');
  const stays = assignWindows(state.people, state.clock.day);
  const day = 38 * 365;
  const walks = planTraffic(state, plan, stays, day, 0.5, () => 0, { x: 0, z: 0 });

  it('are fewer than the people who are not at home', () => {
    const away = stays.filter(
      (stay) => day >= stay.from && day < stay.to && !awakeAtHome(stay.person, 0.5),
    ).length;
    const walkers = walks.filter((walk) => walk.kind === 'walker').length;
    expect(walkers).toBeGreaterThan(3);
    expect(walkers).toBeLessThan(away);
  });

  it('never jump', () => {
    let before = trafficAt(walks, 0);
    for (let second = 0.1; second < 400; second += 0.1) {
      const now = trafficAt(walks, second);
      now.forEach((p, i) => {
        const b = before[i]!;
        // At the end of a way, whoever turns around also changes sides.
        expect(Math.hypot(p.x - b.x, p.z - b.z)).toBeLessThan(p.kind === 'rover' ? 3.7 : 1.1);
      });
      before = now;
    }
  });

  it('are gone when nobody is left', () => {
    const empty = { ...state, people: [] };
    expect(planTraffic(empty, plan, [], day, 0.5, () => 0, { x: 0, z: 0 })).toEqual([]);
  });
});

describe('paths', () => {
  it('lead from every door to the square', () => {
    const { state } = runColony(createExperiment(PRESETS[0]!, 924, {}, 40));
    const plan = planSettlement(
      state.structures,
      () => ({ y: 0, steep: false }),
      'lanes',
      0,
      'mars',
    );
    for (const { points } of plan.paths)
      expect(Math.hypot(points.at(-2)!, points.at(-1)!)).toBeLessThan(6);
  });
});
