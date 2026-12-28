/**
 * What a town has from open water: food from lines of algae and shellfish, and a place where ships
 * come down when there is no land. A trial of step 4 in `docs/working/worlds-worth-choosing.md`.
 */

import { clamp } from '../math.ts';
import { iceThatCarries, seaYear, type SeaYear } from '../planet/sea-ice.ts';
import type { PlanetFacts } from '../planet/physics.ts';
import { isAfloat } from './afloat.ts';
import { ageYears, living } from './colony.ts';
import { FOOD_USE, GREENHOUSE_FEEDS } from './content.ts';
import { DAYS_PER_YEAR, type ColonyContext, type ColonyState } from './types.ts';

/**
 * What the trial varies. Only its own scripts and tests change these, and before a colony is
 * founded. Nothing of this is meant to stay.
 */
export const SEA_TRIAL = {
  /** Whether the sea can freeze over at all. */
  freezes: true,
  /** Whether people set out lines for food. */
  food: true,
  /**
   * Share of the food that can come from the sea (invented). Salt and iodine limit how much of it
   * people can eat.
   */
  mostFood: 0.4,
  /**
   * Who knows of the winter to come: everybody, those who have lived through one, or nobody. With
   * `never`, the council does not even fill the gap once the sea is shut, which no council would
   * do. It shows what the council's repair hides. With `spare`, greenhouses feed everybody all the
   * same, and the sea is only something on top.
   */
  foresight: 'calendar' as 'calendar' | 'witness' | 'blind' | 'never' | 'spare',
  /** Whether ships that need water stay away while there is ice. */
  ships: true,
  /** Whether thick ice carries a ship. If not, none comes down until the sea is open. */
  iceCarries: true,
  /**
   * Chance that a joint of an outer raft breaks when the ice breaks up, for each meter that it was
   * thick. What floes do to rafts is not known, so it is 0 unless a trial asks.
   */
  breakUp: 0,
  /** Years without open water after which the algae and shellfish are dead for good, or Infinity. */
  seedYears: Infinity,
};

/** Whether there is a sea beside the town or under it. */
export function hasSea(facts: PlanetFacts): boolean {
  return facts.water === 'sea' && facts.site.kind !== 'floating';
}

/** Light at which algae grow as fast as they can, in watts of sunlight per m² (from memory). */
const ENOUGH_LIGHT = 100;
/** Water warmer than this suits none of the algae that are farmed on Earth (from memory). */
const TOO_WARM = 308;

/** How well things grow in open water, from 0 to 1, for light relative to the mean of the year. */
export function seaGrowth(facts: PlanetFacts, light: number): number {
  if (!facts.star || facts.site.temperatureKelvin > TOO_WARM) return 0;
  return clamp((facts.site.panelLight * light * facts.star.plantLightQuality) / ENOUGH_LIGHT, 0, 1);
}

/** Kilograms of food that one set of lines gives in a day: as much as a greenhouse of the start. */
export const LINES_GIVE = GREENHOUSE_FEEDS * FOOD_USE;
/** Kilograms of rope, floats, and anchors for one set, and the years that they last (invented). */
export const LINES_PARTS = 1_500;
export const LINES_LAST_YEARS = 8;
/** Days of growers for one set and step. A greenhouse takes 8 (invented). */
export const LINES_CREW = 5;
/** Kilowatts for pumps and for drying one set of lines (invented). */
export const LINES_POWER = 6;

const isLive = ({ sea }: ColonyState): boolean => sea !== undefined && !sea.shut && !sea.seedLost;

/** Food from the sea in one day now, in kilograms. */
export function seaHarvest({ state, facts }: ColonyContext): number {
  const { sea } = state;
  if (!sea || !isLive(state)) return 0;
  const care = 0.25 + 0.75 * state.labor.coverage.grower;
  return (
    sea.lines * sea.grown * LINES_GIVE * seaGrowth(facts, state.environment.lightFactor) * care
  );
}

/** Growers that the lines keep busy in one step. In a shut sea, only the tanks with seed. */
export function seaCrew(state: ColonyState): number {
  return (state.sea?.lines ?? 0) * (isLive(state) ? LINES_CREW : 0.5);
}

export function seaPower(state: ColonyState): number {
  return (state.sea?.lines ?? 0) * (isLive(state) ? LINES_POWER : 0.5);
}

/** Heat for a shaft that stays open, and for water at its freezing point (derived, rounded up). */
const UNDER_ICE = 0.02;

/** Energy to win one kilogram of water now. Under the ice, the sea is still there. */
export function waterEnergy({ state, facts }: ColonyContext): number {
  return facts.waterKilowattHoursPerKilogram + (state.sea?.shut ? UNDER_ICE : 0);
}

/** Whether anybody still alive here has lived through a shut sea, old enough to tell of it. */
export function hasWitness(state: ColonyState): boolean {
  const { winters } = state.sea!;
  return winters.some(({ from, until }) =>
    living(state).some(
      (person) =>
        person.arrivedDay <= from + 0.5 * ((until ?? state.clock.day) - from) &&
        ageYears(state, person) - (state.clock.day - from) / DAYS_PER_YEAR > 6,
    ),
  );
}

/** Years that it takes to build greenhouses in the place of the lines (invented). */
const LEAD_YEARS = 3;

/** Days until the sea is expected to shut, and how long it will stay shut. Null for never. */
export function nextWinter({ facts, state }: ColonyContext): { in: number; days: number } | null {
  if (!SEA_TRIAL.freezes) return null;
  const { winter }: SeaYear = seaYear(facts);
  if (!winter) return null;
  const year = Math.max(10, Math.round(facts.yearDays ?? 365));
  const today = state.clock.day % year;
  return { in: (winter.shuts - today + year) % year, days: winter.days };
}

/** Kilograms of food a day that the council counts on from the lines when it plans greenhouses. */
export function seaCounted(context: ColonyContext, storeDays: number): number {
  const { state, facts } = context;
  const { sea } = state;
  if (!sea || sea.lines === 0 || sea.seedLost || SEA_TRIAL.foresight === 'spare') return 0;
  const full = sea.lines * sea.grown * LINES_GIVE * 0.82 * seaGrowth(facts, 1);
  if (SEA_TRIAL.foresight === 'never') return full;
  const knows =
    SEA_TRIAL.foresight === 'calendar' || (SEA_TRIAL.foresight === 'witness' && hasWitness(state));
  if (!knows) return sea.shut ? 0 : full;
  const winter = nextWinter(context);
  if (!winter) return sea.shut ? 0 : full;
  // A store carries a town through a short winter if the greenhouses fill it in the summer.
  const share = Math.min(1, full / Math.max(1, living(state).length * FOOD_USE));
  if (winter.days * share < 0.6 * storeDays) return full * (1 - seaYear(facts).shutShare);
  if (sea.shut) return 0;
  return full * clamp(winter.in / (LEAD_YEARS * DAYS_PER_YEAR) - 1, 0, 1);
}

/** Whether a ship can come down here now. Where there is land, always. */
export function canComeDown(context: ColonyContext): boolean {
  const { sea } = context.state;
  if (!sea || !SEA_TRIAL.ships || !isAfloat(context) || (!sea.shut && sea.iceMeters < 0.05))
    return true;
  if (!SEA_TRIAL.iceCarries) return false;
  // The freight, and as much again for the ship (invented).
  const tonnes = 2 * context.experiment.planet.parameters.supplyCargoTonnes;
  return sea.iceMeters >= iceThatCarries(tonnes, context.facts.gravity);
}
