import type { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, rod, rope, softBox, turned } from '../../kit/shapes';
import type { BornForm } from './born-form';
import { REED } from './born-outside';
import { freeRadius, inRoom, lampOverTable, tableAt, stoolsAt, childAt, basin } from './born-room';
import {
  BAMBOO,
  BAMBOO_OLD,
  basket,
  bowl,
  climber,
  CORD,
  Corner,
  culm,
  cushion,
  lashing,
  mug,
  plant,
  stool,
  straight,
  tableTop,
  trailing,
  v3,
} from './furnish';

const INDIGO = PALETTE.ink;
const MADDER = PALETTE.wool;
const SAIL = blend(PALETTE.linen, PALETTE.canvas, 0.35);
const GREEN = blend(PALETTE.shell, PALETTE.leaf, 0.3);

/** Where the loom stands: its middle on the floor, and how far it is turned from the window. */
export const LOOM = { x: -0.34, z: -0.98, turn: 0.2 } as const;

/**
 * The loom is the heart of the second house. New skin for the husk is woven here in strips, and with
 * less weight the strips grow longer before somebody has to climb and take them down.
 */
function addLoom(room: Corner, form: BornForm): void {
  const tall = [2.5, 2.1, 1.66][form.weight]!;
  const half = 0.62;
  const at = (x: number, y: number, z = 0): Vector3 =>
    v3(x, y, z)
      .applyAxisAngle(v3(0, 1, 0), LOOM.turn)
      .add(v3(LOOM.x, form.floor, LOOM.z));
  const thick = [0.032, 0.04, 0.054][form.weight]!;
  for (const s of [-1, 1]) {
    room.add(
      culm(straight(at(s * half, 0, 0.12), at(s * half, tall, -0.1), 16), thick, { phase: s }),
      BAMBOO,
    );
    room.add(
      rod(at(s * half, 0.02, -0.42), at(s * half, tall * 0.62, -0.02), thick * 0.7, 8),
      BAMBOO_OLD,
    );
    room.add(lashing(at(s * half, tall * 0.6, -0.01), v3(0, 1, 0), thick * 1.5, 0.08, 12), CORD);
  }
  const lean = (y: number): number => lerp(0.12, -0.1, y / tall);
  const [low, high] = [0.42, tall - 0.12];
  for (const [y, r] of [
    [low, thick * 1.25],
    [high, thick * 1.25],
    [lerp(low, high, 0.62), thick * 0.6],
  ] as const)
    room.add(
      culm(straight(at(-half - 0.1, y, lean(y) + 0.03), at(half + 0.1, y, lean(y) + 0.03), 14), r),
      BAMBOO_OLD,
    );
  // The cloth, as far as it is woven: broad quiet stripes, and one that is only a finger wide.
  const front = 0.075;
  const done = lerp(low, high, 0.5);
  const bands: [number, ReturnType<typeof shade>][] = [
    [0.3, SAIL],
    [0.36, INDIGO],
    [0.62, SAIL],
    [0.66, PALETTE.accent],
    [0.9, SAIL],
    [1, MADDER],
  ];
  let from = 0;
  for (const [to, color] of bands) {
    const rows = [from, (from + to) / 2, to].map((u) => {
      const y = lerp(low, done, u);
      return Array.from({ length: 15 }, (_, k) => {
        const x = lerp(-half + 0.1, half - 0.1, k / 14);
        // The shed is still open at the last row, and the edge has never been quite straight.
        const wave = u === 1 ? 0.012 * Math.sin(k * 1.3) : 0;
        return at(x, y + wave, lean(y) + front);
      });
    });
    room.add(gridSurface(rows, { flip: true }), color);
    from = to;
  }
  for (let i = 0; i < 34; i += 1) {
    const x = lerp(-half + 0.1, half - 0.1, i / 33);
    const open = i % 2 ? 0.05 : -0.01;
    const y = lerp(low, high, 0.62);
    room.add(
      rope(
        [
          at(x, done, lean(done) + front),
          at(x, y, lean(y) + front + open),
          at(x, high, lean(high) + front),
        ],
        0.0032,
        3,
      ),
      i % 11 === 5 ? MADDER : SAIL,
    );
  }
  // The shuttle rests on the edge, with its thread still in the cloth.
  const shuttle = at(0.2, done + 0.03, lean(done) + front + 0.04);
  room.add(
    softBox([0.26, 0.035, 0.05], shuttle.toArray(), 0.016, [0, LOOM.turn, 0.08], 2),
    PALETTE.accent,
  );
  // Yarn waits on pegs along the upper beam, in the few colors that grow here.
  [INDIGO, MADDER, SAIL, PALETTE.accent, INDIGO, REED].forEach((color, i) => {
    const p = at(lerp(-half + 0.12, half - 0.12, i / 5), high + 0.09, lean(high) + 0.05);
    room.add(
      turned(
        [
          [0.012, -0.075],
          [0.05, -0.045],
          [0.056, 0],
          [0.05, 0.045],
          [0.012, 0.075],
        ],
        p.toArray(),
        12,
      ),
      color,
    );
  });
  // Finished strips, rolled up in a basket beside it.
  const store = at(-half - 0.34, 0, 0.12);
  basket(room, store, (u) => 0.19 + 0.03 * u, 0.34, { color: REED, sides: 18 });
  for (const [dx, dz, color, up] of [
    [-0.06, 0.04, SAIL, 0.72],
    [0.07, 0.03, INDIGO, 0.62],
    [0.0, -0.07, MADDER, 0.8],
  ] as const) {
    const foot = store.clone().add(v3(dx, 0.05, dz));
    room.add(rod(foot, foot.clone().add(v3(dx * 1.6, up, dz)), 0.062, 14), color);
  }
}

