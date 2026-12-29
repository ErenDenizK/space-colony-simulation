import { SphereGeometry, type Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, place, rod, softBox, turned } from '../../kit/shapes';
import { byWeight, type House } from './form';
import type { RoomPlan } from './room-plan';
import { addBoards, addCabinShell, print } from './room-shell';
import { cane } from './shapes';
import { addCushion, addMattress, at, drape, mug, plant, pot } from './things';
import { BIRCH, SAGE, vary } from './tints';

/**
 * The room of the twin cabins. Whoever lives here sews: suits wear out, and there is no other sail
 * maker for some light years. The bed is in the other cabin, so this one is all table.
 */
export function addWorkshop(house: House, plan: RoomPlan): void {
  const { parts, form, random } = house;
  const { room, floor, window } = form;
  const w = window.x;
  const { table } = plan;
  const back = room.back;
  addBoards(house, blend(PALETTE.ink, PALETTE.linen, 0.3), 0.3, [
    print(table.x, table.z, 0.8, 0.3, 0.5),
    print(w + 1.75, back + 0.2, 0.6, 0.2, 0.6),
    print(w - 1.2, -0.45, 0.25, 0.6, 0.55),
    print(w + 1.36, 0.62, 0.15, 0.15, 0.5),
  ]);
  // The lids of forty crates, planed and set on edge.
  const plank = (u: number): number => Math.floor(u / 0.21);
  addCabinShell(house, {
    from: room.left,
    to: room.right,
    windows: [window],
    ribs: [w - 1.36, w + 1.36],
    wall: (p) => {
      const u = p.z < back + 0.02 ? p.x : p.x + p.z;
      const own = (plank(u + 9) * 0.618) % 1;
      return p.y > floor + 2.05
        ? PALETTE.linen
        : shade(blend(BIRCH, PALETTE.wood, own * 0.4), 0.98);
    },
  });
  for (let x = room.left + 0.21; x < room.right - 0.05; x += 0.21)
    parts.add(
      'room',
      softBox([0.008, 1.96, 0.008], [x, floor + 1.0, back + 0.003], 0.002),
      shade(BIRCH, 0.62),
    );
  addDoorTable(house, plan);
  addRolls(house, at(w + 1.72, floor, back + 0.2), 1.24);
  addGuitar(house, at(w - 0.62, floor + 1.32, back + 0.07));
  addMap(house, at(w + 0.42, floor + 1.62, back + 0.03));
  addTube(house, plan);
  // A bench of two crates along the wall, with a quilt that got too short.
  for (const z of [-0.75, 0.02])
    parts.add(
      'room',
      softBox([0.46, 0.4, 0.72], [room.left + 0.28, floor + 0.2, z], 0.03, [0, 0, 0], 2),
      z < -0.5 ? SAGE : PALETTE.canvas,
    );
  addMattress(
    parts,
    [0.5, 0.075, 1.5],
    [room.left + 0.29, floor + 0.425, -0.37],
    blend(PALETTE.wool, PALETTE.clay, 0.35),
  );
  const seats = [plan.stands[1]!, plan.stands[2]!];
  for (const [i, { at: spot }] of seats.entries()) {
    const [x, , z] = spot;
    parts.add(
      'room',
      softBox([0.4, 0.42, 0.36], [x, floor + 0.21, z], 0.03, [0, i ? -0.6 : 0.5, 0], 2),
      i ? PALETTE.canvas : blend(PALETTE.accent, PALETTE.clay, 0.25),
    );
    addCushion(parts, [0.38, 0.09, 0.34], [x, floor + 0.45, z], i ? PALETTE.ink : PALETTE.linen, [
      0,
      i ? -0.6 : 0.5,
      0,
    ]);
  }
  // Beans in a cut fuel can climb toward the glass.
  const foot = at(w + 1.36, floor, 0.62);
  pot(parts, foot, 0.19, 0.34, blend(PALETTE.accent, PALETTE.clay, 0.2));
  plant(parts, foot.clone().add(at(0, 0.3, 0)), {
    leaves: 19,
    height: byWeight(form.wishes, 1.35, 0.92, 0.62),
    reach: byWeight(form.wishes, 0.44, 0.44, 0.4),
    width: 0.052,
    droop: byWeight(form.wishes, 0.05, 0.24, 0.42),
    seed: 2 + random(),
  });
  addShipModel(house, at(w - 0.12, window.y - window.height / 2 + 0.005, room.front + 0.2));
  mug(parts, w - 0.72, window.y - window.height / 2 + 0.005, room.front + 0.2, PALETTE.wool);
  // The hatch to the passage, round like all doors of the ship that nobody walks through upright.
  parts.add(
    'room',
    turned(
      [
        [0.7, 0],
        [0.7, 0.05],
        [0.62, 0.07],
        [0.58, 0.045],
        [0.05, 0.06],
        [0.001, 0.06],
      ],
      [0, 0, 0],
      32,
    )
      .rotateZ(Math.PI / 2)
      .translate(room.right, floor + 1.02, -0.95),
    SAGE,
  );
  addBunkCabin(house, plan.bunk!);
}

