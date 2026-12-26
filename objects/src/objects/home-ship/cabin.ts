import { type Color, Vector3 } from 'three';
import { type Solid, TrimmingBin } from '../../kit/hall/trim';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, softBox } from '../../kit/shapes';
import { outward, type Shape } from './cloak';
import { WALL_METERS, WELL_METERS } from './plan';
import type { Veils } from './veils';

/** A room of the ship: a slice of a deck between two places around it. */
export interface Slice {
  shape: Shape;
  /** Places around the cloak, from 0 to 1. */
  from: number;
  to: number;
  floor: number;
  height: number;
  /** Group that the lamp of the room lights, and the one of what shines there. */
  room: string;
  veil: string;
}

/** A place in a slice: across from one wall to the other, and out from the well to the cloth. */
type Place = (across: number, out: number, y: number) => Vector3;

export function placeIn({ shape, from, to, floor }: Slice): Place {
  // The well with the stairs stands upright, and the cloth around it leans.
  const well = shape.middle(floor + 1);
  return (across, out, y) => {
    const direction = outward(shape.angle(lerp(from, to, across)));
    const inner = well.clone().addScaledVector(direction, WELL_METERS);
    const outer = shape
      .middle(floor + y)
      .addScaledVector(direction, shape.radius(floor + y) - WALL_METERS);
    return inner.lerp(outer, out).setY(floor + y);
  };
}

/** Where the lamp of a slice hangs. */
export const lampIn = (slice: Slice): Vector3 => placeIn(slice)(0.5, 0.5, slice.height - 0.45);

/**
 * Where floors and walls end between the well and the cloth. Afar, both are drawn off by a hand or
 * two, so what the lamp lights has to stay well behind the cloth.
 */
const EDGE = 0.95;

/** Floor, ceiling, and the walls to the neighbors and to the stairs. Of cloth, so that they fold. */
export function addSliceWalls(
  parts: PartBin,
  slice: Slice,
  colors: { wall?: Color; floor?: Color } = {},
): void {
  const { wall = PALETTE.lining, floor = blend(PALETTE.wood, PALETTE.ballast, 0.35) } = colors;
  const { height, room } = slice;
  const at = placeIn(slice);
  const steps = Math.max(3, Math.round((slice.to - slice.from) * 24));
  const across = Array.from({ length: steps + 1 }, (_, i) => i / steps);
  const row = (out: number, y: number): Vector3[] => across.map((u) => at(u, out, y));
  parts.add(room, gridSurface([row(0, 0), row(0.5, 0), row(EDGE, 0)]), floor);
  parts.add(room, gridSurface([row(EDGE, height), row(0.5, height), row(0, height)]), wall);
  parts.add(
    room,
    gridSurface([row(0, 0), row(0, height * 0.5), row(0, height)]),
    shade(wall, 0.94),
  );
  if (slice.to - slice.from > 0.99) return;
  for (const u of [0.004, 0.996])
    parts.add(
      room,
      gridSurface(
        [0, 0.5, 1].map((v) => [0, 0.33, 0.67, EDGE].map((out) => at(u, out, v * height))),
      ),
      shade(wall, 0.98),
    );
}

const BLANKETS = [
  PALETTE.wool,
  PALETTE.ink,
  PALETTE.accent,
  PALETTE.leafDark,
  PALETTE.clay,
  blend(PALETTE.ink, PALETTE.linen, 0.4),
] as const;

/** Where that cloth hangs between the well and the wall: far enough in not to shine through it. */
const LINED = 0.94;

/** The cloth that lines the outer wall of a room for everybody, but for what stands in it. */
export function addLining(
  parts: PartBin,
  slice: Slice,
  solids: readonly Solid[],
  color: Color,
): void {
  const at = placeIn(slice);
  const rows = [1, 0.5, 0].map((v) =>
    Array.from({ length: 29 }, (_, i) => at(i / 28, LINED, v * slice.height)),
  );
  new TrimmingBin(parts, solids).add(slice.room, gridSurface(rows), color);
}

