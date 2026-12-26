import type { Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp } from '../../kit/shapes';
import type { House, Opening, Span } from './form';
import { cane, type Hole, holeOf, lashing, sheet, ticks } from './shapes';
import { at } from './things';
import { CANE, CORD, FIRED, SAGE, vary } from './tints';

/** Floors, walls, and ceilings: what is around a room before anybody moved in. */

type Paint = (p: Vector3) => Color;

/** What stands on a floor, for the soft shade below it: middle, half sizes, and strength. */
type Footprint = readonly [x: number, z: number, halfX: number, halfZ: number, dark: number];

/** Boards toward the window, darker where something stands on them. */
export function addBoards(
  { parts, form, random }: House,
  color: Color,
  wide: number,
  prints: readonly Footprint[],
): void {
  const { room, floor } = form;
  const count = Math.round((room.right - room.left) / wide);
  const zs = ticks(room.back, room.front, 0.12);
  for (let i = 0; i < count; i += 1) {
    const [a, b] = [
      lerp(room.left, room.right, i / count),
      lerp(room.left, room.right, (i + 1) / count),
    ];
    const own = vary(color, 0.07, random);
    parts.add(
      'room',
      gridSurface(
        zs.map((z) => [at(a + 0.004, floor, z), at(b - 0.004, floor, z)]),
        { flip: true },
      ),
      (p) =>
        prints.reduce((tone, [x, z, hx, hz, dark]) => {
          const away = Math.hypot(
            Math.max(0, Math.abs(p.x - x) - hx),
            Math.max(0, Math.abs(p.z - z) - hz),
          );
          return shade(tone, 1 - dark * Math.max(0, 1 - away / 0.4) ** 2);
        }, own),
    );
  }
  parts.add(
    'room',
    gridSurface(
      [
        [at(room.left, floor - 0.01, room.back), at(room.right, floor - 0.01, room.back)],
        [at(room.left, floor - 0.01, room.front), at(room.right, floor - 0.01, room.front)],
      ],
      { flip: true },
    ),
    shade(color, 0.3),
  );
}

export const print = (x: number, z: number, hx: number, hz: number, dark = 0.55): Footprint => [
  x,
  z,
  hx,
  hz,
  dark,
];

/** What a cabin of the ship is inside. */
export interface CabinShell extends Span {
  windows: readonly Opening[];
  /** Where ribs of the hull show. */
  ribs: readonly number[];
  wall: Paint;
  /** The mesh it belongs to, and with it the lamps that light it. */
  mesh?: 'room' | 'bunk';
}

/** Curved lining of the ship, in one piece from the front wall over the ceiling to the back wall. */
export function addCabinShell({ parts, form }: House, shell: CabinShell): void {
  const { from, to, windows, ribs, wall, mesh = 'room' } = shell;
  const { room, floor } = form;
  const high = floor + 2.4;
  const holes: Hole[] = windows.map((o) => holeOf(o, 0.05));
  const xs = ticks(
    from,
    to,
    0.45,
    holes.flatMap(({ x0, x1 }) => [x0, x1]),
  );
  const corner = 0.42;
  const ys = ticks(
    floor,
    high - corner,
    0.3,
    holes.flatMap(({ y0, y1 }) => [y0, y1]),
  );
  const front = ys.map((y): [number, number] => [room.front, y]);
  const arc = (z: number, from: number): [number, number][] =>
    Array.from({ length: 7 }, (_, i) => {
      const angle = from + ((i / 6) * Math.PI) / 2;
      return [z + Math.cos(angle) * corner, high - corner + Math.sin(angle) * corner];
    });
  const section = [
    ...front.slice(0, -1),
    ...arc(room.front - corner, 0),
    ...arc(room.back + corner, Math.PI / 2),
    [room.back, floor + 1.11] as [number, number],
    [room.back, floor + 1.09] as [number, number],
    [room.back, floor + 1.04] as [number, number],
    [room.back, floor] as [number, number],
  ];
  parts.add(
    mesh,
    gridSurface(
      section.map(([z, y]) => xs.map((x) => at(x, y, z))),
      {
        flip: true,
        keep: (r, c) => {
          if (r >= front.length - 1) return true;
          const [x, y] = [(xs[c]! + xs[c + 1]!) / 2, (section[r]![1] + section[r + 1]![1]) / 2];
          return !holes.some((h) => x > h.x0 && x < h.x1 && y > h.y0 && y < h.y1);
        },
      },
    ),
    wall,
  );
  for (const [x, flip] of [
    [from, false],
    [to, true],
  ] as const)
    parts.add(
      mesh,
      gridSurface(
        [0, 0.43, 0.46, 1].map((v) =>
          ticks(room.back, room.front, 0.5).map((z) => at(x, lerp(floor, high, v), z)),
        ),
        { flip: !flip },
      ),
      (p) => blend(wall(p), SAGE, 0.2),
    );
  // Ribs of the hull, painted like the wall.
  for (const x of ribs) {
    if (x > to - 0.1) continue;
    const rib = section
      .slice(front.length - 2)
      .map(([z, y]) =>
        at(
          x,
          Math.min(y, high - 0.02),
          Math.max(room.back + 0.025, Math.min(room.front - 0.025, z)),
        ),
      );
    parts.add(mesh, cane(rib, 0.035, 7, 1), blend(SAGE, PALETTE.linen, 0.2));
  }
}

