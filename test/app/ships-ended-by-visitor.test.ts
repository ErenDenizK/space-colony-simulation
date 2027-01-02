import { describe, expect, it } from 'vitest';
import { toolsOn } from '../../src/app/play/tools.ts';
import { commandsAt } from '../../src/core/colony/commands.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { askedOf, questionsAt } from '../../src/core/colony/questions.ts';
import type { Experiment, Intervention } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const base = createExperiment(findPreset('mars'), 3, {}, 30);
const first = runColony(base).state;
const ended = askedOf(
  base,
  commandsAt(first, base, 3000, 'pad').find((c) => c.intervention.kind === 'end-ships')!,
  true,
  null,
);
const { state } = runColony(ended);
const DAY = 3100;

describe('once a visitor has ended the ships', () => {
  it('had ships before, and nothing else ended them', () => {
    expect(toolsOn(first, base, 3000).map(({ name }) => name)).toContain('lose ship');
    expect(state.supply.nextShipDay).toBeNull();
    expect(state.outcome?.day ?? Infinity).toBeGreaterThan(DAY + 1000);
  });

  it('losing or ending them again would change nothing but the record', () => {
    const late = (kind: 'lose-ship' | 'end-ships'): string[] => {
      const extra = { day: DAY, kind } as Intervention;
      const other: Experiment = { ...ended, interventions: [...ended.interventions, extra] };
      return runColony(other).state.log.map(({ day, text }) => `${day} ${text}`);
    };
    const was = state.log.map(({ day, text }) => `${day} ${text}`);
    expect(late('lose-ship')).toEqual(was);
    const twice = late('end-ships');
    expect(twice.filter((text) => text.includes('The program ends. No more ships'))).toHaveLength(
      2,
    );
    expect(twice).toHaveLength(was.length + 1);
  });

  it('offers no tool that takes ships away', () => {
    const names = toolsOn(state, ended, DAY).map(({ name }) => name);
    expect(names).not.toContain('lose ship');
    expect(names).not.toContain('no ships');
  });

  it('does not ask what would be without ships', () => {
    const kinds = questionsAt(state, ended, DAY).map(({ intervention }) => intervention.kind);
    expect(kinds).not.toContain('end-ships');
  });
});
