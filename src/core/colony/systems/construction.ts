/** Turns spare hands into finished buildings. */

import { addStructure, record, structureName } from '../colony.ts';
import { STRUCTURE_TYPES } from '../content.ts';
import { firstKite } from '../kites.ts';
import type { ColonySystem } from '../types.ts';

export const constructionSystem: ColonySystem = {
  id: 'construction',
  purpose: 'Spends the hands that are left on the projects that the council started.',
  reads: ['labor', 'projects', 'clock', 'society'],
  writes: ['projects', 'structures', 'counters', 'log'],
  step(context) {
    const { state } = context;
    let hands = state.labor.spare;
    for (const project of state.projects) {
      if (hands <= 0) break;
      const type = STRUCTURE_TYPES[project.kind];
      // Only so many people can work on one site at a time.
      const crew = Math.min(hands, type.labor - project.laborDone, 40 + type.labor * 0.12);
      project.laborDone += crew;
      hands -= crew;
    }
    const finished = state.projects.filter(
      (project) => project.laborDone >= STRUCTURE_TYPES[project.kind].labor - 1e-9,
    );
    if (finished.length === 0) return;
    state.projects = state.projects.filter((project) => !finished.includes(project));
    for (const project of finished) {
      const structure = addStructure(context, project.kind);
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
