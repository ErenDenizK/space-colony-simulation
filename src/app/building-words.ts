/**
 * Who built what, and why: the words for a building, for a site that is still being worked on,
 * and for the ship in which people sleep until they have a house.
 */

import { countOf, listOf, structureName } from '../core/colony/colony.ts';
import { STRUCTURE_TYPES } from '../core/colony/content.ts';
import { robotsFoundry } from '../core/colony/founding.ts';
import { crewOn, shareDone } from '../core/colony/sites.ts';
import {
  DAYS_PER_YEAR,
  type ColonyState,
  type Project,
  type Site,
  type Structure,
} from '../core/colony/types.ts';

/** Buildings that somebody still wants to hear by name. */
const FEW = 4;

const yearOf = (day: number): number => Math.floor(day / DAYS_PER_YEAR);

/** Who led the work on a building, and how many came. Empty where nobody wrote that down. */
export function whoBuiltIt(
  { people }: Pick<ColonyState, 'people'>,
  { lead, crew }: Pick<Site, 'lead' | 'crew'>,
): string {
  const name = lead === null ? null : people[lead]?.name;
  if (!name) return '';
  if (crew < 2) return `${name} built it alone.`;
  return `${name} led the work of ${crew} people.`;
}

/** How a building came to be there, in a sentence or two. */
export function howItBegan(state: ColonyState, structure: Structure): string {
  const { builtDay } = structure;
  if (builtDay >= 1)
    return [`Built in year ${yearOf(builtDay)}.`, whoBuiltIt(state, structure)]
      .filter((words) => words !== '')
      .join(' ');
  if (!state.ship) return 'It came with the first ship.';
  if (structure !== robotsFoundry({ state })) return 'Robots set it up before anybody came.';
  const panels = Math.round((state.flows['cast by robots']?.material ?? 0) / 1000);
  return `Robots cast ${panels} tonnes of wall panels with it, and then it was worn out.`;
}

/** The same as the start of a line of its past. */
export function howItStarted(state: ColonyState, { builtDay }: Structure): string {
  if (builtDay >= 1) return `Built in year ${yearOf(builtDay)}`;
  return state.ship ? 'Set up by robots' : 'Came with the first ship';
}

/** What the council gave as its reasons for a site, in whole sentences. */
export function whyItIsBuilt(state: ColonyState, { decision }: Pick<Site, 'decision'>): string[] {
  const causes = state.log[decision ?? -1]?.causes ?? [];
  return causes.map((cause) => ('fact' in cause ? cause.fact : state.log[cause.event]!.text));
}

/** Words for how far the work is. */
function howFar(share: number): string {
  if (share >= 1) return 'It is finished.';
  if (share <= 0) return 'Nobody has begun yet.';
  if (share > 0.97) return 'It is nearly finished.';
  return `It is ${Math.max(1, Math.round(share * 100))}% finished.`;
}

/** A building site as it is on a day: who works there, how far they are, and why it is built. */
export function aboutSite(
  state: ColonyState,
  site: Project | Structure,
  day: number,
): { title: string; lines: string[] } {
  const here = crewOn(site, day);
  const lead = site.lead === null ? null : state.people[site.lead]!;
  const others = here.filter((id) => id !== site.lead).length;
  const work = shareDone(site, day, STRUCTURE_TYPES[site.kind].labor);
  const lines = [howFar(work)];
  // A finished building remembers of a large crew only who led it.
  const isCut = new Set(site.spells.map(({ person }) => person)).size < site.crew;
  if (lead && isCut) lines.push(whoBuiltIt(state, site));
  else if (lead && here.length > 0)
    lines.push(
      others === 0
        ? `${lead.name} works here now.`
        : `${lead.name} leads the work. ${countOf(others, 'other works', 'others work')} here now.`,
    );
  return { title: structureName(site), lines: [...lines, ...whyItIsBuilt(state, site)] };
}

/** People who slept aboard the ship on a day. 0 in a town that never needed it. */
export function aboardOn({ ship }: Pick<ColonyState, 'ship'>, day: number): number {
  return ship?.days.findLast((one) => one.day <= day)?.aboard ?? 0;
}

/** Whether a person without a house has a bed in the ship on a day. */
export function sleepsAboard(state: ColonyState, home: number | null, day: number): boolean {
  return home === null && aboardOn(state, day) > 0;
}

/** Buildings that people finished between two days, in a few words, or null if there were none. */
export function builtBetween(state: ColonyState, from: number, to: number): string | null {
  const built = state.structures.filter(({ builtDay }) => builtDay > from && builtDay <= to);
  if (built.length === 0) return null;
  if (built.length <= FEW)
    return listOf(
      built.map((one) =>
        one.number === 1 && one.kind !== 'house'
          ? `the first ${STRUCTURE_TYPES[one.kind].label.toLowerCase()}`
          : structureName(one),
      ),
    );
  const houses = built.filter(({ kind }) => kind === 'house').length;
  const all = `${built.length} buildings`;
  if (houses === 0) return all;
  return `${all}, ${houses === 1 ? 'one of them a house' : `${houses} of them houses`}`;
}
