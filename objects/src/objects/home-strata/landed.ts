import { type BufferGeometry, Color, Vector2, Vector3 } from 'three';
import type { ColonyObject } from '../../contract';
import type { HomeDescription, Point } from '../../homes/description';
import { grabRail, lampStrip, steps } from '../../kit/hard-fittings';
import { clampedWindow, doorHole, pressureDoor } from '../../kit/hard-openings';
import { crateShell } from '../../kit/hard-shell';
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
  softBox,
  turned,
} from '../../kit/shapes';
import { addBank, type Bank, bankOf, PIPE } from './bank';
import type { Lights } from './born';
import { addCabin, cabinOf } from './cabin';
import {
  type Colors,
  coursesOf,
  crateHeight,
  type Form,
  glassOf,
  liftJoints,
  SMALL_SPLAY,
  WINDOW_SPLAY,
} from './form';
import { from, Furnisher } from './furniture';
import { addIce, crispTunnel, sheet, tunnel } from './reveals';

/** The crate that is now the porch: it stands through the wall, and the bank leans on it. */
const CRATE = { width: 2.02, depth: 1.9, ahead: 0.5, recess: 1.12 };
const WALL_PLATE = 0.12;

/** Where the crate stands: the middle of its front lip, at the height of its floor. */
function crateFront(form: Form): Vector3 {
  const { at, out } = form.wall.station(form.door.s);
  return at.addScaledVector(out, CRATE.ahead).setY(form.floor);
}

const crateLeft = (form: Form): number => crateFront(form).x - CRATE.width / 2;

