/** Turns spare hands into finished buildings. */

import { addStructure, countOf, record, spokenDays, structureName } from '../colony.ts';
import { STRUCTURE_TYPES } from '../content.ts';
import { HAULING_PER_TONNE } from '../home-ship.ts';
import { firstKite } from '../kites.ts';
import type { ColonyState, ColonySystem, Project } from '../types.ts';
import { forgetLargeCrews } from '../sites.ts';
import { sendCrews, type Shift } from './roster.ts';

/** Person-days in one step for which there is room on the ramp of the ship (invented). */
const RAMP_DAYS = 40;

/** Carries crates out of the ship. At most half of the free hands do so, and the rest build. */
function emptyHold({ ship }: ColonyState, hands: number): Shift | null {
  if (!ship || ship.hold <= 0) return null;
  const needed = (ship.hold / 1000) * HAULING_PER_TONNE;
  const days = Math.min(hands * 0.5, RAMP_DAYS, needed);
  if (days <= 0) return null;
  ship.hold = days < needed ? ship.hold - (days / HAULING_PER_TONNE) * 1000 : 0;
  return { site: null, spells: ship.unloading, days, done: 0, most: days };
}

/** Work on one site in one step. What it is built of has to be there first. */
function workOn(project: Project, hands: number): Shift {
  const { labor } = STRUCTURE_TYPES[project.kind];
  const carried = Math.min(hands, project.haul);
  // Only so many people can work on one site at a time.
  const most = Math.min(hands, carried + 40 + labor * 0.12);
  const built = Math.min(most - carried, labor - project.laborDone);
  project.haul -= carried;
  project.laborDone += built;
  const { laborDone: done, spells } = project;
  return { site: project, spells, days: carried + built, done, most };
}

/** Says who begins to build, on the first site of a town that nobody has prepared. */
function tellOfFirstSite(state: ColonyState, shifts: readonly Shift[]): void {
  if (!state.ship || state.structures.some(({ begunDay }) => begunDay !== null)) return;
  const site = shifts.find((shift) => shift.site)?.site;
  if (!site || site.lead === null || site.decision === null || site.growth.length !== 1) return;
  const begun = state.projects.filter(({ growth }) => growth.length > 0);
  if (begun.some(({ growth }) => growth.length > 1)) return;
  record(state, {
    kind: 'milestone',
    weight: 1,
    text: `The first crew begins to build. ${state.people[site.lead]!.name} leads it, at ${structureName(site)}.`,
    causes: [{ event: site.decision }],
    people: [site.lead, ...site.spells.map(({ person }) => person)],
  });
}

/** Who led the work on a site, and how many came. */
function whoBuilt({ people }: ColonyState, { lead, crew, begunDay, growth }: Project): string {
  const days = Math.max(1, Math.round((growth.at(-1)?.day ?? 0) - (begunDay ?? 0)));
  const others = crew > 1 ? `, and ${countOf(crew - 1, 'other')} worked on it` : '';
  const name = lead === null ? 'Nobody' : people[lead]!.name;
  return `${name} led the work${others}. It took ${spokenDays(days)}.`;
}

export const constructionSystem: ColonySystem = {
  id: 'construction',
  purpose: 'Spends the hands that are left on the projects that the council started.',
  reads: ['labor', 'projects', 'clock', 'society', 'people', 'rules'],
  writes: ['projects', 'structures', 'counters', 'labor', 'ship', 'log'],
  step(context) {
    const { state } = context;
    forgetLargeCrews(state);
    let hands = state.labor.spare;
    const shifts: Shift[] = [];
    const unloading = emptyHold(state, hands);
    if (unloading) {
      shifts.push(unloading);
      hands -= unloading.days;
    }
    for (const project of state.projects) {
      if (hands <= 0) break;
      const shift = workOn(project, hands);
      hands -= shift.days;
      shifts.push(shift);
    }
    state.labor.idle = Math.max(0, hands);
    const ends = sendCrews(context, shifts);
    tellOfFirstSite(state, shifts);
    const finished = shifts.flatMap(({ site }, index) => {
      const project = state.projects.find((other) => other === site);
      return project && project.laborDone >= STRUCTURE_TYPES[project.kind].labor - 1e-9
        ? [{ project, doneDay: ends[index] }]
        : [];
    });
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
        causes: [
          { event: project.decision },
          ...(kite ? kite.causes : []),
          ...(state.ship ? [{ fact: whoBuilt(state, project) }] : []),
        ],
        // Where the town was finished before anybody came, the log stays as it always was.
        ...(state.ship ? { people: [...new Set(project.spells.map(({ person }) => person))] } : {}),
        structures: [structure.id],
      });
    }
  },
};
