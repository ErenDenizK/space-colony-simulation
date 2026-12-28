/** Keeps a floating settlement in the air. Does nothing on the ground. */

import { clamp } from '../../math.ts';
import { liftPerCubicMeter } from '../../planet/check.ts';
import {
  countOf,
  endStructure,
  listOf,
  living,
  materialFor,
  move,
  pluralOf,
  record,
  recordDeaths,
  shortageCause,
  structureName,
  structuresOf,
} from '../colony.ts';
import { GREENHOUSE_FEEDS, HOUSE_CAPACITY, STRUCTURE_TYPES, kindsWhere } from '../content.ts';
import { idleScrap } from '../metal.ts';
import { outageCauses, updateShortage } from '../trouble.ts';
import type {
  ColonyContext,
  ColonyState,
  ColonySystem,
  Structure,
  StructureKind,
} from '../types.ts';
import { yearlyUpkeep } from './industry.ts';

/** Volume of one balloon: a sphere about 48 meters across. */
const ENVELOPE_CUBIC_METERS = 58_000;

/**
 * Share of its weight that the balloons have to carry. A platform that weighs a little more only
 * sinks until the denser air carries the rest: a few hundred meters on Venus.
 */
const LEAST_BALANCE = 0.92;

/** What the colony can do without the longest comes first. Homes and food go last. */
const JETTISON_ORDER = kindsWhere(({ overboard }) => overboard !== null).sort(
  (a, b) => STRUCTURE_TYPES[a].overboard! - STRUCTURE_TYPES[b].overboard!,
);

function liftPerEnvelope(context: ColonyContext): number {
  return ENVELOPE_CUBIC_METERS * liftPerCubicMeter(context.facts);
}

function massOf(context: ColonyContext, kind: StructureKind): number {
  const type = STRUCTURE_TYPES[kind];
  return materialFor(context, kind) + type.parts + type.electronics;
}

