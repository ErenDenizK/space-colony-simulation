/**
 * Where every structure stands.
 *
 * A structure keeps its place for the whole run, because each one is placed
 * after those that came before it and never moves. Where one has fallen, the
 * next of its kind takes the place. Homes stand in front, in a pattern that the
 * planet asks for. Workshops stand behind them, and fields spread at the edge.
 */

import { STRUCTURE_TYPES, type District } from '../core/colony/content.ts';
import type { Structure, StructureKind } from '../core/colony/types.ts';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import { namesOnRail, overlook, planAtSea, type Fleet, type Overlook } from './afloat.ts';
import { DECK, DECK_STEP, Rafts, type Watch } from './aloft.ts';
import { blocksInSteps } from './blocks.ts';
import { stonesInSteps, type Remembered } from './graves.ts';
import { keptOnDecks } from './deck-life.ts';
import { planDeckWays, type AtRail } from './deck-ways.ts';
import { heapAt, lookoutInSteps, standOn, type Lookout } from './lookout.ts';
import type { Pattern } from './look.ts';
import { layLines } from './moorings.ts';
import { bulkOf } from './objects/bulk.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import { CRATES, dugDepth } from './objects/homes.ts';
import type { Movement } from './objects/motions.ts';
import { RACK_STEPS } from './objects/racks.ts';
import { planPathsInSteps, type WornPath } from './paths.ts';
import type { Pad } from './settling.ts';
import { atOnce } from './work.ts';
import type { Blocks } from './terrain.ts';

export interface Placement {
  kind: ObjectKind;
  variant: number;
  /** The simulated structure it shows, or null for scenery. */
  structure: number | null;
  /**
   * The number of the ground that people staked out for it, in a town that they build themselves. A
   * building that is not finished yet has a plot and no structure.
   */
  plot?: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Turn around its own forward axis, in radians. */
  roll?: number;
  scale: number;
  /**
   * How high its foot stands above the ground, in meters, for a piece that stands on another one.
   * `y` counts it already. Soil and dust climb from the ground, and not from there.
   */
  up?: number;
  /** How it moves now. Without one, it stands as it was designed. See `docs/objects.md`. */
  motion?: Movement;
  /** Day on which a new structure takes the place of this fallen one. */
  until?: number;
  /** It takes the place of another thing, so it stands there from its first day instead of growing. */
  replaces?: boolean;
  /** Another thing takes its place, so it is gone at once instead of sinking. */
  isReplaced?: boolean;
  /** Day on which scenery appears. Without one, it has always been there. */
  from?: number;
  /** Row of the house that it is a part of. It rises and vanishes with it. */
  on?: number;
  /** Which place beside that house it takes, and the day on which something first stood there. */
  spot?: 'stay' | 'work';
  since?: number;
  /** Row of the house whose lamps light it, for people indoors. */
  host?: number;
  /** For what a blow has left in the town: the number of the line in the log that tells of it. */
  tells?: number;
  /** The same: the number of the structure at whose wall it stands. */
  atWallOf?: number;
  /** For what moves outside: whether its lamps are off, and how neglected it looks, packed. */
  dark?: boolean;
  neglect?: number;
  /** Shade of the suit, for people outside. See `shades.ts`. */
  shade?: number;
  /** It stands on the heap of soil, so what is heaped around it has that color too. */
  dug?: boolean;
  /** For what moves outside: how much of it is there, from 0 to 1. Without it, that is all. */
  built?: number;
  /** Colors of a person indoors, as `figureOf` packs them. */
  dyes?: number;
}

export interface SettlementPlan {
  placements: Placement[];
  /** Ways worn into the ground. Empty where there is no ground. */
  paths: WornPath[];
  /** Direction that the homes look toward, as an angle around y. */
  front: number;
  /** Where people go to look at their town. Null where nobody digs. */
  lookout: Lookout | null;
  /** The rafts of a town at sea. */
  fleet?: Fleet;
  /** Where somebody stands who looks at a town that has no ground. */
  watch?: Overlook;
  /** Where its people stand in the evening, and where they think of their dead. */
  rail?: readonly AtRail[];
  /** By row, the cells of all rafts over which the way from there to the first one leads. */
  crossed?: ReadonlyMap<number, readonly number[]>;
  /** The same place on a town in the air, with everything that hangs around it. */
  aloft?: Watch;
  /** The middle of the edge of the yard from which people come, with the direction into it. */
  gate?: { spot: readonly [x: number, z: number]; heading: number };
  /** Ground that people leveled for more than one thing, or around it. */
  leveled?: readonly Pad[];
}

/** What the town needs to know about its heap of soil before it is laid out. */
export interface HeapPlan {
  /** Direction of the evening light as an angle around y, or null without a star. */
  glow: number | null;
  /** Direction in which a giant stands over the horizon. It counts for more than the evening. */
  giant?: number | null;
  /** Whether there is a sea that people want to watch from there. */
  bySea?: boolean;
  /** Its size at the end, against the shape in `lookout.ts`. */
  scale: number;
  /** One for each of the dead who got one, in the order in which they are set. */
  stones: readonly Remembered[];
  /** Whether more will come that nobody knows yet. Then room is kept, so that nothing has to move. */
  growing?: boolean;
}

/**
 * The town for which a colony is laid out while nobody knows what becomes of it: about what 80
 * people on the moon of a giant had after 40 years, in rehearsals, with the stones and the heap of
 * 130. A larger town keeps the heap so far away that the first houses are lost in the view. After
 * that, houses go around what is there, and the field and the heap grow no more.
 */
export const ROOM: { scale: number; stones: number; town: Partial<Record<StructureKind, number>> } =
  {
    scale: 1.6,
    stones: 300,
    town: {
      house: 48,
      greenhouse: 20,
      'oxygen-plant': 8,
      'water-plant': 4,
      'heat-well': 9,
      workshop: 6,
      foundry: 2,
      clinic: 1,
      school: 1,
    },
  };

/** Number of the first structure that is only expected. No town has as many. */
const FIRST_TO_COME = 1_000_000;

/** What landed with the first ship, and as much beside it as there is room for. */
function townToCome(structures: readonly Structure[]): Structure[] {
  const town = structures.filter(({ builtDay }) => builtDay <= 0);
  const [first] = town;
  if (!first) return town;
  for (const [kind, count] of Object.entries(ROOM.town) as [StructureKind, number][])
    for (let i = town.filter((one) => one.kind === kind).length; i < count; i += 1)
      // Its number decides what it looks like, so it has to be the same on every day.
      town.push({ ...first, id: FIRST_TO_COME + i, kind, builtDay: 1, timeline: [] });
  return town;
}

/** Day by which rovers have worn a track to the heap. */
export const HEAP_FROM = 500;

