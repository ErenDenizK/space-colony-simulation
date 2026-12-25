import type { Vector3 } from 'three';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import { gridSurface, lerp, type PartBin, softBox } from '../../objects/src/kit/shapes';
import { thinTube, v } from '../power-kit/plain';
import { EAVES, floorAt, PARAPET, RAILS, roofAt, sectionAt, sheetAround, SPAN } from './form';

const HOOPS = Array.from({ length: SPAN.hoops + 1 }, (_, i) =>
  lerp(-SPAN.half, SPAN.half, i / SPAN.hoops),
);
const BAYS = SPAN.hoops;
const IN_BAY = 5;
const ROWS = Array.from({ length: BAYS * IN_BAY + 1 }, (_, i) => i / (BAYS * IN_BAY));

/** How far cloth swells between two hoops. */
const swellAt = (share: number): number => Math.abs(Math.sin(share * BAYS * Math.PI)) ** 0.7;

/** The covered way between the decks. */
export function addSpan(parts: PartBin): void {
  addFloor(parts);
  addCloth(parts);
  addRails(parts);
}

function addFloor(parts: PartBin): void {
  const slats = 42;
  for (let i = 0; i < slats; i += 1) {
    const z = lerp(-SPAN.half + 0.1, SPAN.half - 0.1, i / (slats - 1));
    parts.add(
      'canvas',
      softBox([SPAN.width - 0.16, 0.045, 0.215], [0, floorAt(z) - 0.022, z], 0),
      shade(PALETTE.wood, 0.84 + 0.1 * ((i * 7) % 3)),
    );
  }
  const along = Array.from({ length: 17 }, (_, i) =>
    lerp(-SPAN.half - 0.35, SPAN.half + 0.35, i / 16),
  );
  for (const side of [-1, 1]) {
    // Two beams carry the floor, and a kick board stands on each of them.
    const beam = [
      [-0.06, -0.05],
      [0.06, -0.05],
      [0.06, -0.21],
      [-0.06, -0.21],
    ] as const;
    parts.add(
      'hard',
      gridSurface(
        along.map((z) => beam.map(([x, y]) => v(side * 0.8 + x * side, floorAt(z) + y, z))),
        { closed: true, flip: side < 0 },
      ),
      PALETTE.shellDark,
    );
    parts.add(
      'hard',
      sheetAround(
        along
          .slice(1, -1)
          .map((z) => [
            sectionAt(z, side, -0.02, -0.07),
            sectionAt(z, side, 0.15, -0.07),
            sectionAt(z, side, 0.15, -0.03),
          ]),
      ),
      PALETTE.shell,
    );
    // Below, a cable under two posts takes the load, as on a railway carriage.
    const deep = (z: number): number =>
      floorAt(z) - 0.2 - 0.62 * Math.min(1, (SPAN.half - Math.abs(z)) / 3.35);
    const cable = [-SPAN.half, -2, 2, SPAN.half].map((z) => v(side * 0.8, deep(z), z));
    parts.add('fittings', thinTube(cable, 0.028, 6), PALETTE.steel);
    for (const z of [-2, 2])
      parts.add(
        'hard',
        thinTube([v(side * 0.8, floorAt(z) - 0.2, z), cable[z < 0 ? 1 : 2]!], 0.045, 7),
        PALETTE.shell,
      );
  }
  for (const z of [-2, 2])
    parts.add(
      'hard',
      thinTube([v(-0.8, floorAt(z) - 0.8, z), v(0.8, floorAt(z) - 0.8, z)], 0.035, 6),
      PALETTE.shell,
    );
  for (const z of HOOPS)
    parts.add('hard', softBox([1.6, 0.08, 0.08], [0, floorAt(z) - 0.1, z], 0), PALETTE.fitting);
}

/** Two layers of cloth with an edge between them, from rows of points on the outer and inner side. */
function doubled(
  parts: PartBin,
  outer: Vector3[][],
  inner: Vector3[][],
  tone: (r: number) => number,
): void {
  const rows = outer.map((row, i) => [...row, ...[...inner[i]!].reverse()]);
  const columns = rows[0]!.length;
  const share = outer[0]!.length;
  parts.add('canvas', sheetAround(rows, { closed: true, outer: share }), (_p, _n, index) => {
    const isInside = index % columns >= share;
    return shade(isInside ? PALETTE.lining : PALETTE.canvas, tone(Math.floor(index / columns)));
  });
}

