/**
 * What everything at sea shares: ropes and what holds them, fenders, cast beams, and what salt water
 * does to a surface. Lines of rope come from `sea-lines.ts`, which this file passes on.
 *
 * Most functions add to these groups of a `PartBin`, and `dressSea` turns them into meshes:
 *
 * - `rope`: all cordage. `cloth`: canvas, facing outward.
 * - `cast`: magnesium from sea water. `wood`: bamboo and pressed weed. Both are cheap here.
 * - `steel`: pins and bolts from the ship. Nobody here can make another, so use few.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  type Material,
  Quaternion,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BuildContext } from '../contract';
import { blend, PALETTE, shade } from './palette';
import { helix, lengthOf, resampled, tangents } from './sea-lines';
import {
  button,
  gridSurface,
  lerp,
  loftLoops,
  type Paint,
  type PartBin,
  roundedRectangle,
  smoothstep,
  turned,
} from './shapes';

export * from './sea-lines';

/**
 * The outer beam of a raft and its rail, as `src/view/objects/rafts.ts` of the page draws them. The
 * origin is the deck at the outer edge of the beam, with +z outward.
 */
export const RAFT = {
  /** Height of the deck above the still water. */
  deck: 2.2,
  beam: { top: 0.1, bottom: -0.48, depth: 0.42 },
  /** The rail stands on the beam. Its two ropes hang a little lower in the middle. */
  rail: { z: -0.22, top: 1.1, radius: 0.026, ropes: [0.38, 0.74], step: 2.13 },
  post: { foot: 0.09, radius: 0.03 },
  /** In the middle of each side, the rail leaves a gate free. */
  gate: { half: 0.95, top: 1.22, radius: 0.042 },
  /** The pipe that carries this side. */
  pipe: { radius: 0.6, y: -1.9, z: -0.75 },
  /** Water between two rafts. */
  gap: 4,
} as const;

/** What things at sea are made of, dry and clean. */
export const SEA = {
  magnesium: blend(PALETTE.steel, PALETTE.canvas, 0.24),
  /** Without oxygen in the air, steel turns gray-black instead of red. */
  steel: shade(PALETTE.fitting, 0.95),
  /** What grows on that steel, and on nothing else. */
  carbonate: blend(PALETTE.shellInside, PALETTE.steel, 0.3),
  rope: PALETTE.rope,
  oldRope: blend(PALETTE.rope, PALETTE.webbing, 0.65),
  bamboo: blend(PALETTE.wood, PALETTE.ballast, 0.5),
  oldBamboo: blend(PALETTE.ballast, PALETTE.steel, 0.55),
  board: blend(PALETTE.leafDark, PALETTE.woodDark, 0.62),
  weed: shade(blend(PALETTE.leafDark, PALETTE.woodDark, 0.45), 0.42),
  salt: blend(PALETTE.linen, PALETTE.steel, 0.12),
  /** The skin of magnesium at the water line. */
  chalk: blend(PALETTE.linen, PALETTE.steel, 0.25),
} as const;

/** Where a thing stands in the sea, in its own space. */
export interface SeaPlace {
  /** Height of the still water. */
  water: number;
  /** Direction from the thing to where the spray comes from: level, and 1 long. */
  windward: Vector3;
  /** 0 in the lee of a town, 1 where waves break. */
  spray: number;
}

/** A thing at the edge of a raft, with the open sea before it. */
export const atEdge = (spray = 0.8): SeaPlace => ({
  water: -RAFT.deck,
  windward: new Vector3(0, 0, 1),
  spray,
});

/** Height above the still water up to which a thing never dries, in meters. */
export const wetUpTo = ({ water, spray }: SeaPlace): number => water + 0.26 + 0.34 * spray;

export interface Weathering {
  /** Magnesium grows a white skin where it is wet and dry by turns. */
  chalks?: boolean;
  /** Where hands or ropes rub, from 0 to 1. Nothing settles there, and the bare stuff shows. */
  rubbed?: (position: Vector3) => number;
}

/**
 * Paints a surface as the sea leaves it: wet and dark below, a pale line above that, and salt on
 * upper edges and on the side that the spray comes from. The page darkens the splash zone once more
 * as the waves rise, so this stays moderate. Tones live in corners: give a long face some rows.
 */