/** The outer door of the ship. It kept a vacuum out; now it carries cloth. */
function addDoorTable({ parts, form, random }: House, { table }: RoomPlan): void {
  const { floor, wishes } = form;
  const { x, z, high } = table;
  const top = floor + high;
  const thick = 0.085;
  const [wide, deep] = [1.72, 0.74];
  parts.add(
    'room',
    softBox([wide, thick, deep], [x, top - thick / 2, z], 0.035, [0, 0, 0], 3),
    PALETTE.shell,
  );
  parts.add(
    'room',
    softBox([wide + 0.025, 0.03, deep + 0.025], [x, top - thick * 0.62, z], 0.012, [0, 0, 0], 2),
    PALETTE.fitting,
  );
  // Its port and its lever are still there.
  parts.add(
    'room',
    turned(
      [
        [0.19, 0],
        [0.19, 0.012],
        [0.165, 0.016],
        [0.15, 0.004],
        [0.001, 0.004],
      ],
      [x - 0.5, top, z],
      26,
    ),
    PALETTE.shellDark,
  );
  parts.add(
    'room',
    rod(at(x + 0.72, top + 0.03, z - 0.18), at(x + 0.72, top + 0.03, z + 0.16), 0.014, 8),
    PALETTE.accent,
  );
  const legs = byWeight(wishes, 0.26, 0.4, 0.52);
  for (const side of [-1, 1])
    parts.add(
      'room',
      softBox(
        [legs, high - thick, 0.52],
        [x + side * 0.55, floor + (high - thick) / 2, z],
        0.035,
        [0, 0, 0],
        2,
      ),
      side < 0 ? PALETTE.canvas : SAGE,
    );
  // A sewing machine older than the ship.
  const [mx, mz] = [x + 0.22, z - 0.06];
  const black = blend(PALETTE.ink, PALETTE.fitting, 0.5);
  parts.add('room', softBox([0.42, 0.05, 0.18], [mx, top + 0.026, mz], 0.015), PALETTE.woodDark);
  parts.add(
    'room',
    softBox([0.09, 0.27, 0.1], [mx + 0.14, top + 0.17, mz], 0.035, [0, 0, 0], 3),
    black,
  );
  parts.add(
    'room',
    softBox([0.34, 0.08, 0.085], [mx + 0.01, top + 0.29, mz], 0.035, [0, 0, 0], 3),
    black,
  );
  parts.add(
    'room',
    softBox([0.06, 0.14, 0.075], [mx - 0.135, top + 0.24, mz], 0.025, [0, 0, 0], 3),
    black,
  );
  parts.add(
    'room',
    rod(at(mx - 0.135, top + 0.18, mz), at(mx - 0.135, top + 0.06, mz), 0.006, 6),
    PALETTE.steel,
  );
  parts.add(
    'room',
    rod(at(mx + 0.19, top + 0.27, mz), at(mx + 0.215, top + 0.27, mz), 0.065, 18),
    PALETTE.steel,
  );
  parts.add(
    'room',
    rod(at(mx + 0.06, top + 0.33, mz), at(mx + 0.06, top + 0.39, mz), 0.018, 9),
    PALETTE.accent,
  );
  // Orange canvas runs under the needle and over the edge.
  const cloth = blend(PALETTE.accent, PALETTE.clay, 0.2);
  const lie = [-1, -0.6, -0.2, 0.2, 0.6, 1].map((u) =>
    [-0.3, -0.12, 0.06, 0.24, 0.39].map((dz, k) =>
      at(
        mx - 0.14 + u * 0.27,
        top + 0.058 - 0.045 * (k / 4) + 0.012 * Math.sin(u * 5 + k * 2),
        z + dz,
      ),
    ),
  );
  parts.add('room', gridSurface(lie), cloth);
  parts.add(
    'room',
    drape(
      [at(mx - 0.41, top + 0.012, z + 0.39), at(mx + 0.13, top + 0.012, z + 0.39)],
      at(0, 0, 1),
      byWeight(wishes, 0.3, 0.42, 0.5),
      3,
      0.022,
    ),
    cloth,
  );
  for (const [i, color] of [PALETTE.linen, PALETTE.wool, PALETTE.leafDark].entries())
    parts.add(
      'room',
      rod(
        at(x + 0.55 + 0.055 * i, top, z + 0.2 - 0.04 * i),
        at(x + 0.55 + 0.055 * i, top + 0.075, z + 0.2 - 0.04 * i),
        0.022,
        10,
      ),
      vary(color, 0.05, random),
    );
}

