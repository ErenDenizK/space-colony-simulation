import type { Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  type PartBin,
  profileRing,
  rod,
  rope,
  roundedRectangle,
  softBox,
  webbing,
} from '../../kit/shapes';
import {
  bowl,
  Corner,
  cushion,
  drape,
  jar,
  mug,
  openBook,
  plant,
  slab,
  stool,
  tableTop,
  v3,
} from './furnish';
import { holesOf, onTank } from './landed-envelope';
import { END, FLOOR, type LandedForm, TANK, WINDOW } from './landed-form';
import { addGauge } from './landed-sewing';
import { MovedBin, shiftBy } from './moved-bin';

const WOOD = blend(PALETTE.wood, PALETTE.linen, 0.16);
const WOOD_DARK = PALETTE.woodDark;
/** The green in which every ship is painted inside. Here nobody had the wood to cover it. */
const SHIP = blend(PALETTE.shellInside, PALETTE.shell, 0.3);
const SHIP_DARK = blend(PALETTE.shell, PALETTE.ink, 0.25);
const SKIN = blend(PALETTE.lining, PALETTE.linen, 0.5);
const ROSE = blend(PALETTE.wool, PALETTE.canvas, 0.22);
const CREAM = PALETTE.linen;
const OCHER = PALETTE.accent;
const SHOULDER = 1.7;

/** The table stands lengthwise, as in every ship's mess: its middle, width, and length. */
const MESS = { x: -0.2, z: 0.42, wide: 0.66, long: 1.3 } as const;
export const HOLD_STOOL = [0.42, 0.62] as const;
const BENCH = { x: -1.06, from: -0.12, to: 1.5 } as const;
export const HOLD_LAMP = v3(MESS.x, 2.92, MESS.z);

const halfAt = (y: number): number => Math.sqrt(Math.max(0, TANK.liner ** 2 - (y - TANK.y) ** 2));

/** The inside of the hull between two places along it, with frames and stringers showing. */
function addWalls(tank: PartBin, form: LandedForm, group: string, x0: number, x1: number): void {
  const corner = new Corner(tank, group);
  const { liner } = TANK;
  const holes = holesOf(form).filter(({ x }) => x > x0 && x < x1);
  const columns = [
    ...Array.from({ length: 9 }, (_, i) => lerp(x0, x1, i / 8)),
    ...holes.flatMap(({ x }) => [x - 0.3, x + 0.3]),
  ].sort((a, b) => a - b);
  const line = Math.asin((SHOULDER - TANK.y) / liner);
  const angles = [
    ...Array.from({ length: 41 }, (_, i) => lerp(-0.83, Math.PI + 0.83, i / 40)),
    line,
    line + 0.002,
    Math.PI - line - 0.002,
    Math.PI - line,
    ...holes.flatMap(({ angle }) => [angle - 0.18, angle + 0.18]),
  ].sort((a, b) => a - b);
  corner.add(
    gridSurface(
      angles.map((a) => columns.map((x) => onTank(x, a, liner))),
      {
        flip: true,
        keep: (r, c) => {
          const x = (columns[c]! + columns[c + 1]!) / 2;
          const a = (angles[r]! + angles[r + 1]!) / 2;
          return !holes.some((h) => Math.abs(x - h.x) < 0.3 && Math.abs(a - h.angle) < 0.18);
        },
      },
    ),
    (p) => (p.y < SHOULDER - 0.001 ? SHIP : SKIN),
  );
  for (let x = x0 + 0.3; x < x1; x += 0.72) {
    const path = Array.from({ length: 31 }, (_, i) =>
      onTank(x, lerp(-0.72, Math.PI + 0.72, i / 30), liner),
    );
    corner.add(
      webbing(
        path,
        path.map((p) => v3(0, TANK.y - p.y, -p.z).normalize()),
        0.05,
        0.07,
      ),
      SHIP_DARK,
    );
  }
  for (const degrees of [38, 90, 142])
    corner.add(
      rod(
        onTank(x0, (degrees * Math.PI) / 180, liner - 0.03),
        onTank(x1, (degrees * Math.PI) / 180, liner - 0.03),
        0.02,
        6,
      ),
      SHIP_DARK,
    );
}

