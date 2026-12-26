import { type BufferGeometry, Color, Vector2, Vector3 } from 'three';
import type { HomeDescription, Point } from '../../homes/description';
import { clearOfLeaf, intoLock } from '../../homes/doorway';
import { grabRail, lampStrip, steps } from '../../kit/hard-fittings';
import { clampedWindow, doorHole, type DoorOptions, pressureDoor } from '../../kit/hard-openings';
import { crateShell } from '../../kit/hard-shell';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  type Paint,
  PartBin,
  place,
  rod,
  softBox,
  turned,
} from '../../kit/shapes';
import { addBank, bankOf } from './bank';
import type { House } from './born';
import { addCabin, addStores, cabinOf } from './cabin';
import { coursesOf } from './courses';
import { type Colors, glassOf, type LandedForm } from './form';
import { crateHeight, SMALL_SPLAY, WINDOW_SPLAY } from './form-landed';
import { from, Furnisher } from './furniture';
import { addHeld, addSkylight, addVentPipe } from './held';
import type { HungDoor } from './porch';
import { tunnel } from './reveals';
import { addBag } from './sacks';
import { addShed } from './shed';
import { addTerraces, terraced } from './terrace';
import { DEPTH } from './wall';
import { addKeeping } from './winch';

/** The crate that is now the porch: it stands through the wall, and the bank leans on it. */
const CRATE = { width: 2.02, depth: 1.9, ahead: 0.5, recess: 0.56 };
const WALL_PLATE = 0.12;
const LEAF_WIDTH = 0.98;

/** Where the crate stands: the middle of its front lip, at the height of its floor. */
function crateFront(form: LandedForm): Vector3 {
  const { at, out } = form.wall.station(form.door.s);
  return at.addScaledVector(out, CRATE.ahead).setY(form.floor);
}

const crateLeft = (form: LandedForm): number => crateFront(form).x - CRATE.width / 2;

export function addLandedHouse(
  parts: PartBin,
  form: LandedForm,
  colors: Colors,
  random: () => number,
): House {
  const { window, small, glass, about } = form;
  const heap = bankOf(form, crateLeft(form));
  const bank = terraced(heap);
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
    // Under weak weight the wall carries two windows of the ship side by side.
    mullions: about.weight === 'light' ? [0] : [],
    detail: 0.8,
    liningPaint: blend(PALETTE.wood, PALETTE.linen, 0.5),
  });
  addReveal(parts, form, colors, form.mouths[0]!, form.glassDepth, WINDOW_SPLAY - 0.15);
  small.forEach((hole, i) => {
    clampedWindow(parts, {
      at: { position: smallGlass(form, hole) },
      groups: { lining: 'den' },
      width: hole.a * 2 - 0.12,
      height: hole.b * 2 - 0.12,
      radius: form.about.plan === 0 ? 0.2 : hole.a - 0.06,
      depth: 0.46,
      stand: 0.02,
      reach: 0.12,
      innerReach: 0.12,
      detail: 0.6,
      boltPitch: 0.2,
      boltScale: 0.8,
    });
    addReveal(parts, form, colors, form.mouths[i + 1]!, SMALL_DEPTH, SMALL_SPLAY - 0.04);
  });
  const { door, lockLamp } = addPorch(parts, form);
  addLintel(parts, form);
  if (about.plan === 0 && about.weight !== 'light') addCrack(parts, form);
  if (about.plan === 1) addShed(parts, form, colors);
  if (about.plan === 0) addYard(parts, form, colors);
  addBags(parts, form);
  addBank(parts, form, bank, crateLeft(form));
  addHeld(parts, form);
  addSkylight(parts, form, bank);
  addVentPipe(parts, form, bank);
  addKeeping(parts, form, bank);
  addTerraces(parts, form, heap);
  const lantern = addCabin(parts, form, random);
  const denLamp = addStores(
    parts,
    form,
    small.map((hole) => smallGlass(form, hole)),
  );
  return { lantern, denLamp, porchLamp: porchLampOf(form), lockLamp, door };
}

