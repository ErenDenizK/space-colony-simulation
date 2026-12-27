/**
 * The plan of a town that people build themselves, drawn once before anybody lands.
 *
 * It is plain data: where the ship stands, which ground stays open, where streets lead, and a lot
 * for each building that may ever come. The rules of the colony only say which kind comes next, and
 * the plan says where (`places.ts`). `lay.ts` draws it, and nobody changes it afterward. When a kind
 * runs out of lots, `addLots` appends a sheet, and all that was drawn before stays as it is.
 *
 * Heights are not in it. They follow from the ground.
 */

import type { ShipSize } from '../objects/home-ship.ts';
import type { StructureKind } from '../../core/colony/types.ts';
import type { Box, Spot } from './plane.ts';

/** A strip of ground on which nobody ever builds. */
export interface Street {
  name: string;
  /** Half of its width, in meters. */
  half: number;
  /** x and z of its corners, one after the other. */
  line: readonly number[];
}

/** Which side of a street, as seen by somebody who walks along it from its beginning. */
export type Side = 'left' | 'right';

/** One side of a street on which buildings of some kinds stand side by side. */
export interface Row {
  street: string;
  side: Side;
  /** Where the first one stands, and where the last one may. In meters from the street's beginning. */
  from: number;
  to: number;
  kinds: readonly StructureKind[];
  /** People take the nearest free place. So many meters farther away the row begins for them. */
  after: number;
}

/** The ground of one building, with room for the largest version of it. */
export interface Lot extends Box {
  kind: StructureKind;
  /** The first lot of its kind is 1. */
  number: number;
  /** Where whoever builds there puts down panels and crates. It lies beside the way to the gate. */
  pile: Box;
  /** x and z from the gate in front of its walls to the middle of the square, by the streets. */
  way: readonly number[];
}

/** A way that belongs to no building. */
export interface OtherWay {
  from: 'stair' | 'ramp' | 'yard' | 'shelves' | 'heap' | 'stones' | 'pad';
  /** x and z from there to the middle of the square. */
  line: readonly number[];
}

/** An open place, or ground that is kept free around something. */
export interface Circle {
  x: number;
  z: number;
  radius: number;
}

export interface Survey {
  format: 1;
  /** From here come all small differences, also those of a later sheet. */
  key: string;
  /** The ship that people live in at first. Nothing else stands in its circle. */
  ship: Circle & { size: ShipSize; heading: number };
  /** The eye of the quiet window. Angles in degrees, and `heading` clockwise from north. */
  eye: {
    x: number;
    z: number;
    /** Height above the ground, in meters. */
    up: number;
    heading: number;
    down: number;
    /** From the top of the picture to its bottom. */
    lens: number;
  };
  /** The edge of the heap of soil, where people stand and look at `middle`. See `lookout.ts`. */
  heap: { x: number; z: number; heading: number; scale: number; middle: Spot };
  /** x, z, and heading of the stones of the dead, in the order in which they will be set. */
  stones: readonly number[];
  square: Circle;
  streets: readonly Street[];
  /** Where wall panels lie that nobody has fetched yet. */
  yard: Box;
  /** Shelves for spare parts, side by side. */
  shelves: Box;
  /** Where later ships come down. Its circle has to stay free. */
  pad: Circle & { heading: number };
  /** Ground that stays free, so that the eye sees the ship and the green beside it. */
  open: readonly Circle[];
  ways: readonly OtherWay[];
  /** Where buildings go. A later sheet goes on along the same rows. */
  rows: readonly Row[];
  /** The first sheet, and what was added after it. */
  sheets: readonly (readonly Lot[])[];
}

/** All lots of all sheets. */
export const lotsOf = ({ sheets }: Pick<Survey, 'sheets'>): readonly Lot[] => sheets.flat();

/** Where the stones of the dead stand. */
export const stonesOf = ({ stones }: Pick<Survey, 'stones'>): Spot[] =>
  Array.from({ length: stones.length / 3 }, (_, i) => [stones[3 * i]!, stones[3 * i + 1]!]);