function addShellOfRoom(home: PartBin): void {
  const room = new Corner(home, 'room');
  const [z0, z1] = [END.wall, END.z - 0.1];
  const boards = 8;
  for (let i = 0; i < boards; i += 1) {
    const x = lerp(-1.2, 1.2, (i + 0.5) / boards);
    room.add(
      softBox([2.4 / boards - 0.012, 0.04, z1 - z0], [x, FLOOR - 0.02, (z0 + z1) / 2], 0.004),
      shade(SHIP_DARK, 0.92 + 0.06 * Math.sin(i * 2.7)),
    );
  }
  // The plate at the sawn end, seen from within.
  const hole = roundedRectangle(WINDOW.width + 0.06, WINDOW.height + 0.06, WINDOW.radius, 9, 12);
  const inner = hole.map((p) => v3(p.x, WINDOW.y + p.y, z1));
  const outer = hole.map((p) => {
    const edge = v3(p.x, p.y + WINDOW.y - TANK.y, 0).setLength(TANK.liner);
    return v3(edge.x, TANK.y + edge.y, z1);
  });
  room.add(gridSurface([inner, outer], { closed: true }), SKIN);
}

/** The wall to the bunks: a doorway with a curtain, and all that they brought to look at. */
function addFarWall(home: PartBin, form: LandedForm): void {
  const room = new Corner(home, 'room');
  const z = END.wall;
  const [doorX, wide, tall] = [-0.5, 0.78, 1.84];
  for (const [side, group] of [
    [1, 'room'],
    [-1, 'snug'],
  ] as const) {
    const rows = Array.from({ length: 13 }, (_, r) => {
      const y = lerp(FLOOR - 0.02, TANK.y + TANK.liner - 0.004, r / 12);
      const half = halfAt(y);
      return Array.from({ length: 9 }, (__, c) => v3(lerp(-half, half, c / 8), y, z));
    });
    home.add(group, gridSurface(rows, { flip: side < 0 }), blend(SHIP, SKIN, 0.55));
  }
  room.add(
    profileRing(
      { width: wide, height: tall, radius: 0.2, cornerSteps: 6 },
      [
        [0.07, 0],
        [0.065, 0.05],
        [0, 0.055],
        [0, 0],
      ],
      (px, py, pz) => v3(doorX + px, FLOOR + tall / 2 + py, z + pz),
      { orient: false },
    ),
    SHIP_DARK,
  );
  room.add(
    gridSurface(
      [0.02, tall - 0.02].map((y) =>
        [-0.37, 0.37].map((dx) => v3(doorX + dx, FLOOR + y, z + 0.006)),
      ),
    ),
    shade(WOOD_DARK, 0.45),
  );
  room.add(
    drape(
      v3(doorX - 0.36, FLOOR + tall - 0.06, z + 0.05),
      v3(doorX + 0.12, FLOOR + tall - 0.06, z + 0.05),
      v3(0, 0, 1),
      tall - 0.1,
      5,
      0.03,
    ),
    blend(OCHER, CREAM, 0.3),
  );
  addKite(room, v3(0.62, 2.62, z + 0.12), form.weight === 0 ? 0.72 : 0.6);
  addGauge(room, v3(doorX - 0.02, 3.12, z + 0.06), 0.19, 0);
  // Cards from home, each a little crooked.
  for (const [dx, dy, tone, turn] of [
    [0.3, -0.72, PALETTE.ink, 0.05],
    [0.52, -0.76, PALETTE.leaf, -0.04],
    [0.72, -0.7, PALETTE.clay, 0.07],
  ] as const) {
    const at = [0.18 + dx, 2.42 + dy, z + 0.012] as const;
    room.add(softBox([0.17, 0.13, 0.006], [...at], 0.002, [0, 0, turn]), CREAM);
    room.add(softBox([0.14, 0.1, 0.008], [...at], 0.002, [0, 0, turn]), blend(tone, CREAM, 0.2));
  }
}

/**
 * What they make in the evening: kites of old parachute. One flies from the rail on every calm day
 * and shows what the wind does above the city, where no mast reaches.
 */
