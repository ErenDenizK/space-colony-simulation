import { type BufferGeometry, Color, Vector2, Vector3 } from 'three';
import type { ColonyObject } from '../../contract';
import type { HomeDescription, Point } from '../../homes/description';
import { clampedWindow, doorHole, pressureDoor } from '../../kit/hard-openings';
import { crateShell } from '../../kit/hard-shell';
import { grabRail, lampStrip, steps } from '../../kit/hard-fittings';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  clamp01,
  gridSurface,
  lerp,
  orientOutward,
  type PartBin,
  place,
  rod,
  rope,
  smoothstep,
  softBox,
  turned,
  webbing,
} from '../../kit/shapes';
import type { Lights } from './born';
import { addCabin, BUNK, CABIN, CABIN_LAMP, CHAIRS, TABLE } from './cabin';
import { type Colors, type Form, frameAt } from './form';
import { from, Furnisher } from './furniture';
import { drift } from './land';
import { crispTunnel, sheet } from './reveals';
import { wobble } from './wall';

const WHITE = new Color(1, 1, 1);
/** The crate that is now the porch: it stands through the wall, two thirds outside. */
export const CRATE = { width: 2.02, height: 2.46, depth: 1.7, ahead: 0.95, recess: 1.12 };
const WALL_PLATE = 0.12;

/** Where the crate stands: the middle of its front lip, at the height of its floor. */
export function crateFront(form: Form): Vector3 {
  const { at, out } = form.wall.station(form.door.s);
  return at.addScaledVector(out, CRATE.ahead).setY(form.floor);
}

export function addLandedHouse(
  parts: PartBin,
  form: Form,
  colors: Colors,
  random: () => number,
): Lights {
  const { window, small, glass, about } = form;
  clampedWindow(parts, {
    at: { position: glass },
    groups: { lining: 'room' },
    width: window.a * 2,
    height: window.b * 2,
    radius: 0.24,
    depth: 0.5,
    reach: 0.17,
    stand: 0.02,
    innerReach: 0.2,
    mullions: [0.96],
    sill: true,
    detail: 0.8,
    liningPaint: blend(PALETTE.wood, PALETTE.linen, 0.5),
  });
  for (const hole of small)
    clampedWindow(parts, {
      at: { position: frameAt(form.wall, hole) },
      groups: { lining: 'den' },
      width: hole.a * 2 - 0.12,
      height: hole.b * 2 - 0.12,
      radius: hole.a - 0.06,
      depth: 0.46,
      stand: 0.02,
      reach: 0.12,
      innerReach: 0.12,
      detail: 0.6,
      boltPitch: 0.2,
      boltScale: 0.8,
    });
  addPorch(parts, form);
  addLintel(parts, form);
  addCoping(parts, form);
  addTies(parts, form);
  addYard(parts, form, colors);
  addBank(parts, form);
  const { lantern, den } = addCabin(parts, form, random);
  for (const vent of form.vents) {
    parts.add(
      'clay',
      crispTunnel(
        form.wall,
        vent,
        [
          [0, 0],
          [-0.004, 0.5],
        ],
        28,
      ),
      shade(about.isIce ? colors.ice[1]! : colors.strata[2]!, 0.35),
    );
    parts.add('clay', sheet(form.wall, vent, 0.48, 28), new Color(0.02, 0.022, 0.026));
  }
  return { lantern, denLamp: den, porchLamp: porchLampOf(form) };
}

export function porchLampOf(form: Form): Vector3 {
  return crateFront(form).add(from(0, CRATE.height - 2 * WALL_PLATE - 0.1, -0.55));
}

