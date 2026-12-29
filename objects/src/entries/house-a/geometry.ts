import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  type Color,
  Curve,
  type Matrix4,
  Mesh,
  type MeshStandardMaterial,
  ShapeUtils,
  Vector2,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/** A point of a cross-section with its exact normal, so that rounded edges shade without facets. */
export interface ProfilePoint {
  x: number;
  y: number;
  nx: number;
  ny: number;
}

/** x, y, and the radius that rounds the corner. */
export type Corner = readonly [x: number, y: number, radius?: number];

/** Where a cross-section stands: `x` and `y` are its axes, `along` the direction of travel. */
export interface Frame {
  origin: Vector3;
  x: Vector3;
  y: Vector3;
  along: Vector3;
  /** Shrinks the section along its normals; used to round the ends of a block. */
  inset?: number;
  /** Turns the normals toward `along`, in radians. */
  tilt?: number;
}

const at = <T>(list: readonly T[], index: number): T => {
  const value = list[index];
  if (value === undefined) throw new Error(`No element at ${index}`);
  return value;
};

/**
 * Rounds the corners of a counterclockwise polygon. Normals point to the right of travel, which is
 * outside. An open line keeps its first and last points.
 */
export function roundCorners(corners: readonly Corner[], closed = true, steps = 3): ProfilePoint[] {
  const points: ProfilePoint[] = [];
  const count = corners.length;
  const normalOf = (from: Corner, to: Corner): [number, number] => {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const length = Math.hypot(dx, dy) || 1;
    return [dy / length, -dx / length];
  };
  for (let index = 0; index < count; index += 1) {
    const here = at(corners, index);
    const isEnd = !closed && (index === 0 || index === count - 1);
    if (isEnd) {
      const [nx, ny] =
        index === 0 ? normalOf(here, at(corners, 1)) : normalOf(at(corners, count - 2), here);
      points.push({ x: here[0], y: here[1], nx, ny });
      continue;
    }
    const before = at(corners, (index + count - 1) % count);
    const after = at(corners, (index + 1) % count);
    const [ax, ay] = normalOf(before, here);
    const [bx, by] = normalOf(here, after);
    const radius = here[2] ?? 0;
    const turn = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
    if (radius <= 0 || Math.abs(turn) < 0.001) {
      points.push({ x: here[0], y: here[1], nx: ax, ny: ay });
      if (Math.abs(turn) >= 0.001) points.push({ x: here[0], y: here[1], nx: bx, ny: by });
      continue;
    }
    const side = Math.sign(turn);
    const back = radius * Math.tan(Math.abs(turn) / 2);
    // The edge direction is the normal turned a quarter to the left.
    const startX = here[0] + ay * back;
    const startY = here[1] - ax * back;
    const centerX = startX - ax * radius * side;
    const centerY = startY - ay * radius * side;
    const startAngle = Math.atan2(ay, ax);
    for (let step = 0; step <= steps; step += 1) {
      const angle = startAngle + (turn * step) / steps;
      const nx = Math.cos(angle);
      const ny = Math.sin(angle);
      points.push({
        x: centerX + nx * radius * side,
        y: centerY + ny * radius * side,
        nx,
        ny,
      });
    }
  }
  return points;
}

export function buildGeometry(
  positions: readonly number[],
  normals: readonly number[],
  indices: readonly number[],
): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setIndex([...indices]);
  return geometry;
}

export interface SweepOptions {
  closedProfile?: boolean;
  closedPath?: boolean;
  capStart?: boolean;
  capEnd?: boolean;
}

