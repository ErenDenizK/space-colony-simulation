import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  Matrix3,
  Quaternion,
  Vector2,
  Vector3,
} from 'three';
import {
  loftLoops,
  gridSurface,
  orientOutward,
  type Paint,
  type PartBin,
  roundedRectangle,
} from './shapes';

/**
 * Every hard part is built in its own space: x to the right, y up, z out of the wall toward the
 * viewer, in meters. A placement carries that space to the object.
 */
export type Space = (x: number, y: number, z: number) => Vector3;

export type Point = Vector3 | readonly [number, number, number];

export interface Placement {
  position: Point;
  /** Direction the part looks in, out of its wall. The default is +z. */
  facing?: Point;
  /** What is up on that wall. The default is +y, or -z on a face that looks up or down. */
  up?: Point;
  /** Turn around `facing`, in radians, counterclockwise for the viewer. */
  turn?: number;
}

export type At = Space | Placement;

/** Roles a part gives to its pieces. Callers map each role to a group of their `PartBin`. */
export interface Groups {
  /** Painted metal, rubber, boards. */
  hard: string;
  /** Bare metal: bolts, pins, rods. */
  fittings: string;
  /** What a hand holds. Separate, because a thin bar may need a mesh that casts no shadow. */
  grip: string;
  /** Reveals and linings, which often take the light of a room. */
  lining: string;
  glass: string;
  glow: string;
  /** Soil that lies against a foot. Give it `surfaces.ground`. */
  ground: string;
}

const DEFAULT_GROUPS: Groups = {
  hard: 'hard',
  fittings: 'fittings',
  grip: 'hard',
  lining: 'hard',
  glass: 'glass',
  glow: 'glow',
  ground: 'ground',
};

export interface PartOptions {
  at: At;
  /** Renames groups, for example `{ lining: 'room' }`. */
  groups?: Partial<Groups>;
}

/** Puts the solid pieces of a part into one group, for example all of it in a lit bay. */
export const allIn = (group: string): Partial<Groups> => ({
  hard: group,
  fittings: group,
  grip: group,
  lining: group,
});

export const toVector = (point: Point): Vector3 =>
  point instanceof Vector3 ? point.clone() : new Vector3(...point);

export function toSpace(at: At): Space {
  if (typeof at === 'function') return at;
  const origin = toVector(at.position);
  const out = toVector(at.facing ?? [0, 0, 1]).normalize();
  const fallback: Point = Math.abs(out.y) > 0.99 ? [0, 0, -1] : [0, 1, 0];
  const up = toVector(at.up ?? fallback);
  up.addScaledVector(out, -up.dot(out)).normalize();
  if (at.turn) up.applyAxisAngle(out, at.turn);
  const right = up.clone().cross(out);
  return (x, y, z) =>
    origin.clone().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(out, z);
}

/** A space inside another one, for parts made of parts. */
export function within(outer: Space, inner: At): Space {
  const space = toSpace(inner);
  return (x, y, z) => {
    const p = space(x, y, z);
    return outer(p.x, p.y, p.z);
  };
}

/** Takes pieces in a part's own space, paints them there, and hands them to the bin in place. */
export class Bench {
  readonly space: Space;
  readonly groups: Groups;

  constructor(
    private readonly parts: PartBin,
    options: PartOptions,
  ) {
    this.space = toSpace(options.at);
    this.groups = { ...DEFAULT_GROUPS, ...options.groups };
  }

  /** Options for a part that belongs to this one. */
  inside(at: At): PartOptions {
    return { at: within(this.space, at), groups: this.groups };
  }

  add(role: keyof Groups, geometry: BufferGeometry, paint: Paint): void {
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const colors: Color[] = [];
    // Paint before moving: wear and shade follow the part, whichever wall it hangs on.
    if (typeof paint === 'function')
      for (let i = 0; i < position.count; i += 1)
        colors.push(
          paint(
            new Vector3().fromBufferAttribute(position, i),
            new Vector3().fromBufferAttribute(normal, i),
            i,
          ).clone(),
        );
    this.parts.add(
      this.groups[role],
      carry(geometry, this.space),
      typeof paint === 'function' ? (_p, _n, index) => colors[index]! : paint,
    );
  }
}

