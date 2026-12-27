/**
 * Draws the survey of a town, from its world and its founding alone.
 *
 * It goes in the order in which nothing has to move again: the ship, the eye and what it sees, the
 * heap with the field of the dead, the square, the streets, the yard, the shelves, the pad, and then
 * lot after lot. The nearest free ground along a street is taken first, so the town grows outward
 * from the ship and the square.
 */

import type { StructureKind } from '../../core/colony/types.ts';
import { DEGREES } from '../../core/math.ts';
import { RandomStream } from '../../core/random.ts';
import { layStones } from '../graves.ts';
import { heightWithHeap } from '../lookout.ts';
import { loadingOf, type ShipSize } from '../objects/home-ship.ts';
import type { GroundProbe } from '../settlement.ts';
import { fromCompass, Land } from './land.ts';
import { Net } from './net.ts';
import { HEAP_SCALE, outlineOf, SQUARE_METERS, STONES, type Fixed } from './outline.ts';
import {
  apart,
  awayFromBox,
  beside,
  cornersOf,
  flat,
  gapBetween,
  headingTo,
  lineFromBox,
  placeAlong,
  spotsIn,
  toCentimeter,
  toMilliradian,
  type Box,
  type Spot,
} from './plane.ts';
import {
  isEndways,
  isLarge,
  isSized,
  reliefFor,
  ROOM,
  SIZES,
  awayFor,
  spreadOf,
  type Sized,
} from './sizes.ts';
import {
  lotsOf,
  stonesOf,
  type Circle,
  type Lot,
  type OtherWay,
  type Row,
  type Survey,
} from './survey.ts';

/** The world as a surveyor finds it. */
export interface Site {
  probe: GroundProbe;
  /** Direction in which the town looks, as an angle around y. */
  front: number;
}

/** Who comes to live there. */
export interface Arrival {
  /** Says where luck is asked for small differences. Another key gives another sheet. */
  key: string;
  crew: number;
  ship: ShipSize;
}

/** A scaffold needs so much beyond the walls, in meters. See `objects/frame.ts`. */
export const SCAFFOLD_METERS = 0.55;
/** A way keeps so far from all walls: a scaffold, and room for a shoulder beside it. */
export const WAY_FROM_WALLS = 1.65;
/** From a street to the walls along it, in meters. Panels and crates lie there while people build. */
const FRONT_YARD = { least: 3.4, most: 4.8 };
/** From one building to the next along a street. No two gaps are the same. */
const GAP = { least: 2.3, most: 5 };
/**
 * A lot behind the others is at most so far from its street, in meters. Where all ground is taken,
 * people accept a longer way of their own.
 */
const BACK_WAY = 70;
const LONG_WAY = 220;
/** Places behind the rows are tried on a grid like this, in meters. */
const GRID = { reach: 330, step: 3 };
/** Panels and crates at a site. */
const PILE = { width: 4.6, depth: 1.8, ahead: 1.85, fromCorner: 0.3, fromWay: 1 };
/** From a gate, people walk straight ahead for so many meters, until they are past the pile. */
const PORCH = 2.1;
/** Free ground around each stone of the dead. See `FREE` in `graves.ts`. */
const STILL = 7;
/** The heap covers so much around its edge when it is full grown. See the shape in `lookout.ts`. */
const HEAP = { width: 140, ahead: 72, behind: 178 };
/** Nobody builds nearer to the water of the highest storm than the strand. */
const LEAST_FROM_WATER = 19;
/** The quiet window. See `docs/working/founding-picture.md`. */
const EYE = { up: 13, down: 2, lens: 34, aspect: 640 / 360, free: 60, around: 30 };

