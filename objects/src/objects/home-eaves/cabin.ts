import { Vector3 } from 'three';
import {
  allIn,
  bottle,
  clampedWindow,
  crateShell,
  doorHole,
  hoseReel,
  jackFoot,
  lampStrip,
  pressureDoor,
  steps,
} from '../../kit/hard-parts';
import { blend, PALETTE, shade } from '../../kit/palette';
import { clamp01, gridSurface, lerp, place, rod, rope, softBox, turned } from '../../kit/shapes';
import { addCasings, addIceCoat, addQuiltStraps, quiltTone } from './coat';
import { byWeight, type Form, type House } from './form';
import type { LitParts } from './lit';
import { cane, type Hole, holeOf, ticks } from './shapes';
import { at } from './things';
import { stone, waterJar } from './things-outside';
import { BEAM, BIRCH, ICE, SAGE, vary } from './tints';

/** Height of the cabin above its floor, and how far its belly hangs below. */
const HIGH = 2.68;
const BELLY = 0.16;
const CORNER = 0.5;
export const CRATE = { width: 1.72, height: 2.42, depth: 2.6 };

/** The pressure cabin of the ship in its padded coat, the crate that was its lock, and a veranda. */
export function addCabin(house: House, ice: LitParts): void {
  addBody(house);
  addWindows(house);
  addCasings(house);
  addIceCoat(house, ice);
  addLock(house);
  addFeet(house);
  addVeranda(house);
  addHabits(house);
}

/** How full a pad is, from 0 at its seam to 1 in its middle. */
const puff = (toSeam: number, half: number): number =>
  (1 - (1 - clamp01(toSeam / half)) ** 2) ** 0.55;

const nearest = (value: number, seams: readonly number[]): number =>
  Math.min(...seams.map((seam) => Math.abs(seam - value)));

