/**
 * What the past has left on each structure.
 *
 * Everything here is read from the finished run, so any day shows the same marks, whether a
 * visitor plays forward, plays back, or jumps.
 */

import { clamp } from '../core/math.ts';
import { WALL_TEARS } from '../core/colony/trouble.ts';
import type { ColonyState, Ending, Structure } from '../core/colony/types.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';

/** What one structure bears. */
export interface Marks {
  /** A fire ran through it. Soot stands above its openings. */
  burned: boolean;
  /** A quake cracked its walls. People close such a crack, and it stays to be seen. */
  crack: 'open' | 'closed' | null;
  /** Whether the crack runs from its left to its right, and not from its back to its front. */
  across: boolean;
  /** People took it apart. Its floor and the lowest part of its walls are left. */
  takenApart: boolean;
}

/** What one step of `packMarks` adds to the tone of a structure, which stays below it. */
export const TONE_ROOM = 4;
/** The place of each mark in the packed number: the product of the choices of those before it. */
export const MARK_PLACES = { burned: 1, crack: 2, takenApart: 10, unbuilt: 20 } as const;
/** How many choices each mark has. A crack is open or closed, and runs one way or the other. */
export const MARK_CHOICES = { burned: 2, crack: 5, takenApart: 2, unbuilt: 96 } as const;
/**
 * Up to this choice of `unbuilt`, walls are missing. After it, only something around them is, see
 * `Shown.apron` in `sites.ts`.
 */
export const LAST_UNWALLED = 63;
/** How high the walls of a building are that has been taken apart, in meters. Floors lie below. */
export const FLOOR_LEFT = 0.95;

/**
 * Packs marks into one whole number. It travels to the shader above the tone of a structure:
 * `tone + TONE_ROOM * packMarks(marks)`.
 */
export function packMarks({
  burned = false,
  crack = null,
  across = false,
  takenApart = false,
}: Partial<Marks>): number {
  const line = crack === null ? 0 : (crack === 'open' ? 1 : 2) + (across ? 2 : 0);
  return (
    (burned ? MARK_PLACES.burned : 0) +
    line * MARK_PLACES.crack +
    (takenApart ? MARK_PLACES.takenApart : 0)
  );
}

/**
 * Adds to packed marks how much of a building stands, and how much of what is around the walls of a
 * whole one, from 0 to 1. If nothing is missing, that adds nothing, so whatever knows nothing of
 * building work is right for it.
 */
export function withBuilt(packed: number, built: number, apron = 1): number {
  const missing = Math.round((1 - clamp(built, 0, 1)) * LAST_UNWALLED);
  const steps = MARK_CHOICES.unbuilt - 1 - LAST_UNWALLED;
  const around = Math.round((1 - clamp(apron, 0, 1)) * steps);
  return packed + MARK_PLACES.unbuilt * (missing || (around && LAST_UNWALLED + around));
}

/** What a copy without marks tells the shader: its tone, and how much of it stands, from 0 to 1. */
export const toneBuilt = (tone: number, built: number): number =>
  tone + TONE_ROOM * withBuilt(0, built);

/** Whether packed marks tell of a building that people took apart. */
export function isTakenApart(packed: number): boolean {
  return Math.floor(packed / MARK_PLACES.takenApart) % 2 === 1;
}

/** The end of a structure, and its day. */
export interface End {
  day: number;
  ending: Ending;
}

/** Walls on which a crack shows. Fields of panels, tanks, and wells only stand on the ground. */
const WALLED: ReadonlySet<Structure['kind']> = new Set([
  'house',
  'greenhouse',
  'clinic',
  'school',
  'workshop',
  'foundry',
  'electronics-works',
  'oxygen-plant',
  'water-plant',
]);

/** A crack through the wall of a building. A quake tears one through the ground below it, too. */
export interface Crack {
  day: number;
  /** Whether a quake did it. Otherwise only the wall gave way. */
  isQuake: boolean;
  /** Day on which the building worked again, or infinity if nobody has mended it. */
  mendedDay: number;
}

/** All cracks in walls, by structure and in order. */
export function cracksOf({
  log,
  structures,
}: Pick<ColonyState, 'log' | 'structures'>): Map<number, Crack[]> {
  const quakes = new Set(log.filter(({ kind }) => kind === 'quake').map(({ id }) => id));
  const cracks = new Map<number, Crack[]>();
  for (const { day, kind, text, causes, structures: hit } of log) {
    if (kind !== 'failure') continue;
    const isQuake = causes.some((cause) => 'event' in cause && quakes.has(cause.event));
    if (!isQuake && !text.startsWith(WALL_TEARS)) continue;
    for (const id of hit) {
      const structure = structures[id]!;
      if (!WALLED.has(structure.kind)) continue;
      const mended = structure.timeline.find(
        (change) => change.day > day && change.status === 'working',
      );
      const list = cracks.get(id) ?? [];
      list.push({ day, isQuake, mendedDay: mended?.day ?? Infinity });
      cracks.set(id, list);
    }
  }
  return cracks;
}

/** Whether a crack runs from the left of a thing to its right. A long one breaks the short way. */
export function breaksAcross(kind: ObjectKind, variant: number): boolean {
  const { width, depth } = objectModel(kind, variant);
  return depth > width;
}

/** Answers for one run what each structure bears on any day. */
export class MarkRecord {
  private readonly ends = new Map<number, End>();
  private readonly cracks: ReadonlyMap<number, readonly Crack[]>;
  private readonly across = new Set<number>();

  /** `versionOf` tells which design of its kind a structure has. */
  constructor(
    state: Pick<ColonyState, 'structures' | 'log'>,
    versionOf: (structure: Structure) => number = ({ id }) => id,
  ) {
    const { structures } = state;
    this.cracks = cracksOf(state);
    for (const id of this.cracks.keys())
      if (breaksAcross(structures[id]!.kind, versionOf(structures[id]!))) this.across.add(id);
    for (const { id, timeline } of structures) {
      const ruin = timeline.find((change) => change.status === 'ruined');
      if (ruin) this.ends.set(id, { day: ruin.day, ending: ruin.ending ?? 'fallen' });
    }
  }

  /** How a structure ended, or null while it stands. */
  endOf(structure: number | null, day: number): End | null {
    const end = structure === null ? undefined : this.ends.get(structure);
    return end && end.day < day ? end : null;
  }

  /** The marks of a structure on a day, packed. */
  at(structure: number | null, day: number): number {
    if (structure === null) return 0;
    const ending = this.endOf(structure, day)?.ending;
    // An old crack opens again in the same place.
    const crack = this.cracks.get(structure)?.findLast((one) => one.day < day);
    return packMarks({
      burned: ending === 'burned',
      crack: crack ? (day < crack.mendedDay ? 'open' : 'closed') : null,
      across: this.across.has(structure),
      takenApart: ending === 'taken apart',
    });
  }
}
