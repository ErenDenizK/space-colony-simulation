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
import {
  eventsOf,
  living,
  move,
  record,
  structureName,
  standing,
  structuresOf,
  typeOf,
} from './colony.ts';
import type { ColonyContext, ColonyState, EventCause, Structure, StructureKind } from './types.ts';

/** Kilograms of building material that go into a kilogram of parts, on rock (invented). */
const MATERIAL_PER_PART = 1.25;

/**
 * Share of a spare part that has to be metal. Whoever knows more makes pipes and brackets out of
 * plastic and fibers (invented).
 */
export function metalShare({ society }: ColonyState): number {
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
/**
 * Share of the metal of a wreck that people get out of it (invented). Machines that found a use
 * elsewhere before are at most 45% of it.
 */
const WRECK_SHARE = 0.55;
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

/** Years of upkeep for which a sinking platform keeps its scrap (invented). */
const SCRAP_YEARS = 5;

/**
 * Scrap that nobody will make parts of for years, in kilograms: without a workshop all of it,
 * and without a foundry what the building material in store is too little for.
 */
export function idleScrap({ state }: ColonyContext, yearlyParts: number): number {
  const { scrap, material } = state.stocks;
  if (standing(state, 'workshop').length === 0) return scrap;
  const share = metalShare(state);
  const mixed =
    standing(state, 'foundry').length > 0 ? Infinity : material / (MATERIAL_PER_PART * (1 - share));
  return Math.max(0, scrap - share * Math.min(SCRAP_YEARS * yearlyParts, mixed));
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
  state.metal = { told, first, least: first, scarce: null, halted: null };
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
  const what = through === 'ice' ? 'ice' : 'water';
  // Under so much ice, nobody knows how far it is pressed together.
  if (through !== 'air' && kilometers > 1000) {
    return `More than a thousand kilometers of ${what} lie above the nearest rock.`;
  }
  if (through !== 'air') {
    return far === '1'
      ? `About a kilometer of ${what} lies above the nearest rock.`
      : `About ${far} kilometers of ${what} lie above the nearest rock.`;
  }
  const celsius = Math.round(surfaceKelvin - 273.15);
  return `The nearest ore lies ${far} kilometers below, where it is ${celsius} °C ${celsius > 0 ? 'hot' : 'cold'}.`;
}

/**
 * A town without rock has one mine: its own wrecks. After about a year, nothing is left of one
 * where it stood. A reactor stays, because nobody can touch what is in it.
 */
export function clearWrecks(context: ColonyContext): void {
  const { state, facts } = context;
  if (hasOre(facts) || living(state).length === 0) return;
  for (const structure of state.structures) {
    if (structure.status !== 'ruined' || structure.clearedDay !== null) continue;
    if (structure.sunkDay !== null) continue;
    if (structure.kind === 'reactor') continue;
    if (state.clock.day - structure.timeline.at(-1)!.day < CLEARING_DAYS) continue;
    clearWreck(state, structure);
  }
}

function clearWreck(state: ColonyState, structure: Structure): void {
  const metal = typeOf(structure).parts * metalShare(state) * WRECK_SHARE;
  move(state, 'wrecks', { scrap: metal });
  structure.clearedDay = state.clock.day;
  record(state, {
    kind: 'cleared',
    weight: 0,
    text: `Nothing is left of ${structureName(structure)}. Its metal goes into the stores.`,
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
/** The same while ships still come and bring parts (invented). */
const SCARCE_YEARS_WITH_SHIPS = 1;

/** Metal that went down with the rafts, in kilograms, by what people could still have made of it. */
function sunkMetal(state: ColonyState): number {
  const parts = state.structures.reduce(
    (sum, structure) => sum + (structure.sunkDay === null ? 0 : typeOf(structure).parts),
    0,
  );
  return parts * metalShare(state);
}

/** Share of the first metal that has to lie on the bottom before it is a reason (invented). */
const SUNK_COUNTS = 0.15;

/** Points to the last raft that went down, once much of the metal lies on the bottom. */
function sunkCauses(state: ColonyState): EventCause[] {
  const sunk = sunkMetal(state);
  if (!state.metal || sunk < SUNK_COUNTS * state.metal.first) return [];
  const last = state.structures.findLast(
    ({ kind, sunkDay }) => kind === 'raft' && sunkDay !== null,
  );
  if (!last || last.brokenBy === null) return [];
  return [
    { event: last.brokenBy },
    { fact: `${Math.round(sunk / 1000)} tonnes of metal lie on the bottom of the sea.` },
  ];
}

/** What is left of the ship when the log speaks of it, as shares of the metal that landed. */
const THIRD_GONE = 2 / 3;
const USED_UP = 0.08;

const NO_SHIP_LEFT = 'The ship is used up. Broken machines are now the only source of new ones.';

/** Whether a town at sea lives on worn parts alone, and the moment when that began. */
export function onWornParts(state: ColonyState): EventCause[] {
  const { metal, supply, afloat } = state;
  if (!metal || !afloat || supply.nextShipDay !== null) return [];
  if (metalInStore(state) > USED_UP * metal.first) return [];
  const told = eventsOf(state, 'milestone').findLast(({ text }) => text === NO_SHIP_LEFT);
  return told ? [{ event: told.id }] : [];
}

/** At sea, the ship that brought everyone is the only mine, and people watch it get shorter. */
function watchShip(state: ColonyState, before: number): void {
  const { first, least, told } = state.metal!;
  const passes = (share: number): boolean => before > share * first && least <= share * first;
  if (passes(THIRD_GONE)) {
    record(state, {
      kind: 'milestone',
      weight: 1,
      text: 'A third of the ship is gone. It is the only iron they have.',
      causes: [
        { event: told },
        // 0.03 micrograms in a kilogram of sea water (textbook table, read in an excerpt).
        { fact: 'One tonne of iron is spread through 33 cubic kilometers of sea water.' },
      ],
    });
  }
  if (passes(USED_UP)) {
    record(state, {
      kind: 'milestone',
      weight: 2,
      text: NO_SHIP_LEFT,
      causes: [...sunkCauses(state), { event: told }],
    });
  }
}

/** Follows the metal of a town without rock, and says when it gets scarce. */
export function watchMetal(context: ColonyContext, yearlyParts: number): void {
  const { state } = context;
  const { metal } = state;
  if (!metal) return;
  const before = metal.least;
  metal.least = Math.min(before, metalInStore(state));
  if (state.afloat) watchShip(state, before);
  const years = partsInStore(state) / Math.max(1, yearlyParts);
  const few = state.supply.nextShipDay === null ? SCARCE_YEARS : SCARCE_YEARS_WITH_SHIPS;
  if (metal.scarce !== null) {
    if (years > few * 1.6) metal.scarce = null;
    return;
  }
  if (years > few) return;
  metal.scarce = record(state, {
    kind: 'decision',
    weight: 2,
    text: 'Metal is getting scarce.',
    causes: [
      ...shipTrouble(state),
      ...sunkCauses(state),
      ...noMetal(state),
      {
        fact: `A worn part gives back ${Math.round(20 * metalKept(state)) * 5}% of its metal. Nothing here replaces the rest.`,
      },
    ],
  });
}

/**
 * Years of upkeep that the council holds back without ore, a careful one more than a bold one,
 * and fewer while ships still bring parts (invented).
 */
function yearsHeld({ supply, society }: ColonyState, urgent: boolean): number {
  if (supply.nextShipDay !== null) return urgent ? 0.3 : 1.5;
  return urgent ? 1 : 3 + 10 * society.caution;
}

/**
 * Parts that the council lets go into new buildings, in kilograms, by what all metal in store
 * would give.
 */
export function partsToSpare(
  { state, facts }: ColonyContext,
  yearlyParts: number,
  urgent: boolean,
): number {
  if (hasOre(facts)) return Infinity;
  return partsInStore(state) - yearsHeld(state, urgent) * yearlyParts;
}

/**
 * Whether this is the last foundry of a town without ore. Its workshops could make nothing
 * without it, so nobody takes it apart for them, and a lost one is replaced first.
 */
export function isLastFoundry({ state, facts }: ColonyContext, kind: StructureKind): boolean {
  return kind === 'foundry' && !hasOre(facts) && standing(state, 'foundry').length <= 1;
}

/** Says that the council saves metal instead of building, once until that is over. */
export function haltBuilding({ state }: ColonyContext, yearlyParts: number): void {
  const { metal, supply } = state;
  if (!metal) return;
  const text = supply.nextShipDay === null ? HALTED : WAITING;
  // A town that waited for a ship says it again when no ship will come any more.
  if (metal.halted !== null && state.log[metal.halted]!.text === text) return;
  const before = state.log.some((event) => event.text === text);
  metal.halted = record(state, {
    kind: 'decision',
    weight: before ? 0 : text === HALTED ? 2 : 1,
    text,
    causes: [
      { event: metal.scarce ?? metal.told },
      {
        fact: `All the metal in store would make ${Math.round(partsInStore(state) / 1000)} tonnes of spare parts. Upkeep uses ${Math.round(yearlyParts / 1000)} tonnes a year.`,
      },
    ],
  });
}

const HALTED = 'The council stops building. The metal that is left goes into repairs.';
const WAITING = 'The council waits for the next ship before it builds again.';

/**
 * Notes that the council no longer saves metal. While ships come, it is over with the next new
 * building. Without them, only a store that is really full again ends it.
 */
export function endHalt({ state }: ColonyContext, yearlyParts: number): void {
  const { metal, supply, projects } = state;
  if (!metal || metal.halted === null) return;
  const over =
    supply.nextShipDay === null
      ? partsInStore(state) > 1.6 * yearsHeld(state, false) * yearlyParts
      : projects.length > 0;
  if (over) metal.halted = null;
}

/** Years of upkeep that the stores have to allow before other reasons count (invented). */
const EMPTY_YEARS = 0.5;

/** What a part needs besides metal is gone, and nothing makes more of it. */
function noMaterial(state: ColonyState, yearlyParts: number): EventCause[] {
  const needed = yearlyParts * MATERIAL_PER_PART * (1 - metalShare(state));
  if (state.stocks.material > EMPTY_YEARS * needed) return [];
  if (structuresOf(state, 'foundry').length > 0) return [];
  const stopped = state.structures.flatMap(({ kind, brokenBy }) =>
    kind === 'foundry' && brokenBy !== null ? [brokenBy] : [],
  );
  if (stopped.length === 0) return [];
  return [
    { event: Math.max(...stopped) },
    { fact: 'Parts need building material too, and only a foundry makes it.' },
  ];
}

/** Why no parts can be made, if it is for want of what they are made of and not of hands. */
export function metalCauses({ state }: ColonyContext, yearlyParts: number): EventCause[] {
  if (!state.metal) return [];
  const material = noMaterial(state, yearlyParts);
  if (material.length > 0) return material;
  if (state.stocks.scrap > EMPTY_YEARS * yearlyParts * metalShare(state)) return [];
  const { scarce } = state.metal;
  return scarce === null ? noMetal(state) : [{ event: scarce }, ...noMetal(state)];
}
