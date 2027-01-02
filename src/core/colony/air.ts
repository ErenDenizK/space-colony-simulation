/**
 * The air in the rooms: how much there is, what gets lost, and where more can come from.
 *
 * People can split water into oxygen, but nothing here makes nitrogen. Without enough of it the
 * share of oxygen rises, although each breath holds as much oxygen as before.
 */

import { clamp, log } from '../math.ts';
import type { PlanetFacts } from '../planet/physics.ts';
import { living, move, standing } from './colony.ts';
import { STRUCTURE_KINDS, STRUCTURE_TYPES, WATER_PLANT_OUTPUT, kindsWhere } from './content.ts';
import {
  DAYS_PER_YEAR,
  type ColonyContext,
  type ColonyState,
  type Structure,
  type StructureKind,
} from './types.ts';
import { safetyFromKnowledge } from './trouble.ts';

/** Pressure in a room, in bar, close to the 0.56 bar that NASA plans for the Moon and Mars. */
export const ROOM_BAR = 0.6;
/** The part of it that is oxygen: what people breathe at sea level on Earth. */
const OXYGEN_BAR = 0.21;
const NITROGEN_BAR = ROOM_BAR - OXYGEN_BAR;
const GAS_CONSTANT = 8.314;
const NITROGEN_KILOGRAMS_PER_MOLE = 0.028;
/** Derived for a room at 293 K. */
const NITROGEN_PER_CUBIC_METER =
  (NITROGEN_BAR * 1e5 * NITROGEN_KILOGRAMS_PER_MOLE) / (GAS_CONSTANT * 293);
export const OXYGEN_PER_CUBIC_METER = (OXYGEN_BAR * 1e5 * 0.032) / (GAS_CONSTANT * 293);

/** Nitrogen in the plants and the water of one greenhouse, 0.15 kg per square meter (invented). */
const BED_NITROGEN = 90;

/** Nitrogen that a new structure needs before anyone can use it, in kilograms. */
export function nitrogenFor(kind: StructureKind): number {
  const air = STRUCTURE_TYPES[kind].roomCubicMeters * NITROGEN_PER_CUBIC_METER;
  return kind === 'greenhouse' ? air + BED_NITROGEN : air;
}

/** Nitrogen that fills everything standing, in kilograms. */
export function nitrogenNeeded(state: ColonyState): number {
  let sum = 0;
  for (const kind of STRUCTURE_KINDS) {
    const each = nitrogenFor(kind);
    if (each > 0) sum += each * standing(state, kind).length;
  }
  return sum;
}

/** How well the rooms are filled with nitrogen. 1 is the usual mix. */
export function fillingOf(state: ColonyState): number {
  const needed = nitrogenNeeded(state);
  return needed > 0 ? clamp(state.stocks.nitrogen / needed, 0, 1) : 1;
}

/** Share of oxygen among the gases in a room. The usual mix has 35%. */
export function oxygenShare(filling: number): number {
  return OXYGEN_BAR / (OXYGEN_BAR + NITROGEN_BAR * filling);
}

/**
 * Share of its air that a new, tight building loses in one day.
 *
 * The space station loses 0.06 to 0.23 kg of its 1,100 kg a day in quiet times, and up to 1.7 kg
 * in its worst months (https://arxiv.org/pdf/2610.00167, excerpt only, which plans with 0.0001).
 */
const DAILY_LEAK = 0.0001;
/** A worn-out building leaks this much more than a new one, on top (invented). */
const LEAK_OF_AGE = 2.5;
/** What careful doors, seals, and checks still let through (invented). */
const STRICT_LEAK = 0.55;
/** What still leaks when people close off the rooms they can spare for a while (invented). */
const SEALED_LEAK = 0.35;
/**
 * Nitrogen lost through airlocks per person and day, in kilograms. One exit costs the station
 * about 1.6 kg of air (NASA, ICES 2011, excerpt only); one exit a day for a hundred people is
 * invented.
 */
const AIRLOCK_NITROGEN = 0.01;
/**
 * Nitrogen in the protein that someone eats and that the beds do not win back, in kilograms a day:
 * 15% of 16 g. Both are estimates from memory.
 */
const FARM_NITROGEN = 0.0024;

/**
 * How hard the air pushes out. Where the air outside is as dense or denser, it pushes in, and only
 * a little still gets swapped at the doors (invented).
 */
function outwardPush(facts: PlanetFacts): number {
  return clamp((ROOM_BAR - facts.site.pressureBar) / ROOM_BAR, 0.1, 1);
}

const ROOM_KINDS = kindsWhere(({ roomCubicMeters }) => roomCubicMeters > 0);

/** Air that leaks out of all rooms in one day, in cubic meters of ordinary room air. */
export function dailyLeak(context: ColonyContext): number {
  const { state, facts } = context;
  let leak = 0;
  for (const kind of ROOM_KINDS) {
    let worn = 0;
    const rooms = standing(state, kind);
    for (const { condition } of rooms) worn += 1 - condition;
    leak += STRUCTURE_TYPES[kind].roomCubicMeters * (rooms.length + LEAK_OF_AGE * worn);
  }
  return (
    leak *
    DAILY_LEAK *
    outwardPush(facts) *
    safetyFromKnowledge(state) *
    (state.air.strict === null ? 1 : STRICT_LEAK) *
    (state.site.sealed ? SEALED_LEAK : 1)
  );
}