function carriedMass(context: ColonyContext): number {
  const { state } = context;
  let mass = living(state).length * 150;
  for (const structure of state.structures) {
    if (structure.status !== 'ruined') mass += massOf(context, structure.kind);
  }
  for (const project of state.projects) mass += massOf(context, project.kind);
  const { water, food, material, parts, oxygen, electronics, scrap } = state.stocks;
  return mass + water + food + material + parts + oxygen + electronics + scrap;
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

/**
 * Everything that can be cut loose, the least missed first: what is broken, then what
 * there is more of than the people need, then the rest. Nobody cuts loose the last home.
 */
function rankCargo(context: ColonyContext): Structure[] {
  const { state } = context;
  const people = living(state).length;
  const needed = (kind: StructureKind, count: number): number => {
    if (kind === 'house') return Math.ceil(people / HOUSE_CAPACITY);
    if (kind === 'greenhouse') return Math.ceil(people / GREENHOUSE_FEEDS);
    // The colony repairs its balloons with what the workshops make.
    return Math.ceil(count * (kind === 'workshop' ? 0.75 : 0.5));
  };
  const ranked: { structure: Structure; rank: number }[] = [];
  JETTISON_ORDER.forEach((kind, order) => {
    const broken = state.structures.filter((one) => one.kind === kind && one.status === 'broken');
    const working = [...structuresOf(state, kind)].sort((a, b) => a.condition - b.condition);
    const spare = working.length - needed(kind, working.length);
    const dear = kind === 'house' || kind === 'greenhouse';
    for (const structure of broken) ranked.push({ structure, rank: order });
    working.forEach((structure, i) => {
      if (i < spare) ranked.push({ structure, rank: 10 + order });
      else if (!dear) ranked.push({ structure, rank: 20 + order });
    });
  });
  return ranked.sort((a, b) => a.rank - b.rank).map(({ structure }) => structure);
}

/** Kilograms that go overboard at least, so that nobody has to meet again over a few of them. */
const LEAST_THROWN = 1000;

/**
 * Makes the platform lighter, in one decision. Building material goes first, then scrap that
 * nobody can use, then what is broken, then the rest of the scrap, and last of all what works.
 */
function lighten(context: ColonyContext, balance: number): number {
  const { state } = context;
  const { stocks } = state;
  let surplus = carriedMass(context) * (1 - balance / LEAST_BALANCE);
  const thrown = { material: 0, scrap: 0 };
  const throwOut = (what: 'material' | 'scrap', most: number): void => {
    if (surplus <= 0) return;
    const amount = Math.min(most, Math.max(LEAST_THROWN, surplus * 1.02));
    if (amount < 100) return;
    move(state, 'thrown overboard', { [what]: -amount });
    thrown[what] += amount;
    surplus -= amount;
  };
  const lost: Structure[] = [];
  const cutLoose = (cargo: readonly Structure[]): void => {
    for (const structure of cargo) {
      if (surplus <= 0) return;
      lost.push(structure);
      surplus -= massOf(context, structure.kind);
    }
  };
  const cargo = rankCargo(context);
  throwOut('material', stocks.material);
  throwOut('scrap', idleScrap(context, yearlyUpkeep(context).parts));
  cutLoose(cargo.filter(({ status }) => status === 'broken'));
  throwOut('scrap', stocks.scrap);
  cutLoose(cargo.filter(({ status }) => status !== 'broken'));
  tellThrown(state, thrown);
  tellLost(state, lost);
  return buoyancy(context);
}

function tellThrown(state: ColonyState, thrown: { material: number; scrap: number }): void {
  const tonnes = (kilograms: number, what: string): string[] =>
    kilograms > 0
      ? [`${countOf(Math.max(1, Math.round(kilograms / 1000)), 'tonne')} of ${what}`]
      : [];
  const loads = [
    ...tonnes(thrown.material, 'building material'),
    ...tonnes(thrown.scrap, 'scrap metal'),
  ];
  if (loads.length === 0) return;
  record(state, {
    kind: 'decision',
    weight: 1,
    text: `The crew throws ${listOf(loads)} overboard.`,
    causes: [
      ...shortageCause(state, 'lift'),
      { fact: 'Every kilogram has to be carried by the air.' },
    ],
  });
}

function tellLost(state: ColonyState, lost: readonly Structure[]): void {
  if (lost.length === 0) return;
  const counts = new Map<string, number>();
  for (const { kind } of lost) {
    const { label } = STRUCTURE_TYPES[kind];
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const names = [...counts].map(([label, count]) =>
    countOf(count, label.toLowerCase(), pluralOf(label)),
  );
  const [only] = lost;
  const event = record(state, {
    kind: 'abandoned',
    weight: 2,
    text:
      lost.length === 1 && only
        ? `${structureName(only)} is cut loose to save the platform.`
        : `The crew cuts loose ${listOf(names)} to save the platform.`,
    causes: shortageCause(state, 'lift'),
    structures: lost.map(({ id }) => id),
  });
  for (const structure of lost) {
    endStructure(state, structure, 'cut loose', event);
    // Its metal lies far below.
    structure.clearedDay = state.clock.day;
  }
}

export const liftSystem: ColonySystem = {
  id: 'lift',
  purpose: 'Compares the lift of the balloons with the weight they carry.',
  reads: ['people', 'structures', 'projects', 'stocks', 'shortages', 'clock', 'ways'],
  writes: ['stocks', 'flows', 'structures', 'people', 'society', 'shortages', 'log'],
  step(context) {
    const { state, facts } = context;
    if (facts.site.kind !== 'floating' || living(state).length === 0) return;
    let balance = buoyancy(context);
    updateShortage(context, {
      kind: 'lift',
      depth: clamp(1 - balance, 0, 1),
      threshold: 0.001,
      begins:
        facts.surfaceKelvin > 330
          ? 'The platform is sinking toward the heat.'
          : 'The platform is sinking.',
      ends: 'The platform holds its height again.',
      causes: () => outageCauses(state, ['lifting-envelope']),
      otherwise: 'The colony has grown heavier than its balloons can carry.',
    });
    if (balance < LEAST_BALANCE) balance = lighten(context, balance);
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