const SMALL_DEPTH = 0.46;
const smallGlass = (form: LandedForm, hole: LandedForm['small'][number]): Vector3 =>
  glassOf(form.wall, hole, SMALL_DEPTH);

/** The opening as somebody cut it through the thick wall: wide outside, close to the frame inside. */
function addReveal(
  parts: PartBin,
  form: LandedForm,
  colors: Colors,
  mouth: LandedForm['small'][number],
  depth: number,
  drawn: number,
): void {
  const steps = Math.round((mouth.a + mouth.b) * 60);
  const rings = [
    [0.055, 0.02],
    [0.05, 0.0],
    [0.03, -0.004],
    [0.008, 0.014],
    [0, 0.05],
    [-drawn * 0.5, depth * 0.55],
    [-drawn, depth - 0.02],
    [-drawn - 0.02, depth + 0.03],
  ] as const;
  // The layers run on through the thickness of the wall.
  const layers = coursesOf(form, colors);
  const start = form.wall.station(0).at.x;
  const cut = (p: Vector3): Color => {
    const s = p.x - start;
    const layer = layers.find(({ high }) => high(s) > p.y);
    return layer ? blend(layer.color(s, p.y, 0), colors.worn, 0.12) : colors.worn;
  };
  parts.add('clay', tunnel(form.wall, mouth, rings, steps, 0.3), (p, normal) =>
    shade(cut(p), 0.94 + 0.12 * Math.max(0, normal.y)),
  );
}

export function porchLampOf(form: LandedForm): Vector3 {
  return crateFront(form).add(from(0, crateHeight(form.about) - 2 * WALL_PLATE - 0.1, -0.55));
}

/** Keeps the pieces of a part from the kit apart. */
class Pieces extends PartBin {
  readonly all: [group: string, geometry: BufferGeometry, paint: Paint][] = [];

  override add(group: string, geometry: BufferGeometry, paint: Paint): this {
    this.all.push([group, geometry, paint]);
    return this;
  }
}

/** Builds a door of the kit with its leaf apart: what moves when it opens a little is the leaf. */
function hangDoor(parts: PartBin, options: DoorOptions): PartBin {
  const [closed, ajar] = [1e-6, 0.4].map((open) => {
    const pieces = new Pieces();
    pressureDoor(pieces, { ...options, open });
    return pieces.all;
  });
  const leaf = new PartBin();
  closed!.forEach(([group, geometry, paint], i) => {
    const [here, there] = [geometry, ajar![i]![1]].map((one) => one.getAttribute('position'));
    let moved = 0;
    for (let k = 0; k < here!.count; k += 1)
      moved = Math.max(moved, Math.abs(here!.getZ(k) - there!.getZ(k)));
    if (moved > 0.03) leaf.add(group === 'glass' ? 'leaf-glass' : 'leaf', geometry, paint);
    else parts.add(group, geometry, paint);
  });
  return leaf;
}

function addPorch(parts: PartBin, form: LandedForm): { door: HungDoor; lockLamp: Vector3 } {
  const front = crateFront(form);
  const { width, depth, recess } = CRATE;
  const height = crateHeight(form.about);
  const middle = front.clone().add(from(0, height / 2 - WALL_PLATE, -depth / 2));
  const leaf = { width: LEAF_WIDTH, height: height - 0.6 };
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
  const hung = hangDoor(parts, {
    at: { position: [front.x, leafMiddle, front.z - recess] },
    ...leaf,
    detail: 0.6,
    hingeSide: 'left',
    leafPaint: blend(PALETTE.canvas, PALETTE.shell, 0.12),
  });
  lampStrip(parts, {
    at: { position: porchLampOf(form).add(from(0, 0.09, 0)), facing: [0, -1, 0] },
    groups: { glow: 'doorLamp' },
    length: 0.5,
  });
  grabRail(parts, {
    at: { position: [front.x + width / 2 - 0.3, front.y + 1.05, front.z - recess] },
    length: 0.5,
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
    count: 1,
    run: 0.32,
    handrail: 'none',
  });
  // Both stand on a footing of rammed soil, wherever the ground should fall away.
  for (const [wide, long, z] of [
    [1.24, 0.34, front.z + 0.16],
    [width - 0.5, 0.5, front.z - 0.3],
  ] as const)
    parts.add(
      'hard',
      softBox([wide, 0.06 - DEPTH, long], [front.x, (0.06 + DEPTH) / 2, z], 0.02),
      shade(PALETTE.shellDark, 0.8),
    );
  // Without its landing legs the crate lies on a bag. The bank holds its other side.
  addBag(
    parts,
    from(front.x + 0.8, (front.y - 0.14) / 2 - 0.02, front.z - 0.3),
    [0.42, Math.max(0.12, front.y - 0.1), 0.6],
    0,
    1,
  );
  // One leaf swings out toward whoever comes home.
  return {
    door: {
      leaf: hung,
      hinge: from(front.x - leaf.width / 2 - 0.012, 0, front.z - recess + 0.087),
      angle: -1.72,
    },
    lockLamp: addLock(parts, from(front.x, front.y, front.z - recess - 0.16), height - 0.3),
  };
}