function addKite(room: Corner, at: Vector3, size: number): void {
  const tips = [
    v3(0, size * 0.85, 0),
    v3(size * 0.62, size * 0.2, -0.02),
    v3(0, -size, 0),
    v3(-size * 0.62, size * 0.2, -0.02),
  ].map((p) => p.applyAxisAngle(v3(0, 0, 1), -0.32).add(at));
  const heart = v3(0, size * 0.2, 0.05)
    .applyAxisAngle(v3(0, 0, 1), -0.32)
    .add(at);
  tips.forEach((tip, i) => {
    const next = tips[(i + 1) % 4]!;
    room.add(
      gridSurface(
        [0.02, 0.35, 0.7, 1].map((u) => [heart.clone().lerp(tip, u), heart.clone().lerp(next, u)]),
      ),
      i % 2 ? ROSE : CREAM,
    );
  });
  for (const [a, b] of [
    [0, 2],
    [1, 3],
  ] as const)
    room.add(rope([tips[a]!, heart, tips[b]!], 0.011, 6), WOOD_DARK);
  // Its tail hangs over the shelf below.
  const tail = Array.from({ length: 14 }, (_, i) => {
    const u = i / 13;
    return tips[2]!.clone().add(v3(0.12 * Math.sin(u * 7) + 0.18 * u, -0.62 * u, 0.02));
  });
  room.add(rope(tail, 0.005, 4), CREAM);
  for (const k of [3, 6, 9, 12])
    room.add(
      softBox([0.13, 0.035, 0.012], tail[k]!.toArray(), 0.004, [0, 0, k * 0.7]),
      k % 2 ? OCHER : ROSE,
    );
}

/** The mess: a long table on two feet, a bench along the hull, and one stool pulled up. */
function addMess(room: Corner, form: LandedForm): void {
  const { x, z, wide, long } = MESS;
  const top = FLOOR + 0.74;
  const thick = [0.03, 0.045, 0.075][form.weight]!;
  tableTop(room, v3(x, top, z), wide, long, 0.1, shade(WOOD, 1.06));
  for (const dz of form.weight === 2 ? [-0.48, 0, 0.48] : [-0.42, 0.42]) {
    room.add(softBox([thick, 0.68, thick * 1.6], [x, FLOOR + 0.36, z + dz], 0.012), SHIP);
    room.add(softBox([wide * 0.8, 0.045, 0.09], [x, FLOOR + 0.024, z + dz], 0.014), SHIP_DARK);
    room.add(softBox([wide * 0.8, 0.04, 0.07], [x, top - 0.055, z + dz], 0.012), SHIP_DARK);
  }
  const { from, to } = BENCH;
  const middle = (from + to) / 2;
  const seat = FLOOR + 0.36;
  room.add(softBox([0.52, 0.05, to - from], [BENCH.x - 0.02, seat - 0.03, middle], 0.014), WOOD);
  for (const dz of [from + 0.1, middle, to - 0.1])
    room.add(softBox([0.36, 0.3, 0.05], [BENCH.x + 0.02, FLOOR + 0.16, dz], 0.012), SHIP_DARK);
  for (let i = 0; i < 2; i += 1) {
    const at = lerp(from, to, (i + 0.5) / 2);
    cushion(
      room,
      [0.5, 0.14, (to - from) / 2 - 0.02],
      [BENCH.x, seat + 0.05, at],
      shade(ROSE, 1 - 0.06 * i),
    );
  }
  cushion(
    room,
    [0.12, 0.36, 0.42],
    [BENCH.x - 0.31, seat + 0.34, from + 0.32],
    CREAM,
    [0, 0, 0.32],
  );
  cushion(room, [0.12, 0.36, 0.42], [BENCH.x - 0.31, seat + 0.34, to - 0.75], OCHER, [0, 0, 0.32]);
  // Boxes of the hold below it, each with a name that rubbed off.
  for (const dz of [0.0, 0.52, 1.05])
    room.add(
      softBox([0.34, 0.24, 0.42], [BENCH.x + 0.02, FLOOR + 0.13, dz], 0.03, [0, 0.04, 0], 2),
      PALETTE.shell,
    );
  if (form.weight === 2)
    room.add(
      softBox(
        [0.4, 0.45, 0.42],
        [HOLD_STOOL[0], FLOOR + 0.225, HOLD_STOOL[1]],
        0.045,
        [0, -0.3, 0],
        3,
      ),
      PALETTE.shell,
    );
  else stool(room, v3(HOLD_STOOL[0], FLOOR, HOLD_STOOL[1]), OCHER, SHIP_DARK, 0.8);

  // Bread, cut, and what is being glued beside it, because there is one table.
  const on = (dx: number, dz: number): Vector3 => v3(x + dx, top, z + dz);
  room.add(
    softBox(
      [0.2, 0.02, 0.32],
      on(-0.12, 0.34)
        .add(v3(0, 0.01, 0))
        .toArray(),
      0.008,
    ),
    WOOD_DARK,
  );
  cushion(
    room,
    [0.13, 0.13, 0.2],
    on(-0.12, 0.37)
      .add(v3(0, 0.07, 0))
      .toArray(),
    blend(OCHER, WOOD_DARK, 0.4),
  );
  for (const dz of [0.24, 0.215])
    room.add(
      softBox(
        [0.12, 0.1, 0.014],
        on(-0.12, dz)
          .add(v3(0, 0.055, 0))
          .toArray(),
        0.005,
        [0.2, 0, 0],
      ),
      blend(CREAM, OCHER, 0.25),
    );
  mug(room, on(0.2, 0.42), CREAM);
  mug(room, on(-0.2, -0.05), ROSE);
  bowl(room, on(0.14, 0.1), 0.11, blend(PALETTE.ink, CREAM, 0.3));
  openBook(room, on(0.05, -0.36), 0.3, PALETTE.ink);
}

