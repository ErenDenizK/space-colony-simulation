import { type BufferGeometry, type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  loftLoops,
  orientOutward,
  type Paint,
  PartBin,
  rod,
  rope,
  softBox,
  turned,
} from '../../kit/shapes';
import { clearOfLeaf, type HomeDoorway, intoLock } from '../../homes/doorway';
import { reachOfWay } from './court';
import type { Colors, Form } from './form';
import { Furnisher } from './furniture';
import { outlineOf } from './openings';
import { addWedge, ringOn, steady, wedges } from './reveals';

/** A leaf that hangs on a node of its own, so that it can swing. */
export interface HungDoor {
  leaf: PartBin;
  /** Any point on the line of its hinges. */
  hinge: Vector3;
  /** How far it turns until it stands open, in radians. */
  angle: number;
}

/** How deep the small room behind the leaf is. */
const LOCK_DEPTH = 1.25;

/** The deep porch of the born, with a seat on both sides, and a leaf that opens into a small room. */
export function addPorchDoor(
  parts: PartBin,
  form: Form,
  colors: Colors,
  glaze: Color,
): { door: HungDoor; lockLamp: Vector3 } {
  const { wall, door, leaf, porchDepth, about, sill } = form;
  const steps = 60;
  wedges(wall, door, {
    count: about.weight === 'heavy' ? 23 : 27,
    width: 0.2,
    proud: 0.035,
    depth: 0.2,
  }).forEach((wedge, i) => {
    const tone = i === 0 ? 0.5 : 0.86 + 0.24 * steady(i * 3 + 5);
    addWedge(parts, form, colors, wedge, i, tone);
  });
  const { out, right } = wall.station(door.s);
  const face = wall.atHeight(door.s, door.y);
  const inPorch = (x: number, y: number, depth: number): Vector3 =>
    face.clone().addScaledVector(right, x).addScaledVector(out, -depth).setY(y);
  // From the outline of the ring to the outline of the leaf.
  // It begins behind the ring, whose faces cover its edge, so that nothing shows between them.
  const outer = ringOn(wall, door, [0.012, 0.1], steps, 0.5);
  const frame = outlineOf({ ...leaf, a: leaf.a + 0.1, b: leaf.b + 0.1, base: -1.1 }, steps).map(
    (p) => inPorch(p.x, leaf.y + p.y, porchDepth),
  );
  const rows = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    const ease = t < 0.72 ? 0.2 * (t / 0.72) : 0.2 + 0.8 * ((t - 0.72) / 0.28) ** 1.4;
    return outer.map((p, k) => {
      const q = frame[k]!;
      const depth = (1 - t) * 0.1 + t * porchDepth;
      const flat = p.clone().lerp(q, ease);
      const along = flat.clone().sub(face).dot(right);
      // The face of the wall is bent, so the first steps follow it before the porch turns straight.
      return i === 0 ? p.clone() : inPorch(along, flat.y, depth).lerp(p, Math.max(0, 0.6 - t * 3));
    });
  });
  parts.add('porch', gridSurface(rows, { flip: true }), (p, normal) =>
    shade(
      about.isIce ? PALETTE.linen : colors.worn,
      0.84 + 0.1 * normal.y + 0.1 * Math.min(1, p.y),
    ),
  );
  // A frame of cast metal, let into the earth.
  const ringOf = (grow: number, depth: number): Vector3[] =>
    outlineOf({ ...leaf, base: sill - 0.02 }, steps, grow).map((p) =>
      inPorch(p.x, leaf.y + p.y, depth),
    );
  const metal = shade(PALETTE.shellDark, 1.05);
  parts.add(
    'made',
    loftLoops(
      [
        ringOf(0.12, porchDepth + 0.02),
        ringOf(0.115, porchDepth - 0.03),
        ringOf(0.1, porchDepth - 0.045),
        ringOf(0.02, porchDepth - 0.045),
        ringOf(0.005, porchDepth - 0.03),
        ringOf(0, porchDepth + 0.05),
      ].reverse(),
      { closed: false, orient: false },
    ),
    metal,
  );
  // The seal in the frame, on which the leaf lies.
  parts.add(
    'made',
    gridSurface([ringOf(0.03, porchDepth + 0.022), ringOf(-0.036, porchDepth + 0.022)], {
      flip: true,
    }),
    PALETTE.rubber,
  );
  const hung = new PartBin();
  const gap = -0.014;
  const leafRows = [
    ringOf(gap, porchDepth + 0.05),
    ringOf(gap, porchDepth - 0.002),
    ringOf(gap - 0.014, porchDepth - 0.014),
    ringOf(gap - 0.085, porchDepth - 0.014),
    ringOf(gap - 0.1, porchDepth + 0.004),
  ];
  hung.add('leaf', loftLoops([...leafRows].reverse(), { closed: false, orient: false }), glaze);
  // The field of the leaf fans out from the middle of its foot.
  const middle = inPorch(0, sill, porchDepth + 0.004);
  const field = [1, 0.75, 0.5, 0.25, 0.001].map((share) =>
    leafRows[4]!.map((p) => middle.clone().lerp(p, share)),
  );
  hung.add('leaf', gridSurface(field, { flip: true }), shade(glaze, 0.94));
  // Its other side, for whoever sees it open.
  const inside = inPorch(0, sill, porchDepth + 0.05);
  hung.add(
    'leaf',
    gridSurface(
      [1, 0.5, 0.001].map((share) => leafRows[0]!.map((p) => inside.clone().lerp(p, share))),
    ),
    shade(glaze, 0.85),
  );
  // Two bars over the leaf carry the push of the air into the frame.
  const tall = leaf.y + leaf.b - sill;
  for (const share of [0.14, 0.44])
    hung.add(
      'leaf',
      orientedBox(
        inPorch,
        [leaf.a * 2 - 0.2, 0.07, 0.03],
        [0, sill + tall * share, porchDepth - 0.006],
        0.012,
      ),
      shade(glaze, 1.06),
    );
  // Foot of the leaf.
  hung.add(
    'leaf',
    orientedBox(inPorch, [leaf.a * 2 - 0.05, 0.1, 0.045], [0, sill + 0.04, porchDepth + 0.012]),
    shade(glaze, 0.9),
  );
  addLeafFittings(hung, form, inPorch);
  // Seats on both sides for whoever waits, or only wants to talk. Many have sat there.
  const wide = door.a - leaf.a - 0.1;
  for (const side of about.weight === 'light' || wide < 0.24 ? [] : [-1, 1]) {
    const long = porchDepth - 0.24;
    const body = orientedBox(
      inPorch,
      [wide + 0.14, 0.44, long],
      [side * (door.a - wide / 2 + 0.06), sill + 0.2, 0.2 + long / 2],
      0.05,
    );
    parts.add('porch', body, (p, normal) =>
      shade(
        about.isIce ? PALETTE.linen : colors.worn,
        normal.y > 0.7 ? 1.14 : 0.74 + 0.4 * Math.max(0, p.y - sill),
      ),
    );
  }
  const lockLamp = addLock(parts, form, colors, inPorch);
  return {
    door: { leaf: hung, hinge: inPorch(-leaf.a - 0.012, 0, porchDepth + 0.05), angle: 1.62 },
    lockLamp,
  };
}

