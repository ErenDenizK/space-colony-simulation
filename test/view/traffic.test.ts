import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { roundSeconds } from '../../src/view/doors.ts';
import { planSettlement } from '../../src/view/settlement.ts';
import { doorsAt, planTraffic, trafficAt } from '../../src/view/traffic.ts';
import { assignWindows, awakeAtHome } from '../../src/view/windows.ts';

describe('people outside', () => {
  const { state } = runColony(createExperiment(PRESETS[0]!, 924, {}, 40));
  const plan = planSettlement(state.structures, () => ({ y: 0, steep: false }), 'lanes', 0, 'mars');
  const stays = assignWindows(state.people, state.clock.day);
  const day = 38 * 365;
  const walks = planTraffic(state, plan, stays, day, 0.5, () => 0, { x: 0, z: 0 });

  it('are fewer than the people who are not at home', () => {
    const away = stays.filter(
      (stay) => day >= stay.from && day < stay.to && !awakeAtHome(stay, 0.5),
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
        // At the end of a track, a rover that turns around also changes sides.
        expect(Math.hypot(p.x - b.x, p.z - b.z)).toBeLessThan(p.kind === 'rover' ? 3.7 : 0.4);
      });
      before = now;
    }
  });

  it('walk through doors that are open, and are gone only behind closed ones', () => {
    const visitors = walks.filter(({ passage }) => passage);
    expect(visitors.length).toBeGreaterThan(0);
    for (const walk of visitors) {
      const { passage, round } = walk;
      const { row } = passage!;
      const [front, , inner] = passage!.points;
      const deep = Math.hypot(front![0] - inner![0], front![2] - inner![2]);
      let hidden = 0;
      let before = false;
      for (let t = 0; t < roundSeconds(round!); t += 0.05) {
        const [person] = trafficAt([walk], t - walk.offset);
        const open = (doorsAt([walk], t - walk.offset).get(row) as { share: number }).share;
        const { inside } = person!;
        if (inside || before !== inside) expect(open).toBeLessThan(0.03);
        // Whoever is between the ground and the room stands in an open door.
        const gone = Math.hypot(person!.x - front![0], person!.z - front![2]);
        const isIn = Math.hypot(person!.x - inner![0], person!.z - inner![2]) < deep;
        if (isIn && gone > 0.05 && gone < deep - 0.05) expect(open).toBe(1);
        before = inside;
        hidden += inside ? 0.05 : 0;
      }
      expect(hidden).toBeGreaterThan(15);
    }
  });

  it('do the same whenever a moment is drawn again', () => {
    expect(trafficAt(walks, 77.7)).toEqual(trafficAt(walks, 77.7));
    expect(doorsAt(walks, 77.7)).toEqual(doorsAt(walks, 77.7));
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
