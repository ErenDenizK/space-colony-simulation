/** Keeps a floating settlement in the air. Does nothing on the ground. */

import { clamp } from '../../math.ts';
import { liftPerCubicMeter } from '../../planet/check.ts';
import {
  living,
  materialFor,
  move,
  record,
  recordDeaths,
  setStatus,
  shortageCause,
  structureName,
  structuresOf,
  typeOf,
} from '../colony.ts';
import { STRUCTURE_TYPES } from '../content.ts';
import { outageCauses, updateShortage } from '../trouble.ts';
import type { ColonyContext, ColonySystem, StructureKind } from '../types.ts';

/** Volume of one balloon: a sphere about 48 meters across. */
const ENVELOPE_CUBIC_METERS = 58_000;

/** What is thrown overboard first. Homes and air go last. */
const JETTISON_ORDER: readonly StructureKind[] = [
  'electronics-works',
  'foundry',
  'school',
  'workshop',
  'battery-bank',
  'clinic',
  'house',
  'greenhouse',
];

function liftPerEnvelope(context: ColonyContext): number {
  return ENVELOPE_CUBIC_METERS * liftPerCubicMeter(context.facts);
}

function carriedMass(context: ColonyContext): number {
  const { state } = context;
  let mass = living(state).length * 150;
  for (const structure of state.structures) {
    if (structure.status === 'ruined') continue;
    const type = typeOf(structure);
    mass += materialFor(context, structure.kind) + type.parts + type.electronics;
  }
  for (const project of state.projects) {
    const type = STRUCTURE_TYPES[project.kind];
    mass += materialFor(context, project.kind) + type.parts + type.electronics;
  }
  const { water, food, material, parts, oxygen, electronics } = state.stocks;
  return mass + water + food + material + parts + oxygen + electronics;
}

export function envelopesNeeded(context: ColonyContext, margin: number): number {
  return Math.ceil((carriedMass(context) * margin) / Math.max(1, liftPerEnvelope(context)));
}

/** Lift divided by weight. Below 1 the platform sinks. */
export function buoyancy(context: ColonyContext): number {
  let lift = 0;
  for (const envelope of structuresOf(context.state, 'lifting-envelope')) {
    lift += liftPerEnvelope(context) * (0.9 + 0.1 * envelope.condition);
  }
  return lift / Math.max(1, carriedMass(context));
}

/** Building material is the first thing to go overboard, before anything that works. */
function dumpStores(context: ColonyContext, balance: number): number {
  const { state } = context;
  const surplus = carriedMass(context) * (1 - balance);
  const material = Math.min(state.stocks.material, surplus * 1.02);
  if (material < 100) return balance;
  move(state, 'thrown overboard', { material: -material });
  record(state, {
    kind: 'decision',
    weight: 1,
    text: `The crew throws ${Math.round(material / 1000)} tonnes of building material overboard.`,
    causes: [
      ...shortageCause(state, 'lift'),
      { fact: 'Every kilogram has to be carried by the air.' },
    ],
  });
  return buoyancy(context);
}

export const liftSystem: ColonySystem = {
  id: 'lift',
  purpose: 'Compares the lift of the balloons with the weight they carry.',
  reads: ['people', 'structures', 'projects', 'stocks', 'shortages'],
  writes: ['stocks', 'flows', 'structures', 'people', 'society', 'shortages', 'log'],
  step(context) {
    const { state, facts } = context;
    if (facts.site.kind !== 'floating' || living(state).length === 0) return;
    let balance = buoyancy(context);
    updateShortage(context, {
      kind: 'lift',
      depth: clamp(1 - balance, 0, 1),
      threshold: 0.001,
      begins: 'The platform is sinking.',
      ends: 'The platform holds its height again.',
      causes: () => outageCauses(state, ['lifting-envelope']),
      otherwise: 'The colony has grown heavier than its balloons can carry.',
    });
    if (balance < 0.99) balance = dumpStores(context, balance);
    for (const kind of JETTISON_ORDER) {
      if (balance >= 0.99) return;
      for (const structure of state.structures) {
        if (structure.kind !== kind || structure.status === 'ruined' || balance >= 1) continue;
        // Keep enough homes and food for the people on board.
        if ((kind === 'house' || kind === 'greenhouse') && balance > 0.9) continue;
        const event = record(state, {
          kind: 'abandoned',
          weight: 2,
          text: `${structureName(structure)} is cut loose to save the platform.`,
          causes: shortageCause(state, 'lift'),
          structures: [structure.id],
        });
        setStatus(state, structure, 'ruined');
        structure.brokenBy = event;
        structure.condition = 0;
        balance = buoyancy(context);
      }
    }
    if (balance < 0.8) {
      recordDeaths(
        context,
        living(state),
        'the fall of the platform',
        shortageCause(state, 'lift'),
        context.facts.surfaceKelvin > 330
          ? 'as the platform falls into the heat below'
          : 'as the platform falls',
      );
    }
  },
};
