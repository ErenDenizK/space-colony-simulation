/** The sea under a town on rafts: its waves, its storms, and the rafts that they take. */

import {
  isAfloat,
  jointBreaks,
  jointWork,
  moor,
  raftRows,
  raftsWanted,
  sinkRaft,
  tearsLoose,
  waveMeters,
  windNow,
} from '../afloat.ts';
import { addStructure, living, luck, shortageCause, standing, structureName } from '../colony.ts';
import { breakStructure, outageCauses, updateShortage } from '../trouble.ts';
import {
  DAYS_PER_YEAR,
  type ColonyContext,
  type ColonySystem,
  type EventCause,
  type Structure,
} from '../types.ts';

/** Why a joint gives way now, besides the storm. */
function reasonsFor({ state }: ColonyContext, raft: Structure): EventCause[] {
  const years = Math.round((state.clock.day - raft.builtDay) / DAYS_PER_YEAR);
  return [
    ...shortageCause(state, 'parts'),
    ...(raft.condition < 0.5 ? [{ fact: `The joint was ${years} years old.` }] : []),
  ];
}

/** A new storm tries every raft once. What was broken before it came may be lost now. */
function meetStorm(context: ColonyContext, storm: number): void {
  const { state, facts } = context;
  const wind = windNow(context);
  const rows = raftRows(state);
  for (const raft of [...standing(state, 'raft')]) {
    const work = jointWork(facts, wind, rows.get(raft.id)!);
    if (raft.status === 'broken') {
      if (!luck(context, 'tear', raft.id).chance(tearsLoose(work))) continue;
      const before = raft.brokenBy === null ? [] : [{ event: raft.brokenBy }];
      sinkRaft(context, raft, [...before, { event: storm }], true);
    } else if (luck(context, 'joint', raft.id).chance(jointBreaks(work, raft.condition))) {
      breakStructure(
        context,
        raft,
        [{ event: storm }, ...reasonsFor(context, raft)],
        `A joint of ${structureName(raft)} breaks in the storm.`,
        0,
      );
    }
  }
}

/**
 * A town that older rules founded on such a world stood on ground that was never there. It gets
 * the rafts that it would have landed with, once, and nothing is told, because nothing happened.
 */
function launch(context: ColonyContext): void {
  const rafts = raftsWanted(context.state);
  for (let i = 0; i < rafts; i += 1) addStructure(context, 'raft');
}

export const afloatSystem: ColonySystem = {
  id: 'afloat',
  purpose: 'Lets the waves work at the rafts of a town at sea, and takes those that break loose.',
  reads: [
    'clock',
    'people',
    'structures',
    'projects',
    'environment',
    'shortages',
    'air',
    'society',
    'sea',
  ],
  writes: [
    'afloat',
    'structures',
    'people',
    'society',
    'stocks',
    'flows',
    'shortages',
    'rules',
    'log',
  ],
  step(context) {
    const { state, facts } = context;
    if (!isAfloat(context) || living(state).length === 0) return;
    if (!state.afloat && standing(state, 'raft').length === 0) launch(context);
    const afloat = (state.afloat ??= { waveMeters: 0, stormSeen: null });
    moor(state);
    afloat.waveMeters = waveMeters(facts, windNow(context));
    const { storm } = state.environment;
    if (storm && storm.event !== afloat.stormSeen) {
      afloat.stormSeen = storm.event;
      meetStorm(context, storm.event);
    }
    // A raft can also fall to age or to a stone from the sky.
    for (const raft of state.structures) {
      if (raft.kind !== 'raft' || raft.status !== 'ruined' || raft.sunkDay !== null) continue;
      sinkRaft(context, raft, [{ event: raft.brokenBy! }], false);
    }
    const rafts = standing(state, 'raft').length;
    updateShortage(context, {
      kind: 'rafts',
      depth: 1 - rafts / Math.max(1, raftsWanted(state) - 1),
      threshold: 0.12,
      begins: 'There is not enough room afloat for everything the town has.',
      ends: 'Everything in the town has room afloat again.',
      causes: () => outageCauses(state, ['raft']),
      otherwise: 'The town has lost more rafts than it can cast.',
    });
  },
};