/** Moves a geometry through a space, which may mirror or bend it, and turns its normals along. */
function carry(geometry: BufferGeometry, space: Space): BufferGeometry {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const e = 0.001;
  const slopes = new Matrix3();
  const n = new Vector3();
  let isMirrored = false;
  const moved = new Float32Array(position.count * 3);
  const turned = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const p = space(x, y, z);
    const dx = space(x + e, y, z).sub(p);
    const dy = space(x, y + e, z).sub(p);
    const dz = space(x, y, z + e).sub(p);
    slopes.set(dx.x, dy.x, dz.x, dx.y, dy.y, dz.y, dx.z, dy.z, dz.z).multiplyScalar(1 / e);
    if (i === 0) isMirrored = slopes.determinant() < 0;
    n.fromBufferAttribute(normal, i).applyMatrix3(slopes.invert().transpose()).normalize();
    p.toArray(moved, i * 3);
    n.toArray(turned, i * 3);
  }
  geometry.setAttribute('position', new BufferAttribute(moved, 3));
  geometry.setAttribute('normal', new BufferAttribute(turned, 3));
  if (isMirrored) {
    const index = geometry.index
      ? Array.from(geometry.index.array)
      : Array.from({ length: position.count }, (_, i) => i);
    for (let i = 0; i < index.length; i += 3) {
      const swap = index[i + 1]!;
      index[i + 1] = index[i + 2]!;
      index[i + 2] = swap;
    }
    geometry.setIndex(index);
  }
  return geometry;
}

export const flat: Space = (x, y, z) => new Vector3(x, y, z);
export const OUT = new Vector3(0, 0, 1);

/** Steps for a quarter circle whose segments stray less than half a millimeter, so none can be seen. */
export const stepsFor = (radius: number): number =>
  Math.max(
    4,
    Math.min(24, Math.ceil(Math.PI / 4 / Math.acos(1 - 0.0005 / Math.max(radius, 0.01)))),
  );

/** A washer, a cap, or a screw head: like `button`, without the back that nobody can see. */
export function stud(
  at: Vector3,
  axis: Vector3,
  radius: number,
  height: number,
  sides = 12,
  hasBack = false,
): BufferGeometry {
  const turn = new Quaternion().setFromUnitVectors(OUT, axis.clone().normalize());
  const bevel = Math.min(radius, height) * 0.4;
  const ring = (r: number, z: number): Vector3[] =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      return new Vector3(Math.cos(angle) * r, Math.sin(angle) * r, z).applyQuaternion(turn).add(at);
    });
  return loftLoops([ring(radius, 0), ring(radius, height - bevel), ring(radius - bevel, height)], {
    capStart: hasBack,
    capEnd: true,
    orient: false,
  });
}

/** A nut or a bolt head with six flat faces, standing on `at`. */
export function hexagon(
  at: Vector3,
  axis: Vector3,
  radius: number,
  height: number,
): BufferGeometry {
  const solid = stud(at, axis, radius, height, 6, true).toNonIndexed();
  solid.computeVertexNormals();
  return solid;
}

/** A bolt head that stands on the plane z, looking out. */
export const bolt = (x: number, y: number, z: number, radius = 0.013): BufferGeometry =>
  hexagon(new Vector3(x, y, z - 0.001), OUT, radius, radius * 0.85);

/** An outline turned around the axis of a part (z). Smooth, for domes, caps, and rims. */
export function smoothTurned(
  outline: readonly (readonly [radius: number, z: number])[],
  sides = 24,
): BufferGeometry {
  return orientOutward(
    gridSurface(
      outline.map(([radius, z]) =>
        Array.from({ length: sides }, (_, i) => {
          const angle = (i / sides) * Math.PI * 2;
          return new Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, z);
        }),
      ),
      { closed: true },
    ),
  );
}

/**
 * Points at one even pitch around a rounded rectangle, the same on all four sides. No point lies on
 * an axis, so mullions and hangers stay clear of bolts.
 */
export function evenlyAround(
  width: number,
  height: number,
  radius: number,
  pitchMeters: number,
): Vector2[] {
  const outline = roundedRectangle(width, height, radius, 24);
  // Start in the middle of the right side.
  outline.unshift(new Vector2(width / 2, 0));
  outline.push(new Vector2(width / 2, 0));
  const lengths = [0];
  for (let i = 1; i < outline.length; i += 1)
    lengths.push(lengths[i - 1]! + outline[i]!.distanceTo(outline[i - 1]!));
  const total = lengths.at(-1)!;
  const count = 4 * Math.max(1, Math.round(total / pitchMeters / 4));
  return Array.from({ length: count }, (_, i) => {
    const wanted = ((i + 0.5) / count) * total;
    const next = Math.max(
      1,
      lengths.findIndex((length) => length >= wanted),
    );
    const share = (wanted - lengths[next - 1]!) / (lengths[next]! - lengths[next - 1]!);
    return outline[next - 1]!.clone().lerp(outline[next]!, share);
  });
}