/** A round table for two under the lamp, and a seat along the wall behind it. */
function addSupper(room: Corner, form: BornForm): void {
  const { x, z } = tableAt(form);
  const at = v3(x, form.floor, z);
  const top = 0.74;
  tableTop(room, at.clone().setY(form.floor + top), 0.86, 0.86, 0.42, shade(BAMBOO, 1.04));
  room.add(
    turned(
      [
        [0.28, 0],
        [0.27, 0.03],
        [0.1, 0.09],
        [0.07, 0.3],
        [0.075, 0.5],
        [0.2, 0.68],
        [0.24, 0.71],
      ],
      at.toArray(),
      20,
    ),
    GREEN,
  );
  const on = (dx: number, dz: number): Vector3 => at.clone().add(v3(dx, top, dz));
  basin(room, on(0.12, -0.12), 0.11);
  bowl(room, on(-0.14, 0.12), 0.12, MADDER);
  mug(room, on(0.2, 0.16), PALETTE.linen);
  mug(room, on(-0.26, -0.12), INDIGO);
  for (const [sx, sz] of stoolsAt(form))
    stool(room, v3(sx, form.floor, sz), GREEN, BAMBOO_OLD, 0.4);
  // The seat on the wall, between the garden and the window.
  const [from, to] = SEAT;
  const outer = freeRadius(form, 0.45) - 0.02;
  const steps = 10;
  for (let i = 0; i < 6; i += 1)
    room.add(
      rope(
        Array.from({ length: steps + 1 }, (_, k) =>
          inRoom(form, lerp(from, to, k / steps), outer - 0.03 - i * 0.085, 0.36),
        ),
        0.044,
        8,
      ),
      shade(BAMBOO, 0.95 + 0.07 * ((i * 0.43) % 1)),
    );
  for (const u of [0.06, 0.5, 0.94]) {
    const turn = lerp(from, to, u);
    room.add(
      rod(inRoom(form, turn, outer - 0.42), inRoom(form, turn, outer - 0.42, 0.34), 0.032, 8),
      BAMBOO_OLD,
    );
  }
  for (const u of [0.25, 0.75]) {
    const turn = lerp(from, to, u);
    cushion(
      room,
      [(Math.abs(to - from) / 2) * (outer - 0.2) - 0.02, 0.1, 0.44],
      inRoom(form, turn, outer - 0.25, 0.45).toArray(),
      u < 0.5 ? GREEN : shade(GREEN, 0.92),
      [0, turn, 0],
    );
  }
}
const SEAT = [1.42, 0.74] as const;
export const seatAt = (form: BornForm): { x: number; z: number; turn: number } => {
  const turn = lerp(SEAT[0], SEAT[1], 0.42);
  const { x, z } = inRoom(form, turn, freeRadius(form, 0.45) - 0.27);
  return { x, z, turn };
};