/** The rest of the crate is the room between the doors, with what they pulled off as they came in. */
function addLock(parts: PartBin, origin: Vector3, high: number): Vector3 {
  const [half, deep] = [CRATE.width / 2 - WALL_PLATE - 0.02, 1.3];
  const kit = new Furnisher(parts, origin, 'lock');
  const side = (points: readonly (readonly [number, number, number])[], color: Color): unknown =>
    kit.add(
      gridSurface([
        [from(...points[0]!), from(...points[1]!)],
        [from(...points[3]!), from(...points[2]!)],
      ]),
      color,
    );
  const pale = PALETTE.shellInside;
  side(
    [
      [-half, 0, -deep],
      [half, 0, -deep],
      [half, high, -deep],
      [-half, high, -deep],
    ],
    pale,
  );
  side(
    [
      [-half, 0, 0],
      [-half, 0, -deep],
      [-half, high, -deep],
      [-half, high, 0],
    ],
    pale,
  );
  side(
    [
      [half, 0, -deep],
      [half, 0, 0],
      [half, high, 0],
      [half, high, -deep],
    ],
    pale,
  );
  side(
    [
      [-half, high, -deep],
      [half, high, -deep],
      [half, high, 0],
      [-half, high, 0],
    ],
    pale,
  );
  side(
    [
      [-half, 0.015, 0],
      [half, 0.015, 0],
      [half, 0.015, -deep],
      [-half, 0.015, -deep],
    ],
    shade(pale, 0.6),
  );
  // The inner door: wood, with a frame and a handle, as at the front of a house on Earth.
  const tall = Math.min(1.98, high - 0.12);
  const wood = shade(blend(PALETTE.leafDark, PALETTE.ink, 0.5), 0.6);
  kit.box(
    [0.98, tall + 0.06, 0.05],
    [-0.18, (tall + 0.06) / 2, -deep + 0.02],
    PALETTE.linen,
    0.012,
  );
  kit.box([0.84, tall, 0.05], [-0.18, tall / 2, -deep + 0.04], wood, 0.012);
  for (const [low, up] of [
    [0.12, 0.44],
    [0.52, 0.94],
  ] as const)
    kit.box(
      [0.6, tall * (up - low), 0.02],
      [-0.18, (tall * (low + up)) / 2, -deep + 0.066],
      shade(wood, 1.3),
      0.009,
    );
  kit.box([0.1, 0.022, 0.05], [0.14, 1.0, -deep + 0.1], PALETTE.wool, 0.01);
  // The crate where one sits to pull off boots, the boots, and a brush for the soil.
  kit.box(
    [0.36, 0.43, 0.7],
    [half - 0.18, 0.215, -0.55],
    blend(PALETTE.shell, PALETTE.linen, 0.2),
    0.03,
    [0, 0, 0],
    2,
  );
  for (const z of [-0.36, -0.52]) {
    kit.box([0.11, 0.26, 0.11], [half - 0.12, 0.56, z], PALETTE.canvas, 0.035, [0, 0, 0], 2);
    kit.box([0.24, 0.09, 0.115], [half - 0.18, 0.475, z], PALETTE.fitting, 0.035, [0, 0, 0], 2);
  }
  kit.box([0.06, 0.05, 0.24], [half - 0.24, 0.455, -0.76], PALETTE.wood, 0.015);
  const hook = Math.min(1.68, high - 0.3);
  kit.bar([half - 0.02, hook, -1.05], [half - 0.02, hook, -0.2], 0.018, PALETTE.wood);
  kit.drape([half - 0.07, hook, -0.98], [half - 0.07, hook, -0.62], 0.86, 2, 0.035, PALETTE.canvas);
  kit.drape([half - 0.07, hook, -0.5], [half - 0.07, hook, -0.34], 0.6, 1, 0.03, PALETTE.accent);
  const lamp = from(0, high - 0.16, -deep * 0.5);
  kit.box([0.5, 0.05, 0.14], [lamp.x, high - 0.05, lamp.z], PALETTE.linen, 0.02, [0, 0, 0], 2);
  kit.add(softBox([0.44, 0.03, 0.1], [lamp.x, high - 0.085, lamp.z], 0.012), PALETTE.linen, 'port');
  return origin.clone().add(lamp);
}

