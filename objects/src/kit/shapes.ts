import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Euler,
  type Material,
  Matrix4,
  Mesh,
  Quaternion,
  Vector2,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Paint = Color | ((position: Vector3, normal: Vector3, index: number) => Color);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
export function smoothstep(from: number, to: number, value: number): number {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

/**
 * Collects parts by material and merges each group into one mesh. Color lives in the vertices, so
 * canvas, webbing, and rope can share one material and one draw call.
 */
export class PartBin {
  private readonly groups = new Map<string, BufferGeometry[]>();
  /** For each group, the stage of each of its geometries. */
  private readonly stages = new Map<string, string[]>();

  add(group: string, geometry: BufferGeometry, paint: Paint): this {
    const list = this.groups.get(group) ?? [];
    list.push(prepare(geometry, paint));
    this.groups.set(group, list);
    this.stages.set(group, [...(this.stages.get(group) ?? []), currentStage]);
    return this;
  }

  /** Triangles per group, to see where the budget goes. */
  count(): Record<string, number> {
    return Object.fromEntries(
      [...this.groups].map(([group, list]) => [
        group,
        list.reduce((sum, part) => sum + part.index!.count / 3, 0),
      ]),
    );
  }

  mesh(group: string, material: Material, shadows = true): Mesh {
    const parts = this.groups.get(group);
    if (!parts) throw new Error(`No parts were added to "${group}"`);
    const mesh = new Mesh(mergeGeometries(parts), material);
    mesh.name = group;
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    mesh.userData.stages = spansOf(parts, this.stages.get(group)!);
    return mesh;
  }
}

/** Corners of a mesh up to `end`, and the stage of the work that they belong to. */
export interface StageSpan {
  end: number;
  stage: string;
}

function spansOf(parts: readonly BufferGeometry[], stages: readonly string[]): StageSpan[] {
  const spans: StageSpan[] = [];
  let end = 0;
  parts.forEach((part, i) => {
    end += part.getAttribute('position').count;
    const last = spans[spans.length - 1];
    if (last && last.stage === stages[i]) last.end = end;
    else spans.push({ end, stage: stages[i]! });
  });
  return spans;
}

let currentStage = '';

/**
 * Whatever is added to a bin while `add` runs belongs to this stage of the work. A step of the
 * making can then name it (`{ stage: 'straps' }`) instead of guessing it by its place. The inner
 * name holds where two are nested. `add` has to finish before it returns.
 */
export const stage = (name: string, add: () => void): void => inStage(name, add);

/** The same as `stage`, for something that gives a result. */
export function inStage<T>(name: string, add: () => T): T {
  const before = currentStage;
  currentStage = name;
  try {
    return add();
  } finally {
    currentStage = before;
  }
}

/** Gives every part the same attributes, because only equal layouts can be merged. */
function prepare(source: BufferGeometry, paint: Paint): BufferGeometry {
  const geometry = new BufferGeometry();
  const position = source.getAttribute('position');
  if (!source.getAttribute('normal')) source.computeVertexNormals();
  const normal = source.getAttribute('normal');
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  const colors = new Float32Array(position.count * 3);
  const at = new Vector3();
  const facing = new Vector3();
  for (let index = 0; index < position.count; index += 1) {
    const color =
      paint instanceof Color
        ? paint
        : paint(
            at.fromBufferAttribute(position, index),
            facing.fromBufferAttribute(normal, index),
            index,
          );
    color.toArray(colors, index * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.setIndex(
    source.index
      ? Array.from(source.index.array)
      : Array.from({ length: position.count }, (_, index) => index),
  );
  return geometry;
}

export function place(
  geometry: BufferGeometry,
  position: Vector3 | [number, number, number],
  rotation: [number, number, number] = [0, 0, 0],
): BufferGeometry {
  const at = position instanceof Vector3 ? position : new Vector3(...position);
  return geometry.applyMatrix4(
    new Matrix4().compose(
      at,
      new Quaternion().setFromEuler(new Euler(...rotation)),
      new Vector3(1, 1, 1),
    ),
  );
}

/** A box whose rounded edges are large enough to catch light. */
export function softBox(
  size: [number, number, number],
  center: [number, number, number],
  radius = 0.015,
  rotation: [number, number, number] = [0, 0, 0],
  segments = 1,
): BufferGeometry {
  // A radius below 8 mm is never visible, so small parts stay plain boxes.
  if (radius <= 0.008) return place(new BoxGeometry(...size), center, rotation);
  const limit = Math.min(...size) / 2 - 0.0005;
  const round = Math.min(radius, limit);
  return place(
    // One step is enough for an edge as thin as a pencil.
    new RoundedBoxGeometry(...size, round < 0.0095 ? 1 : segments, round),
    center,
    rotation,
  );
}

/** A round bar between two points, with closed ends. */
export function rod(from: Vector3, to: Vector3, radius: number, sides = 8): BufferGeometry {
  const direction = to.clone().sub(from);
  const geometry = new CylinderGeometry(radius, radius, direction.length(), sides);
  const turn = new Quaternion().setFromUnitVectors(
    new Vector3(0, 1, 0),
    direction.clone().normalize(),
  );
  return geometry.applyMatrix4(
    new Matrix4().compose(from.clone().lerp(to, 0.5), turn, new Vector3(1, 1, 1)),
  );
}

/** A surface from rows of points. Vertices are shared, so it shades smoothly. */
export function gridSurface(
  rows: Vector3[][],
  options: {
    keep?: (row: number, column: number) => boolean;
    closed?: boolean;
    flip?: boolean;
  } = {},
): BufferGeometry {
  const columns = rows[0]!.length;
  const positions = new Float32Array(rows.length * columns * 3);
  rows.forEach((row, r) =>
    row.forEach((point, c) => point.toArray(positions, (r * columns + c) * 3)),
  );
  const indices: number[] = [];
  const last = options.closed ? columns : columns - 1;
  for (let r = 0; r + 1 < rows.length; r += 1) {
    for (let c = 0; c < last; c += 1) {
      if (options.keep && !options.keep(r, c)) continue;
      const a = r * columns + c;
      const b = r * columns + ((c + 1) % columns);
      if (options.flip) indices.push(a, a + columns, b, b, a + columns, b + columns);
      else indices.push(a, b, a + columns, b, b + columns, a + columns);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Signed volume tells whether a closed part is inside out. */
export function orientOutward(geometry: BufferGeometry): BufferGeometry {
  const position = geometry.getAttribute('position');
  const index = geometry.index!;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  let volume = 0;
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i));
    b.fromBufferAttribute(position, index.getX(i + 1));
    c.fromBufferAttribute(position, index.getX(i + 2));
    volume += a.dot(b.cross(c));
  }
  if (volume < 0) {
    const flipped = Array.from(index.array);
    for (let i = 0; i < flipped.length; i += 3) {
      const swap = flipped[i + 1]!;
      flipped[i + 1] = flipped[i + 2]!;
      flipped[i + 2] = swap;
    }
    geometry.setIndex(flipped);
    geometry.computeVertexNormals();
  }
  return geometry;
}

/**
 * Joins loops into a solid. Each step has its own vertices: smooth around the loop, crisp across
 * it, so that a bevel reads as a bevel.
 */
export function loftLoops(
  loops: Vector3[][],
  options: { capStart?: boolean; capEnd?: boolean; closed?: boolean; orient?: boolean } = {},
): BufferGeometry {
  const { capStart = false, capEnd = false, closed = true, orient = true } = options;
  const parts: BufferGeometry[] = [];
  for (let step = 0; step + 1 < loops.length; step += 1) {
    parts.push(gridSurface([loops[step]!, loops[step + 1]!], { closed }));
  }
  const cap = (loop: Vector3[], reverse: boolean): void => {
    const center = loop.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(loop.length);
    const ring = reverse ? [...loop].reverse() : loop;
    const geometry = new BufferGeometry().setFromPoints([center, ...ring]);
    const indices: number[] = [];
    ring.forEach((_, i) => indices.push(0, 1 + i, 1 + ((i + 1) % ring.length)));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    parts.push(geometry);
  };
  if (capStart) cap(loops[0]!, true);
  if (capEnd) cap(loops[loops.length - 1]!, false);
  const merged = mergeGeometries(parts);
  return orient ? orientOutward(merged) : merged;
}

/** Points around a rectangle with round corners, counterclockwise, always the same number. */
export function roundedRectangle(
  width: number,
  height: number,
  radius: number,
  cornerSteps = 6,
  edgeSteps = 1,
): Vector2[] {
  const r = Math.max(0.0005, Math.min(radius, width / 2 - 0.0005, height / 2 - 0.0005));
  const corners = [
    [width / 2 - r, height / 2 - r, 0],
    [-width / 2 + r, height / 2 - r, 1],
    [-width / 2 + r, -height / 2 + r, 2],
    [width / 2 - r, -height / 2 + r, 3],
  ] as const;
  const points: Vector2[] = [];
  corners.forEach(([cx, cy, quarter], index) => {
    for (let step = 0; step <= cornerSteps; step += 1) {
      const angle = ((quarter + step / cornerSteps) * Math.PI) / 2;
      points.push(new Vector2(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r));
    }
    const [nx, ny] = corners[(index + 1) % 4]!;
    const start = points[points.length - 1]!.clone();
    const angle = ((quarter + 1) * Math.PI) / 2;
    const end = new Vector2(nx + Math.cos(angle) * r, ny + Math.sin(angle) * r);
    for (let step = 1; step < edgeSteps; step += 1)
      points.push(start.clone().lerp(end, step / edgeSteps));
  });
  return points;
}

export interface RingShape {
  width: number;
  height: number;
  radius: number;
  cornerSteps?: number;
}

/**
 * Turns a side profile around a rounded rectangle: window frames, reveals, pressed panels.
 * Each profile point is [outward offset, height above the panel plane].
 */
export function profileRing(
  shape: RingShape,
  profile: readonly (readonly [number, number])[],
  toSpace: (x: number, y: number, z: number) => Vector3,
  options: { closeProfile?: boolean; capEnd?: boolean; capStart?: boolean; orient?: boolean } = {},
): BufferGeometry {
  const loops = profile.map(([offset, height]) =>
    roundedRectangle(
      shape.width + offset * 2,
      shape.height + offset * 2,
      shape.radius + offset,
      shape.cornerSteps ?? 6,
    ).map((p) => toSpace(p.x, p.y, height)),
  );
  if (options.closeProfile) loops.push(loops[0]!);
  return loftLoops(loops, options);
}

/** Sweeps a closed outline along a path that lies in one plane, for bent beams and frames. */
export function sweepInPlane(
  path: Vector3[],
  planeNormal: Vector3,
  outline: readonly (readonly [number, number])[],
  closedPath = false,
): BufferGeometry {
  const count = path.length;
  const sections = path.map((point, index) => {
    const before = path[closedPath ? (index + count - 1) % count : Math.max(0, index - 1)]!;
    const after = path[closedPath ? (index + 1) % count : Math.min(count - 1, index + 1)]!;
    const incoming = point.clone().sub(before);
    const outgoing = after.clone().sub(point);
    if (incoming.lengthSq() < 1e-9) incoming.copy(outgoing);
    if (outgoing.lengthSq() < 1e-9) outgoing.copy(incoming);
    const tangent = incoming.clone().normalize().add(outgoing.clone().normalize()).normalize();
    const across = tangent.clone().cross(planeNormal).normalize();
    // Miter: a bent beam keeps its width at the corner.
    const miter = 1 / Math.max(0.5, tangent.dot(outgoing.clone().normalize()));
    return outline.map(([a, b]) =>
      point
        .clone()
        .addScaledVector(across, a * miter)
        .addScaledVector(planeNormal, b),
    );
  });
  if (closedPath) sections.push(sections[0]!);
  // Turn the grid: loops run along the path, so each face of the beam stays crisp.
  const loops: Vector3[][] = [...outline, outline[0]!].map((_, corner) =>
    sections.map((section) => section[corner % outline.length]!),
  );
  const parts = [loftLoops(loops, { closed: false, orient: false })];
  if (!closedPath) {
    for (const [section, reverse] of [
      [sections[0]!, true],
      [sections[count - 1]!, false],
    ] as const) {
      const ring = reverse ? [...section].reverse() : section;
      const geometry = new BufferGeometry().setFromPoints(ring);
      const indices: number[] = [];
      for (let i = 1; i + 1 < ring.length; i += 1) indices.push(0, i, i + 1);
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      parts.push(geometry);
    }
  }
  return orientOutward(mergeGeometries(parts));
}

/** Outline of a beam with cut corners. */
export function chamferedOutline(
  width: number,
  height: number,
  chamfer: number,
): [number, number][] {
  const w = width / 2;
  const h = height / 2;
  const c = chamfer;
  return [
    [w - c, h],
    [-w + c, h],
    [-w, h - c],
    [-w, -h + c],
    [-w + c, -h],
    [w - c, -h],
    [w, -h + c],
    [w, h - c],
  ];
}

/** Flat webbing that lies on a surface: `normals` point away from what it lies on. */
export function webbing(
  path: Vector3[],
  normals: Vector3[],
  width: number,
  thickness = 0.01,
): BufferGeometry {
  const loops: Vector3[][] = [[], [], [], [], []];
  path.forEach((point, index) => {
    const before = path[Math.max(0, index - 1)]!;
    const after = path[Math.min(path.length - 1, index + 1)]!;
    const tangent = after.clone().sub(before).normalize();
    const normal = normals[index]!;
    const side = tangent
      .clone()
      .cross(normal)
      .normalize()
      .multiplyScalar(width / 2);
    const up = normal.clone().multiplyScalar(thickness);
    loops[0]!.push(point.clone().add(side));
    loops[1]!.push(point.clone().add(side).add(up));
    loops[2]!.push(point.clone().sub(side).add(up));
    loops[3]!.push(point.clone().sub(side));
    loops[4]!.push(point.clone().add(side));
  });
  return loftLoops(loops, { closed: false });
}

/** Rope or tube through points. Parallel transport keeps it from twisting. */
export function rope(
  path: Vector3[],
  radius: number | ((t: number) => number),
  sides = 6,
  closed = false,
): BufferGeometry {
  const count = path.length;
  let normal = new Vector3(0, 1, 0);
  const rows = path.map((point, index) => {
    const before = path[closed ? (index + count - 1) % count : Math.max(0, index - 1)]!;
    const after = path[closed ? (index + 1) % count : Math.min(count - 1, index + 1)]!;
    const tangent = after.clone().sub(before).normalize();
    if (index === 0 && Math.abs(tangent.y) > 0.9) normal = new Vector3(1, 0, 0);
    normal = normal.clone().addScaledVector(tangent, -normal.dot(tangent)).normalize();
    const other = tangent.clone().cross(normal);
    const r = typeof radius === 'number' ? radius : radius(index / Math.max(1, count - 1));
    return Array.from({ length: sides }, (_, side) => {
      const angle = (side / sides) * Math.PI * 2;
      return point
        .clone()
        .addScaledVector(normal, Math.cos(angle) * r)
        .addScaledVector(other, Math.sin(angle) * r);
    });
  });
  if (closed) rows.push(rows[0]!);
  return orientOutward(gridSurface(rows, { closed: true }));
}

/** A disc with a rounded rim, for bolt heads, eyelets, and pads. The axis points along `axis`. */
export function button(
  center: Vector3,
  axis: Vector3,
  radius: number,
  height: number,
  sides = 10,
): BufferGeometry {
  const bevel = Math.min(radius, height) * 0.35;
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.clone().normalize());
  const loop = (r: number, y: number): Vector3[] =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      return new Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r)
        .applyQuaternion(turn)
        .add(center);
    });
  return loftLoops([loop(radius, 0), loop(radius, height - bevel), loop(radius - bevel, height)], {
    capStart: true,
    capEnd: true,
  });
}

/** Turns a [radius, height] outline around the vertical axis at `center`. Crisp where it bends. */
export function turned(
  outline: readonly (readonly [number, number])[],
  center: [number, number, number],
  sides = 16,
): BufferGeometry {
  const loops = outline.map(([radius, height]) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      return new Vector3(
        center[0] + Math.cos(angle) * radius,
        center[1] + height,
        center[2] + Math.sin(angle) * radius,
      );
    }),
  );
  return loftLoops(loops, { capStart: true, capEnd: true });
}
