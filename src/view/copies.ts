/**
 * Draws many copies of a few objects, each as exactly as its distance asks for.
 *
 * Every mesh of an object is known to lie within some millimeters or decimeters
 * of the designed surface. A copy gets the plainest mesh whose error would not
 * even fill a pixel, so nobody sees one mesh give way to another.
 */

import {
  BufferGeometry,
  DynamicDrawUsage,
  Frustum,
  Group,
  InstancedBufferAttribute,
  InstancedInterleavedBuffer,
  InstancedMesh,
  InterleavedBufferAttribute,
  Matrix4,
  Sphere,
  Vector3,
  type PerspectiveCamera,
  type RawShaderMaterial,
} from 'three';
import { isTakenApart, TONE_ROOM } from './marks.ts';
import { isCut, wreckIn } from './neglect.ts';
import { BAR_MOST } from './objects/corners.ts';
import type { ObjectMesh, ObjectModel } from './objects/model.ts';
import { REST } from './objects/manifest.ts';
import { POSE, writePose, type Movement } from './objects/motions.ts';

/**
 * Largest error of a mesh on the screen, in device pixels. At 1.5, layered walls a hundred meters
 * away turn into stripes, because their light changes more than their outline.
 */
const ERROR_PIXELS = 1;
/** The same for greenhouses. With plainer leaves behind it, their film turns from green to brown. */
const FILMED_PIXELS = 0.75;
/** Share of film in a mesh from which on it counts as a greenhouse. Windows have far less. */
const FILMED = 0.05;
/** Meshes with at least this error are cheap to load, in meters. */
const PLAIN = 0.05;
/** A program that can leave holes comes later, so that whatever is whole can hide things from it. */
const AFTER_WHOLE = 1;
/** What `rests` holds for a copy that stands still. */
const STILL = 255;
/** So many steps after its last move, a copy counts as still again. About a second. */
const RESTED = 7;

/**
 * Which copies a shadow map asks for: all, those that stand still, those that move, or those that
 * have just come to rest.
 */
export type Casters = 'all' | 'still' | 'moving' | 'rested';

export interface ModelMaterials {
  solid: RawShaderMaterial;
  /** The same for copies of which parts are gone. It costs more. */
  torn: RawShaderMaterial;
  /** Thick bars, as part of the scene. */
  bars: RawShaderMaterial;
  /** Thin bars, over the finished air. */
  lines: RawShaderMaterial;
  films: RawShaderMaterial;
  depth: RawShaderMaterial;
  hidden: RawShaderMaterial;
}

export interface Copy {
  model: ObjectModel;
  matrix: Matrix4;
  /** Row of the light table, packed neglect, chance, and tone or the colors of a person. */
  state: readonly [number, number, number, number];
  scale: number;
  motion: Movement | undefined;
  /** Stays with the thing in every call of `set`, as long as it stands. */
  key?: number;
}

/** What the graphics card gets to know about each copy that one mesh shows. */
interface Rows {
  matrices: InstancedBufferAttribute;
  state: InstancedBufferAttribute;
  /** Moments that it is between: two attributes in one buffer. Null for what never moves. */
  poses: InstancedInterleavedBuffer | null;
}

/** One mesh of one model, with room for all copies that show it. */
interface Shown {
  mesh: ObjectMesh;
  seen: InstancedMesh[];
  rows: Rows;
  /** Which copies those are. */
  shows: number[];
  /** Whether parts of any of them are gone. */
  isTorn: boolean;
  /** Shows its thick bars, and the radius of the thickest one in meters. */
  thick: InstancedMesh | null;
  thickest: number;
  /** The copies that a shadow map asks for, which are others than those the eye sees. */
  depth: InstancedMesh;
  casters: Rows;
}

interface Batch {
  model: ObjectModel;
  materials: ModelMaterials;
  capacity: number;
  count: number;
  matrices: InstancedBufferAttribute;
  state: InstancedBufferAttribute;
  motions: (Movement | undefined)[];
  poses: Float32Array;
  /** Whether `poses` has yet to follow from `motions`, or has changed since the last frame. */
  posesStale: boolean;
  posesChanged: boolean;
  /** Middle and radius of every copy. */
  spheres: Float32Array;
  scales: Float32Array;
  /**
   * For shadow maps, how often in a row each copy that moved was found resting, or `STILL`. Null for
   * what never moves. Beside it, the poses at the last look. See `sortOut`.
   */
  rests: Uint8Array | null;
  seenPoses: Float32Array;
  keys: (number | undefined)[];
  levels: (Shown | null)[];
  /** Which mesh each copy showed last. */
  last: Int8Array;
  stale: boolean;
}

