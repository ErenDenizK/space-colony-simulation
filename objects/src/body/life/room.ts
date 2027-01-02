/** Who is in a room, and what happens between them. Everybody in it reads the same clock. */

import type { BodySelf, BodyWorld } from '../traits.ts';
import { type HomeAct, liesDown } from './acts.ts';
import type { LifeFigure } from './figure.ts';
import { Gale } from './gale.ts';
import { ORIGIN, type V3 } from './math.ts';
import { type Temper } from './temper.ts';
import { chance, during, slotAt } from './time.ts';

/** Somebody at a place in a room. */
export interface Lodger {
  figure: LifeFigure;
  self: BodySelf;
  /** On the floor below them, in the space of the room. */
  at: V3;
  /** Direction they face, as an angle around y. 0 looks along +z. */
  heading: number;
  /** Size next to the sculpted figure. */
  scale: number;
  /** What they do besides, or instead of, what their figure holds. */
  act?: HomeAct;
}

export interface LifeRoom {
  /** Any whole number that stays with the home. */
  seed: number;
  world: BodyWorld;
  /** Warmth of the air at home. `celsiusAtHome` estimates it from the power that is left. */
  celsius: number;
  /** Where the visitor looks in from, in the space of the room. */
  eye: V3;
  /** Height of a table top that people can reach where they sit, if there is one. */
  tableMeters?: number;
  /** How often they get up from their seats, against how often they could. Left out, it is 1. */
  restless?: number;
}

/** What one lodger knows about the others. */
export interface Present {
  lodger: Lodger;
  temper: Temper;
  /** Middle of the face at rest, in the space of the room. */
  face: V3;
  /** How much they like to talk, from 0 to 1. */
  chatty: number;
}

export interface Turn {
  index: number;
  start: number;
  seconds: number;
  /** Place of the speaker in the list of those present, or -1 while nobody speaks. */
  speaker: number;
  listener: number;
  /** When the voice starts and ends. */
  from: number;
  to: number;
}

export interface Company {
  room: LifeRoom;
  present: readonly Present[];
  /** Mean length of a turn in seconds. The tired take their time. */
  beat: number;
  /** Share of the turns in which somebody says something. */
  talk: number;
  /** The wind around the house. */
  gale: Gale;
}

const CHATTY: Record<LifeFigure['doing'], number> = {
  talking: 1,
  cup: 0.65,
  working: 0.4,
  watering: 0.4,
  book: 0.25,
  cold: 0.35,
};

export function chattiness(figure: LifeFigure, temper: Temper): number {
  return CHATTY[figure.doing] * (1 - 0.55 * temper.tired) * (1 - 0.5 * temper.low);
}

export function companyIn(room: LifeRoom, present: readonly Present[]): Company {
  const mean = (value: (one: Present) => number): number =>
    present.reduce((sum, one) => sum + value(one), 0) / Math.max(1, present.length);
  const slow = mean(({ temper }) => temper.slow);
  const chatty = mean((one) => one.chatty);
  const gale = new Gale(room.world, room.seed);
  return {
    room,
    present,
    gale,
    beat: 3.6 * (0.6 + 0.4 * slow),
    // Those who live alone say nothing.
    talk: present.length > 1 ? (0.35 + 0.55 * chatty) * (1 - 0.4 * gale.tension) : 0,
  };
}

/** Who has the word at a moment. Turns follow each other without end and never in the same way. */
export function turnAt(company: Company, time: number): Turn {
  const { room, present, beat, talk } = company;
  const { index, start, seconds } = slotAt(time, beat, room.seed);
  return turnOfSlot(room.seed, present, talk, index, start, seconds);
}

/** Whether two could speak to each other. Nobody talks to a sleeper, nor to somebody they avoid. */
function areOnTerms(present: readonly Present[], one: number, other: number): boolean {
  const [a, b] = [present[one]!.lodger.act, present[other]!.lodger.act];
  if (liesDown(b) || b?.kind === 'nestled') return false;
  return !(a?.kind === 'apart' && a.from === other) && !(b?.kind === 'apart' && b.from === one);
}

function turnOfSlot(
  seed: number,
  present: readonly Present[],
  talk: number,
  index: number,
  start: number,
  seconds: number,
): Turn {
  const silent = { index, start, seconds, speaker: -1, listener: -1, from: start, to: start };
  if (chance(seed ^ 0x51, index) > talk) return silent;
  const total = present.reduce((sum, { chatty }) => sum + chatty, 0);
  let left = chance(seed ^ 0x52, index) * total;
  let speaker = 0;
  while (speaker < present.length - 1 && left > present[speaker]!.chatty) {
    left -= present[speaker]!.chatty;
    speaker += 1;
  }
  const others = present.length - 1;
  const step = 1 + Math.min(others - 1, Math.floor(chance(seed ^ 0x53, index) * others));
  const listener = (speaker + step) % present.length;
  if (total === 0 || !areOnTerms(present, speaker, listener)) return silent;
  const from = start + 0.25;
  return {
    index,
    start,
    seconds,
    speaker,
    listener,
    from,
    to: from + (seconds - 0.5) * (0.6 + 0.4 * chance(seed ^ 0x54, index)),
  };
}

/** Strength of a voice at a moment, from 0 to 1. */
export const voiceOf = (turn: Turn, who: number, time: number): number =>
  turn.speaker === who ? during(time, turn.from, turn.to, 0.22, 0.3) : 0;

/** How much somebody laughs at the end of a turn. It takes at least two, and strength. */
export function laughOf({ room, present }: Company, turn: Turn, who: number, time: number): number {
  if (turn.speaker < 0) return 0;
  const { temper } = present[who]!;
  const speaker = present[turn.speaker]!.temper;
  const mood = (1 - temper.sink) * (1 - temper.low) * (1 - speaker.sink) * (1 - 0.6 * temper.chill);
  if (chance(room.seed ^ 0x55, turn.index) > 0.3) return 0;
  if (chance(room.seed ^ (0x56 + who), turn.index) > 0.8) return 0;
  const end = turn.start + turn.seconds;
  return mood * during(time, end - Math.min(1.9, turn.seconds * 0.5), end, 0.3, 0.8);
}

/** A place in the room, seen by a lodger. */
export function seenBy({ at, heading, scale }: Lodger, [x, y, z]: V3): V3 {
  const [dx, dy, dz] = [x - at[0], y - at[1], z - at[2]];
  const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
  return [(dx * cos - dz * sin) / scale, dy / scale, (dx * sin + dz * cos) / scale];
}

/** A place in the space of a lodger, in the room. */
export function inRoom({ at, heading, scale }: Lodger, [x, y, z]: V3 = ORIGIN): V3 {
  const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
  return [
    at[0] + (x * cos + z * sin) * scale,
    at[1] + y * scale,
    at[2] + (z * cos - x * sin) * scale,
  ];
}
