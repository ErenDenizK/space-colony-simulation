/**
 * A town on the plan that was drawn before anybody landed.
 *
 * `planSettlement` looks for the best place of everything each time. Here, every place is known, and
 * the state of the colony only says which of them are taken. So nothing ever moves, and a site is
 * where its building will be. The result is an ordinary plan, and the rest of the picture does not
 * know where it came from.
 */

import type { ColonyState, Structure, StructureKind } from '../../core/colony/types.ts';
import { scatterBlocks } from '../blocks.ts';
import type { Remembered } from '../graves.ts';
import { heapAt, type Lookout } from '../lookout.ts';
import { STONE_VARIANTS } from '../objects/stand-ins.ts';
import { loadVariant, stakesAlong, stakesAround, RACK, type Load } from '../objects/plots.ts';
import { shipPieces } from '../objects/home-ship.ts';
import { RandomStream } from '../../core/random.ts';
import type { WornPath } from '../paths.ts';
import {
  HEAP_FROM,
  RACKS,
  RACK_STEP,
  unitsOf,
  type GroundProbe,
  type Placement,
  type SettlementPlan,
} from '../settlement.ts';
import { doorOf, type Pad } from '../settling.ts';
import { groundOf } from '../site-ground.ts';
import { isCovered } from '../unfolding.ts';
import { frontOf, gateOf, pileOf, pilesOf, wayFrom, type Door } from './approach.ts';
import { RACKS_AT_BACK, RACKS_IN_ROW } from './panels.ts';
import { heapBox, isBeforeEye } from './lay.ts';
import {
  apart,
  awayFromBox,
  beside,
  flat,
  isOffLines,
  piecesOf,
  spotsIn,
  type Box,
  type Spot,
} from './plane.ts';
import { placesOf } from './places.ts';
import { isEndways } from './sizes.ts';
import { lotsOf, stonesOf, type Lot, type OtherWay, type Survey } from './survey.ts';

/** Days that a stone takes to appear, as in `graves.ts`. */
const APPEARING = 40;
/**
 * From one stack of panels to the next in the yard, in meters, and the aisle across its rows. A panel
 * leans on both sides of a rack, so between two rows there is a lane for whoever rolls one away.
 */
const STACKS = { across: RACK.width + 0.3, along: RACK.depth + 2.6, aisle: 1.5 };
/** Where lanterns stand, in meters: from the end of the yard, and beside the way to the shelves. */
const LANTERN = { beside: 0.4, aside: 2.6, ahead: 0.7 };
/** What lies on the racks of one row in the yard, from left to right. */
const IN_YARD: readonly Load[] = ['gables', 'openings', 'walls', 'frames', 'gables', 'walls'];
/** What lies beside a building with a roof on a frame, rack after rack. */
const BY_HOMES: readonly Load[] = ['openings', 'frames', 'gables'];
/** What has a roof on such a frame. */
const HOMELY: ReadonlySet<StructureKind> = new Set<StructureKind>(['house', 'clinic', 'school']);
/** From the cloth of a site to the racks before it, and the most that people move them for it, in meters. */
const LANE = 1.15;
const MOST_AHEAD = 0.65;
/** From the cloth of a site past its porch, and the most that people stop earlier for it, in meters. */
const PORCH_ROOM = { deep: 2.5, most: 1.5 };
/** Rocks lie at least so far from walls and from the middle of a way, in meters. */
const CLEAR = { walls: 1.5, way: 0.8 };
/** Widths of ways, in meters. Rovers need the wide ones. See `paths.ts`. */
const WIDTHS = { feet: 1.5, rovers: 2.6 };