/** Height of the ground at a place, and whether anything can stand there. */
export type GroundProbe = (
  x: number,
  z: number,
) => {
  y: number;
  /** Too steep or too wet to build on. */
  steep: boolean;
  /** Under water or ice. */
  wet?: boolean;
  /** Height above the sea in meters. Infinity without one. */
  aboveSea?: number;
  /** Whether a tide lays the floor of the sea bare, so that one sees what stands on it. */
  bared?: boolean;
  /** Whether the highest waves of a storm, or the ice of a frozen sea, would reach a floor there. */
  flooded?: boolean;
  /** How much loose rock lies there. */
  blocks?: () => Blocks;
};

interface Slot {
  x: number;
  z: number;
  heading: number;
  cost: number;
}

interface Unit {
  /** Meters to the right of the middle, and ahead of it. */
  right: number;
  ahead: number;
  /** Turn against the others, in radians. */
  turn?: number;
}

const rows = (across: number, along: number, right: number, forward: number): Unit[] =>
  Array.from({ length: across * along }, (_, i) => ({
    right: ((i % across) - (across - 1) / 2) * right,
    ahead: ((along - 1) / 2 - Math.floor(i / across)) * forward,
  }));

/** Structures that are many things of one kind, side by side. */
export const UNITS: Partial<Record<ObjectKind, readonly Unit[]>> = {
  // About 600 square meters of beds.
  greenhouse: rows(2, 3, 17.6, 6.4),
  // About 2,000 square meters of film. People paced the rows off, so no two of them line up.
  'solar-field': rows(2, 7, 30.2, 9.1).map(({ right, ahead }, i) => ({
    right: right + 0.8 * Math.sin(i * 2.4 + 1),
    ahead: ahead + 0.45 * Math.sin(i * 4.1),
    turn: 0.022 * Math.sin(i * 1.7),
  })),
};

/** Space that a structure takes, in meters. */
export function footprint(kind: ObjectKind, variant: number): { width: number; depth: number } {
  const { width, depth } = objectModel(kind, variant);
  const units = UNITS[kind] ?? [{ right: 0, ahead: 0 }];
  return {
    width: width + 2 * Math.max(...units.map(({ right }) => right)),
    depth: depth + 2 * Math.max(...units.map((unit) => unit.ahead)),
  };
}

/** Whether it belongs to a building that people have not finished. */
export const isSite = ({ structure, plot }: Pick<Placement, 'structure' | 'plot'>): boolean =>
  structure === null && plot !== undefined;

/**
 * The version of each house, by the number of its structure, and that of everything else where it
 * does not follow from that number. See `homes.ts`.
 */
export type Homes = ReadonlyMap<number, number>;

/** The version of a structure in the catalog. Without a list, all houses came by ship. */
export const versionOf = ({ id, kind }: Pick<Structure, 'id' | 'kind'>, homes: Homes): number =>
  homes.get(id) ?? (kind === 'house' ? id % CRATES : id);

/** Everything that shows a structure at a place. On a deck, less of it may fit. */
export function unitsOf(
  { id, kind }: { id: number | null; kind: StructureKind },
  version: number,
  { x, z, heading }: { x: number; z: number; heading: number },
  heightAt: (x: number, z: number) => number,
  depth = Infinity,
  scale = 1,
): Placement[] {
  const model = objectModel(kind, version);
  // Homes stand on ground that has been leveled through their middle, see `Pad`. A slope cancels out
  // between opposite points of the outline, and what stays are the dips under the walls.
  const lowestUnder = (atX: number, atZ: number): number =>
    Math.min(
      heightAt(atX, atZ),
      ...Array.from({ length: 6 }, (_, i) => {
        const angle = (i / 6) * Math.PI;
        const { x: dx, z: dz } = ahead(
          heading,
          Math.cos(angle) * model.width * 0.42,
          Math.sin(angle) * model.depth * 0.42,
        );
        return (heightAt(atX + dx, atZ + dz) + heightAt(atX - dx, atZ - dz)) / 2;
      }),
    );
  const fitting = (UNITS[kind] ?? [{ right: 0, ahead: 0 }]).filter(
    (unit, _, all) => all.length === 1 || Math.abs(unit.ahead) + model.depth / 2 <= depth / 2 + 1,
  );
  /** How far the ends of a row would hang over ground that bends away below it, in meters. */
  const hangs = (unit: Unit): number => {
    const at = ahead(heading, unit.right * scale, unit.ahead * scale);
    const end = ahead(heading + (unit.turn ?? 0), 0.45 * model.width * scale, 0);
    const [one, other] = [1, -1].map((side) =>
      heightAt(x + at.x + side * end.x, z + at.z + side * end.z),
    ) as [number, number];
    return Math.abs(heightAt(x + at.x, z + at.z) - (one + other) / 2);
  };
  // Whoever lays out many rows leaves out the one that would hang over a hole.
  const laid = fitting.length > 6 ? fitting.filter((unit) => hangs(unit) <= BENT_METERS) : fitting;
  return (laid.length > 0 ? laid : fitting).map((unit) => {
    const i = fitting.indexOf(unit);
    const at = ahead(heading, unit.right * scale, unit.ahead * scale);
    // Everything else stands on that level as well. Measured at its door, a long one on a slope would
    // hover over the ground that people have leveled for it, or sink into it.
    const y =
      kind === 'house'
        ? lowestUnder(x + at.x, z + at.z) - dugDepth(version + i)
        : heightAt(x + at.x, z + at.z);
    return {
      kind,
      variant: version + i,
      structure: id,
      x: x + at.x,
      y,
      z: z + at.z,
      heading: heading + (unit.turn ?? 0),
      scale,
    };
  });
}

function place(front: number, angle: number, r: number): { x: number; z: number } {
  return { x: Math.sin(front + angle) * r, z: Math.cos(front + angle) * r };
}

/** A place given as meters to the right of the center and meters ahead of it. */
function ahead(front: number, right: number, forward: number): { x: number; z: number } {
  const s = Math.sin(front);
  const c = Math.cos(front);
  return { x: right * c + forward * s, z: forward * c - right * s };
}

/** Whether the floor of something stays dry in a storm. A large one may stand on a slope to the sea. */
function isDry(
  probe: GroundProbe,
  { x, z, heading }: Pick<Slot, 'x' | 'z' | 'heading'>,
  { width, depth }: { width: number; depth: number },
): boolean {
  return [-0.5, 0, 0.5].every((right) =>
    [-0.5, 0, 0.5].every((forward) => {
      const at = ahead(heading, right * width, forward * depth);
      return !probe(x + at.x, z + at.z).flooded;
    }),
  );
}

/** Most that the ground may rise or fall from the middle to the edge of what is built there, in meters. */
const LEVELED_METERS = 5;
/** Most that it may bend down or up on both sides of it. A level floor cannot follow that. In meters. */
const BENT_METERS = 1.5;
/** Half the width of what the probe has looked at already, in meters. */
const LOOKED_AT = 14;

/** Places in one half of a lot, as shares of its width and depth. Those across are the other half. */
const HALF = [-0.5, -0.25, 0, 0.25, 0.5].flatMap((right) =>
  [0, 0.25, 0.5].filter((ahead) => ahead > 0 || right > 0).map((ahead) => [right, ahead] as const),
);

