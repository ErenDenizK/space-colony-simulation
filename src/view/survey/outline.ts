/**
 * The idea of a town that people build themselves: a ship by the water, an open green beside it, and
 * streets that follow the shore.
 *
 * What gives a place its character is drawn by hand, as a planner would do it: the ship, the eye, the
 * heap with the field of the dead, the square, the yard, and where each street begins. What depends
 * on the land is worked out on it: streets along the water keep an even distance from it, so they
 * bend where the shore bends.
 *
 * It was drawn for a town that looks toward 240 degrees with the sea in front of it, that of the
 * trial. Where a town looks elsewhere, the whole drawing turns with it.
 */

import { DEGREES } from '../../core/math.ts';
import { fromCompass, type Land } from './land.ts';
import { apart, beside, curveThrough, headingTo, nearestOn, type Box, type Spot } from './plane.ts';
import type { ShipSize } from '../objects/home-ship.ts';
import type { Sized } from './sizes.ts';
import type { Circle, Row, Side } from './survey.ts';

/** The number of the corner of a line that is nearest to a place. */
const nearestOf = (line: readonly Spot[], to: Spot): number =>
  line.reduce((best, one, i) => (apart(one, to) < apart(line[best]!, to) ? i : best), 0);

const DRAWN_FRONT_DEGREES = 240;
/** The square is the middle of the town. All ways lead to it. */
export const SQUARE_METERS = 12;
/** The heap has this size against its shape when it is full grown, and so many stones find room. */
export const HEAP_SCALE = 1.6;
export const STONES = 300;

/** Meters from the water of the highest storm. Nobody builds closer to it than the strand. */
const FROM_WATER = { strand: 18, shore: 42, cape: 87, works: 133 };

/**
 * The ground that a ship needs around its middle, and two steps in front of its stair, to the right
 * of its middle and ahead of it, in meters. A test compares both with the objects. The largest ship
 * is wider than the ground between Ship Road and the way to the dead.
 */
export const SHIP_GROUND = {
  12: { radius: 13, stair: [0.3, 9.75] },
  36: { radius: 16, stair: [4.6, 11.95] },
  80: { radius: 15, stair: [2.55, 9.6] },
} as const satisfies Partial<Record<ShipSize, { radius: number; stair: Spot }>>;
export type SurveyedShip = keyof typeof SHIP_GROUND;

/** A building whose lot is chosen by hand. */
export interface Fixed {
  kind: Sized;
  at: Spot;
  heading: number;
}

export interface Outline {
  ship: Circle & { heading: number };
  eye: { at: Spot; compass: number };
  /** The edge of the heap, and what people look at from there. */
  heap: { at: Spot; heading: number; middle: Spot };
  yard: Box;
  shelves: Box;
  pad: Circle & { heading: number };
  streets: readonly { name: string; half: number; line: readonly Spot[] }[];
  rows: readonly Row[];
  fixed: readonly Fixed[];
  open: readonly Circle[];
}