/** Draws the ground plan and the first sheet of lots, with room for 40 years. */
export function laySurvey(site: Site, { key, crew, ship }: Arrival): Survey {
  const land = new Land(site.probe, site.front);
  const outline = outlineOf(land);
  const [eyeX, eyeZ] = roundedSpot(outline.eye.at);
  const [heapX, heapZ] = roundedSpot(outline.heap.at);
  const drawn: Omit<Survey, 'stones' | 'ways' | 'sheets'> = {
    format: 1,
    key,
    ship: { size: ship, ...rounded(outline.ship) },
    eye: {
      x: eyeX,
      z: eyeZ,
      up: EYE.up,
      heading: toCentimeter(((outline.eye.compass % 360) + 360) % 360),
      down: EYE.down,
      lens: EYE.lens,
    },
    heap: {
      x: heapX,
      z: heapZ,
      heading: toMilliradian(outline.heap.heading),
      scale: HEAP_SCALE,
      middle: roundedSpot(outline.heap.middle),
    },
    square: { x: 0, z: 0, radius: SQUARE_METERS },
    streets: outline.streets.map(({ name, half, line }) => ({ name, half, line: flat(line) })),
    yard: rounded(outline.yard),
    shelves: rounded(outline.shelves),
    pad: rounded(outline.pad),
    open: outline.open.map(({ x, z, radius }) => {
      const [atX, atZ] = roundedSpot([x, z]);
      return { x: atX, z: atZ, radius };
    }),
    rows: outline.rows,
  };
  const stones = fieldOf(drawn, land);
  const survey: Survey = { ...drawn, stones, ways: waysOf({ ...drawn, stones }), sheets: [] };
  // A larger crew needs more of everything. A smaller one has the same room, and children.
  const wanted = Object.fromEntries(
    Object.entries(ROOM).map(([kind, lots]) => [kind, Math.ceil(lots * Math.max(1, crew / 80))]),
  );
  return new Surveyor(survey, site, land).add(wanted, outline.fixed);
}

/**
 * Appends a sheet with lots for so many more buildings of each kind. All that was drawn before stays
 * as it is, and no new lot stands on an old way. A kind for which no ground is left gets none.
 */
export const addLots = (
  survey: Survey,
  site: Site,
  wanted: Partial<Record<Sized, number>>,
): Survey => new Surveyor(survey, site).add(wanted);

/** The ground that the heap of soil takes in the end, with what rolls and washes down from it. */
export function heapBox({ heap }: Pick<Survey, 'heap'>): Box {
  const [x, z] = beside([heap.x, heap.z], heap.heading, 0, (HEAP.ahead - HEAP.behind) / 2);
  return { x, z, heading: heap.heading, width: HEAP.width, depth: HEAP.ahead + HEAP.behind };
}

/** How high the soil lies at a place when the heap is full grown, in meters. */
export function soilAt({ heap }: Pick<Survey, 'heap'>, [x, z]: Spot): number {
  const [middleX, middleZ] = heap.middle;
  const lookout = { ...heap, y: 0, middle: { x: middleX, y: 0, z: middleZ } };
  return heightWithHeap(lookout, heap.scale, x, z, () => 0);
}

/**
 * Where the eye of the quiet window sees a place: how far it is, and by how many radians it lies to
 * the right of the middle of the picture.
 */
export function seenByEye(
  { eye }: Pick<Survey, 'eye'>,
  spot: Spot,
): { away: number; aside: number; isInPicture: boolean } {
  const turn = fromCompass(eye.heading) - headingTo([eye.x, eye.z], spot);
  const aside = Math.atan2(Math.sin(turn), Math.cos(turn));
  const half = Math.atan(Math.tan((eye.lens / 2) * DEGREES) * EYE.aspect);
  return { away: apart([eye.x, eye.z], spot), aside, isInPicture: Math.abs(aside) < half };
}

/** Whether a place lies so close before the eye that a wall there would fill the picture. */
export function isBeforeEye(survey: Pick<Survey, 'eye'>, spot: Spot): boolean {
  const { away, isInPicture } = seenByEye(survey, spot);
  return away < EYE.around || (away < EYE.free && isInPicture);
}

/** Which way the doors of a kind look when it stands with this heading. */
const doorsOf = (kind: StructureKind, heading: number): number =>
  isEndways(kind) ? heading + Math.PI / 2 : heading;

