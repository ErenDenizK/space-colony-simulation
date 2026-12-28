/**
 * Where the wall panels of a young town lie: in the yard, or beside the buildings that they will
 * become.
 *
 * The rules of a colony count only what no building has asked for yet. A council takes all panels of
 * a building out of that number when it stakes the ground, long before anybody carries one there.
 */

import { STRUCTURE_TYPES } from '../../core/colony/content.ts';
import { HAULING_PER_TONNE } from '../../core/colony/home-ship.ts';
import { shareDone } from '../../core/colony/sites.ts';
import { STEP_DAYS, type ColonyState, type Project, type Site } from '../../core/colony/types.ts';
import { clamp } from '../../core/math.ts';
import { PANEL, PANELS_IN_STACK } from '../objects/plots.ts';

/**
 * Shares of the work on a building between which its panels go from the pile into its walls. Before
 * that, the scaffold goes up, and after that, it comes down.
 */
const BUILT_IN = { from: 0.35, to: 0.9 };

/**
 * Whether a building goes up act by act, see `works.ts`: a house for which others waited in the ship
 * when the council decided to build it. That stays so until it is done, also after the ship is empty.
 */
export function isByHand({ log, ship }: ColonyState, { kind, decision }: Site): boolean {
  if (kind !== 'house' || !ship) return false;
  const day = decision === null ? 0 : (log[decision]?.day ?? Infinity);
  return ship.aboard > 0 || (ship.days.findLast((one) => one.day <= day)?.aboard ?? 0) > 0;
}

/** The step of the calendar that a state stands at. Its sites know already where they end up. */
type Now = Pick<ColonyState, 'clock'>;

/** How much of what a building needs has been carried to it by a day, from 0 to 1. */
function carried({ kind, haul, begunDay }: Project, { clock }: Now, day: number): number {
  if (begunDay === null || day <= begunDay) return 0;
  const { material, parts, electronics } = STRUCTURE_TYPES[kind];
  // Nobody writes down how much there was to carry, but that follows from what a building weighs.
  const all = ((material + parts + electronics) / 1000) * HAULING_PER_TONNE;
  const share = all > 0 ? 1 - clamp(haul / all, 0, 1) : 1;
  // Whoever began in this step has carried nothing at its start. See `withWorkUnderWay`.
  if (begunDay < clock.day) return share;
  return share * clamp((day - begunDay) / (clock.day + STEP_DAYS - begunDay), 0, 1);
}

/** How many panels lie beside a building that people work on, on a day. */
export function panelsAt(project: Project, now: Now, day: number): number {
  const { material, labor } = STRUCTURE_TYPES[project.kind];
  const done = shareDone(project, day, labor);
  const inWalls = clamp((done - BUILT_IN.from) / (BUILT_IN.to - BUILT_IN.from), 0, 1);
  return Math.round((material * carried(project, now, day) * (1 - inWalls)) / PANEL.kilograms);
}

/**
 * How many panels lie in the yard on a day: those that no building has asked for, and those that
 * wait there for somebody to fetch them. What the ship brought stays in its hold until people unload
 * it.
 */
export function panelsInYard(state: ColonyState, day: number): number {
  const { stocks, ship, projects } = state;
  const waiting = projects.reduce(
    (sum, one) => sum + STRUCTURE_TYPES[one.kind].material * (1 - carried(one, state, day)),
    0,
  );
  const outside = Math.max(0, stocks.material - (ship?.panels ?? 0));
  return Math.round((outside + waiting) / PANEL.kilograms);
}

/**
 * How many panels stand on each rack, for racks in the order in which people fill them. They take
 * from the last one, so the racks nearest to the gate are empty first.
 */
export function stacked(panels: number, stacks: number, most: number): number[] {
  // Once all racks hold that many, each takes one more in turn, so nobody has to move a piece.
  const extra = Math.max(0, panels - LEAST_FULL * stacks);
  return Array.from({ length: stacks }, (_, i) =>
    extra > 0
      ? Math.min(most, LEAST_FULL + Math.floor((extra + i) / stacks))
      : clamp(panels - i * LEAST_FULL, 0, LEAST_FULL),
  );
}
/** Nobody begins a new rack before the last one holds so many. */
const LEAST_FULL = 8;

/**
 * Racks stand in the yard in rows of so many. The one farthest from the gate has one more, because
 * nobody has to get past it.
 */
export const RACKS_IN_ROW = 6;
export const RACKS_AT_BACK = RACKS_IN_ROW + 1;

/**
 * How many racks stand in the yard: as many rows as the panels need, and at least one. The iron of
 * all others is needed elsewhere, so nobody leaves them there. In 40 years of the trial, that number
 * changes seven times. With a rack to spare, it would be 21 times.
 */
export function racksInYard(panels: number, racks: number): number {
  const used = stacked(panels, racks, PANELS_IN_STACK).filter((one) => one > 0).length;
  const rows = Math.ceil(Math.max(0, used - RACKS_AT_BACK) / RACKS_IN_ROW);
  return Math.min(racks, RACKS_AT_BACK + RACKS_IN_ROW * rows);
}
