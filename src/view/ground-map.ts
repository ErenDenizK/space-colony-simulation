/**
 * Draws the map of what has settled around the things of a town. See `shaders/settled.ts`.
 *
 * Both halves of the map come from the same list and the same formula. The half around the eye is
 * drawn again only when the eye has moved on by some meters.
 */

import {
  AddEquation,
  BufferAttribute,
  CustomBlending,
  GLSL3,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  MaxEquation,
  MinEquation,
  Mesh,
  OneFactor,
  OrthographicCamera,
  RawShaderMaterial,
  RGBAFormat,
  Scene,
  SrcColorFactor,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  ZeroFactor,
  type IUniform,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { clamp, smoothstep } from '../core/math.ts';
import { ContactImages } from './contact-images.ts';
import type { Bank, Doorstep, Obstacle, Settling, Treading } from './settling.ts';
import { SETTLING_FRAGMENT, SETTLING_VERTEX } from './shaders/settled.ts';
import { TRACE_CODES } from './traces.ts';
import type { Ring } from './warmth.ts';
import type { Stretch } from './ways.ts';

/** Half the width of the fine map where the eye is close to the ground, in meters. */
export const NEAR_HALF = 40;
/** A fine map wider than this share of the map of the town would say hardly more than that one. */
const WIDEST_NEAR = 0.7;
/** Width of a usual window against its height. */
const WINDOW = 1.55;
/** Squares that are kept for others, two in each image. */
const SQUARES = 6;
/** So many of the last changes are known by their place. */
const KNOWN_CHANGES = 24;
/** Widest half of the map of the town, in meters. */
const TOWN_HALF = 640;
/** Warmth ends at this share of a ring's radius, and is a half at 1. */
const WARM_REACH = 1.45;

/** An empty place. */
export const NOTHING: Settling = {
  fresh: [],
  pads: [],
  obstacles: [],
  doorsteps: [],
  touching: [],
  sills: [],
  traces: [],
  worn: 0,
  spared: [],
  isRough: false,
  vague: [],
  kinds: 0,
};

const FLAT = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** Smallest x and z, and largest x and z, in meters. */
export type Area = readonly [minX: number, minZ: number, maxX: number, maxZ: number];
const EVERYWHERE: Area = [-Infinity, -Infinity, Infinity, Infinity];
/** Some texels of a square of the ground: the first ones, and how many. */
type Part = readonly [left: number, low: number, wide: number, high: number];
/** Whether an area reaches into a square around a place. */
export const touches = (
  [minX, minZ, maxX, maxZ]: Area,
  x: number,
  z: number,
  half: number,
): boolean => minX < x + half && maxX > x - half && minZ < z + half && maxZ > z - half;

/** A finely drawn square of the ground, for `uSettled`, `uSettledTown`, and `uSettledNear`. */
export interface Square {
  texture: Texture;
  town: Vector4;
  near: Vector4;
}

export class GroundMap {
  /** What the shaders read. The town that is shown puts them into the shared ones. */
  readonly uniforms: {
    uSettled: WebGLRenderTarget['texture'];
    uSettledTown: Vector4;
    uSettledNear: Vector4;
    uTread: Vector4;
  };
  private readonly renderer: WebGLRenderer;
  private readonly target: WebGLRenderTarget;
  private readonly scene = new Scene();
  private readonly heaped: Mesh;
  private readonly laid: Mesh;
  /** What lies around the stones that only the eye's surroundings have. */
  private readonly strewn: Mesh;
  private readonly thawed: Mesh;
  private readonly pads: Mesh;
  /** Open ground that has worn down, and the ground below houses and ways, which has not. */
  private readonly worn: Mesh;
  private readonly spared: readonly Mesh[];
  /** What each foot of a thing does to the ground: drifts, a wall of what gave way, and steps. */
  private readonly feet: readonly Mesh[];
  private readonly bowls: readonly Mesh[];
  private readonly sills: readonly Mesh[];
  private readonly indoors: Mesh;
  private readonly contacts = new ContactImages();
  private readonly contactImages: IUniform<ContactImages['texture']> = {
    value: this.contacts.texture,
  };
  private readonly press: IUniform<Vector3> = { value: new Vector3() };
  /** Each is drawn to clear drifts away, and to mark where people walk. */
  private readonly doors: readonly Mesh[];
  private readonly ways: readonly Mesh[];
  private readonly tile = new Vector4();
  private readonly wear: IUniform<number> = { value: 0 };
  private readonly rain: IUniform<number> = { value: 0 };
  private readonly bank: IUniform<Vector3> = { value: new Vector3() };
  private standing: Settling = NOTHING;
  private treaded: readonly Stretch[] = [];
  private warm: readonly Ring[] = [];
  /** The rows of each group of layers, by its first layer. */
  private readonly rows = new Map<Mesh, readonly (readonly number[])[]>();
  private readonly squares: (Square & {
    target: WebGLRenderTarget;
    right: 0 | 1;
    drawn: number;
  })[] = [];
  /** The last changes, the newest one last. */
  private changes: { version: number; areas: readonly Area[] }[] = [
    { version: 1, areas: [EVERYWHERE] },
  ];
  /** The version that each half shows, or null if it has to be drawn as a whole. */
  private townShows: number | null = null;
  private nearShows: number | null = null;

  constructor(renderer: WebGLRenderer, shared: Record<string, IUniform>, size: number) {
    this.renderer = renderer;
    this.target = imageOf(size);
    this.uniforms = {
      uSettled: this.target.texture,
      uSettledTown: new Vector4(0, 0, 1, 0),
      uSettledNear: new Vector4(0, 0, 1, 0),
      uTread: new Vector4(),
    };
    const uniforms = {
      uNoise: shared.uNoise!,
      uWind: shared.uWind!,
      uTile: { value: this.tile },
      uRain: this.rain,
      uBank: this.bank,
      uTread: { value: this.uniforms.uTread },
      uPress: this.press,
      uContact: this.contactImages,
      uWear: this.wear,
    };
    const layer = (
      order: number,
      defines: Record<string, number>,
      blend: 'adds' | 'clears' | 'joins' | 'limits',
    ): Mesh => {
      const shape = new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: SETTLING_VERTEX,
        fragmentShader: SETTLING_FRAGMENT,
        uniforms,
        defines: {
          ...{ ...defines, TILE: size },
          ...(blend === 'clears' && { CLEARS: 1 }),
          ...(blend === 'limits' && { LIMITS: 1 }),
        },
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: CustomBlending,
        // Drifts add up. Where two ways meet, the ground is not pressed twice.
        blendEquation:
          blend === 'joins' ? MaxEquation : blend === 'limits' ? MinEquation : AddEquation,
        blendSrc: blend === 'clears' ? ZeroFactor : OneFactor,
        blendDst: blend === 'clears' ? SrcColorFactor : OneFactor,
        blendSrcAlpha: blend === 'clears' ? ZeroFactor : OneFactor,
        blendDstAlpha: OneFactor,
      });
      const mesh = new Mesh(rectangles([]), shape);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.scene.add(mesh);
      return mesh;
    };
    this.worn = layer(-2, { WEAR: 1 }, 'adds');
    fill([this.worn], [Array.from({ length: 12 }, () => 0)]);
    this.spared = [layer(-1, { SPARED: 1 }, 'clears'), layer(-1, { SPARED: 1, WAYS: 1 }, 'clears')];
    // People heap soil against a wall but not before its door. Only then the wind comes.
    this.heaped = layer(0, { HEAPED: 1 }, 'adds');
    const gaps = layer(1, { SWEPT: 1, EVER: 1 }, 'clears');
    this.laid = layer(2, {}, 'adds');
    this.strewn = layer(2, {}, 'adds');
    this.thawed = layer(2, { THAWED: 1 }, 'adds');
    const both = (defines: Record<string, number>): Mesh[] => [
      layer(3, defines, 'clears'),
      layer(5, defines, 'joins'),
    ];
    this.doors = [gaps, ...both({ SWEPT: 1 })];
    this.ways = both({ WAYS: 1 });
    // The level of a pad stays, also where people walk on it.
    this.pads = layer(4, { PAD: 1 }, 'adds');
    // Nobody clears away the ground that a foot has pushed up, or it would stand on a table again.
    this.feet = [
      layer(2, { CONTACT: 1 }, 'adds'),
      layer(3.1, { CONTACT: 1, CLOSE: 1 }, 'adds'),
      layer(4, { CONTACT: 1, PRESSED: 1 }, 'adds'),
      layer(5, { CONTACT: 1, VISITED: 1 }, 'joins'),
      layer(5.1, { CONTACT: 1, CLOSE: 1 }, 'clears'),
    ];
    // Feet clear and tread the ground before a step, whatever lies along the wall beside it.
    this.bowls = [
      layer(3.2, { BOWL: 1 }, 'clears'),
      layer(4, { BOWL: 1 }, 'adds'),
      layer(5.2, { BOWL: 1, WORN: 1 }, 'joins'),
    ];
    // Last of all, so that nothing lies over a sill or a floor that comes after them.
    this.sills = [layer(4, { SILL: 1 }, 'adds'), layer(9, { SILL: 1 }, 'limits')];
    this.indoors = layer(9, { CONTACT: 1, INDOORS: 1 }, 'limits');
  }

  /** Everything that draws the map, for whoever draws with it ahead of time. */
  get layers(): readonly Mesh[] {
    return this.scene.children as Mesh[];
  }

  /** All programs that draw the map. */
  get programs(): RawShaderMaterial[] {
    return this.scene.children.map((one) => (one as Mesh).material as RawShaderMaterial);
  }

  /** Pieces of all ways on which people go, for whoever draws their prints. */
  get stretches(): readonly Stretch[] {
    return this.treaded;
  }

  /** Where people step out of a door, for the same. */
  get doorsteps(): readonly Doorstep[] {
    return this.standing.doorsteps;
  }

  /** How much is left of the last prints before each thing, from 0 to 1. */
  get fresh(): readonly number[] {
    return this.standing.fresh;
  }

  /**
   * Takes what stands in the town. `tread` holds what `treadOf` says of its ground, for the shaders,
   * and `treading` all of it.
   */
  set(
    settling: Settling,
    rain: number,
    tread: Vector4,
    { height, reach, snow }: Bank,
    { sink, pressing, bowl }: Treading,
  ): void {
    const { pads, obstacles, doorsteps, touching, sills, traces, kinds, worn, spared } = settling;
    const before = [this.press.value, this.uniforms.uTread, this.bank.value].map((one) =>
      one.toArray(),
    );
    this.press.value.set(sink, pressing, bowl);
    this.standing = settling;
    this.uniforms.uTread.copy(tread);
    this.bank.value.set(height, reach, snow);
    const now = [this.press.value, this.uniforms.uTread, this.bank.value].map((one) =>
      one.toArray(),
    );
    if (this.wear.value !== worn || this.rain.value !== rain || !isSame(before.flat(), now.flat()))
      this.change([EVERYWHERE]);
    this.rain.value = rain;
    this.wear.value = worn;
    this.worn.visible = worn > 0;
    for (const layer of this.spared) layer.visible = worn > 0;
    this.lay(
      [this.pads],
      (row) => widthOf(row) + 12,
      pads.map((p) => [
        ...[p.x, p.z, Math.sin(p.heading), Math.cos(p.heading)],
        ...[p.halfWidth, p.halfDepth, 0, Math.abs(p.x * 0.37 + p.z * 0.61) % 1],
        ...[p.slope[0], p.slope[1], p.sunk, p.isCleared ? 1 : 0],
      ]),
    );
    this.lay(
      [this.spared[0]!],
      (row) => widthOf(row) + 18,
      spared.map((p) => [
        ...[p.x, p.z, Math.sin(p.heading), Math.cos(p.heading)],
        ...[p.halfWidth, p.halfDepth, 0, 0.37],
        ...[0, 0, 0, 0],
      ]),
    );
    this.lay([this.laid], driftOf, [
      ...obstacles.map(rowOf),
      ...traces.map((t) => [
        ...[t.x, t.z, Math.sin(t.heading), Math.cos(t.heading)],
        ...[t.halfWidth, t.halfDepth, t.depth, t.chance],
        ...[t.left, t.soot ?? 0, TRACE_CODES[t.kind], 0],
      ]),
    ]);
    this.lay(
      [this.heaped],
      driftOf,
      obstacles.filter(({ banked, isStone }) => banked > 0 && !isStone).map(rowOf),
    );
    this.lay(
      this.doors,
      roundOf,
      doorsteps.map((d) => [
        ...[d.x, d.z, Math.sin(d.heading), Math.cos(d.heading)],
        ...[d.radius, d.radius, 1, Math.abs(d.x * 0.37 + d.z * 0.61) % 1],
        ...[d.used, d.worn, 0, 0],
      ]),
    );
    const steps = doorsteps.filter(({ worn, isStep }) => isStep && worn > 0.02);
    this.lay(
      this.bowls,
      () => 5,
      steps.map((d) => [
        ...[d.x, d.z, Math.sin(d.heading), Math.cos(d.heading)],
        ...[0.95, 0, 0, Math.abs(d.x * 0.37 + d.z * 0.61) % 1],
        ...[d.used, d.worn, 0, 0],
      ]),
    );
    const images = this.contacts.numbers(
      touching.map(({ contact }) => contact),
      // Shapes that the page builds itself, such as scaffolds, come and go beside them.
      kinds + 8,
    );
    this.contactImages.value = this.contacts.texture;
    this.lay(
      this.sills,
      (row) => widthOf(row) + 5,
      sills.map(({ x, z, heading, halfWidth, halfDepth, most, slope, heap }) => [
        ...[x, z, Math.sin(heading), Math.cos(heading)],
        ...[halfWidth, halfDepth, most, Math.abs(x * 0.37 + z * 0.61) % 1],
        ...[...slope, heap, 0],
      ]),
    );
    this.lay(
      [this.indoors],
      imageWidthOf,
      touching.flatMap(({ x, z, heading, scale, contact, indoors }, i) =>
        indoors
          ? [
              [
                ...[x, z, heading, indoors.most],
                ...[...contact.half, images[i]!, scale],
                ...[...contact.middle, ...indoors.slope],
              ],
            ]
          : [],
      ),
    );
    this.lay(
      this.feet,
      imageWidthOf,
      touching.map(({ x, z, heading, scale, contact, grown, visited }, i) => [
        ...[x, z, Math.sin(heading), Math.cos(heading)],
        ...[...contact.half, images[i]!, scale],
        ...[...contact.middle, grown, visited],
      ]),
    );
    this.measure();
  }

  /** Takes the stones around the eye. */
  setStones(stones: readonly Obstacle[]): void {
    fill([this.strewn], stones.map(rowOf));
    this.nearShows = null;
  }

  /** Takes the ways on which people go. */
  setWays(stretches: readonly Stretch[]): void {
    this.treaded = stretches;
    this.lay(
      [...this.ways, this.spared[1]!],
      null,
      stretches.map(({ from, to, half, load, loads, meets }) => [
        ...[from[0], from[1], to[0], to[1]],
        ...[half, load, loads, 0.37],
        ...[...meets, 0, 0],
      ]),
    );
    this.measure();
  }

  /** Clears the frost around whatever is warm. */
  setWarmth(rings: readonly Ring[]): void {
    const same = ({ x, z, radius }: Ring, i: number): boolean => {
      const old = this.warm[i];
      return old?.x === x && old.z === z && old.radius === radius;
    };
    if (rings.length === this.warm.length && rings.every(same)) return;
    this.warm = rings;
    this.lay(
      [this.thawed],
      roundOf,
      rings.map(({ x, z, radius }) => [
        ...[x, z, 0, 1],
        ...[radius, radius, 0, 0],
        ...[0, 0, 0, 0],
      ]),
    );
    this.measure();
  }

  /**
   * Gives layers new rectangles, unless they have the same ones already. `reach` says how far from
   * its place a row changes the ground, or null for rows that go from one place to another.
   */
  private lay(
    layers: readonly Mesh[],
    reach: ((row: readonly number[]) => number) | null,
    rows: readonly (readonly number[])[],
  ): void {
    const areas = changedBetween(this.rows.get(layers[0]!) ?? [], rows, reach);
    if (areas.length === 0) return;
    this.rows.set(layers[0]!, rows);
    fill(layers, rows);
    this.change(areas);
  }

  private change(areas: readonly Area[]): void {
    this.changes.push({ version: this.version + 1, areas });
    if (this.changes.length > KNOWN_CHANGES) this.changes.shift();
  }

  /** Grows with every change of the map. The stones around the eye do not count. */
  get version(): number {
    return this.changes.at(-1)!.version;
  }

  /** All places where the map has changed since it had a version. */
  changedSince(version: number): readonly Area[] {
    if (version < this.changes[0]!.version - 1) return [EVERYWHERE];
    return this.changes.filter((change) => change.version > version).flatMap(({ areas }) => areas);
  }

  /** Makes the map of the town as wide as it has to be. */
  private measure(): void {
    let half = 0;
    const reach = (x: number, z: number, beyond: number): void => {
      half = Math.max(half, Math.abs(x) + beyond, Math.abs(z) + beyond);
    };
    for (const { x, z, isStone } of this.standing.obstacles) if (!isStone) reach(x, z, 30);
    for (const { from } of this.treaded) reach(...from, 20);
    for (const { x, z, radius } of this.warm) reach(x, z, radius * WARM_REACH);
    const isEmpty = half === 0 && this.standing.obstacles.length === 0;
    // The map fades out before its edge.
    const wide = Math.min(Math.max(half * 1.2, 60), TOWN_HALF);
    const { uSettledTown: town } = this.uniforms;
    if (town.z === wide && town.w === (isEmpty ? 0 : 1)) return;
    town.set(0, 0, wide, isEmpty ? 0 : 1);
    this.townShows = this.nearShows = null;
  }

  /** The next frame draws the map anew. */
  forget(): void {
    this.change([EVERYWHERE]);
  }

  /** Whether the last frame still showed an older map, because images or programs are on their way. */
  isBehind = false;
  /** Whether something can be drawn with a material without waiting for the card. */
  canDraw: (material: RawShaderMaterial) => boolean = () => true;

  /**
   * Brings the map up to date for an eye that needs a part of the ground in more detail. Returns
   * where it has changed. Many new images take some frames, unless all have to be there `atOnce`,
   * and until then the last map stays.
   */
  prepare({ x, z, half }: Pick<NearPatch, 'x' | 'z' | 'half'>, atOnce = true): readonly Area[] {
    const { uSettledNear: near, uSettledTown: town } = this.uniforms;
    this.isBehind =
      !this.contacts.send(this.renderer, atOnce) ||
      !this.programs.every((one) => this.canDraw(one));
    if (this.isBehind) return [];
    const isUseful = town.w > 0 && half < WIDEST_NEAR * town.z;
    if (!isUseful) near.w = 0;
    else {
      if (near.w === 0 || near.x !== x || near.y !== z || near.z !== half) this.nearShows = null;
      near.set(x, z, half, 1);
    }
    const changed = this.townShows === null ? [EVERYWHERE] : this.changedSince(this.townShows);
    if (town.w > 0) this.renew(town, 0, false, changed);
    this.townShows = this.version;
    if (isUseful) {
      const beside = this.nearShows === null ? [EVERYWHERE] : this.changedSince(this.nearShows);
      this.renew(near, 1, true, beside);
      this.nearShows = this.version;
    }
    return changed;
  }

  /** Draws the part of a tile in which all of these areas lie. */
  private renew(tile: Vector4, right: 0 | 1, withStones: boolean, areas: readonly Area[]): void {
    const { x, y: z, z: half } = tile;
    const near = areas.filter((area) => touches(area, x, z, half));
    if (near.length === 0) return;
    const size = this.target.height;
    const texel = (2 * half) / size;
    /** The texel at a place, with some more around it, because the light reads their neighbors. */
    const from = (least: number, middle: number): number =>
      clamp(Math.floor((least - middle + half) / texel) - 2, 0, size);
    const to = (most: number, middle: number): number =>
      clamp(Math.ceil((most - middle + half) / texel) + 2, 0, size);
    const left = from(Math.min(...near.map(([minX]) => minX)), x);
    const low = from(Math.min(...near.map(([, minZ]) => minZ)), z);
    const wide = to(Math.max(...near.map(([, , maxX]) => maxX)), x) - left;
    const high = to(Math.max(...near.map(([, , , maxZ]) => maxZ)), z) - low;
    this.drawTile(this.target, tile, right, withStones, [left, low, wide, high]);
  }

  /**
   * The same map for any other square, with half as many texels along each side and without what the
   * stones around the eye do. The last ones are kept until something in them changes, so the values
   * are good until the next few calls.
   */
  squareAround(x: number, z: number, half: number): Square {
    const { squares, uniforms, target } = this;
    const at = squares.findIndex(({ town, near }) => {
      const { x: ownX, y: ownZ, z: own } = town.w > 0 ? town : near;
      return ownX === x && ownZ === z && own === half;
    });
    let square = squares[at];
    if (square) squares.splice(at, 1);
    else if (squares.length < SQUARES) {
      const last = squares.at(-1);
      // Two squares lie side by side in one image, like the two halves above.
      const right = squares.length % 2 === 0 ? 0 : 1;
      const own = right === 1 && last ? last.target : imageOf(target.height / 2);
      square = {
        ...{ target: own, texture: own.texture, right, drawn: 0 },
        ...{ town: new Vector4(0, 0, 1, 0), near: new Vector4(0, 0, 1, 0) },
      };
    } else square = squares.shift()!;
    squares.push(square);
    const tile = square.right === 1 ? square.near : square.town;
    const isKept = tile.x === x && tile.y === z && tile.z === half;
    tile.set(x, z, half, uniforms.uSettledTown.w);
    const isTouched = this.changedSince(square.drawn).some((area) => touches(area, x, z, half));
    if (tile.w > 0 && (!isKept || isTouched)) {
      this.contacts.send(this.renderer, true);
      this.drawTile(square.target, tile, square.right, false);
    }
    square.drawn = this.version;
    return square;
  }

  private drawTile(
    target: WebGLRenderTarget,
    { x, y, z }: Vector4,
    right: 0 | 1,
    withStones: boolean,
    [left, low, wide, high]: Part = [0, 0, target.width / 2, target.height],
  ): void {
    const { renderer, tile } = this;
    tile.set(x, y, z, right);
    this.strewn.visible = withStones;
    target.scissorTest = true;
    target.scissor.set((right * target.width) / 2 + left, low, wide, high);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    renderer.render(this.scene, FLAT);
  }
}