/** A place in front of the middle of one side of a box, so far from it that a way may begin there. */
const beforeSide = ({ x, z, heading, depth }: Box): Spot =>
  // Two centimeters more, because places are rounded to one.
  beside([x, z], heading, 0, depth / 2 + WAY_FROM_WALLS + 0.02);

/** Where the way to a building begins: in front of the side with its doors. */
export const gateOf = ({ kind, ...box }: Box & { kind: StructureKind }): Spot =>
  beforeSide(
    isEndways(kind)
      ? { ...box, heading: doorsOf(kind, box.heading), width: box.depth, depth: box.width }
      : box,
  );

const roundedSpot = ([x, z]: Spot): Spot => [toCentimeter(x), toCentimeter(z)];
const rounded = <T extends { x: number; z: number; heading: number }>(one: T): T => ({
  ...one,
  x: toCentimeter(one.x),
  z: toCentimeter(one.z),
  heading: toMilliradian(one.heading),
});

/** Lays the stones of the dead between the heap and the town, where the heap does not hide them. */
function fieldOf(
  { key, ship, heap, yard, pad, streets, square }: Omit<Survey, 'stones' | 'ways' | 'sheets'>,
  land: Land,
): number[] {
  const lines = streets.map(({ half, line }) => ({ half, line: spotsIn(line) }));
  const isOpen = (x: number, z: number, radius: number): boolean => {
    const at: Spot = [x, z];
    const dot: Box = { x, z, heading: 0, width: 0.1, depth: 0.1 };
    return (
      land.back(at) > LEAST_FROM_WATER + radius &&
      apart(at, [pad.x, pad.z]) > pad.radius &&
      apart(at, [ship.x, ship.z]) > ship.radius + 2 * radius &&
      apart(at, [square.x, square.z]) > square.radius + 2 * radius &&
      awayFromBox(yard, at) > radius &&
      // Nearer to a street than to a door. Whoever comes from there sees them.
      lines.every(
        ({ half, line }) => lineFromBox(line, dot, half + radius) > half + Math.max(2, radius - 2),
      ) &&
      land.isFirm(dot, 2)
    );
  };
  const [middleX, middleZ] = heap.middle;
  return layStones(
    Array.from({ length: STONES }, () => ({ day: 0, size: 1 })),
    { ...heap, y: 0, middle: { x: middleX, y: 0, z: middleZ } },
    heap.scale,
    isOpen,
    () => 0,
    key,
    STONES,
  ).flatMap(({ x, z, heading }) => [toCentimeter(x), toCentimeter(z), toMilliradian(heading)]);
}

/** The ways that lead to the square from everything that is no building. */
function waysOf({
  ship,
  yard,
  shelves,
  heap,
  pad,
  stones,
  streets,
}: Omit<Survey, 'ways' | 'sheets'>): OtherWay[] {
  const net = new Net(streets);
  const from = (name: OtherWay['from'], spot: Spot): OtherWay => ({
    from: name,
    line: flat(net.between([spot], [[0, 0]])),
  });
  const aboard = (right: number, ahead: number): Spot =>
    beside([ship.x, ship.z], ship.heading, right, ahead);
  const [rampX, , rampZ] = loadingOf(ship.size).to;
  const ways = [
    from('stair', aboard(STAIR.x, STAIR.z)),
    from('ramp', aboard(rampX, rampZ + 0.8)),
    from('yard', beforeSide({ ...yard, heading: yard.heading + Math.PI })),
    from('shelves', beforeSide(shelves)),
    // Rovers climb the heap from behind.
    from('heap', beside([heap.x, heap.z], heap.heading, 0, 20 - HEAP.behind)),
    from('pad', beside([pad.x, pad.z], pad.heading, 0, 18)),
  ];
  const [stoneX, stoneZ] = stones;
  if (stoneX !== undefined && stoneZ !== undefined) ways.push(from('stones', [stoneX, stoneZ]));
  return ways;
}
/** Two steps in front of the stair of the ship for 80 people. */
const STAIR = { x: 2.55, z: 9.6 };

