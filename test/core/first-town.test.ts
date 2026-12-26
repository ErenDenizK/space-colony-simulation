/** What must never go wrong while people build their first town, whoever lands and with what. */

import { describe, expect, it } from 'vitest';
import { foundColony, stepColony } from '../../src/core/colony/engine.ts';
import { panelsKept } from '../../src/core/colony/waiting.ts';
import {
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type Experiment,
} from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { sharedExperiment, TRIAL } from '../../src/core/shared.ts';

/** The trial with other people, or a preset world whose town is built by its people. */
function land(
  world: string,
  seed: number,
  colony: Partial<Experiment['colony']> = {},
): ColonyContext {
  const experiment: Experiment =
    world === 'trial'
      ? { ...sharedExperiment({ ...TRIAL, rehearsal: seed }), years: 10 }
      : createExperiment(findPreset(world), seed, {}, 10);
  return foundColony({
    ...experiment,
    colony: { ...experiment.colony, ...colony },
    founding: 'gradual',
  });
}

const hasFoundry = ({ structures, projects }: ColonyState): boolean =>
  structures.some(({ kind, status }) => kind === 'foundry' && status !== 'ruined') ||
  projects.some(({ kind }) => kind === 'foundry');

describe('the last wall panels', () => {
  /** The longest time in which nobody builds and nobody will ever cast a panel, in days. */
  const longestHalt = (context: ColonyContext, days: number): number => {
    const { state } = context;
    let halt = 0;
    let longest = 0;
    while (state.clock.day < days && !state.outcome) {
      stepColony(context);
      halt = hasFoundry(state) || state.projects.length > 0 ? 0 : halt + STEP_DAYS;
      longest = Math.max(longest, halt);
    }
    return longest;
  };

  it('go into a foundry, however many people land', () => {
    for (const crew of [185, 190, 195, 200, 205, 210]) {
      const context = land('trial', 1, { crew });
      expect(longestHalt(context, 700), `${crew} people`).toBeLessThan(100);
      expect(hasFoundry(context.state), `${crew} people`).toBe(true);
    }
  });

  it('go into a foundry, however few of them there are', () => {
    for (const tonnes of [20, 60, 100, 130, 160, 200, 240]) {
      const context = land('trial', 2);
      const { stocks } = context.state;
      stocks.material = tonnes * 1000;
      expect(longestHalt(context, 700), `${tonnes} t`).toBeLessThan(100);
      expect(hasFoundry(context.state), `${tonnes} t`).toBe(true);
    }
  });

  it('stay back where a ship is far too small for its people', () => {
    for (const crew of [140, 180]) {
      const context = land('venus', 1, { crew });
      longestHalt(context, 500);
      expect(hasFoundry(context.state), `${crew} people`).toBe(true);
    }
  });

  it('are kept only until people begin their first foundry', () => {
    const context = land('trial', 3);
    const { state } = context;
    while (!hasFoundry(state)) {
      expect(panelsKept(context)).toBeGreaterThan(0);
      expect(state.stocks.material).toBeGreaterThanOrEqual(panelsKept(context));
      stepColony(context);
    }
    expect(panelsKept(context)).toBe(0);
  });
});
