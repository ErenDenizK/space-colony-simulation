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
  type RawShaderMaterial,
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

/** How far the first draws have come. Before the world is there, nobody knows how many it will be in `all`. */
export interface Progress {
  done: number;
  all: number | null;
}

/** What `FirstDraws.drawBehind` needs from the page. */
export interface Behind {
  /** Milliseconds that a card gets, once the world is there: one that has built its programs before, and one that has not. */
  least: number;
  most: number;
  /** Resolves when the card is done, and tells whether it is. */
  drawn: () => Promise<boolean>;
  /** Resolves as soon as the page is in front. Behind others, a browser makes every wait a second long. */
  inFront: () => Promise<void>;
  /** Whether the page has been in front since a time of its clock. */
  wasInFront: (since: number) => boolean;
  /** Whether the card is still busy with programs. */
  isBusy: () => boolean;
  /**
   * Whether the world is there, and the card has all that its first picture needs. Before that, the card draws with
   * what every world shares, and goes on with the rest as soon as it is expected.
   */
  isWhole: () => boolean;
  /** Whether the card does nothing else just now, such as taking in the land, so that a draw says how fast it is. */
  isAlone: () => boolean;
  /** Resolves when the browser has shown a new picture of the page. Behind others, it may never do so. */
  shown: () => Promise<void>;
  /** Called before each draw. The shaders read what is there, and a world that comes meanwhile brings its own. */
  onDraw: () => void;
  /** Called each time that nothing is left to draw with until more of the world is there. */
  onIdle: () => void;
  /** Called once all is there, if the card has not proved to be new by then, before it draws with the rest. */
  onBegin: () => void;
  /** Called once as soon as the card proves to be new. Whoever knows of more programs adds them now. */
  onNew: () => void;
  tell: (progress: Progress) => void;
}

/** What came of an attempt to draw: nothing is ready yet, nothing is left, or nobody waits for it any more. */
type Outcome = 'drawn' | 'early' | 'none' | 'over';

/** Milliseconds after which a first draw counts as slow. A card that has built the program before needs a tenth. */
const SLOW_DRAW = 400;
/** A first draw of this length, in milliseconds, is a stop that somebody sees. */
export const SEEN_DRAW = 120;
/**
 * Milliseconds of such stops after which the card counts as new. A card that knows its programs also takes 130 ms
 * for one of them now and then, and would then try out all of them for seconds.
 */
const NEW_AFTER = 250;
/**
 * Milliseconds in which a card that knows its programs is through with those that it was sent. Until then, a draw
 * would wait for all of them, and that was taken for a new card: 0.4 to 0.6 s on an M1 Pro, and 2 s on a new one.
 */
const TAKES_IN = 1000;
/**
 * Milliseconds that the browser gets at most after a draw of more than `quick`, to show the words that count them,
 * and between two long ones. It goes on as soon as a new picture of the page has been shown. While the card builds a
 * program, nothing on the page moves, not even what the browser moves by itself.
 */
const BREATH = { quick: 40, usual: 20, long: 100 };
/** Programs with fewer letters than this take the card little time. */
const SHORT = 40_000;

/** How a material mixes its colors with what is there. The card builds a program for each such way. */
export const mixesOf = (material: Material): string => {
  const { blending, blendSrc, blendDst, blendEquation, colorWrite } = material;
  return [blending, blendSrc, blendDst, blendEquation, colorWrite].join();
};

const isUrgent = (use: Use): boolean => !use.isLater;
const isShort = ({ material }: Use): boolean =>
  ((material as Partial<RawShaderMaterial>).fragmentShader?.length ?? 0) < SHORT;