/** What five people keep in a room for some months: bunks, a table, and what they hung up. */
export function addCabin(parts: PartBin, veils: Veils, slice: Slice, random: () => number): void {
  const { room, height, shape, floor } = slice;
  addSliceWalls(parts, slice, {
    wall: blend(
      PALETTE.lining,
      [PALETTE.linen, PALETTE.canvas, PALETTE.clay][Math.floor(random() * 3)]!,
      0.22,
    ),
  });
  const at = placeIn(slice);
  const pick = (): Color => BLANKETS[Math.floor(random() * BLANKETS.length)]!;
  const reach = shape.radius(floor + 1) - WALL_METERS - WELL_METERS;
  // Bunks stand along the walls to the neighbors, one above the other.
  for (const side of [0, 1] as const) {
    const angle = shape.angle(lerp(slice.from, slice.to, side));
    const inward = side === 0 ? 1 : -1;
    // Along the wall, out from the well, and from the wall into the room.
    const along = outward(angle);
    const into = new Vector3(along.z, 0, -along.x).multiplyScalar(inward);
    const start = at(side, 0, 0).setY(floor);
    const bunk = (out: number, away: number, y: number): [number, number, number] => {
      const p = start.clone().addScaledVector(along, out).addScaledVector(into, away);
      return [p.x, floor + y, p.z];
    };
    const length = Math.min(2, reach - 0.5);
    const middle = reach - 0.3 - length / 2;
    const turn: [number, number, number] = [0, angle, 0];
    for (const y of [0.42, 1.42]) {
      parts.add(room, softBox([0.8, 0.1, length], bunk(middle, 0.46, y), 0, turn), PALETTE.wood);
      parts.add(
        room,
        softBox([0.76, 0.15, length - 0.5], bunk(middle - 0.22, 0.46, y + 0.12), 0, turn),
        pick(),
      );
      parts.add(
        room,
        softBox([0.6, 0.13, 0.36], bunk(middle + length / 2 - 0.24, 0.46, y + 0.12), 0.05, turn),
        PALETTE.linen,
      );
    }
    for (const end of [-1, 1])
      parts.add(
        room,
        softBox([0.06, 1.95, 0.06], bunk(middle + (end * length) / 2, 0.84, 0.98), 0, turn),
        PALETTE.wood,
      );
  }
  // One looks through the window at the wall of the stairs, so that is where things hang.
  const middle = shape.angle((slice.from + slice.to) / 2);
  const out = outward(middle);
  const right = new Vector3(out.z, 0, -out.x);
  const wall = (x: number, y: number, z: number): [number, number, number] => {
    const p = at(0.5, 0, 0)
      .addScaledVector(right, x)
      .addScaledVector(out, z + 0.06);
    return [p.x, floor + y, p.z];
  };
  const turn: [number, number, number] = [0, middle, 0];
  const hung = pick();
  parts.add(room, softBox([0.95, 1.05, 0.03], wall(0.12, 1.6, 0.03), 0, turn), hung);
  for (const y of [1.32, 1.6, 1.88])
    parts.add(
      room,
      softBox([0.95, 0.07, 0.04], wall(0.12, y, 0.034), 0, turn),
      blend(hung, PALETTE.linen, 0.6),
    );
  parts.add(room, softBox([1.3, 0.04, 0.3], wall(0, 0.95, 0.2), 0, turn), PALETTE.woodDark);
  for (let i = 0; i < 4; i += 1)
    parts.add(
      room,
      softBox([0.16, 0.14 + random() * 0.16, 0.18], wall(-0.5 + i * 0.32, 1.06, 0.2), 0, turn),
      i % 2 ? pick() : PALETTE.linen,
    );
  // A small table with two stools below the lamp.
  const [tx, , tz] = at(0.5, 0.58, 0).toArray();
  parts.add(room, softBox([0.95, 0.05, 0.65], [tx, floor + 0.72, tz], 0, turn), PALETTE.wood);
  parts.add(room, softBox([0.12, 0.7, 0.12], [tx, floor + 0.35, tz], 0, turn), PALETTE.woodDark);
  veils.add(
    slice.veil,
    softBox([0.26, 0.15, 0.26], [tx, floor + height - 0.62, tz], 0.06, turn),
    PALETTE.linen,
    0.95,
  );
}
