/**
 * What the program can tell about living at a place before anybody lands there. Every number is one that
 * the rules work with, and they know less than the eye: light, warmth, and the year belong to a place.
 * Wind, water, and air belong to the whole planet, and no rule reads the ground. So this says as well
 * what does not differ, and nobody has to look for a reason where there is none.
 */

import { foundColony } from '../colony/engine.ts';
import { bestGenerator } from '../colony/systems/planner.ts';
import { climateKilowatts, generatorOutput } from '../colony/systems/power.ts';
import type { StructureKind } from '../colony/types.ts';
import { createExperiment } from '../experiment.ts';
import { log } from '../math.ts';
import type { Planet } from '../planet/parameters.ts';
import { landedAt } from './point.ts';
import { proposePlaces, type Proposal } from './proposals.ts';

export interface Prospect {
  readonly proposal: Proposal;
  /** The planet as it is for whoever lands there. */
  readonly planet: Planet;
  /** Starlight on a panel, the nights counted, in the mean of a year: watts per square meter. */
  readonly lightWatts: number;
  /** Light in the darkest weeks of the year, as a share of that. */
  readonly darkestShare: number;
  /** Days of each year on which the star does not rise. */
  readonly darkDays: number;
  /** The longest usual night in hours, and 0 where the star never sets. */
  readonly nightHours: number;
  readonly kelvin: number;
  /** What a council would build for power at the landing, or null where no machine is worth it. */
  readonly source: StructureKind | null;
  /** What one of them gives in the mean of a year, in kilowatts. 0 without one. */
  readonly sourceKilowatts: number;
  /** What one house takes to keep warm or cool, in kilowatts. */
  readonly houseKilowatts: number;
}

/**
 * What decides between the places. `star`: power comes from the star at one of them at least, and the
 * places differ in it. `alike`: power comes from the wind or the ground, as well at one place as at
 * the next, or the star gives all of them as much. `none`: no machine gives enough anywhere.
 */
export type Verdict = 'star' | 'alike' | 'none';

/** How many places a visitor chooses between. */
export const SHOWN = 3;
/** Power that a town has without any machine that is worth building, in kilowatts (invented). */
const SCRAPS = 5;
/** So much colder weighs as much as power that is less by a factor of e (invented). */
const KELVIN_APART = 40;
/** What another kind of place adds to the distance (invented). It decides only where all else is alike. */
const OTHER_KIND = 0.15;
/** Places differ from here on: one has two thirds of the power of the other in its darkest weeks (invented). */
const DIFFERS = 0.4;

export function prospectAt(planet: Planet, proposal: Proposal): Prospect {
  const landed = landedAt(planet, proposal.point);
  // What a council finds best does not depend on luck, so any seed will do.
  const context = foundColony(createExperiment(landed, 1));
  const { site, yearDays } = context.facts;
  const { polarNight, winterLight } = site.seasons;
  const source = bestGenerator(context);
  return {
    proposal,
    planet: landed,
    lightWatts: site.panelLight,
    darkestShare: winterLight,
    darkDays: polarNight && yearDays ? (polarNight.to - polarNight.from) * yearDays : 0,
    nightHours: site.nightHours,
    kelvin: site.temperatureKelvin,
    source,
    sourceKilowatts: source ? generatorOutput(context.facts, source) : 0,
    houseKilowatts: climateKilowatts(site.temperatureKelvin, site.airDensity),
  };
}

/** Power on which a town can count in the darkest weeks, from one machine, in kilowatts. */
export function surePower({ source, sourceKilowatts, darkestShare }: Prospect): number {
  return source === 'solar-field' ? sourceKilowatts * darkestShare : sourceKilowatts;
}

const powerApart = (a: Prospect, b: Prospect): number =>
  Math.abs(log((surePower(a) + SCRAPS) / (surePower(b) + SCRAPS)));

const apart = (a: Prospect, b: Prospect): number =>
  powerApart(a, b) +
  Math.abs(a.kelvin - b.kelvin) / KELVIN_APART +
  (a.proposal.kind === b.proposal.kind ? 0 : OTHER_KIND);

/**
 * Three of the proposed places that differ as much as they can in what the rules know. The first one is
 * where one can live best by its land, if there is such a place.
 */
export function choosePlaces(all: readonly Prospect[]): Prospect[] {
  const chosen = all.slice(0, 1);
  const left = all.slice(1);
  while (chosen.length < SHOWN && left.length > 0) {
    const nearest = left.map((one) => Math.min(...chosen.map((other) => apart(one, other))));
    chosen.push(...left.splice(nearest.indexOf(Math.max(...nearest)), 1));
  }
  return chosen;
}

/** The places between which a visitor chooses. None where there is no ground. */
export function placesFor(planet: Planet): Prospect[] {
  return choosePlaces(proposePlaces(planet).map((proposal) => prospectAt(planet, proposal)));
}

export function verdictOn(places: readonly Prospect[]): Verdict {
  if (places.every(({ source }) => source === null)) return 'none';
  const differ = places.some((a) => places.some((b) => powerApart(a, b) > DIFFERS));
  return differ && places.some(({ source }) => source === 'solar-field') ? 'star' : 'alike';
}