export class Copies {
  /** Everything solid, and films, which come after it. */
  readonly solids = new Group();
  readonly lines = new Group();
  readonly depths = new Group();
  private readonly batches = new Map<ObjectModel, Batch>();
  /** Where each copy is that can move, by its number in the last call of `set`. */
  private readonly movers = new Map<number, { batch: Batch; row: number }>();
  private readonly frustum = new Frustum();
  /** Triangles that the last frame drew, for tools. */
  triangles = 0;

  private readonly materialsFor: (model: ObjectModel) => ModelMaterials;

  constructor(materialsFor: (model: ObjectModel) => ModelMaterials) {
    this.materialsFor = materialsFor;
  }

  /** Takes a new set of copies. */
  set(copies: readonly Copy[]): void {
    const groups = new Map<ObjectModel, { copy: Copy; number: number }[]>();
    copies.forEach((copy, number) => {
      const group = groups.get(copy.model);
      if (group) group.push({ copy, number });
      else groups.set(copy.model, [{ copy, number }]);
    });
    this.movers.clear();
    for (const batch of this.batches.values())
      if (!groups.has(batch.model)) {
        batch.count = 0;
        batch.stale = true;
      }
    const place = new Vector3();
    for (const [model, group] of groups) {
      const seen = model.joints ? seenBefore(this.batches.get(model)) : null;
      const batch = this.batchFor(model, group.length);
      batch.count = group.length;
      batch.stale = true;
      const half = Math.hypot(model.width, model.height, model.depth) / 2;
      const strays = model.joints?.strays ?? 0;
      batch.posesStale = true;
      group.forEach(({ copy: { matrix, state, scale, motion, key }, number }, i) => {
        matrix.toArray(batch.matrices.array, i * 16);
        batch.state.setXYZW(i, ...state);
        place.setFromMatrixPosition(matrix);
        batch.spheres.set(
          [place.x, place.y + (model.height * scale) / 2, place.z, (half + strays) * scale + 1],
          i * 4,
        );
        batch.scales[i] = scale;
        if (!model.joints) return;
        batch.motions[i] = motion;
        batch.keys[i] = key;
        const before = key === undefined ? undefined : seen?.get(key);
        batch.rests![i] = before?.rests ?? STILL;
        // Nothing equals this, so whatever is new is looked at once before it counts as moving.
        if (before) batch.seenPoses.set(before.pose, i * POSE);
        else batch.seenPoses[i * POSE] = NaN;
        this.movers.set(number, { batch, row: i });
      });
    }
  }

  /** Lets one copy move, by its number in the last call of `set`. Cheap enough for every frame. */
  move(number: number, motion: Movement | undefined): void {
    const mover = this.movers.get(number);
    if (!mover) return;
    mover.batch.motions[mover.row] = motion;
    mover.batch.posesStale = true;
  }

  /** Looks up the moments that all copies of a batch are between. */
  private settle(batch: Batch): void {
    const { joints } = batch.model;
    if (!joints || !batch.posesStale || batch.count === 0) return;
    joints.request();
    if (joints.address === null) return;
    for (let i = 0; i < batch.count; i += 1)
      writePose(joints, batch.motions[i], batch.poses, i * POSE);
    batch.posesStale = false;
    batch.posesChanged = true;
  }

  /**
   * Finds out which copies move, so that maps of shadows can keep the picture of all others. A copy
   * moves from the first change of its pose until it has rested for a while. With `anew`, whatever
   * rests now counts as still. Returns the middle and radius of each copy that stood still until
   * now, and whether any has come to rest.
   */
  sortOut(anew: boolean): { left: Sphere[]; hasRested: boolean } {
    const left: Sphere[] = [];
    let hasRested = false;
    for (const batch of this.batches.values()) {
      const { rests, seenPoses, poses, spheres } = batch;
      if (!rests) continue;
      this.settle(batch);
      for (let i = 0; i < batch.count; i += 1) {
        const at = i * POSE;
        const isNew = Number.isNaN(seenPoses[at]!);
        let hasMoved = batch.motions[i] !== undefined && 'live' in batch.motions[i]!;
        for (let k = at; k < at + POSE; k += 1)
          if (seenPoses[k] !== poses[k]) {
            seenPoses[k] = poses[k]!;
            hasMoved = true;
          }
        const before = rests[i]!;
        // Where a whole map is drawn anew, a jump from one moment to another is no movement.
        if ((anew || isNew) && before >= RESTED) rests[i] = STILL;
        else if (hasMoved) {
          if (before >= RESTED)
            left.push(new Sphere(new Vector3().fromArray(spheres, i * 4), spheres[i * 4 + 3]));
          rests[i] = 0;
        } else if (before !== STILL) {
          rests[i] = before >= RESTED ? STILL : before + 1;
          if (rests[i] === RESTED) hasRested = true;
        }
      }
    }
    return { left, hasRested };
  }