function addPorch(parts: PartBin, form: Form): void {
  const front = crateFront(form);
  const { height, width, depth, recess } = CRATE;
  const middle = front.clone().add(from(0, height / 2 - WALL_PLATE, -depth / 2));
  const leaf = { width: 0.98, height: 1.86 };
  const leafMiddle = front.y + 0.07 + leaf.height / 2;
  crateShell(parts, {
    at: { position: middle },
    groups: { lining: 'porch' },
    width,
    height,
    depth,
    radius: 0.24,
    wall: WALL_PLATE,
    recess: recess + 0.08,
    back: 'none',
    hoops: [depth / 2 - 0.42],
    bulkhead: {
      at: recess,
      hole: doorHole(leaf.width, leaf.height).map((p) =>
        p.add(new Vector2(0, leafMiddle - middle.y)),
      ),
    },
  });
  pressureDoor(parts, {
    at: { position: [front.x, leafMiddle, front.z - recess] },
    ...leaf,
    detail: 0.6,
    hingeSide: 'left',
  });
  lampStrip(parts, {
    at: { position: porchLampOf(form).add(from(0, 0.09, 0)), facing: [0, -1, 0] },
    groups: { glow: 'doorLamp' },
    length: 0.5,
  });
  grabRail(parts, {
    at: { position: [front.x + width / 2 - 0.3, front.y + 1.05, front.z - recess] },
    length: 0.6,
    detail: 0.6,
  });
  // Its floor, and the last of the steps that came along with the ship.
  parts.add(
    'porch',
    softBox(
      [width - 0.3, 0.03, recess],
      [front.x, front.y + 0.0, front.z - recess / 2 - 0.02],
      0.008,
    ),
    shade(PALETTE.shellInside, 0.62),
  );
  steps(parts, {
    at: { position: [front.x, 0, front.z] },
    height: front.y,
    width: 1.24,
    count: form.about.isFrigid ? 3 : 1,
    run: 0.32,
    handrail: form.about.isFrigid ? 'both' : 'none',
  });
  // Without its landing legs the crate lies on bags.
  for (const side of [-1, 1])
    addBag(
      parts,
      from(front.x + side * 0.82, (front.y - 0.14) / 2 - 0.02, front.z - 0.34),
      [0.42, front.y - 0.1, 0.62],
      0,
      side,
    );
}