/** Moves a cross-section along frames. This one operation makes walls, beams, frames, and pots. */
export function sweep(
  profile: readonly ProfilePoint[],
  frames: readonly Frame[],
  options: SweepOptions = {},
): BufferGeometry {
  const { closedProfile = true, closedPath = false, capStart = false, capEnd = false } = options;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const point = new Vector3();
  const normal = new Vector3();
  const around = profile.length;
  const first = at(frames, 0);
  const isFlipped = new Vector3().crossVectors(first.x, first.y).dot(first.along) < 0;
  const place = (frame: Frame, { x, y, nx, ny }: ProfilePoint): Vector3 => {
    const inset = frame.inset ?? 0;
    return point
      .copy(frame.origin)
      .addScaledVector(frame.x, x - nx * inset)
      .addScaledVector(frame.y, y - ny * inset);
  };
  for (const frame of frames) {
    const tilt = frame.tilt ?? 0;
    for (const section of profile) {
      place(frame, section).toArray(positions, positions.length);
      normal
        .set(0, 0, 0)
        .addScaledVector(frame.x, section.nx * Math.cos(tilt))
        .addScaledVector(frame.y, section.ny * Math.cos(tilt))
        .addScaledVector(frame.along, Math.sin(tilt))
        .normalize()
        .toArray(normals, normals.length);
    }
  }
  const pushTriangle = (a: number, b: number, c: number, flip: boolean) => {
    if (flip) indices.push(a, c, b);
    else indices.push(a, b, c);
  };
  const rows = closedPath ? frames.length : frames.length - 1;
  const columns = closedProfile ? around : around - 1;
  for (let row = 0; row < rows; row += 1) {
    const next = (row + 1) % frames.length;
    for (let column = 0; column < columns; column += 1) {
      const beside = (column + 1) % around;
      const a = row * around + column;
      const b = row * around + beside;
      const c = next * around + column;
      const d = next * around + beside;
      pushTriangle(a, b, c, isFlipped);
      pushTriangle(b, d, c, isFlipped);
    }
  }
  const cap = (frame: Frame, direction: number) => {
    const contour = profile.map(
      ({ x, y, nx, ny }) => new Vector2(x - nx * (frame.inset ?? 0), y - ny * (frame.inset ?? 0)),
    );
    const base = positions.length / 3;
    for (const section of profile) {
      place(frame, section).toArray(positions, positions.length);
      normal.copy(frame.along).multiplyScalar(direction).toArray(normals, normals.length);
    }
    for (const face of ShapeUtils.triangulateShape(contour, [])) {
      pushTriangle(
        base + at(face, 0),
        base + at(face, 1),
        base + at(face, 2),
        isFlipped !== direction < 0,
      );
    }
  };
  if (capStart) cap(first, -1);
  if (capEnd) cap(at(frames, frames.length - 1), 1);
  return buildGeometry(positions, normals, indices);
}

/** Adds rounded ends to a path: the section shrinks by the bevel while its normals turn. */
function blockFrames(
  frameAt: (distance: number) => Frame,
  from: number,
  to: number,
  bevel: number,
  spacing: number,
): Frame[] {
  const steps = 2;
  const turns = Array.from({ length: steps + 1 }, (_, index) => (index / steps) * (Math.PI / 2));
  const start = turns.map((angle) => ({
    ...frameAt(from + bevel * (1 - Math.cos(angle))),
    inset: bevel * (1 - Math.sin(angle)),
    tilt: angle - Math.PI / 2,
  }));
  const inner = to - from - 2 * bevel;
  const count = Math.max(1, Math.round(inner / spacing));
  const middle = Array.from({ length: count - 1 }, (_, index) =>
    frameAt(from + bevel + (inner * (index + 1)) / count),
  );
  const end = turns.map((angle) => ({
    ...frameAt(to - bevel * (1 - Math.sin(angle))),
    inset: bevel * (1 - Math.cos(angle)),
    tilt: angle,
  }));
  return [...start, ...middle, ...end];
}

export function sweepBlock(
  profile: readonly ProfilePoint[],
  frameAt: (distance: number) => Frame,
  from: number,
  to: number,
  bevel: number,
  spacing: number,
  closedProfile = true,
): BufferGeometry {
  return sweep(profile, blockFrames(frameAt, from, to, bevel, spacing), {
    closedProfile,
    capStart: true,
    capEnd: true,
  });
}

/** An outline in the xy plane with outward normals. */
export type Outline = readonly ProfilePoint[];

export function roundedRectangle(
  width: number,
  height: number,
  radius: number,
  centerX = 0,
  centerY = 0,
  steps = 6,
): Outline {
  const w = width / 2;
  const h = height / 2;
  return roundCorners(
    [
      [centerX - w, centerY - h, radius],
      [centerX + w, centerY - h, radius],
      [centerX + w, centerY + h, radius],
      [centerX - w, centerY + h, radius],
    ],
    true,
    steps,
  );
}

export function circle(radius: number, centerX = 0, centerY = 0, steps = 28): Outline {
  return Array.from({ length: steps }, (_, index) => {
    const angle = (index / steps) * Math.PI * 2;
    const nx = Math.cos(angle);
    const ny = Math.sin(angle);
    return { x: centerX + nx * radius, y: centerY + ny * radius, nx, ny };
  });
}

const FORWARD = new Vector3(0, 0, 1);

/**
 * Runs a cross-section around an outline that faces +z. Section x is the distance outward from the
 * outline, section y is z. Frames, gaskets, rims, pots, and lamps are all made this way.
 */