/** Everything that stands in a surveyed town, and where people walk there. */
export function planOnSurvey(
  state: ColonyState,
  survey: Survey,
  probe: GroundProbe,
  /** What each building looks like, by the number of its plot. See `versionsOnPlots`. */
  versions: ReadonlyMap<number, number>,
  /** One for each of the dead, in the order in which they are set. */
  remembered: readonly Remembered[],
  front: number,
): SettlementPlan {
  const heightAt = (x: number, z: number): number => probe(x, z).y;
  const placements: Placement[] = [];
  const paths: WornPath[] = [];
  const put = (thing: Omit<Placement, 'y' | 'scale' | 'structure'> & Partial<Placement>): number =>
    placements.push({
      ...{ structure: null, scale: 1, y: heightAt(thing.x, thing.z) },
      ...thing,
    }) - 1;
  const lead = (placement: number, line: readonly number[], width = WIDTHS.feet): void => {
    paths.push({ placement, points: Float32Array.from(line), width });
  };
  const drawnFrom = (from: OtherWay['from']): readonly number[] =>
    survey.ways.find((way) => way.from === from)?.line ?? [];

  const { ship, shelves, yard, pad, heap } = survey;
  const ground = heightAt(ship.x, ship.z);
  for (const { kind, variant, at, heading } of shipPieces(ship.size)) {
    const [right, up, ahead] = at;
    const [x, z] = beside([ship.x, ship.z], ship.heading, right, ahead);
    const row = put({ kind, variant, x, z, y: ground + up, heading: ship.heading + heading, up });
    // People leave by the stair, and whatever is heavy by the ramp.
    if (kind === 'home-ship' && up === 0) {
      const { x: footX, z: footZ } = doorOf(placements[row]!)!;
      lead(row, [footX, footZ, ...drawnFrom('stair')]);
    }
    if (kind === 'home-ship-load') lead(row, drawnFrom('ramp'));
  }
  // Robots leveled the yard, so all stacks have their feet at one height.
  const [yardY, shelvesY] = [yard, shelves].map(({ x, z }) => heightAt(x, z)) as [number, number];
  yardStacks(yard).forEach(([x, z], i) => {
    // Some are turned around, so that windows do not all look the same way.
    const isTurned = new RandomStream(survey.key, 'yard', i).chance(0.5);
    const heading = yard.heading + (isTurned ? Math.PI : 0);
    const variant = loadVariant(IN_YARD[(i + Math.floor(i / RACKS_IN_ROW)) % IN_YARD.length]!, 0);
    const row = put({ kind: 'panels', variant, x, z, y: yardY, heading });
    if (i === 0) lead(row, drawnFrom('yard'), WIDTHS.rovers);
  });
  for (let i = 0; i < RACKS; i += 1) {
    // The first one stands nearest to the square, and the last one empties first.
    const right = (i - (RACKS - 1) / 2) * RACK_STEP;
    const [x, z] = beside([shelves.x, shelves.z], shelves.heading, right, 0);
    const at = { x, z, y: shelvesY, heading: shelves.heading };
    const row = put({ kind: 'stores-rack', variant: i, ...at });
    if (i === 0) lead(row, drawnFrom('shelves'));
  }
  // By night, somebody still fetches something. One lantern stands at the end of the yard where racks
  // are left when it empties, and one beside the way to the shelves.
  const lanterns = [
    { box: yard, right: yard.width / 2 - LANTERN.beside, ahead: 0 },
    { box: shelves, right: LANTERN.aside, ahead: shelves.depth / 2 + LANTERN.ahead },
  ];
  for (const { box, right, ahead } of lanterns) {
    const [x, z] = beside([box.x, box.z], box.heading, right, ahead);
    put({ kind: 'deck-lamp', variant: 0, x, z, heading: box.heading });
  }
  // Nobody needs a pad before the first ship comes that will leave again.
  const landed = state.log.find(({ kind }) => kind === 'ship-arrived');
  if (landed) {
    const row = put({ kind: 'landing-pad', variant: 0, ...spotOf(pad), from: landed.day });
    put({ kind: 'landing-ship', variant: 0, ...spotOf(pad) });
    lead(row, drawnFrom('pad'), WIDTHS.rovers);
  }

  const { lots } = placesOf(state, survey);
  const structures = [...state.structures].sort((a, b) => a.plot - b.plot);
  for (const structure of structures) {
    const lot = lots.get(structure.plot);
    if (!lot) continue;
    const standing = placements.length;
    const { plot } = structure;
    const units = unitsOf(structure, versions.get(plot)!, lot, heightAt);
    for (const unit of units) put({ ...unit, plot });
    const entered = enteredOf(units, lot);
    lead(standing + entered, flat(wayFrom(steppedFrom(units[entered]!), lot)));
    makeRoomFor(structure, lot, state, lots, placements, standing);
  }
  for (const { kind, plot } of state.projects) {
    const lot = lots.get(plot);
    if (!lot) continue;
    const { x, z, width, depth, heading } = lot;
    const middle = heightAt(x, z);
    const rises = stakesAlong(lot).map(({ right, ahead }) => {
      const [atX, atZ] = beside([x, z], heading, right, ahead);
      return heightAt(atX, atZ) - middle;
    });
    const variant = stakesAround({ width, depth, rises });
    const stakes = put({ kind: 'stakes', plot, variant, x, z, heading });
    const units = unitsOf({ id: null, kind }, versions.get(plot)!, lot, heightAt);
    // It goes up behind cloth. Whatever does not shows only its stakes until it is there.
    if (isCovered(kind)) for (const unit of units) put({ ...unit, plot });
    // Tunnels open in the middle of their front, so either side of the gate would do.
    const pile = pileOf(lot, units.length > 1 ? null : steppedFrom(units[0]!));
    // Somebody has to get between the racks and the scaffold of a building that fills its lot.
    const front = frontOf(lot);
    const cloth = groundOf(units, isEndways(kind)).front;
    // Whoever builds there comes the way that those who live there later will use, and stops before
    // the porch of its site. From the gate, the way leads straight ahead at first.
    const gate = gateOf(lot);
    const before = Math.min(
      PORCH_ROOM.most,
      Math.max(0, cloth + PORCH_ROOM.deep - Math.hypot(gate[0] - x, gate[1] - z)),
    );
    const from = beside(gate, front.heading, 0, before);
    lead(stakes, [...from, ...lot.way.slice(2)]);
    const needed = cloth + LANE + RACK.depth / 2;
    const [pileX, pileZ] = [pile.x - front.x, pile.z - front.z];
    const ahead = Math.sin(pile.heading) * pileX + Math.cos(pile.heading) * pileZ;
    [pile.x, pile.z] = beside(
      [pile.x, pile.z],
      pile.heading,
      0,
      Math.min(MOST_AHEAD, Math.max(0, needed - ahead)),
    );
    pileStacks(pile).forEach(([atX, atZ], i) => {
      const variant = loadVariant(
        HOMELY.has(kind) ? BY_HOMES[i % BY_HOMES.length]! : 'openings',
        0,
      );
      put({ kind: 'panels', plot, variant, x: atX, z: atZ, heading: pile.heading });
    });
  }

  const [middleX, middleZ] = heap.middle;
  const lookout: Lookout = {
    ...{ x: heap.x, z: heap.z, heading: heap.heading, y: heightAt(heap.x, heap.z) },
    middle: { x: middleX, y: heightAt(middleX, middleZ), z: middleZ },
  };
  const soil = {
    ...heapAt(lookout, heap.scale, heightAt),
    kind: 'spoil-heap',
    variant: 0,
  } as const;
  lead(put({ ...soil, from: HEAP_FROM }), drawnFrom('heap'), WIDTHS.rovers);
  const field = stonesOf(survey);
  remembered.slice(0, field.length).forEach(({ day, size }, i) => {
    const [x, z] = field[i]!;
    const luck = new RandomStream(survey.key, 'stone', i);
    const row = put({
      ...{ kind: 'stone', variant: luck.integer(0, STONE_VARIANTS - 1), x, z },
      ...{ heading: survey.stones[3 * i + 2]!, roll: luck.between(-0.05, 0.05) },
      ...{ scale: size * luck.between(0.94, 1.06), from: day + APPEARING },
    });
    if (i === 0) lead(row, drawnFrom('stones'));
  });
  // Robots took the rocks from every lot before anybody came, so none goes when people stake one out.
  const rocks: Placement[] = [];
  scatterBlocks(rocks, probe, freeOfTown(survey), survey.key);
  const isClear = freeOfLots(lotsOf(survey));
  placements.push(...rocks.filter(({ x, z, scale }) => isClear(x, z, scale)));
  const leveled = [
    leveledAt({ ...ship, width: 2 * SHIP_LEVEL, depth: 2 * SHIP_LEVEL }, heightAt),
    leveledAt(yard, heightAt),
    leveledAt(shelves, heightAt),
    // Machines turn around the yard, so its surroundings are bare as well.
    clearedAt({ ...yard, width: yard.width + YARD_TURNS, depth: yard.depth + YARD_TURNS }),
    // Whatever comes down the ramp turns there, and nobody carries it over slabs and through water.
    clearedAt({ ...spotAhead(ship, SHIP_CLEAR.ahead), ...SHIP_CLEAR }),
    // The robots marked every lot before anybody came, and filled its hollows.
    ...lotsOf(survey).map(clearedAt),
  ];
  return { placements, paths, front, lookout, leveled, gate: gateInto(yard) };
}