function addBody(house: House): void {
  const { parts, form } = house;
  const { floor, wallZ, left, right, window, others, wishes } = form;
  const [bottom, top] = [floor - BELLY, floor + HIGH];
  const back = -2.35;
  const holes: Hole[] = [window, ...others].map((o) => holeOf(o, 0.03));
  const hoops = [-1.42, 1.42, ...(right > 4.2 ? [3.0] : [2.98])];
  // Quilts are narrower than the pads of the ship.
  const seams = wishes.isFrigid
    ? [left, -2.3, -1.42, -0.7, 0, 0.7, 1.42, 2.2, 2.98, right]
    : [left, ...hoops, right];
  const levels = [bottom, floor + 0.44, floor + 2.27, top];
  const xs = ticks(
    left,
    right,
    0.13,
    holes
      .flatMap(({ x0, x1 }) => [x0, x1])
      .concat(seams.slice(1, -1).flatMap((s) => [s - 0.02, s, s + 0.02])),
  );
  /** Section, counterclockwise from the bottom of the front: point and direction out. */
  const section: { z: number; y: number; nz: number; ny: number; seam: number }[] = [];
  const straight = ticks(bottom + CORNER, top - CORNER, 0.16, [
    ...holes.flatMap(({ y0, y1 }) => [y0, y1]),
    ...levels.slice(1, 3).flatMap((l) => [l - 0.02, l, l + 0.02]),
  ]);
  const corner = (cz: number, cy: number, from: number): void => {
    for (let i = 0; i <= 6; i += 1) {
      const angle = from + (i / 6) * (Math.PI / 2);
      const [nz, ny] = [Math.cos(angle), Math.sin(angle)];
      section.push({ z: cz + nz * CORNER, y: cy + ny * CORNER, nz, ny, seam: 0.3 });
    }
  };
  corner(wallZ - CORNER, bottom + CORNER, -Math.PI / 2);
  const frontFrom = section.length;
  for (const y of straight.slice(1, -1))
    section.push({ z: wallZ, y, nz: 1, ny: 0, seam: nearest(y, levels.slice(1, 3)) });
  const frontTo = section.length;
  corner(wallZ - CORNER, top - CORNER, 0);
  for (const z of [0.45, -0.1, -0.7]) section.push({ z, y: top, nz: 0, ny: 1, seam: 0.3 });
  corner(back + CORNER, top - CORNER, Math.PI / 2);
  for (const y of [...straight]
    .reverse()
    .slice(1, -1)
    .filter((_, i) => i % 2 === 0))
    section.push({ z: back, y, nz: -1, ny: 0, seam: nearest(y, levels.slice(1, 3)) });
  corner(back + CORNER, bottom + CORNER, Math.PI);

  // Pads are fuller where the cold asks for more filling.
  const full = wishes.isFrigid ? 0.17 : 0.085;
  const end = 0.42;
  const lay = (x: number, p: (typeof section)[number]): Vector3 => {
    const toEnd = Math.min(x - left, right - x);
    const inset = toEnd < end ? end - Math.sqrt(end * end - (end - toEnd) ** 2) : 0;
    const flat = Math.min(
      1,
      ...holes.map((h) => {
        const dx = Math.max(h.x0 - x, 0, x - h.x1);
        const dy = Math.max(h.y0 - p.y, 0, p.y - h.y1);
        return p.nz > 0.05 ? clamp01((Math.hypot(dx, dy) - 0.21) / 0.26) : 1;
      }),
    );
    const out =
      full * puff(nearest(x, seams), wishes.isFrigid ? 0.36 : 0.5) * puff(p.seam, 0.3) * flat -
      inset;
    return at(x, p.y + p.ny * out, p.z + p.nz * out);
  };
  const isCut = (r: number, c: number): boolean => {
    if (r < frontFrom - 1 || r >= frontTo) return false;
    const x = (xs[c]! + xs[c + 1]!) / 2;
    const y = (section[r]!.y + section[(r + 1) % section.length]!.y) / 2;
    return holes.some((h) => x > h.x0 && x < h.x1 && y > h.y0 && y < h.y1);
  };
  const loop = [...section, section[0]!];
  parts.add(
    'hard',
    gridSurface(
      loop.map((p) => xs.map((x) => lay(x, p))),
      { keep: (r, c) => !isCut(r, c) },
    ),
    wishes.isFrigid ? (p) => quiltTone(p.x, p.y, form) : SAGE,
  );
  for (const [x, flip] of [
    [left, true],
    [right, false],
  ] as const) {
    const rim = section.map((p) => lay(x, p));
    const center = at(x, (top + bottom) / 2, (wallZ + back) / 2);
    const rings = [0, 0.35, 0.7, 1].map((share) =>
      rim.map((p) => {
        const q = center.clone().lerp(p, share);
        q.x += (flip ? -1 : 1) * 0.07 * (1 - share ** 2);
        return q;
      }),
    );
    parts.add('hard', gridSurface(rings, { closed: true, flip: !flip }), SAGE);
  }
  if (wishes.isFrigid) {
    addQuiltStraps(house, hoops, section);
    return;
  }
  // Hoops of the ship hold the coat, and every one ends in a foot below.
  for (const x of hoops)
    parts.add(
      'hard',
      rope(
        section.map((p) => at(x, p.y + p.ny * 0.004, p.z + p.nz * 0.004)),
        0.024,
        6,
        true,
      ),
      PALETTE.shellDark,
    );
}

function addWindows({ parts, form }: House): void {
  const { window, others, wallZ, wallDepth } = form;
  const common = {
    groups: { lining: 'room' },
    depth: wallDepth,
    framePaint: PALETTE.shellDark,
    liningPaint: blend(PALETTE.wood, PALETTE.linen, 0.5),
  } as const;
  const { x, y, width, height, radius } = window;
  clampedWindow(parts, {
    ...common,
    at: { position: [x, y, wallZ + 0.01] },
    width,
    height,
    radius,
    innerReach: 0.13,
    sill: true,
    boltPitch: 0.27,
    detail: 0.7,
  });
  for (const o of others)
    clampedWindow(parts, {
      ...common,
      at: { position: [o.x, o.y, wallZ + 0.01] },
      width: o.width,
      height: o.height,
      radius: o.radius,
      innerReach: 0.1,
      boltPitch: 0.3,
      detail: 0.5,
    });
}

