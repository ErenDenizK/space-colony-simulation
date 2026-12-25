import type { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, rod, rope, smoothstep, softBox, turned } from '../../kit/shapes';
import { type Corner, v3 } from './furnish';
import { FLOOR, TABLE } from './landed-form';

const DARK = blend(PALETTE.shell, PALETTE.ink, 0.6);
/** The same old parachute from which the two red tubes on the roof are sewn. */
export const CHUTE = blend(PALETTE.wool, PALETTE.canvas, 0.12);

/**
 * What the house turns around: skins tear here, and somebody sews. The machine has a crank, because
 * a motor weighs as much as a week of bread.
 */
export function addSewing(room: Corner): void {
  const top = FLOOR + 0.74;
  const at = v3(TABLE.x + 0.24, top, TABLE.z - 0.1);
  const box = (size: [number, number, number], x: number, y: number, radius: number): void => {
    room.add(softBox(size, [at.x + x, at.y + y, at.z], radius, [0, 0, 0], 2), DARK);
  };
  room.add(softBox([0.46, 0.05, 0.2], [at.x, at.y + 0.025, at.z], 0.014), PALETTE.wood);
  box([0.42, 0.035, 0.16], 0, 0.066, 0.014);
  box([0.095, 0.26, 0.1], 0.15, 0.2, 0.034);
  box([0.38, 0.09, 0.085], -0.01, 0.31, 0.036);
  box([0.075, 0.15, 0.08], -0.165, 0.26, 0.026);
  room.add(
    rod(v3(at.x - 0.165, at.y + 0.08, at.z), v3(at.x - 0.165, at.y + 0.2, at.z), 0.008, 6),
    PALETTE.steel,
  );
  // The wheel, the crank, and the reel on top.
  const hub = v3(at.x + 0.225, at.y + 0.29, at.z);
  const ring = Array.from({ length: 22 }, (_, i) => {
    const a = (i / 22) * Math.PI * 2;
    return hub.clone().add(v3(0, Math.sin(a) * 0.085, Math.cos(a) * 0.085));
  });
  room.add(rope(ring, 0.014, 7, true), PALETTE.accent);
  for (const a of [0.4, 0.4 + Math.PI / 2])
    room.add(
      rod(
        hub.clone().add(v3(0, Math.sin(a) * 0.08, Math.cos(a) * 0.08)),
        hub.clone().add(v3(0, -Math.sin(a) * 0.08, -Math.cos(a) * 0.08)),
        0.007,
        5,
      ),
      PALETTE.accent,
    );
  room.add(
    rod(hub.clone().add(v3(0, 0.05, 0.06)), hub.clone().add(v3(0.09, 0.05, 0.06)), 0.014, 8),
    PALETTE.woodDark,
  );
  spool(room, v3(at.x + 0.06, at.y + 0.348, at.z), PALETTE.linen);

  // Meters of cloth run through below the needle, over the edge, and down to the floor.
  const edge = TABLE.z + 0.37;
  const profile: [number, number][] = [
    [at.z - 0.17, top + 0.012],
    [at.z - 0.1, top + 0.088],
    [at.z + 0.08, top + 0.09],
    [at.z + 0.18, top + 0.035],
    [edge - 0.05, top + 0.018],
    [edge + 0.02, top + 0.004],
    [edge + 0.045, top - 0.06],
    [edge + 0.05, top - 0.28],
    [edge + 0.07, top - 0.52],
    [edge + 0.1, top - 0.68],
    [edge + 0.2, top - 0.722],
    [edge + 0.34, top - 0.725],
  ];
  const lanes = 22;
  const rows = profile.map(([z, y], r) =>
    Array.from({ length: lanes + 1 }, (_, i) => {
      const u = i / lanes;
      const fall = smoothstep(4, 10, r);
      const half = lerp(0.17, 0.44, fall);
      const wave = Math.sin(u * 21 + 1.6 * Math.sin(u * 5)) * lerp(0.004, 0.06, fall);
      const heap = r > 9 ? Math.max(0, 0.09 * Math.sin(u * 15 + r * 1.4)) : 0;
      return v3(
        at.x - 0.17 + (u - 0.5) * 2 * half - 0.2 * fall * u - 0.06 * fall,
        y + heap,
        z + wave,
      );
    }),
  );
  room.add(gridSurface(rows, { flip: true }), CHUTE);
  room.add(
    gridSurface(
      rows.map((row) => [row[5]!, row[6]!].map((p) => p.clone().add(v3(0, 0.003, 0.005)))),
      {
        flip: true,
      },
    ),
    PALETTE.linen,
  );

  // What lies ready: shears, thread, and a cup.
  const on = (dx: number, dz: number): Vector3 => v3(TABLE.x + dx, top, TABLE.z + dz);
  spool(room, on(-0.42, 0.16), PALETTE.accent);
  spool(room, on(-0.34, 0.22), CHUTE);
  spool(room, on(-0.45, 0.06), PALETTE.ink);
  for (const s of [-1, 1]) {
    const pivot = on(-0.27, 0.02).add(v3(0, 0.012, 0));
    room.add(rod(pivot, pivot.clone().add(v3(0.15, 0, 0.025 * s)), 0.008, 5), PALETTE.steel);
    room.add(
      rope(
        Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return pivot
            .clone()
            .add(v3(-0.07 + 0.045 * Math.cos(a), 0, -0.035 * s + 0.026 * Math.sin(a)));
        }),
        0.008,
        5,
        true,
      ),
      PALETTE.fitting,
    );
  }
}

