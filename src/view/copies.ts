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
  InstancedMesh,
  Matrix4,
  Sphere,
  Vector3,
  type Camera,
  type PerspectiveCamera,
  type RawShaderMaterial,
} from 'three';
import type { ObjectMesh, ObjectModel } from './objects/model.ts';

/** Largest error of a mesh on the screen, in device pixels. */
const ERROR_PIXELS = 0.75;

export interface ModelMaterials {
  solid: RawShaderMaterial;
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
}

/** One mesh of one model, with room for all copies that show it. */
interface Shown {
  mesh: ObjectMesh;
  seen: InstancedMesh[];
  matrices: InstancedBufferAttribute;
  state: InstancedBufferAttribute;
  /** The copies that a shadow map asks for, which are others than those the eye sees. */
  depth: InstancedMesh;
  casters: { matrices: InstancedBufferAttribute; state: InstancedBufferAttribute };
}

interface Batch {
  model: ObjectModel;
  materials: ModelMaterials;
  capacity: number;
  count: number;
  matrices: InstancedBufferAttribute;
  state: InstancedBufferAttribute;
  /** Middle and radius of every copy. */
  spheres: Float32Array;
  /** The largest side of any copy, in meters. */
  size: number;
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
  private readonly frustum = new Frustum();
  /** Triangles that the last frame drew, for tools. */
  triangles = 0;

  private readonly materialsFor: (model: ObjectModel) => ModelMaterials;

  constructor(materialsFor: (model: ObjectModel) => ModelMaterials) {
    this.materialsFor = materialsFor;
  }

  /** Takes a new set of copies. */
  set(copies: readonly Copy[]): void {
    const groups = new Map<ObjectModel, Copy[]>();
    for (const copy of copies) {
      const group = groups.get(copy.model);
      if (group) group.push(copy);
      else groups.set(copy.model, [copy]);
    }
    for (const batch of this.batches.values())
      if (!groups.has(batch.model)) {
        batch.count = 0;
        batch.stale = true;
      }
    const place = new Vector3();
    for (const [model, group] of groups) {
      const batch = this.batchFor(model, group.length);
      batch.count = group.length;
      batch.size = 0;
      batch.stale = true;
      const half = Math.hypot(model.width, model.height, model.depth) / 2;
      const side = Math.max(model.width, model.depth, model.height);
      group.forEach(({ matrix, state, scale }, i) => {
        matrix.toArray(batch.matrices.array, i * 16);
        batch.state.setXYZW(i, ...state);
        place.setFromMatrixPosition(matrix);
        batch.spheres.set(
          [place.x, place.y + (model.height * scale) / 2, place.z, half * scale + 1],
          i * 4,
        );
        batch.size = Math.max(batch.size, side * scale);
      });
    }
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
      spheres: new Float32Array(capacity * 4),
      size: 0,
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
    const withState = (state: InstancedBufferAttribute): BufferGeometry => {
      const geometry = new BufferGeometry();
      for (const [name, attribute] of Object.entries(mesh.geometry.attributes))
        geometry.setAttribute(name, attribute);
      geometry.setIndex(mesh.geometry.index);
      geometry.setAttribute('state', state);
      for (const { start, count, materialIndex } of mesh.geometry.groups)
        geometry.addGroup(start, count, materialIndex);
      return geometry;
    };
    const room = (size: number): InstancedBufferAttribute =>
      new InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(
        DynamicDrawUsage,
      ) as InstancedBufferAttribute;
    const [matrices, state] = [room(16), room(4)];
    const casters = { matrices: room(16), state: room(4) };
    const geometry = withState(state);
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
      instanced.count = 0;
      parent.add(instanced);
      return instanced;
    };
    const { solid, bars, lines, films, depth, hidden } = materials;
    const seen = [make(geometry, [solid, bars, hidden], this.solids, matrices)];
    if (mesh.bars) seen.push(make(geometry, [hidden, lines, hidden], this.lines, matrices));
    if (mesh.films) {
      const film = make(geometry, [hidden, hidden, films], this.solids, matrices);
      film.renderOrder = 15;
      seen.push(film);
    }
    const shown = {
      mesh,
      seen,
      matrices,
      state,
      depth: make(withState(casters.state), [depth, depth, hidden], this.depths, casters.matrices),
      casters,
    };
    batch.levels[index] = shown;
    return shown;
  }

  /** The mesh to draw for a wish: the plainest good one, or the closest to it that is there. */
  private available({ model }: Batch, error: number, ask: boolean): number {
    const { levels } = model;
    let wanted = 0;
    while (wanted + 1 < levels.length && levels[wanted + 1]!.error <= error) wanted += 1;
    if (levels[wanted]!.mesh) return wanted;
    if (ask) levels[wanted]!.request();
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
      const { spheres, last, model } = batch;
      let changed = batch.stale;
      for (let i = 0; i < batch.count; i += 1) {
        sphere.center.fromArray(spheres, i * 4);
        sphere.radius = spheres[i * 4 + 3]!;
        const middle = Math.hypot(sphere.center.x - x, sphere.center.y - y, sphere.center.z - z);
        const away = Math.max(middle - sphere.radius, 2);
        const level = this.frustum.intersectsSphere(sphere)
          ? this.available(batch, (ERROR_PIXELS * away) / perRadian, true)
          : -1;
        if (last[i] !== level) {
          last[i] = level;
          changed = true;
        }
      }
      if (changed) this.fill(batch);
      batch.stale = false;
      batch.levels.forEach((shown, i) => {
        const count = shown?.seen[0]!.count ?? 0;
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
      for (const mesh of shown.seen) mesh.count = rows.length;
      gather(batch, rows, shown.matrices, shown.state);
    });
  }

  /**
   * Chooses what a shadow map draws: only what its camera sees, and nothing smaller than `least`.
   * `texel` is the size of one point of the map. Both are in meters.
   */
  chooseCasters(camera: Camera, least: number, texel: number): void {
    this.frustum.setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    const sphere = new Sphere();
    for (const batch of this.batches.values()) {
      const rows: number[] = [];
      if (batch.size >= least)
        for (let i = 0; i < batch.count; i += 1) {
          sphere.center.fromArray(batch.spheres, i * 4);
          sphere.radius = batch.spheres[i * 4 + 3]!;
          if (this.frustum.intersectsSphere(sphere)) rows.push(i);
        }
      const level = rows.length > 0 ? this.available(batch, texel * 0.7, false) : -1;
      const shown = level >= 0 ? this.shownAt(batch, level) : null;
      if (shown) gather(batch, rows, shown.casters.matrices, shown.casters.state);
      for (const other of batch.levels)
        if (other) other.depth.count = other === shown ? rows.length : 0;
    }
  }
}

/** Copies some rows of a batch to the graphics card. */
function gather(
  batch: Batch,
  rows: readonly number[],
  matrices: InstancedBufferAttribute,
  state: InstancedBufferAttribute,
): void {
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
}
