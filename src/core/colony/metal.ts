/**
 * Everything that the rules know about metal: what a part holds, what comes back from worn parts
 * and wrecks, what is lost, and where new metal comes from. No other file has a number for it.
 *
 * On rock, metal is no question. Ore lies under every town, and a kilogram of parts costs a bit
 * more than a kilogram of building material. Where `facts.farRock` is set, there is no ore:
 * what landed is all there is. Then every part that is made takes metal out of `stocks.scrap`,
 * and every part that wears out puts most of its metal back.
 */

import type { FarRock } from '../planet/water.ts';
import type { PlanetFacts } from '../planet/physics.ts';
import { shipTrouble } from './burden.ts';
import { living, move, record, structureName, typeOf } from './colony.ts';
import type { ColonyContext, ColonyState, EventCause, Structure } from './types.ts';

/** Kilograms of building material that go into a kilogram of parts, on rock (invented). */
const MATERIAL_PER_PART = 1.25;

/**
 * Share of a spare part that has to be metal. Whoever knows more makes pipes and brackets out of
 * plastic and fibers (invented).
 */
function metalShare({ society }: ColonyState): number {
  return 0.8 - 0.4 * society.technology;
}

/**
 * Share of the metal in a worn part that comes back. At home, steel comes back to 70 to 90%, and
 * only 18 of 60 metals to more than half (UNEP 2011, excerpt; steel from memory). A town that
 * lives on it wastes less (invented).
 */
function metalKept({ society }: ColonyState): number {
  return 0.7 + 0.25 * society.technology;
}

/** Share of the first ship's load that its empty hull adds in metal (invented). */
const HULL_SHARE = 0.05;
/** Share of the metal of a wreck that people get out of it (invented). */
const WRECK_SHARE = 0.6;
/** The same for a building that was taken apart for its machines before (invented). */
const PICKED_SHARE = 0.35;
/** Days in which a town without rock takes a wreck apart (invented). */
const CLEARING_DAYS = 400;

/** Metal in the stores, as scrap and in spare parts, in kilograms. */
export function metalInStore(state: ColonyState): number {
  return state.stocks.scrap + state.stocks.parts * metalShare(state);
}

/** Spare parts that the stores would give, with all scrap made into parts, in kilograms. */
export function partsInStore(state: ColonyState): number {
  return state.stocks.parts + state.stocks.scrap / metalShare(state);
}

/** Whether people live on ore, or on what they brought. */
export function hasOre({ farRock }: Pick<PlanetFacts, 'farRock'>): boolean {
  return farRock === null;
}

/** The most spare parts that metal and material in store allow to make now, in kilograms. */
export function mostParts({ state, facts }: ColonyContext): number {
  const { material, scrap } = state.stocks;
  if (hasOre(facts)) return material / MATERIAL_PER_PART;
  const share = metalShare(state);
  return Math.min(scrap / share, material / (MATERIAL_PER_PART * (1 - share)));
}

/** Makes spare parts, and takes what they are made of out of the stores. */
export function makeParts({ state, facts }: ColonyContext, parts: number): void {
  if (hasOre(facts)) {
    move(state, 'parts made', { parts, material: -MATERIAL_PER_PART * parts });
    return;
  }
  const share = metalShare(state);
  move(state, 'parts made', {
    parts,
    material: -MATERIAL_PER_PART * (1 - share) * parts,
    scrap: -share * parts,
  });
}

/** Takes back the metal of parts that were replaced. On rock, nobody bothers. */
export function keepWorn({ state, facts }: ColonyContext, parts: number): void {
  if (hasOre(facts) || parts <= 0) return;
  move(state, 'worn parts', { scrap: parts * metalShare(state) * metalKept(state) });
}

/** Where there is no ore, the empty hull of the first ship is the first metal in store. */
export function landHull({ state, facts }: ColonyContext, cargo: number): void {
  if (!hasOre(facts)) move(state, 'first cargo', { scrap: cargo * HULL_SHARE });
}

/** Opens the books of a town without rock, and says that there is no more metal than this. */
export function noteFarRock({ facts, state }: ColonyContext): void {
  const { farRock } = facts;
  if (!farRock) return;
  const alone = state.supply.nextShipDay === null;
  const told = record(state, {
    kind: 'milestone',
    weight: 1,
    text: `${NO_ROCK[farRock.through]} ${
      alone ? 'The metal on board is all they will ever have.' : 'Every bolt has to come by ship.'
    }`,
    causes: [{ fact: describeWayDown(farRock, facts), always: true }],
  });
  const first = metalInStore(state);
  state.metal = { told, first, least: first, scarce: null };
}

