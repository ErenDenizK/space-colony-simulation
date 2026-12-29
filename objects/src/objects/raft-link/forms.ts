/** Shapes that the parts of a bridge share: boards, plates with holes, and round bars that lie level. */
import {
  BufferGeometry,
  type Color,
  ExtrudeGeometry,
  Path,
  Quaternion,
  Shape,
  Vector2,
  Vector3,
} from 'three';
import {
  mergeGeometries,
  mergeVertices,
  toCreasedNormals,
} from 'three/addons/utils/BufferGeometryUtils.js';
import { shade } from '../../kit/palette';
import { lengthOf, resampled, tube } from '../../kit/sea';
import { gridSurface, loftLoops, orientOutward, type PartBin } from '../../kit/shapes';

export const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** A place on a plate that stands upright along the bridge: z, and height. */
export type Upright = readonly [z: number, y: number];

const flat = (line: readonly Upright[]): Vector2[] => line.map(([z, y]) => new Vector2(z, y));

/** Points around a hole or a round end. Angles count from +z toward +y. */
export const arc = (
  [z, y]: Upright,
  radius: number | readonly [z: number, y: number],
  from: number,
  to: number,
  steps: number,
): Upright[] => {
  const [wide, high] = typeof radius === 'number' ? [radius, radius] : radius;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / steps;
    return [z + Math.cos(angle) * wide, y + Math.sin(angle) * high] as const;
  });
};

export const hole = (at: Upright, radius: Parameters<typeof arc>[1], steps = 12): Upright[] =>
  arc(at, radius, 0, Math.PI * 2, steps).slice(0, -1);

/** A plate with any outline and holes, cast upright. `x` is the middle of its thickness. */
export function plate(
  outline: readonly Upright[],
  { x, thick, holes = [], bevel = 0.01 }: PlateShape,
): BufferGeometry {
  const shape = new Shape(flat(outline));
  shape.holes.push(...holes.map((line) => new Path(flat(line))));
  const raw = new ExtrudeGeometry(shape, {
    depth: thick - 2 * bevel,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 1,
    steps: 1,
  });
  raw.deleteAttribute('uv');
  raw.translate(0, 0, bevel - thick / 2).rotateY(-Math.PI / 2);
  return mergeVertices(toCreasedNormals(raw, 0.5).translate(x, 0, 0), 1e-5);
}

export interface PlateShape {
  x: number;
  thick: number;
  holes?: readonly (readonly Upright[])[];
  bevel?: number;
}

/** A solid turned around a level line along z. `outline` holds radius and z, from one end to the other. */
export function turnedAlong(
  outline: readonly (readonly [radius: number, z: number])[],
  [x, y]: readonly [x: number, y: number],
  sides = 16,
): BufferGeometry {
  const loops = outline.map(([radius, z]) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = ((i + 0.5) / sides) * Math.PI * 2;
      return v3(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, z);
    }),
  );
  return loftLoops(loops, { capStart: true, capEnd: true });
}

export interface BoardShape {
  /** Middle of its upper face. */
  top: Vector3;
  /** Half its length along x, and its width along z. */
  half: number;
  wide: number;
  thick: number;
  /** How much its middle is worn hollow by feet. */
  hollow?: number;
  /** Turn around the vertical, in radians. */
  turn?: number;
}

/** Shares of half its length at which a board has corners, so that wear can show between them. */
const ALONG = [-1, -0.42, 0.42, 1];

/** A board that lies across a way. Its long edges are cut, and it has corners where feet wear it. */
export function board({
  top,
  half,
  wide,
  thick,
  hollow = 0,
  turn = 0,
}: BoardShape): BufferGeometry {
  const cut = Math.min(0.009, thick / 3);
  const w = wide / 2;
  const section: [z: number, y: number][] = [
    [-w + cut, 0],
    [w - cut, 0],
    [w, -cut],
    [w, -thick],
    [-w, -thick],
    [-w, -cut],
    [-w + cut, 0],
  ];
  const [sine, cosine] = [Math.sin(turn), Math.cos(turn)];
  const at = (share: number, [z, y]: readonly [number, number]): Vector3 => {
    const x = share * half;
    const worn = y > -thick ? hollow * (1 - share * share) ** 2 : 0;
    return v3(top.x + x * cosine + z * sine, top.y + y - worn, top.z + z * cosine - x * sine);
  };
  const skin = loftLoops(
    section.map((point) => ALONG.map((share) => at(share, point))),
    { closed: false, orient: false },
  );
  const ends = [-1, 1].map((share) => {
    const ring = section.slice(0, -1).map((point) => at(share, point));
    const geometry = new BufferGeometry().setFromPoints(share > 0 ? ring.toReversed() : ring);
    geometry.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);
    geometry.computeVertexNormals();
    return geometry;
  });
  return orientOutward(mergeGeometries([skin, ...ends]));
}

