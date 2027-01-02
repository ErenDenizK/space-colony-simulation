/**
 * What each building gives to hear, one record for each kind.
 *
 * Machines stand behind walls. What comes out is a wall that shakes, so in thin air almost nothing
 * is left of it. The ground passes on a part of the low tones whatever the air is, and that is
 * how somebody in boots still hears a pump on a world without air.
 */

import type { StructureKind } from '../core/colony/types.ts';

/** Machines that sound alike are heard as one. */
export type Choir = 'fans' | 'pumps' | 'works';
export const CHOIRS: readonly Choir[] = ['fans', 'pumps', 'works'];

export interface Voice {
  /** Null for what makes no sound of its own. */
  choir: Choir | null;
  /** One meter from its wall, in Earth's air, in decibels. All of them are estimates. */
  decibels: number;
  /** The same through the ground: what a boot hears one meter from the wall. */
  underfoot: number;
  /** People hammer and grind in it by day. */
  busy: boolean;
}

const voice = (choir: Choir | null, decibels = 0, underfoot = 0, busy = false): Voice => ({
  choir,
  decibels,
  underfoot,
  busy,
});

export const VOICES: Record<StructureKind, Voice> = {
  // One small fan changes the air of a home.
  house: voice('fans', 38, 22),
  // Large slow fans, behind nothing but film.
  greenhouse: voice('fans', 54, 28),
  // Only its converters hum.
  'solar-field': voice('fans', 24, 0),
  reactor: voice('pumps', 52, 44),
  'heat-well': voice('pumps', 54, 46),
  // The rotor is heard by itself. See `rotorLevel`.
  'wind-turbine': voice(null),
  'high-kite': voice('pumps', 48, 40),
  'battery-bank': voice('pumps', 40, 26),
  'water-plant': voice('pumps', 58, 46),
  'oxygen-plant': voice('pumps', 60, 46),
  foundry: voice('works', 66, 52, true),
  workshop: voice('works', 52, 42, true),
  'electronics-works': voice('fans', 56, 34),
  clinic: voice('fans', 42, 28),
  school: voice('fans', 40, 26),
  'lifting-envelope': voice('fans', 44, 30),
  raft: voice(null),
};

/** Soil swallows what runs through it, in decibels per meter, besides what spreading costs. */
const SOIL = 0.35;
/** A deck of metal carries much farther. */
const DECK = 0.05;

/** Level under the boots of somebody who stands so far from a wall. `touch` is 1 on the ground. */
export function underfoot(decibels: number, meters: number, touch: number, deck: boolean): number {
  if (touch <= 0 || decibels <= 0) return -Infinity;
  const away = Math.max(meters, 1);
  return decibels - 15 * Math.log10(away) - away * (deck ? DECK : SOIL) + 20 * Math.log10(touch);
}

/** A blade of 14 m that passes at 40 m/s on Earth, 50 m away, in decibels (estimate). */
const ROTOR_LEVEL = 50;
const ROTOR_METERS = 50;

/** Level of the blades of a turbine at some distance. Its tips move `turnsPerSecond` × 2π × 14 m. */
export function rotorLevel(density: number, turnsPerSecond: number, meters: number): number {
  const tip = turnsPerSecond * 2 * Math.PI * 14;
  if (tip <= 1 || density <= 0) return -Infinity;
  return (
    ROTOR_LEVEL +
    50 * Math.log10(tip / 40) +
    20 * Math.log10(density / 1.2) -
    20 * Math.log10(Math.max(meters, 14) / ROTOR_METERS)
  );
}

/** People who talk in a room, one meter outside of its window, in Earth's air (estimate). */
export const talkLevel = (people: number): number => 40 + 6 * Math.log10(Math.max(people, 1));
/** Somebody who plucks strings there: about 75 in the room, and its window keeps in 23 (estimates). */
export const STRING_LEVEL = 52;
/** A door that stands open lets out what its wall keeps in, in decibels (estimate). */
export const OPEN_DOOR = 16;
/** What walls of a home keep out of the weather, and keep in of its people (estimates). */
export const INDOORS = { keepsOut: 24, keepsIn: 20 };
/** People who talk outside without a helmet, and a boot on loose ground, one meter away (estimates). */
export const STREET_LEVEL = 60;
export const STEP_LEVEL = 50;
/** What a mask takes from a voice: some of all of it, and most above this tone (estimates). */
export const MASK = { decibels: 6, hertz: 1_800 };
/** A blow in a workshop outside of its wall, a door that falls shut, and a bell in the open. */
export const BLOW_LEVEL = 58;
export const DOOR_LEVEL = 66;
export const BELL_LEVEL = 92;
/** Ships at 100 m, in Earth's air, and what the ground passes on of them at the same distance. */
export const SHIP_LEVEL = 118;
export const SHIP_UNDERFOOT = 62;

/** Fan and pump of a suit. NASA wants them quiet enough for speech, and they never stop (estimate). */
export const SUIT_LEVEL = 40;

/** Turns to dB what a machine loses while it runs down: a fan at half its speed is 15 dB weaker. */
export const runDown = (spin: number): number => 50 * Math.log10(Math.max(spin, 1e-3));

/** Steps in a second. A leg swings like a pendulum, but muscles even out half of it (estimate). */
export const paceOf = (gravity: number): number => 1.8 * (gravity / 9.81) ** 0.25;

/** Energy with which an arm shuts a heavy door, in joules, and the way of the wind with its leaf. */
const ARM_JOULES = 10;
const LEAF_CUBIC_METERS = 1.6;

/** What a wind adds to a door that falls shut, in decibels. Its push on the leaf becomes the blow. */
export function slammed(density: number, metersPerSecond: number): number {
  const push = 0.5 * density * metersPerSecond ** 2 * LEAF_CUBIC_METERS;
  return 10 * Math.log10(1 + push / ARM_JOULES);
}