/** Nitrogen that the colony loses for good in one day, in kilograms, by where it goes. */
export function dailyNitrogenLoss(context: ColonyContext): { leaks: number; beds: number } {
  const { state, facts } = context;
  const people = living(state).length;
  const strict = state.air.strict === null ? 1 : 0.4;
  const { filling } = state.air;
  return {
    leaks:
      (dailyLeak(context) * NITROGEN_PER_CUBIC_METER +
        people * AIRLOCK_NITROGEN * outwardPush(facts) * strict) *
      filling,
    beds: people * FARM_NITROGEN * strict,
  };
}

/** Where nitrogen can be won on this world. */
export type NitrogenSource = 'air' | 'frost' | 'ammonia' | 'none';

/** Air that the pumps of one oxygen plant draw in, in cubic meters per second (invented). */
const INTAKE = 1;
/** Ammonia in old ice, 1% as in comets (https://arxiv.org/pdf/1908.04046, excerpt only). */
const AMMONIA_IN_ICE = 0.01;
/** Above this, ammonia has long left the ice near the surface (our estimate, in kelvin). */
const AMMONIA_KEEPS_BELOW = 150;
/** Digging and thawing one kilogram of frozen nitrogen costs as much as four of water (invented). */
const FROST_PER_WATER = 0.25;
/** Pumps that press thin air together turn this share of their power into pressure (invented). */
const PUMP_EFFICIENCY = 0.4;

/** Nitrogen boils above this at one bar, and freezes at 63 K. In such cold, it lies on the ground. */
const NITROGEN_LIES_BELOW = 77;
/**
 * Kilowatt-hours for a kilogram above which nobody presses nitrogen out of the air (invented).
 * Mars asks for 4 and Venus for 1.
 */
const MOST_FOR_AIR = 50;

/**
 * Whether people can dig frozen nitrogen where they live. On a planet that always shows its star
 * the same side, it lies out of reach, in the endless night.
 */
function hasFrost({ site, frozenBar }: PlanetFacts): boolean {
  return (
    site.kind === 'ground' && frozenBar.n2 > 0.001 && site.temperatureKelvin < NITROGEN_LIES_BELOW
  );
}

/** Kilowatt-hours that it takes to press one kilogram of nitrogen out of the air outside. */
export function nitrogenKilowattHours(facts: PlanetFacts): number {
  const { pressureBar, temperatureKelvin } = facts.site;
  const squeeze = Math.max(0.5, log(ROOM_BAR / Math.max(pressureBar, 1e-9)));
  // All of the air has to be pressed together for the part of it that is nitrogen.
  const joules =
    (GAS_CONSTANT * temperatureKelvin * squeeze) / Math.max(facts.air.n2, 1e-6) / PUMP_EFFICIENCY;
  return joules / NITROGEN_KILOGRAMS_PER_MOLE / 3.6e6;
}

/** Nitrogen that one oxygen plant could draw from the air outside in one day, in kilograms. */
function nitrogenInReach(facts: PlanetFacts): number {
  const pascals = facts.air.n2 * facts.site.pressureBar * 1e5;
  const density =
    (pascals * NITROGEN_KILOGRAMS_PER_MOLE) / (GAS_CONSTANT * facts.site.temperatureKelvin);
  return density * INTAKE * 86_400 * 0.6;
}

/** Where the colony wins its nitrogen: the cheapest way that this world offers. */
export function nitrogenSource(facts: PlanetFacts): NitrogenSource {
  if (facts.breathable) return 'air';
  const frost = hasFrost(facts);
  const fromAir = nitrogenKilowattHours(facts);
  const dug = facts.waterKilowattHoursPerKilogram / FROST_PER_WATER;
  // Below one kilogram a day, a town would need more pumps than houses.
  if (nitrogenInReach(facts) >= 1 && fromAir < (frost ? dug : MOST_FOR_AIR)) return 'air';
  if (frost) return 'frost';
  const icy = facts.water === 'ice' || facts.water === 'ground-ice';
  return facts.site.kind === 'ground' && icy && facts.site.temperatureKelvin < AMMONIA_KEEPS_BELOW
    ? 'ammonia'
    : 'none';
}

/** Nitrogen that comes with each kilogram of ice, or none where nobody digs for it. */
export function nitrogenInIce(facts: PlanetFacts): number {
  const source = nitrogenSource(facts);
  if (source === 'frost') return FROST_PER_WATER;
  // 14 of the 17 parts of ammonia are nitrogen.
  return source === 'ammonia' ? (AMMONIA_IN_ICE * 14) / 17 : 0;
}

