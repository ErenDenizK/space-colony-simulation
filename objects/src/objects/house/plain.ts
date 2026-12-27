import { BoxGeometry, type BufferGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { gridSurface, loftLoops, place } from '../../kit/shapes';

/**
 * Plain pieces for the many small things of a house. A town shows sixty houses, so what nobody can
 * see is left out from the start: the back of a nut, the underside of a shelf.
 */

const FACES = { right: 0, left: 1, top: 2, bottom: 3, front: 4, back: 5 } as const;
type Face = keyof typeof FACES;

/** A box with square edges, without the faces named in `hidden`. */
export function slab(
  size: [number, number, number],
  center: Vector3 | [number, number, number],
  options: { rotation?: [number, number, number]; hidden?: readonly Face[] } = {},
): BufferGeometry {
  const { rotation = [0, 0, 0], hidden = [] } = options;
  const box = new BoxGeometry(...size);
  const left: readonly number[] = hidden.map((face) => FACES[face]);
  box.setIndex(Array.from(box.index!.array).filter((_, i) => !left.includes(Math.floor(i / 6))));
  return place(box, center, rotation);
}

/** A square bar from one point to another. `up` tells which way its height runs. */
export function beam(
  from: Vector3,
  to: Vector3,
  [width, height]: [number, number],
  up = new Vector3(0, 1, 0),
): BufferGeometry {
  const along = to.clone().sub(from);
  const length = along.length();
  along.divideScalar(length);
  const across = up.clone().cross(along).normalize();
  const turn = new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(across, along.clone().cross(across), along),
  );
  const box = new BoxGeometry(width, height, length);
  // Both ends stand in something.
  box.setIndex(Array.from(box.index!.array).slice(0, 24));
  return box.applyMatrix4(
    new Matrix4().compose(from.clone().lerp(to, 0.5), turn, new Vector3(1, 1, 1)),
  );
}

/** The narrow hem of a cloth, a hair above it: `edge` is its rim, `inner` where the seam runs. */
export function hem(
  edge: readonly Vector3[],
  inner: readonly Vector3[],
  toEye: Vector3,
): BufferGeometry {
  const across = inner[0]!.clone().sub(edge[0]!);
  const along = edge[1]!.clone().sub(edge[0]!);
  return gridSurface([[...edge], [...inner]], { flip: along.cross(across).dot(toEye) < 0 });
}

/** A flat cap that stands on `at`: a nut with six sides, or the head of a bolt. */
export function cap(
  at: Vector3,
  axis: Vector3,
  radius: number,
  height: number,
  sides = 6,
): BufferGeometry {
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), axis.clone().normalize());
  const ring = (z: number): Vector3[] =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      return new Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, z)
        .applyQuaternion(turn)
        .add(at);
    });
  return loftLoops([ring(-0.004), ring(height)], { capEnd: true, orient: false });
}

/**
 * A thin wall turned around an upright axis, open at both ends. The outline runs up the outside, and
 * may go on over a rim and down the inside.
 */
export function openTurned(
  outline: readonly (readonly [number, number])[],
  center: Vector3,
  sides: number,
): BufferGeometry {
  const loops = outline.map(([radius, height]) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      return new Vector3(Math.cos(angle) * radius, height, -Math.sin(angle) * radius).add(center);
    }),
  );
  return loftLoops(loops, { orient: false });
}

/** A strap without thickness that lies on something: `normals` point away from what it lies on. */
export function band(
  path: readonly Vector3[],
  normals: readonly Vector3[],
  width: number,
): BufferGeometry {
  return gridSurface(
    path.map((point, i) => {
      const along = path[Math.min(path.length - 1, i + 1)]!.clone().sub(path[Math.max(0, i - 1)]!);
      const side = along.cross(normals[i]!).setLength(width / 2);
      return [point.clone().sub(side), point.clone().add(side)];
    }),
  );
}

/** A strap of the same kind whose width runs along the house, whatever its path. */
export function ribbon(path: readonly Vector3[], width: number): BufferGeometry {
  return gridSurface(
    path.map((point) =>
      [-0.5, 0.5].map((share) => point.clone().add(new Vector3(width * share, 0, 0))),
    ),
    { flip: path[path.length - 1]!.z > path[0]!.z },
  );
}

/** A cord that runs straight from one stop to the next. `lift` leads it over what lies between. */
export function cord(
  stops: readonly Vector3[],
  radius: number,
  lift?: (leg: number, share: number) => Vector3 | null,
): BufferGeometry {
  const path = stops.flatMap((stop, leg) => {
    const between = lift && leg + 1 < stops.length ? [0.3, 0.7].map((u) => lift(leg, u)) : [];
    return [stop, ...between.filter((point) => point !== null)];
  });
  // Three sides are enough. The kit's rope guesses its outside from its volume, which an open zigzag
  // does not have, so the sides are laid out here.
  let normal = new Vector3(0, 1, 0);
  const rows = path.map((point, i) => {
    const tangent = path[Math.min(path.length - 1, i + 1)]!.clone().sub(path[Math.max(0, i - 1)]!);
    tangent.normalize();
    if (i === 0 && Math.abs(tangent.y) > 0.9) normal = new Vector3(1, 0, 0);
    normal = normal.clone().addScaledVector(tangent, -normal.dot(tangent)).normalize();
    const other = tangent.clone().cross(normal);
    return [0, 1, 2].map((side) => {
      const angle = (side / 3) * Math.PI * 2;
      return point
        .clone()
        .addScaledVector(normal, Math.cos(angle) * radius)
        .addScaledVector(other, Math.sin(angle) * radius);
    });
  });
  return gridSurface(rows, { closed: true });
}
