/** Turns ground or air into building material, material into parts, and parts into electronics. */

import { clamp } from '../../math.ts';
import { electronicsFor, living, move, structureIndex, structuresOf } from '../colony.ts';
import {
  ELECTRONICS_OUTPUT,
  FOUNDRY_OUTPUT,
  STRUCTURE_TYPES,
  WORKSHOP_OUTPUT,
} from '../content.ts';
import { outageCauses, updateShortage } from '../trouble.ts';
import { heaviestBurden, shipTrouble } from '../burden.ts';
import { STEP_DAYS, type ColonyContext, type ColonySystem, type StructureKind } from '../types.ts';
import { PARTS_RUN_OUT, wearFactor } from './maintenance.ts';
import { generatorOutput } from './power.ts';

/** Kilograms that upkeep, repairs, and overhauls of everything standing use in one year. */
export function yearlyUpkeep(context: ColonyContext): { parts: number; electronics: number } {
  let parts = 0;
  let electronics = 0;
  const { factor } = wearFactor(context);
  const { technology } = context.state.society;
  // Many rules ask for this in every step, and it changes only with the structures.
  const known = structureIndex(context.state);
  const last = known?.upkeep;
  if (last?.technology === technology && last.factor === factor) return last;
  const each = new Map<StructureKind, { parts: number; electronics: number }>();
  for (const structure of context.state.structures) {
    if (structure.status === 'ruined') continue;
    let one = each.get(structure.kind);
    if (!one) {
      one = {
        parts: STRUCTURE_TYPES[structure.kind].parts * (0.022 + 0.026 * factor),
        electronics: electronicsFor(context.state, structure.kind) * (0.025 + 0.034 * factor),
      };
      each.set(structure.kind, one);
    }
    parts += one.parts;
    electronics += one.electronics;
  }
  const upkeep = { technology, factor, parts, electronics };
  if (known) known.upkeep = upkeep;
  return upkeep;
}

function outputOf(context: ColonyContext, kind: IndustryKind, perDay: number): number {
  let output = 0;
  for (const works of structuresOf(context.state, kind)) {
    output += perDay * (0.55 + 0.45 * works.condition);
  }
  const { power, labor } = context.state;
  const hands = kind === 'workshop' ? labor.workshops : labor.industry;
  return output * power.industry * hands * STEP_DAYS;
}

export type IndustryKind = 'foundry' | 'workshop' | 'electronics-works';
export const INDUSTRY_KINDS: readonly IndustryKind[] = ['foundry', 'workshop', 'electronics-works'];

/** The store that each kind of works tries to fill, in kilograms. */
export function industryTarget(context: ColonyContext, kind: IndustryKind): number {
  const people = living(context.state).length;
  const upkeep = yearlyUpkeep(context);
  switch (kind) {
    case 'foundry':
      return 60_000 + people * 700;
    case 'workshop':
      return 9_000 + upkeep.parts * 2.5 + people * 60;
    case 'electronics-works':
      return 1_800 + upkeep.electronics * 4;
  }
}

/** How hard a kind of works has to run now. Full stores send its people to other work. */
export function industryLoad(context: ColonyContext, kind: IndustryKind): number {
  const { stocks } = context.state;
  const stock = {
    foundry: stocks.material,
    workshop: stocks.parts,
    'electronics-works': stocks.electronics,
  };
  return clamp((1.12 - stock[kind] / industryTarget(context, kind)) * 4, 0.08, 1);
}

export const industrySystem: ColonySystem = {
  id: 'industry',
  purpose: 'Makes building material, spare parts, and, late and with effort, electronics.',
  reads: ['structures', 'power', 'labor', 'society', 'people', 'clock'],
  writes: ['stocks', 'flows', 'shortages', 'log'],
  step(context) {
    const { state, facts } = context;
    if (living(state).length === 0) return;
    const upkeep = yearlyUpkeep(context);
    const output = (kind: StructureKind): number => generatorOutput(facts, kind);
    const skill = 0.8 + 0.4 * state.society.technology;

    // Air holds little to build with, so floating works are slow.
    const richness = facts.site.kind === 'floating' ? 0.4 : 1;
    const material = Math.min(
      outputOf(context, 'foundry', FOUNDRY_OUTPUT) * richness * skill,
      Math.max(0, industryTarget(context, 'foundry') - state.stocks.material),
    );
    if (material > 0) move(state, 'material won', { material });

    const parts = Math.min(
      outputOf(context, 'workshop', WORKSHOP_OUTPUT) * skill,
      Math.max(0, industryTarget(context, 'workshop') - state.stocks.parts),
      state.stocks.material / 1.25,
    );
    if (parts > 0) move(state, 'parts made', { parts, material: -1.25 * parts });

    const electronics = Math.min(
      outputOf(context, 'electronics-works', ELECTRONICS_OUTPUT) * skill,
      Math.max(0, industryTarget(context, 'electronics-works') - state.stocks.electronics),
      state.stocks.parts / 3,
    );
    if (electronics > 0) {
      move(state, 'electronics made', { electronics, parts: -3 * electronics });
    }

    updateShortage(context, {
      kind: 'parts',
      depth: clamp(1 - state.stocks.parts / Math.max(1, upkeep.parts * 0.25), 0, 1),
      threshold: 0.3,
      begins: PARTS_RUN_OUT,
      ends: 'There are enough spare parts again.',
      causes: () => {
        const cut = shipTrouble(state);
        const { power } = state.shortages;
        const dark = state.power.industry < 0.6 && power ? [{ event: power.event }] : [];
        const heavy = heaviestBurden(context, wearFactor(context), output);
        // Workshops that stood still for a few weeks have not emptied a store that lasts a season.
        const long = power !== undefined && state.clock.day - power.startedDay > 90;
        const burden = [...cut, ...(long ? [...dark, ...heavy] : [...heavy, ...dark])];
        const outages = outageCauses(state, ['workshop', 'foundry']);
        // One broken workshop tips a colony over only where life is hard anyway.
        return structuresOf(state, 'workshop').length === 0
          ? [...outages, ...burden]
          : [...burden, ...outages];
      },
      otherwise:
        structuresOf(state, 'workshop').length === 0
          ? 'There is no workshop to make more.'
          : state.labor.workshops < 0.35
            ? 'Nobody is free to run the workshops.'
            : 'The colony wears out more than its workshops can make.',
    });
    updateShortage(context, {
      kind: 'electronics',
      depth: clamp(1 - state.stocks.electronics / Math.max(1, upkeep.electronics * 0.5), 0, 1),
      threshold: 0.3,
      begins: 'The last spare electronics are being shared out.',
      ends: 'There are spare electronics again.',
      causes: () => {
        const causes = [...shipTrouble(state), ...outageCauses(state, ['electronics-works'])];
        if (structuresOf(state, 'electronics-works').length === 0) {
          const once = state.structures.some((item) => item.kind === 'electronics-works');
          return [
            ...causes,
            {
              fact: once
                ? 'The last electronics works is gone, and nobody else can make a chip.'
                : 'Nobody here can make a chip. Every one of them came from home.',
            },
          ];
        }
        return [...causes, ...heaviestBurden(context, wearFactor(context), output)];
      },
      otherwise: 'The electronics works cannot keep up with what breaks.',
    });
  },
};