/** Free ground for one building, and how far it is for those who build. */
interface Found {
  box: Box;
  gate: Spot;
  street: string;
  cost: number;
}

/** A place behind the rows, and where its way would come onto a street. */
interface Behind {
  spot: Spot;
  street: string;
  at: Spot;
  away: number;
}
/** From the middle of any building to its walls, and on to the next one. No building is smaller. */
const BEHIND_LEAST = 3.4 + GAP.least;

/** Looks for ground for one building after the other. */
class Surveyor {
  private readonly survey: Survey;
  private readonly land: Land;
  private readonly net: Net;
  private readonly streets: ReadonlyMap<string, { half: number; line: readonly Spot[] }>;
  /** Streets with buildings along them. Nobody builds beside the others. */
  private readonly settled: ReadonlySet<string>;
  private readonly stones: readonly Spot[];
  /** Places close before the eye. */
  private readonly sight: readonly Spot[];
  private readonly taken: { lot: Lot; way: readonly Spot[] }[];
  /** For a kind in a row, up to where all of it is taken. */
  private readonly passed = new Map<string, number>();

  constructor(survey: Survey, { probe, front }: Site, land = new Land(probe, front)) {
    this.survey = survey;
    this.land = land;
    this.net = new Net(survey.streets);
    this.streets = new Map(
      survey.streets.map(({ name, half, line }) => [name, { half, line: spotsIn(line) }]),
    );
    this.stones = stonesOf(survey);
    this.settled = new Set(survey.rows.map(({ street }) => street));
    const { x, z } = survey.eye;
    this.sight = Array.from({ length: EYE.free / 4 }, (_, i) => 4 * (i + 1)).flatMap((away) =>
      Array.from({ length: Math.ceil((Math.PI * away) / 2) }, (_, i) =>
        beside([x, z], (4 * i) / away, 0, away),
      ).filter((spot) => isBeforeEye(survey, spot)),
    );
    this.taken = lotsOf(survey).map((lot) => ({ lot, way: spotsIn(lot.way) }));
  }

  /** Appends one sheet. Some lots may be chosen already. */
  add(wanted: Partial<Record<Sized, number>>, fixed: readonly Fixed[] = []): Survey {
    const before = this.taken.length;
    for (const { kind, at, heading } of fixed) {
      const [width, depth] = SIZES[kind];
      const box = rounded({ x: at[0], z: at[1], heading, width, depth });
      this.take(kind, box, gateOf({ ...box, kind }));
    }
    // Kinds take turns, as they will when people build, so none is left with the far end of town.
    const turns = Object.entries(wanted).flatMap(([kind, lots]) => {
      if (!isSized(kind as StructureKind)) return [];
      const left = lots - fixed.filter((one) => one.kind === kind).length;
      return Array.from({ length: Math.max(0, left) }, (_, i) => ({
        kind: kind as Sized,
        turn: ((i + 0.5) / left) * (isLarge(kind as Sized) ? 0.5 : 1),
      }));
    });
    turns.sort((a, b) => a.turn - b.turn);
    const late: Sized[] = [];
    for (const { kind } of turns) {
      const found = this.inRows(kind);
      if (found) this.take(kind, found.box, found.gate, found.street);
      else late.push(kind);
    }
    // Whatever found no ground once will not find any later.
    const without = new Set<Sized>();
    for (const kind of late) {
      if (without.has(kind)) continue;
      const found =
        this.behindRows(kind, BACK_WAY, spreadOf(kind)) ??
        this.behindRows(kind, BACK_WAY, 0) ??
        this.behindRows(kind, LONG_WAY, 0);
      if (found) this.take(kind, found.box, found.gate, found.street);
      else without.add(kind);
    }
    const sheet = this.taken.slice(before).map(({ lot }) => lot);
    return { ...this.survey, sheets: [...this.survey.sheets, sheet] };
  }