/** A piece of the hull, cut out with a torch, carries the wall over the window. It has already sagged. */
function addLintel(parts: PartBin, form: Form): void {
  const { window, wall, about } = form;
  const half = window.a + 0.62;
  const [low, high] = [
    window.y + window.b + 0.185,
    window.y + window.b + (about.weight === 'light' ? 0.45 : 0.6),
  ];
  const { at, right, out } = wall.station(window.s);
  const face = wall.atHeight(window.s, low).sub(at).dot(out);
  const rowAt = (v: number, back: number): Vector3[] =>
    Array.from({ length: 41 }, (_, i) => {
      const u = i / 40;
      const x = lerp(-half, half, u);
      const cut = 0.006 * Math.sin(i * 1.3) * (v < 0.02 || v > 0.98 ? 1 : 0);
      const sag = 0.03 * (1 - (2 * u - 1) ** 2) + 0.012 * u;
      return at
        .clone()
        .addScaledVector(right, x)
        .addScaledVector(out, face + 0.02 + 0.075 * Math.sin(Math.PI * v) - back)
        .setY(lerp(low, high, v) + cut - sag);
    });
  const vs = [0, 0.02, 0.15, 0.3, 0.45, 0.6, 0.62, 0.76, 0.78, 0.9, 0.98, 1];
  const rows = [
    rowAt(0, 0.16),
    rowAt(0, 0.012),
    ...vs.map((v) => rowAt(v, 0)),
    rowAt(1, 0.012),
    rowAt(1, 0.16),
  ];
  const cream = shade(PALETTE.canvas, 0.94);
  const stripe = PALETTE.accent;
  const paint = (r: number): Color =>
    r < 3 || r > 12 ? shade(PALETTE.fitting, 1.1) : r > 7 && r < 10 ? stripe : cream;
  for (let r = 0; r + 1 < rows.length; r += 1)
    parts.add('hard', gridSurface([rows[r]!, rows[r + 1]!]), paint(r === 7 || r === 9 ? 5 : r + 0));
  // The frames of the hull still show as two rows of rivets.
  for (let i = 0; i < 15; i += 1)
    for (const v of [0.12, 0.92]) {
      const p = rowAt(v, 0)[Math.round(1 + (i / 14) * 38)]!;
      parts.add(
        'fittings',
        place(
          turned(
            [
              [0.013, 0],
              [0.011, 0.005],
              [0.004, 0.007],
            ],
            [0, 0, 0],
            8,
          ),
          p,
          [Math.PI / 2, 0, 0],
        ),
        PALETTE.steel,
      );
    }
  if (about.weight !== 'heavy') return;
  // Nobody trusted it under this weight, so two legs of the lander stand below.
  for (const side of [-1, 1]) {
    const x = side * (window.a + 0.42);
    const foot = at
      .clone()
      .addScaledVector(right, x)
      .addScaledVector(out, face + 0.2);
    parts.add(
      'hard',
      turned(
        [
          [0.19, -0.03],
          [0.19, 0.03],
          [0.17, 0.05],
          [0.07, 0.07],
        ],
        foot.toArray(),
        22,
      ),
      PALETTE.shell,
    );
    parts.add(
      'hard',
      rod(foot.clone().setY(0.05), foot.clone().setY(1.0), 0.075, 18),
      PALETTE.shell,
    );
    parts.add(
      'hard',
      turned(
        [
          [0.09, 0],
          [0.095, 0.02],
          [0.095, 0.08],
          [0.08, 0.1],
        ],
        foot.clone().setY(0.92).toArray(),
        18,
      ),
      PALETTE.fitting,
    );
    parts.add(
      'fittings',
      rod(foot.clone().setY(1.0), foot.clone().setY(low - 0.03), 0.05, 16),
      PALETTE.steel,
    );
    parts.add(
      'hard',
      softBox([0.32, 0.035, 0.34], [foot.x, low - 0.03, foot.z - 0.06], 0.012),
      PALETTE.shell,
    );
  }
}

/** A sack filled by hand: full in the middle, flat where it lies, gathered at both ends. */
export function addBag(
  parts: PartBin,
  center: Vector3,
  size: [number, number, number],
  tilt: number,
  seed: number,
  turn = 0,
): void {
  const [length, height, depth] = size;
  const rings = 14;
  const around = 16;
  const rows = Array.from({ length: rings + 1 }, (_, i) => {
    const u = i / rings;
    const e = 2 * u - 1;
    const x = Math.sign(e) * (1 - (1 - Math.abs(e)) ** 1.7);
    const plan = Math.max(0.02, 1 - Math.abs(x) ** 3.4) ** 0.45;
    return Array.from({ length: around }, (_c, k) => {
      const t = (k / around) * Math.PI * 2;
      const [cos, sin] = [Math.cos(t), Math.sin(t)];
      const z = (depth / 2) * plan * Math.sign(cos) * Math.abs(cos) ** 0.8;
      const y =
        (height / 2) * plan ** 0.8 * Math.sign(sin) * Math.abs(sin) ** (sin < 0 ? 0.4 : 0.85);
      const lump = 0.012 * Math.sin(x * 5 + seed * 3 + t * 2) * plan;
      return from((x * length) / 2, y + lump, z + lump * cos);
    });
  });
  const cloth = shade(PALETTE.ballast, 0.9 + 0.16 * Math.abs(Math.sin(seed * 5.3)));
  const at = (geometry: BufferGeometry): BufferGeometry => place(geometry, center, [0, turn, tilt]);
  parts.add('canvas', at(orientOutward(gridSurface(rows, { closed: true }))), (_p, n) =>
    shade(cloth, n.y < -0.3 ? 0.7 : 1),
  );
  // The seam along its front.
  const seam = rows.map((row) => row[0]!.clone().add(from(0, 0.004, 0.003)));
  parts.add('canvas', at(rope(seam, 0.006, 4)), shade(PALETTE.webbing, 1.1));
}

