import { BufferAttribute, type BufferGeometry, type Color, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  loftLoops,
  orientOutward,
  type Paint,
  type PartBin,
  place,
  rod,
  rope,
  softBox,
  turned,
} from '../../kit/shapes';
import { caveOf } from './cave';
import type { Colors, Form } from './form';
import { Furnisher } from './furniture';
import { type Hole, outlineOf } from './openings';
import type { Wall } from './wall';

/** A point on the dune: along the wall, and behind its crest. */
export type Dune = (s: number, back: number) => Vector3;

/** A place on an opening: how far outside its outline, and how far behind the face of the wall. */
type Ring = readonly [grow: number, depth: number];

const wrapped = (hole: Hole): boolean => hole.base === undefined;

/** Points of a ring that follows the bent face of the wall near it, and turns flat deep inside. */
export function ringOn(
  wall: Wall,
  hole: Hole,
  [grow, depth]: Ring,
  steps: number,
  flatAt = 0.3,
): Vector3[] {
  const { at, right, out } = wall.station(hole.s);
  const face = wall.atHeight(hole.s, hole.y).sub(at).dot(out);
  const flat = Math.min(1, Math.max(0, depth / flatAt));
  return outlineOf(hole, steps, grow).map((p) => {
    const y = hole.y + p.y;
    const bent = wall.atHeight(hole.s + p.x, y).addScaledVector(out, -depth);
    const plane = at
      .clone()
      .addScaledVector(right, p.x)
      .addScaledVector(out, face - depth)
      .setY(y);
    return bent.lerp(plane, flat);
  });
}

/** A tunnel through a wall. Its faces look into the opening. */
export function tunnel(
  wall: Wall,
  hole: Hole,
  rings: readonly Ring[],
  steps: number,
  flatAt?: number,
): BufferGeometry {
  const rows = rings.map((ring) => ringOn(wall, hole, ring, steps, flatAt));
  return gridSurface(rows, { closed: wrapped(hole), flip: true });
}

/** The same, but crisp at every ring, for things that were cut and not rubbed smooth. */
export function crispTunnel(
  wall: Wall,
  hole: Hole,
  rings: readonly Ring[],
  steps: number,
  flatAt?: number,
): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i + 1 < rings.length; i += 1)
    parts.push(tunnel(wall, hole, [rings[i]!, rings[i + 1]!], steps, flatAt));
  return mergeGeometries(parts);
}

/** Closes an opening with a flat or slightly domed sheet that looks out. */
export function sheet(
  wall: Wall,
  hole: Hole,
  depth: number,
  steps: number,
  dome = 0,
): BufferGeometry {
  const rim = ringOn(wall, hole, [0, depth], steps, 0.01);
  const middle = rim.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(rim.length);
  if (!wrapped(hole)) middle.setY(hole.base ?? 0);
  const { out } = wall.station(hole.s);
  const rows = [1, 0.8, 0.55, 0.28, 0.001].map((share) =>
    rim.map((p) =>
      middle
        .clone()
        .lerp(p, share)
        .addScaledVector(out, dome * (1 - share * share)),
    ),
  );
  return gridSurface(rows, { closed: wrapped(hole), flip: true });
}

/**
 * A ring of wedges around an opening. Each presses on the next, so the ring carries the wall above
 * the hole, and the push of the air on the glass, without any metal. The first part is the mortar.
 */
export function wedges(
  wall: Wall,
  hole: Hole,
  options: { count: number; width: number; proud: number; depth: number; gap?: number },
): BufferGeometry[] {
  const { count, width, proud, depth, gap = 0.012 } = options;
  const fine = 7;
  const isRing = wrapped(hole);
  const total = count * fine;
  const edge = Math.min(0.022, width * 0.16);
  const profile: Ring[] = [
    [0.004, depth],
    [0, -proud + edge],
    [edge * 0.35, -proud + edge * 0.3],
    [edge, -proud],
    [width - edge, -proud],
    [width - edge * 0.3, -proud + edge * 0.35],
    [width, -proud + edge],
    [width, 0.08],
  ];
  const loops = profile.map((ring) => ringOn(wall, hole, ring, isRing ? total : total + 1, 0.5));
  // Clay mortar fills the joints, a finger's breadth below the faces.
  const bed = profile.map(([grow, back]): Ring => [
    Math.min(width - 0.006, Math.max(0.007, grow)),
    back + 0.007,
  ]);
  const mortar = gridSurface(
    bed.map((ring) => ringOn(wall, hole, ring, isRing ? total : total + 1, 0.5)),
    { closed: isRing },
  );
  return [
    mortar,
    ...Array.from({ length: count }, (_, wedge) => {
      const from = wedge * fine;
      const rows = loops.map((loop) => {
        const own = Array.from({ length: fine + 1 }, (_step, i) =>
          loop[isRing ? (from + i) % total : from + i]!.clone(),
        );
        const length = own[0]!.distanceTo(own[1]!);
        own[0]!.lerp(own[1]!, Math.min(0.4, gap / 2 / length));
        own[fine]!.lerp(own[fine - 1]!, Math.min(0.4, gap / 2 / length));
        return own;
      });
      const faces = loftLoops(rows, { closed: false, orient: false });
      // Both ends of the wedge.
      const ends = [0, fine].map((i) => {
        const rim = rows.map((row) => row[i]!);
        return gridSurface(
          [rim, rim.map((p) => p.clone().lerp(rim[0]!.clone().lerp(rim.at(-1)!, 0.5), 0.999))],
          { flip: i === fine },
        );
      });
      return mergeGeometries([faces, ...ends]);
    }),
  ];
}