  private take(kind: Sized, box: Box, gate: Spot, street?: string): void {
    const number = this.taken.filter(({ lot }) => lot.kind === kind).length + 1;
    const past = beside(gate, doorsOf(kind, box.heading), 0, PORCH);
    const way = flat(this.net.between([past, street], [[0, 0]], [gate]));
    this.taken.push({
      lot: { kind, number, ...box, pile: this.pileOf(kind, box), way },
      way: spotsIn(way),
    });
  }

  /** Beside the way to the gate, on one side or on the other. */
  private pileOf(kind: Sized, box: Box): Box {
    const heading = doorsOf(kind, box.heading);
    const [across, out] = isEndways(kind) ? [box.depth, box.width] : [box.width, box.depth];
    const side = this.luck('pile', box).chance(0.5) ? 1 : -1;
    const width = Math.min(PILE.width, across / 2 - PILE.fromCorner - PILE.fromWay);
    const aside = side * (across / 2 - PILE.fromCorner - width / 2);
    const [x, z] = beside([box.x, box.z], heading, aside, out / 2 + PILE.ahead);
    return rounded({ x, z, heading, width: toCentimeter(width), depth: PILE.depth });
  }

  private luck(purpose: string, { x, z }: Box): RandomStream {
    return new RandomStream(this.survey.key, 'survey', purpose, Math.round(x), Math.round(z));
  }

  /** People first build near the square, and near the ship, from which they carry everything. */
  private costOf(gate: Spot): number {
    const { ship, square } = this.survey;
    return apart(gate, [square.x, square.z]) + 0.6 * apart(gate, [ship.x, ship.z]);
  }

  /** The nearest free ground in the rows along the streets. */
  private inRows(kind: Sized): Found | null {
    let best: Found | null = null;
    this.survey.rows.forEach((row, i) => {
      if (!row.kinds.includes(kind)) return;
      const id = `${i} ${kind}`;
      for (let along = this.passed.get(id) ?? row.from; along <= row.to; along += 1) {
        const box = this.boxAt(row, along, kind);
        if (!box) return;
        this.passed.set(id, along);
        const gap = this.luck('gap', box).between(GAP.least, GAP.most);
        if (!this.isFree(kind, box, gap)) continue;
        const gate = gateOf({ ...box, kind });
        const cost = this.costOf(gate) + row.after;
        if (!best || cost < best.cost) best = { box, gate, street: row.street, cost };
        return;
      }
    });
    return best;
  }

  /** A building that looks at its street, or null where the street has ended. */
  private boxAt({ street, side }: Row, along: number, kind: Sized): Box | null {
    const { line, half } = this.streets.get(street)!;
    const [before, { at }, after] = [-7, 0, 7].map((more) =>
      placeAlong(line, Math.max(0, along + more)),
    ) as [
      ReturnType<typeof placeAlong>,
      ReturnType<typeof placeAlong>,
      ReturnType<typeof placeAlong>,
    ];
    if (apart(at, line.at(-1)!) < 1) return null;
    const toStreet =
      headingTo(before.at, after.at) + (side === 'left' ? -Math.PI / 2 : Math.PI / 2);
    const luck = new RandomStream(this.survey.key, 'survey', 'lot', street, side, along);
    const [width, depth] = SIZES[kind];
    const yard = luck.between(FRONT_YARD.least, FRONT_YARD.most);
    const inward = half + yard + (isEndways(kind) ? width : depth) / 2;
    const [x, z] = beside(at, toStreet, 0, -inward);
    const looks = toStreet + luck.between(-0.05, 0.05);
    return rounded({
      ...{ x, z, width, depth },
      heading: isEndways(kind) ? looks - Math.PI / 2 : looks,
    });
  }

