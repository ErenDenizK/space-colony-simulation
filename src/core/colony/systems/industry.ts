/** Turns ground or air into building material, material into parts, and parts into electronics. */

import { clamp } from '../../math.ts';
import { living, move, recentEvents, structuresOf } from '../colony.ts';
import {
  ELECTRONICS_OUTPUT,
  FOUNDRY_OUTPUT,
  STRUCTURE_TYPES,
  WORKSHOP_OUTPUT,
} from '../content.ts';
import { outageCauses, updateShortage } from '../trouble.ts';
import { STEP_DAYS, type ColonyContext, type ColonySystem, type StructureKind } from '../types.ts';

/** Kilograms that upkeep of everything standing uses in one year. */
export function yearlyUpkeep(context: ColonyContext): { parts: number; electronics: number } {
  let parts = 0;
  let electronics = 0;
  for (const structure of context.state.structures) {
    if (structure.status === 'ruined') continue;
    const type = STRUCTURE_TYPES[structure.kind];
    parts += type.parts * 0.045;
    electronics += type.electronics * 0.05;
  }
  return { parts, electronics };
}

function outputOf(context: ColonyContext, kind: StructureKind, perDay: number): number {
  let output = 0;
  for (const works of structuresOf(context.state, kind)) {
    output += perDay * (0.55 + 0.45 * works.condition);
  }
  return output * context.state.power.industry * STEP_DAYS;
}

export const industrySystem: ColonySystem = {
  id: 'industry',
  purpose: 'Makes building material, spare parts, and, late and with effort, electronics.',
  reads: ['structures', 'power', 'labor', 'society', 'people'],
  writes: ['stocks', 'flows', 'shortages', 'log'],
  step(context) {
    const { state, facts } = context;
    const people = living(state).length;
    if (people === 0) return;
    const upkeep = yearlyUpkeep(context);
    const skill = 0.8 + 0.4 * state.society.technology;

    // Air holds little to build with, so floating works are slow.
    const richness = facts.site.kind === 'floating' ? 0.4 : 1;
    const materialTarget = 60_000 + people * 700;
    const material = Math.min(
      outputOf(context, 'foundry', FOUNDRY_OUTPUT) * state.labor.coverage.miner * richness * skill,
      Math.max(0, materialTarget - state.stocks.material),
    );
    if (material > 0) move(state, 'material won', { material });

    const partsTarget = 6_000 + upkeep.parts * 2.5 + people * 40;
    const parts = Math.min(
      outputOf(context, 'workshop', WORKSHOP_OUTPUT) * state.labor.coverage.engineer * skill,
      Math.max(0, partsTarget - state.stocks.parts),
      state.stocks.material / 1.25,
    );
    if (parts > 0) move(state, 'parts made', { parts, material: -1.25 * parts });

    const electronics = Math.min(
      outputOf(context, 'electronics-works', ELECTRONICS_OUTPUT) *
        state.labor.coverage.engineer *
        skill,
      Math.max(0, 1_500 + upkeep.electronics * 4 - state.stocks.electronics),
      state.stocks.parts / 3,
    );
    if (electronics > 0) {
      move(state, 'electronics made', { electronics, parts: -3 * electronics });
    }

    updateShortage(context, {
      kind: 'parts',
      depth: clamp(1 - state.stocks.parts / Math.max(1, upkeep.parts * 0.25), 0, 1),
      threshold: 0.3,
      begins: 'Spare parts are running out.',
      ends: 'There are enough spare parts again.',
      causes: () => [
        ...outageCauses(state, ['workshop', 'foundry']),
        ...recentEvents(state, ['ship-lost', 'ship-missed', 'support-changed'], 1500, 1),
        ...(state.power.industry < 0.6 && state.shortages.power
          ? [{ event: state.shortages.power.event }]
          : []),
      ],
      otherwise: 'The colony wears out more than its workshops can make.',
    });
    updateShortage(context, {
      kind: 'electronics',
      depth: clamp(1 - state.stocks.electronics / Math.max(1, upkeep.electronics * 0.5), 0, 1),
      threshold: 0.3,
      begins: 'The last spare electronics are being shared out.',
      ends: 'There are spare electronics again.',
      causes: () => {
        const causes = [
          ...outageCauses(state, ['electronics-works']),
          ...recentEvents(state, ['ship-lost', 'ship-missed', 'support-changed'], 2500, 1),
        ];
        if (structuresOf(state, 'electronics-works').length === 0) {
          return [
            ...causes,
            { fact: 'Nobody here can make a chip. Every one of them came from home.' },
          ];
        }
        return causes;
      },
      otherwise: 'The electronics works cannot keep up with what breaks.',
    });
  },
};