/**
 * How much people would have to dig to level the ground below something as wide as a field. Up to 1,
 * they need no wall for it.
 */
function diggingAt(
  probe: GroundProbe,
  { x, z, heading }: Pick<Slot, 'x' | 'z' | 'heading'>,
  { width, depth }: { width: number; depth: number },
): number {
  if (Math.max(width, depth) <= 2 * LOOKED_AT) return 0;
  const { y } = probe(x, z);
  const rise = (right: number, forward: number): number => {
    const at = ahead(heading, right * width, forward * depth);
    return probe(x + at.x, z + at.z).y - y;
  };
  // From the middle to twelve places of one half, and to those across from them. With fewer, a
  // crater could hide between them.
  return Math.max(
    ...HALF.map(([right, forward]) => {
      const [one, across] = [rise(right, forward), rise(-right, -forward)];
      return Math.max(
        Math.max(Math.abs(one), Math.abs(across)) / LEVELED_METERS,
        Math.abs(one + across) / 2 / BENT_METERS,
      );
    }),
  );
}

/** How far the ground around a place lies above or below its middle, in meters. */
function unevenness(probe: GroundProbe, { x, z }: { x: number; z: number }, reach: number): number {
  const { y, steep } = probe(x, z);
  if (steep) return Infinity;
  return Math.max(
    ...Array.from({ length: 8 }, (_, i) => {
      const angle = (i / 8) * Math.PI * 2;
      return Math.abs(probe(x + Math.sin(angle) * reach, z + Math.cos(angle) * reach).y - y);
    }),
  );
}

function homeSlots(
  pattern: Pattern,
  front: number,
  probe: GroundProbe,
  random: RandomStream,
): Slot[] {
  switch (pattern) {
    case 'lanes':
      return laneSlots(front, random);
    case 'ring':
      return ringSlots(front, random);
    case 'strand':
      return strandSlots(front, probe, random);
    case 'rows':
      return rowSlots(front, random);
    case 'yards':
      return yardSlots(front, random);
    case 'street':
      return streetSlots(front, random);
  }
}

/** Straight rows in blocks of four, with lanes between the blocks. */
function rowSlots(front: number, random: RandomStream): Slot[] {
  const slots: Slot[] = [];
  for (let row = 0; row < 20; row += 1) {
    const forward = 26 + row * 37;
    const lean = random.between(-0.02, 0.02);
    for (let i = -26; i <= 26; i += 1) {
      // Every few houses, a lane runs through all rows, and some places stay open.
      const block = Math.floor((i + 2) / 4);
      if (random.chance(0.09)) continue;
      const right = i * 19.5 + block * 15 + random.between(-1.2, 1.2);
      slots.push({
        ...ahead(
          front,
          right,
          forward + Math.floor(row / 3) * 16 + right * lean + random.between(-1.6, 1.6),
        ),
        heading: front + random.between(-0.035, 0.035),
        cost: Math.hypot(right * 0.62, forward) + random.between(0, 26),
      });
    }
  }
  return slots;
}

/** Horseshoes of five homes that face a shared yard. One yard is filled after the other. */
function yardSlots(front: number, random: RandomStream): Slot[] {
  const yards: { right: number; forward: number; far: number }[] = [];
  for (let row = 0; row < 13; row += 1)
    for (let i = -7; i <= 7; i += 1) {
      const right = (i + (row % 2) * 0.5) * 78 + random.between(-6, 6);
      const forward = 50 + row * 70 + random.between(-6, 6);
      yards.push({ right, forward, far: Math.hypot(right, forward) + random.between(0, 30) });
    }
  yards.sort((a, b) => a.far - b.far);
  return yards.flatMap(({ right, forward }, index) => {
    const open = front + random.between(-0.22, 0.22);
    const center = ahead(front, right, forward);
    return [0, 0.92, -0.92, 1.84, -1.84].map((around, order) => {
      const from = ahead(open, Math.sin(around) * 21, -Math.cos(around) * 21);
      return {
        x: center.x + from.x,
        z: center.z + from.z,
        heading: open - around + random.between(-0.05, 0.05),
        cost: index * 10 + order,
      };
    });
  });
}

/** Long, gently bent streets of homes that share their walls and their bank of soil. */
function streetSlots(front: number, random: RandomStream): Slot[] {
  const slots: Slot[] = [];
  const bend = 170;
  for (let street = 0; street < 14; street += 1) {
    const r = bend + street * 58;
    const step = 16.4 / r;
    for (let i = -30; i <= 30; i += 1) {
      const angle = (i + (street % 2) * 0.5) * step;
      if (Math.abs(angle) > 1.25) continue;
      slots.push({
        ...ahead(front, Math.sin(angle) * r, Math.cos(angle) * r - bend + 32),
        heading: front + angle + random.between(-0.012, 0.012),
        cost: street * 130 + Math.abs(i) * 16.4,
      });
    }
  }
  return slots;
}

/**
 * Curved lanes with doors on both sides, filled from the middle outward. Homes on the two
 * sides of a lane look at each other, and gardens lie between their backs.
 */
function laneSlots(front: number, random: RandomStream): Slot[] {
  const slots: Slot[] = [];
  for (let row = 0; row < 16; row += 1) {
    // The first row looks out over the lane, the next one looks back at it.
    const inward = row % 2 === 1;
    const r = 36 + Math.floor(row / 2) * 47 + (inward ? 29 : 0);
    const step = 19.5 / r;
    const half = Math.floor(1.75 / step);
    for (let i = -half; i <= half; i += 1) {
      const angle = (i + (inward ? 0.5 : 0)) * step + random.between(-0.09, 0.09) * step;
      const gap = random.chance(0.1 + 0.012 * row);
      slots.push({
        ...place(front, angle, r + random.between(-1.5, 1.5)),
        heading: front + angle + (inward ? Math.PI : 0) + random.between(-0.07, 0.07),
        // Some places stay empty for a long time, which keeps the lanes loose.
        cost: r * (1 + 0.2 * angle * angle) + (gap ? 170 : 0) + random.between(0, 22),
      });
    }
  }
  return slots;
}