/** Bags hold the edge of the roof down. On this slope they would slide, so straps hold the bags. */
function addCoping(parts: PartBin, form: Form): void {
  const { wall } = form;
  const { crest } = wall.shape;
  const [left, right] = edgesOf(form);
  const pitch = 0.7;
  const spotAt = (s: number): { p: Vector3; tilt: number } => {
    const tilt = Math.atan2(crest(s + 0.1) - crest(s - 0.1), 0.2);
    const { at, out } = wall.station(s);
    const face = wall
      .atHeight(s, crest(s) - 0.1)
      .sub(at)
      .dot(out);
    return { p: at.addScaledVector(out, face - 0.2).setY(crest(s) + 0.09), tilt };
  };
  const count = Math.floor((right - left - 0.1) / pitch);
  const step = (right - left - 0.1) / count;
  for (let i = 0; i < count; i += 1) {
    const { p, tilt } = spotAt(left + 0.05 + step * (i + 0.5));
    addBag(
      parts,
      p,
      [step + 0.04, 0.21 + 0.02 * Math.sin(i * 3), 0.44],
      tilt + 0.03 * Math.sin(i * 2.7),
      i + 1,
      0.05 * Math.sin(i * 1.9),
    );
  }
  for (const s of [left + step * 2 + 0.05, -0.9, 1.3, right - step * 2 - 0.05]) {
    const { at, out } = wall.station(s);
    const face = wall
      .atHeight(s, crest(s) - 0.4)
      .sub(at)
      .dot(out);
    const spot = (d: number, y: number): Vector3 =>
      at
        .clone()
        .addScaledVector(out, face + d)
        .setY(crest(s) + y);
    const path = [
      spot(-0.62, 0.05),
      spot(-0.46, 0.13),
      spot(-0.34, 0.2),
      spot(-0.2, 0.225),
      spot(-0.06, 0.205),
      spot(0.035, 0.13),
      spot(0.045, 0.02),
      spot(0.02, -0.12),
      spot(0.014, -0.5),
    ];
    const normals = path.map((_, i) =>
      from(0, i < 5 ? 1 : 0.1, [-0.5, -0.4, -0.2, 0, 0.4, 0.9, 1, 1, 1][i]!).normalize(),
    );
    parts.add('canvas', webbing(path, normals, 0.06, 0.009), PALETTE.webbing);
    const plate = spot(0.004, -0.52);
    parts.add(
      'hard',
      place(softBox([0.17, 0.2, 0.02], [0, 0, 0], 0.012), plate),
      PALETTE.shellDark,
    );
    parts.add(
      'fittings',
      rod(
        plate.clone().add(from(-0.045, 0.05, 0.022)),
        plate.clone().add(from(0.045, 0.05, 0.022)),
        0.011,
        8,
      ),
      PALETTE.steel,
    );
    for (const dx of [-0.055, 0.055])
      parts.add(
        'fittings',
        place(
          turned(
            [
              [0.012, 0],
              [0.012, 0.008],
            ],
            [0, 0, 0],
            8,
          ),
          plate.clone().add(from(dx, -0.06, 0.01)),
          [Math.PI / 2, 0, 0],
        ),
        PALETTE.steel,
      );
  }
}

export function edgesOf(form: Form): [number, number] {
  const { wall } = form;
  const turnAt = (from_: number, step: number): number => {
    let s = from_;
    while (Math.abs(wall.shape.heading(s + step)) < 0.01) s += step;
    return s;
  };
  return [turnAt(0, -0.05), turnAt(0, 0.05)];
}