/** Where the finer map and the finer mesh lie: their middle, and half the width of the map, in meters. */
export interface NearPatch {
  x: number;
  z: number;
  half: number;
  /**
   * How much of the forms the finer mesh shows, from 0 to 1. From high above, its triangles would be
   * a few pixels wide, and a card shades every pixel at an edge twice. The light still knows them.
   */
  relief: number;
}

/**
 * The ground that an eye needs in more detail: around the place that it looks at, and as wide as the
 * picture is there. So a texel stays about as large as a pixel, from the door as well as from high
 * above. `ground` is the height of the ground below the eye, and the field of view is in degrees.
 */
export function nearPatch(
  eye: { position: Vector3; target: Vector3; fieldOfView: number },
  ground: number,
): NearPatch {
  const to = new Vector3().subVectors(eye.target, eye.position);
  const height = Math.max(eye.position.y - ground, 1);
  const ahead = lookedAt(eye.position, eye.target, height);
  // Toward the horizon, a pixel holds far more than a texel, and closer ground fills the picture.
  const far = Math.min(ahead, Math.max(0.5 * NEAR_HALF, 2.5 * height));
  const wide = WINDOW * Math.tan((eye.fieldOfView * Math.PI) / 360) * Math.hypot(far, height);
  // Few sizes, or a slow flight upward would draw it anew in every frame.
  const half = NEAR_HALF * 2 ** (Math.max(Math.round(2 * Math.log2(wide / NEAR_HALF)), 0) / 2);
  // It follows in steps that are whole numbers of texels and of the steps of every fine mesh.
  const step = half / 8;
  const on = (value: number): number => Math.round(value / step) * step;
  const share = far / (Math.hypot(to.x, to.z) || 1);
  return {
    x: on(eye.position.x + to.x * share),
    z: on(eye.position.z + to.z * share),
    half,
    // It has faded out before the mesh would have to grow a second time.
    relief: 1 - smoothstep(1, 1.4, wide / NEAR_HALF),
  };
}