const steady = (n: number): number => {
  const v = Math.sin(n * 91.7) * 4375.5;
  return v - Math.floor(v);
};

/** A wedge is fired clay, or clear ice that carries the light of the window outward. */
function addWedge(
  parts: PartBin,
  form: Form,
  colors: Colors,
  wedge: BufferGeometry,
  index: number,
  tone: number,
): void {
  if (!form.about.isIce) {
    parts.add('clay', wedge, shade(colors.clay, tone));
    return;
  }
  // Water froze in the joints. They are a little darker than the blocks, but light passes them too.
  addIce(form, wedge, shade(colors.ice[3]!, index === 0 ? 0.9 : 0.97 + 0.4 * (tone - 1)), () =>
    index === 0 ? 0.46 : 0.66 + 0.1 * steady(index + 3),
  );
}

/** A piece of ice that is one body with the wall. `glow` says how much light reaches each corner. */
export function addIce(
  form: Form,
  piece: BufferGeometry,
  { r, g, b }: Color,
  glow: (p: Vector3) => number,
): void {
  const position = piece.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const glows = new Float32Array(position.count * 2);
  const p = new Vector3();
  for (let i = 0; i < position.count; i += 1) {
    colors.set([r, g, b], i * 3);
    glows.set([glow(p.fromBufferAttribute(position, i)), 0.5], i * 2);
  }
  piece.setAttribute('color', new BufferAttribute(colors, 3));
  piece.setAttribute('uv', new BufferAttribute(glows, 2));
  form.glowing.push(piece);
}

/** Adds an opening of the born: a clay ring in the face, a rubbed reveal, a dark seal, and glass. */
export function addRoundWindow(
  parts: PartBin,
  form: Form,
  colors: Colors,
  hole: Hole,
  options: {
    wedgeCount: number;
    width: number;
    glass: number;
    behind: number;
    flare: number;
    room: string;
    dune?: Dune;
  },
): void {
  const { wall, about } = form;
  const { wedgeCount, width, glass, behind, flare, room } = options;
  const steps = Math.max(40, Math.round((hole.a + hole.b) * 48));
  wedges(wall, hole, { count: wedgeCount, width, proud: 0.028, depth: 0.16 }).forEach(
    (wedge, i) => {
      const tone = i === 0 ? 0.5 : 0.86 + 0.24 * steady(i + hole.s * 7);
      addWedge(parts, form, colors, wedge, i, tone);
    },
  );
  // Hands rubbed the earth smooth from the ring to the seal. It draws in, so the push of the air
  // from inside presses the pane against it.
  const reveal: Ring[] = [
    [0.004, 0.155],
    [0.0, 0.2],
    [-0.004, glass * 0.75],
    [-0.012, glass - 0.05],
    [-0.03, glass - 0.022],
  ];
  // The lamp of a small chamber stands close enough to light it, and that of the large room does not.
  parts.add(room === 'den' ? 'den' : 'clay', tunnel(wall, hole, reveal, steps), (_p, normal) =>
    shade(about.isIce ? PALETTE.linen : colors.worn, normal.y > 0.5 ? 1.08 : 0.92),
  );
  parts.add(
    'made',
    crispTunnel(
      wall,
      hole,
      [
        [-0.026, glass - 0.03],
        [-0.032, glass - 0.034],
        [-0.052, glass - 0.026],
        [-0.054, glass + 0.03],
      ],
      steps,
    ),
    PALETTE.rubber,
  );
  parts.add(
    'glass',
    sheet(wall, { ...hole, a: hole.a - 0.045, b: hole.b - 0.045 }, glass, steps, 0.02 * hole.a),
    PALETTE.linen,
  );
  // Inside, the reveal opens like a horn, so that the light spreads and a child can lie in it.
  const inner: Ring[] = Array.from({ length: 7 }, (_, i) => {
    const t = i / 6;
    return [
      -0.05 + 0.05 * Math.min(1, t * 6) + flare * t ** 1.7,
      glass + 0.012 + behind * t,
    ] as const;
  });
  const horn = tunnel(wall, hole, inner, steps, 0.01);
  if (options.dune) keepUnder(wall, hole, options.dune, horn);
  parts.add(room, horn, colors.plaster);
}