/** The sill, where models of kites, boats, and houses stand that somebody means to build. */
function addSill(room: Corner, form: BornForm): void {
  const { window, main, floor, lining } = form;
  const wide = window.halfWidth;
  const z = main.beside(window, 0, -window.halfHeight, -lining).z;
  const sill = window.y - window.halfHeight + 0.08;
  for (let i = 0; i < 4; i += 1) {
    const half = wide * (0.74 + 0.045 * i);
    const back = z + 0.07 - i * 0.09;
    room.add(
      culm(straight(v3(-half, sill - 0.044, back), v3(half, sill - 0.044, back), 14), 0.044, {
        phase: i * 2,
        every: 6,
        sides: 9,
      }),
      shade(BAMBOO, 1.02 + 0.05 * Math.sin(i * 2.3)),
    );
  }
  for (const x of [-wide * 0.62, wide * 0.62])
    room.add(rod(v3(x, sill - 0.08, z - 0.16), v3(x, floor, z - 0.24), 0.03, 8), BAMBOO_OLD);
  // A model of the house, two seeds under one arch, from before it was built.
  const m = v3(wide * 0.5, sill, z - 0.04);
  for (const [dx, r, h] of [
    [-0.1, 0.075, 0.17],
    [0.09, 0.062, 0.14],
  ] as const)
    room.add(
      turned(
        [
          [0.01, 0.03],
          [r * 0.8, 0.05],
          [r, 0.09],
          [r * 0.72, h * 0.8],
          [0.01, h + 0.03],
        ],
        [m.x + dx, m.y, m.z],
        14,
      ),
      dx < 0 ? PALETTE.linen : PALETTE.leaf,
    );
  room.add(
    rope(
      Array.from({ length: 13 }, (_, i) => {
        const a = (i / 12) * Math.PI;
        return m.clone().add(v3(-0.22 * Math.cos(a), 0.27 * Math.sin(a), 0));
      }),
      0.007,
      6,
    ),
    BAMBOO_OLD,
  );
  room.add(softBox([0.5, 0.016, 0.16], [m.x, m.y + 0.008, m.z], 0.006), BAMBOO_OLD);
  const low = childAt(form);
  cushion(
    room,
    [0.72, 0.16, 0.58],
    [low.x, floor + 0.08, low.z - 0.05],
    MADDER,
    [0, -0.2, 0],
    true,
  );
}