export function rim(
  outline: Outline,
  section: readonly Corner[],
  closedSection = false,
  steps = 3,
): BufferGeometry {
  // Outlines run counterclockwise; sections do too, seen with "outward" to the right.
  const profile = roundCorners(section, closedSection, steps);
  const frames = outline.map(({ x, y, nx, ny }): Frame => ({
    origin: new Vector3(x, y, 0),
    x: new Vector3(nx, ny, 0),
    y: FORWARD,
    along: new Vector3(-ny, nx, 0),
  }));
  return sweep(profile, frames, { closedProfile: closedSection, closedPath: true });
}

/**
 * Like `rim`, but between two outlines that need not be parallel. Section x runs from 0 on the
 * inner outline to 1 on the outer one, so a casting can have tight outer corners and round inner
 * ones. Both outlines need the same number of points.
 */
export function casing(
  inner: Outline,
  outer: Outline,
  section: readonly Corner[],
  widthMeters: number,
): BufferGeometry {
  const profile = roundCorners(
    section.map(([x, y, radius]): Corner => [x * widthMeters, y, radius]),
    false,
  );
  const frames = inner.map((from, index): Frame => {
    const to = at(outer, index);
    const next = at(inner, (index + 1) % inner.length);
    const before = at(inner, (index + inner.length - 1) % inner.length);
    return {
      origin: new Vector3(from.x, from.y, 0),
      x: new Vector3((to.x - from.x) / widthMeters, (to.y - from.y) / widthMeters, 0),
      y: FORWARD,
      along: new Vector3(next.x - before.x, next.y - before.y, 0).normalize(),
    };
  });
  return sweep(profile, frames, { closedProfile: false, closedPath: true });
}

/** A flat face that fills an outline and looks toward +z. */
export function fill(outline: Outline, z: number, outward = 0): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const contour = outline.map(
    ({ x, y, nx, ny }) => new Vector2(x + nx * outward, y + ny * outward),
  );
  for (const { x, y } of contour) {
    positions.push(x, y, z);
    normals.push(0, 0, 1);
  }
  return buildGeometry(positions, normals, ShapeUtils.triangulateShape(contour, []).flat());
}

/** A body of revolution around y from corners [radius, height], listed bottom to top outside. */
export function turned(corners: readonly Corner[], steps = 20, rounding = 2): BufferGeometry {
  const geometry = rim(circle(0.0001, 0, 0, steps), corners, false, rounding);
  return geometry.rotateX(-Math.PI / 2);
}

export function box(
  width: number,
  height: number,
  depth: number,
  radius = 0.01,
  steps = 2,
): BufferGeometry {
  if (radius === 0) return new BoxGeometry(width, height, depth);
  return new RoundedBoxGeometry(width, height, depth, steps, radius);
}

class PointCurve extends Curve<Vector3> {
  constructor(private readonly sample: (t: number) => Vector3) {
    super();
  }
  override getPoint(t: number): Vector3 {
    return this.sample(t);
  }
}

/** A round bar with closed, rounded ends, whose thickness may change along the way. */
export function bar(
  sample: (t: number) => Vector3,
  radius: number | ((t: number) => number),
  steps = 12,
  sides = 10,
): BufferGeometry {
  const curve = new PointCurve(sample);
  const computed = curve.computeFrenetFrames(steps, false);
  const radiusAt = typeof radius === 'number' ? () => radius : radius;
  const profile: ProfilePoint[] = circle(1, 0, 0, sides).map((p) => ({ ...p }));
  const frames: Frame[] = [];
  const push = (index: number, size: number, shift: number, tilt: number) => {
    const along = at(computed.tangents, index);
    frames.push({
      origin: curve.getPoint(index / steps).addScaledVector(along, shift),
      x: at(computed.normals, index),
      y: at(computed.binormals, index),
      along,
      inset: 1 - size,
      tilt,
    });
  };
  const startRadius = radiusAt(0);
  const endRadius = radiusAt(1);
  for (const angle of [1.25, 0.55])
    push(0, startRadius * Math.cos(angle), -startRadius * Math.sin(angle) * 0.6, -angle);
  for (let index = 0; index <= steps; index += 1) push(index, radiusAt(index / steps), 0, 0);
  for (const angle of [0.55, 1.25])
    push(steps, endRadius * Math.cos(angle), endRadius * Math.sin(angle) * 0.6, angle);
  return sweep(profile, frames, { capStart: true, capEnd: true });
}

export function line(from: Vector3, to: Vector3): (t: number) => Vector3 {
  return (t) => from.clone().lerp(to, t);
}

