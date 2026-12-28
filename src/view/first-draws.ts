/**
 * The first draw with each program, before anybody can see it.
 *
 * A program that the card has finished is not ready for every use. Cards of Apple, and drivers that hand
 * the work to Metal or Direct3D, build the last part when something is first drawn: for the formats of
 * the image, its samples, how colors are mixed, and how the corners lie in memory. The picture waits for
 * that. So each program draws one triangle without any size into an image of its own that nobody looks
 * at, of the same kind and with corners that lie the same way. It is done a few times per picture.
 */

import {
  BufferAttribute,
  BufferGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InstancedMesh,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  PerspectiveCamera,
  Points,
  Scene,
  type Material,
  type TypedArray,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { landCorners } from './land-corners.ts';
import { layRest } from './objects/at-rest.ts';
import { meshOf } from './objects/model.ts';

/** How something is drawn: by itself, in many places at once, or as points. */
export type Way = 'one' | 'many' | 'points';

/** One use of a program. */
export interface Use {
  material: Material;
  /** How its corners lie in memory. See `tinyLike`. */
  corners: BufferGeometry;
  way: Way;
  /** An image of the kind that it is drawn into. */
  into: WebGLRenderTarget;
  /**
   * Whether the way down to a window can do without it, because something else stands in for it or because
   * somebody has to ask for it first. Such a use waits until nothing else goes on.
   */
  isLater?: boolean;
  /** Whether it only spares each picture some time. On a card that takes long to build it, that is not worth it. */
  isSpare?: boolean;
}

type Rows = BufferAttribute | InterleavedBufferAttribute;

const roomLike = (array: TypedArray, length: number): TypedArray =>
  new (array.constructor as new (length: number) => TypedArray)(length);

/** The same layout of corners with room for a single triangle, all of whose corners are in one place. */
export function tinyLike(geometry: BufferGeometry): BufferGeometry {
  const tiny =
    geometry instanceof InstancedBufferGeometry
      ? new InstancedBufferGeometry()
      : new BufferGeometry();
  if (tiny instanceof InstancedBufferGeometry) tiny.instanceCount = 1;
  const buffers = new Map<InterleavedBuffer, InterleavedBuffer>();
  const like = (rows: Rows): Rows => {
    if (rows instanceof InterleavedBufferAttribute) {
      const { data, itemSize, offset, normalized } = rows;
      const make =
        data instanceof InstancedInterleavedBuffer ? InstancedInterleavedBuffer : InterleavedBuffer;
      const own = buffers.get(data) ?? new make(roomLike(data.array, data.stride * 3), data.stride);
      buffers.set(data, own);
      return new InterleavedBufferAttribute(own, itemSize, offset, normalized);
    }
    const make =
      rows instanceof InstancedBufferAttribute ? InstancedBufferAttribute : BufferAttribute;
    const own = new make(roomLike(rows.array, rows.itemSize * 3), rows.itemSize, rows.normalized);
    own.gpuType = rows.gpuType;
    return own;
  };
  for (const [name, rows] of Object.entries(geometry.attributes))
    tiny.setAttribute(name, like(rows as Rows));
  if (geometry.index) {
    const { array } = geometry.index;
    tiny.setIndex(
      new BufferAttribute(
        array instanceof Uint16Array ? new Uint16Array(3) : new Uint32Array(3),
        1,
      ),
    );
  }
  return tiny;
}

/** Corners of the planet's mesh with room for a single triangle. The finer ground around the eye has others. */
export function tinyLand(): BufferGeometry {
  const { corners, index } = landCorners({
    positions: new Float32Array(9),
    normals: new Int16Array(9),
    ground: new Uint8Array(12),
    cover: new Uint8Array(12),
    sea: new Float32Array(3),
    holes: new Float32Array(3),
    indices: new Uint32Array(3),
  });
  const geometry = new BufferGeometry();
  for (const [name, rows] of Object.entries(corners)) geometry.setAttribute(name, rows);
  geometry.setIndex(index);
  return geometry;
}

/** Squares that are drawn in many places at once, with so many numbers for each place under those names. */
export function tinySquares(numbers: Readonly<Record<string, number>>): BufferGeometry {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('corner', new BufferAttribute(new Float32Array(6), 2));
  for (const [name, size] of Object.entries(numbers))
    geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(size), size));
  geometry.setIndex(new BufferAttribute(new Uint16Array(3), 1));
  geometry.instanceCount = 1;
  return geometry;
}

/** The corners of objects as `Copies` lays them out. All of them, still or not, lie in memory the same way. */
export function tinyCopies(): BufferGeometry {
  const { geometry } = meshOf({
    position: new Float32Array(9),
    normal: new Int8Array(12),
    paint: new Uint8Array(12),
    trait: new Uint8Array(12),
    index: new Uint16Array(3),
    parts: [3, 0, 0],
  });
  geometry.clearGroups();
  geometry.setAttribute('state', new InstancedBufferAttribute(new Float32Array(4), 4));
  layRest(geometry, 1);
  return geometry;
}