/** Half of the ground that robots leveled for the ship, in meters. Its legs stand 8 m out. */
const SHIP_LEVEL = 10.5;
/** Ground without slabs and puddles around it, whose middle lies ahead of the ship, in meters. */
const SHIP_CLEAR = { ahead: 9, width: 34, depth: 46 };
/** How much wider than the yard the bare ground around it is, in meters. */
const YARD_TURNS = 10;

/** Ground that is as high everywhere as in its middle. */
function leveledAt(
  { x, z, heading, width, depth }: Box,
  heightAt: (x: number, z: number) => number,
): Pad {
  const [halfWidth, halfDepth] = [width / 2, depth / 2];
  const half = 0.4 * Math.max(halfWidth, halfDepth);
  const slope = [
    (heightAt(x + half, z) - heightAt(x - half, z)) / (2 * half),
    (heightAt(x, z + half) - heightAt(x, z - half)) / (2 * half),
  ] as const;
  return { x, z, heading, halfWidth, halfDepth, slope, sunk: 0, isCleared: true };
}

/** How much farther than its stakes a lot is cleared, in meters. */
const LOT_MARGIN = 1.5;
/** Ground as high as the land around it, from which robots took the slabs and filled the hollows. */
const clearedAt = ({ x, z, heading, width, depth }: Box): Pad => ({
  ...{ x, z, heading, halfWidth: width / 2 + LOT_MARGIN, halfDepth: depth / 2 + LOT_MARGIN },
  ...{ slope: [0, 0], sunk: 0, isCleared: true },
});
const spotAhead = ({ x, z, heading }: Omit<Box, 'width' | 'depth'>, ahead: number) => {
  const [atX, atZ] = beside([x, z], heading, 0, ahead);
  return { x: atX, z: atZ, heading };
};