/** The crate that the cabin came with is its lock. A second one stands before it in deep cold. */
function addLock({ parts, form }: House): void {
  const { door, floor, wishes } = form;
  const middle = floor + CRATE.height / 2 - 0.12;
  const front = door.z;
  crateShell(parts, {
    at: { position: [door.x, middle, front - CRATE.depth / 2] },
    groups: { lining: 'hard' },
    width: CRATE.width,
    height: CRATE.height,
    depth: CRATE.depth,
    radius: 0.26,
    paint: blend(PALETTE.canvas, PALETTE.shell, 0.12),
    recess: 0.3,
    bulkhead: {
      at: 0.3,
      hole: doorHole(door.width, door.height, 0.24).map((p) =>
        p.clone().setY(p.y - middle + floor + 0.1 + door.height / 2),
      ),
    },
  });
  const leafY = floor + 0.1 + door.height / 2;
  pressureDoor(parts, {
    at: { position: [door.x, leafY, front - 0.3] },
    groups: { lining: 'lock' },
    width: door.width,
    height: door.height,
    radius: 0.24,
    detail: 0.75,
  });
  // What shows through the port: a small lit room with a suit on a hook.
  parts.add(
    'lock',
    softBox([1.3, 2.0, 0.04], [door.x, floor + 1.15, front - 1.75], 0.01),
    PALETTE.lining,
  );
  parts.add(
    'lock',
    softBox([0.42, 0.95, 0.24], [door.x + 0.12, floor + 1.05, front - 1.55], 0.1, [0, 0.2, 0], 2),
    PALETTE.canvas,
  );
  lampStrip(parts, {
    at: { position: [door.x, floor + 2.13, front - 0.13], facing: [0, -1, 0] },
    length: 0.5,
  });
  // The sleeve between crate and cabin.
  const [a, b] = [door.x + CRATE.width / 2 - 0.05, form.left + 0.2];
  parts.add(
    'hard',
    softBox([b - a, 2.0, 1.5], [(a + b) / 2, floor + 1.08, -0.1], 0.12, [0, 0, 0], 2),
    PALETTE.shellDark,
  );
  if (!wishes.isFrigid) return;
  // A hood of quilt over a frame: the wind stops here, and cold air stays at the feet.
  const [w, h, d] = [1.66, 2.35, 1.1];
  const rows = Array.from({ length: 8 }, (_, r) => {
    const z = front + 0.02 + (d * r) / 7;
    const swell = 0.06 * Math.sin((r / 7) * Math.PI * 2 - Math.PI / 2) ** 2;
    return Array.from({ length: 25 }, (_, i) => {
      const angle = Math.PI * (i / 24);
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const k = (Math.abs(cos) ** 5 + Math.abs(sin) ** 5) ** -0.2;
      return at(door.x - cos * k * (w / 2 + swell), floor - 0.02 + sin * k * (h + swell), z);
    });
  });
  const inner = rows.map((row) =>
    row.map((p) => at(door.x + (p.x - door.x) * 0.87, floor + (p.y - floor) * 0.93, p.z)),
  );
  parts.add('hard', gridSurface(rows, { flip: false }), PALETTE.canvas);
  parts.add('hard', gridSurface(inner, { flip: true }), PALETTE.canvasSoil);
  parts.add('hard', gridSurface([rows.at(-1)!, inner.at(-1)!]), PALETTE.webbing);
  // Its curtain is tied to one side.
  const drapeRows = Array.from({ length: 7 }, (_, r) =>
    Array.from({ length: 15 }, (_, i) => {
      const v = r / 6;
      const u = i / 14;
      const wide = lerp(0.62, 0.3, Math.sin(v * Math.PI * 0.6));
      return at(
        door.x - 0.7 + u * wide,
        floor + 2.02 - v * 1.95,
        front + d - 0.1 + 0.045 * Math.sin(u * 14),
      );
    }),
  );
  parts.add('hard', gridSurface(drapeRows, { flip: true }), PALETTE.webbing);
}