/** Cloth on rolls, cut from what the ship did not need any more. */
function addRolls({ parts, form, random }: House, foot: Vector3, wide: number): void {
  const heavy = form.wishes.weight === 2;
  const { x, y, z } = foot;
  const levels = heavy ? [0.12, 0.5, 0.88] : [0.2, 0.68, 1.16, 1.64];
  for (const side of [-1, 1])
    parts.add(
      'room',
      softBox(
        [0.04, levels.at(-1)! + 0.3, 0.34],
        [x + (side * wide) / 2, y + levels.at(-1)! / 2 + 0.15, z],
        0.012,
      ),
      BIRCH,
    );
  const tones = [
    PALETTE.canvas,
    PALETTE.wool,
    PALETTE.linen,
    PALETTE.ink,
    blend(PALETTE.accent, PALETTE.clay, 0.2),
    SAGE,
    PALETTE.canvasSoil,
  ];
  for (const [i, level] of levels.entries()) {
    parts.add('room', softBox([wide, 0.03, 0.34], [x, y + level, z], 0.008), BIRCH);
    // Their round ends look at the window.
    const count = 6 - (i % 2);
    for (let k = 0; k < count; k += 1) {
      const r = 0.075 + 0.02 * ((k * 0.618 + i * 0.3) % 1);
      const px = x + ((k + 0.5) / count - 0.5) * (wide - 0.1);
      const tone = vary(tones[(k * 3 + i * 2) % tones.length]!, 0.06, random);
      parts.add(
        'room',
        rod(
          at(px, y + level + 0.018 + r, z - 0.15),
          at(px, y + level + 0.018 + r, z + 0.16),
          r,
          14,
        ),
        tone,
      );
      parts.add(
        'room',
        rod(
          at(px, y + level + 0.018 + r, z + 0.15),
          at(px, y + level + 0.018 + r, z + 0.166),
          r * 0.32,
          9,
        ),
        PALETTE.linen,
      );
    }
  }
}