/** Along the other side one cooks. Doors, tap, and hob came out of the ship in one piece. */
function addGalley(home: PartBin, form: LandedForm): void {
  const room = new Corner(home, 'room');
  const top = FLOOR + 0.9;
  const [z0, z1] = [END.wall + 0.06, 0.95];
  const middle = (z0 + z1) / 2;
  const face = 0.94;
  const back = halfAt(FLOOR + 0.12);
  room.add(
    softBox([back - face, 0.76, z1 - z0], [(face + back) / 2, FLOOR + 0.48, middle], 0.014),
    SHIP,
  );
  room.add(
    softBox(
      [halfAt(top) - face + 0.06, 0.045, z1 - z0 + 0.03],
      [(face - 0.05 + halfAt(top)) / 2, top - 0.02, middle],
      0.014,
    ),
    WOOD,
  );
  const doors = 5;
  for (let i = 0; i < doors; i += 1) {
    const z = lerp(z0, z1, (i + 0.5) / doors);
    room.add(
      softBox([0.02, 0.6, (z1 - z0) / doors - 0.03], [face - 0.006, FLOOR + 0.5, z], 0.009),
      i === 1 ? ROSE : blend(SHIP, SKIN, 0.35),
    );
    room.add(
      rod(v3(face - 0.03, FLOOR + 0.7, z - 0.08), v3(face - 0.03, FLOOR + 0.7, z + 0.08), 0.011, 6),
      PALETTE.steel,
    );
  }
  // A kettle on the hob, and a tap with a neck as long as an arm.
  const on = (dz: number, x = 1.14): Vector3 => v3(x, top + 0.004, dz);
  const hob = on(0.45);
  room.add(softBox([0.32, 0.016, 0.46], hob.toArray(), 0.006), PALETTE.fitting);
  const kettle = [
    [0.075, 0.01],
    [0.105, 0.03],
    [0.1, 0.12],
    [0.06, 0.18],
    [0.02, 0.2],
  ].map(([r, y]) =>
    Array.from({ length: 18 }, (_, i) => {
      const a = (i / 18) * Math.PI * 2;
      return hob.clone().add(v3(Math.cos(a) * r!, y!, Math.sin(a) * r!));
    }),
  );
  room.add(gridSurface(kettle, { closed: true, flip: true }), OCHER);
  room.add(
    rope(
      Array.from({ length: 9 }, (_, i) => {
        const a = (i / 8) * Math.PI;
        return hob.clone().add(v3(0, 0.15 + 0.11 * Math.sin(a), 0.085 * Math.cos(a)));
      }),
      0.009,
      6,
    ),
    WOOD_DARK,
  );
  const tap = on(-0.45, 1.3);
  room.add(
    rope(
      [
        tap,
        tap.clone().add(v3(0, 0.26, 0)),
        tap.clone().add(v3(-0.06, 0.31, 0)),
        tap.clone().add(v3(-0.18, 0.27, 0)),
      ],
      0.013,
      8,
    ),
    PALETTE.steel,
  );
  // Two shelves follow the hull. What stands on them is held by a line.
  for (const [k, y] of [2.12, 2.5].entries()) {
    const out = halfAt(y + 0.18);
    const deep = 0.24;
    const [a, b] = [z0 + 0.12, z1 - 0.1];
    room.add(softBox([deep, 0.026, b - a], [out - deep / 2, y, (a + b) / 2], 0.009), WOOD);
    room.add(
      rod(v3(out - deep + 0.01, y + 0.07, a), v3(out - deep + 0.01, y + 0.07, b), 0.006, 5),
      PALETTE.steel,
    );
    const tones = [CREAM, ROSE, PALETTE.leaf, OCHER, PALETTE.ink, CREAM, PALETTE.clay, SHIP_DARK];
    const count = form.weight === 2 && k === 1 ? 4 : 9;
    for (let i = 0; i < count; i += 1) {
      const at = v3(out - 0.13, y + 0.013, lerp(a + 0.1, b - 0.1, i / 8));
      const u = (i * 0.618 + k * 0.4) % 1;
      if (u > 0.72) bowl(room, at, 0.075, tones[(i + k * 3) % 8]!);
      else
        jar(
          room,
          at,
          0.12 + 0.1 * u,
          blend(tones[(i + k * 3) % 8]!, CREAM, 0.12),
          k ? WOOD_DARK : PALETTE.steel,
        );
    }
  }
}

