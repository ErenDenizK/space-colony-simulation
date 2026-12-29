/** What a page may know of the step that is under way, and nothing more. */

import { describe, expect, it } from 'vitest';
import { STRUCTURE_TYPES } from '../../src/core/colony/content.ts';
import { foundColony, livingUntil, stepColony } from '../../src/core/colony/engine.ts';
import { pastUntil } from '../../src/core/colony/past.ts';
import { openSites, shareDone } from '../../src/core/colony/sites.ts';
import { STEP_DAYS } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { landingMillis, millisOfDay, sharedDay, withWorkUnderWay } from '../../src/core/shared.ts';

describe('the step that is under way', () => {
  it('shows its work, and nothing else that is still to come', () => {
    let finishing = 0;
    for (const [index, planet] of PRESETS.entries()) {
      const context = foundColony(createExperiment(planet, index + 2, {}, 25));
      for (let day = 0; day < 6 * 365; day += STEP_DAYS) {
        livingUntil(context, day);
        const { state } = context;
        if (state.outcome) break;
        const before = JSON.stringify(state);
        const shown = structuredClone(withWorkUnderWay(context));
        // Looking ahead changes nothing.
        expect(JSON.stringify(state)).toBe(before);
        const { projects, ...rest } = shown;
        const { projects: open, ...now } = state;
        expect(rest).toEqual(now);
        expect(pastUntil(shown, Infinity)).toEqual(pastUntil(state, day));
        expect(projects.map(({ plot }) => plot)).toEqual(open.map(({ plot }) => plot));
        expect(openSites(shown, day + 9)).toEqual(projects);
        const were = open.map(({ laborDone }) => laborDone);
        stepColony(context);
        for (const [i, project] of projects.entries()) {
          const { labor } = STRUCTURE_TYPES[project.kind];
          const share = shareDone(project, day, labor);
          expect(share).toBeCloseTo(were[i]! / labor, 4);
          const after = state.projects.find(({ plot }) => plot === project.plot);
          if (after) expect(project).toEqual(after);
          else {
            finishing += 1;
            const structure = state.structures.find(({ plot }) => plot === project.plot)!;
            expect(shareDone(project, structure.doneDay, labor)).toBeCloseTo(1, 6);
          }
        }
      }
    }
    expect(finishing).toBeGreaterThan(20);
  });
});

describe('the hour of a landing', () => {
  const plan = { begins: '2027-03-20', landsAtHour: 6 };
  const landing = Date.UTC(2027, 2, 20, 6);

  it('is the one that a plan names', () => {
    expect(landingMillis(plan)).toBe(landing);
    expect(landingMillis({ begins: plan.begins })).toBe(landingMillis(plan.begins));
    expect(sharedDay(plan, landing + 3_600_000, 168)).toBe(7);
    expect(millisOfDay(plan, 7, 168)).toBe(landing + 3_600_000);
    expect(landingMillis({ ...plan, landsAtHour: 0 })).toBe(Date.UTC(2027, 2, 20));
  });

  it('is an hour of a day', () => {
    for (const landsAtHour of [-1, 24, NaN])
      expect(() => landingMillis({ ...plan, landsAtHour })).toThrow('not an hour');
  });
});