/** Straight pieces joined by round bends, for handles, rails, and lamp arms. */
export function bentLine(points: readonly Vector3[], bend: number): (t: number) => Vector3 {
  const samples: Vector3[] = [at(points, 0).clone()];
  for (let index = 1; index < points.length - 1; index += 1) {
    const corner = at(points, index);
    const before = at(points, index - 1)
      .clone()
      .sub(corner)
      .setLength(bend)
      .add(corner);
    const after = at(points, index + 1)
      .clone()
      .sub(corner)
      .setLength(bend)
      .add(corner);
    for (let step = 0; step <= 5; step += 1) {
      const t = step / 5;
      samples.push(
        before
          .clone()
          .multiplyScalar((1 - t) ** 2)
          .addScaledVector(corner, 2 * t * (1 - t))
          .addScaledVector(after, t * t),
      );
    }
  }
  samples.push(at(points, points.length - 1).clone());
  const lengths = [0];
  for (let index = 1; index < samples.length; index += 1) {
    lengths.push(at(lengths, index - 1) + at(samples, index).distanceTo(at(samples, index - 1)));
  }
  const total = at(lengths, lengths.length - 1);
  return (t) => {
    const distance = t * total;
    let index = 1;
    while (index < samples.length - 1 && at(lengths, index) < distance) index += 1;
    const start = at(lengths, index - 1);
    const span = at(lengths, index) - start || 1;
    return at(samples, index - 1)
      .clone()
      .lerp(at(samples, index), (distance - start) / span);
  };
}

/** A flat, finely divided rectangle, so that baked shadows have somewhere to fall. */
export function panel(origin: Vector3, across: Vector3, up: Vector3): BufferGeometry {
  const cell = 0.14;
  const columns = Math.max(1, Math.round(across.length() / cell));
  const rows = Math.max(1, Math.round(up.length() / cell));
  const normal = new Vector3().crossVectors(across, up).normalize();
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const spot = (column: number, row: number) =>
    origin
      .clone()
      .addScaledVector(across, column / columns)
      .addScaledVector(up, row / rows);
  for (let row = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1) {
      spot(column, row).toArray(positions, positions.length);
      normal.toArray(normals, normals.length);
      if (row === rows || column === columns) continue;
      const a = row * (columns + 1) + column;
      const b = a + columns + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  return buildGeometry(positions, normals, indices);
}

/** Tone of one vertex, multiplied into the part's color. */
export type Shade = (point: Vector3, normal: Vector3) => number;

/** Leaves out triangles without area: they are at every pole and wherever a wall was trimmed. */
function solidTriangles(geometry: BufferGeometry): number[] {
  const position = geometry.getAttribute('position');
  const source = geometry.index
    ? Array.from(geometry.index.array)
    : Array.from({ length: position.count }, (_, index) => index);
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const kept: number[] = [];
  for (let index = 0; index < source.length; index += 3) {
    const corners = source.slice(index, index + 3);
    a.fromBufferAttribute(position, at(corners, 0));
    b.fromBufferAttribute(position, at(corners, 1)).sub(a);
    c.fromBufferAttribute(position, at(corners, 2)).sub(a);
    if (b.cross(c).lengthSq() > 1e-15) kept.push(...corners);
  }
  return kept;
}

/** Collects parts by material and turns each material into a single mesh. */
export class PartBin {
  private readonly parts = new Map<string, BufferGeometry[]>();

  /** `place` puts a part that was modeled in its own frame into the frame of the house. */
  add(
    material: string,
    geometry: BufferGeometry,
    color: Color,
    options: { place?: Matrix4; shade?: Shade } = {},
  ): void {
    const { place, shade } = options;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const colors = new Float32Array(position.count * 3);
    const point = new Vector3();
    const direction = new Vector3();
    for (let index = 0; index < position.count; index += 1) {
      point.fromBufferAttribute(position, index);
      direction.fromBufferAttribute(normal, index);
      const tone = shade ? shade(point, direction) : 1;
      colors.set([color.r * tone, color.g * tone, color.b * tone], index * 3);
    }
    const clean = new BufferGeometry();
    clean.setAttribute('position', position.clone());
    clean.setAttribute('normal', normal.clone());
    clean.setAttribute('color', new BufferAttribute(colors, 3));
    clean.setIndex(solidTriangles(geometry));
    if (place) clean.applyMatrix4(place);
    const list = this.parts.get(material) ?? [];
    list.push(clean);
    this.parts.set(material, list);
  }

  mesh(material: string, surface: MeshStandardMaterial): Mesh | undefined {
    const list = this.parts.get(material);
    if (!list) return undefined;
    const merged = mergeGeometries(list);
    const geometry = list.length > 200 ? merged : mergeVertices(merged);
    const mesh = new Mesh(geometry, surface);
    mesh.name = material;
    return mesh;
  }

  get materials(): string[] {
    return [...this.parts.keys()];
  }
}