/** Thread on a reel. */
export function spool(room: Corner, at: Vector3, color: ReturnType<typeof blend>): void {
  room.add(
    turned(
      [
        [0.03, 0],
        [0.03, 0.01],
        [0.024, 0.012],
        [0.026, 0.05],
        [0.024, 0.068],
        [0.03, 0.07],
        [0.03, 0.08],
      ],
      at.toArray(),
      12,
    ),
    color,
  );
}

/**
 * The gauge from the lander's cabin. It shows how high the city floats, and nobody passes it without
 * a look. The needle stands a little below the middle.
 */
export function addGauge(room: Corner, at: Vector3, radius: number, tilt: number): void {
  const disc = (outline: [number, number][], color: ReturnType<typeof blend>): void => {
    room.add(
      turned(outline, [0, 0, 0], 30)
        .rotateX(Math.PI / 2 + tilt)
        .translate(at.x, at.y, at.z),
      color,
    );
  };
  disc(
    [
      [radius, 0],
      [radius, 0.05],
      [radius * 0.96, 0.065],
      [radius * 0.86, 0.065],
      [radius * 0.84, 0.045],
    ],
    PALETTE.shellDark,
  );
  disc(
    [
      [radius * 0.85, 0.02],
      [radius * 0.85, 0.05],
    ],
    PALETTE.linen,
  );
  const face = (a: number, r: number, out: number): Vector3 =>
    v3(Math.cos(a) * r, Math.sin(a) * r, out)
      .applyAxisAngle(v3(1, 0, 0), tilt)
      .add(at);
  const sector = (from: number, to: number, color: ReturnType<typeof blend>): void => {
    const row = (r: number): Vector3[] =>
      Array.from({ length: 13 }, (_, i) => face(lerp(from, to, i / 12), r * radius, 0.053));
    room.add(gridSurface([row(0.58), row(0.78)], { flip: true }), color);
  };
  sector(3.75, 2.75, PALETTE.wool);
  sector(2.7, 0.55, blend(PALETTE.leaf, PALETTE.linen, 0.35));
  sector(0.5, -0.55, PALETTE.accent);
  room.add(
    rod(face(2.05 + Math.PI, radius * 0.16, 0.06), face(2.05, radius * 0.72, 0.06), 0.007, 5),
    PALETTE.fitting,
  );
  room.add(rod(face(0, 0, 0.05), face(0, 0, 0.07), radius * 0.09, 10), shade(PALETTE.wool, 0.9));
}
