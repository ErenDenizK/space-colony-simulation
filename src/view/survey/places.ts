/**
 * Which building stands on which lot of the survey.
 *
 * The rules of a colony know no places. They only number the plots in the order in which people
 * stake them out, and this module gives each plot its lot. It reads nothing but the colony, so it
 * finds the same lots after every step, after a reload, and in every browser.
 */

import { isRobotsFoundry } from '../../core/colony/founding.ts';
import type { ColonyState, Site, Structure, StructureKind } from '../../core/colony/types.ts';
import { CLEARING_DAYS } from '../settlement.ts';
import { isSized, type Sized } from './sizes.ts';
import { lotsOf, type Lot, type Survey } from './survey.ts';

export interface Places {
  /** The lot of each building and each open site, by the number of its plot. */
  lots: ReadonlyMap<number, Lot>;
  /**
   * How many lots of each kind the survey lacks. `addLots` makes them, and the buildings that have
   * one already keep it.
   */
  lacking: Partial<Record<Sized, number>>;
}

/**
 * Gives a lot to everything that people have built or are building. Whoever comes first takes the
 * next free lot of its kind, or that of a wreck which people had the time to clear away.
 *
 * It goes by the day on which a plot was staked out. The day on which a building is finished is not
 * known while people work on it, so by that day a site could still move.
 */
export function placesOf(state: ColonyState, survey: Pick<Survey, 'sheets'>): Places {
  const free = [...lotsOf(survey)];
  const wrecks = new Map<StructureKind, { fell: number; lot: Lot }[]>();
  const lots = new Map<number, Lot>();
  const lacking: Partial<Record<Sized, number>> = {};
  const sites = [...state.structures, ...state.projects].sort((a, b) => a.plot - b.plot);
  for (const site of sites) {
    const { kind, plot } = site;
    if (!isSized(kind)) throw new Error(`There is no ground for a ${kind} on a survey.`);
    const cleared = stakedOn(state, site) - CLEARING_DAYS;
    const fallen = wrecks.get(kind) ?? [];
    wrecks.set(kind, fallen);
    const old = fallen.findIndex(({ fell }) => fell <= cleared);
    const next = free.findIndex((one) => one.kind === kind);
    const lot = old >= 0 ? fallen.splice(old, 1)[0]!.lot : free.splice(next, next < 0 ? 0 : 1)[0];
    if (!lot) {
      lacking[kind] = (lacking[kind] ?? 0) + 1;
      continue;
    }
    lots.set(plot, lot);
    const fell = fellOn(state, site);
    if (fell !== null) fallen.push({ fell, lot });
  }
  return { lots, lacking };
}

/** The day on which people staked it out, and 0 for what stood there when they came. */
const stakedOn = ({ log }: ColonyState, { decision }: Site): number =>
  decision === null ? 0 : log[decision]!.day;

/**
 * The day on which a building fell for good, or null while it stands. The foundry that robots wore
 * out does not count, because it stays where it is, as the oldest thing in town after the ship.
 */
function fellOn(state: ColonyState, site: Site | Structure): number | null {
  if (!('timeline' in site) || isRobotsFoundry(state, site)) return null;
  return site.timeline.find(({ status }) => status === 'ruined')?.day ?? null;
}
