import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  type Color,
  CylinderGeometry,
  DoubleSide,
  Matrix4,
  type Mesh,
  Quaternion,
  Vector3,
} from 'three';
import type { Part } from './making-parts';
import { step, type Step } from './making-ways';
import { PALETTE } from './palette';
import { PartBin } from './shapes';
import type { SurfaceKit } from './surfaces';

/** When something is there. It leaves as slowly as it came. */
export interface Stay {
  comes: number;
  done: number;
  goes: number;
}

/** Where a corner starts: one place for all, or a place for each. */
export type Start = Vector3 | ((corner: Vector3, index: number) => Vector3);

/** One time for a whole piece, or for each of its corners, where a piece is laid along a line. */
export type Times = Stay | ((corner: Vector3, index: number) => Stay);

const keyOf = (x: number, y: number, z: number): string =>
  `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)}`;

/** The most that a page can spend on what nobody sees for long. */
export const SITE_TRIANGLES = 2500;

/**
 * What stands around a house only while people build it. Each piece brings its own times and its own
 * start, so a whole workshop is a few meshes. A design that is turned over or moved as a whole says
 * so in `place`, and draws its workshop as it drew itself.
 */
export class Site {
  private readonly bin = new PartBin();
  private readonly marks = new Map<string, Map<string, { stay: Stay; start: Vector3 }>>();

  constructor(private readonly place: { isMirrored?: boolean; shift?: number } = {}) {}

  private moved(p: Vector3): Vector3 {
    const { isMirrored, shift = 0 } = this.place;
    return new Vector3(isMirrored ? -p.x : p.x, p.y, p.z + shift);
  }

  /** `kind` is `machine`, `cloth`, `form`, or another word for what it is. */
  add(kind: string, geometry: BufferGeometry, paint: Color, times: Times, start: Start): this {
    const name = `making-${kind}`;
    const marks = this.marks.get(name) ?? new Map<string, { stay: Stay; start: Vector3 }>();
    this.marks.set(name, marks);
    const position = geometry.getAttribute('position');
    const corner = new Vector3();
    for (let i = 0; i < position.count; i += 1) {
      corner.fromBufferAttribute(position, i);
      const from = this.moved(start instanceof Vector3 ? start : start(corner.clone(), i));
      const stay = typeof times === 'function' ? times(corner.clone(), i) : times;
      const to = this.moved(corner);
      position.setXYZ(i, to.x, to.y, to.z);
      const key = keyOf(to.x, to.y, to.z);
      const known = marks.get(key);
      // They would be welded to one part, and one of them would go the way of the other.
      if (known && (known.start.distanceTo(from) > 0.01 || known.stay.goes !== stay.goes))
        throw new Error(
          `Two pieces of "${name}" share the corner ${key} (in halves of a millimeter)`,
        );
      marks.set(key, { stay, start: from });
    }
    if (this.place.isMirrored) turnOver(geometry);
    this.bin.add(name, geometry, paint);
    return this;
  }

  get triangles(): number {
    return Object.values(this.bin.count()).reduce((sum, count) => sum + count, 0);
  }

  /** The meshes and the steps for `MakingPlan`. */
  finish(surfaces: SurfaceKit): { temporary: Mesh[]; steps: Step[] } {
    if (this.triangles > SITE_TRIANGLES)
      throw new Error(`${this.triangles} triangles are too many for what stands only for a while`);
    const temporary = [...this.marks.keys()].map((name) =>
      this.bin.mesh(
        name,
        surfaces.createSurface({
          vertexColors: true,
          color: 0xffffff,
          side: DoubleSide,
          roughness: 0.8,
          dust: 0.3,
        }),
      ),
    );
    return { temporary, steps: temporary.map(({ name }) => this.stepFor(name)) };
  }

  private stepFor(name: string): Step {
    const marks = this.marks.get(name)!;
    // Its own times say when it leaves, and those of a step would overwrite them.
    return {
      ...step('site', { mesh: name }, [0, 1], {}, () => fieldOf(marks)),
      fields: (bodies) => bodies.map(() => fieldOf(marks)),
    };
  }
}

const fieldOf =
  (
    marks: ReadonlyMap<string, { stay: Stay; start: Vector3 }>,
  ): ReturnType<Step['fields']>[number] =>
  (x, y, z, out) => {
    const { stay, start } = marks.get(keyOf(x, y, z)) ?? near(marks, x, y, z);
    [out.comes, out.done, out.goes] = [stay.comes, stay.done, stay.goes];
    [out.x, out.y, out.z] = [start.x - x, start.y - y, start.z - z];
  };

/** A corner on the edge of a cell falls into the next one when it is stored with fewer digits. */
function near<T>(marks: ReadonlyMap<string, T>, x: number, y: number, z: number): T {
  const small = 0.00005;
  for (const dx of [0, -small, small])
    for (const dy of [0, -small, small])
      for (const dz of [0, -small, small]) {
        const mark = marks.get(keyOf(x + dx, y + dy, z + dz));
        if (mark) return mark;
      }
  throw new Error(`Nobody said when the corner at ${x}, ${y}, ${z} comes`);
}

function turnOver(geometry: BufferGeometry): void {
  const normal = geometry.getAttribute('normal');
  for (let i = 0; normal && i < normal.count; i += 1) normal.setX(i, -normal.getX(i));
  const { index } = geometry;
  for (let i = 0; index && i < index.count; i += 3) {
    const second = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, second);
  }
}