/** The rods that held the shutters together left a hole in every panel, and somebody plugged them. */
function addTies(parts: PartBin, form: Form): void {
  const { wall, window, door, small, about } = form;
  if (about.isIce) return;
  const [left, right] = edgesOf(form);
  const taken = [
    { ...window, a: window.a + 0.7, b: window.b + 0.75 },
    { ...door, a: 1.25, b: 1.7 },
    ...small.map((hole) => ({ ...hole, a: hole.a + 0.2, b: hole.b + 0.2 })),
  ];
  for (let s = left + 0.45; s < right - 0.2; s += 0.98)
    for (let y = 0.63; y < wall.shape.crest(s) - 0.62; y += 0.6) {
      if (taken.some((hole) => Math.abs(s - hole.s) < hole.a && Math.abs(y - hole.y) < hole.b))
        continue;
      const p = wall.atHeight(s, y);
      parts.add(
        'hard',
        place(
          turned(
            [
              [0.034, -0.01],
              [0.034, 0.003],
              [0.026, 0.004],
              [0.024, -0.004],
              [0.002, -0.004],
            ],
            [0, 0, 0],
            12,
          ),
          p,
          [Math.PI / 2, 0, 0],
        ),
        shade(PALETTE.shellInside, 0.55),
      );
    }
}

/** What stands in front: habits from Earth that make little sense here, and are kept all the same. */
function addYard(parts: PartBin, form: Form, colors: Colors): void {
  const { wall, window, about } = form;
  const { at, out } = wall.station(window.s);
  const face = wall.atHeight(window.s, 1).sub(at).dot(out);
  const kit = new Furnisher(parts, from(at.x, 0, at.z + face), 'hard');
  // A box for flowers. Nothing grows in it, so it holds stones.
  const top = window.y - window.b - 0.36;
  kit.box([1.36, 0.19, 0.24], [-0.35, top - 0.1, 0.15], PALETTE.shell, 0.018, [0, 0, 0], 2);
  kit.box([1.3, 0.012, 0.18], [-0.35, top - 0.016, 0.15], colors.strata[0]!, 0.004);
  for (const x of [-0.85, 0.15])
    kit.box([0.05, 0.24, 0.2], [x, top - 0.22, 0.09], PALETTE.shellDark, 0.012);
  for (let i = 0; i < 8; i += 1) {
    const size = 0.05 + 0.022 * Math.abs(Math.sin(i * 7.7));
    kit.add(
      place(
        turned(
          [
            [size * 0.8, -0.01],
            [size, size * 0.45],
            [size * 0.7, size * 0.95],
            [size * 0.2, size * 1.15],
          ],
          [0, 0, 0],
          9,
        ),
        [-0.93 + i * 0.165, top - 0.014, 0.15 + 0.03 * Math.sin(i * 4)],
        [0.2 * Math.sin(i), i, 0.15],
      ),
      blend([PALETTE.shell, PALETTE.clay, PALETTE.linen][i % 3]!, colors.strata[2]!, 0.4),
      'clay',
    );
  }
  // A bench as in a garden: the lid of a crate on two blocks.
  const seat = 2.95;
  kit.box(
    [1.62, 0.055, 0.42],
    [seat, 0.455, 0.33],
    shade(PALETTE.canvas, 0.86),
    0.022,
    [0, 0, 0],
    2,
  );
  kit.box([1.5, 0.04, 0.3], [seat, 0.415, 0.33], PALETTE.shellDark, 0.01);
  for (const dx of [-0.58, 0.58])
    kit.box(
      [0.26, 0.42, 0.34],
      [seat + dx, 0.19, 0.33],
      about.isIce ? colors.ice[2]! : colors.strata[3]!,
      0.02,
      [0, 0.04 * dx, 0],
      2,
    );
  // Bags lean where the corner has started to crumble.
  const [, right] = edgesOf(form);
  const corner = wall.station(right).at;
  const stack: [number, number, number][] = [
    [-0.38, 0, 0.3],
    [0.36, 0, 0.22],
    [-0.05, 1, 0.24],
    [-0.25, 2, 0.16],
  ];
  for (const [i, [x, row, z]] of stack.entries())
    addBag(
      parts,
      from(corner.x + x, 0.13 + row * 0.23, corner.z + face + z),
      [0.72, 0.25, 0.42],
      0.03 * Math.sin(i * 3),
      i + 20,
      0.12 * Math.sin(i * 2.1),
    );
  addVentPipe(parts, form);
}