/** The deep porch of the born, with a seat on both sides, and a leaf that the air presses shut. */
export function addPorchDoor(parts: PartBin, form: Form, colors: Colors, glaze: Color): void {
  const { wall, door, leaf, porchDepth, about, sill } = form;
  const steps = 52;
  wedges(wall, door, {
    count: about.weight === 'heavy' ? 17 : 21,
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
  const frame = outlineOf({ ...leaf, a: leaf.a + 0.1, b: leaf.b + 0.1, base: -0.2 }, steps).map(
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
  // Behind the crack around the leaf it is dark.
  parts.add(
    'made',
    gridSurface([ringOf(0.03, porchDepth + 0.03), ringOf(-0.06, porchDepth + 0.03)], {
      flip: true,
    }),
    PALETTE.rubber,
  );
  const gap = -0.014;
  const leafRows = [
    ringOf(gap, porchDepth + 0.05),
    ringOf(gap, porchDepth - 0.002),
    ringOf(gap - 0.014, porchDepth - 0.014),
    ringOf(gap - 0.085, porchDepth - 0.014),
    ringOf(gap - 0.1, porchDepth + 0.004),
  ];
  parts.add('made', loftLoops([...leafRows].reverse(), { closed: false, orient: false }), glaze);
  // The field of the leaf fans out from the middle of its foot.
  const middle = inPorch(0, sill, porchDepth + 0.004);
  const field = [1, 0.75, 0.5, 0.25, 0.001].map((share) =>
    leafRows[4]!.map((p) => middle.clone().lerp(p, share)),
  );
  parts.add('made', gridSurface(field, { flip: true }), shade(glaze, 0.94));
  // Three bars bent over the leaf carry the push of the air into the frame.
  const tall = leaf.y + leaf.b - sill;
  for (const share of [0.14, 0.44])
    parts.add(
      'made',
      orientedBox(
        inPorch,
        [leaf.a * 2 - 0.2, 0.07, 0.03],
        [0, sill + tall * share, porchDepth - 0.006],
        0.012,
      ),
      shade(glaze, 1.06),
    );
  // Foot of the leaf.
  parts.add(
    'made',
    orientedBox(inPorch, [leaf.a * 2 - 0.05, 0.1, 0.045], [0, sill + 0.04, porchDepth + 0.012]),
    shade(glaze, 0.9),
  );
  addLeafFittings(parts, form, inPorch);
  // Seats on both sides for whoever waits, or only wants to talk. Many have sat there.
  const wide = door.a - leaf.a - 0.1;
  if (about.weight === 'light' || wide < 0.24) return;
  for (const side of [-1, 1]) {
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
    'made',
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
  disc(0, eye, port + 0.002, z + 0.012, z - 0.006, PALETTE.linen, 'port');
  const hand = sill + Math.min(1.02, height * 0.5);
  const x = leaf.a * 0.62;
  const grip = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    return space(x, hand - 0.2 + 0.4 * t, z - 0.03 - 0.045 * Math.sin(Math.PI * t) ** 0.6);
  });
  parts.add('made', rope(grip, 0.019, 10), PALETTE.wood);
  for (const t of [0.12, 0.2, 0.8, 0.88]) {
    const p = grip[Math.round(t * 8)]!;
    parts.add(
      'made',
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
      'made',
      rod(
        space(-leaf.a - 0.035, y - 0.07, z - 0.055),
        space(-leaf.a - 0.035, y + 0.07, z - 0.055),
        0.021,
        12,
      ),
      PALETTE.accent,
    );
}

/** The dune falls away behind a small window, so the ceiling of its chamber stays below that. */
function keepUnder(wall: Wall, hole: Hole, dune: Dune, room: BufferGeometry): void {
  const corners = room.getAttribute('position');
  const { at, right, out } = wall.station(hole.s);
  const top = wall.point(hole.s, wall.topOf(hole.s)).sub(at).dot(out);
  for (let i = 0; i < corners.count; i += 1) {
    const p = new Vector3().fromBufferAttribute(corners, i);
    const across = p.clone().sub(at).dot(right);
    const back = Math.max(0, top - p.clone().sub(at).dot(out));
    const under = 0.05 + 0.16 * Math.min(1, back / 0.5);
    corners.setY(i, Math.min(p.y, dune(hole.s + across, back).y - under));
  }
  room.computeVertexNormals();
}

/** Earth stays between a small chamber and the large room, beside it or in front of it. */
function keepOutOfCave(form: Form, hole: Hole, geometry: BufferGeometry): void {
  const { front, right } = caveFaces(form);
  const isBeside = hole.s > right;
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    if (position.getX(i) > right || position.getZ(i) > front) continue;
    if (isBeside) position.setX(i, right);
    else position.setZ(i, front);
  }
  geometry.computeVertexNormals();
}

/** Where the earth around the large room ends, toward its neighbors and toward the front. */
function caveFaces(form: Form): { front: number; right: number } {
  const cave = caveOf(form);
  return { front: form.glass.z - 0.4, right: form.glass.x + cave.right + 0.14 };
}

/** The small chamber behind a small window: a hollow in the earth, with something of its owner in it. */
export function addDen(
  parts: PartBin,
  form: Form,
  colors: Colors,
  hole: Hole,
  depth: number,
  flare: number,
  index: number,
  dune: Dune,
): Vector3 {
  const { wall, about } = form;
  const low = Math.min(0.72, hole.y - 0.1, (wall.shape.crest(hole.s) - hole.y - 0.25) * 1.3);
  const cup: Ring[] = [
    [flare, depth],
    [0.24, depth + 0.02],
    [low * 0.7, depth + 0.16],
    [low * 0.8, depth + 0.42],
    [low * 0.7, depth + 0.7],
    [low * 0.4, depth + 0.86],
    [-hole.b * 0.9, depth + 0.9],
  ];
  const steps = 40;
  const hollow = tunnel(wall, hole, cup, steps, 0.01);
  // The hollow is closed at its end, a little before its last ring.
  const shrink = hole.b * 0.8;
  const end = sheet(wall, { ...hole, a: hole.a - shrink, b: hole.b - shrink }, depth + 0.89, steps);
  for (const plaster of [hollow, end]) {
    keepUnder(wall, hole, dune, plaster);
    keepOutOfCave(form, hole, plaster);
    parts.add('den', plaster, blend(colors.plaster, colors.clay, 0.12));
  }
  const { at, right, out } = wall.station(hole.s);
  const face = wall.atHeight(hole.s, hole.y).sub(at).dot(out);
  const inside = (x: number, y: number, z: number): Vector3 =>
    at
      .clone()
      .addScaledVector(right, x)
      .addScaledVector(out, face - depth + z)
      .setY(hole.y + y);
  const lamp = inside(0.16, hole.b * 0.8, -0.45);
  const over = wall.point(hole.s, wall.topOf(hole.s)).sub(at).dot(out) - (face - depth - 0.45);
  lamp.y = Math.min(lamp.y, dune(hole.s + 0.25, Math.max(0, over + 0.1)).y - 0.32);
  lamp.z = Math.max(
    lamp.z,
    hole.s > caveFaces(form).right ? -Infinity : caveFaces(form).front + 0.1,
  );
  parts.add(
    'lantern',
    place(
      turned(
        [
          [0.02, -0.09],
          [0.075, -0.05],
          [0.085, 0],
          [0.075, 0.05],
          [0.02, 0.09],
        ],
        [0, 0, 0],
        18,
      ),
      lamp,
    ),
    PALETTE.linen,
  );
  parts.add('den', rod(lamp, lamp.clone().add(new Vector3(0, 0.12, 0)), 0.004, 5), PALETTE.webbing);
  // On the sill stands what its owner likes to see against the light.
  const sill = -hole.b + 0.03;
  const kit = new Furnisher(parts, inside(0, sill, 0.1), 'den');
  if (index === 0) {
    kit.pot([-0.12, 0.012, 0], 0.06, 0.09, blend(colors.clay, PALETTE.linen, 0.4));
    kit.plant([-0.12, 0.09, 0], {
      leaves: 9,
      height: Math.min(0.24, hole.b * 0.8),
      reach: 0.14,
      width: 0.024,
      droop: 0.04,
      seed: 2.2,
    });
    kit.jug([0.1, 0.012, -0.02], 0.045, 0.13, PALETTE.ink);
  } else if (index === 1) {
    // Small houses of clay look out as well.
    kit.turned(
      [
        [0.06, 0],
        [0.057, 0.025],
        [0.04, 0.05],
        [0.002, 0.062],
      ],
      [-0.08, 0.012, 0],
      PALETTE.linen,
      16,
    );
    kit.turned(
      [
        [0.045, 0],
        [0.043, 0.02],
        [0.03, 0.038],
        [0.002, 0.047],
      ],
      [0.05, 0.01, 0.01],
      PALETTE.wool,
      16,
    );
  } else if (about.weight !== 'heavy') kit.jug([0.02, 0.015, 0], 0.045, 0.15, PALETTE.accent, 0.5);
  return lamp;
}
