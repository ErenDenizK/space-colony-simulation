import { Color, type Vector3 as Point, Vector3 } from 'three';
import { blend, PALETTE } from '../../kit/palette';
import { type PartBin, place, rod, rope, softBox, turned } from '../../kit/shapes';
import { addShell, type Room, type RoomReport } from './room';
import { addGlobeOfEarth, addProps } from './room-landed';
import { addCushion, addMattress, book, drape, mug, plant, pot } from './things';

/**
 * Quilts from the crew cabins, in the color that nobody sees outside. The warm lamp takes most of
 * the blue out of them, so the cloth itself is bluer than it looks.
 */
const DUSK = new Color(0x4a83ba);
const CRATE = blend(PALETTE.shell, PALETTE.linen, 0.3);

/** The one thing that somebody took instead of a second pair of boots. */
function addGuitar(parts: PartBin, room: Room, x: number, y: number): void {
  const { at, depth } = room;
  const origin = at(x, y, -depth + 0.26);
  const tilt = 0.32;
  const put = (geometry: Parameters<PartBin['add']>[1], color: Color): unknown =>
    parts.add('room', place(geometry, origin, [0, 0, tilt]), color);
  const disc = (dy: number, wide: number, high: number, z: number, thick: number) =>
    turned(
      [
        [0.985, -thick],
        [1, -thick * 0.8],
        [1, thick * 0.8],
        [0.985, thick],
        [0.02, thick],
      ],
      [0, 0, 0],
      26,
    )
      .rotateX(Math.PI / 2)
      .scale(wide, high, 1)
      .translate(0, dy, z);
  put(disc(-0.12, 0.19, 0.17, 0, 0.045), PALETTE.accent);
  put(disc(0.12, 0.145, 0.13, 0, 0.045), PALETTE.accent);
  put(softBox([0.2, 0.2, 0.09], [0, 0.01, 0], 0.03, [0, 0, 0], 2), PALETTE.accent);
  put(disc(0.05, 0.05, 0.05, 0.004, 0.045), PALETTE.woodDark);
  put(softBox([0.052, 0.48, 0.022], [0, 0.42, 0.045], 0.006), PALETTE.woodDark);
  put(softBox([0.075, 0.13, 0.018], [0, 0.71, 0.04], 0.012), PALETTE.woodDark);
  put(softBox([0.13, 0.02, 0.014], [0, -0.15, 0.05], 0.004), PALETTE.woodDark);
  for (const dx of [-0.015, 0, 0.015])
    put(rod(new Vector3(dx, -0.15, 0.062), new Vector3(dx, 0.66, 0.06), 0.0014, 3), PALETTE.linen);
}

/** A crate lid with squares, and the pieces as they stand after an hour. */
function addGame(parts: PartBin, room: Room, x: number, z: number): void {
  const { at } = room;
  const top = 0.42;
  parts.add(
    'room',
    softBox([0.94, 0.05, 0.72], at(x, top - 0.025, z).toArray(), 0.02, [0, 0, 0], 2),
    PALETTE.wood,
  );
  for (const side of [-1, 1])
    parts.add(
      'room',
      softBox([0.1, top - 0.05, 0.56], at(x + side * 0.34, (top - 0.05) / 2, z).toArray(), 0.02),
      CRATE,
    );
  const pitch = 0.062;
  for (let i = 0; i < 64; i += 1) {
    const [c, r] = [i % 8, Math.floor(i / 8)];
    parts.add(
      'room',
      softBox(
        [pitch, 0.012, pitch],
        at(x - 0.05 + (c - 3.5) * pitch, top + 0.005, z + (r - 3.5) * pitch).toArray(),
        0.001,
        [0, 0, 0],
        1,
      ),
      (c + r) % 2 === 0 ? PALETTE.linen : PALETTE.woodDark,
    );
  }
  for (const [c, r, isDark] of [
    [1, 1, 1],
    [2, 0, 1],
    [4, 1, 1],
    [5, 2, 1],
    [3, 3, 1],
    [6, 0, 1],
    [2, 5, 0],
    [4, 4, 0],
    [5, 6, 0],
    [1, 7, 0],
    [6, 6, 0],
  ] as const) {
    const high = 0.04 + 0.03 * ((c * 3 + r) % 3) * 0.7;
    parts.add(
      'room',
      turned(
        [
          [0.02, 0],
          [0.02, 0.008],
          [0.009, high * 0.6],
          [0.014, high * 0.8],
          [0.004, high],
        ],
        at(x - 0.05 + (c - 3.5) * pitch, top + 0.011, z + (r - 3.5) * pitch).toArray(),
        9,
      ),
      isDark ? PALETTE.ink : PALETTE.accent,
    );
  }
  mug(parts, at(x + 0.37, 0, 0).x, at(0, top, 0).y, at(0, 0, z + 0.2).z, PALETTE.wool);
  mug(parts, at(x - 0.4, 0, 0).x, at(0, top, 0).y, at(0, 0, z - 0.18).z, PALETTE.linen);
}

