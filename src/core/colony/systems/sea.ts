/** The ice on the sea beside a town, and the lines in open water that feed a part of it. */

import { clamp } from '../../math.ts';
import type { PlanetFacts } from '../../planet/physics.ts';
import { dayOnSea, isShut, seaYear } from '../../planet/sea-ice.ts';
import { isAfloat, raftRows } from '../afloat.ts';
import {
  countOf,
  living,
  luck,
  move,
  outsideKelvin,
  record,
  spokenDays,
  standing,
  structureName,
} from '../colony.ts';
import { FOOD_USE } from '../content.ts';
import { yearsInWords } from '../polar-night.ts';
import { LINES_GIVE, LINES_LAST_YEARS, LINES_PARTS, SEA_TRIAL, hasSea, seaGrowth } from '../sea.ts';
import { breakStructure } from '../trouble.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonySystem,
  type SeaState,
} from '../types.ts';
import { yearlyUpkeep } from './industry.ts';

/** Days from new lines to their first full harvest (invented; kelp takes about half a year). */
const GROWING_DAYS = 200;

/** The sea as it is on the first day of a year like the usual one, still without lines. */
export function beginSea(facts: PlanetFacts): SeaState {
  const { start } = seaYear(facts);
  const shut = SEA_TRIAL.freezes && isShut(start.iceMeters, true);
  return {
    waterKelvin: start.waterKelvin,
    iceMeters: SEA_TRIAL.freezes ? start.iceMeters : 0,
    shut,
    thickestMeters: start.iceMeters,
    lines: 0,
    grown: 0,
    seedLost: false,
    told: null,
    winters: shut ? [{ from: 0, until: null }] : [],
  };
}

/** Those who were born under the ice and are old enough to say so. */
function firstSound({ state }: ColonyContext, since: number): string {
  const born = living(state).filter(({ bornHere, bornDay }) => bornHere && bornDay >= since);
  const ages = born.map(({ bornDay }) => (state.clock.day - bornDay) / DAYS_PER_YEAR);
  const oldest = Math.floor(Math.max(0, ...ages));
  if (oldest < 4) return '';
  return ` ${countOf(ages.filter((age) => age >= 4).length, 'child hears', 'children hear')} ice break for the first time. The oldest is ${oldest}.`;
}

function turnSea(context: ColonyContext, sea: SeaState): void {
  const { state, facts } = context;
  if (!SEA_TRIAL.freezes) return;
  const air = outsideKelvin(context);
  for (let day = 0; day < STEP_DAYS; day += 1)
    Object.assign(sea, dayOnSea(sea, air, facts.heatFromBelow));
  const shut = isShut(sea.iceMeters, sea.shut);
  sea.thickestMeters = Math.max(sea.thickestMeters, sea.iceMeters);
  if (shut && !sea.shut) {
    const last = sea.winters.at(-1);
    sea.winters.push({ from: state.clock.day, until: null });
    sea.thickestMeters = sea.iceMeters;
    sea.told = record(state, {
      kind: 'milestone',
      weight: last && state.clock.day - last.from < 10 * DAYS_PER_YEAR ? 0 : 1,
      text: `The sea freezes over.${sea.lines > 0 ? ' Nothing grows on the lines below the ice.' : ''}`,
      causes: [
        ...(state.environment.winter === null ? [] : [{ event: state.environment.winter }]),
        {
          fact: `The air is at ${Math.round(air - 273.15)} °C, and the water has given up its warmth.`,
        },
        ...(last?.until
          ? [{ fact: `The sea had been open for ${spokenDays(state.clock.day - last.until)}.` }]
          : [{ fact: 'It is the first time since the landing.' }]),
      ],
    });
  } else if (!shut && sea.shut) {
    const winter = sea.winters.at(-1)!;
    winter.until = state.clock.day;
    const days = state.clock.day - winter.from;
    const isLong = days > 2 * DAYS_PER_YEAR;
    const event = record(state, {
      kind: 'milestone',
      weight: isLong ? 1 : 0,
      text: `The ice breaks after ${isLong ? yearsInWords(days / DAYS_PER_YEAR) : spokenDays(days)}.${firstSound(context, winter.from)}`,
      causes: [
        ...(sea.told === null ? [] : [{ event: sea.told }]),
        { fact: `It had grown ${Math.max(0.1, sea.thickestMeters).toFixed(1)} meters thick.` },
      ],
    });
    // The lines start again from the seed in the tanks.
    sea.grown = 0;
    if (days > SEA_TRIAL.seedYears * DAYS_PER_YEAR) sea.seedLost = true;
    breakRafts(context, sea, event);
  }
  sea.shut = shut;
}