/** Trays of seedlings on a ladder, where the window and the lamp both reach. */
function addSeedlings(room: Corner): void {
  const [z0, z1] = [1.28, 2.2];
  for (const z of [z0, z1])
    room.add(rod(v3(1.12, FLOOR, z), v3(1.34, 2.9, z), 0.018, 8), SHIP_DARK);
  for (const [k, y] of [FLOOR + 0.42, FLOOR + 0.92, FLOOR + 1.42].entries()) {
    const x = lerp(1.12, 1.34, (y - FLOOR) / 2.1) - 0.06;
    room.add(
      softBox([0.26, 0.09, z1 - z0 + 0.04], [x, y, (z0 + z1) / 2], 0.02),
      k === 1 ? CREAM : SHIP,
    );
    room.add(
      softBox([0.21, 0.012, z1 - z0 - 0.03], [x, y + 0.045, (z0 + z1) / 2], 0.004),
      shade(WOOD_DARK, 0.5),
    );
    for (let i = 0; i < 6; i += 1)
      plant(room, v3(x, y + 0.045, lerp(z0 + 0.08, z1 - 0.08, i / 5)), {
        leaves: 6,
        height: 0.16 + 0.09 * ((i * 0.618 + k * 0.3) % 1),
        reach: 0.11,
        width: 0.028,
        droop: 0.05,
        seed: i * 1.7 + k,
      });
  }
}

/** A step of the ship's stair by the window, worn by whoever is too small to see out. */
function addLowPlace(room: Corner): void {
  const at = v3(-0.62, FLOOR, 2.02);
  room.add(softBox([0.72, 0.2, 0.42], [at.x, FLOOR + 0.1, at.z + 0.04], 0.04, [0, 0, 0], 3), OCHER);
  room.add(
    softBox([0.66, 0.012, 0.36], [at.x, FLOOR + 0.202, at.z + 0.04], 0.005),
    shade(SHIP_DARK, 0.8),
  );
  // A boat, whittled from memory, in a house that knows no sea.
  const boat = v3(0.5, WINDOW.y - WINDOW.height / 2 + 0.03, END.z - 0.2);
  const hull = [0, 0.25, 0.5, 0.75, 1].map((u) => {
    const half = 0.05 * Math.sin(Math.PI * Math.min(0.96, 0.06 + u)) ** 0.7;
    return [
      [-half, 0.055],
      [-half * 0.7, 0.012],
      [0, 0],
      [half * 0.7, 0.012],
      [half, 0.055],
      [0, 0.045],
      [-half, 0.055],
    ].map(([dz, y]) => boat.clone().add(v3(lerp(-0.13, 0.13, u), y!, dz!)));
  });
  room.add(gridSurface(hull), ROSE);
  room.add(
    rod(boat.clone().add(v3(0, 0.04, 0)), boat.clone().add(v3(0, 0.26, 0)), 0.005, 5),
    WOOD_DARK,
  );
  room.add(
    gridSurface([
      [boat.clone().add(v3(0.01, 0.25, 0)), boat.clone().add(v3(0.012, 0.25, 0))],
      [boat.clone().add(v3(0.01, 0.07, 0)), boat.clone().add(v3(0.11, 0.07, 0.02))],
    ]),
    CREAM,
  );
}