/** A piece of the hull, cut out with a torch, is let into the wall over the window. It has already sagged. */
function addLintel(parts: PartBin, form: LandedForm): void {
  const { wall, about } = form;
  const window = form.mouths[0]!;
  const half = window.a + 0.34;
  const low = window.y + window.b - 0.1;
  const high = low + (about.weight === 'heavy' && about.plan === 0 ? 0.46 : 0.36);
  const { at, right, out } = wall.station(window.s);
  const face = wall.atHeight(window.s, high).sub(at).dot(out) - 0.01;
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
    rowAt(0, 0.42),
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
}

/**
 * The gable has cracked. The air in the rooms pushes the wall outward, and nothing in a house from
 * Earth holds against that. Clamps from the ship keep the two sides together.
 */
function addCrack(parts: PartBin, form: LandedForm): void {
  const { wall, about } = form;
  const [window] = form.mouths;
  const low = window!.y + window!.b + (about.weight === 'heavy' ? 0.45 : 0.33);
  const s0 = window!.a + 0.02;
  const high = wall.shape.crest(s0 + 0.35);
  const steps = 26;
  const line = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const jag = 0.05 * Math.sin(i * 2.1) + 0.035 * Math.sin(i * 4.7 + 1);
    return {
      s: s0 + 0.42 * t + jag * (0.4 + 0.6 * t),
      y: lerp(low, high, t),
      wide: 0.008 + 0.034 * t,
    };
  });
  const side = (sign: number, lift: number, more = 0): Vector3[] =>
    line.map(({ s, y, wide }) => wall.atHeight(s + sign * (wide + more), y, lift));
  parts.add('clay', gridSurface([side(-1, 0.017), side(1, 0.017)]), new Color(0.035, 0.028, 0.024));
  // Its lower lip stands out and catches the light.
  const lit = blend(PALETTE.canvasSoil, PALETTE.clay, 0.2);
  parts.add('clay', gridSurface([side(1, 0.018), side(1, 0.02, 0.012)]), shade(lit, 1.05));
  for (const [t, tilt] of [[0.5, 0.14]] as const) {
    const { s, y } = line[Math.round(t * steps)]!;
    const spot = wall.atHeight(s, y, 0.03);
    const at = (geometry: BufferGeometry): BufferGeometry => place(geometry, spot, [-0.1, 0, tilt]);
    parts.add('hard', at(softBox([0.62, 0.09, 0.024], [0, 0, 0], 0.01)), PALETTE.shell);
    for (const dx of [-0.25, 0.25])
      parts.add('fittings', at(rod(from(dx, 0, 0.01), from(dx, 0, 0.034), 0.02, 6)), PALETTE.steel);
  }
}