interface WindingShape {
  from: Vector3;
  to: Vector3;
  /** The two half axes of what the turns go around. */
  half: readonly [first: number, second: number];
  /** What they go around, if it is no ellipse: its corners along both half axes, in order. */
  around?: readonly (readonly [first: number, second: number])[];
  /** Direction of the first half axis. */
  first: Vector3;
  turns: number;
  thick: number;
  sides?: number;
}

/** Rows of corners across turns of rope: a groove, a ridge, a groove, and so on. */
function windingRows(shape: WindingShape): Vector3[][] {
  const { from, to, half, first, turns, thick, around, sides = 10 } = shape;
  const axis = to.clone().sub(from).normalize();
  const second = axis.clone().cross(first).normalize();
  const corners =
    around ??
    Array.from({ length: sides }, (_, k) => {
      const angle = ((k + 0.5) / sides) * Math.PI * 2;
      return [Math.cos(angle) * half[0], Math.sin(angle) * half[1]] as const;
    });
  return Array.from({ length: 2 * turns + 1 }, (_, row) => {
    const middle = from.clone().lerp(to, row / (2 * turns));
    const isEnd = row === 0 || row === 2 * turns;
    const out = row % 2 === 1 ? thick : isEnd ? -0.003 : thick * 0.5;
    return corners.map(([along, across]) => {
      const more = 1 + out / Math.hypot(along, across);
      return middle
        .clone()
        .addScaledVector(first, along * more)
        .addScaledVector(second, across * more);
    });
  });
}

/**
 * Turns of rope that lie side by side around something: a row of round ridges. It has a quarter of the
 * corners of a rope that is laid around it, and looks the same from a step away.
 */
export const windings = (shape: WindingShape): BufferGeometry =>
  orientOutward(gridSurface(windingRows(shape), { closed: true }));

/** The same as a part, with dark grooves, so that the turns can still be counted without shadows. */
export function addWindings(
  parts: PartBin,
  { color, ...shape }: WindingShape & { color: Color },
): void {
  const around = shape.around?.length ?? shape.sides ?? 10;
  const dark = shade(color, 0.6);
  parts.add('rope', windings(shape), (_position, _normal, index) =>
    Math.floor(index / around) % 2 === 1 ? color : dark,
  );
}

/** Head of a bolt, sunk a little into what it holds. A washer would be smaller than a pixel. */
export function boltHead(at: Vector3, facing: Vector3, radius: number): BufferGeometry {
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), facing);
  const loop = (r: number, y: number): Vector3[] =>
    Array.from({ length: 6 }, (_, i) => {
      const angle = (i / 6) * Math.PI * 2;
      return new Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r).applyQuaternion(turn).add(at);
    });
  return loftLoops([loop(radius * 1.2, -0.003), loop(radius, radius * 1.05)], { capEnd: true });
}

/** A solid turned around a level line along x, from an outline of radius and x. */
export const turnedAcross = (
  outline: readonly (readonly [radius: number, x: number])[],
  [y, z]: readonly [y: number, z: number],
  sides = 8,
): BufferGeometry =>
  turnedAlong(outline, [0, 0], sides)
    .rotateY(Math.PI / 2)
    .translate(0, y, z);

/** Cloth wound around a rope and tied at both ends: fuller in its middle, in uneven folds. */
export function wrap(path: readonly Vector3[], radius: number): BufferGeometry {
  const folds = 6;
  const line = resampled(path, lengthOf(path) / folds);
  const last = line.length - 1;
  return tube(
    line,
    (share) => {
      const i = Math.round(share * last);
      if (i === 0 || i === last) return radius * 1.12;
      if (i === 1 || i === last - 1) return radius * 1.24;
      return radius * (i % 2 === 0 ? 1.62 : 1.44);
    },
    6,
  );
}

/**
 * An end of limp cloth that hangs out of a knot: a band of one width, closed all around and cut off
 * square. It falls `aside` meters away from the knot, sways to `lee`, and turns a little.
 */
export function limpTail(
  from: Vector3,
  length: number,
  lee: Vector3,
  twist: number,
  aside: number,
): BufferGeometry {
  const loops = [0, 0.18, 0.42, 0.7, 1].map((share) => {
    const middle = from
      .clone()
      .addScaledVector(lee, length * (0.05 * Math.sin(share * 6 + twist) + 0.12 * share * share))
      .add(v3(aside * Math.sqrt(share), -length * share, 0));
    const angle = twist * (0.4 + 2 * share);
    const wide = share === 0 ? 0.012 : 0.031;
    const across = v3(Math.cos(angle), 0, Math.sin(angle));
    const out = v3(-across.z, 0, across.x);
    return (
      [
        [1, 0],
        [0.15, 0.008],
        [-1, 0],
        [-0.15, -0.008],
      ] as const
    ).map(([a, b]) =>
      middle
        .clone()
        .addScaledVector(across, a * wide)
        .addScaledVector(out, b),
    );
  });
  return loftLoops(loops, { capStart: true, capEnd: true });
}
