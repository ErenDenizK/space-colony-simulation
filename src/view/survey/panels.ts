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
import { STEP_DAYS, type ColonyState, type Project } from '../../core/colony/types.ts';
import { clamp } from '../../core/math.ts';
import { PANEL } from '../objects/plots.ts';

/**
 * Shares of the work on a building between which its panels go from the pile into its walls. Before
 * that, the scaffold goes up, and after that, it comes down.
 */
const BUILT_IN = { from: 0.35, to: 0.9 };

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
 * How many panels lie on each stack, for stacks in the order in which people fill them. They take
 * from the last one, so the stacks nearest to the gate are empty first.
 */
export function stacked(panels: number, stacks: number, most: number): number[] {
  const each = clamp(Math.ceil(panels / Math.max(1, stacks)), LEAST_HIGH, most);
  return Array.from({ length: stacks }, (_, i) => clamp(panels - i * each, 0, each));
}
/** Nobody begins a new stack before the last one is as high as this. */
const LEAST_HIGH = 7;