/** Homes in rings around an open square. Four ways lead out between them. */
function ringSlots(front: number, random: RandomStream): Slot[] {
  const slots: Slot[] = [];
  for (let row = 0; row < 14; row += 1) {
    // The first ring looks at the square, the next stands back to back with it.
    const inward = row % 2 === 0;
    const r = 52 + Math.floor(row / 2) * 45 + (inward ? 0 : 16);
    const count = Math.floor((Math.PI * 2 * r) / 19.5);
    const loose = 0.04 + 0.03 * row;
    for (let i = 0; i < count; i += 1) {
      const turn = ((i + (row % 2) * 0.5) / count) * Math.PI * 2;
      const around = Math.atan2(Math.sin(turn), Math.cos(turn));
      // Ways out run between the quarters.
      const way = Math.abs(((around / (Math.PI / 2) + 4.5) % 1) - 0.5) * (Math.PI / 2) * r;
      const gap = random.chance(loose);
      if (way < 11 && row > 0) continue;
      if (row === 0 && Math.abs(around) < 0.42) continue;
      slots.push({
        ...place(front, around, r + random.between(-1, 1)),
        heading: front + around + (inward ? Math.PI : 0) + random.between(-0.04, 0.04),
        // The circle begins beside the school and closes toward the front.
        cost:
          Math.floor(row / 2) * 46 +
          (inward ? 0 : 16) +
          (Math.PI - Math.abs(around)) * 26 +
          (gap ? 150 : 0) +
          random.between(0, 14),
      });
    }
  }
  return slots;
}

/** Rows that follow the water's edge, as seen from the settlement's square. */
function strandSlots(front: number, probe: GroundProbe, random: RandomStream): Slot[] {
  const step = 20;
  const reach = 24;
  const raw: number[] = [];
  const level = probe(0, 0).aboveSea ?? Infinity;
  for (let i = -reach; i <= reach; i += 1) {
    let forward = -60;
    let brink = -Infinity;
    while (forward < 330) {
      const { x, z } = ahead(front, i * step, forward);
      const { wet, aboveSea = Infinity } = probe(x, z);
      if (wet) break;
      if (aboveSea > 0.85 * level) brink = forward;
      forward += 8;
    }
    // Where storms have cut a bank, homes stand back from its brink.
    raw.push(Math.min(forward, Math.max(brink + 21, forward - 30)));
  }
  // Homes keep to the long lines of the shore and leave out its small bays.
  const line = raw.map((_, i) => {
    let sum = 0;
    let weight = 0;
    for (let k = -4; k <= 4; k += 1) {
      const value = raw[clamp(i + k, 0, raw.length - 1)]!;
      sum += value * (5 - Math.abs(k));
      weight += 5 - Math.abs(k);
    }
    return Math.min(sum / weight, raw[i]! + 6, 250);
  });
  const shoreAt = (right: number): number => {
    const at = clamp(right / step + reach, 0, line.length - 1.001);
    const i = Math.floor(at);
    return line[i]! + (line[i + 1]! - line[i]!) * (at - i);
  };
  const slots: Slot[] = [];
  for (let row = 0; row < 12; row += 1) {
    // Pairs of rows share a street. Those nearest to the water look out over it.
    const inland = 32 + Math.floor(row / 2) * 62 + (row % 2) * 31;
    const back = row % 2 === 1 && row > 1;
    let right = -reach * step + (row % 2) * 9.5;
    while (right < reach * step) {
      const slope = clamp((shoreAt(right + 24) - shoreAt(right - 24)) / 48, -0.7, 0.7);
      const forward = shoreAt(right) - inland + random.between(-2.5, 2.5);
      const gap = random.chance(0.08 + 0.02 * row);
      if (!gap)
        slots.push({
          ...ahead(front, right, forward),
          heading: front - Math.atan(slope) + (back ? Math.PI : 0) + random.between(-0.05, 0.05),
          cost: Math.abs(right) * (0.72 - 0.02 * row) + row * 34 + random.between(0, 24),
        });
      // Closer together near the middle, and scattered toward both ends.
      right += (18.4 + 9 * smoothstep(90, 330, Math.abs(right))) * Math.hypot(1, slope * 0.5);
    }
  }
  return slots;
}

/**
 * Rows that bend around the center inside a sector, like terraces.
 * With `turned`, each thing faces outward; otherwise all face the same way.
 */
function fieldSlots(
  front: number,
  sector: number,
  spread: number,
  start: number,
  across: number,
  along: number,
  jitter: number,
  turned: boolean,
  random: RandomStream,
): Slot[] {
  const slots: Slot[] = [];
  for (let r = start; r < 2100; r += along) {
    const step = across / r;
    // Far out, nothing else needs the room.
    const half = Math.floor((spread * (1 + (r / 1100) ** 2)) / step);
    const lean = random.between(-0.5, 0.5) * step;
    for (let i = -half; i <= half; i += 1) {
      const angle = sector + i * step + lean + random.between(-jitter, jitter) / r;
      const at = place(front, angle, r + random.between(-jitter, jitter));
      slots.push({
        ...at,
        heading: turned ? front + angle + random.between(-0.05, 0.05) : front + sector,
        // Gaps keep rows from reading as a grid.
        cost:
          r * (1 + 0.12 * Math.abs(i * step)) +
          (random.chance(0.16) ? along * 2.2 : 0) +
          random.between(0, along * 0.5),
      });
    }
  }
  return slots;
}

function groundSlots(
  pattern: Pattern,
  front: number,
  windward: number,
  probe: GroundProbe,
  key: string,
): Record<District, Slot[]> {
  const random = new RandomStream(key, 'slots');
  const sorted = (slots: Slot[]): Slot[] => slots.sort((a, b) => a.cost - b.cost);
  const behind = Math.PI;
  // Homes around a square need room on all sides.
  const round = pattern === 'ring';
  return {
    homes: sorted(homeSlots(pattern, front, probe, random)),
    // Their gates open toward the homes. That is where people come from, and it is where they look
    // to see whether the works still have light.
    works: sorted(fieldSlots(front, behind, 0.62, round ? 128 : 74, 37, 40, 5, true, random)).map(
      (slot) => ({ ...slot, heading: slot.heading + Math.PI }),
    ),
    gardens: sorted(
      fieldSlots(front, behind + 1.22, 0.5, round ? 150 : 112, 41, 27, 1.5, true, random),
    ),
    panels: sorted(fieldSlots(front, behind - 1.2, 0.42, 190, 66, 78, 2, false, random)),
    reactors: sorted(fieldSlots(front, behind + 0.42, 0.25, 420, 70, 70, 10, true, random)),
    wells: sorted(fieldSlots(front, behind - 0.15, 0.95, 250, 84, 84, 20, true, random)),
    // Rotors face the wind.
    wind: sorted(fieldSlots(front, behind + 0.1, 1.2, 380, 95, 105, 24, false, random)).map(
      (slot) => ({ ...slot, heading: windward }),
    ),
  };
}

export const planSettlement = (...town: Parameters<typeof settlementInSteps>): SettlementPlan =>
  atOnce(settlementInSteps(...town));

/** The same, with room for a picture after every few buildings. */
export function* settlementInSteps(
  structures: readonly Structure[],
  probe: GroundProbe,
  /** Null where decks float in the air. */
  pattern: Pattern | 'sea' | null,
  front: number,
  key: string,
  /** What people dig out. */
  heap: HeapPlan = { glow: null, scale: 1, stones: [] },
  /** Where the wind comes from, as an angle around y. */
  windward = front + 0.5 + Math.PI,
  homes: Homes = new Map(),
): Generator<void, SettlementPlan> {
  if (pattern === 'sea')
    return planOnRafts(structures, front, (x, z) => probe(x, z).y, homes, heap.stones);
  return pattern === null
    ? planFloating(structures, front, key, homes)
    : yield* planOnGround(structures, probe, pattern, front, windward, key, heap, homes);
}