  private batchFor(model: ObjectModel, count: number): Batch {
    const old = this.batches.get(model);
    if (old && old.capacity >= count) return old;
    if (old) this.drop(old);
    const capacity = Math.max(4, 2 ** Math.ceil(Math.log2(count)));
    const batch: Batch = {
      model,
      materials: old?.materials ?? this.materialsFor(model),
      capacity,
      count: 0,
      matrices: new InstancedBufferAttribute(new Float32Array(capacity * 16), 16),
      state: new InstancedBufferAttribute(new Float32Array(capacity * 4), 4),
      motions: [],
      poses: new Float32Array(model.joints ? capacity * POSE : 0),
      posesStale: true,
      posesChanged: false,
      spheres: new Float32Array(capacity * 4),
      scales: new Float32Array(capacity),
      rests: model.joints ? new Uint8Array(capacity).fill(STILL) : null,
      seenPoses: new Float32Array(model.joints ? capacity * POSE : 0),
      keys: [],
      levels: model.levels.map(() => null),
      last: new Int8Array(capacity),
      stale: true,
    };
    this.batches.set(model, batch);
    return batch;
  }

  private drop(batch: Batch): void {
    for (const shown of batch.levels)
      for (const mesh of shown ? [...shown.seen, shown.depth] : []) {
        mesh.removeFromParent();
        mesh.dispose();
      }
  }

  /** Makes a mesh ready to be drawn in many places. Copies share the corners of the model. */
  private shownAt(batch: Batch, index: number): Shown | null {
    const ready = batch.levels[index];
    if (ready) return ready;
    const { mesh } = batch.model.levels[index]!;
    if (!mesh) return null;
    const { capacity, materials } = batch;
    const withRows = ({ state, poses }: Rows): BufferGeometry => {
      const geometry = new BufferGeometry();
      for (const [name, attribute] of Object.entries(mesh.geometry.attributes))
        geometry.setAttribute(name, attribute);
      geometry.setIndex(mesh.geometry.index);
      geometry.setAttribute('state', state);
      if (poses) {
        geometry.setAttribute('pose', new InterleavedBufferAttribute(poses, 4, 0));
        geometry.setAttribute('other', new InterleavedBufferAttribute(poses, 4, 4));
      }
      for (const { start, count, materialIndex } of mesh.geometry.groups)
        geometry.addGroup(start, count, materialIndex);
      return geometry;
    };
    const room = (size: number): InstancedBufferAttribute =>
      new InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(
        DynamicDrawUsage,
      ) as InstancedBufferAttribute;
    const newRows = (): Rows => ({
      matrices: room(16),
      state: room(4),
      poses: batch.model.joints
        ? (new InstancedInterleavedBuffer(new Float32Array(capacity * POSE), POSE).setUsage(
            DynamicDrawUsage,
          ) as InstancedInterleavedBuffer)
        : null,
    });
    const [rows, casters] = [newRows(), newRows()];
    const { matrices } = rows;
    const geometry = withRows(rows);
    const make = (
      shape: BufferGeometry,
      materialsOf: RawShaderMaterial[],
      parent: Group,
      places: InstancedBufferAttribute,
    ): InstancedMesh => {
      const instanced = new InstancedMesh(shape, materialsOf, 1);
      instanced.instanceMatrix = places;
      instanced.frustumCulled = false;
      instanced.matrixAutoUpdate = false;
      show(instanced, 0);
      parent.add(instanced);
      return instanced;
    };
    const { solid, bars, lines, films, depth, hidden } = materials;
    const seen = [make(geometry, [solid, hidden, hidden], this.solids, matrices)];
    let thick: InstancedMesh | null = null;
    if (mesh.bars) {
      thick = make(geometry, [hidden, bars, hidden], this.solids, matrices);
      thick.renderOrder = AFTER_WHOLE;
      seen.push(thick, make(geometry, [hidden, lines, hidden], this.lines, matrices));
    }
    if (mesh.films) {
      const film = make(geometry, [hidden, hidden, films], this.solids, matrices);
      film.renderOrder = 15;
      seen.push(film);
    }
    const shown: Shown = {
      mesh,
      seen,
      rows,
      shows: [],
      isTorn: false,
      thick,
      thickest: thick ? thickestBar(mesh.geometry) : 0,
      depth: make(withRows(casters), [depth, depth, hidden], this.depths, casters.matrices),
      casters,
    };
    batch.levels[index] = shown;
    return shown;
  }