function addGuitar({ parts }: House, center: Vector3): void {
  const { x, y, z } = center;
  const wood = blend(PALETTE.wood, PALETTE.accent, 0.4);
  const tilt = 0.12;
  const put = (dx: number, dy: number): [number, number] => [
    x + dx * Math.cos(tilt) - dy * Math.sin(tilt),
    y + dx * Math.sin(tilt) + dy * Math.cos(tilt),
  ];
  const outline = Array.from({ length: 41 }, (_, i) => {
    const angle = (i / 40) * Math.PI * 2;
    // Two hips and a waist.
    const v = -Math.cos(angle);
    const half = 0.165 - 0.028 * v - 0.045 * Math.exp(-(((v - 0.18) / 0.28) ** 2));
    return put(Math.sin(angle) * half * (1 - 0.1 * Math.abs(v)), v * 0.24);
  });
  const ring = (share: number, dz: number): Vector3[] =>
    outline.map(([px, py]) => at(lerp(x, px, share), lerp(y, py, share), z + dz));
  parts.add(
    'room',
    gridSurface([ring(1, -0.045), ring(1.0, 0.03), ring(0.97, 0.036)]),
    shade(wood, 0.7),
  );
  parts.add('room', gridSurface([ring(0.97, 0.036), ring(0.5, 0.037), ring(0.01, 0.037)]), wood);
  const disc = (dy: number, r: number, dz: number) =>
    turned(
      [
        [r, 0],
        [r * 0.9, 0.003],
        [0.001, 0.003],
      ],
      [0, 0, 0],
      18,
    )
      .rotateX(Math.PI / 2)
      .translate(...put(0, dy), z + dz);
  parts.add('room', disc(0.05, 0.046, 0.037), PALETTE.woodDark);
  parts.add(
    'room',
    place(
      softBox([0.045, 0.42, 0.022], [0, 0, 0], 0.008),
      [...put(0, 0.42), z + 0.035],
      [0, 0, tilt],
    ),
    PALETTE.woodDark,
  );
  parts.add(
    'room',
    place(
      softBox([0.075, 0.13, 0.018], [0, 0, 0], 0.008),
      [...put(0, 0.68), z + 0.03],
      [0, 0, tilt],
    ),
    PALETTE.woodDark,
  );
  parts.add(
    'room',
    place(
      softBox([0.13, 0.018, 0.016], [0, 0, 0], 0.006),
      [...put(0, -0.12), z + 0.045],
      [0, 0, tilt],
    ),
    PALETTE.woodDark,
  );
}

/** The map of the new place: one round sheet, with a pin wherever somebody has been so far. */
function addMap({ parts, random }: House, center: Vector3): void {
  const { x, y, z } = center;
  const r = 0.36;
  parts.add('room', softBox([0.92, 0.84, 0.014], [x, y, z - 0.012], 0.005), PALETTE.linen);
  const rows = Array.from({ length: 12 }, (_, i) =>
    Array.from({ length: 41 }, (_unused, k) => {
      const angle = (k / 40) * Math.PI * 2;
      const share = Math.max(0.001, i / 11);
      return at(x + Math.cos(angle) * r * share, y + Math.sin(angle) * r * share, z);
    }),
  );
  parts.add('room', gridSurface(rows), (p) => {
    const [u, v] = [(p.x - x) / r, (p.y - y) / r];
    const high =
      Math.sin(u * 4.2 + v * 1.7) + Math.sin(v * 5.1 - u * 2.2 + 1) + Math.sin(u * 8 + 2) * 0.4;
    return high > 0.7
      ? PALETTE.canvasSoil
      : high > -0.5
        ? blend(PALETTE.clay, PALETTE.linen, 0.35)
        : blend(PALETTE.clay, PALETTE.woodDark, 0.25);
  });
  for (let i = 0; i < 5; i += 1)
    parts.add(
      'room',
      new SphereGeometry(0.013, 8, 6).translate(
        x + 0.05 + 0.11 * (random() - 0.3),
        y - 0.02 + 0.13 * (random() - 0.4),
        z + 0.014,
      ),
      i ? PALETTE.ink : PALETTE.accent,
    );
}

/** A tube from a corridor of the ship on two cords, in a shade folded from a lid. */
function addTube({ parts, form }: House, { lamp }: RoomPlan): void {
  const { x, y, z } = lamp;
  parts.add('lantern', rod(at(x - 0.6, y, z), at(x + 0.6, y, z), 0.026, 10), PALETTE.linen);
  parts.add(
    'room',
    gridSurface(
      [
        [-0.14, 0.0],
        [-0.075, 0.075],
        [0.075, 0.075],
        [0.14, 0.0],
      ].map(([dz, dy]) => [-0.68, 0.68].map((dx) => at(x + dx, y + dy!, z + dz!))),
    ),
    SAGE,
  );
  for (const dx of [-0.5, 0.5])
    parts.add(
      'room',
      rod(at(x + dx, y + 0.07, z), at(x + dx * 0.9, form.floor + 2.39, z), 0.006, 5),
      PALETTE.ink,
    );
}