function addCloth(parts: PartBin): void {
  const zs = ROWS.map((share) => lerp(-SPAN.half, SPAN.half, share));
  const tone = (r: number): number => 0.82 + 0.18 * swellAt(ROWS[r]!);
  const across = Array.from({ length: 13 }, (_, i) => i / 12);
  const roof = (base: number, amount: number): Vector3[][] =>
    zs.map((z, r) =>
      across.map((s) => {
        const belly = 0.55 + 0.45 * Math.sin(Math.PI * s);
        return roofAt(z, s, base + amount * swellAt(ROWS[r]!) * belly);
      }),
    );
  doubled(parts, roof(0.03, 0.075), roof(-0.015, 0.02), tone);
  const heights = [-0.12, 0.2, 0.55, 0.9, PARAPET];
  for (const side of [-1, 1]) {
    const wall = (base: number, amount: number): Vector3[][] =>
      zs.map((z, r) =>
        heights.map((h) => {
          const u = (h + 0.12) / (PARAPET + 0.12);
          return sectionAt(
            z,
            side,
            h,
            base + amount * swellAt(ROWS[r]!) * Math.sin(Math.PI * u) ** 0.6,
          );
        }),
      );
    doubled(parts, wall(0.03, 0.07), wall(-0.015, 0.015), tone);
    // Hems, and a net between them that a hand fits through but a child does not.
    for (const h of [PARAPET, EAVES])
      parts.add(
        'canvas',
        thinTube(
          HOOPS.map((z) => sectionAt(z, side, h, 0.01)),
          0.035,
          6,
        ),
        PALETTE.webbing,
      );
    const meshes = BAYS * 4;
    for (const way of [0, 1])
      parts.add(
        'canvas',
        thinTube(
          Array.from({ length: meshes + 1 }, (_, i) =>
            sectionAt(
              lerp(-SPAN.half, SPAN.half, i / meshes),
              side,
              i % 2 === way ? PARAPET : EAVES,
              0.01,
            ),
          ),
          0.011,
          3,
        ),
        PALETTE.rope,
      );
  }
  // Hoops stand outside, where one can see that nothing has cracked.
  for (const z of HOOPS) {
    const hoop = [
      sectionAt(z, -1, -0.2, 0.05),
      sectionAt(z, -1, 0.8, 0.05),
      ...Array.from({ length: 13 }, (_, i) => roofAt(z, i / 12, 0.05)),
      sectionAt(z, 1, 0.8, 0.05),
      sectionAt(z, 1, -0.2, 0.05),
    ];
    parts.add('hard', thinTube(hoop, 0.042, 6), PALETTE.shell);
  }
  // A dark spine along the ridge holds all hoops together.
  for (const x of [-0.16, 0.16])
    parts.add(
      'hard',
      thinTube(
        HOOPS.map((z) => v(x, floorAt(z) + SPAN.height + 0.13, z)),
        0.04,
        6,
      ),
      PALETTE.shellDark,
    );
  for (const z of HOOPS)
    parts.add(
      'hard',
      softBox([0.46, 0.07, 0.16], [0, floorAt(z) + SPAN.height + 0.11, z], 0.01),
      PALETTE.fitting,
    );
}

/** Two rails on both sides: one for a grown hand, one for a small one. */
function addRails(parts: PartBin): void {
  for (const side of [-1, 1])
    for (const h of RAILS) {
      parts.add(
        'canvas',
        thinTube(
          HOOPS.map((z) => sectionAt(z, side, h, -0.13)),
          h > 0.8 ? 0.032 : 0.026,
          8,
        ),
        PALETTE.accent,
      );
      for (const z of HOOPS)
        parts.add(
          'hard',
          thinTube(
            [sectionAt(z, side, h - 0.03, -0.13), sectionAt(z, side, h - 0.05, 0)],
            0.016,
            5,
          ),
          PALETTE.fitting,
        );
    }
}
