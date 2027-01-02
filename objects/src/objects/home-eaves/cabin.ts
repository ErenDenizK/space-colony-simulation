import { SphereGeometry, Vector3 } from 'three';
import {
  allIn,
  bottle,
  clampedWindow,
  crateShell,
  doorHole,
  hoseReel,
  jackFoot,
  steps,
} from '../../kit/hard-parts';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  clamp01,
  gridSurface,
  lerp,
  PartBin,
  place,
  rod,
  rope,
  softBox,
  turned,
} from '../../kit/shapes';
import { addBackPort, addWash } from './back';
import { addCasings, addIceCoat, addQuiltStraps, quiltTone } from './coat';
import { hungPressureDoor } from './door';
import { byWeight, DEEP, type Form, type House, type Opening, type Span } from './form';
import type { LitParts } from './lit';
import { addLoft, QUILT } from './loft';
import { addLockRoom } from './lock-room';
import { cane, type Hole, holeOf, ticks } from './shapes';
import { at } from './things';
import { stone, waterJar } from './things-outside';
import { BEAM, BIRCH, ICE, SAGE, vary } from './tints';

/** Height of the cabin above its floor, and how far its belly hangs below. */
const HIGH = 2.68;
const BELLY = 0.16;
const CORNER = 0.5;
const CRATE = { width: 1.72, height: 2.42, depth: 2.6 };

/** One pressure cabin: where it stands, and the windows in its front. */
export interface Hull extends Span {
  windows: Opening[];
}

/** One long cabin, or two short ones. */
function hullsOf({ left, right, second, window, others }: Form): Hull[] {
  const isWithin = ({ from, to }: Span, { x }: Opening): boolean => x > from && x < to;
  const first = { from: left, to: right };
  return [first, ...(second ? [second] : [])].map((span) => ({
    ...span,
    windows: [window, ...others].filter((o) => isWithin(span, o)),
  }));
}

/** The pressure cabin of the ship in its padded coat, the crate that was its lock, and a veranda. */
export function addCabin(house: House, lit: { screens: LitParts; ice: LitParts }): void {
  const { form } = house;
  const hulls = hullsOf(form);
  for (const hull of hulls) {
    addBody(house, hull);
    addFeet(house, hull);
  }
  addWindows(house);
  addCasings(house);
  addIceCoat(house, lit.ice, hulls);
  addLock(house);
  addVeranda(house);
  addHabits(house);
  // Seen from behind, somebody is at home as well.
  for (const x of form.second ? [-1.2, 4.15] : [-1.7, 2.3])
    addBackPort(house, lit.screens, at(x, form.floor + 1.5, BACK));
  if (!form.wishes.isFrigid) addWash(house);
  addLoft(house, form.floor + HIGH);
  if (form.second) addHammock(house, { from: form.right, to: form.second.from });
}

/** Where the cabins end behind. */
const BACK = -2.35;

/** How full a pad is, from 0 at its seam to 1 in its middle. */
const puff = (toSeam: number, half: number): number =>
  (1 - (1 - clamp01(toSeam / half)) ** 2) ** 0.55;

const nearest = (value: number, seams: readonly number[]): number =>
  Math.min(...seams.map((seam) => Math.abs(seam - value)));

