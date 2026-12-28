/** Gives up what a shrinking colony can no longer keep, so that the rest can go on. */

import {
  ageYears,
  endStructure,
  isUndone,
  living,
  luck,
  move,
  record,
  standing,
  typeOf,
} from '../colony.ts';
import { GREENHOUSE_FEEDS, HOUSE_CAPACITY, STRUCTURE_KINDS, STRUCTURE_TYPES } from '../content.ts';
import { mainLoss } from '../burden.ts';
import {
  DAYS_PER_YEAR,
  type ColonyContext,
  type ColonySystem,
  type EventCause,
  type Structure,
  type StructureKind,
} from '../types.ts';

/** How the log begins when a shrunken town gives up whole streets. */
export const DRAWS_TOGETHER = 'The colony draws together.';

/** Share of a building's machines that find a use elsewhere. */
export const SAVED_SHARE = 0.45;

/**
 * How many buildings of a kind so few people still need. Other kinds always stay.
 * It never keeps fewer than the planner would build again.
 */
function keptCounts(context: ColonyContext): [StructureKind, number][] {
  const { state } = context;
  const people = living(state);
  const count = people.length;
  const children = people.some((person) => ageYears(state, person) < 16);
  const kept: [StructureKind, number][] = [
    ['house', Math.ceil((count * 1.15) / HOUSE_CAPACITY) + 1],
    ['greenhouse', Math.ceil((count * 1.35) / GREENHOUSE_FEEDS) + 1],
    ['workshop', 1 + Math.floor(count / 70)],
  ];
  for (const kind of STRUCTURE_KINDS) {
    const { wanted } = STRUCTURE_TYPES[kind];
    if (wanted === 'planner.ts') continue;
    kept.push([kind, wanted.forChildren && !children ? 0 : 1 + Math.floor(count / wanted.each)]);
  }
  return kept;
}

export const retreatSystem: ColonySystem = {
  id: 'retreat',
  purpose: 'Closes buildings that a shrinking colony can no longer look after.',
  reads: ['clock', 'people', 'labor', 'society', 'shortages'],
  writes: ['structures', 'stocks', 'flows', 'log'],
  step(context) {
    const { state } = context;
    if (state.clock.step % 6 !== 0 || state.society.leaving !== null) return;
    const people = living(state).length;
    if (people === 0) return;
    const houses = standing(state, 'house').length;
    const tooWide = people < houses * HOUSE_CAPACITY * 0.68;
    if (!tooWide || state.labor.coverage.engineer > 0.85) return;
    // Nobody likes to give up what others built, so it takes a while to decide.
    if (!luck(context, 'retreat').chance(0.12) || isUndone(context, 'abandoned')) return;

    const surplus: Structure[] = [];
    for (const [kind, kept] of keptCounts(context)) {
      const all = [...standing(state, kind)].sort(
        (a, b) =>
          Number(b.status === 'working') - Number(a.status === 'working') ||
          b.condition - a.condition ||
          a.id - b.id,
      );
      surplus.push(...all.slice(kept));
    }
    if (surplus.length < 3) return;
    let parts = 0;
    let electronics = 0;
    for (const structure of surplus) {
      const share = SAVED_SHARE * (0.4 + 0.6 * structure.condition);
      parts += typeOf(structure).parts * share;
      electronics += structure.electronics * share;
    }
    move(state, 'salvaged', { parts, electronics });
    const causes: EventCause[] = [
      ...mainLoss(state, 9 * DAYS_PER_YEAR),
      { fact: `${people} people cannot look after ${houses} houses.` },
    ];
    const event = record(state, {
      kind: 'abandoned',
      weight: 2,
      text: `${DRAWS_TOGETHER} It gives up ${surplus.length} buildings and keeps their parts.`,
      causes,
      structures: surplus.map((structure) => structure.id),
    });
    for (const structure of surplus) endStructure(state, structure, 'taken apart', event);
  },
};