/** A place straight ahead of somebody on the heap, in meters from its edge. */
const away = ({ x, z, heading }: Lookout, far: number): { x: number; z: number } => ({
  x: x + Math.sin(heading) * far,
  z: z + Math.cos(heading) * far,
});

/** Days that people need to clear a wreck away before they build in its place. */
export const CLEARING_DAYS = 100;

interface Circle {
  x: number;
  z: number;
  r: number;
}

/** The ground that a building covers, as a rectangle turned with it. */
interface Lot {
  kind: ObjectKind;
  x: number;
  z: number;
  heading: number;
  width: number;
  depth: number;
  /** All that stands there. Most lots are never asked for it. */
  units: () => readonly Placement[];
}

/** Works out what stands on a lot when somebody asks for the first time. */
function unitsOnce(
  structure: { id: number | null; kind: StructureKind },
  version: number,
  at: { x: number; z: number; heading: number },
): Lot['units'] {
  let units: readonly Placement[] | null = null;
  return () => (units ??= unitsOf(structure, version, at, () => 0));
}

function* planOnGround(
  structures: readonly Structure[],
  probe: GroundProbe,
  pattern: Pattern,
  front: number,
  windward: number,
  key: string,
  heap: HeapPlan,
  homes: Homes,
): Generator<void, SettlementPlan> {
  const slots = groundSlots(pattern, front, windward, probe, key);
  const heightAt = (x: number, z: number): number => probe(x, z).y;
  const { growing = false } = heap;
  // Where more may come, everything that cannot move later is placed for the town to come.
  const scale = growing ? ROOM.scale : heap.scale;
  const room = growing ? ROOM.stones : heap.stones.length;
  const expected = growing ? townToCome(structures) : structures;
  yield;
  let town = yield* layTown(expected, homes, probe, pattern, front, slots, []);
  const { found } = town;
  const lookout = yield* lookoutInSteps(
    town.placements.map(({ kind, variant, x, y, z }) => {
      const { width, depth } = objectModel(kind, variant);
      return { x, y, z, radius: Math.hypot(width, depth) / 2, home: kind === 'house' };
    }),
    front,
    heap.glow,
    (x, z) => {
      const { y, steep, wet } = probe(x, z);
      return { y, firm: !steep && !wet, wet: wet ?? false };
    },
    heap.giant,
    heap.bySea ? heap.scale : null,
  );
  yield;
  let inView: Partial<Record<Shown, Slot>> = {};
  const reserved: Circle[] = [];
  const scenery: Placement[] = [];
  if (lookout) {
    const at = heapAt(lookout, scale, heightAt);
    const { sin, cos } = { sin: Math.sin(at.heading), cos: Math.cos(at.heading) };
    const under = [-50, -20, 10, 40].map((along) => ({
      x: at.x + sin * along * scale,
      z: at.z + cos * along * scale,
      r: 34 * scale,
    }));
    // The heap needs its room, and so does whoever looks over its edge.
    inView = yield* placesInView(town, under, lookout, scale, probe);
    town = yield* layTown(expected, homes, probe, pattern, front, slots, under, inView, found);
    const { fixed } = town;
    const field = (stones: readonly Remembered[]): Generator<void, Placement[]> =>
      stonesInSteps(
        stones,
        lookout,
        scale,
        (x, z, radius) => {
          const { steep, wet } = probe(x, z);
          return !steep && !wet && isFree(fixed, x, z, radius);
        },
        heightAt,
        key,
        room,
        (x, z) => probe(x, z).flooded === true,
      );
    const stones = yield* field(heap.stones);
    // Nobody builds on the field, or in front of it, or right below the eyes of whoever looks at the
    // town. So the homes find their places once more.
    const kept = growing
      ? yield* field(Array.from({ length: room }, () => ({ day: 0, size: 1 })))
      : stones;
    const below = [30, 62].map((far) => ({ ...away(lookout, far), r: 0.55 * far }));
    const lanes = kept.flatMap(({ x, z }) =>
      [1, 0.8].map((share) => ({
        x: lerp(lookout.x, x, share),
        z: lerp(lookout.z, z, share),
        r: 4,
      })),
    );
    reserved.push(...under, ...below, ...lanes);
    scenery.push(
      { ...at, kind: 'spoil-heap', variant: 0, structure: null, from: HEAP_FROM },
      ...stones,
    );
  }
  const boulders: Placement[] = [];
  if (growing) {
    // Rocks lie where they lie. Whoever builds there clears them away.
    const land = [...town.taken, ...reserved];
    yield* blocksInSteps(boulders, probe, (x, z, r) => isFree(land, x, z, r), key);
  }
  if (growing || lookout)
    town = yield* layTown(structures, homes, probe, pattern, front, slots, reserved, inView, found);
  const { placements, taken } = town;
  placements.push(...scenery);
  yield;
  const paths = yield* planPathsInSteps(placements, key);
  yield;
  if (growing)
    placements.push(...boulders.filter(({ x, z, scale: size }) => isFree(taken, x, z, size + 7)));
  else yield* blocksInSteps(placements, probe, (x, z, r) => isFree(taken, x, z, r), key);
  return { placements, paths, front, lookout };
}

function isFree(taken: readonly Circle[], x: number, z: number, r: number): boolean {
  return taken.every((other) => (other.x - x) ** 2 + (other.z - z) ** 2 > (other.r + r) ** 2);
}

/** Two buildings may share so much ground with their lowest edges, in square meters. */
const SHARED = 2;
/** Steps and ropes, which are lower, may touch. In meters. */
const STANDS = 0.6;

/** Square meters of ground on which walls of both things stand, as far as their heights are known. */
export function sharedGround(a: Placement, b: Placement): number {
  const [first, second] = [
    bulkOf(objectModel(a.kind, a.variant)),
    bulkOf(objectModel(b.kind, b.variant)),
  ];
  const [as, ac] = [Math.sin(a.heading), Math.cos(a.heading)];
  const [bs, bc] = [Math.sin(b.heading), Math.cos(b.heading)];
  let shared = 0;
  for (let row = 0; row < first.rows; row += 1)
    for (let column = 0; column < first.columns; column += 1) {
      if (first.heights[row * first.columns + column]! < STANDS) continue;
      const [right, ahead] = [(first.x + column + 0.5) * a.scale, (first.z + row + 0.5) * a.scale];
      const [dx, dz] = [a.x + ac * right + as * ahead - b.x, a.z - as * right + ac * ahead - b.z];
      const i = Math.floor((bc * dx - bs * dz) / b.scale - second.x);
      const k = Math.floor((bs * dx + bc * dz) / b.scale - second.z);
      if (i < 0 || k < 0 || i >= second.columns || k >= second.rows) continue;
      if (second.heights[k * second.columns + i]! >= STANDS) shared += a.scale * a.scale;
    }
  return shared;
}