export function seaworn(base: Color, place: SeaPlace, options: Weathering = {}): Paint {
  const { chalks = false, rubbed } = options;
  const wetTop = wetUpTo(place);
  return (position, normal) => {
    // Waves do not leave a ruled line.
    const y = position.y + 0.035 * Math.sin(position.x * 9 + position.z * 5);
    const wet = 1 - smoothstep(wetTop - 0.06, wetTop + 0.05, y);
    const above = Math.max(0, y - wetTop);
    const rub = rubbed?.(position) ?? 0;
    const faces = Math.max(0, normal.dot(place.windward));
    const lies = smoothstep(0.35, 0.95, normal.y);
    const line = smoothstep(0, 0.05, y - wetTop) * Math.exp(-above / 0.16);
    const salt = place.spray * (0.5 * faces + 0.6 * lies) * Math.exp(-above / 2.2) + 0.55 * line;
    const color = blend(base, SEA.salt, Math.min(0.72, salt) * (1 - wet) * (1 - rub));
    if (chalks) {
      const skin = smoothstep(wetTop - 0.42, wetTop - 0.16, y) * (1 - smoothstep(0, 0.1, above));
      color.lerp(SEA.chalk, 0.62 * skin * (1 - rub));
    }
    return color.multiplyScalar(lerp(1, 0.55, wet) * (1 + 0.22 * rub));
  };
}

/** Steel from the ship: gray-black, with pale crusts on top of heads and in corners, or greased. */
export const oldSteel: Paint = (_position, normal) =>
  blend(SEA.steel, SEA.carbonate, 0.5 * smoothstep(0.2, 0.75, normal.y));

// --- Rope ---------------------------------------------------------------------------------------

export interface RopeLook {
  radius: number;
  color?: Color;
  /**
   * Shows the three strands. That costs 340 triangles per meter for a rope of 44 mm, so it is for
   * thick ropes that somebody may look at from a few steps away.
   */
  strands?: boolean;
  /** Below this height the rope is wet: darker, and thicker by an eighth. */
  wetBelow?: number;
  /** The group it goes to. The default is `rope`. */
  group?: string;
}

/** A smooth tube with closed ends and true normals. `radius` may change along the way. */
export function tube(
  path: readonly Vector3[],
  radius: number | ((share: number) => number),
  sides = 6,
): BufferGeometry {
  const at = typeof radius === 'number' ? () => radius : radius;
  const last = path.length - 1;
  const { places, normals, indices } = ringsAlong(path, sides, (i, k) => {
    const angle = (k / sides) * Math.PI * 2;
    return { angle, radius: at(i / last), lean: 0 };
  });
  return solidOf(path, places, normals, indices, sides);
}

/** Angle of a strand's edge from its middle, and how far its faces lean there, in radians. */
const STRAND = { half: 0.8, lean: 0.85, twist: 1.44, step: 1.6 };

/** The skin of a rope laid from three strands. It is a little lumpy, as rope is. */
function laid(path: readonly Vector3[], radius: number): BufferGeometry {
  const rows = resampled(path, radius * STRAND.step);
  const { places, normals, indices } = ringsAlong(rows, 6, (i, k) => {
    const side = k % 2 === 0 ? -1 : 1;
    const angle = (Math.floor(k / 2) * Math.PI * 2) / 3 + side * STRAND.half + i * STRAND.twist;
    return { angle, radius, lean: side * STRAND.lean };
  });
  return solidOf(rows, places, normals, indices, 6);
}

interface Rim {
  angle: number;
  radius: number;
  /** Turns the normal away from the middle of the rope, around its axis. */
  lean: number;
}

/** Takes a direction across a line around a bend, so that nothing on the line twists there. */
function carried(across: Vector3, before: Vector3, axis: Vector3): Vector3 {
  const next = across.clone().applyQuaternion(new Quaternion().setFromUnitVectors(before, axis));
  return next.addScaledVector(axis, -next.dot(axis)).normalize();
}

