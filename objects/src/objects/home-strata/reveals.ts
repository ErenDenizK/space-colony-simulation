import { BufferAttribute, type BufferGeometry, type Color, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE, shade } from '../../kit/palette';
import { gridSurface, loftLoops, type PartBin } from '../../kit/shapes';
import type { Colors, Form } from './form';
import { type Hole, outlineOf } from './openings';
import type { Wall } from './wall';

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

export const steady = (n: number): number => {
  const v = Math.sin(n * 91.7) * 4375.5;
  return v - Math.floor(v);
};

/** A wedge is fired clay, or clear ice that carries the light of the window outward. */
export function addWedge(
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
    isSmall: boolean;
    /** Of the horn behind the pane. */
    paint: Color;
  },
): void {
  const { wall, about } = form;
  const { wedgeCount, width, glass, behind, flare } = options;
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
    // It begins inside the clay of the ring, so that no light comes through where they meet.
    [0.06, 0.1],
    [0.002, 0.16],
    [0.0, 0.2],
    [-0.004, glass * 0.75],
    [-0.012, glass - 0.05],
    [-0.03, glass - 0.022],
  ];
  parts.add('clay', tunnel(wall, hole, reveal, steps), (_p, normal) =>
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
  parts.add(
    options.isSmall ? 'den' : 'room',
    tunnel(wall, hole, inner, steps, 0.01),
    options.paint,
  );
}