  /**
   * The mesh to draw for a wish: the plainest good one, or the closest to it that is there. Without
   * `ask`, large meshes are not asked for. The plain ones are small and come in one file.
   */
  private available({ model }: Batch, error: number, ask: boolean): number {
    const { levels, joints } = model;
    // The bones of a body rest in a pose that nobody ever stands in, so it waits for its motions.
    if (joints && REST in joints.motions && joints.address === null) return -1;
    let wanted = 0;
    while (wanted + 1 < levels.length && levels[wanted + 1]!.error <= error) wanted += 1;
    if (levels[wanted]!.mesh) return wanted;
    if (ask || levels[wanted]!.error >= PLAIN) levels[wanted]!.request();
    for (let i = wanted + 1; i < levels.length; i += 1) if (levels[i]!.mesh) return i;
    for (let i = wanted - 1; i >= 0; i -= 1) if (levels[i]!.mesh) return i;
    return -1;
  }

  /** Chooses the mesh of every copy for this eye. `perRadian` is in device pixels. */
  choose(camera: PerspectiveCamera, perRadian: number): void {
    this.frustum.setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    const { x, y, z } = camera.position;
    const sphere = new Sphere();
    this.triangles = 0;
    for (const batch of this.batches.values()) {
      const { spheres, scales, last, model } = batch;
      this.settle(batch);
      let changed = batch.stale;
      const nearest = model.levels.map(() => Infinity);
      const pixels = isFilmed(model) ? FILMED_PIXELS : ERROR_PIXELS;
      for (let i = 0; i < batch.count; i += 1) {
        sphere.center.fromArray(spheres, i * 4);
        sphere.radius = spheres[i * 4 + 3]!;
        const middle = Math.hypot(sphere.center.x - x, sphere.center.y - y, sphere.center.z - z);
        const away = Math.max(middle - sphere.radius, 2);
        const level = this.frustum.intersectsSphere(sphere)
          ? this.available(batch, (pixels * away) / (perRadian * scales[i]!), true)
          : -1;
        if (level >= 0)
          nearest[level] = Math.min(nearest[level]!, Math.max(middle - sphere.radius, 0));
        if (last[i] !== level) {
          last[i] = level;
          changed = true;
        }
      }
      if (changed) this.fill(batch);
      else if (batch.posesChanged)
        for (const shown of batch.levels) if (shown) gatherPoses(batch, shown.shows, shown.rows);
      batch.stale = false;
      batch.posesChanged = false;
      batch.levels.forEach((shown, i) => {
        const count = shown?.seen[0]!.count ?? 0;
        if (shown && count > 0) dress(shown, batch.materials, nearest[i]! / perRadian);
        this.triangles += (count * (model.levels[i]!.mesh?.geometry.index?.count ?? 0)) / 3;
      });
    }
  }

  private fill(batch: Batch): void {
    const { last, count, model } = batch;
    model.levels.forEach((_, level) => {
      const rows: number[] = [];
      for (let i = 0; i < count; i += 1) if (last[i] === level) rows.push(i);
      const shown = batch.levels[level] ?? (rows.length > 0 ? this.shownAt(batch, level) : null);
      if (!shown) return;
      for (const mesh of shown.seen) show(mesh, rows.length);
      shown.shows = rows;
      shown.isTorn = rows.some((row) => {
        const [wear, tone] = [batch.state.getY(row), batch.state.getW(row)];
        return isCut(wear) || (wreckIn(wear) > 0 && isTakenApart(Math.floor(tone / TONE_ROOM)));
      });
      gather(batch, rows, shown.rows);
    });
  }

