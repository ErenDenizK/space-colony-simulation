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
  Matrix4,
  Sphere,
  Vector3,
  type PerspectiveCamera,
  type RawShaderMaterial,
} from 'three';
import { isTakenApart, TONE_ROOM } from './marks.ts';
import { isCut, wreckIn } from './neglect.ts';
import { dropMesh, layPoses, layRest } from './objects/at-rest.ts';
import { BAR_MOST } from './objects/corners.ts';
import { meshesOnTheWay, type Arrival } from './objects/library.ts';
import type { Level, ObjectMesh, ObjectModel } from './objects/model.ts';
import { REST } from './objects/manifest.ts';
import { outlineOf } from './objects/outline.ts';
import { POSE, writePose, type Movement } from './objects/motions.ts';
import type { PieceModel } from './objects/raising.ts';
import { inOnePiece, type Work } from './work.ts';

/** Largest error of a mesh on the screen, in device pixels. */
const ERROR_PIXELS = 1.5;
/** Largest error of a mesh in a map of shadows, in points of the map. */
const CAST_TEXELS = 0.8;
/**
 * While the eye comes closer, the mesh that it will ask for at this share of the way is on its way
 * already, unless so many others are.
 */
const AHEAD = 0.5;
const MOST_ON_THE_WAY = 4;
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

/** The plainest of these meshes that is good enough, or the finest one. */
export function wantedLevel(levels: ObjectModel['levels'], error: number): number {
  let wanted = 0;
  while (wanted + 1 < levels.length && levels[wanted + 1]!.error <= error) wanted += 1;
  return wanted;
}

export interface Copy {
  model: ObjectModel;
  matrix: Matrix4;
  /** Row of the light table, packed neglect, chance, and tone or the colors of a person. */
  state: readonly [number, number, number, number];
  scale: number;
  motion: Movement | undefined;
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
  /** The largest side of any copy, in meters. */
  size: number;
  /** The copies themselves, in their rows, after a call of `renew`. */
  kept: Copy[];
  /**
   * For shadow maps, how often in a row each copy that moved was found resting, or `STILL`. Null for
   * what never moves. Beside it, the poses at the last look. See `sortOut`.
   */
  rests: Uint8Array | null;
  seenPoses: Float32Array;
  levels: (Shown | null)[];
  /** Which mesh each copy showed last. */
  last: Int8Array;
  /** Largest error that the nearest copy in the picture may have, in meters, and the one before it. */
  finest: number;
  before: number;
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
  /** Where meshes that the page builds itself are made between pictures. Without it, at once. */
  work: Work | null = null;
  /** Hears of such a mesh once it is there. */
  onBuilt: (level: Level) => void = () => {};
  /** Those that are waited for. */
  private readonly building = new Set<Level>();

  private readonly materialsFor: (model: ObjectModel) => ModelMaterials;

  constructor(materialsFor: (model: ObjectModel) => ModelMaterials) {
    this.materialsFor = materialsFor;
  }

  /** Takes a new set of copies. Returns where one stands that has come, gone, or changed its shape. */
  set(copies: readonly Copy[]): Sphere[] {
    const changed: Sphere[] = [];
    /** Tells of copies that a batch had, from one number up to another. */
    const lose = ({ spheres }: Batch, from: number, to: number): void => {
      for (let i = from; i < to; i += 1) changed.push(sphereAt(spheres, i));
    };
    const groups = new Map<ObjectModel, { copy: Copy; number: number }[]>();
    copies.forEach((copy, number) => {
      const group = groups.get(copy.model);
      if (group) group.push({ copy, number });
      else groups.set(copy.model, [{ copy, number }]);
    });
    this.movers.clear();
    for (const batch of this.batches.values())
      if (!groups.has(batch.model)) {
        lose(batch, 0, batch.count);
        batch.count = 0;
        batch.stale = true;
        // Hardly two sites are alike, and nobody builds twice at the same one.
        if (!('forget' in batch.model)) continue;
        this.drop(batch);
        this.batches.delete(batch.model);
        (batch.model as PieceModel).forget();
      }
    for (const [model, group] of groups) {
      const old = this.batches.get(model);
      const had = old?.count ?? 0;
      const batch = this.batchFor(model, group.length);
      if (old) lose(old, group.length, had);
      batch.count = group.length;
      batch.size = 0;
      batch.stale = true;
      batch.kept = [];
      batch.posesStale = true;
      group.forEach(({ copy, number }, i) => {
        const isNew = !old || i >= had || !isSameShape(old, i, copy.matrix, copy.state);
        if (isNew && i < had) lose(old!, i, i + 1);
        lay(batch, i, copy);
        if (isNew) changed.push(sphereAt(batch.spheres, i));
        if (!model.joints) return;
        batch.motions[i] = copy.motion;
        this.movers.set(number, { batch, row: i });
      });
    }
    return changed;
  }