export function addLandedHouse(
  parts: PartBin,
  form: Form,
  colors: Colors,
  random: () => number,
): Lights {
  const { window, small, glass, about } = form;
  const bank = bankOf(form, crateLeft(form));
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
      radius: hole.a - 0.06,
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
  addPorch(parts, form);
  if (about.weight === 'light') addShade(parts, form);
  else addLintel(parts, form);
  addBearerHoles(parts, form, colors);
  if (about.weight !== 'light') addCrack(parts, form);
  if (about.weight === 'usual') addShores(parts, form);
  addYard(parts, form, colors);
  addBags(parts, form, bank);
  addBank(parts, form, bank, crateLeft(form));
  addVentPipe(parts, bank);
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

const SMALL_DEPTH = 0.46;
const smallGlass = (form: Form, hole: Form['small'][number]): Vector3 =>
  glassOf(form.wall, hole, SMALL_DEPTH);

/** The opening as somebody cut it through the thick wall: wide outside, close to the frame inside. */
function addReveal(
  parts: PartBin,
  form: Form,
  colors: Colors,
  mouth: Form['small'][number],
  depth: number,
  drawn: number,
): void {
  const { isIce } = form.about;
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
  if (isIce) {
    // Cut ice is thinnest beside the frame, so the light of the room is strongest there.
    const face = form.wall.atHeight(mouth.s, mouth.y).z;
    addIce(form, tunnel(form.wall, mouth, rings, steps, 0.3), colors.ice[3]!, (p) =>
      lerp(mouth.a > 0.8 ? 0.72 : 0.5, 0.95, clamp01((face - p.z) / depth)),
    );
    return;
  }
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

export function porchLampOf(form: Form): Vector3 {
  return crateFront(form).add(from(0, crateHeight(form.about) - 2 * WALL_PLATE - 0.1, -0.55));
}

function addPorch(parts: PartBin, form: Form): void {
  const front = crateFront(form);
  const { width, depth, recess } = CRATE;
  const height = crateHeight(form.about);
  const middle = front.clone().add(from(0, height / 2 - WALL_PLATE, -depth / 2));
  const leaf = { width: 0.98, height: height - 0.6 };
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
    leafPaint: blend(PALETTE.canvas, PALETTE.shell, 0.12),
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
  // Without its landing legs the crate lies on a bag. The bank holds its other side.
  addBag(
    parts,
    from(front.x + 0.8, (front.y - 0.14) / 2 - 0.02, front.z - 0.3),
    [0.42, Math.max(0.12, front.y - 0.1), 0.6],
    0,
    1,
  );
}

/** A piece of the hull, cut out with a torch, is let into the wall over the window. It has already sagged. */
function addLintel(parts: PartBin, form: Form): void {
  const { wall, about } = form;
  const window = form.mouths[0]!;
  const half = window.a + 0.34;
  const low = window.y + window.b - 0.1;
  const high = low + (about.weight === 'heavy' ? 0.5 : 0.36);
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
 * Under weak weight a sheet of the hull hangs on three thin rods, far out over all windows. It is as
 * long as the piece that they cut, and nobody asked against what: there is no rain.
 */
function addShade(parts: PartBin, form: Form): void {
  const { wall, mouths } = form;
  const [window] = mouths;
  const [from_, to] = [-window!.a - 0.35, 4.05];
  const y = window!.y + window!.b + 0.26;
  const reach = 1.35;
  const { at, right, out } = wall.station(0);
  const face = wall.atHeight(0, y).sub(at).dot(out);
  const spot = (s: number, high: number, away: number): Vector3 =>
    at
      .clone()
      .addScaledVector(right, s)
      .addScaledVector(out, face + away)
      .setY(high);
  const rowAt = (t: number, drop: number): Vector3[] =>
    Array.from({ length: 33 }, (_, i) => {
      const u = i / 32;
      const s = lerp(from_, to, u);
      const cut = t > 0.99 ? 0.012 * Math.sin(i * 1.7) : 0;
      return spot(
        s,
        y + 0.34 * Math.sin(t * 1.35) - 0.3 * t * t - drop - 0.05 * Math.sin(Math.PI * u) * t,
        -0.12 + (reach + 0.12) * t + cut,
      );
    });
  const ts = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 1];
  const cream = shade(PALETTE.canvas, 0.94);
  parts.add('hard', gridSurface(ts.map((t) => rowAt(t, 0))), (p) =>
    p.x > 3.3 + at.x && p.x < 3.62 + at.x ? PALETTE.accent : cream,
  );
  parts.add(
    'hard',
    gridSurface(
      ts.map((t) => rowAt(t, 0.024)),
      { flip: true },
    ),
    shade(cream, 0.8),
  );
  parts.add('hard', gridSurface([rowAt(1, 0), rowAt(1, 0.024)]), PALETTE.fitting);
  for (const c of [0, 32])
    parts.add(
      'hard',
      gridSurface([ts.map((t) => rowAt(t, 0)[c]!), ts.map((t) => rowAt(t, 0.024)[c]!)], {
        flip: c === 0,
      }),
      PALETTE.fitting,
    );
  // The frames of the hull are still on it.
  for (const u of [0.02, 0.26, 0.5, 0.74, 0.98]) {
    const i = Math.round(u * 32);
    parts.add(
      'hard',
      rope(
        ts.map((t) => rowAt(t, 0.045)[i]!),
        0.022,
        6,
      ),
      PALETTE.shellDark,
    );
  }
  for (const u of [0.02, 0.5, 0.98]) {
    const tip = rowAt(0.88, -0.01)[Math.round(u * 32)]!;
    const s = lerp(from_, to, u);
    const high = Math.min(y + 1.25, wall.shape.crest(s) - 0.35);
    const root = wall.atHeight(s, high);
    parts.add('fittings', rod(root, tip, 0.012, 8), PALETTE.steel);
    addPlate(parts, form, s, high, 0.13);
  }
}

/** A plate from the ship with one bolt, as on the walls of old houses that a rod holds together. */
function addPlate(parts: PartBin, form: Form, s: number, y: number, size: number): void {
  const spot = form.wall.atHeight(s, y);
  parts.add(
    'hard',
    place(softBox([size * 2, size * 2, 0.03], [0, 0, 0], 0.012), spot, [-0.08, 0, 0.785]),
    PALETTE.shellDark,
  );
  parts.add(
    'fittings',
    rod(spot.clone(), spot.clone().add(from(0, 0, 0.045)), size * 0.24, 6),
    PALETTE.steel,
  );
}

/**
 * The gable has cracked. The air in the rooms pushes the wall outward, and nothing in a house from
 * Earth holds against that. Clamps from the ship keep the two sides together.
 */
function addCrack(parts: PartBin, form: Form): void {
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
  if (!about.isIce)
    parts.add('clay', gridSurface([side(1, 0.018), side(1, 0.02, 0.012)]), shade(lit, 1.05));
  for (const [t, tilt] of about.weight === 'heavy'
    ? ([[0.5, 0.2]] as const)
    : ([
        [0.3, 0.12],
        [0.68, -0.1],
      ] as const)) {
    const { s, y } = line[Math.round(t * steps)]!;
    const spot = wall.atHeight(s, y, 0.03);
    const at = (geometry: BufferGeometry): BufferGeometry => place(geometry, spot, [-0.1, 0, tilt]);
    parts.add('hard', at(softBox([0.62, 0.09, 0.024], [0, 0, 0], 0.01)), PALETTE.shell);
    for (const dx of [-0.25, 0.25])
      parts.add('fittings', at(rod(from(dx, 0, 0.01), from(dx, 0, 0.034), 0.02, 6)), PALETTE.steel);
  }
}

/** Two legs of the lander lean against the wall, where it has begun to belly out. */
function addShores(parts: PartBin, form: Form): void {
  const { wall } = form;
  for (const [s, y, away] of [
    [-2.28, 2.2, 1.05],
    [4.24, 2.05, 1.15],
  ] as const) {
    const head = wall.atHeight(s, y, 0.05);
    const { at, out } = wall.station(s);
    const foot = at.addScaledVector(out, away).setY(0.05);
    const way = head.clone().sub(foot);
    const tilt = Math.atan2(way.z, way.y);
    const middle = foot.clone().addScaledVector(way, 0.5);
    parts.add('hard', rod(foot, middle, 0.07, 18), PALETTE.shell);
    parts.add(
      'hard',
      rod(
        middle.clone().addScaledVector(way, -0.02),
        middle.clone().addScaledVector(way, 0.02),
        0.09,
        18,
      ),
      PALETTE.fitting,
    );
    parts.add('fittings', rod(middle, head, 0.045, 16), PALETTE.steel);
    parts.add(
      'hard',
      place(
        softBox([0.46, 0.34, 0.05], [0, 0, 0], 0.016, [0, 0, 0], 2),
        head.clone().add(from(0, 0, -0.02)),
        [-0.1, 0, 0],
      ),
      PALETTE.shell,
    );
    parts.add(
      'hard',
      place(
        turned(
          [
            [0.2, -0.05],
            [0.2, 0.0],
            [0.17, 0.03],
            [0.08, 0.05],
          ],
          [0, 0, 0],
          22,
        ),
        foot.clone().setY(0.02),
        [tilt * 0.35, 0, 0],
      ),
      PALETTE.shell,
    );
  }
}

/** Soil in sacks, wherever the heap would otherwise run into the way. */
function addBags(parts: PartBin, form: Form, bank: Bank): void {
  const { wall, about } = form;
  const { corner } = form.front!;
  const front = crateFront(form);
  const edge = front.x - CRATE.width / 2;
  // They hold the slope beside the way to the door.
  const rows = about.weight === 'heavy' ? 2 : 4;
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
  // On the shoulder of the gable, where the roof of a house on Earth would have had its gutter.
  const { crest } = wall.shape;
  [-1.25, -0.6, 0.02].forEach((d, i) => {
    const s = corner + d;
    const slope = Math.atan2(crest(s + 0.1) - crest(s - 0.1), 0.2);
    const { at, out } = wall.station(s);
    const face = wall.point(s, wall.shoulderOf(s)[1]).sub(at).dot(out);
    const spot = at.addScaledVector(out, face - 0.2);
    addBag(
      parts,
      spot.setY(Math.max(crest(s) + 0.1, bank(spot.x, spot.z - 0.3) + 0.02)),
      [0.7, 0.24, 0.46],
      Math.max(-0.5, slope),
      i + 3,
      0.08 * Math.sin(i * 2),
    );
  });
}

/** The bearers of the boards went through the wall. Their holes stay, and in some the wood stays too. */
function addBearerHoles(parts: PartBin, form: Form, colors: Colors): void {
  const { wall, door, about, mouths } = form;
  if (about.isIce) return;
  const { left, end, piers } = form.front!;
  const taken = [
    { ...door, a: 1.3, b: 1.7 },
    ...mouths.map((hole) => ({ ...hole, a: hole.a + 0.22, b: hole.b + 0.2 })),
  ];
  liftJoints(form)
    .slice(1)
    .forEach(({ low }, row) => {
      for (let s = left + 0.7 + (row % 2) * 0.55; s < end - 0.2; s += 1.12) {
        const at = s + 0.05 * Math.sin(s * 9 + row);
        const y = low(at) + 0.07;
        if (y > wall.shape.crest(at) - 0.42) continue;
        if (piers.some((pier) => Math.abs(at - pier) < 0.55)) continue;
        if (taken.some((hole) => Math.abs(at - hole.s) < hole.a && Math.abs(y - hole.y) < hole.b))
          continue;
        const spot = wall.atHeight(at, y, 0.012);
        const half = 0.052;
        const square = (size: number, lift: number): Vector3[] =>
          [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ].map(([u, v]) => spot.clone().add(from(u! * size, v! * size, lift)));
        const hole = gridSurface([square(half, 0.002), square(0.0005, 0.002)], { closed: true });
        parts.add('clay', orientedOut(hole), shade(colors.strata[0]!, 0.22));
        if ((row * 5 + Math.round(s * 7)) % 4 !== 0) continue;
        parts.add(
          'hard',
          softBox(
            [0.075, 0.075, 0.24],
            [spot.x, spot.y - 0.008, spot.z + 0.05],
            0.009,
            [0.05, 0, 0],
          ),
          shade(PALETTE.woodDark, 0.92),
        );
      }
    });
}

/** Turns a flat piece so that it looks out of the wall. */
function orientedOut(geometry: BufferGeometry): BufferGeometry {
  if (geometry.getAttribute('normal').getZ(0) >= 0) return geometry;
  const index = Array.from(geometry.index!.array).reverse();
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** A bench as in a garden, the lid of a crate on two blocks, although nobody sits in the sun here. */
function addYard(parts: PartBin, form: Form, colors: Colors): void {
  const { wall, about, small } = form;
  if (about.weight === 'heavy') return;
  const seat = (small[0]!.s + small.at(-1)!.s) / 2 + 0.05;
  const { at, out } = wall.station(seat);
  const face = wall.atHeight(seat, 0.4).sub(at).dot(out);
  const kit = new Furnisher(parts, from(at.x, 0, at.z + face), 'hard');
  const blockOf = about.isIce ? colors.ice[2]! : colors.strata[3]!;
  kit.box([1.5, 0.055, 0.42], [0, 0.455, 0.34], shade(PALETTE.canvas, 0.86), 0.022, [0, 0, 0], 2);
  kit.box([1.38, 0.04, 0.3], [0, 0.415, 0.34], PALETTE.shellDark, 0.01);
  for (const dx of [-0.52, 0.52])
    kit.box([0.28, 0.44, 0.34], [dx, 0.18, 0.34], blockOf, 0.04, [0, 0.08 * dx, 0], 2);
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

/** A pipe through the roof, with its flange from the ship and a hood against rain that never falls. */
function addVentPipe(parts: PartBin, bank: Bank): void {
  const { x, z } = PIPE;
  const y = bank(x, z);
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

export function describeLanded(built: ColonyObject, form: Form): HomeDescription {
  const { glass, floor, window, small, about } = form;
  const at = (x: number, y: number, z: number): Point => [glass.x + x, floor + y, glass.z + z];
  const names = new Set<string>();
  built.root.traverse((child) => names.add(child.name));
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
    rooms: { room: 0, den: 1, porch: 2 },
    shining: { lantern: 0, doorLamp: 2, ...(names.has('ice') && { ice: 0 }) },
    door: [front.x, 0, front.z + (about.isFrigid ? 1.4 : 1.1)],
  };
}
