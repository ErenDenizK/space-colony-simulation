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
import { outageCauses, updateShortage } from '../trouble.ts';
import type { ColonyContext, ColonySystem, Structure, StructureKind } from '../types.ts';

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

/** Building material is the first thing to go overboard, before anything that works. */
function dumpStores(context: ColonyContext, balance: number): number {
  const { state } = context;
  const surplus = carriedMass(context) * (1 - balance / LEAST_BALANCE);
  const material = Math.min(state.stocks.material, surplus * 1.02);
  if (material < 100) return balance;
  move(state, 'thrown overboard', { material: -material });
  const tonnes = Math.max(1, Math.round(material / 1000));
  record(state, {
    kind: 'decision',
    weight: 1,
    text: `The crew throws ${countOf(tonnes, 'tonne')} of building material overboard.`,
    causes: [
      ...shortageCause(state, 'lift'),
      { fact: 'Every kilogram has to be carried by the air.' },
    ],
  });
  return buoyancy(context);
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

/** Cuts loose as much as it takes, in one decision. */
function cutLoose(context: ColonyContext, balance: number): number {
  const { state } = context;
  const mass = carriedMass(context);
  let surplus = mass * (1 - balance / LEAST_BALANCE);
  const lost: Structure[] = [];
  for (const structure of rankCargo(context)) {
    if (surplus <= 0) break;
    lost.push(structure);
    surplus -= massOf(context, structure.kind);
  }
  if (lost.length === 0) return balance;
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
  return buoyancy(context);
}

export const liftSystem: ColonySystem = {
  id: 'lift',
  purpose: 'Compares the lift of the balloons with the weight they carry.',
  reads: ['people', 'structures', 'projects', 'stocks', 'shortages', 'clock'],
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
    if (balance < LEAST_BALANCE) balance = dumpStores(context, balance);
    if (balance < LEAST_BALANCE) balance = cutLoose(context, balance);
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