/** A pipe through the roof, with its flange from the ship and a hood against rain that never falls. */
function addVentPipe(parts: PartBin, form: Form): void {
  const x = -2.05;
  const z = -0.75;
  const y = roofAt(form, x, z);
  const at: [number, number, number] = [x, y, z];
  parts.add(
    'hard',
    turned(
      [
        [0.24, -0.1],
        [0.24, 0.03],
        [0.22, 0.05],
        [0.13, 0.06],
      ],
      at,
      24,
    ),
    PALETTE.shellDark,
  );
  parts.add(
    'hard',
    turned(
      [
        [0.1, 0],
        [0.1, 0.62],
        [0.092, 0.63],
      ],
      at,
      20,
    ),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    turned(
      [
        [0.112, 0.3],
        [0.118, 0.32],
        [0.118, 0.38],
        [0.112, 0.4],
      ],
      at,
      20,
    ),
    PALETTE.steel,
  );
  parts.add(
    'hard',
    turned(
      [
        [0.18, 0.7],
        [0.185, 0.715],
        [0.05, 0.84],
        [0.01, 0.85],
      ],
      at,
      24,
    ),
    PALETTE.shell,
  );
  for (let i = 0; i < 3; i += 1) {
    const t = i * 2.094;
    parts.add(
      'hard',
      rod(
        from(x + Math.cos(t) * 0.09, y + 0.58, z + Math.sin(t) * 0.09),
        from(x + Math.cos(t) * 0.12, y + 0.74, z + Math.sin(t) * 0.12),
        0.008,
        6,
      ),
      PALETTE.steel,
    );
  }
}

const softLess = (a: number, b: number, k: number): number => {
  const h = clamp01(0.5 + (0.5 * (b - a)) / k);
  return lerp(b, a, h) - k * h * (1 - h);
};

/** Height of the soil that lies on the house and around it. */
function roofAt(form: Form, x: number, z: number): number {
  const { wall } = form;
  const [left, right] = edgesOf(form);
  const start = wall.station(0).at.x;
  const [west, east] = [start + left, start + right];
  const inside = Math.min(east, Math.max(west, x));
  const ridge = wall.shape.crest(inside - start) + 0.03;
  const aside = Math.max(0, west - x, x - east);
  const back = Math.max(0, -3.1 - z);
  // The pitch of the roof goes on for a few steps, and then loose soil lies as it falls.
  let high = ridge - 0.055 * Math.max(0, 0.6 - z) - 0.74 * Math.hypot(back, aside);
  if (aside > 0) high = softLess(high, (0.62 - z) * 1.7, 0.6);
  return Math.max(-0.05, high + 0.06 * wobble(x * 0.7, z * 0.8) * smoothstep(0, 1.5, 0.6 - z));
}