/**
 * Whether two lots leave each other alone. Long fields and tunnels reach out of the circle that
 * stands for them, so the circles alone let a corner of one into the next. Homes stand wall to wall
 * in some towns, and their pattern sees to them.
 */
function areApart(a: Lot, b: Lot): boolean {
  if (a.kind === 'house' && b.kind === 'house') return true;
  const turned = b.heading - a.heading;
  const [s, c] = [Math.abs(Math.sin(turned)), Math.abs(Math.cos(turned))];
  return [
    [a, b],
    [b, a],
  ].some(([one, other]) => {
    const [sin, cos] = [Math.sin(one!.heading), Math.cos(one!.heading)];
    const [dx, dz] = [other!.x - one!.x, other!.z - one!.z];
    const right = (one!.width + other!.width * c + other!.depth * s) / 2;
    const forward = (one!.depth + other!.width * s + other!.depth * c) / 2;
    return Math.abs(cos * dx - sin * dz) > right || Math.abs(sin * dx + cos * dz) > forward;
  });
}

/** What stands beside the homes, so that whoever looks at the town sees how it fares. */
type Shown = 'stores-rack' | 'greenhouse' | 'workshop';
const SHOWN: readonly Shown[] = ['stores-rack', 'greenhouse', 'workshop'];
/** Shelves for spare parts stand side by side in one row. So many hold what a town should have. */
export const RACKS = 5;
export const RACK_STEP = 6.6;
/** Directions beside the middle of the view in which they may stand, in radians. */
const ASIDE = { best: 0.2, most: 0.34 };
/** Closer to the heap, a greenhouse would fill the picture, in meters. */
const NEAREST = 100;
/** Height up to which a home has windows, in meters. */
const WINDOWS_BELOW = 2;

/** Which version shows how much is left on one shelf of the row, when so much is left on all. */
export const rackStep = (rack: number, left: number): number =>
  Math.round(clamp(left * RACKS - rack, 0, 1) * RACK_STEPS);

/** Size of what stands there, and the radius of the ground that it takes. */
function sizeOf(kind: Shown): { width: number; depth: number; height: number; reach: number } {
  const { height, depth } = objectModel(kind);
  if (kind === 'stores-rack') {
    const width = RACKS * RACK_STEP;
    return { width, depth, height, reach: width / 2 };
  }
  const size = footprint(kind, 0);
  return { ...size, height, reach: Math.hypot(size.width, size.depth) * 0.36 };
}

/**
 * Places for the shelves with spare parts, the first greenhouse, and the first workshop, in front of
 * the homes or beside them. All others lie behind the homes, where nobody on the heap sees them.
 */
function* placesInView(
  town: { placements: readonly Placement[]; fixed: readonly Circle[] },
  heap: readonly Circle[],
  lookout: Lookout,
  scale: number,
  probe: GroundProbe,
): Generator<void, Partial<Record<Shown, Slot>>> {
  // Homes make room for them, because the town is laid out once more.
  const taken: Circle[] = [...town.fixed, ...heap];
  // From a heap that is still growing, more is hidden.
  const { eye } = standOn(lookout, scale * 0.75, (x, z) => probe(x, z).y);
  const seenAt = (x: number, z: number): { far: number; aside: number } => {
    const angle = Math.atan2(x - eye[0], z - eye[2]) - lookout.heading;
    return {
      far: Math.hypot(x - eye[0], z - eye[2]),
      aside: Math.atan2(Math.sin(angle), Math.cos(angle)),
    };
  };
  const homes = town.placements
    .filter(({ kind }) => kind === 'house')
    .map(({ x, y, z }) => ({ x, z, above: eye[1] - y - WINDOWS_BELOW, ...seenAt(x, z) }));
  const places: Partial<Record<Shown, Slot>> = {};
  /** How many things stand on the left, and how many on the right. */
  const sides = [0, 0];
  for (const kind of SHOWN) {
    const { width, depth, height, reach } = sizeOf(kind);
    let best: Slot | null = null;
    let bestSide = 0;
    for (let far = NEAREST; far <= 280; far += 5) {
      yield;
      for (let step = -ASIDE.most; step <= ASIDE.most; step += 0.02) {
        const at = place(lookout.heading, step, far);
        const [x, z] = [lookout.x + at.x, lookout.z + at.z];
        if (!isFree(taken, x, z, reach + 4)) continue;
        const own = seenAt(x, z);
        const above = eye[1] - probe(x, z).y - height;
        const half = (width + 14) / 2 / own.far;
        // Homes whose windows would lie behind it, and homes that would stand before it.
        const lost = homes.filter((home) => {
          if (Math.hypot(home.x - x, home.z - z) < reach + 9) return false;
          if (Math.abs(home.aside - own.aside) > half) return false;
          return home.far > own.far
            ? above / own.far < home.above / home.far
            : home.above / home.far < (above + height * 0.6) / (own.far - depth);
        }).length;
        const near = Math.min(...homes.map((home) => Math.hypot(home.x - x, home.z - z)));
        const cost =
          own.far * 0.35 +
          (kind === 'stores-rack' ? 0.25 : 0.6) * Math.abs(near - 28) +
          150 * Math.abs(Math.abs(own.aside) - ASIDE.best) +
          30 * lost +
          20 * sides[own.aside < 0 ? 0 : 1]!;
        if (best && cost >= best.cost) continue;
        if (unevenness(probe, { x, z }, reach) > 1.5) continue;
        // Its windows and its gate look toward the heap.
        const slot = { x, z, heading: lookout.heading + own.aside + Math.PI, cost };
        if (!isDry(probe, slot, { width, depth })) continue;
        best = slot;
        bestSide = own.aside < 0 ? 0 : 1;
      }
    }
    if (!best) continue;
    places[kind] = best;
    taken.push({ x: best.x, z: best.z, r: reach + 4 });
    sides[bestSide]! += 1;
  }
  return places;
}

interface TownLaid {
  placements: Placement[];
  /** Which structure found which place in its district. */
  found: Map<number, Slot>;
  /** Ground that is not free, and the part of it that was so before the first house. */
  taken: Circle[];
  fixed: Circle[];
}