/** From the open land, through the deep porch, and past the leaf, which swings into the lock. */
export function bornDoorway(form: Form): HomeDoorway {
  const { wall, door, leaf, porchDepth, sill } = form;
  const { out } = wall.station(door.s);
  const at = wall.atHeight(door.s, door.y).addScaledVector(out, -porchDepth);
  const { floor, ground } = reachOfWay(form);
  return {
    motion: 'door',
    at: [at.x, sill, at.z],
    heading: Math.atan2(out.x, out.z),
    floorMeters: porchDepth + floor,
    outMeters: porchDepth + ground,
    inMeters: intoLock(LOCK_DEPTH, clearOfLeaf(leaf.a * 2)),
  };
}

type InPorch = (x: number, y: number, depth: number) => Vector3;

function orientedBox(
  space: InPorch,
  size: [number, number, number],
  center: [number, number, number],
  radius = 0.012,
): BufferGeometry {
  const geometry = softBox(size, [0, 0, 0], radius, [0, 0, 0], radius > 0.03 ? 3 : 1);
  const position = geometry.getAttribute('position');
  const p = new Vector3();
  for (let i = 0; i < position.count; i += 1) {
    p.fromBufferAttribute(position, i);
    // Depth runs into the wall, so the box is mirrored twice and stays right side out.
    p.copy(space(center[0] + p.x, center[1] + p.y, center[2] - p.z));
    position.setXYZ(i, p.x, p.y, p.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** A small round light, a grip of bamboo bound with cord, and two bronze hinges. */
function addLeafFittings(parts: PartBin, form: Form, space: InPorch): void {
  const { leaf, sill, porchDepth } = form;
  const height = leaf.y + leaf.b - sill;
  const z = porchDepth;
  const disc = (
    x: number,
    y: number,
    radius: number,
    from: number,
    to: number,
    color: Paint,
    group: string,
  ): void => {
    const [a, b] = [space(x, y, from), space(x, y, to)];
    parts.add(group, rod(a, b, radius, 28), color);
  };
  const eye = sill + Math.min(1.5, height * 0.74);
  const port = form.about.weight === 'heavy' ? 0.1 : 0.12;
  const loop = (r: number, depth: number): Vector3[] =>
    Array.from({ length: 28 }, (_, i) => {
      const turn = (i / 28) * Math.PI * 2;
      return space(Math.cos(turn) * r, eye + Math.sin(turn) * r, depth);
    });
  const back = z + 0.03;
  parts.add(
    'leaf',
    orientOutward(
      gridSurface(
        [
          loop(port, back),
          loop(port, z - 0.012),
          loop(port + 0.012, z - 0.022),
          loop(port + 0.034, z - 0.02),
          loop(port + 0.042, back),
        ],
        { closed: true },
      ),
    ),
    PALETTE.fitting,
  );
  disc(0, eye, port + 0.002, z + 0.056, z - 0.006, PALETTE.linen, 'port');
  const hand = sill + Math.min(1.02, height * 0.5);
  const x = leaf.a * 0.62;
  const grip = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    return space(x, hand - 0.2 + 0.4 * t, z - 0.03 - 0.045 * Math.sin(Math.PI * t) ** 0.6);
  });
  parts.add('leaf', rope(grip, 0.019, 10), PALETTE.wood);
  for (const t of [0.12, 0.2, 0.8, 0.88]) {
    const p = grip[Math.round(t * 8)]!;
    parts.add(
      'leaf',
      turned(
        [
          [0.0225, -0.012],
          [0.024, 0],
          [0.0225, 0.012],
        ],
        p.toArray(),
        10,
      ),
      PALETTE.webbing,
    );
  }
  for (const y of [sill + height * 0.24, sill + height * 0.68])
    parts.add(
      'leaf',
      rod(
        space(-leaf.a - 0.035, y - 0.07, z - 0.055),
        space(-leaf.a - 0.035, y + 0.07, z - 0.055),
        0.021,
        12,
      ),
      PALETTE.accent,
    );
}

/**
 * The room between the two doors, where the air is let in and out: a cloak and boots of whoever is at
 * home, a bench to pull them off, and the door to the warm rooms.
 */
function addLock(parts: PartBin, form: Form, colors: Colors, space: InPorch): Vector3 {
  const { leaf, sill, porchDepth, about, wall } = form;
  const steps = 40;
  const tall = leaf.y + leaf.b - sill;
  const chamber = { ...leaf, a: leaf.a + 0.24, b: leaf.b + 0.16, power: 5, base: sill - 0.01 };
  const ring = (grow: number, depth: number): Vector3[] =>
    outlineOf(chamber, steps, grow).map((p) => space(p.x, chamber.y + p.y, depth));
  const start = porchDepth + 0.045;
  const back = porchDepth + LOCK_DEPTH;
  const plaster = blend(colors.plaster, colors.clay, 0.16);
  // The wall around the opening, then the vault, then the wall at the end.
  const opening = outlineOf({ ...leaf, base: sill - 0.01 }, steps, 0.02).map((p) =>
    space(p.x, leaf.y + p.y, start),
  );
  parts.add('lock', gridSurface([opening, ring(0, start)], { flip: true }), shade(plaster, 0.8));
  parts.add(
    'lock',
    gridSurface(
      [0, 0.25, 0.5, 0.75, 1].map((t) => ring(0, start + (back - start) * t)),
      { flip: true },
    ),
    plaster,
  );
  const last = ring(0, back);
  const middle = space(0, sill, back);
  parts.add(
    'lock',
    gridSurface(
      [1, 0.5, 0.001].map((share) => last.map((p) => middle.clone().lerp(p, share))),
      { flip: true },
    ),
    shade(plaster, 0.95),
  );
  const floor = [start - 0.03, back].map((depth) =>
    [-1, 1].map((side) => space(side * chamber.a, sill + 0.004, depth)),
  );
  parts.add('lock', gridSurface(floor), shade(colors.clay, 0.8));
  // The inner door, a size smaller, painted in the color of the walls behind it.
  const inner = { ...leaf, a: leaf.a * 0.78, b: leaf.b * 0.8, y: leaf.y - 0.1 };
  const pane = (grow: number, depth: number): Vector3[] =>
    outlineOf(inner, steps, grow).map((p) => space(p.x + 0.08, inner.y + p.y, depth));
  parts.add(
    'lock',
    loftLoops([pane(0.07, back - 0.002), pane(0.065, back - 0.04), pane(0, back - 0.04)], {
      closed: false,
      orient: false,
    }),
    colors.clay,
  );
  const foot = space(0.08, sill, back - 0.02);
  parts.add(
    'lock',
    gridSurface(
      [1, 0.5, 0.001].map((share) => pane(0, back - 0.02).map((p) => foot.clone().lerp(p, share))),
      { flip: true },
    ),
    PALETTE.accent,
  );
  const { right, out } = wall.station(leaf.s);
  const kit = new Furnisher(parts, new Vector3(), 'lock', {
    origin: space(0, sill, back),
    right,
    out,
  });
  // On the side away from the hinges, where the leaf does not swing.
  const side = chamber.a - 0.13;
  kit.box([0.26, 0.4, 0.8], [side, 0.2, 0.62], colors.worn, 0.05, [0, 0, 0], 2);
  kit.cushion([0.24, 0.07, 0.4], [side, 0.43, 0.72], PALETTE.wool);
  for (const z of [0.3, 0.44]) {
    kit.box([0.1, 0.24, 0.1], [side - 0.06, 0.54, z], PALETTE.linen, 0.03, [0, 0, 0], 2);
    kit.box([0.2, 0.09, 0.11], [side - 0.1, 0.45, z], PALETTE.shellDark, 0.03, [0, 0, 0], 2);
  }
  const hook = Math.min(1.62, tall * 0.8);
  kit.bar([chamber.a, hook, 0.24], [chamber.a, hook, 0.95], 0.014, PALETTE.woodDark);
  kit.drape(
    [side + 0.06, hook, 0.86],
    [side + 0.06, hook, 0.52],
    hook * 0.55,
    2,
    0.035,
    PALETTE.ink,
  );
  kit.drape(
    [side + 0.06, hook, 0.46],
    [side + 0.06, hook, 0.28],
    hook * 0.4,
    1,
    0.03,
    PALETTE.accent,
  );
  const high = chamber.y + chamber.b - sill;
  const lamp = space(0, sill + high - 0.12, porchDepth + LOCK_DEPTH * 0.55);
  parts.add(
    'port',
    turned(
      [
        [0.03, 0.06],
        [0.085, 0.03],
        [0.09, 0],
        [0.05, -0.04],
        [0.01, -0.05],
      ],
      lamp.toArray(),
      18,
    ),
    about.isIce ? PALETTE.linen : PALETTE.canvas,
  );
  return lamp;
}