function addFeet(house: House): void {
  const { parts, form, footing } = house;
  const { floor, right, wishes, left } = form;
  const height = floor - BELLY - 0.02;
  const xs = byWeight(wishes, 2, 3, 5);
  for (let i = 0; i < xs; i += 1)
    for (const z of [0.9, -1.75])
      jackFoot(parts, {
        at: { position: [lerp(left + 0.5, right - 0.5, i / (xs - 1)), 0, z] },
        height,
        footing: footing === 'deck' ? 'deck' : footing,
        plate: byWeight(wishes, 0.3, 0.34, 0.42),
        detail: 0.5,
      });
  for (const z of [0.9, -1.75])
    parts.add(
      'hard',
      softBox(
        [right - left - 0.4, 0.12, 0.12],
        [(left + right) / 2, floor - BELLY - 0.05, z],
        0.012,
      ),
      PALETTE.shellDark,
    );
  for (const dx of [-0.6, 0.6])
    for (const z of [1.6, -0.1])
      parts.add(
        'hard',
        softBox([0.3, floor - 0.1, 0.3], [form.door.x + dx, (floor - 0.1) / 2 - 0.04, z], 0.03),
        blockTone(form),
      );
}

const blockTone = ({ wishes }: Form) => (wishes.isIce ? ICE : PALETTE.shellInside);

/** Boards as at home, a rail as at home, and steps of eighteen centimeters. */
function addVeranda(house: House): void {
  const { parts, form, random } = house;
  const { floor, hallZ, right, door, wallZ, wishes } = form;
  const from = door.x - CRATE.width / 2 - 0.18;
  const to = right + 0.35;
  const count = Math.round((to - from) / 0.165);
  const deckBack = (x: number): number =>
    x < form.left + 0.05 ? door.z + 0.04 : wallZ + Math.max(0.1, wishes.isFrigid ? 0 : form.coat);
  for (let i = 0; i < count; i += 1) {
    const x = lerp(from, to, (i + 0.5) / count);
    const back = deckBack(x);
    const trodden = Math.exp(-(((x - door.x) / 0.6) ** 2)) * 0.18;
    parts.add(
      'hard',
      softBox(
        [(to - from) / count - 0.012, 0.04, hallZ - back + 0.03],
        [x, floor - 0.02, (hallZ + back) / 2],
        0.007,
      ),
      shade(vary(blend(BIRCH, PALETTE.shellInside, 0.35), 0.07, random), 0.86 + trodden),
    );
  }
  parts.add(
    'hard',
    softBox([to - from, 0.17, 0.06], [(from + to) / 2, floor - 0.13, hallZ - 0.03], 0.012),
    BEAM,
  );
  parts.add(
    'hard',
    softBox([to - from, 0.13, 0.06], [(from + to) / 2, floor - 0.11, 1.85], 0.012),
    BEAM,
  );
  const piers = byWeight(wishes, 4, 5, 8);
  for (let i = 0; i < piers; i += 1) {
    const x = lerp(from + 0.25, to - 0.25, i / (piers - 1));
    parts.add(
      'hard',
      rod(
        at(x, 0, hallZ - 0.12),
        at(x, floor - 0.05, hallZ - 0.12),
        byWeight(wishes, 0.045, 0.055, 0.09),
        10,
      ),
      PALETTE.shellDark,
    );
    parts.add('hard', softBox([0.34, 0.12, 0.34], [x, 0.02, hallZ - 0.12], 0.03), blockTone(form));
  }
  steps(parts, {
    at: { position: [door.x, 0, hallZ] },
    height: floor,
    width: 1.25,
    handrail: wishes.weight === 2 ? 'both' : 'left',
    paint: PALETTE.shell,
  });
  // On to the path: two slabs of whatever the place gives.
  for (const [i, z] of [0.62, 1.32].entries()) {
    const reach = hallZ + (Math.ceil(floor / 0.2) - 1) * 0.3 + z;
    if (reach > 5.15) continue;
    parts.add(
      'hard',
      softBox([1.15 - i * 0.12, 0.09, 0.56], [door.x + 0.06 * i, 0.018, reach - 0.1], 0.025, [
        0,
        0.05 - i * 0.11,
        0,
      ]),
      blockTone(form),
    );
  }
  // A rail between the posts to the right of the window, where the ground is farther down.
  const railFrom = form.bays.find((x) => x > form.window.x + 1.2)!;
  const railTo = Math.min(to - 0.05, form.bays.at(-1)!);
  for (const y of [0.98, 0.55])
    parts.add(
      'hard',
      rod(at(railFrom, floor + y, form.postsZ), at(railTo, floor + y, form.postsZ), 0.024, 8),
      y > 0.9 ? BEAM : PALETTE.shellDark,
    );
}