/** The ship, as a child remembers it: longer than it was, and with a window for everybody. */
function addShipModel({ parts }: House, foot: Vector3): void {
  const { x, y, z } = foot;
  const high = y + 0.13;
  parts.add(
    'room',
    turned(
      [
        [0.001, -0.25],
        [0.028, -0.2],
        [0.05, -0.12],
        [0.052, 0.12],
        [0.036, 0.17],
        [0.045, 0.21],
        [0.02, 0.21],
      ],
      [0, 0, 0],
      18,
    )
      .rotateZ(-Math.PI / 2 - 0.06)
      .translate(x, high, z),
    PALETTE.linen,
  );
  for (const dx of [-0.13, 0.02])
    parts.add(
      'room',
      turned(
        [
          [0.054, -0.02],
          [0.056, 0],
          [0.054, 0.02],
        ],
        [0, 0, 0],
        18,
      )
        .rotateZ(-Math.PI / 2 - 0.06)
        .translate(x + dx, high - dx * 0.06, z),
      PALETTE.accent,
    );
  parts.add('room', softBox([0.03, 0.03, 0.3], [x + 0.13, high, z], 0.008), PALETTE.ink);
  parts.add('room', rod(at(x, y, z), at(x, high, z), 0.006, 6), PALETTE.steel);
  parts.add('room', softBox([0.14, 0.018, 0.07], [x, y + 0.009, z], 0.006), PALETTE.woodDark);
}

/** The other cabin: two bunks, one lamp, and flags of cloth that somebody small cut out. */
function addBunkCabin(house: House, lamp: Vector3): void {
  const { parts, form } = house;
  const { floor, room, second, others, wishes } = form;
  const [from, to] = [second!.from + 0.42, second!.to - 0.42];
  const middle = (from + to) / 2;
  addCabinShell(house, {
    from,
    to,
    windows: others,
    ribs: [],
    wall: ({ y }) => (y < floor + 1.05 ? blend(PALETTE.ink, PALETTE.linen, 0.42) : PALETTE.linen),
    mesh: 'bunk',
  });
  parts.add(
    'bunk',
    softBox(
      [to - from, 0.02, room.front - room.back],
      [middle, floor, (room.front + room.back) / 2],
      0.005,
    ),
    shade(BIRCH, 0.8),
  );
  const z = room.back + 0.5;
  for (const [i, y] of (wishes.weight === 2 ? [0.3] : [0.34, 1.4]).entries()) {
    parts.add('bunk', softBox([to - from, 0.07, 0.92], [middle, floor + y, z], 0.02), BIRCH);
    parts.add(
      'bunk',
      softBox([to - from - 0.06, 0.15, 0.86], [middle, floor + y + 0.1, z], 0.06, [0, 0, 0], 2),
      PALETTE.linen,
    );
    parts.add(
      'bunk',
      softBox(
        [(to - from) * 0.66, 0.1, 0.9],
        [middle - 0.2, floor + y + 0.16, z],
        0.045,
        [0, 0, 0],
        2,
      ),
      i ? PALETTE.accent : PALETTE.wool,
    );
  }
  // Flags on a string, right behind the glass, where the lane sees them.
  const string = (u: number): Vector3 =>
    at(lerp(from, to, u), floor + 2.02 - 0.16 * (1 - (2 * u - 1) ** 2), 0.62);
  parts.add('bunk', cane([0, 0.25, 0.5, 0.75, 1].map(string), 0.005, 5, 3), PALETTE.rope);
  const tones = [
    PALETTE.accent,
    PALETTE.linen,
    SAGE,
    PALETTE.wool,
    PALETTE.ink,
    PALETTE.accent,
    PALETTE.linen,
  ];
  for (const [i, color] of tones.entries()) {
    const u = (i + 0.7) / (tones.length + 0.4);
    const [a, b] = [string(u - 0.05), string(u + 0.05)];
    const tip = a
      .clone()
      .add(b)
      .multiplyScalar(0.5)
      .add(at(0, -0.2, 0.01));
    parts.add(
      'bunk',
      gridSurface([
        [a, b],
        [tip, tip.clone()],
      ]),
      color,
    );
  }
  parts.add(
    'lantern',
    new SphereGeometry(0.095, 18, 14).translate(lamp.x, lamp.y, lamp.z),
    PALETTE.linen,
  );
  parts.add('bunk', rod(lamp, at(lamp.x, floor + 2.4, lamp.z), 0.005, 5), PALETTE.ink);
}