/** Bunks across the end of the hull, one above the other. */
function addBunks(home: PartBin, form: LandedForm): void {
  const snug = new Corner(home, 'snug');
  const z = END.wall - 0.92;
  snug.add(softBox([2.4, 0.04, 1.4], [0, FLOOR - 0.02, z + 0.2], 0.004), SHIP_DARK);
  for (const [y, tone] of [
    [FLOOR + 0.38, SHIP_DARK],
    [FLOOR + 1.32, ROSE],
  ] as const) {
    slab(snug, [2.2, 0.16, 0.72], [0, y, z], CREAM);
    slab(snug, [1.6, 0.13, 0.78], [0.28, y + 0.06, z], tone);
    cushion(snug, [0.5, 0.15, 0.36], [-0.8, y + 0.13, z], CREAM);
    snug.add(softBox([2.3, 0.05, 0.04], [0, y - 0.08, z + 0.36], 0.012), WOOD);
  }
  const { bunkLamp: at } = form;
  snug.add(rod(at, at.clone().setY(3.4), 0.006, 5), PALETTE.fitting);
  snug.add(
    gridSurface(
      [
        [0.03, 0.1],
        [0.06, 0.07],
        [0.12, -0.04],
      ].map(([r, y]) =>
        Array.from({ length: 18 }, (_, i) => {
          const a = (i / 18) * Math.PI * 2;
          return at.clone().add(v3(Math.cos(a) * r!, y!, Math.sin(a) * r!));
        }),
      ),
      { closed: true },
    ),
    OCHER,
  );
}

function addHatch(room: Corner, z: number): void {
  const [wide, tall] = [0.82, 1.7];
  const ring = (steps: [number, number][], color: Color, capEnd = false): void => {
    room.add(
      profileRing(
        { width: wide, height: tall, radius: 0.22, cornerSteps: 6 },
        steps,
        (px, py, pz) => v3(-1.42 + pz, FLOOR + 0.06 + tall / 2 + py, z - px),
        { orient: false, capEnd },
      ),
      color,
    );
  };
  ring(
    [
      [0.09, -0.3],
      [0.085, 0.05],
      [0, 0.06],
      [-0.012, 0.03],
    ],
    SHIP_DARK,
  );
  ring(
    [
      [-0.012, 0.03],
      [-0.06, 0.042],
      [-0.15, 0.03],
    ],
    ROSE,
    true,
  );
}

/** A tube of parachute cloth on three hoops, as long as the table. */
export const holdShade = (form: LandedForm): Vector3[][] =>
  Array.from({ length: 13 }, (_, i) => {
    const u = i / 12;
    const r = 0.115 * (i === 0 || i === 12 ? 0.8 : 1) * (1 - 0.06 * Math.sin(u * Math.PI * 4) ** 2);
    return Array.from({ length: 21 }, (__, k) => {
      const a = (k / 20) * Math.PI * 2;
      return form.up(HOLD_LAMP).add(v3(Math.cos(a) * r, Math.sin(a) * r, lerp(-0.46, 0.46, u)));
    });
  });

/** The sawn hold: one looks down its whole length, past the table, to the wall with the kite. */
export function addHold(deck: PartBin, form: LandedForm): void {
  const home = new MovedBin(deck, shiftBy(0, form.build.lift, 0));
  const tank = new MovedBin(deck, form.tank());
  const room = new Corner(home, 'room');
  const wall = END.wall - END.z + TANK.right;
  addWalls(tank, form, 'room', wall, TANK.right - 0.1);
  addWalls(tank, form, 'snug', form.left, wall);
  addShellOfRoom(home);
  addFarWall(home, form);
  addMess(room, form);
  addGalley(home, form);
  addSeedlings(room);
  addLowPlace(room);
  addBunks(home, form);
  addHatch(room, form.neckZ - 1);
  for (const dz of [-0.36, 0.36])
    room.add(
      rod(
        HOLD_LAMP.clone().add(v3(0, 0.1, dz)),
        v3(HOLD_LAMP.x, TANK.y + 1.68, HOLD_LAMP.z + dz),
        0.006,
        5,
      ),
      PALETTE.fitting,
    );
}