const between = (geometry: BufferGeometry, from: Vector3, to: Vector3): BufferGeometry =>
  geometry.applyMatrix4(
    new Matrix4().compose(
      from.clone().lerp(to, 0.5),
      new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), to.clone().sub(from).normalize()),
      new Vector3(1, 1, 1),
    ),
  );

/** A square bar between two places: 12 triangles. */
export const beam = (from: Vector3, to: Vector3, thick: number, wide = thick): BufferGeometry =>
  between(new BoxGeometry(thick, from.distanceTo(to), wide), from, to);

/** A cane or a rope between two places, open at its ends. */
export const cane = (from: Vector3, to: Vector3, radius: number, sides = 6): BufferGeometry =>
  between(new CylinderGeometry(radius, radius, from.distanceTo(to), sides, 1, true), from, to);

/** For a cloth that waits as a thread: each column starts at its own place. */
export const fromThread =
  (places: readonly Vector3[]): Start =>
  (_, index) =>
    places[index % places.length]!.clone();

/** A cloth through rows of places. Its corners are numbered row by row. */
export function cloth(rows: readonly (readonly Vector3[])[]): BufferGeometry {
  const [across, along] = [rows.length - 1, rows[0]!.length - 1];
  const positions = rows.flatMap((row) => row.flatMap((p) => p.toArray()));
  const geometry = new BufferGeometry();
  const indices: number[] = [];
  for (let r = 0; r < across; r += 1)
    for (let c = 0; c < along; c += 1) {
      const a = r * (along + 1) + c;
      const d = a + along + 1;
      indices.push(a, a + 1, d + 1, a, d + 1, d);
    }
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** A test for parts that lie in the space of an opening. */
export type Holds = (part: Part, margin?: number) => boolean;

/**
 * Whether a part belongs to an opening: its middle lies in the box of the frame, and it is not much
 * larger. `space` has its origin in the middle of the opening and z out of the wall, and `root`
 * leads from the space of the drawing to that of the finished object.
 */
export function holdsIn(
  root: (p: Vector3) => Vector3,
  space: (x: number, y: number, z: number) => Vector3,
  [wide, high]: readonly [number, number],
  depth: readonly [number, number],
): Holds {
  const middle = root(space(0, 0, 0));
  const axes = [space(1, 0, 0), space(0, 1, 0), space(0, 0, 1)].map((p) => root(p).sub(middle));
  const limits = [[-wide, wide], [-high, high], depth] as const;
  return (part, margin = 0.3) =>
    axes.every((axis, i) => {
      const at = part.middle.clone().sub(middle).dot(axis);
      const [low, up] = limits[i]!;
      return at > low - margin && at < up + margin;
    }) && part.sizeMeters < Math.hypot(wide, high) * 2 + 1.2;
}

/** How high above a crate its hook hangs at first. */
export const HOOK_METERS = 1.3;

/**
 * For what is tilted up from the ground, and laid down again: at first each piece lies as a line
 * from its foot along `way`, just below the ground.
 */
export const tilted =
  (foot: Vector3, way: Vector3): Start =>
  (corner) =>
    foot
      .clone()
      .addScaledVector(way, corner.y - foot.y)
      .setY(foot.y - 0.12);

/**
 * Two legs that lean over the place of a crate, held back by ropes, and the chains on which it comes
 * down. All of it stands in front, because behind a crate there is a wall, or soon will be. `space`
 * has its origin in the middle of the crate, `middle` meters above the ground. The crate itself needs
 * `setDown` with the same window and `HOOK_METERS`.
 */
export function addHoist(
  site: Site,
  space: (x: number, y: number, z: number) => Vector3,
  { width, height }: { width: number; height: number },
  middle: number,
  [comes, done]: readonly [number, number],
): void {
  const half = width / 2 + 0.5;
  const top = height / 2 + HOOK_METERS + 0.1;
  const front = 1.55;
  // The chains go up first.
  const goes = done + 0.01 + (done - comes);
  const stay: Stay = { comes: comes - 0.035, done: comes, goes };
  const outward = space(0, 0, 1).sub(space(0, 0, 0));
  const ground = (x: number, z: number): Vector3 => space(x, -middle, z);
  const add = (geometry: BufferGeometry, paint: Color, foot: Vector3): void =>
    void site.add('machine', geometry, paint, stay, tilted(foot, outward));
  for (const side of [-1, 1]) {
    const foot = ground(side * half, front);
    add(beam(foot, space(side * 0.3, top, 0.05), 0.11), PALETTE.shell, foot);
    add(beam(foot, space(side * half, -middle + 0.05, front), 0.4), PALETTE.shellDark, foot);
    const [head, peg] = [space(side * 0.3, top - 0.05, 0.05), ground(side * 0.9, front + 3)];
    add(cane(head, peg, 0.016, 3), PALETTE.webbing, ground(side * 0.9, front));
  }
  for (const [x, y] of [
    [0.42, top],
    [half * 0.62, top * 0.35 - middle * 0.4],
  ] as const) {
    const z = 0.05 + ((top - y) / (top + middle)) * (front - 0.05);
    add(beam(space(-x, y, z), space(x, y, z), 0.09), PALETTE.shell, ground(0, front));
  }
  const hook = space(0, top - 0.06, 0);
  for (const x of [-0.35, 0.35])
    for (const z of [-0.45, 0.45])
      site.add(
        'machine',
        beam(hook, space(x * width, height / 2, z), 0.022),
        PALETTE.shellDark,
        { comes, done, goes: done + 0.004 },
        hook,
      );
}