/** Finds a place for every structure of a town, in the order in which they were built. */
function* layTown(
  structures: readonly Structure[],
  homes: Homes,
  probe: GroundProbe,
  pattern: Pattern,
  front: number,
  slots: Readonly<Record<District, readonly Slot[]>>,
  reserved: readonly Circle[],
  /** Places that the first of a kind takes instead of one in its district. */
  chosenPlaces: Partial<Record<Shown, Slot>> = {},
  /** Places from the first time the town was laid out. Whatever is not in the way stays there. */
  before: ReadonlyMap<number, Slot> = new Map<number, Slot>(),
): Generator<void, TownLaid> {
  const next: Record<District, number> = {
    homes: 0,
    works: 0,
    gardens: 0,
    panels: 0,
    reactors: 0,
    wells: 0,
    wind: 0,
  };
  const placements: Placement[] = [];
  const taken: Circle[] = [...reserved];
  const free = (x: number, z: number, r: number): boolean => isFree(taken, x, z, r);
  const heightAt = (x: number, z: number): number => probe(x, z).y;
  const radiusOf = (structure: Structure): number => {
    const { width, depth } = footprint(structure.kind, versionOf(structure, homes));
    return Math.hypot(width, depth) * 0.36;
  };
  const lotAt = (structure: Structure, { x, z, heading }: Slot): Lot => {
    const { kind } = structure;
    const version = versionOf(structure, homes);
    return {
      ...{ x, z, heading, kind },
      ...footprint(kind, version),
      units: unitsOnce(structure, version, { x, z, heading }),
    };
  };
  /** The lots of all buildings so far. */
  const lots: Lot[] = [];
  const isClear = (structure: Structure, slot: Slot): boolean => {
    const lot = lotAt(structure, slot);
    return lots.every(
      (other) =>
        areApart(lot, other) ||
        // Most lots that overlap do so with their empty corners. Only walls count.
        lot.units().every((one) => other.units().every((two) => sharedGround(one, two) <= SHARED)),
    );
  };
  const unitsAt = (structure: Structure, slot: Slot): Placement[] =>
    unitsOf(structure, versionOf(structure, homes), slot, heightAt);
  const settle = (structure: Structure, slot: Slot): void => {
    taken.push({ x: slot.x, z: slot.z, r: radiusOf(structure) });
    lots.push(lotAt(structure, slot));
    placements.push(...unitsAt(structure, slot));
  };
  const put = (kind: ObjectKind, slot: Slot): void => {
    const model = objectModel(kind);
    taken.push({ x: slot.x, z: slot.z, r: Math.hypot(model.width, model.depth) * 0.36 });
    placements.push({
      kind,
      variant: 0,
      structure: null,
      x: slot.x,
      y: heightAt(slot.x, slot.z),
      z: slot.z,
      heading: slot.heading,
      scale: 1,
    });
  };

  const round = pattern === 'ring';
  const mast = round ? ahead(front, 27, -72) : place(front, 0.4, 7);
  put('mast', { ...mast, heading: front, cost: 0 });
  // Ships come down beside the homes. A pad is stiff, so it takes the first side with level ground,
  // or else the most level one.
  const landing = [1.02, 1.5, -1.35, 2.1, -1.9, 2.7]
    .map((angle) => place(front, angle, round ? 235 : 205))
    .map((at) => ({ ...at, uneven: unevenness(probe, at, 13) }))
    .reduce((best, at) => (best.uneven > 0.1 && at.uneven < best.uneven ? at : best));
  const pad = { ...landing, heading: front, cost: 0 };
  put('landing-pad', pad);
  put('landing-ship', pad);
  // Nobody builds where a ship might come down.
  taken.push({ x: pad.x, z: pad.z, r: 62 });
  // The first school and the first clinic face the square. They are the heart of the place.
  const heart: Partial<Record<StructureKind, Slot>> = {
    school: { ...(round ? ahead(front, 0, -52) : ahead(front, -9, -33)), heading: front, cost: 0 },
    clinic: round
      ? { ...ahead(front, 44, -30), heading: front - 0.96, cost: 0 }
      : { ...ahead(front, 29, -20), heading: front - 0.9, cost: 0 },
  };
  // Where the sea or a cliff comes so close to the square, they look for a place like all others.
  for (const [kind, slot] of Object.entries(heart) as [StructureKind, Slot][])
    if (probe(slot.x, slot.z).steep || !isDry(probe, slot, footprint(kind, 0))) delete heart[kind];
  for (const slot of Object.values(heart)) taken.push({ x: slot.x, z: slot.z, r: 16 });
  for (const [kind, slot] of Object.entries(chosenPlaces) as [Shown, Slot][]) {
    taken.push({ x: slot.x, z: slot.z, r: sizeOf(kind).reach });
    if (kind !== 'stores-rack') heart[kind] = slot;
    else
      for (let i = 0; i < RACKS; i += 1) {
        // The first one stands nearest to the middle of the town, and the last one empties first.
        const at = ahead(slot.heading, ((RACKS - 1) / 2 - i) * RACK_STEP, 0);
        const [x, z] = [slot.x + at.x, slot.z + at.z];
        const { heading } = slot;
        const y = heightAt(x, z);
        placements.push({ kind, variant: i, structure: null, x, y, z, heading, scale: 1 });
      }
  }

  const fixed = [...taken];
  for (const [kind, { x, z, heading }] of Object.entries(heart) as [StructureKind, Slot][])
    lots.push({
      ...{ kind, x, z, heading },
      ...footprint(kind, 0),
      units: unitsOnce({ id: null, kind }, 0, { x, z, heading }),
    });

  const used = new Set<Slot>();
  const low = new Set<Slot>();
  const digging = new Map<StructureKind, Map<Slot, number>>();
  /**
   * The best place that is left in its district, or else the one that needs the least digging. Where
   * the sea may come in, only with `anywhere`.
   */
  const choose = (structure: Structure, anywhere: boolean): Slot | undefined => {
    const { district } = STRUCTURE_TYPES[structure.kind];
    const radius = radiusOf(structure);
    const list = slots[district];
    const size = footprint(structure.kind, versionOf(structure, homes));
    const known = digging.get(structure.kind) ?? new Map<Slot, number>();
    digging.set(structure.kind, known);
    let gentlest: Slot | undefined;
    let least = Infinity;
    for (let i = next[district]; i < list.length; i += 1) {
      const slot = list[i]!;
      if (used.has(slot)) {
        if (i === next[district]) next[district] += 1;
        continue;
      }
      if (low.has(slot) && !anywhere) continue;
      if (!free(slot.x, slot.z, radius) || !isClear(structure, slot)) continue;
      if (probe(slot.x, slot.z).steep) {
        used.add(slot);
        continue;
      }
      if (!anywhere && !isDry(probe, slot, size)) {
        low.add(slot);
        continue;
      }
      const digs = known.get(slot) ?? diggingAt(probe, slot, size);
      known.set(slot, digs);
      if (digs <= 1) return slot;
      if (digs < least) [gentlest, least] = [slot, digs];
    }
    return gentlest;
  };
  // Without this, one place that is no longer free would make all later homes move up.
  const found = new Map<number, Slot>();
  const moving = new Set<StructureKind>(Object.keys(chosenPlaces) as StructureKind[]);
  for (const structure of structures) {
    const slot = before.get(structure.id);
    // The first of its kind goes to the place that was chosen for it.
    if (!slot || moving.delete(structure.kind)) continue;
    if (isFree(fixed, slot.x, slot.z, radiusOf(structure)) && isClear(structure, slot))
      found.set(structure.id, slot);
  }
  for (const structure of structures) {
    const slot = found.get(structure.id);
    if (!slot) continue;
    used.add(slot);
    taken.push({ x: slot.x, z: slot.z, r: radiusOf(structure) });
    lots.push(lotAt(structure, slot));
  }
  const fallen = new Map<StructureKind, { day: number; structure: number; slot: Slot }[]>();
  for (const structure of structures) {
    if (structure.kind === 'lifting-envelope') continue;
    const wrecks = fallen.get(structure.kind) ?? [];
    fallen.set(structure.kind, wrecks);
    const fell = structure.timeline.find((change) => change.status === 'ruined')?.day;
    const wreck = wrecks.findIndex(({ day }) => day <= structure.builtDay - CLEARING_DAYS);
    const own = heart[structure.kind];
    if (own) {
      delete heart[structure.kind];
      if (fell !== undefined) wrecks.push({ day: fell, structure: structure.id, slot: own });
      settle(structure, own);
      continue;
    }
    if (wreck >= 0) {
      const { slot, structure: old } = wrecks.splice(wreck, 1)[0]!;
      for (const p of placements) if (p.structure === old) p.until = structure.builtDay;
      if (fell !== undefined) wrecks.push({ day: fell, structure: structure.id, slot });
      placements.push(...unitsAt(structure, slot));
      continue;
    }
    const same = found.get(structure.id);
    if (same) {
      if (fell !== undefined) wrecks.push({ day: fell, structure: structure.id, slot: same });
      placements.push(...unitsAt(structure, same));
      continue;
    }
    // On a narrow beach, a wet floor is still better than no home.
    const chosen = choose(structure, false) ?? choose(structure, true);
    yield;
    if (!chosen) continue;
    used.add(chosen);
    found.set(structure.id, chosen);
    if (fell !== undefined) wrecks.push({ day: fell, structure: structure.id, slot: chosen });
    settle(structure, chosen);
  }
  return { placements, taken, fixed, found };
}