const isUrgent = (use: Use): boolean => !use.isLater;

export class FirstDraws {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera();
  private readonly isReady: (material: Material) => boolean;
  private readonly programOf: (material: Material) => number | null;
  /** Uses that nothing has been drawn with yet, the first ones first. */
  private cold: Use[] = [];
  /** Uses that are not worth their first draw on this card, so that no picture may take them either. */
  private spared: Use[] = [];
  private isSlow = false;
  /** The program of each use, once there is one. */
  private readonly numbers = new WeakMap<Use, number>();
  /** What has been drawn already. Many materials share a program, and many worlds share all of it. */
  private done = new Set<string>();

  constructor(
    renderer: WebGLRenderer,
    isReady: (material: Material) => boolean,
    programOf: (material: Material) => number | null,
  ) {
    this.renderer = renderer;
    this.isReady = isReady;
    this.programOf = programOf;
    this.scene.matrixWorldAutoUpdate = false;
  }

  /** Takes what will be drawn with from now on, the most urgent first. */
  expect(uses: readonly Use[]): void {
    this.spared = [];
    this.take(uses);
  }

  /** The card takes long for a first draw. From now on, it is spared those that only save some time. */
  slowDown(): void {
    if (this.isSlow) return;
    this.isSlow = true;
    this.take(this.cold);
  }

  private take(uses: readonly Use[]): void {
    const isSpared = (one: Use): boolean => this.isSlow && one.isSpare === true;
    this.spared.push(...uses.filter(isSpared));
    const wanted = uses.filter((one) => !isSpared(one));
    this.cold = [...wanted.filter(isUrgent), ...wanted.filter((one) => !isUrgent(one))];
  }

  /** The card has lost everything. */
  forget(): void {
    this.done.clear();
  }

  /** Takes more of the same. */
  add(uses: readonly Use[]): void {
    this.take([...this.cold, ...uses]);
  }

  /**
   * Whether a picture with that material would still have to wait for its program. Other materials may share
   * it. Asked `urgently`, only what the way down needs counts.
   */
  awaits(material: Material, urgently = false): boolean {
    const left = [...this.cold, ...this.spared];
    if (left.length === 0) return false;
    const program = this.programOf(material);
    return left.some(
      (use) =>
        (use.material === material || (program !== null && this.numberOf(use) === program)) &&
        (!urgently || isUrgent(use)) &&
        !this.done.has(this.keyOf(use)),
    );
  }

  /** A picture asks for many materials, and each question costs a look into three.js. */
  private numberOf(use: Use): number | null {
    const known = this.numbers.get(use) ?? this.programOf(use.material);
    if (known !== null) this.numbers.set(use, known);
    return known;
  }

  /** Whether something is left that the way down to a window would have to wait for. */
  get isCold(): boolean {
    return this.cold.some(isUrgent);
  }

  /** Whether anything at all is left. */
  get isEmpty(): boolean {
    return this.cold.length === 0;
  }

  /**
   * Draws with up to so many programs that the card has finished. Returns how many it were. What can wait has its
   * turn after all else, and only with `all`.
   */
  draw(most: number, all = true): number {
    const { renderer, cold } = this;
    let drawn = 0;
    const left: Use[] = [];
    for (const [i, use] of cold.entries()) {
      if (drawn >= most) {
        left.push(...cold.slice(i));
        break;
      }
      if (!this.isReady(use.material) || (!all && !isUrgent(use))) {
        left.push(use);
        continue;
      }
      const key = this.keyOf(use);
      if (this.done.has(key)) continue;
      this.done.add(key);
      this.drawOne(use);
      drawn += 1;
    }
    this.cold = left;
    if (drawn > 0) renderer.setRenderTarget(null);
    return drawn;
  }

  private drawOne({ material, corners, way, into }: Use): void {
    const thing =
      way === 'many'
        ? new InstancedMesh(corners, material, 1)
        : way === 'points'
          ? new Points(corners, material)
          : new Mesh(corners, material);
    thing.frustumCulled = false;
    if (thing instanceof InstancedMesh) thing.instanceMatrix.array.fill(0);
    this.scene.add(thing);
    this.renderer.setRenderTarget(into);
    try {
      this.renderer.render(this.scene, this.camera);
    } finally {
      // Or it would spoil every draw after it.
      this.scene.remove(thing);
      if (thing instanceof InstancedMesh) thing.dispose();
    }
  }

  private keyOf({ material, corners, way, into }: Use): string {
    const { blending, blendSrc, blendDst, blendEquation } = material;
    const mixes = [blending, blendSrc, blendDst, blendEquation, material.colorWrite].join();
    return [
      this.programOf(material) ?? material.uuid,
      corners.uuid,
      way,
      into.texture.uuid,
      mixes,
    ].join(' ');
  }
}