/** A lamp on three legs, made from the stand of an instrument. Its shade is a sail of paper. */
function addFloorLamp(parts: PartBin, room: Room, x: number, y: number, z: number): Point {
  const { at } = room;
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2 + 0.4;
    parts.add(
      'room',
      rod(
        at(x + Math.cos(angle) * 0.24, 0.01, z + Math.sin(angle) * 0.24),
        at(x, y - 0.42, z),
        0.013,
        7,
      ),
      PALETTE.woodDark,
    );
  }
  parts.add('room', rod(at(x, y - 0.46, z), at(x, y - 0.05, z), 0.012, 7), PALETTE.steel);
  parts.add(
    'lantern',
    turned(
      [
        [0.215, -0.17],
        [0.15, 0.15],
      ],
      at(x, y, z).toArray(),
      26,
    ),
    PALETTE.linen,
  );
  return at(x, y, z);
}

/**
 * The room of the house that still grows. Outside, the machine waits for the morning. In here is
 * the evening: a deep seat across the back, a low table, a game, one lamp at the side.
 */
export function addEveningRoom(parts: PartBin, room: Room): RoomReport {
  const { at, form, ceiling } = room;
  const { weight } = form;
  const [across, up] = [22, 0.42];
  addShell(parts, room, {
    wall: DUSK,
    floor: blend(PALETTE.woodDark, PALETTE.wood, 0.55),
    columns: across * 4,
    rows: 26,
    // Quilted: every square is stitched down at its corners.
    relief: (angle, y) => {
      const [a, b] = [
        Math.sin((angle / (Math.PI * 2)) * across * Math.PI),
        Math.sin((y / up) * Math.PI),
      ];
      const full = (Math.abs(a) * Math.abs(b)) ** 0.45;
      const held = Math.min(1, (ceiling - y) / 0.4);
      return { inward: 0.055 * full * held, shade: 0.84 + 0.16 * full };
    },
  });
  // A rug, woven on the way here.
  for (let i = 0; i < 9; i += 1)
    parts.add(
      'room',
      softBox([0.225, 0.014, 1.5], at(-0.9 + i * 0.222, 0.009, -1.62).toArray(), 0.004),
      [PALETTE.wool, PALETTE.linen, PALETTE.wool, PALETTE.accent, PALETTE.ink][Math.min(i, 8 - i)]!,
    );
  // The deep seat: a berth for guests, a sofa for everybody else.
  const front = -2.48;
  const deep = 0.95;
  const [left, right] = [-0.62, 1.42];
  const middle = (left + right) / 2;
  parts.add(
    'room',
    softBox(
      [right - left, 0.32, deep],
      at(middle, 0.17, front - deep / 2).toArray(),
      0.03,
      [0, 0, 0],
      2,
    ),
    CRATE,
  );
  addMattress(
    parts,
    [right - left - 0.03, 0.13, deep],
    at(middle, 0.385, front - deep / 2).toArray(),
    PALETTE.wool,
  );
  for (const [x, color, turn] of [
    [left + 0.28, PALETTE.accent, 0.15],
    [middle - 0.05, PALETTE.linen, -0.1],
    [right - 0.35, PALETTE.ink, 0.12],
  ] as const)
    addCushion(parts, [0.5, 0.16, 0.44], at(x, 0.68, front - deep + 0.16).toArray(), color, [
      1.25,
      turn,
      0,
    ]);
  const hem = [at(right - 0.75, 0.45, front + 0.01), at(right - 0.05, 0.45, front + 0.01)] as [
    Vector3,
    Vector3,
  ];
  parts.add('room', drape(hem, new Vector3(0, 0, 1), 0.3, 4, 0.014), PALETTE.linen);
  addGuitar(parts, room, 0.15, weight === 2 ? 1.18 : 1.32);
  addGame(parts, room, 0.02, -1.6);
  // A crate on end is the desk: what came by radio today has to be written down.
  const desk = at(-1.14, 0, -1.9);
  parts.add(
    'room',
    softBox([0.74, 0.7, 0.5], [desk.x, desk.y + 0.35, desk.z], 0.04, [0, 0, 0], 3),
    CRATE,
  );
  parts.add(
    'room',
    softBox([0.86, 0.04, 0.6], [desk.x, desk.y + 0.72, desk.z], 0.012, [0, 0, 0], 2),
    PALETTE.wood,
  );
  const on = desk.y + 0.74;
  parts.add(
    'room',
    softBox([0.32, 0.2, 0.16], [desk.x - 0.17, on + 0.1, desk.z - 0.05], 0.03, [0, 0.25, 0], 3),
    PALETTE.shellDark,
  );
  parts.add(
    'room',
    rod(
      new Vector3(desk.x - 0.28, on + 0.2, desk.z - 0.06),
      new Vector3(desk.x - 0.36, on + 0.52, desk.z - 0.08),
      0.004,
      5,
    ),
    PALETTE.steel,
  );
  book(parts, [desk.x + 0.18, on + 0.012, desk.z + 0.08], [0.24, 0.02, 0.17], PALETTE.linen, 0.3);
  if (weight === 2) addProps(parts, room, -2.2);
  else addGlobeOfEarth(parts, at(-0.84, 0.74, -1.96));
  // Vines in two pots at the glass: they climb a cord, as far as the weight lets them.
  const stand = at(-0.92, 0, -0.4);
  parts.add(
    'room',
    softBox([0.4, 0.34, 0.38], [stand.x, stand.y + 0.17, stand.z], 0.03, [0, 0.1, 0], 2),
    PALETTE.wood,
  );
  pot(parts, stand.clone().setY(stand.y + 0.34), 0.14, 0.2, PALETTE.clay);
  const high = [1.35, 0.85, 0.5][weight]!;
  for (let i = 0; i < 5; i += 1)
    plant(parts, stand.clone().add(new Vector3(0.02 * Math.sin(i * 2), 0.5 + (high * i) / 5, 0)), {
      leaves: 5,
      height: 0.1,
      reach: 0.24 - 0.02 * i,
      width: 0.032,
      droop: 0.2,
      seed: 0.6 + i * 1.4,
    });
  parts.add(
    'room',
    rod(
      stand.clone().add(new Vector3(0, 0.5, 0)),
      stand.clone().add(new Vector3(0, 0.62 + high, 0)),
      0.007,
      5,
    ),
    PALETTE.rope,
  );
  for (const [x, z, color, turn] of [
    [0.62, -0.72, PALETTE.accent, 0.2],
    [-0.32, -0.8, PALETTE.ink, -0.25],
  ] as const)
    addCushion(parts, [0.56, 0.16, 0.54], at(x, 0.09, z).toArray(), color, [0, turn, 0], true);
  const lampY = weight === 2 ? 1.42 : 1.55;
  const lamp = addFloorLamp(parts, room, 1.28, lampY, -2.12);
  parts.add(
    'room',
    rope(
      Array.from({ length: 9 }, (_, i) =>
        at(1.28 + i * 0.05, 0.012, -2.1 - 0.06 * Math.sin(i * 1.1) - i * 0.03),
      ),
      0.008,
      5,
    ),
    PALETTE.ink,
  );
  return {
    lamps: [lamp.clone().add(new Vector3(-0.12, 0, 0.12)), at(-1.2, 1.3, -1.9), at(0.2, 1.5, -2.7)],
    stands: [
      { at: at(-0.42, 0, -0.66).toArray(), heading: -0.45, seated: false, task: 'plant' },
      { at: at(-0.92, 0, -2.42).toArray(), heading: 0.5, seated: false, task: 'table' },
      { at: at(-0.3, 0, front - 0.24).toArray(), heading: 0.15, seated: true },
      { at: at(0.55, 0, front - 0.24).toArray(), heading: -0.1, seated: true },
      { at: at(0.95, 0, front - 0.24).toArray(), heading: -0.3, seated: true },
      { at: at(0.2, 0, -0.62).toArray(), heading: 0, seated: false, low: true },
      { at: at(-0.05, 0, -1.06).toArray(), heading: 0.1, seated: false, low: true },
      { at: at(0.95, 0, -1.45).toArray(), heading: -0.3, seated: false },
      { at: at(-0.75, 0, -1.3).toArray(), heading: 0.3, seated: false },
    ],
  };
}