/** Signs of people: a bench with boots, a broom, bottles, a hose, stones from walks. */
function addHabits(house: House): void {
  const { parts, form, random } = house;
  const { floor, right, window, wishes, coat } = form;
  // What stands against the wall stands against the outermost skin.
  const wallZ = form.wallZ + coat;
  const benchX = Math.min(right - 0.85, 2.75);
  const seat = floor + (wishes.weight === 2 ? 0.42 : 0.45);
  parts.add('hard', softBox([1.45, 0.045, 0.36], [benchX, seat, wallZ + 0.42], 0.014), BIRCH);
  for (const dx of [-0.6, 0.6])
    parts.add(
      'hard',
      softBox(
        [0.05, seat - floor, 0.3],
        [benchX + dx, floor + (seat - floor) / 2, wallZ + 0.42],
        0.01,
      ),
      PALETTE.shellDark,
    );
  for (const [i, [dx, size]] of (
    [
      [-0.45, 1],
      [-0.27, 1],
      [0.02, 0.72],
      [0.15, 0.72],
    ] as const
  ).entries())
    boot(
      house,
      at(benchX + dx, floor, wallZ + 0.5),
      size,
      i < 2 ? PALETTE.woodDark : PALETTE.accent,
    );
  parts.add(
    'hard',
    softBox([0.38, 0.2, 0.26], [benchX + 0.42, seat + 0.125, wallZ + 0.42], 0.03, [0, 0.12, 0]),
    PALETTE.clay,
  );
  // Broom.
  parts.add(
    'hard',
    rod(at(-2.42, floor + 0.05, wallZ + 0.38), at(-2.48, floor + 1.4, wallZ + 0.11), 0.013, 7),
    PALETTE.wood,
  );
  parts.add(
    'hard',
    softBox([0.24, 0.2, 0.07], [-2.41, floor + 0.12, wallZ + 0.36], 0.02, [-0.16, 0, 0.03]),
    PALETTE.accent,
  );
  // Stones on the sill, one from every walk.
  for (let i = 0; i < 5; i += 1)
    stone(
      house,
      at(
        window.x - 0.72 + i * 0.19 + random() * 0.05,
        window.y - window.height / 2 - 0.005,
        form.wallZ + 0.17,
      ),
      0.022 + random() * 0.018,
    );
  // Air for the lock, at the end of the cabin.
  for (const [i, dz] of [0.75, 0.3].entries())
    bottle(parts, {
      at: {
        position: [right + (coat ? 0.66 : 0.3), Math.min(0.12, floor * 0.1), dz + 0.1],
        facing: [1, 0, 0],
      },
      groups: allIn('hard'),
      height: 1.35,
      radius: 0.17,
      paint: i ? PALETTE.linen : PALETTE.canvas,
      detail: 0.6,
    });
  hoseReel(parts, {
    at: {
      position: [form.door.x - CRATE.width / 2 - 0.02, floor + 1.25, form.door.z - 0.75],
      facing: [-1, 0, 0],
    },
    groups: allIn('hard'),
    detail: 0.55,
  });
  // Lamp on a wire in the middle of the veranda.
  const hook = form.bays.length === 4 ? 3.3 : 2.4;
  const high = form.roof.heightAt(hook, 2.7, -0.1);
  const low = floor + 2.12;
  parts.add('hard', rod(at(hook, low + 0.12, 2.7), at(hook, high, 2.7), 0.006, 5), PALETTE.ink);
  parts.add(
    'hard',
    turned(
      [
        [0.02, 0.17],
        [0.05, 0.14],
        [0.15, 0.03],
        [0.155, 0.02],
      ],
      [hook, low, 2.7],
      18,
    ),
    PALETTE.shell,
  );
  parts.add(
    'glow',
    turned(
      [
        [0.02, -0.045],
        [0.05, -0.02],
        [0.05, 0.03],
        [0.02, 0.05],
      ],
      [hook, low, 2.7],
      12,
    ),
    PALETTE.linen,
  );
  // A gutter: at home rain was sweet water.
  if (wishes.isIce || wishes.isFrigid) return;
  if (wishes.weight !== 0) {
    const reach = form.roof.reach - 0.02;
    const path = ticks(-reach, reach, 0.6).map((x) =>
      form.roof.at(x, -0.012, -0.13).add(at(0, 0, 0.03)),
    );
    parts.add('hard', cane(path, 0.052, 8, 1), PALETTE.steel);
    const down = path[0]!.clone().add(at(0.12, 0, 0));
    parts.add(
      'hard',
      cane(
        [
          down,
          down.clone().add(at(0, -0.3, -0.03)),
          at(down.x, 1.5, down.z - 0.35),
          at(down.x, 1.02, down.z - 0.35),
        ],
        0.032,
        8,
      ),
      PALETTE.steel,
    );
    barrel(house, at(down.x, 0, down.z - 0.35));
  } else waterJar(house, at(right + 0.55, 0, 2.3), 0.62, PALETTE.canvasSoil);
}