function ringsAlong(path: readonly Vector3[], sides: number, rim: (i: number, k: number) => Rim) {
  const along = tangents(path);
  const places: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let first = new Vector3(0, 1, 0);
  if (Math.abs(along[0]!.y) > 0.9) first = new Vector3(1, 0, 0);
  path.forEach((point, i) => {
    const axis = along[i]!;
    first = carried(first, along[i - 1] ?? axis, axis);
    const second = axis.clone().cross(first);
    for (let k = 0; k < sides; k += 1) {
      const { angle, radius, lean } = rim(i, k);
      const way = (turn: number): Vector3 =>
        first.clone().multiplyScalar(Math.cos(turn)).addScaledVector(second, Math.sin(turn));
      places.push(...point.clone().addScaledVector(way(angle), radius).toArray());
      normals.push(...way(angle + lean).toArray());
      if (i === 0) continue;
      const [a, b] = [i * sides + k, i * sides + ((k + 1) % sides)];
      // Along this diagonal, a strand runs on around the rope. The other one would cut through it.
      indices.push(a - sides, b - sides, a, b - sides, b, a);
    }
  });
  return { places, normals, indices };
}

/** Closes both ends with flat faces. */
function solidOf(
  path: readonly Vector3[],
  places: number[],
  normals: number[],
  indices: number[],
  sides: number,
): BufferGeometry {
  const along = tangents(path);
  for (const [i, sign] of [
    [0, -1],
    [path.length - 1, 1],
  ] as const) {
    const start = places.length / 3;
    for (let k = 0; k < sides; k += 1) {
      const from = (i * sides + k) * 3;
      places.push(places[from]!, places[from + 1]!, places[from + 2]!);
      normals.push(...along[i]!.clone().multiplyScalar(sign).toArray());
      if (k < 2) continue;
      if (sign > 0) indices.push(start, start + k - 1, start + k);
      else indices.push(start, start + k, start + k - 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(places), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setIndex(indices);
  return geometry;
}

/**
 * Lays a rope along a line. From afar, the page draws anything round, thin, and longer than 0.7 m in
 * one color and never lets it break into dashes. So a rope that dips into the water is two ropes.
 */
export function layRope(parts: PartBin, path: readonly Vector3[], look: RopeLook): void {
  const { radius, color = SEA.rope, strands = false, wetBelow = -Infinity, group = 'rope' } = look;
  for (const { points, isBelow } of cutAt(path, wetBelow)) {
    const thick = isBelow ? radius * 1.12 : radius;
    const tone = isBelow ? shade(blend(color, PALETTE.webbing, 0.5), 0.5) : color;
    if (!strands) {
      parts.add(group, tube(points, thick, thick < 0.013 ? 5 : 7), tone);
      continue;
    }
    // What is left of it from afar, when the strands are too small to be drawn.
    if (lengthOf(points) > 0.7) parts.add(group, tube(points, thick * 0.78, 5), shade(tone, 0.86));
    parts.add(group, laid(points, thick), tone);
  }
}

/** Cuts a line where it crosses a height. */
function cutAt(
  path: readonly Vector3[],
  height: number,
): { points: Vector3[]; isBelow: boolean }[] {
  const pieces = [{ points: [path[0]!], isBelow: path[0]!.y < height }];
  for (let i = 1; i < path.length; i += 1) {
    const [from, to] = [path[i - 1]!, path[i]!];
    const isBelow = to.y < height;
    if (isBelow !== from.y < height) {
      const edge = from.clone().lerp(to, (height - from.y) / (to.y - from.y));
      pieces.at(-1)!.points.push(edge);
      pieces.push({ points: [edge.clone()], isBelow });
    }
    if (pieces.at(-1)!.points.at(-1)!.distanceToSquared(to) > 1e-8) pieces.at(-1)!.points.push(to);
  }
  return pieces.filter(({ points }) => points.length > 1);
}

/** Turns of thin rope that bind what lies along an axis: a pole to a rail, or a cloth to a rope. */
export function lashing(
  parts: PartBin,
  at: { center: Vector3; axis: Vector3; radius: number; turns?: number },
  look: RopeLook = { radius: 0.007 },
): void {
  const { center, axis, radius, turns = 4 } = at;
  const pitch = look.radius * 1.9;
  // Around something thick, corners would show.
  const steps = Math.round(8 + 45 * radius);
  const start = center.clone().addScaledVector(axis.clone().normalize(), (-turns / 2) * pitch);
  const path = helix({ start, axis, radius: radius + look.radius * 0.9, turns, pitch, steps });
  parts.add(look.group ?? 'rope', tube(path, look.radius, 5), look.color ?? SEA.rope);
}

/** Where two round bars cross and touch: a pole on a rail, or the legs of a trestle. */
export interface Crossing {
  /** Where they touch. */
  center: Vector3;
  /** Directions of both bars, and their radii. `toward` points from the second to the first. */
  first: Vector3;
  second: Vector3;
  radii: readonly [first: number, second: number];
  toward: Vector3;
}

/** Binds two bars where they cross, with turns of rope over both diagonals. */
export function crossLashing(
  parts: PartBin,
  { center, first, second, radii, toward }: Crossing,
  look: RopeLook = { radius: 0.007 },
): void {
  const r = look.radius;
  const deep = radii[0] + radii[1] + r;
  const middle = center.clone().addScaledVector(toward, radii[0] - radii[1]);
  for (const sign of [-1, 1]) {
    const along = first.clone().normalize().addScaledVector(second.clone().normalize(), sign);
    along.normalize();
    const aside = along.clone().cross(toward).normalize();
    for (const beside of [-1, 1]) {
      const loop = Array.from({ length: 15 }, (_, i) => {
        const angle = (i / 14) * Math.PI * 2;
        // Straight along the sides, and round over each bar.
        const round = (value: number): number => Math.sign(value) * Math.abs(value) ** 0.8;
        const wide = lerp(radii[1], radii[0], 0.5 + 0.5 * Math.cos(angle)) * 1.35 + r;
        return middle
          .clone()
          .addScaledVector(toward, round(Math.cos(angle)) * (deep + (sign > 0 ? r * 1.4 : 0)))
          .addScaledVector(along, round(Math.sin(angle)) * wide)
          .addScaledVector(aside, beside * r);
      });
      parts.add(look.group ?? 'rope', tube(loop, r, 5), look.color ?? SEA.rope);
    }
  }
}

/**
 * Cloth that somebody wound around a rope where it runs over an edge. Each turn lies over the last
 * one, and twine holds both ends. `path` is the middle of the rope.
 */
export function chafeGuard(
  parts: PartBin,
  path: readonly Vector3[],
  { radius, color = PALETTE.canvas }: { radius: number; color?: Color },
): void {
  const width = radius * 2.1;
  const steps = 9;
  const count = Math.max(2, Math.round(lengthOf(path) / width)) * steps;
  const middle = resampled(path, lengthOf(path) / count);
  const along = tangents(middle);
  const inner = radius * 1.1;
  const thick = Math.max(0.006, radius * 0.32);
  let first = new Vector3(0, 1, 0).cross(along[0]!);
  if (first.lengthSq() < 0.01) first = new Vector3(1, 0, 0);
  // Across the strip: from under the next turn, up over the last one, and down its edge.
  const strip = middle.map((point, i) => {
    const axis = along[i]!;
    first = carried(first, along[i - 1] ?? axis, axis);
    const angle = (i / steps) * Math.PI * 2;
    const out = first
      .clone()
      .multiplyScalar(Math.cos(angle))
      .addScaledVector(axis.clone().cross(first), Math.sin(angle));
    const spot = (ahead: number, high: number): Vector3 =>
      point.clone().addScaledVector(axis, ahead).addScaledVector(out, high);
    return [
      spot(-width * 0.62, inner + thick * 0.25),
      spot(-width * 0.1, inner + thick * 1.1),
      spot(width * 0.5, inner + thick * 1.25),
      spot(width * 0.56, inner),
    ];
  });
  const cloth = gridSurface(strip, { flip: true });
  parts.add('cloth', cloth, (_p, _n, index) => shade(color, [0.72, 0.96, 1.06, 0.7][index % 4]!));
  const last = middle.length - 1;
  for (const i of [1, last - 1])
    lashing(
      parts,
      { center: middle[i]!, axis: along[i]!, radius: inner + thick * 0.9, turns: 3 },
      { radius: Math.max(0.0035, radius * 0.2), color: SEA.oldRope },
    );
}

// --- Castings -----------------------------------------------------------------------------------

export interface BeamShape {
  width: number;
  height: number;
  /** Radius of its edges. A mold leaves none sharp. */
  soften?: number;
  /** Width and height at the far end, as a share of those at the start. */
  taper?: number;
  /** Points along it, where bands of salt and water need corners. */
  rows?: number;
  /** Which way its height points. */
  up?: Vector3;
}

/** A bar cast from magnesium, from one point to another, with round edges and closed ends. */
export function castBeam(from: Vector3, to: Vector3, shape: BeamShape): BufferGeometry {
  const { width, height, soften = 0.012, taper = 1, rows = 1, up = new Vector3(0, 1, 0) } = shape;
  const axis = to.clone().sub(from).normalize();
  const side = axis.clone().cross(up).normalize();
  if (side.lengthSq() < 0.5) side.set(1, 0, 0);
  const high = side.clone().cross(axis).normalize();
  const length = from.distanceTo(to);
  const section = (along: number, inset: number): Vector3[] => {
    const size = lerp(1, taper, along / length);
    return roundedRectangle(width * size - inset * 2, height * size - inset * 2, soften, 2).map(
      ({ x, y }) =>
        from.clone().addScaledVector(axis, along).addScaledVector(side, x).addScaledVector(high, y),
    );
  };
  const edge = soften * 0.6;
  const middle = Array.from({ length: rows + 1 }, (_, i) =>
    section(lerp(edge, length - edge, i / rows), 0),
  );
  const skin = gridSurface(middle, { closed: true });
  const ends = [
    loftLoops([section(0, edge), middle[0]!], { capStart: true, orient: false }),
    loftLoops([middle[rows]!, section(length, edge)], { capEnd: true, orient: false }),
  ];
  return outwardFrom(mergeGeometries([skin, ...ends]), from.clone().lerp(to, 0.5));
}

/** Turns a closed part right side out, measured from a point inside of it. */
function outwardFrom(geometry: BufferGeometry, inside: Vector3): BufferGeometry {
  const position = geometry.getAttribute('position');
  const index = geometry.index!;
  const corner = (i: number): Vector3 =>
    new Vector3().fromBufferAttribute(position, index.getX(i)).sub(inside);
  let volume = 0;
  for (let i = 0; i < index.count; i += 3)
    volume += corner(i).dot(corner(i + 1).cross(corner(i + 2)));
  if (volume >= 0) return geometry;
  const turnedOver = Array.from(index.array);
  for (let i = 0; i < turnedOver.length; i += 3)
    [turnedOver[i + 1], turnedOver[i + 2]] = [turnedOver[i + 2]!, turnedOver[i + 1]!];
  geometry.setIndex(turnedOver);
  geometry.computeVertexNormals();
  return geometry;
}

/** The head of a steel bolt on its washer, sunk a little into what it holds. */
export function bolt(parts: PartBin, at: Vector3, facing: Vector3, radius = 0.014): void {
  const foot = at.clone().addScaledVector(facing, -0.003);
  parts.add('steel', button(foot, facing, radius * 1.6, 0.007, 8), oldSteel);
  parts.add(
    'steel',
    button(foot.clone().addScaledVector(facing, 0.006), facing, radius, radius * 0.9, 6),
    oldSteel,
  );
}

/** How a cleat lies: the middle of its foot, the way its horns point, and what is up on it. */
export interface CleatAt {
  position: Vector3;
  along: Vector3;
  up?: Vector3;
  /** From horn to horn. */
  length?: number;
}

const frameOf = ({ position, along, up = new Vector3(0, 1, 0), length = 0.3 }: CleatAt) => {
  const x = along.clone().normalize();
  const y = up.clone().normalize();
  const z = x.clone().cross(y);
  const at = (a: number, b: number, c: number): Vector3 =>
    position.clone().addScaledVector(x, a).addScaledVector(y, b).addScaledVector(z, c);
  return { at, y, length };
};

/** A cleat with two horns, cast in one piece and held by two of the ship's bolts. */
export function cleat(parts: PartBin, where: CleatAt, paint: Paint = SEA.magnesium): void {
  const { at, y, length } = frameOf(where);
  const oval = (height: number, long: number, wide: number): Vector3[] =>
    Array.from({ length: 12 }, (_, i) => {
      const angle = (i / 12) * Math.PI * 2;
      return at(Math.cos(angle) * long, height, Math.sin(angle) * wide);
    });
  const l = length;
  parts.add(
    'cast',
    loftLoops(
      [
        oval(-0.004, l * 0.33, l * 0.115),
        oval(l * 0.035, l * 0.33, l * 0.115),
        oval(l * 0.06, l * 0.16, l * 0.07),
        oval(l * 0.17, l * 0.14, l * 0.055),
      ],
      { capStart: true },
    ),
    paint,
  );
  const horn = Array.from({ length: 9 }, (_, i) => {
    const share = i / 4 - 1;
    return at((share * l) / 2, l * (0.19 + 0.07 * share * share), 0);
  });
  parts.add(
    'cast',
    tube(horn, (t) => l * 0.062 * (1 - 0.55 * (2 * t - 1) ** 4), 8),
    paint,
  );
  for (const side of [-1, 1]) bolt(parts, at(side * l * 0.255, l * 0.05, 0), y, l * 0.036);
}

/**
 * The line of a rope that is made fast on a cleat: it comes in from `from`, goes once around the
 * foot, and crosses over the horns.
 */
export function cleatHitch(where: CleatAt, radius: number, from: Vector3): Vector3[] {
  const { at, length: l } = frameOf(where);
  const reach = l * 0.36;
  const low = l * 0.1;
  const high = l * 0.25 + radius;
  const turns: Vector3[] = [];
  for (let i = 0; i <= 8; i += 1) {
    const angle = (i / 8) * Math.PI * 1.6 - Math.PI / 2;
    turns.push(at(Math.cos(angle) * l * 0.24, low, Math.sin(angle) * (l * 0.08 + radius)));
  }
  for (let i = 0; i <= 18; i += 1) {
    const angle = (i / 18) * Math.PI * 2.9 + 0.4;
    const over = Math.cos(angle) ** 2;
    const crossed = Math.floor((angle + Math.PI / 2) / Math.PI);
    turns.push(
      at(
        Math.sin(angle) * reach,
        lerp(low + radius * 1.2, high + crossed * radius * 0.9, smoothstep(0.1, 0.75, over)),
        Math.sin(angle * 2) * (l * 0.075 + radius),
      ),
    );
  }
  return resampled([from, ...turns], radius * 2.4);
}

/** A post for ropes, cast hollow, with a head that keeps them from slipping off. */
export function bollard(
  parts: PartBin,
  {
    foot,
    height = 0.4,
    radius = 0.075,
    lean = new Vector3(),
  }: { foot: Vector3; height?: number; radius?: number; lean?: Vector3 },
  paint: Paint,
): void {
  const r = radius;
  const outline: [number, number][] = [
    [r * 1.5, 0],
    [r * 1.42, 0.02],
    [r * 1.08, 0.055],
    [r, 0.11],
    [r * 0.97, height * 0.6],
    [r * 1.06, height * 0.78],
    [r * 1.5, height * 0.87],
    [r * 1.56, height * 0.93],
    [r * 1.38, height * 0.985],
    [r * 0.7, height],
    [0, height * 1.01],
  ];
  const post = turned(outline, [0, 0, 0], 16);
  const position = post.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    const share = position.getY(i) / height;
    position.setXYZ(
      i,
      position.getX(i) + foot.x + lean.x * share,
      position.getY(i) + foot.y,
      position.getZ(i) + foot.z + lean.z * share,
    );
  }
  parts.add('cast', post, paint);
}

// --- Fenders and weed ---------------------------------------------------------------------------

export interface FenderShape {
  /** Middle of its top, where the eye for its line is. */
  top: Vector3;
  length: number;
  radius: number;
}

/** Radius of a fender at a share of its length, from its top. */
export const fenderGirth = (share: number): number =>
  Math.max(0.16, Math.min(1, 1.08 * Math.sin(Math.PI * lerp(0.05, 0.95, share)) ** 0.55));

/**
 * A fender that somebody plaited from worn-out rope around a core of dry weed. Its strands run
 * around it both ways of a day's work: a spiral of ridges, and hoops that keep it from bursting.
 */
export function fender(
  parts: PartBin,
  { top, length, radius }: FenderShape,
  place: SeaPlace,
  color: Color = SEA.oldRope,
): void {
  const [sides, rows, strands] = [26, 11, 13];
  const at = (row: number, k: number): Vector3 => {
    const share = row / rows;
    const isRidge = k % 2 === 0;
    const angle = ((k / sides) * strands * 2 * Math.PI) / strands + share * 2.1;
    const r = radius * fenderGirth(share) * (isRidge ? 1 : 0.915);
    return new Vector3(
      top.x + Math.cos(angle) * r,
      top.y - share * length,
      top.z + Math.sin(angle) * r,
    );
  };
  const loops = Array.from({ length: rows + 1 }, (_, row) =>
    Array.from({ length: sides }, (_, k) => at(row, k)),
  );
  const worn = seaworn(color, place);
  const body = gridSurface(loops, { closed: true });
  const caps = [
    loftLoops([loops[0]!.map((p) => p.clone())], { capStart: true, orient: false }),
    loftLoops([loops[rows]!.map((p) => p.clone())], { capEnd: true, orient: false }),
  ];
  const whole = outwardFrom(
    mergeGeometries([body, ...caps]),
    new Vector3(top.x, top.y - length / 2, top.z),
  );
  parts.add('rope', whole, (position, normal, index) => {
    const tone = typeof worn === 'function' ? worn(position, normal, index) : worn;
    const isGroove = index < (rows + 1) * sides && (index % sides) % 2 === 1;
    return tone.clone().multiplyScalar(isGroove ? 0.62 : 1);
  });
  for (const share of [0.13, 0.5, 0.87]) {
    const center = new Vector3(top.x, top.y - share * length, top.z);
    const tone = shade(color, center.y < wetUpTo(place) ? 0.42 : 0.82);
    lashing(
      parts,
      { center, axis: new Vector3(0, 1, 0), radius: radius * fenderGirth(share) * 0.97, turns: 2 },
      { radius: radius * 0.055, color: tone },
    );
  }
}

/** Weed that holds on where the water comes and goes: a few flat tongues that hang from a point. */
export function weedTuft(
  parts: PartBin,
  { root, length, count = 5, spread = 0.05 }: WeedTuft,
  random: () => number,
): void {
  for (let i = 0; i < count; i += 1) {
    const angle = ((i + random() * 0.7) / count) * Math.PI * 2;
    const out = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    const side = new Vector3(-out.z, 0, out.x);
    const long = length * lerp(0.55, 1, random());
    const wide = lerp(0.012, 0.024, random());
    const rows = [0, 0.4, 1].map((t) => {
      const middle = root
        .clone()
        .addScaledVector(out, spread * Math.sqrt(t + 0.04))
        .add(new Vector3(0, -long * t, 0));
      const half = wide * (1 - 0.65 * t);
      return [middle.clone().addScaledVector(side, -half), middle.addScaledVector(side, half)];
    });
    parts.add('rope', gridSurface(rows, { flip: true }), shade(SEA.weed, lerp(0.8, 1.5, random())));
  }
}

export interface WeedTuft {
  root: Vector3;
  length: number;
  count?: number;
  /** How far the tongues hang out from the middle. */
  spread?: number;
}

// --- Meshes -------------------------------------------------------------------------------------

/**
 * Makes a mesh of each group that is in use. Nothing gets dust: there is no soil here, and the salt
 * is in the colors. `glows` holds the color and the brightness of groups that shine.
 */
export function dressSea(
  parts: PartBin,
  { surfaces }: BuildContext,
  glows: Readonly<Record<string, readonly [color: Color, brightness: number]>> = {},
): Group {
  const root = new Group();
  const left = new Set(Object.keys(parts.count()));
  const add = (group: string, material: () => Material, shadows = true): void => {
    if (left.delete(group)) root.add(parts.mesh(group, material(), shadows));
  };
  const plain = { vertexColors: true, color: 0xffffff, dust: 0, variation: 0.08 } as const;
  add('rope', () => surfaces.createSurface({ ...plain, roughness: 0.96 }));
  add('cloth', () => surfaces.createSurface({ ...plain, roughness: 0.9, side: DoubleSide }));
  add('wood', () => surfaces.createSurface({ ...plain, roughness: 0.8 }));
  add('cast', () => surfaces.createSurface({ ...plain, roughness: 0.66, metalness: 0.05 }));
  add('steel', () => surfaces.createSurface({ ...plain, roughness: 0.5, metalness: 0.4 }));
  add('glass', () => surfaces.createGlass({ dust: 0 }), false);
  for (const [group, [color, brightness]] of Object.entries(glows))
    add(group, () => surfaces.createGlow(color, brightness), false);
  if (left.size > 0) throw new Error(`No material for ${[...left].join(', ')}`);
  return root;
}