const isLong = (use: Use): boolean => !isShort(use);
const pause = (milliseconds: number): Promise<void> =>
  new Promise((done) => setTimeout(done, milliseconds));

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
  /** Whether this card takes long to build a program. A page that remembers it says so before the first use. */
  isSlow = false;
  /** Called when a draw has shown that. */
  onSlow: () => void = () => {};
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

  /** Takes how long the card has worked on a first draw. A slow one is spared those that only save some time. */
  took(milliseconds: number): void {
    if (this.isSlow || milliseconds <= SLOW_DRAW) return;
    this.isSlow = true;
    this.take(this.cold);
    this.onSlow();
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
   * turn after all else, and only with `all`. With `fits`, it leaves out all others.
   */
  draw(most: number, all = true, fits: (use: Use) => boolean = () => true): number {
    const { renderer, cold } = this;
    let drawn = 0;
    const left: Use[] = [];
    for (const [i, use] of cold.entries()) {
      if (drawn >= most) {
        left.push(...cold.slice(i));
        break;
      }
      if ((!all && !isUrgent(use)) || !fits(use) || !this.isReady(use.material)) {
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

  /** How many draws are left. Uses that share a program count once. */
  private get left(): number {
    const keys = this.cold.map((use) => this.keyOf(use));
    return new Set(keys.filter((key) => !this.done.has(key))).size;
  }

  /**
   * Draws one after another while a still picture covers the page. A card that has built the programs before is
   * done with each in some milliseconds. It also draws with those that could wait: it may know the way down from
   * other worlds, and not what only this one needs later. In the live picture, that was a stop of half a second.
   *
   * A card that has not built them would stop the live picture with each of them, so the still one stays until
   * all are done, also those of the eyes. A long draw then never follows a long one, as far as there are
   * short ones to come between them, so the page gives a sign after each.
   *
   * It may begin while a worker still builds the world, with what every world shares. What `least` and `most`
   * allow counts from when the world is there: until then, nobody waits for these draws.
   */
  async drawBehind(behind: Behind): Promise<void> {
    const { least, most, drawn, inFront, wasInFront, isBusy, isWhole, isAlone } = behind;
    const { shown, onDraw, onIdle, onBegin, onNew, tell } = behind;
    await inFront();
    let all = 0;
    let made = 0;
    let isNew = false;
    let wasLong = false;
    let stood = 0;
    const breathe = (most: number): Promise<void> => Promise.race([shown(), pause(most)]);
    const count = (): void => {
      const { left } = this;
      // Uses that turn out to share a program are done with the first of them.
      if (isWhole()) all = Math.max(all, left + made);
      tell(isWhole() ? { done: all - left, all } : { done: made, all: null });
    };
    const learn = (): void => {
      isNew = true;
      onNew();
    };
    const step = async (): Promise<Outcome> => {
      const wanted = isNew ? (wasLong ? isShort : isLong) : undefined;
      if (wasLong && !this.cold.some(isShort)) await breathe(BREATH.long);
      await inFront();
      const began = performance.now();
      const beganAlone = isAlone();
      onDraw();
      // One at a time, or the keys of the page would stand still with the card.
      const isDrawn = ((wanted && this.draw(1, true, wanted)) || this.draw(1)) > 0;
      // Programs that the card has not finished yet may still be on their way.
      if (!isDrawn && !isBusy()) return 'none';
      // Unfinished, the last of them would hold up the live picture as it comes.
      if (!(await drawn())) return 'over';
      if (!isDrawn) return 'early';
      made += 1;
      const isTrue = wasInFront(began) && beganAlone && isAlone();
      const took = performance.now() - began;
      wasLong = took > SEEN_DRAW && wasInFront(began);
      if (isTrue) this.took(took);
      if (isTrue && wasLong) stood += took;
      if (!isNew && stood > NEW_AFTER) learn();
      if (!isNew) return 'drawn';
      count();
      if (took > BREATH.quick) await pause(BREATH.usual);
      return 'drawn';
    };

    let isIdle = false;
    while (!isWhole()) {
      // A draw behind the programs that the card was sent, or behind the land, would look slow on any card.
      const may = isNew || (isAlone() && !isBusy());
      const outcome = may ? await step() : 'early';
      if (outcome === 'over') return;
      if (outcome === 'none' && !isIdle) onIdle();
      isIdle = outcome === 'none';
      if (outcome === 'drawn') continue;
      if (!(await drawn())) return;
      await pause(BREATH.usual);
    }

    const start = performance.now();
    if (!isNew) {
      const takesIn = (): boolean => performance.now() - start < TAKES_IN;
      do if (!(await drawn())) return;
      while (isBusy() && takesIn());
      onBegin();
      if (!takesIn() && wasInFront(start)) learn();
    }
    if (isNew) {
      // The next draw may be a long one as well, and the page gives a sign before it.
      count();
      await pause(BREATH.usual);
    }
    const hasTime = (): boolean => performance.now() - start < (isNew ? most : least);
    while (hasTime() && (!this.isEmpty || (isNew && isBusy()))) {
      const outcome = await step();
      if (outcome === 'over' || outcome === 'none') return;
    }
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
    return [
      this.programOf(material) ?? material.uuid,
      corners.uuid,
      way,
      into.texture.uuid,
      mixesOf(material),
    ].join(' ');
  }
}