export function outlineOf(land: Land, ship: SurveyedShip): Outline {
  const turn = land.front - fromCompass(DRAWN_FRONT_DEGREES);
  /** A place of the drawing, east and south of the middle of the square, on this land. */
  const at = (east: number, south: number): Spot =>
    turn === 0 ? [east, south] : beside([0, 0], turn, east, south);
  const compass = (degrees: number): number => fromCompass(degrees) + turn;
  const circle = (east: number, south: number, radius: number): Circle => {
    const [x, z] = at(east, south);
    return { x, z, radius };
  };
  const box = (east: number, south: number, looks: number, width: number, depth: number): Box => {
    const [x, z] = at(east, south);
    return { x, z, heading: compass(looks), width, depth };
  };

  // Somebody up there sees the ship, the town with the sea around it, and a giant on the left, if
  // one stands in the sky of a world like that of the trial.
  const heap = { at: at(-178, -204), heading: compass(125), middle: at(98, -33) };
  const byHeap = (left: number, ahead: number): Spot =>
    beside(heap.at, heap.heading, left * HEAP_SCALE, ahead * HEAP_SCALE);

  const streets: { name: string; half: number; line: Spot[] }[] = [];
  const street = (name: string, half: number, ...places: Spot[]): void => {
    streets.push({ name, half, line: curveThrough(places, 5) });
  };
  /** Corners every 18 meters along the shore. A street does not follow every cove. */
  const along = (level: number, from: Spot, meters: number): Spot[] =>
    land.alongShore(level, from, meters).filter((_, i) => i % 3 === 0);

  /** Where a lane meets a street, near a place. So it does, whichever way the land bends it. */
  const meets = (name: string, near: Spot): Spot => {
    const met = streets.find((one) => one.name === name);
    if (!met) throw new Error(`${name} has not been drawn yet.`);
    return nearestOn(met.line, near).at;
  };

  // From the square to the ship, to the dead and the heap, and to the pad.
  street('Ship Road', 3, at(0, 0), at(-20, -13), at(-39, -21.5), at(-57, -22.5), at(-70.5, -18));
  street(
    'Field Road',
    2.4,
    ...[meets('Ship Road', at(-26, -16)), at(-34, -30), at(-37, -48), at(-39, -70), at(-37, -95)],
    ...[at(-37, -122), at(-49, -145)],
    // Between the heap and the pad. Rovers climb the heap from behind.
    ...[at(-66, -166), at(-77, -192), at(-90, -222)],
    ...[byHeap(51, -30), byHeap(37, -62), byHeap(20, -90), byHeap(1, -104)],
  );
  street('Pad Road', 3, at(0, 0), at(5, -20), at(11, -50), at(14, -90), at(13, -130), at(0, -190));

  // By the water. The path on the strand passes below the eye and comes back past the dead. Farther
  // east, the first row of houses stands along it.
  const water = along(FROM_WATER.strand, at(-60, 45), 372);
  const boats = nearestOf(water, at(-20, 76));
  street(
    'Strand',
    1.6,
    ...[meets('Field Road', at(-38, -76)), at(-62, -84), at(-92, -90), at(-130, -90)],
    ...along(FROM_WATER.strand, at(-60, 45), -170).reverse(),
    ...water.slice(1, boats + 1),
  );
  street('Sea Walk', 2.2, ...water.slice(boats));
  // Along the shore, from the ramp of the ship and past the end of its road.
  street(
    'Shore Street',
    3,
    ...[at(-70, -34), at(-71.5, -23), at(-70, -9)],
    ...along(FROM_WATER.shore, at(-62, 8), 455),
  );
  street(
    'Cape Street',
    3,
    ...[at(0, 0), at(14, -4), at(28, -2), at(42, 6)],
    ...along(FROM_WATER.cape, at(30, 14), 325).slice(2),
  );
  street(
    'Works Road',
    3,
    ...[at(0, 0), at(16, -16), at(32, -30)],
    ...along(FROM_WATER.works, at(50, -34), 370).slice(1),
  );

  // Across, so that nobody has to walk around a long row.
  const lane = (name: string, ...places: readonly (readonly [string, number, number])[]): void =>
    street(name, 2.4, ...places.map(([met, east, south]) => meets(met, at(east, south))));
  const works = (east: number, south: number): Spot => meets('Works Road', at(east, south));
  const walk = (east: number, south: number): Spot => meets('Sea Walk', at(east, south));
  street('Boat Lane', 2.4, at(0, 0), at(0, 16), at(-5, 36), at(-12, 53), walk(-20, 74));
  street(
    'Well Lane',
    2.4,
    ...[works(68, -41), at(68, -18), at(68, 8), at(71, 32), at(75, 56), walk(78, 80)],
  );
  street(
    'School Lane',
    2.4,
    ...[works(146, -57), at(146, -32), at(147, -6), at(150, 18), at(154, 41), walk(158, 66)],
  );
  const across = ['Works Road', 'Cape Street', 'Shore Street', 'Sea Walk'] as const;
  const crossing = (name: string, ...east: readonly [number, number, number, number]): void =>
    lane(name, ...across.map((met, i) => [met, east[i]!, [-52, 0, 44, 68][i]!] as const));
  crossing('Third Lane', 226, 229, 234, 239);
  // Inland, up the slope.
  street(
    'Garden Road',
    2.4,
    ...[works(84, -42), at(92, -55), at(99, -75), at(102, -110), at(102, -160), at(97, -312)],
  );
  street('Hill Road', 2.4, works(172, -58), at(172, -80), at(173, -120), at(170, -185));
  // Along the foot of the hill, for whoever comes later.
  street('Upper Lane', 2.4, works(216, -51), at(217, -78), at(216, -110), at(211, -160));

  const row = (
    name: string,
    side: Side,
    [from, to]: readonly [number, number],
    kinds: readonly Sized[],
    after = 0,
  ): Row => ({ street: name, side, from, to, kinds, after });
  const mixed = ['house', 'oxygen-plant', 'heat-well', 'clinic'] as const;
  const halls = ['workshop', 'foundry', 'electronics-works', 'oxygen-plant', 'heat-well'] as const;
  const rows = [
    // Homes look at the water: those by the sea, and those behind them across a street. A water
    // plant stands between them now and then, but nowhere else before anybody's window.
    row('Shore Street', 'left', [26, 480], ['house']),
    row('Sea Walk', 'left', [12, 330], ['house']),
    row('Sea Walk', 'left', [60, 330], ['water-plant'], -40),
    row('Boat Lane', 'left', [24, 50], ['house']),
    row('Cape Street', 'left', [24, 360], mixed, 30),
    // These would look at the backs of others, so here is work before homes.
    row('Cape Street', 'right', [38, 360], [...halls, 'clinic']),
    row('Cape Street', 'right', [38, 360], ['house'], 90),
    row('Pad Road', 'left', [52, 84], ['house'], 70),
    row('Hill Road', 'left', [60, 160], ['house'], 70),
    row('Hill Road', 'right', [60, 160], ['house'], 70),
    row('Upper Lane', 'left', [10, 95], ['house'], 60),
    row('Upper Lane', 'right', [10, 95], ['house'], 60),
    // Gardens on level ground behind the town.
    row('Pad Road', 'left', [94, 150], ['greenhouse']),
    row('Pad Road', 'right', [68, 205], ['greenhouse']),
    row('Garden Road', 'left', [38, 310], ['greenhouse']),
    row('Garden Road', 'left', [120, 310], ['school']),
    row('Garden Road', 'right', [32, 310], ['greenhouse']),
    // Work inland. The wind comes from the sea and carries dust away from the homes.
    row('Pad Road', 'right', [20, 60], ['oxygen-plant']),
    row('Garden Road', 'left', [14, 42], ['workshop', 'electronics-works']),
    row('Pad Road', 'right', [120, 205], ['workshop'], 60),
    row('Works Road', 'left', [14, 420], [...halls, 'school']),
    row('Works Road', 'right', [20, 420], [...halls, 'water-plant']),
    row('Hill Road', 'left', [10, 160], [...halls, 'school'], 20),
    row('Hill Road', 'right', [10, 160], [...halls, 'water-plant'], 20),
  ];

  return {
    ship: { ...circle(-54, -42, SHIP_GROUND[ship].radius), heading: land.front },
    eye: { at: at(-160, -56), compass: 112 - turn / DEGREES },
    heap,
    // Before the ramp, where the window sees who carries panels there. It leaves the ship alone.
    yard: box(-85.5, -24.5, 240, 18, 11),
    // Along the road from the hold to the square, for whoever fetches something. The window looks
    // along the row, so it stands neither behind the ship nor before a house.
    shelves: box(-29.8, -9.1, 24, 33.5, 5),
    pad: { ...circle(-16, -208, 62), heading: headingTo(at(-16, -208), at(0, -190)) },
    streets,
    rows,
    fixed: [
      // The foundry that robots wore out closes the square, at the end of the view past the ship.
      { kind: 'foundry', at: at(24.5, 17), heading: compass(287) },
      // The first three sites stand side by side around the green and look at it, at the water, and at
      // the window. The third house closes the square behind them.
      { kind: 'house', at: at(-53.5, -5), heading: compass(233) },
      { kind: 'clinic', at: at(-38.4, 13.2), heading: compass(231) },
      { kind: 'house', at: at(-23.2, 31.4), heading: compass(226) },
      { kind: 'house', at: at(-17, 14.7), heading: compass(53) },
      // The plant that robots left stands right behind the ship, where nobody sees that something
      // looks out beside the hull. The first one that people build is not hidden like that.
      { kind: 'oxygen-plant', at: at(81, -27.5), heading: compass(350) },
      { kind: 'oxygen-plant', at: at(43.4, 20.2), heading: compass(13) },
      { kind: 'school', at: at(35.7, -54.6), heading: compass(205) },
      // The first green stands among the houses, where its light shows by night. The second one is on
      // the other side of the ship.
      { kind: 'greenhouse', at: at(20.5, 42.6), heading: compass(184) },
      { kind: 'greenhouse', at: at(-20, -75.5), heading: compass(266) },
      // Water comes from the sea, at the end of the lane of the boats and beside the view.
      { kind: 'water-plant', at: at(-38, 54.4), heading: compass(48) },
    ],
    open: [
      // The slope from the green to the strand.
      ...[circle(-86, -2, 14), circle(-72, 16, 15), circle(-58, 36, 13)],
      // The first greenhouse, as the eye sees it past the ship.
      ...[circle(-60, -68, 12), circle(-84, -62, 10), circle(-104, -72, 18)],
      // Whoever stands among the stones sees the water, and nobody lives beside them.
      ...[circle(-88, -122, 13), circle(-76, -146, 13), circle(-117, -104, 14)],
      ...[circle(-106, -136, 16), circle(-84, -168, 16)],
    ],
  };
}