function breakRafts(context: ColonyContext, sea: SeaState, event: number): void {
  if (SEA_TRIAL.breakUp === 0 || !isAfloat(context)) return;
  const { state } = context;
  const rows = raftRows(state);
  const chance = clamp(SEA_TRIAL.breakUp * sea.thickestMeters, 0, 0.8);
  for (const raft of [...standing(state, 'raft')]) {
    if (rows.get(raft.id) !== 0 || raft.status !== 'working') continue;
    if (luck(context, 'floes', raft.id).chance(chance))
      breakStructure(
        context,
        raft,
        [{ event }],
        `Floes break a joint of ${structureName(raft)}.`,
        0,
      );
  }
}

/** Sets out more lines while the sea is open and the stores can spare the rope. */
function tendLines(context: ColonyContext, sea: SeaState): void {
  const { state, facts } = context;
  if (sea.lines > 0) {
    const worn = (sea.lines * LINES_PARTS * STEP_DAYS) / (LINES_LAST_YEARS * DAYS_PER_YEAR);
    if (!sea.shut) {
      const parts = Math.min(worn, state.stocks.parts);
      if (parts > 0) move(state, 'lines in the sea', { parts: -parts });
      if (parts < worn) sea.lines *= 1 - STEP_DAYS / (LINES_LAST_YEARS * DAYS_PER_YEAR);
      sea.grown = Math.min(1, sea.grown + STEP_DAYS / GROWING_DAYS);
    }
  }
  if (!SEA_TRIAL.food || sea.shut || sea.seedLost || state.clock.step % 3 !== 0) return;
  if (state.society.leaving !== null || state.society.strike) return;
  const growth = seaGrowth(facts, 1);
  // Where little grows, or the sea is mostly shut, nobody begins.
  if (growth < 0.3 || (SEA_TRIAL.freezes && seaYear(facts).shutShare > 0.7)) return;
  const eaten = living(state).length * FOOD_USE;
  const wanted = Math.floor((SEA_TRIAL.mostFood * eaten) / (LINES_GIVE * growth) + 0.5);
  if (wanted < sea.lines + 1) return;
  if (state.stocks.parts - LINES_PARTS < yearlyUpkeep(context).parts * 1.2) return;
  move(state, 'lines in the sea', { parts: -LINES_PARTS });
  sea.grown = (sea.grown * sea.lines) / (sea.lines + 1);
  sea.lines += 1;
  if (sea.lines > 1) return;
  record(state, {
    kind: 'decision',
    weight: 1,
    text: 'The council sets out the first lines in the sea, for algae and shellfish.',
    causes: [{ fact: 'What grows in open water needs no lamps, no walls, and no air.' }],
  });
}

export const seaSystem: ColonySystem = {
  id: 'sea',
  purpose: 'Lets the sea freeze and thaw by date, and grows food in it while it is open.',
  reads: ['clock', 'environment', 'people', 'structures', 'society', 'air', 'labor', 'afloat'],
  writes: ['sea', 'structures', 'stocks', 'flows', 'log'],
  step(context) {
    const { state, facts } = context;
    if (!hasSea(facts) || living(state).length === 0) return;
    state.sea ??= beginSea(context.facts);
    turnSea(context, state.sea);
    tendLines(context, state.sea);
  },
};
