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
import { beside, curveThrough, headingTo, nearestOn, type Box, type Spot } from './plane.ts';
import type { Sized } from './sizes.ts';
import type { Circle, Row, Side } from './survey.ts';

const DRAWN_FRONT_DEGREES = 240;
/** The square is the middle of the town. All ways lead to it. */
export const SQUARE_METERS = 12;
/** The heap has this size against its shape when it is full grown, and so many stones find room. */
export const HEAP_SCALE = 1.6;
export const STONES = 300;

/** Meters from the water of the highest storm. Nobody builds closer to it than the strand. */
const FROM_WATER = { strand: 18, shore: 40, cape: 84, works: 130 };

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

export function outlineOf(land: Land): Outline {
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
  street('Ship Road', 3, at(0, 0), at(-20, -13), at(-39, -21.5), at(-57, -22.5), at(-73, -17));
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

  // By the water. The path on the strand passes below the eye and comes back past the dead.
  street(
    'Strand',
    1.6,
    ...[meets('Field Road', at(-38, -76)), at(-62, -84), at(-92, -90), at(-130, -90)],
    ...along(FROM_WATER.strand, at(-60, 45), -170).reverse(),
    ...along(FROM_WATER.strand, at(-60, 45), 350).slice(1),
  );
  // Along the shore, from the ramp of the ship and past the end of its road.
  street(
    'Shore Street',
    3,
    ...[at(-71, -34), at(-75, -23), at(-72, -9)],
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
    ...along(FROM_WATER.works, at(50, -34), 310).slice(1),
  );

  // Across, so that nobody has to walk around a long row.
  const works = (east: number, south: number): Spot => meets('Works Road', at(east, south));
  const strand = (east: number, south: number): Spot => meets('Strand', at(east, south));
  street('Boat Lane', 2.4, at(0, 0), at(0, 16), at(-5, 36), at(-12, 53), strand(-20, 74));
  street(
    'Well Lane',
    2.4,
    ...[works(68, -38), at(68, -16), at(68, 10), at(71, 34), at(75, 57), strand(78, 80)],
  );
  street(
    'School Lane',
    2.4,
    ...[works(146, -54), at(146, -30), at(147, -4), at(150, 20), at(154, 42), strand(158, 66)],
  );
  // Inland, up the slope.
  street(
    'Garden Road',
    2.4,
    ...[works(84, -42), at(92, -55), at(99, -75), at(102, -110), at(102, -160), at(98, -285)],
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
    // Homes look at the water. On the seaward side, they begin where the green ends.
    row('Shore Street', 'left', [26, 480], ['house']),
    row('Shore Street', 'right', [90, 480], ['house']),
    row('Boat Lane', 'left', [24, 50], ['house']),
    row('Well Lane', 'right', [30, 60], ['house'], 20),
    row('Pad Road', 'left', [52, 84], ['house'], 70),
    row('Hill Road', 'left', [60, 160], ['house'], 70),
    row('Hill Road', 'right', [60, 160], ['house'], 70),
    row('Upper Lane', 'left', [10, 95], ['house'], 60),
    row('Upper Lane', 'right', [10, 95], ['house'], 60),
    row('Cape Street', 'left', [24, 360], mixed, 30),
    row('Cape Street', 'right', [38, 360], mixed, 30),
    // Gardens on level ground behind the town.
    row('Pad Road', 'left', [94, 150], ['greenhouse']),
    row('Pad Road', 'right', [68, 205], ['greenhouse']),
    row('Garden Road', 'left', [38, 285], ['greenhouse']),
    row('Garden Road', 'right', [32, 285], ['greenhouse']),
    // Work inland. The wind comes from the sea and carries dust away from the homes.
    row('Pad Road', 'right', [20, 60], ['oxygen-plant']),
    row('Garden Road', 'left', [14, 42], ['workshop', 'electronics-works']),
    row('Works Road', 'left', [14, 360], halls),
    row('Works Road', 'right', [20, 360], [...halls, 'water-plant']),
    row('Hill Road', 'left', [10, 160], [...halls, 'school'], 20),
    row('Hill Road', 'right', [10, 160], [...halls, 'water-plant'], 20),
    // Water comes from the sea, beside the view and not in it.
    row('Strand', 'left', [40, 125], ['water-plant'], -100),
  ];

  return {
    ship: { ...circle(-54, -42, 15), heading: land.front },
    eye: { at: at(-160, -56), compass: 110 - turn / DEGREES },
    heap,
    yard: box(-88, -31.5, 240, 18, 11),
    // Between the hold and the square, for whoever fetches something.
    shelves: box(-15.2, -25.3, 210, 33.5, 5),
    pad: { ...circle(-16, -208, 62), heading: headingTo(at(-16, -208), at(0, -190)) },
    streets,
    rows,
    fixed: [
      // The foundry that robots wore out closes the square, at the end of the view past the ship.
      { kind: 'foundry', at: at(24.5, 17), heading: compass(287) },
      { kind: 'clinic', at: at(-26, 7.5), heading: compass(28) },
      { kind: 'school', at: at(35, -53), heading: compass(205) },
      { kind: 'greenhouse', at: at(-22, -66), heading: compass(260) },
    ],
    open: [
      // The green between ship and clinic.
      circle(-44, -8, 9),
      // The slope from the green to the strand.
      ...[circle(-86, -2, 14), circle(-72, 16, 15), circle(-58, 36, 13)],
      // The first greenhouse, as the eye sees it past the ship.
      ...[circle(-60, -68, 12), circle(-84, -62, 10)],
      // Whoever stands among the stones sees the water, and nobody lives beside them.
      ...[circle(-88, -122, 13), circle(-76, -146, 13), circle(-117, -104, 14)],
      ...[circle(-106, -136, 16), circle(-84, -168, 16)],
    ],
  };
}