/** Where people come out of a building, or null where they only walk up to it. */
function steppedFrom(unit: Placement): Door | null {
  const door = doorOf(unit);
  return door?.isStep ? door : null;
}

/** Which part of a building people go into. Only one tunnel of a greenhouse opens at the gate. */
function enteredOf(units: readonly Placement[], lot: Lot): number {
  const [gateX, gateZ] = gateOf(lot);
  const away = units.map((unit) => {
    const { x, z } = steppedFrom(unit) ?? unit;
    return Math.hypot(x - gateX, z - gateZ);
  });
  return away.indexOf(Math.min(...away));
}

const spotOf = ({ x, z, heading }: { x: number; z: number; heading: number }) => ({
  x,
  z,
  heading,
});

/**
 * Where a new building takes the place of a wreck, the wreck is there until that day, as in a town
 * that finds its own places.
 */
function makeRoomFor(
  { kind, plot, builtDay }: Structure,
  lot: Lot,
  state: ColonyState,
  lots: ReadonlyMap<number, Lot>,
  placements: Placement[],
  end: number,
): void {
  const before = state.structures.filter(
    (other) => other.kind === kind && other.plot < plot && lots.get(other.plot) === lot,
  );
  const last = before.reduce<Structure | null>(
    (latest, other) => (latest && latest.plot > other.plot ? latest : other),
    null,
  );
  if (!last) return;
  for (let row = 0; row < end; row += 1)
    if (placements[row]!.structure === last.id) placements[row]!.until ??= builtDay;
}

