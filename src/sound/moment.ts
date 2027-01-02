/**
 * What there is to hear at one moment, in plain numbers: the only thing that this folder knows of
 * the world. `src/view/heard.ts` writes it down from the picture, and tools can write their own.
 *
 * Places are in the frame of the town, in meters, with y up. Directions are angles around y, as for
 * headings: 0 looks along z, and a quarter of a turn looks along x.
 */

import type { StructureKind } from '../core/colony/types.ts';
import type { Suit } from '../core/planet/suit.ts';
import type { AirSound } from './air.ts';

export interface Spot {
  x: number;
  y: number;
  z: number;
}

/** Drops that fall in the weather of a world. */
export interface Drops {
  /** Width of a large one, in meters. */
  meters: number;
  /** How fast it falls near the ground, in meters per second. */
  metersPerSecond: number;
  /** Kilograms per cubic meter. */
  density: number;
}

/** What never changes on a world, or only over years. */
export interface SoundWorld {
  air: AirSound;
  gravity: number;
  /** Wind on a calm day. */
  windMetersPerSecond: number;
  /** Direction toward which it blows. */
  wind: number;
  /** How much the wind comes in gusts, against Earth. See `gustiness`. */
  gusty: number;
  /** How often gusts reach the wind that lifts loose grains. 0 without air. See `Footing`. */
  windReach: number;
  /** Share of the ground under snow. */
  snow: number;
  /** What rains in a storm, from 0 to 1, and its drops. Null where nothing falls. */
  rain: { share: number; drops: Drops } | null;
  /** Density of the liquid of the sea, in kilograms per cubic meter, or null without one. */
  seaDensity: number | null;
  /** The wind that pulls at the ropes of kites, in meters per second, and the air up there. */
  highWind: { metersPerSecond: number; airDensity: number } | null;
  /** What people wear outside. Nobody is heard through a helmet, and a mask muffles. */
  suit: Suit;
  /** What carries the town: ground, water, or air. */
  footing: 'ground' | 'sea' | 'air';
}

export interface Ear extends Spot {
  /** Direction in which it looks. */
  facing: number;
  /** Above the ground, the water, or the deck below it, in meters. */
  height: number;
  /** Density of the air there, as a share of that in the town. 0 in orbit. */
  airShare: number;
}

/** A building or a machine. */
export interface Machine extends Spot {
  kind: StructureKind;
  /** Half of its width, in meters. */
  radius: number;
  /** Share of it that runs, from 0 for still or dead to 1. */
  runs: number;
  /** Turns per second of its rotor, and where in a turn it stood when `walked` was 0. */
  speed?: number;
  offset?: number;
}

/** A room with a window where somebody is awake. */
export interface Room extends Spot {
  /** Number of its house, so that the same people play every evening. */
  key: number;
  /** How many are awake in it. */
  people: number;
}

/** Somebody outside. */
export interface Passer extends Spot {
  /** Number of the person, for a rhythm of their own. */
  key: number;
  walks: boolean;
}

/** A place on the shore, and the next wave that breaks there. */
export interface Breaker extends Spot {
  /** Number of the wave, so that none is heard twice. */
  wave: number;
  inSeconds: number;
  heightMeters: number;
  /** Seconds from one wave to the next. */
  period: number;
}

/** How a floating town moves. */
export interface Swell {
  /** Height of the highest third of the waves, in meters. For a town in the air, 0. */
  heightMeters: number;
  period: number;
  /** Share of the sea under whitecaps. */
  whitecaps: number;
}

/** Something that has just happened. */
export interface Happening {
  /** Number of its entry in the log, so that nobody hears it twice. */
  id: number;
  kind: 'quake' | 'impact' | 'landing' | 'alarm';
  /** How serious, from 0 to 1. */
  force: number;
  /** Where, if it has a place. */
  at: Spot | null;
}

export interface Moment {
  world: SoundWorld;
  ear: Ear;
  /** Hour as a share of the day, from 0 at midnight. Null where people keep shifts. */
  hour: number | null;
  /** Whether years pass. Then only what lasts is heard, and the worst of what happens. */
  playing: boolean;
  /** How far a storm has come, from 0 to 1 for a usual one, and a little more. */
  storm: number;
  /** Seconds on the clock by which rotors turn in the picture. */
  walked: number;
  /** Whether people are at work. */
  atWork: boolean;
  machines: readonly Machine[];
  rooms: readonly Room[];
  outside: readonly Passer[];
  breakers: readonly Breaker[];
  swell: Swell | null;
  /** Doors that stand open just now, from 0 to 1, by the number of their building. */
  doors: readonly (Spot & { key: number; open: number })[];
  /** The bell in the middle of the town, where somebody is left to strike it. */
  bell: Spot | null;
  happened: readonly Happening[];
}
