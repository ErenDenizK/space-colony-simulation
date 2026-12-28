/**
 * Building sites: where a building will stand, what it is called from its first day on, and what
 * anyone can ask about the people who built it.
 */

import { clamp } from '../math.ts';
import {
  STEP_DAYS,
  type ColonyState,
  type Manner,
  type Project,
  type Site,
  type Spell,
  type Structure,
  type StructureKind,
} from './types.ts';
import { mannerNow } from './ways.ts';

/** A building goes on naming everybody who worked on it, up to this many (invented). */
export const MOST_NAMES = 30;

/** Days of the colony with two digits, which is a quarter of an hour. More would only fill files. */
export function roundDay(day: number): number {
  return Math.round(day * 100) / 100;
}

/** Stakes out a place for a building, and gives it the name that it will keep. */
export function stakeOut(
  state: ColonyState,
  kind: StructureKind,
  decision: number | null = null,
  manner: Manner | null = mannerNow(state, kind),
): Site {
  const same = ({ kind: other }: Site): boolean => other === kind;
  const plot = state.counters.plot;
  state.counters.plot += 1;
  return {
    kind,
    plot,
    number: 1 + state.structures.filter(same).length + state.projects.filter(same).length,
    decision,
    begunDay: null,
    lead: null,
    crew: 0,
    spells: [],
    growth: [],
    manner,
  };
}

/** Writes down a stretch of work. Whoever simply stays goes on with the last one. */
export function addSpell(spells: Spell[], { person, from, until, days }: Spell): void {
  const work = roundDay(days);
  if (work <= 0) return;
  const last = spells.findLast((one) => one.person === person);
  if (last && last.until >= roundDay(from)) {
    last.until = roundDay(until);
    last.days = roundDay(last.days + work);
  } else spells.push({ person, from: roundDay(from), until: roundDay(until), days: work });
}

/** Writes down how far a site is. `from` is the day on which this stretch of work began. */
export function addGrowth({ growth }: Site, from: number, day: number, labor: number): void {
  const last = growth.at(-1);
  // Nobody came in between, so nothing grew.
  if (last && last.day < from) growth.push({ day: from, labor: last.labor });
  growth.push({ day, labor: roundDay(labor) });
}

/**
 * Lets the buildings of the last step forget a large crew down to who led it. In that step itself
 * they still name everybody, because the page shows the last days of the work, and the people who
 * worked longest on a house move in. The first houses, built while people still slept in the ship,
 * never forget.
 */
export function forgetLargeCrews({ structures, ship, clock }: ColonyState): void {
  for (let i = structures.length - 1; i >= 0; i -= 1) {
    const structure = structures[i]!;
    const { builtDay, kind, crew, spells, lead } = structure;
    if (builtDay < clock.day - STEP_DAYS) return;
    if (crew <= MOST_NAMES || (kind === 'house' && ship && ship.ended === null)) continue;
    structure.spells = spells.filter(({ person }) => person === lead);
  }
}

/** Everybody who worked on something on a day, in the order in which they came. */
export function crewOn({ spells }: Pick<Site, 'spells'>, day: number): number[] {
  return spells.flatMap(({ person, from, until }) => (from <= day && day < until ? [person] : []));
}

/**
 * Share of the work on a site that was done on a day, from 0 to 1. `labor` is all the work that
 * it takes, in person-days.
 */
export function shareDone(
  site: Pick<Site, 'begunDay' | 'growth'>,
  day: number,
  labor: number,
): number {
  const { begunDay, growth } = site;
  const next = growth.findIndex((mark) => mark.day > day);
  if (next < 0) return clamp((growth.at(-1)?.labor ?? 0) / labor, 0, 1);
  const to = growth[next]!;
  const from = growth[next - 1] ?? { day: begunDay ?? to.day, labor: 0 };
  if (day <= from.day) return clamp(from.labor / labor, 0, 1);
  const part = (day - from.day) / (to.day - from.day);
  return clamp((from.labor + (to.labor - from.labor) * part) / labor, 0, 1);
}

/**
 * Every site that was staked out on a day and not finished yet, in the order of the plots. What
 * stood before the first landing never was one.
 */
export function openSites(state: ColonyState, day: number): (Project | Structure)[] {
  const isOpen = (site: Project | Structure): boolean =>
    site.decision !== null &&
    state.log[site.decision]!.day <= day &&
    !('doneDay' in site && site.doneDay <= day);
  return [...state.structures, ...state.projects].filter(isOpen).sort((a, b) => a.plot - b.plot);
}