/** The edge of the yard toward the ship, from which people come. */
function gateInto({ x, z, heading, depth }: Box): NonNullable<SettlementPlan['gate']> {
  return { spot: beside([x, z], heading, 0, -depth / 2), heading };
}

/** Places for stacks in the yard, those far from the ship first. */
export function yardStacks({ x, z, heading, width, depth }: Box): Spot[] {
  const { across, along, aisle } = STACKS;
  const rows = 1 + Math.floor((depth - RACK.depth) / along);
  return Array.from({ length: rows }, (_, row) => {
    // The aisle ends before the last row, so a rack stands there as well.
    const [columns, gap] = row === 0 ? [RACKS_AT_BACK, 0] : [RACKS_IN_ROW, aisle];
    const apart = Math.min(across, (width - RACK.width) / (columns - 1));
    const wide = (columns - 1) * apart + gap;
    const ahead = ((rows - 1) / 2 - row) * along;
    return Array.from({ length: columns }, (_, column) =>
      beside([x, z], heading, column * apart + (column >= columns / 2 ? gap : 0) - wide / 2, ahead),
    );
  }).flat();
}

/** Two stacks side by side beside the way to a site. */
export function pileStacks({ x, z, heading, width }: Box): Spot[] {
  const aside = Math.max(0, (width - RACK.width) / 2);
  return [-aside, aside].map((right) => beside([x, z], heading, right, 0));
}

type Free = (x: number, z: number, r: number) => boolean;

const dotAt = (x: number, z: number): Box => ({ x, z, heading: 0, width: 0.01, depth: 0.01 });

/** Where a rock of the land may lie. Robots and the first people have cleared the rest. */
function freeOfTown(survey: Survey): Free {
  const { ship, square, yard, shelves, streets, ways, open, pad } = survey;
  const boxes = [yard, shelves, heapBox(survey)];
  const circles = [ship, square, ...open, { ...pad, radius: 24 }];
  const pieces = [
    ...streets.flatMap(({ half, line }) => piecesOf(half, spotsIn(line))),
    ...ways.flatMap(({ line }) => piecesOf(CLEAR.way, spotsIn(line))),
  ];
  const stones = stonesOf(survey);
  return (x, z, r) => {
    const at: Spot = [x, z];
    return (
      circles.every((circle) => apart([circle.x, circle.z], at) > circle.radius + r) &&
      boxes.every((box) => awayFromBox(box, at) > r + CLEAR.walls) &&
      stones.every((stone) => apart(stone, at) > r + 2) &&
      !(r > 0.6 && isBeforeEye(survey, at)) &&
      isOffLines(pieces, dotAt(x, z), r)
    );
  };
}

/** The same for the ground of lots, with their piles and their ways. */
function freeOfLots(lots: readonly Lot[]): Free {
  const boxes = lots.flatMap((lot) => [lot, ...pilesOf(lot)]);
  const pieces = lots.flatMap(({ way }) => piecesOf(CLEAR.way, spotsIn(way)));
  return (x, z, r) =>
    boxes.every((box) => awayFromBox(box, [x, z]) > r + CLEAR.walls) &&
    isOffLines(pieces, dotAt(x, z), r);
}