/** Soil in sacks, wherever the heap would otherwise run into the way. */
function addBags(parts: PartBin, form: LandedForm): void {
  const { about } = form;
  if (about.plan === 0) return;
  const front = crateFront(form);
  const edge = front.x - CRATE.width / 2;
  // They hold the slope beside the way to the door.
  const rows = about.weight === 'heavy' ? 2 : 4;
  addBag(parts, from(edge - 0.3, -0.42, front.z + 0.85), [0.9, 0.9, 1.9], 0, 7);
  for (let row = 0; row < rows; row += 1)
    for (let i = 0; i < 3 - Math.ceil(row / 2); i += 1)
      addBag(
        parts,
        from(
          edge - 0.24 - row * 0.05,
          0.1 + row * 0.215,
          front.z + 0.22 + i * 0.62 + (row % 2) * 0.26,
        ),
        [0.68, 0.25, 0.42],
        0.03 * Math.sin(i * 3 + row),
        row * 5 + i + 20,
        Math.PI / 2 + 0.1 * Math.sin(i * 2 + row),
      );
}

/** A bench as in a garden, the lid of a crate on two blocks, although nobody sits in the sun here. */
function addYard(parts: PartBin, form: LandedForm, colors: Colors): void {
  const { wall, about, small } = form;
  if (about.weight === 'heavy') return;
  const seat = small[0]!.s + 0.1;
  const { at, out } = wall.station(seat);
  const face = wall.atHeight(seat, 0.4).sub(at).dot(out);
  const kit = new Furnisher(parts, from(at.x, 0, at.z + face), 'hard');
  kit.box([1.5, 0.055, 0.42], [0, 0.455, 0.34], shade(PALETTE.canvas, 0.86), 0.022, [0, 0, 0], 2);
  kit.box([1.38, 0.04, 0.3], [0, 0.415, 0.34], PALETTE.shellDark, 0.01);
  for (const dx of [-0.52, 0.52])
    kit.box(
      [0.28, 0.4 - DEPTH, 0.34],
      [dx, (0.4 + DEPTH) / 2, 0.34],
      colors.strata[3]!,
      0.04,
      [0, 0.08 * dx, 0],
      2,
    );
}

export function describeLanded(
  form: LandedForm,
  { denLamp, lockLamp }: { denLamp: Vector3; lockLamp: Vector3 },
): HomeDescription {
  const { glass, floor, window, small } = form;
  const at = (x: number, y: number, z: number): Point => [glass.x + x, floor + y, glass.z + z];
  const cabin = cabinOf(form);
  const [lx, ly, lz] = cabin.lamp;
  const front = crateFront(form);
  return {
    lamps: [
      { at: at(lx, ly - 0.05, lz), room: 0 },
      { at: at(cabin.left + 0.3, Math.min(1.5, cabin.high - 0.4), -2.6), room: 0 },
      { at: at(0.4, cabin.high - 0.35, cabin.back + 0.7), room: 0 },
      { at: at(-1.9, cabin.high - 0.45, -1.3), room: 0 },
      { at: at(1.1, cabin.high - 0.45, -1.2), room: 0 },
      { at: porchLampOf(form).toArray(), room: 2 },
      { at: denLamp.toArray(), room: 1 },
      { at: lockLamp.toArray(), room: 3 },
    ],
    windows: [
      { center: glass.toArray(), heading: 0, width: window.a * 2, height: window.b * 2, room: 0 },
      ...small.map((hole) => ({
        center: smallGlass(form, hole).toArray(),
        heading: 0,
        width: hole.a * 2 - 0.12,
        height: hole.b * 2 - 0.12,
        room: 1,
      })),
    ],
    stands: cabin.stands.map(({ at: [x, z], ...rest }) => ({ at: at(x, 0, z), ...rest })),
    rooms: { room: 0, den: 1, porch: 2, lock: 3 },
    shining: { lantern: 0, doorLamp: 2, port: 3 },
    door: {
      motion: 'door',
      at: [front.x, front.y, front.z - CRATE.recess],
      heading: 0,
      floorMeters: CRATE.recess,
      // Past the last step, and past the leaf, which swings toward whoever comes.
      outMeters: Math.max(CRATE.recess + 0.32, clearOfLeaf(LEAF_WIDTH)) + 0.15,
      inMeters: intoLock(1.37),
    },
  };
}