/** How far away the middle of the picture meets level ground, along it and in meters. */
export function lookedAt(eye: Vector3, target: Vector3, height: number): number {
  const down = eye.y - target.y;
  return down > 0 ? (height * Math.hypot(target.x - eye.x, target.z - eye.z)) / down : Infinity;
}

const imageOf = (size: number): WebGLRenderTarget =>
  new WebGLRenderTarget(size * 2, size, {
    type: HalfFloatType,
    format: RGBAFormat,
    depthBuffer: false,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
  });

const isSame = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((value, i) => value === b[i]);

/**
 * Where the ground changes if a layer gets other rows. `reach` is that of `lay`. A street that bends
 * must not count for the whole town, so each row that is new or gone has an area of its own.
 */
export function changedBetween(
  before: readonly (readonly number[])[],
  after: readonly (readonly number[])[],
  reach: ((row: readonly number[]) => number) | null,
): Area[] {
  const areaOf = (row: readonly number[]): Area => {
    const [x, z] = [row[0]!, row[1]!];
    // A way holds its other end next, and half its width after that.
    const [toX, toZ] = reach ? [x, z] : [row[2]!, row[3]!];
    const far = reach ? reach(row) : 6 * row[4]! + 8;
    return [
      ...([Math.min(x, toX) - far, Math.min(z, toZ) - far] as const),
      ...([Math.max(x, toX) + far, Math.max(z, toZ) + far] as const),
    ];
  };
  // Most lists only grow or lose some rows, so what comes before and after those is the same.
  const least = Math.min(before.length, after.length);
  let first = 0;
  while (first < least && isSame(before[first]!, after[first]!)) first += 1;
  let last = 0;
  while (last < least - first && isSame(before.at(-1 - last)!, after.at(-1 - last)!)) last += 1;
  // In which order rows are drawn makes no difference. So one that has only moved in the list is
  // found again here, and has not changed.
  /** By their place from west to east, which few rows share. */
  const gone = new Map<number, (readonly number[])[]>();
  for (const row of before.slice(first, before.length - last)) {
    const beside = gone.get(row[0]!);
    if (beside) beside.push(row);
    else gone.set(row[0]!, [row]);
  }
  const come = after.slice(first, after.length - last).filter((row) => {
    const beside = gone.get(row[0]!) ?? [];
    const at = beside.findIndex((old) => isSame(old, row));
    if (at >= 0) beside.splice(at, 1);
    return at < 0;
  });
  return [...gone.values()].flat().concat(come).map(areaOf);
}

