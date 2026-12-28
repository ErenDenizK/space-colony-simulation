/** Turns spare hands into finished buildings. */

import { clamp } from '../../math.ts';
import { addStructure, countOf, record, spokenDays, structureName } from '../colony.ts';
import { laborFor } from '../ground.ts';
import { HAULING_PER_TONNE, unload } from '../home-ship.ts';
import { firstKite } from '../kites.ts';
import type { ColonyState, ColonySystem, Project } from '../types.ts';
import { forgetLargeCrews } from '../sites.ts';
import { sendCrews, type Shift } from './roster.ts';

/** Person-days in one step for which there is room on the ramp of the ship (invented). */
const RAMP_DAYS = 40;
/** The most free hands that carry crates, as a share, because building matters more (invented). */
const CARRIERS = 0.25;

/** Free person-days in one step up to which nobody can be spared for the crates (invented). */
const FEW_HANDS = 20;

/**
 * Carries crates out of the ship, while the rest of the free hands build. A handful of people
 * leave them in the hold until they need them, because their food runs out before a greenhouse
 * stands if they do both.
 */
function emptyHold({ ship }: ColonyState, hands: number): Shift | null {
  if (!ship || ship.hold <= 0) return null;
  const needed = (ship.hold / 1000) * HAULING_PER_TONNE;
  const share = CARRIERS * clamp((hands - FEW_HANDS) / (2 * FEW_HANDS), 0, 1);
  const days = Math.min(hands * share, RAMP_DAYS, needed);
  if (days <= 0) return null;
  unload(ship, days < needed ? (days / HAULING_PER_TONNE) * 1000 : ship.hold);
  // On the first day everybody carries, because what the crews need lies behind the food.
  const most = ship.unloading.length === 0 ? hands : days;
  return { site: null, spells: ship.unloading, days, done: 0, most };
}

/** Work on one site in one step. What it is built of has to be there first. */
function workOn(project: Project, hands: number, labor: number): Shift {
  const carried = Math.min(hands, project.haul);
  // Only so many people can work on one site at a time.
  const most = Math.min(hands, carried + 40 + labor * 0.12);
  const built = Math.min(most - carried, labor - project.laborDone);
  project.haul -= carried;
  project.laborDone += built;
  const { laborDone: done, spells } = project;
  return { site: project, spells, days: carried + built, done, most };
}

/** The most free hands that shovel dust or snow out of the yards, as a share (invented). */
const SHOVELERS = 0.4;

/** Clears what the wind has left against the walls. Returns the person-days that it took. */
function clearYards({ land }: ColonyState, hands: number): number {
  if (!land || land.drifts <= 0) return 0;
  const days = Math.min(land.drifts, hands * SHOVELERS);
  land.drifts -= days;
  return days;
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
    trueDay: site.begunDay ?? state.clock.day,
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
  writes: ['land', 'projects', 'structures', 'counters', 'labor', 'ship', 'log'],
  step(context) {
    const { state } = context;
    forgetLargeCrews(state);
    let hands = state.labor.spare;
    hands -= clearYards(state, hands);
    const shifts: Shift[] = [];
    const unloading = emptyHold(state, hands);
    if (unloading) {
      shifts.push(unloading);
      hands -= unloading.days;
    }
    for (const project of state.projects) {
      if (hands <= 0) break;
      const shift = workOn(project, hands, laborFor(context, project));
      hands -= shift.days;
      shifts.push(shift);
    }
    state.labor.idle = Math.max(0, hands);
    const ends = sendCrews(context, shifts);
    tellOfFirstSite(state, shifts);
    const finished = shifts.flatMap(({ site }, index) => {
      const project = state.projects.find((other) => other === site);
      return project && project.laborDone >= laborFor(context, project) - 1e-9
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
        ...(state.ship
          ? {
              people: [...new Set(project.spells.map(({ person }) => person))],
              trueDay: structure.doneDay,
            }
          : {}),
        structures: [structure.id],
      });
    }
  },
};
