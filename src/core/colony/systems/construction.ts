/** Turns spare hands into finished buildings. */

import { addStructure, record, structureName } from '../colony.ts';
import { STRUCTURE_TYPES } from '../content.ts';
import { firstKite } from '../kites.ts';
import type { ColonySystem } from '../types.ts';
import { sendCrews, type Shift } from './roster.ts';

export const constructionSystem: ColonySystem = {
  id: 'construction',
  purpose: 'Spends the hands that are left on the projects that the council started.',
  reads: ['labor', 'projects', 'clock', 'society', 'people', 'rules'],
  writes: ['projects', 'structures', 'counters', 'log'],
  step(context) {
    const { state } = context;
    let hands = state.labor.spare;
    const shifts: Shift[] = [];
    for (const project of state.projects) {
      if (hands <= 0) break;
      const type = STRUCTURE_TYPES[project.kind];
      // Only so many people can work on one site at a time.
      const most = Math.min(hands, 40 + type.labor * 0.12);
      const days = Math.min(most, type.labor - project.laborDone);
      project.laborDone += days;
      hands -= days;
      shifts.push({ site: project, days, done: project.laborDone, most });
    }
    const ends = sendCrews(context, shifts);
    const finished = state.projects.flatMap((project, index) =>
      project.laborDone >= STRUCTURE_TYPES[project.kind].labor - 1e-9
        ? [{ project, doneDay: ends[index] }]
        : [],
    );
    if (finished.length === 0) return;
    const done = new Set(finished.map(({ project }) => project));
    state.projects = state.projects.filter((project) => !done.has(project));
    for (const { project, doneDay } of finished) {
      const structure = addStructure(context, project.kind, project, doneDay);
      const kite =
        structure.kind === 'high-kite' && structure.number === 1 ? firstKite(context.facts) : null;
      record(state, {
        kind: 'built',
        weight: structure.number === 1 ? 1 : 0,
        text: kite ? kite.text : `${structureName(structure)} is finished.`,
        causes: [{ event: project.decision }, ...(kite ? kite.causes : [])],
        structures: [structure.id],
      });
    }
  },
};