/**
 * The room under the sweep: a mat below the reed, the arches, and walls up to it. Returns how high the
 * ceiling is at a place.
 */
export function addSweepShell(
  { parts, form }: House,
  wall: Color,
): (x: number, z: number) => number {
  const { room, floor, window, others, roof, thick, wishes, frame, bays } = form;
  const under = (x: number, z: number): number => roof.heightAt(x, z, -thick - 0.05);
  // Ceiling: a mat below the reed.
  const xs = ticks(room.left, room.right, 0.35);
  const rows = 14;
  parts.add(
    'room',
    gridSurface(
      Array.from({ length: rows + 1 }, (_, i) =>
        xs.map((x) => {
          const z = lerp(room.front + 0.05, room.back - 0.05, i / rows);
          return at(x, under(x, z), z);
        }),
      ),
      { flip: true },
    ),
    blend(CANE, PALETTE.linen, 0.45),
  );
  for (const x of bays) {
    if (x < room.left + 0.1 || x > room.right - 0.1) continue;
    const path = Array.from({ length: 13 }, (_, i) => {
      const z = lerp(room.front, room.back, i / 12);
      return at(x, under(x, z) - frame * 0.42, z);
    });
    const r = wishes.weight === 2 ? 0.17 : frame * 0.36;
    for (const dx of wishes.weight === 2 ? [0] : [-r * 0.8, r * 0.8])
      parts.add(
        'room',
        cane(
          path.map((p) => p.clone().add(at(dx, 0, 0))),
          r,
          9,
          1,
        ),
        wishes.weight === 2 ? blend(FIRED, PALETTE.linen, 0.2) : CANE,
      );
    if (wishes.weight < 2)
      for (const i of [2, 5, 8, 11])
        lashing(parts, 'room', path[i]!, path[i + 1]!.clone().sub(path[i - 1]!), r * 1.75, CORD, 3);
  }
  // Side walls, and the front from inside.
  const zs = ticks(room.back, room.front, 0.3);
  for (const [x, flip] of [
    [room.left, false],
    [room.right, true],
  ] as const)
    parts.add(
      'room',
      gridSurface(
        [0, 0.25, 0.5, 0.75, 1].map((v) => zs.map((z) => at(x, lerp(floor, under(x, z), v), z))),
        { flip: !flip },
      ),
      wall,
    );
  const holes = [window, ...others].map((o) => holeOf(o, 0.03));
  const lintel = window.y + window.height / 2 + 0.2;
  parts.add(
    'room',
    sheet(
      ticks(
        room.left,
        room.right,
        0.6,
        holes.flatMap(({ x0, x1 }) => [x0, x1]),
      ),
      ticks(
        floor,
        lintel,
        0.6,
        holes.flatMap(({ y0, y1 }) => [y0, y1]),
      ),
      holes,
      (x, y) => at(x, y, room.front),
      true,
    ),
    wall,
  );
  return under;
}