/** Width of the foot of a tower, in meters. People walk below everything else of it. */
const TOWER_FOOT = 7;

/** Tunnels of beds are cut a little shorter at sea, so that two greenhouses fit on one deck. */
const scaleOnDeck = (kind: ObjectKind): number => (kind === 'greenhouse' ? 0.94 : 1);

/** Room that a structure takes on the deck of a raft, in meters. Where it is crowded, `scale` is less. */
export function roomOnDeck(
  kind: ObjectKind,
  version: number,
  scale = scaleOnDeck(kind),
): { width: number; depth: number } {
  if (kind === 'wind-turbine') return { width: TOWER_FOOT * scale, depth: TOWER_FOOT * scale };
  const { width, depth } = footprint(kind, version);
  return { width: width * scale, depth: depth * scale };
}

/** A town on a sea without a shore. See `afloat.ts`. */
function planOnRafts(
  structures: readonly Structure[],
  front: number,
  level: (x: number, z: number) => number,
  homes: Homes,
  /** The dead, whose names hang at the rail. */
  names: HeapPlan['stones'],
): SettlementPlan {
  const { placements, fleet, stands } = planAtSea(
    structures,
    front,
    (structure, at, y, shrunk) =>
      unitsOf(
        structure,
        versionOf(structure, homes),
        at,
        () => y,
        Infinity,
        scaleOnDeck(structure.kind) * shrunk,
      ),
    level,
    (structure) => roomOnDeck(structure.kind, versionOf(structure, homes)),
  );
  placements.push(...keptOnDecks(structures, fleet, level));
  const days = names.map(({ day }) => day);
  placements.push(...namesOnRail(days, front, fleet.corner, level));
  const { paths, rail, crossed } = planDeckWays(
    placements,
    structures,
    fleet.rafts,
    stands,
    front,
    fleet.corner,
  );
  return {
    placements,
    paths,
    rail,
    crossed,
    front,
    lookout: null,
    fleet,
    watch: overlook(front, fleet.corner, level),
  };
}

/** Where the gate of a deck is, to the right of its middle, in meters. */
const GATE = 14.7;
/** What weighs so much that it gets decks of its own. */
const HEAVY: ReadonlySet<StructureKind> = new Set([
  'reactor',
  'battery-bank',
  'water-plant',
  'oxygen-plant',
  'foundry',
]);

/** Decks that hang below their own envelopes. See `aloft.ts` for where they hang. */
function planFloating(
  structures: readonly Structure[],
  front: number,
  key: string,
  homes: Homes,
): SettlementPlan {
  const placements: Placement[] = [];
  const rafts = new Rafts(front, key);
  /** Day on which something first stands on each deck. Until then, it is not there. */
  const from: number[] = [];
  /** The same for the first water plant on each. */
  const waters = new Map<number, number>();
  for (const structure of structures) {
    const { kind, builtDay } = structure;
    // Every deck hangs below an envelope of its own, and thin panels cover the tops of these.
    if (kind === 'lifting-envelope' || kind === 'solar-field') continue;
    const version = versionOf(structure, homes);
    const place = rafts.place({
      home: kind === 'house',
      heavy: HEAVY.has(kind),
      whole: footprint(kind, version).width > DECK.length / 2 - 0.5,
    });
    if (!place) continue;
    const { x, y, z, heading } = rafts.decks[place.deck]!;
    from[place.deck] = Math.min(from[place.deck] ?? Infinity, builtDay);
    if (kind === 'water-plant' && !waters.has(place.deck)) waters.set(place.deck, builtDay);
    const at = ahead(heading, place.right, 0);
    placements.push(
      ...unitsOf(structure, version, { x: x + at.x, z: z + at.z, heading }, () => y, DECK.depth),
    );
  }
  for (const [d, { x, y, z, heading, row }] of rafts.decks.entries()) {
    const day = from[d];
    if (day === undefined) continue;
    const scenery = { structure: null, variant: 0, scale: 1, y, heading };
    placements.push({ ...scenery, kind: 'platform', x, z, from: day });
    const before = row > 0 ? from[d - 1] : undefined;
    if (before === undefined) continue;
    const at = ahead(heading, GATE, DECK_STEP / 2);
    placements.push({
      ...scenery,
      kind: 'gangway',
      x: x + at.x,
      z: z + at.z,
      from: Math.max(day, before),
    });
  }
  for (const line of layLines(rafts.decks, from, waters, rafts.rafts, front, key))
    placements.push({ ...line, structure: null });
  const first = Math.min(...from.filter((day) => day !== undefined));
  const watch = first < Infinity ? rafts.watch() : null;
  if (watch) {
    const scenery = { structure: null, variant: 0, scale: 1, from: first };
    placements.push(
      { ...watch.deck, ...scenery, kind: 'platform' },
      { ...watch.pulpit, ...scenery, kind: 'pulpit' },
    );
  }
  return { placements, paths: [], front, lookout: null, ...(watch ? { watch, aloft: watch } : {}) };
}