function barrel({ parts }: House, foot: Vector3): void {
  parts.add(
    'hard',
    turned(
      [
        [0.29, 0],
        [0.31, 0.02],
        [0.31, 0.3],
        [0.325, 0.31],
        [0.325, 0.34],
        [0.31, 0.35],
        [0.31, 0.62],
        [0.325, 0.63],
        [0.325, 0.66],
        [0.31, 0.67],
        [0.31, 0.92],
        [0.33, 0.93],
        [0.33, 0.96],
        [0.28, 0.96],
        [0.27, 0.8],
      ],
      foot.toArray(),
      22,
    ),
    PALETTE.shell,
  );
}

function boot({ parts }: House, foot: Vector3, size: number, color: typeof BEAM): void {
  const k = size;
  parts.add(
    'hard',
    softBox(
      [0.1 * k, 0.09 * k, 0.27 * k],
      [foot.x, foot.y + 0.055 * k, foot.z + 0.03 * k],
      0.035 * k,
      [0, 0, 0],
      2,
    ),
    color,
  );
  parts.add(
    'hard',
    softBox([0.115 * k, 0.025, 0.29 * k], [foot.x, foot.y + 0.014, foot.z + 0.03 * k], 0.01),
    PALETTE.rubber,
  );
  parts.add(
    'hard',
    place(
      turned(
        [
          [0.055 * k, 0],
          [0.062 * k, 0.24 * k],
          [0.068 * k, 0.26 * k],
          [0.05 * k, 0.26 * k],
          [0.045 * k, 0.1 * k],
        ],
        [0, 0, 0],
        12,
      ),
      at(foot.x, foot.y + 0.07 * k, foot.z - 0.05 * k),
      [0.03, 0, 0.02],
    ),
    color,
  );
}