/** The heap over the back, thrown up with shovels: a ridge like a roof, and plain slopes. */
function addBank(parts: PartBin, form: Form): void {
  const [left, right] = edgesOf(form);
  const start = form.wall.station(0).at.x;
  const [west, east] = [start + left, start + right];
  const lines = (low: number, high: number, step: number, extra: readonly number[]): number[] => {
    const count = Math.ceil((high - low) / step);
    return [...Array.from({ length: count + 1 }, (_, i) => lerp(low, high, i / count)), ...extra]
      .sort((a, b) => a - b)
      .filter((v, i, all) => i === 0 || v - all[i - 1]! > 0.004);
  };
  const xs = lines(west - 5.4, east + 5.4, 0.3, [
    west - 0.02,
    west + 0.05,
    east - 0.05,
    east + 0.02,
    start - 0.4,
  ]);
  const zs = lines(-9, 0.66, 0.3, [-0.35]);
  const rows = zs.map((z) => xs.map((x) => from(x, roofAt(form, x, z), z)));
  parts.add(
    'ground',
    gridSurface(rows, {
      flip: true,
      keep: (r, c) =>
        [rows[r]![c]!, rows[r]![c + 1]!, rows[r + 1]![c]!, rows[r + 1]![c + 1]!].some(
          (p) => p.y > -0.045,
        ),
    }),
    WHITE,
  );
  // Blown soil at the foot of the wall.
  const { at } = form.wall.station(0);
  const front = at.z;
  parts.add('ground', drift(from(west + 0.1, 0, front + 0.1), 1.3, 0.75, 0.24, 0.1), WHITE);
  parts.add('ground', drift(from(east - 0.4, 0, front + 0.15), 1.9, 0.8, 0.2, -0.05), WHITE);
  const foot = Array.from({ length: 6 }, (_, r) =>
    Array.from({ length: 49 }, (_c, c) => {
      const x = lerp(west - 0.05, east + 0.05, c / 48);
      const t = r / 5;
      return from(
        x,
        (0.1 + 0.03 * wobble(x * 1.3)) * (1 - t) ** 2.1 - 0.012 * t,
        front - 0.03 + 0.36 * t,
      );
    }),
  );
  parts.add('ground', gridSurface(foot, { flip: true }), WHITE);
}

export function describeLanded(built: ColonyObject, form: Form): HomeDescription {
  const { glass, floor, window, small, wall } = form;
  const at = (x: number, y: number, z: number): Point => [glass.x + x, floor + y, glass.z + z];
  const names = new Set<string>();
  built.root.traverse((child) => names.add(child.name));
  const [lx, ly, lz] = CABIN_LAMP;
  const [tx, tz] = TABLE;
  const front = crateFront(form);
  return {
    lamps: [
      { at: at(lx, ly - 0.05, lz), room: 0 },
      { at: at(CABIN.left + 0.25, 1.38, BUNK.z - 0.3), room: 0 },
      { at: at(0.4, 2.1, CABIN.back + 0.7), room: 0 },
      { at: at(-1.9, 2.0, -1.3), room: 0 },
      { at: at(1.1, 2.0, -1.2), room: 0 },
      { at: porchLampOf(form).toArray(), room: 2 },
    ],
    windows: [
      { center: glass.toArray(), heading: 0, width: window.a * 2, height: window.b * 2, room: 0 },
      ...small.map((hole) => ({
        center: frameAt(wall, hole).toArray(),
        heading: 0,
        width: hole.a * 2 - 0.12,
        height: hole.b * 2 - 0.12,
        room: 1,
      })),
    ],
    stands: [
      { at: at(-1.1, 0, -0.98), heading: 0.3, seated: false, task: 'plant' },
      { at: at(CHAIRS.left[0], 0, CHAIRS.left[1]), heading: 1.2, seated: true },
      { at: at(tx - 0.2, 0, tz - 0.78), heading: 0.1, seated: false, task: 'table' },
      { at: at(CHAIRS.right[0], 0, CHAIRS.right[1]), heading: -0.75, seated: true },
      { at: at(-0.15, 0, -0.98), heading: 0.1, seated: false, low: true },
      { at: at(tx - 0.85, 0, tz - 0.72), heading: 0.15, seated: false },
      { at: at(BUNK.x + 0.62, 0, BUNK.z + 0.1), heading: 0.9, seated: true },
    ],
    rooms: { room: 0, den: 1, porch: 2 },
    shining: { lantern: 0, doorLamp: 2, ...(names.has('ice') && { ice: 0 }) },
    door: [front.x, 0, front.z + 1.1],
  };
}