  /**
   * Takes a new set of copies that never move, of which most were in the last call already: the same objects,
   * and not only equal ones. Those keep their rows, and only what has come is worked out.
   */
  renew(copies: readonly Copy[]): void {
    const come = new Set(copies);
    for (const batch of this.batches.values()) {
      const { kept } = batch;
      let count = kept.length;
      for (let i = 0; i < count;) {
        if (come.delete(kept[i]!)) {
          i += 1;
          continue;
        }
        // The last one takes its place, so all others stay where they are.
        count -= 1;
        if (i === count) break;
        kept[i] = kept[count]!;
        moveRow(batch, count, i);
      }
      if (count < batch.count) batch.stale = true;
      kept.length = batch.count = count;
    }
    const groups = new Map<ObjectModel, Copy[]>();
    for (const copy of come) {
      const group = groups.get(copy.model);
      if (group) group.push(copy);
      else groups.set(copy.model, [copy]);
    }
    for (const [model, group] of groups) {
      const had = this.batches.get(model)?.kept ?? [];
      const batch = this.batchFor(model, had.length + group.length);
      // One that had to grow has lost its rows.
      const all = [...had, ...group];
      for (let i = batch.kept === had ? had.length : 0; i < all.length; i += 1)
        lay(batch, i, all[i]!);
      batch.kept = all;
      batch.count = all.length;
      batch.stale = true;
    }
    for (const batch of this.batches.values()) {
      let most = 0;
      for (let i = 0; i < batch.count; i += 1) most = Math.max(most, batch.scales[i]!);
      batch.size = most * sideOf(batch.model);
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
        let hasMoved = batch.motions[i] !== undefined && 'live' in batch.motions[i]!;
        for (let k = at; k < at + POSE; k += 1)
          if (seenPoses[k] !== poses[k]) {
            seenPoses[k] = poses[k]!;
            hasMoved = true;
          }
        const before = rests[i]!;
        // Where a whole map is drawn anew, a jump from one moment to another is no movement.
        if (anew && before >= RESTED) rests[i] = STILL;
        else if (hasMoved) {
          if (before >= RESTED) left.push(sphereAt(spheres, i));
          rests[i] = 0;
        } else if (before !== STILL) {
          rests[i] = before >= RESTED ? STILL : before + 1;
          if (rests[i] === RESTED) hasRested = true;
        }
      }
    }
    return { left, hasRested };
  }

  /**
   * Whether a shadow map shows any copy differently since something `arrived`. The other values are
   * those of `chooseCasters`.
   */
  castsAnew(arrived: ReadonlySet<Arrival>, beam: Frustum, least: number, texel: number): boolean {
    for (const batch of this.batches.values()) {
      const { levels, joints } = batch.model;
      const hasTracks = joints !== null && arrived.has(joints);
      if (batch.size < least || !(hasTracks || levels.some((level) => arrived.has(level))))
        continue;
      for (let i = 0; i < batch.count; i += 1) {
        const sphere = sphereAt(batch.spheres, i);
        if (2 * sphere.radius < texel || !beam.intersectsSphere(sphere)) continue;
        const level = levels[this.available(batch, (texel * CAST_TEXELS) / batch.scales[i]!, true)];
        // If it is there and not new, the map shows it already.
        if (level && (hasTracks || arrived.has(level))) return true;
      }
    }
    return false;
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
      size: 0,
      kept: [],
      rests: model.joints ? new Uint8Array(capacity).fill(STILL) : null,
      seenPoses: new Float32Array(model.joints ? capacity * POSE : 0),
      levels: model.levels.map(() => null),
      last: new Int8Array(capacity),
      finest: Infinity,
      before: Infinity,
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
        if ('forget' in batch.model) dropMesh(mesh.geometry);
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
      if (poses) layPoses(geometry, poses);
      layRest(geometry, capacity);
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
   * The mesh to draw for a wish: the plainest good one, or the closest to it that is there. A shadow
   * asks only for meshes that are plainer than one that is there, and never for the finest ones.
   */
  private available({ model }: Batch, error: number, isShadow: boolean): number {
    const { levels, joints } = model;
    // The bones of a body rest in a pose that nobody ever stands in, so it waits for its motions.
    if (joints && REST in joints.motions && joints.address === null) return -1;
    const wanted = wantedLevel(levels, error);
    if (levels[wanted]!.mesh) return wanted;
    if (!isShadow || levels.slice(0, wanted).some(({ mesh }) => mesh)) this.ask(model, wanted);
    for (let i = wanted + 1; i < levels.length; i += 1) if (levels[i]!.mesh) return i;
    for (let i = wanted - 1; i >= 0; i -= 1) if (levels[i]!.mesh) return i;
    return -1;
  }

  /**
   * Asks for a mesh. The page builds scaffolds and their cloth itself, which takes many milliseconds
   * for each. While a plainer one stands in, that is done between pictures, one after the other.
   */
  private ask(model: ObjectModel, index: number): void {
    const level = model.levels[index]!;
    const { work, building } = this;
    if (!work || !('forget' in model) || !model.levels.some(({ mesh }) => mesh)) {
      level.request();
      return;
    }
    if (building.has(level)) return;
    building.add(level);
    const build = (): void => {
      building.delete(level);
      // The work on the site may be over by now.
      if (!this.batches.has(model)) return;
      level.request();
      this.onBuilt(level);
    };
    void work.add({ name: 'scaffold', rank: 'soon', does: inOnePiece(build) }).done;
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
      batch.before = batch.finest;
      batch.finest = Infinity;
      for (let i = 0; i < batch.count; i += 1) {
        sphere.center.fromArray(spheres, i * 4);
        sphere.radius = spheres[i * 4 + 3]!;
        const { center } = sphere;
        // Thousands of stones lie around the eye, and `Math.hypot` is many times slower.
        const middle = Math.sqrt((center.x - x) ** 2 + (center.y - y) ** 2 + (center.z - z) ** 2);
        const away = Math.max(middle - sphere.radius, 2);
        const error = (ERROR_PIXELS * away) / (perRadian * scales[i]!);
        const isSeen = this.frustum.intersectsSphere(sphere);
        if (isSeen) batch.finest = Math.min(batch.finest, error);
        const level = isSeen ? this.available(batch, error, false) : -1;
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

  /**
   * Asks for finer meshes of what the eye has come closer to since the last picture, the nearest
   * first. Call it after `choose`.
   */
  askAhead(): void {
    const closer = [...this.batches.values()].filter(({ finest, before }) => finest < before);
    closer.sort((a, b) => a.finest - b.finest);
    for (const { model, finest } of closer) {
      if (meshesOnTheWay() >= MOST_ON_THE_WAY) return;
      // What the page builds itself is there as soon as it is asked for, and this picture would wait.
      if (!outlineOf(model)) continue;
      wantedOf(model, finest * AHEAD).request();
    }
  }

  private fill(batch: Batch): void {
    const { last, count, model } = batch;
    const rowsAt: number[][] = model.levels.map(() => []);
    for (let i = 0; i < count; i += 1) rowsAt[last[i]!]?.push(i);
    rowsAt.forEach((rows, level) => {
      const shown = batch.levels[level] ?? (rows.length > 0 ? this.shownAt(batch, level) : null);
      if (!shown) return;
      // A copy that changes its mesh concerns two of them. The others keep what they have.
      const { shows } = shown;
      if (
        !batch.stale &&
        rows.length === shows.length &&
        rows.every((row, i) => row === shows[i])
      ) {
        if (batch.posesChanged) gatherPoses(batch, rows, shown.rows);
        return;
      }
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
   */
  chooseCasters(beam: Frustum, least: number, texel: number, which: Casters = 'all'): boolean {
    const sphere = new Sphere();
    let isAny = false;
    for (const batch of this.batches.values()) {
      this.settle(batch);
      const { spheres, scales } = batch;
      const rowsAt: number[][] = batch.model.levels.map(() => []);
      if (batch.size >= least)
        for (let i = 0; i < batch.count; i += 1) {
          if (!isWanted(which, batch.rests?.[i] ?? STILL)) continue;
          sphere.center.fromArray(spheres, i * 4);
          sphere.radius = spheres[i * 4 + 3]!;
          // Hundreds of stones lie around the eye, and most are hardly wider than a point of the map.
          if (2 * sphere.radius < texel || !beam.intersectsSphere(sphere)) continue;
          rowsAt[this.available(batch, (texel * CAST_TEXELS) / scales[i]!, true)]?.push(i);
        }
      rowsAt.forEach((rows, level) => {
        const shown = batch.levels[level] ?? (rows.length > 0 ? this.shownAt(batch, level) : null);
        if (!shown) return;
        if (rows.length > 0) {
          gather(batch, rows, shown.casters);
          isAny = true;
        }
        show(shown.depth, rows.length);
      });
    }
    return isAny;
  }
}

/** The plainest level that is good enough for some error, in meters. */
const wantedOf = ({ levels }: ObjectModel, error: number): Level =>
  levels.findLast((level) => level.error <= error) ?? levels[0]!;

const sideOf = ({ width, depth, height }: ObjectModel): number => Math.max(width, depth, height);

/** Writes a copy into a row, all but its motion. */
function lay(batch: Batch, row: number, { matrix, state, scale }: Copy): void {
  const { model, spheres } = batch;
  const half = Math.hypot(model.width, model.height, model.depth) / 2;
  const { elements } = matrix;
  matrix.toArray(batch.matrices.array, row * 16);
  batch.state.setXYZW(row, ...state);
  spheres[row * 4] = elements[12]!;
  spheres[row * 4 + 1] = elements[13]! + (model.height * scale) / 2;
  spheres[row * 4 + 2] = elements[14]!;
  spheres[row * 4 + 3] = (half + (model.joints?.strays ?? 0)) * scale + 1;
  batch.scales[row] = scale;
  batch.size = Math.max(batch.size, sideOf(model) * scale);
}

/** Gives a copy without motions the row of another one. */
function moveRow(
  { matrices, state, spheres, scales, last }: Batch,
  from: number,
  to: number,
): void {
  for (const [array, size] of [
    [matrices.array, 16],
    [state.array, 4],
    [spheres, 4],
    [scales, 1],
    [last, 1],
  ] as const)
    array.copyWithin(to * size, from * size, (from + 1) * size);
}

const sphereAt = (spheres: Float32Array, i: number): Sphere =>
  new Sphere(new Vector3().fromArray(spheres, i * 4), spheres[i * 4 + 3]);

/** Whether a copy stands where it stood, and as far built and worn. Its tone makes no shadow. */
function isSameShape(
  { matrices, state }: Batch,
  i: number,
  matrix: Matrix4,
  [row, wear, , tone]: Copy['state'],
): boolean {
  for (let k = 0; k < 16; k += 1)
    if (matrices.array[i * 16 + k] !== Math.fround(matrix.elements[k]!)) return false;
  return (
    state.getX(i) === Math.fround(row) &&
    state.getY(i) === Math.fround(wear) &&
    Math.floor(state.getW(i) / TONE_ROOM) === Math.floor(tone / TONE_ROOM)
  );
}

function isWanted(which: Casters, rests: number): boolean {
  if (which === 'all') return true;
  if (which === 'rested') return rests === RESTED;
  return which === 'still' ? rests >= RESTED : rests < RESTED;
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

/** Copies one row. A part of an array would be thrown away, and every picture asks for hundreds. */
function copyRow(
  from: ArrayLike<number>,
  row: number,
  to: { [at: number]: number },
  at: number,
  size: number,
): void {
  for (let i = 0; i < size; i += 1) to[at * size + i] = from[row * size + i]!;
}

/** Copies some rows of a batch to the graphics card. */
function gather(batch: Batch, rows: readonly number[], shown: Rows): void {
  const { matrices, state } = shown;
  if (rows.length === 0) return;
  rows.forEach((row, i) => {
    copyRow(batch.matrices.array, row, matrices.array, i, 16);
    copyRow(batch.state.array, row, state.array, i, 4);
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
    copyRow(batch.poses, row, poses.array, i, POSE);
  });
  poses.clearUpdateRanges();
  poses.addUpdateRange(0, rows.length * POSE);
  poses.needsUpdate = true;
}