  /**
   * Chooses what a shadow map draws: only what lies in `beam`, and nothing smaller than `least`.
   * `texel` is the size of one point of the map. Both are in meters. Returns whether there is any.
   * Stones have many sizes, so each copy gets the mesh that is good enough for its own.
   */
  chooseCasters(beam: Frustum, least: number, texel: number, which: Casters = 'all'): boolean {
    const sphere = new Sphere();
    let isAny = false;
    for (const batch of this.batches.values()) {
      this.settle(batch);
      const { spheres, scales, rests, model } = batch;
      const side = Math.max(model.width, model.depth, model.height);
      const rows: number[][] = model.levels.map(() => []);
      for (let i = 0; i < batch.count; i += 1) {
        if (side * scales[i]! < least || !isWanted(which, rests?.[i] ?? STILL)) continue;
        sphere.center.fromArray(spheres, i * 4);
        sphere.radius = spheres[i * 4 + 3]!;
        if (!beam.intersectsSphere(sphere)) continue;
        const level = this.available(batch, (texel * 0.7) / scales[i]!, false);
        if (level >= 0) rows[level]!.push(i);
      }
      rows.forEach((some, level) => {
        const shown = batch.levels[level] ?? (some.length > 0 ? this.shownAt(batch, level) : null);
        if (!shown) return;
        gather(batch, some, shown.casters);
        show(shown.depth, some.length);
        isAny ||= some.length > 0;
      });
    }
    return isAny;
  }
}

function isWanted(which: Casters, rests: number): boolean {
  if (which === 'all') return true;
  if (which === 'rested') return rests === RESTED;
  return which === 'still' ? rests >= RESTED : rests < RESTED;
}

/** Whether much of a model is clear film. Any mesh of it can tell. */
function isFilmed({ levels }: ObjectModel): boolean {
  const geometry = levels.find(({ mesh }) => mesh)?.mesh?.geometry;
  const film = geometry?.groups.find(({ materialIndex }) => materialIndex === 2)?.count ?? 0;
  return film > FILMED * (geometry?.index?.count ?? 0);
}

/** Radius of the thickest bar of a mesh, in meters. */
function thickestBar({ groups, index, attributes: { trait } }: BufferGeometry): number {
  let thickest = 0;
  for (const { start, count, materialIndex } of groups)
    if (materialIndex === 1)
      for (let i = start; i < start + count; i += 1)
        thickest = Math.max(thickest, trait!.getW(index!.getX(i)));
  // The same as in the vertex shader. The square leaves more steps for thin ropes.
  return thickest ** 2 * BAR_MOST;
}

/** Picks the programs for the solid parts. `pixel` is the size of one at the nearest copy, in meters. */
function dress(
  { seen, thick, thickest, isTorn }: Shown,
  materials: ModelMaterials,
  pixel: number,
): void {
  const [first] = seen;
  (first!.material as RawShaderMaterial[])[0] = isTorn ? materials.torn : materials.solid;
  first!.renderOrder = isTorn ? AFTER_WHOLE : 0;
  // Bars thinner than a pixel show in the lines alone, and here they would only be thrown away.
  if (thick) thick.visible = thickest >= pixel * 0.99;
}

/** Sets how many copies a mesh shows. Without any, three.js should not even look at it. */
function show(mesh: InstancedMesh, count: number): void {
  mesh.count = count;
  mesh.visible = count > 0;
}

/** What is known about the copies of a batch that has a new set of them coming, by their key. */
function seenBefore(batch: Batch | undefined): Map<number, { rests: number; pose: Float32Array }> {
  const seen = new Map<number, { rests: number; pose: Float32Array }>();
  if (!batch) return seen;
  for (let i = 0; i < batch.count; i += 1) {
    const pose = batch.seenPoses.slice(i * POSE, (i + 1) * POSE);
    if (batch.keys[i] !== undefined) seen.set(batch.keys[i]!, { rests: batch.rests![i]!, pose });
  }
  return seen;
}

/** Copies some rows of a batch to the graphics card. */
function gather(batch: Batch, rows: readonly number[], shown: Rows): void {
  const { matrices, state } = shown;
  if (rows.length === 0) return;
  rows.forEach((row, i) => {
    matrices.array.set(batch.matrices.array.subarray(row * 16, row * 16 + 16), i * 16);
    state.array.set(batch.state.array.subarray(row * 4, row * 4 + 4), i * 4);
  });
  for (const attribute of [matrices, state]) {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, rows.length * attribute.itemSize);
    attribute.needsUpdate = true;
  }
  gatherPoses(batch, rows, shown);
}

/** The same for nothing but how they move. */
function gatherPoses(batch: Batch, rows: readonly number[], { poses }: Rows): void {
  if (!poses || rows.length === 0) return;
  rows.forEach((row, i) => {
    poses.array.set(batch.poses.subarray(row * POSE, (row + 1) * POSE), i * POSE);
  });
  poses.clearUpdateRanges();
  poses.addUpdateRange(0, rows.length * POSE);
  poses.needsUpdate = true;
}
