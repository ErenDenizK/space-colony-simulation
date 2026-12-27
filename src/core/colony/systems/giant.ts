/** Tells people what the giant above them will do to their lives, before it does it. */

import { DAYS_PER_YEAR, STEP_DAYS, type ColonyContext, type ColonySystem } from '../types.ts';
import { LIFE_BELOW } from '../../planet/neighbors.ts';
import { HOURS_OUTSIDE } from '../../planet/rays.ts';
import { eventsOf, record } from '../colony.ts';

/** Eclipses are told where the giant stands clear of the horizon. */
const LOWEST_DEGREES = 4;

/** Rounds to two digits, so that a sentence does not claim more than anyone knows. */
function roughly(value: number): string {
  let step = 1;
  while (value / step >= 100) step *= 10;
  return (Math.round(value / step) * step).toLocaleString('en-US');
}

function tellOfRays(context: ColonyContext): void {
  const { state, facts } = context;
  const { outsideShare, beltMilliSievertPerDay } = facts.site;
  if (state.clock.step !== 1 || outsideShare >= 0.95) return;
  const minutes = Math.max(5, Math.round((1440 * HOURS_OUTSIDE * outsideShare) / 5) * 5);
  const closed = outsideShare < LIFE_BELOW;
  record(state, {
    kind: 'giant',
    weight: closed ? 2 : 1,
    text: closed
      ? 'The giant fills this sky with rays. People stay below, and machines do the work outside.'
      : `The giant’s rays reach the ground. Nobody works outside for more than ${minutes} minutes a day.`,
    causes: [
      {
        fact: `${roughly(beltMilliSievertPerDay)} mSv a day on open ground. 4,000 kill half of those who get them.`,
      },
    ],
  });
}

/**
 * The day of the first eclipse. Where the axis leans much, the shadow passes beside the moon for
 * most of the year. Settlers land two months of a year with twenty-four after the darkest day, as
 * in `seasons.ts`, and the season of eclipses lies around the day on which spring begins.
 */
function firstEclipse(season: number, yearDays: number): number {
  return season >= 1 ? 0 : Math.max(0, (4 / 24 - season / 4) * yearDays);
}

function tellOfEclipse(context: ColonyContext): void {
  const { state, facts } = context;
  const { giant, yearDays } = facts;
  if (!giant || giant.eclipseHours === 0 || giant.heightDegrees < LOWEST_DEGREES) return;
  const day = firstEclipse(giant.eclipseSeason, yearDays ?? DAYS_PER_YEAR);
  if (state.clock.day < day || state.clock.day - STEP_DAYS >= Math.max(day, 1)) return;
  if (eventsOf(state, 'giant').some((event) => event.weight === 0)) return;
  const { eclipseHours } = giant;
  const long =
    eclipseHours < 1.05
      ? `${Math.max(10, Math.round(eclipseHours * 6) * 10)} minutes`
      : `${Number(eclipseHours.toFixed(1))} hours`;
  record(state, {
    kind: 'giant',
    weight: 0,
    text: `The giant covers the sun for the first time. It is dark for ${long}.`,
    causes: [
      { fact: `The giant is ${roughly(giant.widthDegrees / 0.52)} times as wide as our Moon.` },
    ],
  });
}

export const giantSystem: ColonySystem = {
  id: 'giant',
  purpose: 'Says once what the giant does to its moon, so that later trouble can point to it.',
  reads: ['clock'],
  writes: ['log'],
  step(context) {
    if (!context.facts.giant) return;
    tellOfRays(context);
    tellOfEclipse(context);
  },
};