function addBody(house: House, { from: left, to: right, windows }: Hull): void {
  const { parts, form } = house;
  const { floor, wallZ, window, wishes } = form;
  const [bottom, top] = [floor - BELLY, floor + HIGH];
  const back = BACK;
  const holes: Hole[] = windows.map((o) => holeOf(o, 0.03));
  const isWithin = (x: number): boolean => x > left + 0.55 && x < right - 0.55;
  // Hoops pass beside the windows, one on each side of the large one.
  const hoops = windows.includes(window)
    ? [window.x - 1.47, window.x + 1.37, window.x + 3.35].filter(isWithin)
    : [];
  // Quilts are narrower than the pads of the ship.
  const seams = wishes.isFrigid
    ? [left, ...ticks(left, right, 0.74).slice(1, -1), right]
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
    // A pressed plateau inside a soft rim, so that the end of a cabin is not a flat lid.
    const rings = [
      [0, 0.05],
      [0.9, 0.05],
      [0.93, 0.03],
      [0.955, 0.004],
      [1, 0],
    ].map(([share, out]) =>
      rim.map((p) => {
        const q = center.clone().lerp(p, share!);
        q.x += (flip ? -1 : 1) * out!;
        return q;
      }),
    );
    parts.add('hard', gridSurface(rings, { closed: true, flip }), wishes.isFrigid ? QUILT : SAGE);
  }
  if (wishes.isFrigid) {
    addQuiltStraps(house, hoops.length ? hoops : [left + 0.55, right - 0.55], section);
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
function addLock(house: House): void {
  const { parts, form, hinged } = house;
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
  const leaf = new PartBin();
  hungPressureDoor(parts, leaf, {
    at: { position: [door.x, leafY, front - 0.3] },
    width: door.width,
    height: door.height,
    radius: 0.24,
    detail: 0.75,
  });
  // The pin of the kit's hinges. The leaf comes to rest beside the rim of the crate.
  hinged.push({
    name: 'leaf',
    parts: leaf,
    pin: at(door.x - door.width / 2 - 0.012, 0, front - 0.3 + 0.087),
    turn: -1.72,
    from: 0,
    to: 1,
  });
  addLockRoom(house, {
    x: door.x,
    half: 0.7,
    low: floor + 0.09,
    high: floor + 2.12,
    front: front - 0.44,
    back: front - 1.95,
    skin: PALETTE.lining,
    hatch: SAGE,
  });
  addDoorLamp(house);
  // The sleeve between crate and cabin.
  const [a, b] = [door.x + CRATE.width / 2 - 0.05, form.left + 0.2];
  parts.add(
    'hard',
    softBox([b - a, 2.0, 1.5], [(a + b) / 2, floor + 1.08, -0.1], 0.12, [0, 0, 0], 2),
    PALETTE.webbing,
  );
  // Hoops keep the sleeve open where no wall does.
  for (const share of [0.36, 0.6])
    parts.add(
      'hard',
      softBox([0.07, 2.08, 1.58], [lerp(a, b, share), floor + 1.08, -0.1], 0.03),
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

/** Where the lamp over the door of the ship shines from: out on an arm, clear of the leaf. */
export const doorLampOf = ({ door, floor, wishes }: Form): Vector3 =>
  at(door.x, floor + (wishes.isFrigid ? 2.02 : 2.16), door.z + (wishes.isFrigid ? 1.3 : 0.36));

/** A bulb in a shade, large enough that one finds the door by it from the street. */
function addDoorLamp({ parts, form }: House): void {
  const lamp = doorLampOf(form);
  const arm = at(lamp.x, lamp.y + 0.19, lamp.z);
  parts.add('hard', rod(arm, at(arm.x, arm.y, form.door.z - 0.06), 0.018, 8), PALETTE.shellDark);
  parts.add(
    'hard',
    turned(
      [
        [0.03, 0.22],
        [0.06, 0.17],
        [0.19, 0.06],
        [0.2, 0.045],
        [0.18, 0.05],
        [0.05, 0.14],
      ],
      lamp.toArray(),
      16,
    ),
    PALETTE.shell,
  );
  parts.add(
    'glow',
    new SphereGeometry(0.095, 10, 8).translate(lamp.x, lamp.y + 0.05, lamp.z),
    PALETTE.linen,
  );
}

/** Few blocks, wide enough that one sees them carry. The jacks of the ship level the cabin on them. */
function addFeet(house: House, { from: left, to: right }: Hull): void {
  const { parts, form, footing } = house;
  const { floor, wishes } = form;
  const block = wishes.isFrigid ? floor - 0.55 : 0.16;
  const height = floor - BELLY - 0.02 - block;
  const xs = right - left < 4 ? 2 : byWeight(wishes, 2, 3, 4);
  const wide = byWeight(wishes, 0.62, 0.72, 0.92);
  for (let i = 0; i < xs; i += 1)
    for (const z of [0.9, -1.75]) {
      const x = lerp(left + 0.62, right - 0.62, i / (xs - 1));
      parts.add(
        'hard',
        softBox([wide, block - DEEP, 0.7], [x, (block + DEEP) / 2, z], 0.05, [0, 0, 0], 2),
        blockTone(form),
      );
      jackFoot(parts, {
        at: { position: [x, block, z] },
        height,
        footing: footing === 'deck' ? 'deck' : footing,
        plate: byWeight(wishes, 0.3, 0.34, 0.42),
        detail: 0.5,
      });
    }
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
  if (left !== form.left) return;
  for (const z of [1.6, -0.1])
    parts.add(
      'hard',
      softBox([1.5, floor - 0.14 - DEEP, 0.4], [form.door.x, (floor - 0.14 + DEEP) / 2, z], 0.03),
      blockTone(form),
    );
}

const blockTone = ({ wishes }: Form) => (wishes.isIce ? ICE : PALETTE.shellInside);

/** Stone that boots and mud have darkened. */
const treadTone = (form: Form) => shade(blockTone(form), form.wishes.isIce ? 0.9 : 0.62);

/** Boards as at home, a rail as at home, and steps of eighteen centimeters. */
function addVeranda(house: House): void {
  const { parts, form, random } = house;
  const { floor, hallZ, right, second, door, wallZ, wishes } = form;
  const from = door.x - CRATE.width / 2 - 0.18;
  const to = (second?.to ?? right) + 0.35;
  const count = Math.round((to - from) / 0.165);
  const isPassage = (x: number): boolean => !!second && x > right + 0.05 && x < second.from - 0.05;
  const deckBack = (x: number): number =>
    x < form.left + 0.05
      ? door.z + 0.04
      : isPassage(x)
        ? BACK
        : wallZ + Math.max(0.1, wishes.isFrigid ? 0 : form.coat);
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
  const piers = byWeight(wishes, 3, 4, 6);
  const spots = Array.from({ length: piers }, (_, i): [number, number] => [
    lerp(from + 0.3, to - 0.3, i / (piers - 1)),
    hallZ - 0.16,
  ]);
  if (second) for (const x of [right + 0.2, second.from - 0.2]) spots.push([x, BACK + 0.2]);
  for (const [x, z] of spots) {
    const wide = byWeight(wishes, 0.34, 0.38, 0.48);
    // Those in front stand a little proud of the skirt.
    const [low, front] = [floor - 0.2, z > 0 ? hallZ + 0.01 - wide / 2 : z];
    parts.add(
      'hard',
      softBox([wide, low - DEEP, wide], [x, (low + DEEP) / 2, front], 0.03),
      treadTone(form),
    );
  }
  // Boards below the deck go on into the ground, so that no slope leaves it in the air.
  // The last one is as tall as all the earth it stands in.
  const board = 0.2;
  const top = floor - 0.24;
  const rows = Math.ceil((top + 0.25) / board);
  for (let i = 0; i <= rows; i += 1) {
    const upper = top - board * i;
    const high = (i < rows ? board : upper - DEEP) - 0.022;
    const y = upper - 0.011 - high / 2;
    const tone = vary(shade(BEAM, 0.72), 0.08, random);
    parts.add(
      'hard',
      softBox([to - from - 0.08, high, 0.03], [(from + to) / 2, y, hallZ - 0.06], 0.009),
      tone,
    );
    for (const x of [from + 0.05, to - 0.05])
      parts.add('hard', softBox([0.03, high, 1.62], [x, y, hallZ - 0.87], 0.009), tone);
  }
  // The cheeks of the stairs stand on a sill in the ground.
  const run = (Math.ceil(floor / 0.2) - 1) * 0.3;
  parts.add(
    'hard',
    softBox([1.5, 0.05 - DEEP, run + 0.1], [door.x, (0.05 + DEEP) / 2, hallZ + run / 2], 0.02),
    treadTone(form),
  );
  steps(parts, {
    at: { position: [door.x, 0, hallZ] },
    height: floor,
    width: 1.25,
    handrail: wishes.weight === 2 ? 'both' : 'left',
    paint: PALETTE.shell,
  });
  // Before the last step lie two slabs side by side, close against its sill.
  const landing = hallZ + run + 0.4;
  if (landing < 4.5)
    for (const [dx, wide, long, top, turn] of [
      [-0.36, 0.78, 0.68, 0.075, 0.05],
      [0.43, 0.7, 0.6, 0.045, -0.07],
    ] as const)
      parts.add(
        'hard',
        softBox(
          [wide, top - DEEP, long],
          [door.x + dx, (top + DEEP) / 2, landing + 0.02 * dx],
          0.035,
          [0, turn, 0],
        ),
        shade(treadTone(form), 1 + 0.1 * dx),
      );
  // A rail between the posts to the right of the window, where the ground is farther down.
  const railFrom = form.posts.find((x) => x > (second?.from ?? form.window.x + 1.2))!;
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
  const { floor, right, left, second, window, wishes, coat } = form;
  const end = second?.to ?? right;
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
  const broom = left + (second ? 0.14 : 0.62);
  parts.add(
    'hard',
    rod(
      at(broom, floor + 0.05, wallZ + 0.38),
      at(broom - 0.06, floor + 1.4, wallZ + 0.11),
      0.013,
      7,
    ),
    PALETTE.wood,
  );
  parts.add(
    'hard',
    softBox([0.24, 0.2, 0.07], [broom + 0.01, floor + 0.12, wallZ + 0.36], 0.02, [-0.16, 0, 0.03]),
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
        position: [end + (coat ? 0.66 : 0.3), 0.08, dz + 0.1],
        facing: [1, 0, 0],
      },
      groups: allIn('hard'),
      height: 1.35,
      radius: 0.17,
      paint: i ? PALETTE.linen : PALETTE.canvas,
      detail: 0.6,
    });
  // The bottles stand on a slab.
  parts.add(
    'hard',
    softBox([0.42, 0.08 - DEEP, 0.95], [end + (coat ? 0.66 : 0.3), (0.08 + DEEP) / 2, 0.62], 0.03),
    blockTone(form),
  );
  hoseReel(parts, {
    at: {
      position: [form.door.x - CRATE.width / 2 - 0.02, floor + 1.25, form.door.z - 0.75],
      facing: [-1, 0, 0],
    },
    groups: allIn('hard'),
    detail: 0.55,
  });
  // Lamp on a wire in the middle of the veranda.
  const hook = second ? (right + second.from) / 2 : 3.6;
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
    groundSlab(house, down.x, down.z - 0.35, 0.72);
    barrel(house, at(down.x, 0.06, down.z - 0.35));
  } else {
    groundSlab(house, end + 0.6, 2.3, 0.6);
    waterJar(house, at(end + 0.6, 0.06, 2.3), 0.62, PALETTE.canvasSoil);
  }
}

