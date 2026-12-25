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
  depth: InstancedMesh;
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
  /** Distance of each copy's outer edge from the target window, in meters, nearest first. */
  away: number[];
  /** The largest side of any copy, and the highest point, in meters. */
  size: number;
  top: number;
  levels: (Shown | null)[];
  /** Which mesh each copy showed last. */
  last: Int8Array;
  stale: boolean;
}

/** How many of the ascending numbers are at most `limit`. */
function countUpTo(sorted: readonly number[], limit: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle]! <= limit) low = middle + 1;
    else high = middle;
  }
  return low;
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

  /** Takes a new set of copies. `center` is the place that shadows are sorted around. */
  set(copies: readonly Copy[], center: Vector3): void {
    const groups = new Map<ObjectModel, { copy: Copy; away: number }[]>();
    const place = new Vector3();
    for (const copy of copies) {
      const { model, matrix, scale } = copy;
      place.setFromMatrixPosition(matrix);
      const away =
        Math.hypot(place.x - center.x, place.z - center.z) -
        Math.hypot(model.width, model.depth) * 0.5 * scale;
      const group = groups.get(model);
      if (group) group.push({ copy, away });
      else groups.set(model, [{ copy, away }]);
    }
    for (const batch of this.batches.values())
      if (!groups.has(batch.model)) {
        batch.count = 0;
        batch.away = [];
        batch.stale = true;
      }
    for (const [model, group] of groups) {
      const batch = this.batchFor(model, group.length);
      group.sort((a, b) => a.away - b.away || a.copy.state[0] - b.copy.state[0]);
      batch.count = group.length;
      batch.away = group.map(({ away }) => away);
      batch.size = 0;
      batch.top = -Infinity;
      batch.stale = true;
      const half = Math.hypot(model.width, model.height, model.depth) / 2;
      const side = Math.max(model.width, model.depth, model.height);
      group.forEach(({ copy: { matrix, state, scale } }, i) => {
        matrix.toArray(batch.matrices.array, i * 16);
        batch.state.setXYZW(i, ...state);
        place.setFromMatrixPosition(matrix);
        batch.spheres.set(
          [place.x, place.y + (model.height * scale) / 2, place.z, half * scale + 1],
          i * 4,
        );
        batch.size = Math.max(batch.size, side * scale);
        batch.top = Math.max(batch.top, place.y + model.height * scale);
      });
      batch.matrices.needsUpdate = true;
      batch.state.needsUpdate = true;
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
      away: [],
      size: 0,
      top: 0,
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
    const matrices = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
    const state = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    matrices.setUsage(DynamicDrawUsage);
    state.setUsage(DynamicDrawUsage);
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
      depth: make(withState(batch.state), [depth, depth, hidden], this.depths, batch.matrices),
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
    const all = batch.matrices.array;
    const states = batch.state.array;
    model.levels.forEach((_, level) => {
      let filled = 0;
      let shown = batch.levels[level] ?? null;
      for (let i = 0; i < count; i += 1) {
        if (last[i] !== level) continue;
        shown ??= this.shownAt(batch, level);
        if (!shown) return;
        shown.matrices.array.set(all.subarray(i * 16, i * 16 + 16), filled * 16);
        shown.state.array.set(states.subarray(i * 4, i * 4 + 4), filled * 4);
        filled += 1;
      }
      if (!shown) return;
      for (const mesh of shown.seen) mesh.count = filled;
      if (filled === 0) return;
      shown.matrices.needsUpdate = true;
      shown.state.needsUpdate = true;
    });
  }

  /**
   * Leaves out of a shadow map what cannot matter in it: copies whose shadow ends before it comes
   * within `limit` of the target window, and things smaller than `least`. `stretch` is the length
   * of a shadow for each meter of height, `bottom` the lowest ground, and `texel` the size of one
   * point of the map. All are in meters.
   */
  chooseCasters(
    limit: number,
    stretch: number,
    least: number,
    texel: number,
    bottom: number,
  ): void {
    for (const batch of this.batches.values()) {
      const shadow = (batch.top - bottom + 3) * stretch;
      const count = batch.size < least ? 0 : countUpTo(batch.away, limit + shadow);
      const level = count > 0 ? this.available(batch, texel * 0.7, false) : -1;
      if (level >= 0) this.shownAt(batch, level);
      batch.levels.forEach((shown, i) => {
        if (shown) shown.depth.count = i === level ? count : 0;
      });
    }
  }
}
