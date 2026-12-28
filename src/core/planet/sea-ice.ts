/**
 * Ice on a sea by date, with its memory: water gives up its warmth before it freezes, and thick ice
 * takes months to melt.
 *
 * One column of water at the town. No currents, no drifting floes, and no light that ice throws
 * back, so a sea never freezes over because it froze. All textbook values are from memory and
 * nobody has checked them against a page.
 */

import type { PlanetFacts } from './physics.ts';
import { seasonOn } from './seasons.ts';

/** Water as salty as Earth's sea freezes at -1.8 °C (textbook). How salty this one is, nobody knows. */
export const FREEZES_AT = 271.35;
const ICE_MELTS_AT = 273.15;
const SECONDS_PER_DAY = 86_400;
/** Heat that melts a cubic meter of ice, in joules: 917 kg/m³ times 334 kJ/kg (textbook). */
const MELTING = 3.06e8;
/** Watts per meter and kelvin through sea ice and through packed snow (textbook). */
const THROUGH_ICE = 2.2;
const THROUGH_SNOW = 0.31;
/** Snow that lies on the ice, in meters (assumed, as on much of the Arctic sea). */
const SNOW_METERS = 0.1;
/**
 * Watts per square meter that the surface gives to the air for each kelvin (theoretical, 15 to 40 in
 * models of Earth). It melts 7 mm of ice a day for each degree, as is measured on glaciers.
 */
const TO_THE_AIR = 25;
/** Heat of the upper 50 meters that the wind stirs, in joules per square meter and kelvin. */
const STIRRED = 50 * 1025 * 3990;
/** What the deep water gives to the ice from below, in watts per square meter (Arctic, measured). */
const FROM_THE_DEEP = 2;

export interface SeaSurface {
  waterKelvin: number;
  iceMeters: number;
}

/** What one day of air at some warmth does to the surface. */
export function dayOnSea(sea: SeaSurface, airKelvin: number, heatFromBelow: number): SeaSurface {
  const below = FROM_THE_DEEP + heatFromBelow;
  let { waterKelvin, iceMeters } = sea;
  if (iceMeters > 0) {
    const up =
      airKelvin > ICE_MELTS_AT
        ? TO_THE_AIR * (ICE_MELTS_AT - airKelvin)
        : Math.max(0, FREEZES_AT - airKelvin) /
          (iceMeters / THROUGH_ICE + SNOW_METERS / THROUGH_SNOW + 1 / TO_THE_AIR);
    iceMeters += ((up - below) * SECONDS_PER_DAY) / MELTING;
    if (iceMeters >= 0) return { waterKelvin: FREEZES_AT, iceMeters };
    // What is left of the warmth goes into the water.
    waterKelvin = FREEZES_AT - (iceMeters * MELTING) / STIRRED;
    iceMeters = 0;
  } else {
    const gained = TO_THE_AIR * (airKelvin - waterKelvin) + below;
    waterKelvin += (gained * SECONDS_PER_DAY) / STIRRED;
    if (waterKelvin < FREEZES_AT) {
      iceMeters = ((FREEZES_AT - waterKelvin) * STIRRED) / MELTING;
      waterKelvin = FREEZES_AT;
    }
  }
  return { waterKelvin, iceMeters };
}

/** From here on, the ice stops waves, boats, and light. */
const SHUT_METERS = 0.3;
const OPEN_METERS = 0.02;

/** Whether the sea is shut now. Between the two limits, it stays as it was. */
export function isShut(iceMeters: number, wasShut: boolean): boolean {
  return wasShut ? iceMeters > OPEN_METERS : iceMeters > SHUT_METERS;
}

/** The sea of an ordinary year here, without the drift of the climate. */
export interface SeaYear {
  /** The surface on the first day of the year. */
  start: SeaSurface;
  /** Day of the year on which it shuts and how long it stays so. Null where it does neither. */
  winter: { shuts: number; days: number } | null;
  shutShare: number;
  thickestMeters: number;
}

const KNOWN = new WeakMap<PlanetFacts, SeaYear>();
/** Years before the landing that are reckoned, so that ice and water have settled (invented). */
const SETTLE_DAYS = 80 * 365;

/** Works out the usual year of the sea at the town, from the warmth that the seasons give. */
export function seaYear(facts: PlanetFacts): SeaYear {
  const known = KNOWN.get(facts);
  if (known) return known;
  const yearDays = Math.max(10, Math.round(facts.yearDays ?? 365));
  const { temperatureKelvin, seasons } = facts.site;
  let sea: SeaSurface = { waterKelvin: Math.max(FREEZES_AT, temperatureKelvin), iceMeters: 0 };
  let shut = false;
  const live = (day: number): void => {
    const air = temperatureKelvin + seasonOn(seasons, facts.yearDays, day).kelvin;
    sea = dayOnSea(sea, air, facts.heatFromBelow);
    shut = isShut(sea.iceMeters, shut);
  };
  const turns = Math.max(2, Math.ceil(SETTLE_DAYS / yearDays));
  for (let day = 0; day < turns * yearDays; day += 1) live(day);
  const start = sea;
  let [shutDays, thickestMeters, shuts] = [0, 0, -1];
  for (let day = 0; day < yearDays; day += 1) {
    const before = shut;
    live(day);
    if (shut) shutDays += 1;
    if (shut && !before) shuts = day;
    thickestMeters = Math.max(thickestMeters, sea.iceMeters);
  }
  const result: SeaYear = {
    start,
    winter: shuts < 0 ? null : { shuts, days: shutDays },
    shutShare: shutDays / yearDays,
    thickestMeters,
  };
  KNOWN.set(facts, result);
  return result;
}

/**
 * Thickness of ice that carries a ship, in meters. The rule for trucks on ice is a load in
 * kilograms of 4 times the thickness in centimeters squared (Gold, from memory), and sea ice is
 * weaker, so 3 here. Whether a hot engine may stand on it, nobody has tried.
 */
export function iceThatCarries(tonnes: number, gravity: number): number {
  return Math.sqrt((tonnes * 1000 * (gravity / 9.81)) / 3) / 100;
}
