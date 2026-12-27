import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { type Paint, PartBin } from '../../objects/src/kit/shapes';

/** Signed distance to a solid, in meters: negative inside it. */
export type Solid = (point: Vector3) => number;

/** A box with round edges along z, such as a crate that looks to the front. */
export function crateSolid(
  center: readonly [x: number, y: number],
  size: readonly [width: number, height: number],
  radius: number,
  [back, front]: readonly [number, number],
): Solid {
  return ({ x, y, z }) => {
    const qx = Math.abs(x - center[0]) - size[0] / 2 + radius;
    const qy = Math.abs(y - center[1]) - size[1] / 2 + radius;
    const round = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
    return Math.max(round - radius, back - z, z - front);
  };
}

interface Corner {
  place: Vector3;
  facing: Vector3;
  color: Color;
  away: number;
}

/** Cuts a painted surface where it enters a solid and keeps what lies outside. */
function trimmed(source: BufferGeometry, solid: Solid): BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source;
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const paint = geometry.getAttribute('color');
  const places: number[] = [];
  const facings: number[] = [];
  const colors: number[] = [];
  const between = (a: Corner, b: Corner): Corner => {
    // The surface of the solid may bend between the two, so the crossing is searched for.
    let [low, high] = [0, 1];
    for (let step = 0; step < 9; step += 1) {
      const middle = (low + high) / 2;
      if (solid(a.place.clone().lerp(b.place, middle)) > 0 === a.away > 0) low = middle;
      else high = middle;
    }
    return {
      place: a.place.clone().lerp(b.place, low),
      facing: a.facing.clone().lerp(b.facing, low).normalize(),
      color: a.color.clone().lerp(b.color, low),
      away: 0,
    };
  };
  for (let i = 0; i < position.count; i += 3) {
    const corners = [0, 1, 2].map((k): Corner => {
      const place = new Vector3().fromBufferAttribute(position, i + k);
      return {
        place,
        facing: new Vector3().fromBufferAttribute(normal, i + k),
        color: new Color().fromBufferAttribute(paint, i + k),
        away: solid(place),
      };
    });
    const kept: Corner[] = [];
    corners.forEach((corner, k) => {
      const next = corners[(k + 1) % 3]!;
      if (corner.away > 0) kept.push(corner);
      if (corner.away > 0 !== next.away > 0) kept.push(between(corner, next));
    });
    for (let k = 1; k + 1 < kept.length; k += 1)
      for (const { place, facing, color } of [kept[0]!, kept[k]!, kept[k + 1]!]) {
        places.push(place.x, place.y, place.z);
        facings.push(facing.x, facing.y, facing.z);
        colors.push(color.r, color.g, color.b);
      }
  }
  const result = new BufferGeometry();
  result.setAttribute('position', new BufferAttribute(Float32Array.from(places), 3));
  result.setAttribute('normal', new BufferAttribute(Float32Array.from(facings), 3));
  result.setAttribute('color', new BufferAttribute(Float32Array.from(colors), 3));
  return result;
}

/** Writes the paint of each corner into the geometry. */
function painted(geometry: BufferGeometry, paint: Paint): BufferGeometry {
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) {
    const color =
      paint instanceof Color
        ? paint
        : paint(
            new Vector3().fromBufferAttribute(position, i),
            new Vector3().fromBufferAttribute(normal, i),
            i,
          );
    color.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return geometry;
}

/** Hands everything on to another bin, cut where it would enter a solid. */
export class TrimmingBin extends PartBin {
  constructor(
    private readonly target: PartBin,
    private readonly solids: readonly Solid[],
  ) {
    super();
  }

  override add(group: string, geometry: BufferGeometry, paint: Paint): this {
    // Painted first, because a cut changes the order of the corners.
    let left = painted(geometry, paint);
    for (const solid of this.solids) {
      const box = left.getAttribute('position');
      const point = new Vector3();
      let touches = false;
      for (let i = 0; i < box.count && !touches; i += 1)
        touches = solid(point.fromBufferAttribute(box, i)) <= 0;
      if (touches) left = trimmed(left, solid);
    }
    const colors = left.getAttribute('color');
    if (colors.count > 0)
      this.target.add(group, left, (_position, _normal, index) =>
        new Color().fromBufferAttribute(colors, index),
      );
    return this;
  }
}