/** A slab for whatever stands beside the house. */
function groundSlab({ parts, form }: House, x: number, z: number, wide: number): void {
  parts.add(
    'hard',
    softBox([wide, 0.06 - DEEP, wide], [x, (0.06 + DEEP) / 2, z], 0.03, [0, 0.1, 0], 2),
    blockTone(form),
  );
}

/**
 * The passage is the best room of the house: it has the wind, the light from both sides, and no
 * walls. How deep a hammock hangs says how much a body weighs here.
 */
function addHammock({ parts, form, random }: House, { from, to }: Span): void {
  const { floor, wishes } = form;
  const [a, b] = [from + 0.06, to - 0.06];
  const z = -0.35;
  const high = floor + byWeight(wishes, 1.55, 1.5, 1.45);
  const sag = byWeight(wishes, 0.42, 0.78, 1.02);
  const wide = 0.92;
  const lines = 15;
  const tones = [PALETTE.wool, PALETTE.linen, PALETTE.accent, PALETTE.linen, PALETTE.ink];
  const line = (u: number, v: number): Vector3 => {
    const side = (v - 0.5) * wide * Math.sin(u * Math.PI) ** 0.5;
    const deep = sag * (1 - (2 * u - 1) ** 2) * (1 - 0.32 * (2 * v - 1) ** 2);
    return at(lerp(a, b, u), high - deep, z + side);
  };
  const us = ticks(0.13, 0.87, 0.06);
  for (let i = 0; i < 9; i += 1)
    parts.add(
      'hard',
      gridSurface([i, i + 0.5, i + 1].map((k) => us.map((u) => line(u, k / 9)))),
      vary(tones[i % 5]!, 0.05, random),
    );
  for (let i = 0; i <= lines; i += 5)
    for (const [u, knot] of [
      [0.13, a],
      [0.87, b],
    ] as const)
      parts.add('hard', rod(at(knot, high, z), line(u, i / lines), 0.007, 5), PALETTE.rope);
  // Two bulbs over it. At night one sees from the hill, through the roof, whether somebody lies there.
  for (const [i, dz] of [0.35, -0.75].entries()) {
    const bulb = at(lerp(from, to, 0.4 + 0.2 * i), floor + 2.32, z + dz);
    parts.add('glow', new SphereGeometry(0.06, 14, 10).translate(...bulb.toArray()), PALETTE.linen);
    parts.add(
      'hard',
      rod(bulb, at(bulb.x, form.roof.heightAt(bulb.x, bulb.z), bulb.z), 0.006, 5),
      PALETTE.ink,
    );
  }
  for (const x of [from - 0.02, to + 0.02])
    parts.add('hard', softBox([0.1, 0.16, 0.16], [x, high, z], 0.02), PALETTE.shellDark);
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