  /** The nearest free ground behind the rows, with a way of its own to the nearest street. */
  private behindRows(kind: Sized, most: number, spread: number): Found | null {
    const [width, depth] = SIZES[kind];
    const least = Math.min(width, depth) / 2 + GAP.least;
    this.back = (this.back ?? this.groundBehind()).filter(
      ({ spot }) => !this.taken.some(({ lot }) => awayFromBox(lot, spot) < BEHIND_LEAST),
    );
    const { yard, shelves } = this.survey;
    const square: Spot = [this.survey.square.x, this.survey.square.z];
    const walls: Box[] = [...this.taken.map(({ lot }) => lot), yard, shelves, heapBox(this.survey)];
    const stones = this.stones.map(([x, z]) => ({ x, z, heading: 0, width: 1, depth: 1 }));
    for (const { spot, at, street, away } of this.back) {
      if (away < least || away > most || apart(spot, square) < awayFor(kind)) continue;
      const looks = headingTo(spot, at);
      const heading = isEndways(kind) ? looks - Math.PI / 2 : looks;
      const box = rounded({ x: spot[0], z: spot[1], heading, width, depth });
      if (!this.isFree(kind, box, GAP.least + 0.3, spread)) continue;
      const gate = gateOf({ ...box, kind });
      const path = [gate, this.net.nearest(gate, new Set([street])).at];
      if (walls.some((other) => lineFromBox(path, other, 2.5) < 2.2)) continue;
      if (stones.some((stone) => lineFromBox(path, stone, 2) < 1.5)) continue;
      return { box, gate, street, cost: this.costOf(gate) };
    }
    return null;
  }

  /** Free places behind the rows with the nearest street of each, the nearest to the town first. */
  private back: readonly Behind[] | null = null;
  private groundBehind(): Behind[] {
    const { reach, step } = GRID;
    const lines = Array.from({ length: (2 * reach) / step + 1 }, (_, i) => i * step - reach);
    return lines
      .flatMap((x) => lines.map((z): Spot => [x, z]))
      .filter((spot) => this.land.back(spot) > LEAST_FROM_WATER + BEHIND_LEAST)
      .map((spot) => ({ spot, ...this.net.nearest(spot, this.settled) }))
      .filter(({ away }) => away < LONG_WAY)
      .sort((a, b) => this.costOf(a.spot) - this.costOf(b.spot));
  }

  /** Whether a building can stand there: with room to its neighbors, off all ways, on firm ground. */
  private isFree(kind: Sized, box: Box, gap: number, spread = spreadOf(kind)): boolean {
    const at: Spot = [box.x, box.z];
    const reach = Math.hypot(box.width, box.depth) / 2;
    return (
      this.taken.every(({ lot }) => {
        const away = apart([lot.x, lot.z], at);
        if (lot.kind === kind && away < spread) return false;
        const both = reach + Math.hypot(lot.width, lot.depth) / 2;
        return away > both + gap || gapBetween(box, lot) > gap;
      }) &&
      this.isOpen(box, reach) &&
      cornersOf(box).every((corner) => this.land.back(corner) > LEAST_FROM_WATER) &&
      // The way to an older lot leads where it always did.
      this.taken.every(({ way }) => lineFromBox(way, box, 2.5) > 2.2) &&
      this.land.isFirm(box, reliefFor(kind))
    );
  }

  /** Whether nothing else was drawn there before the lots. */
  private isOpen(box: Box, reach: number): boolean {
    const { ship, square, pad, open, yard, shelves } = this.survey;
    const at: Spot = [box.x, box.z];
    const isOff = ({ x, z, radius }: Circle): boolean =>
      apart([x, z], at) > radius + reach + 1.5 || awayFromBox(box, [x, z]) > radius + 1.5;
    return (
      [ship, square, pad, ...open].every(isOff) &&
      gapBetween(box, heapBox(this.survey)) > 3 &&
      gapBetween(box, yard) > 5 &&
      gapBetween(box, shelves) > 5 &&
      !this.sight.some((spot) => awayFromBox(box, spot) < 1) &&
      [...this.streets.values()].every(
        ({ half, line }) => lineFromBox(line, box, half + 2) > half + 1.4,
      ) &&
      this.stones.every(
        (stone) => apart(stone, at) > reach + STILL || awayFromBox(box, stone) > STILL,
      )
    );
  }
}