/** Nitrogen that one oxygen plant draws from the air outside in one day, in kilograms. */
export function nitrogenFromAir(facts: PlanetFacts): number {
  return nitrogenSource(facts) === 'air' ? Math.min(nitrogenInReach(facts), 200) : 0;
}

/** Nitrogen that the plants can win in one day at full power, in kilograms. */
export function nitrogenCapacity(context: ColonyContext): number {
  const { state, facts } = context;
  const { lifeSupport } = state.power;
  const { engineer, miner } = state.labor.coverage;
  const pumps = standing(state, 'oxygen-plant').length * nitrogenFromAir(facts);
  const ice = standing(state, 'water-plant').length * WATER_PLANT_OUTPUT * nitrogenInIce(facts);
  return (
    (pumps * (0.4 + 0.6 * engineer) + (ice * (0.2 + 0.8 * miner)) / state.site.waterEffort) *
    0.75 *
    lifeSupport
  );
}

/** Nitrogen that a council wants to own: full rooms, a reserve, and what is lost until a ship. */
export function nitrogenTarget(
  context: ColonyContext,
  { leaks, beds } = dailyNitrogenLoss(context),
): number {
  const { state } = context;
  const waiting =
    nitrogenSource(context.facts) !== 'none'
      ? 0.5
      : 1.5 * (context.facts.supply?.intervalYears ?? 0);
  return (
    nitrogenNeeded(state) * (1.12 + 0.2 * state.society.caution) +
    (leaks + beds) * DAYS_PER_YEAR * waiting
  );
}

/** Days in which people who still build their first town want the air for the next hall (invented). */
const FIRST_HALL_DAYS = 60;

/**
 * Nitrogen that the plants should win in a day: what is lost, and what is missing, over two years.
 * Where people build their town themselves, that also has to fill the next hall. Else a town with
 * hardly any rooms would never win the air for the first ones.
 */
export function nitrogenWanted(context: ColonyContext): number {
  const { state } = context;
  const loss = dailyNitrogenLoss(context);
  const missing = Math.max(0, nitrogenTarget(context, loss) - state.stocks.nitrogen);
  const nextHall = state.ship ? nitrogenNeeded(state) + nitrogenFor('foundry') * 1.5 : 0;
  return (
    loss.leaks +
    loss.beds +
    Math.max(
      missing / (2 * DAYS_PER_YEAR),
      Math.max(0, nextHall - state.stocks.nitrogen) / FIRST_HALL_DAYS,
    )
  );
}

/** Years until the rooms can no longer be filled. Infinite where the plants keep up. */
export function yearsOfNitrogen(context: ColonyContext): number {
  const { state } = context;
  const { leaks, beds } = dailyNitrogenLoss(context);
  const net = leaks + beds - nitrogenCapacity(context);
  if (net <= 0) return Infinity;
  const spare = Math.max(0, state.stocks.nitrogen - nitrogenNeeded(state));
  return spare / net / DAYS_PER_YEAR;
}

/**
 * How empty of nitrogen a council lets the rooms become before it closes some. A bold one lives
 * with air that burns, a careful one does not, and nobody does after a deadly fire (invented).
 */
export function leastFilling(state: ColonyState): number {
  const asked = 0.55 + 0.45 * state.society.caution;
  return clamp(state.air.fire === null ? asked : Math.max(asked, 0.92), 0.55, 1);
}

/** How many more structures of a kind the nitrogen would fill, down to a certain filling. */
export function roomsInStore(context: ColonyContext, kind: StructureKind, least: number): number {
  const { state, facts } = context;
  const each = nitrogenFor(kind);
  if (each === 0 || facts.breathable) return Infinity;
  const promised = state.projects.reduce((sum, project) => sum + nitrogenFor(project.kind), 0);
  const room = state.stocks.nitrogen / least - nitrogenNeeded(state) - promised;
  return Math.max(0, Math.floor(room / each));
}

/** How many more structures of a kind the council lets people build. */
export function roomsToFill(context: ColonyContext, kind: StructureKind): number {
  const { state } = context;
  const least = leastFilling(state);
  // Nobody lets people starve, or goes without the last workshop, to keep the air as it was.
  if (kind === 'greenhouse' || standing(state, kind).length === 0)
    return roomsInStore(context, kind, least - 0.2);
  if (state.air.noNewRooms !== null && nitrogenFor(kind) > 0) return 0;
  return roomsInStore(context, kind, least);
}

/** Whether air rushes out through a hole. Below thicker air it does not, and air to breathe is no loss. */
export function airEscapes({ breathable, site }: PlanetFacts): boolean {
  return !breathable && site.pressureBar <= ROOM_BAR;
}

/** Lets a share of the nitrogen in one structure escape. */
export function loseAir(context: ColonyContext, structure: Structure, share: number): void {
  const { state, facts } = context;
  if (!airEscapes(facts)) return;
  const inside = nitrogenFor(structure.kind) * state.air.filling;
  const lost = Math.min(state.stocks.nitrogen, inside * share);
  if (lost > 0) move(state, 'nitrogen lost through holes', { nitrogen: -lost });
}
