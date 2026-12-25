/**
 * What a body is up against: its world, and its own state.
 *
 * Every difference in how somebody moves has to come from a value here. The picture fills them in
 * from the planet and from the person's record; nothing is a mood that somebody made up.
 *
 * This file has no imports, so that the simulation's side can use it as it is.
 */

/** The place, at one moment. */
export interface BodyWorld {
  /** Meters per second squared. */
  gravity: number;
  /** Kilograms per cubic meter. Wind without air pushes on nobody. */
  airDensity: number;
  /** Mean speed of the wind where people walk, in meters per second. */
  windSpeed: number;
  /** Direction that the wind blows toward, as an angle around y. 0 is toward +z. */
  windHeading: number;
  /** Strength of a storm that is raging, from `Storm.force`. 0 in ordinary weather. */
  storm: number;
  /** What the feet stand on. Ice slips. */
  footing: 'soil' | 'ice' | 'deck';
}

/** Somebody, on one day of their life. */
export interface BodySelf {
  /** Any whole number that stays with the person. No two people move quite alike. */
  key: number;
  female: boolean;
  ageYears: number;
  /** Born under this weight, or years since the landing taught them to walk again. */
  bornHere: boolean;
  yearsHere: number;
  /** From the simulation: 0 is dying, 1 is well. */
  health: number;
  morale: number;
  /** How worn out they are, from 0 to 1, by work and by hunger. See `tiredness`. */
  tired: number;
  /** Mass of suit and pack in kilograms. 0 indoors. */
  suitKilograms: number;
}

/**
 * How worn out somebody is, from values that the simulation keeps: their health, the days of food
 * in the stores, how well the need for their trade is covered, and the share of a day that is over.
 * Few hands mean long shifts. The weights are our own estimate.
 */
export function tiredness(
  health: number,
  foodDays: number,
  laborCoverage: number,
  shiftDone: number,
): number {
  const hunger = Math.min(1, Math.max(0, 1 - foodDays / 30));
  const strain = Math.min(1, Math.max(0, 1 - laborCoverage));
  const spent = (1 - health) * 0.6 + hunger * 0.45 + strain * 0.35 + shiftDone * 0.25;
  return Math.min(1, Math.max(0, spent));
}