const NO_ROCK: Record<FarRock['through'], string> = {
  ice: 'There is no rock here, only ice.',
  air: 'The clouds hold carbon for walls, but no metal.',
  sea: 'There is no rock here, only water.',
};

/** A number of kilometers as people would say it: 7, 54, 120, 500. */
function sayKilometers(kilometers: number): string {
  const unit = kilometers < 100 ? 1 : kilometers < 250 ? 10 : 100;
  return String(Math.max(1, Math.round(kilometers / unit) * unit));
}

function describeWayDown({ through, kilometers }: FarRock, { surfaceKelvin }: PlanetFacts): string {
  const far = sayKilometers(kilometers);
  if (through !== 'air') {
    return `About ${far} ${far === '1' ? 'kilometer' : 'kilometers'} of ${through === 'ice' ? 'ice' : 'water'} lie above the nearest rock.`;
  }
  const celsius = Math.round(surfaceKelvin - 273.15);
  return `The nearest ore lies ${far} kilometers below, where it is ${celsius} °C ${celsius > 0 ? 'hot' : 'cold'}.`;
}

/**
 * A town without rock has one mine: its own wrecks. After about a year, nothing is left of one
 * where it stood. A spent reactor stays, because nobody can touch what is in it, and what was cut
 * loose is gone.
 */
export function clearWrecks(context: ColonyContext): void {
  const { state, facts } = context;
  if (hasOre(facts) || living(state).length === 0) return;
  for (const structure of state.structures) {
    if (structure.status !== 'ruined' || structure.clearedDay !== null) continue;
    const { day, ending } = structure.timeline.at(-1)!;
    if (ending === 'spent' || ending === 'cut loose') continue;
    if (state.clock.day - day < CLEARING_DAYS) continue;
    clearWreck(state, structure, ending === 'taken apart' ? PICKED_SHARE : WRECK_SHARE);
  }
}

function clearWreck(state: ColonyState, structure: Structure, share: number): void {
  const metal = typeOf(structure).parts * metalShare(state) * share;
  move(state, 'wrecks', { scrap: metal });
  structure.clearedDay = state.clock.day;
  record(state, {
    kind: 'cleared',
    weight: 0,
    text: `Nothing is left of ${structureName(structure)}. Its metal becomes spare parts.`,
    causes: [
      ...(structure.brokenBy === null ? [] : [{ event: structure.brokenBy }]),
      ...noMetal(state),
    ],
    structures: [structure.id],
  });
}

/** Points to the day on which people saw that there is no rock here. */
function noMetal({ metal }: ColonyState): EventCause[] {
  return metal ? [{ event: metal.told }] : [];
}

/** Years of upkeep in parts and scrap below which metal counts as scarce (invented). */
const SCARCE_YEARS = 3;

/** Follows the metal of a town without rock, and says when it gets scarce. */
export function watchMetal(context: ColonyContext, yearlyParts: number): void {
  const { state } = context;
  const { metal } = state;
  if (!metal) return;
  metal.least = Math.min(metal.least, metalInStore(state));
  const years = partsInStore(state) / Math.max(1, yearlyParts);
  if (metal.scarce !== null) {
    if (years > SCARCE_YEARS * 1.6) metal.scarce = null;
    return;
  }
  if (years > SCARCE_YEARS) return;
  metal.scarce = record(state, {
    kind: 'decision',
    weight: 2,
    text: 'Metal is getting scarce. Wrecks are taken apart down to the last bolt.',
    causes: [
      ...shipTrouble(state),
      ...noMetal(state),
      {
        fact: `A worn part gives back ${Math.round(20 * metalKept(state)) * 5}% of its metal. Nothing here replaces the rest.`,
      },
    ],
  });
}

/**
 * Parts that the council lets go into new buildings, in kilograms, by what all metal in store
 * would give. Without ore, a careful council holds back more for the years to come (invented).
 */
export function partsToSpare(
  { state, facts }: ColonyContext,
  yearlyParts: number,
  urgent: boolean,
): number {
  if (hasOre(facts)) return Infinity;
  const alone = state.supply.nextShipDay === null;
  const years = urgent ? 1.5 : alone ? 2 + 8 * state.society.caution : 2;
  return partsInStore(state) - years * yearlyParts;
}

/** Years of upkeep for which scrap has to be there before other reasons count (invented). */
const EMPTY_YEARS = 0.1;

/** Why no parts can be made, if it is for want of metal and not of hands or power. */
export function metalCauses({ state }: ColonyContext, yearlyParts: number): EventCause[] {
  if (!state.metal || state.stocks.scrap > EMPTY_YEARS * yearlyParts * metalShare(state)) return [];
  const { scarce } = state.metal;
  return scarce === null ? noMetal(state) : [{ event: scarce }, ...noMetal(state)];
}