/** The garden: beds around the wall in two steps, vines on the ribs, and a hammock across. */
function addGarden(parts: PartBin, form: BornForm): void {
  const corner = new Corner(parts, 'nest');
  const { nest, floor } = form;
  const { center } = nest.form;
  const way = nest.openings[0]!.turn;
  const free = (y: number): number => nest.radiusAt(nest.shareAt(floor + y)) - form.lining - 0.05;
  const at = (turn: number, away: number, y: number): Vector3 =>
    v3(center.x + Math.sin(turn) * away, floor + y, center.z + Math.cos(turn) * away);
  // Beds leave the doorway free, and lie lower where many hands are tired.
  const start = way + 0.62;
  const end = way + Math.PI * 2 - 0.62;
  const rise = form.weight === 2 ? 0.32 : 0.46;
  const steps = 40;
  const bed = (outer: number, wide: number, y: number): void => {
    const rows = Array.from({ length: steps + 1 }, (_, i) => {
      const turn = lerp(start, end, i / steps);
      return [
        at(turn, outer, y),
        at(turn, outer, y - 0.04),
        at(turn, outer - wide, y - 0.04),
        at(turn, outer - wide - 0.02, y),
        at(turn, outer - wide - 0.02, y - 0.24),
        at(turn, outer, y - 0.24),
      ];
    });
    corner.add(gridSurface(rows), (_p, _n, index) =>
      index % 6 < 3 ? shade(PALETTE.woodDark, 0.5) : shade(BAMBOO, 0.9),
    );
    for (const dy of [0, -0.12, -0.23])
      corner.add(
        rope(
          Array.from({ length: steps + 1 }, (_, i) =>
            at(lerp(start, end, i / steps), outer - wide - 0.03, y + dy),
          ),
          0.034,
          7,
        ),
        shade(BAMBOO, 0.95),
      );
  };
  const inner = free(0.4) - 0.36;
  bed(inner, 0.3, rise);
  bed(free(0.85), 0.32, rise + 0.42);
  const many = 12;
  for (let i = 0; i < many; i += 1) {
    const turn = lerp(start + 0.08, end - 0.08, i / (many - 1));
    const u = (i * 0.618) % 1;
    plant(corner, at(turn, inner - 0.15, rise - 0.03), {
      leaves: 6,
      height: 0.22 + 0.16 * u,
      reach: 0.2,
      width: 0.05,
      droop: 0.08,
      seed: i * 1.3,
    });
    plant(corner, at(turn + 0.1, free(0.85) - 0.17, rise + 0.39), {
      leaves: 6,
      height: (0.55 + 0.4 * u) * (form.weight === 2 ? 0.8 : 1.15),
      reach: 0.3,
      width: 0.075,
      droop: 0.14,
      seed: i * 2.1,
    });
    if (i % 3 === 1) {
      const p = at(turn, inner - 0.12, rise + 0.16);
      corner.add(
        turned(
          [
            [0.004, -0.05],
            [0.05, -0.02],
            [0.05, 0.03],
            [0.004, 0.055],
          ],
          p.toArray(),
          10,
        ),
        i % 2 ? MADDER : PALETTE.accent,
      );
    }
  }
  // Vines take the ribs for trees.
  for (let i = 1; i < nest.form.ribs; i += form.weight === 2 ? 5 : 3) {
    const y = floor + rise + 0.45;
    const from = nest.at(nest.ribTurn(i, y), nest.shareAt(y), -form.lining - 0.08);
    const high = floor + (nest.tip.y - floor) * 0.62;
    const to = nest.at(nest.ribTurn(i, high), nest.shareAt(high), -form.lining - 0.08);
    climber(corner, from, to, i * 0.9);
  }
  const hook = nest.tip.setY(lerp(floor, nest.tip.y, 0.86));
  for (let i = 0; i < 3; i += 1) {
    const p = at(0.4 + i * 2.1, 0.55, form.weight === 2 ? 1.62 : 2.05 + 0.25 * i);
    basket(corner, p.clone().add(v3(0, -0.13, 0)), (u) => 0.1 + 0.07 * Math.sin(u * 1.6), 0.15, {
      color: REED,
      sides: 14,
    });
    trailing(corner, p, 7, 0.55, i * 1.1);
    corner.add(rod(p, hook, 0.006, 5), CORD);
  }
  // A hammock: whoever has the watch sleeps among the beans.
  const [a, b] = [at(way + 2.1, free(1.3) - 0.05, 1.32), at(way - 2.1, free(1.3) - 0.05, 1.32)];
  const long = a.distanceTo(b);
  const side = b
    .clone()
    .sub(a)
    .normalize()
    .cross(v3(0, 1, 0));
  const cloth = Array.from({ length: 13 }, (_, i) => {
    const u = i / 12;
    const middle = a.clone().lerp(b, lerp(0.14, 0.86, u));
    const sag = 0.62 * (1 - (2 * u - 1) ** 2) * (long / 3);
    const half = 0.06 + 0.32 * Math.sin(Math.PI * u) ** 0.6;
    return Array.from({ length: 7 }, (__, k) => {
      const s = k / 3 - 1;
      return middle
        .clone()
        .addScaledVector(side, s * half)
        .add(v3(0, -0.16 - sag + 0.24 * s * s * Math.sin(Math.PI * u), 0));
    });
  });
  corner.add(gridSurface(cloth), (_p, _n, index) =>
    Math.floor(index / 7) % 4 === 1 ? MADDER : SAIL,
  );
  for (const [end_, row] of [
    [a, cloth[0]!],
    [b, cloth[12]!],
  ] as const)
    for (const p of row) corner.add(rod(p, end_, 0.005, 4), CORD);
}

export function addLoomRoom(parts: PartBin, form: BornForm): void {
  const room = new Corner(parts, 'room');
  addLoom(room, form);
  addSupper(room, form);
  addSill(room, form);
  addGarden(parts, form);
  const lamp = lampOverTable(form);
  for (const dx of [-0.32, 0.32])
    room.add(
      rod(
        lamp.clone().add(v3(dx * 0.94, 0.1, dx * -0.34)),
        v3(lamp.x * 0.4, form.main.heightAt(0.9), lamp.z * 0.4),
        0.005,
        5,
      ),
      CORD,
    );
}