// How far from its place a row changes the ground, never less than `SETTLING_VERTEX` has it.
const widthOf = (row: readonly number[]): number => Math.hypot(row[4]!, row[5]!);
const roundOf = (row: readonly number[]): number => 2 * (row[4]! + 2);
const imageWidthOf = (row: readonly number[]): number =>
  (widthOf(row) + Math.hypot(row[8]!, row[9]!)) * row[7]!;
const driftOf = (row: readonly number[]): number => {
  const [wide, height] = [widthOf(row), row[6]!];
  return 15 + 9 * wide + 3 * height + 6.4 * Math.cbrt(4 * wide * wide * height);
};

const rowOf = (o: Obstacle): number[] => [
  ...[o.x, o.z, Math.sin(o.heading), Math.cos(o.heading)],
  ...[o.halfWidth, o.halfDepth, o.height, o.chance],
  ...[o.grown, o.buried, o.isStone ? 1 : 0.4 * o.round, o.banked],
];

/** Gives layers new rectangles. */
function fill(layers: readonly Mesh[], rows: readonly (readonly number[])[]): void {
  const geometry = rectangles(rows);
  for (const layer of layers) {
    layer.geometry.dispose();
    layer.geometry = geometry;
  }
}

/** One rectangle for each row of twelve numbers. */
function rectangles(rows: readonly (readonly number[])[]): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  const corners = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]);
  geometry.setAttribute('corner', new BufferAttribute(corners, 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const count = Math.max(rows.length, 1);
  for (const [i, name] of ['spot', 'size', 'life'].entries()) {
    const values = new Float32Array(count * 4);
    rows.forEach((row, k) => values.set(row.slice(i * 4, i * 4 + 4), k * 4));
    geometry.setAttribute(name, new InstancedBufferAttribute(values, 4));
  }
  geometry.instanceCount = rows.length;
  return geometry;
}
