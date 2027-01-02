/**
 * Draws the skin of the ground near the eye into three maps, each five times as wide as the one
 * before, and presses the prints of the people who live there into it. A second image for each map
 * keeps what the color of the same ground needs, because that is too dear for every pixel.
 *
 * What the ground feels like decides what wind and boots leave behind, and for how long. The maps
 * are drawn again only when the eye has gone some way or the settlement has changed.
 */

import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  GLSL3,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MinEquation,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  RGBAFormat,
  RawShaderMaterial,
  Scene,
  Vector3,
  Vector4,
  WebGLArrayRenderTarget,
  ZeroFactor,
  type IUniform,
  type WebGLRenderer,
} from 'three';
import { clamp, smoothstep } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';
import { tinyLike, tinySquares } from './first-draws.ts';
import { lookedAt } from './ground-map.ts';
import { comesTo, Tracks, walksOf, type InUse, type Square, type Walk } from './prints.ts';
import type { Placement } from './settlement.ts';
import {
  CONTACT_FRAGMENT,
  CONTACT_VERTEX,
  FLOOR_FRAGMENT,
  FLOOR_VERTEX,
  PRINT_FRAGMENT,
  PRINT_VERTEX,
  SHADES_FRAGMENT,
} from './shaders/floor.ts';
import type { Way } from './ways.ts';
import { atOnce, type Job, type Work } from './work.ts';

/** Half the width of each map, in meters. */
const HALVES = [12, 62, 325] as const;
/** Prints are too small for the widest map. */
const PRINTED = 2;
/** A map follows once the eye has gone so far, as a share of half its width, */
const FOLLOWS = 0.22;
/** and prints are looked for so far beyond its edges, so that they are there when it does. */
const AHEAD = 1.3;
/** Coarser texels than this do not show prints, in meters. */
export const SKETCHED_PRINTS = 0.05;
/** Stones are wider than prints, and still dark at their foot from a hill. */
const SKETCHED_STONES = 0.17;
/** A print is lost in texels wider than this, in meters. */
const PRINT_TEXEL = 0.12;
/** From more than so many texels of a map above the ground, nobody sees them any more. */
const SHARP_FROM = 3800;
/**
 * Between these heights the skin of the ground gives way to its mean, in meters. Above them nobody
 * sees it, and the maps are still those of a place that the eye has left.
 */
const SEEN_FROM = [420, 260] as const;
/** Pictures for which the maps stay on the graphics card although none of them reads them. */
const KEPT_FOR = 120;
const FLAT = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** Writes the footing of a world into the uniforms of `FEEL` in the shaders. */
export function feelUniforms(footing: Footing, bar: number): [Vector4, Vector4, Vector4] {
  // A print that is gone tomorrow and one that lasts for ages are both common, so days count as powers.
  const lasts = clamp((Math.log10(footing.printDays) + 1) / 5, 0, 1);
  return [
    new Vector4(footing.loose, footing.frozen, footing.wet, footing.snow),
    new Vector4(footing.crusted, footing.sinkMillimeters / 1000, footing.holdsEdges, lasts),
    new Vector4(
      footing.windReach,
      footing.rippleMeters,
      footing.grainMillimeters / 1000,
      bar > 1e-4 ? 1 : 0,
    ),
  ];
}

/** From high above, a pixel is wider, and the maps grow with it. */
const widerFrom = (height: number): number => 2 ** Math.max(Math.round(Math.log2(height / 16)), 0);

/** One square for each thing that is drawn into a map. */
function squares(): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute(
    'corner',
    new BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

/** The prints in some tile, as they were when somebody last asked. */
class Printed {
  readonly tile = new Vector3();
  revision = -1;
  squares: readonly Square[] = [];
  /** Looks for those that are not there yet. */
  search: Job<void> | null = null;
  /** Whether it has found all that somebody wanted to draw. */
  isFound = false;
}

/** One number for a place, because thousands of stones would make thousands of names with every step. */
const spotOf = (x: number, z: number): number => x * 2 ** 20 + z;

export class Floor {
  /**
   * Three maps of height and three for the color, all in one image, because graphics cards read few
   * images at once.
   */
  readonly target: WebGLArrayRenderTarget;
  /** Middle and half the width of each map, for the shaders. */
  readonly tiles = HALVES.map(() => new Vector3());
  /** How much of the maps an eye as high as the last one still sees, from 0 to 1. */
  left = 0;
  private readonly size: number;
  private readonly scene = new Scene();
  private readonly shadesScene = new Scene();
  private readonly printScene = new Scene();
  private readonly contactScene = new Scene();
  private readonly material: RawShaderMaterial;
  private readonly printMaterial: RawShaderMaterial;
  private readonly contacts: Mesh<InstancedBufferGeometry>;
  /** All programs that draw the maps. */
  readonly programs: readonly RawShaderMaterial[];
  private readonly own: Record<string, IUniform> = {
    uTile: { value: new Vector3() },
    uTexel: { value: 1 },
    uUnprinted: { value: 0 },
  };
  private stale = true;
  /** Pictures in a row that have not read the maps. */
  private unread = 0;
  /** Every print that somebody has looked for. */
  private readonly tracks = new Tracks();
  /** Squares that `sketch` has drawn without prints, by their middle, and those whose prints are there now. */
  private readonly unprinted = new Map<string, Vector3>();
  private readonly newlyPrinted = new Set<string>();
  private searchesBelow = false;
  /** What `tracks` said about the prints in each map. */
  private readonly printed: Printed[] = Array.from({ length: PRINTED }, () => new Printed());
  /** The prints of each square, as the graphics card has them. */
  private readonly meshes = new Map<Square, Mesh>();
  private readonly dropped = new Set<Square>();
  /**
   * Looks for prints between two pictures. Without it, every picture has all of them, and waits. Then
   * `onChange` tells when more of them can be drawn.
   */
  work: Work | null = null;
  onChange: () => void = () => {};
  /** What has changed since pages last asked. Null stands for everything. */
  private changedWalks: Walk[] | null = [];
  private stones = new Set<number>();
  private newStones: Vector3[] = [];

  constructor(shared: Record<string, IUniform>, size: number) {
    this.size = size;
    this.target = new WebGLArrayRenderTarget(size, size, 2 * HALVES.length, {
      type: HalfFloatType,
      format: RGBAFormat,
      depthBuffer: false,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: true,
      anisotropy: 8,
    });
    this.target.texture.name = 'ground';
    const uniforms = { ...shared, ...this.own };
    this.material = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: FLOOR_VERTEX,
      fragmentShader: FLOOR_FRAGMENT,
      uniforms,
      depthTest: false,
      depthWrite: false,
    });
    this.printMaterial = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: PRINT_VERTEX,
      fragmentShader: PRINT_FRAGMENT,
      uniforms,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      // The last channel holds stones, and a boot pushes them out of the way.
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
    });
    const contactMaterial = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: CONTACT_VERTEX,
      fragmentShader: CONTACT_FRAGMENT,
      uniforms,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: CustomBlending,
      blendSrc: ZeroFactor,
      blendDst: OneFactor,
      blendEquation: AddEquation,
      blendEquationAlpha: MinEquation,
    });
    this.contacts = new Mesh(squares(), contactMaterial);
    this.contacts.frustumCulled = false;
    this.contacts.visible = false;
    this.contactScene.add(this.contacts);
    const triangle = new BufferGeometry();
    triangle.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
    );
    const shades = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: FLOOR_VERTEX,
      fragmentShader: SHADES_FRAGMENT,
      uniforms,
      depthTest: false,
      depthWrite: false,
    });
    this.programs = [this.material, this.printMaterial, contactMaterial, shades];
    for (const [scene, material] of [
      [this.scene, this.material],
      [this.shadesScene, shades],
    ] as const) {
      const screen = new Mesh(triangle, material);
      screen.frustumCulled = false;
      scene.add(screen);
    }
  }

  /** How each of those programs is used, for its first draw. See `first-draws.ts`. */
  tinyUses(): { material: RawShaderMaterial; corners: BufferGeometry }[] {
    const [skin, prints, contacts, shades] = this.programs as RawShaderMaterial[];
    const screen = tinyLike((this.scene.children[0] as Mesh).geometry);
    return [
      { material: skin!, corners: screen },
      { material: shades!, corners: screen },
      { material: contacts!, corners: tinySquares({ stone: 3 }) },
      { material: prints!, corners: tinySquares({ spot: 4, press: 4 }) },
    ];
  }

  /** Something on the ground has changed. */
  forget(): void {
    this.stale = true;
  }

  /** Takes the ways on which people go and the homes that stand there. */
  setWalks(
    ways: readonly InUse<Way>[],
    homes: readonly InUse<Placement>[],
    footing: Footing,
  ): void {
    const changed = this.tracks.setWalks(walksOf(homes, ways, footing), footing);
    if (!changed) this.unprinted.clear();
    this.changedWalks = changed && this.changedWalks ? [...this.changedWalks, ...changed] : null;
  }

  /** Takes the stones near the eye that are bodies. The next map darkens the ground at their feet. */
  setStones(stones: readonly Pick<Placement, 'x' | 'z' | 'scale'>[]): void {
    const { geometry } = this.contacts;
    // Or the graphics card would keep the old ones.
    geometry.dispose();
    const rows = new Float32Array(3 * stones.length);
    // Where a stone has gone, nobody is near enough to see its shade.
    const before = this.stones;
    this.stones = new Set();
    stones.forEach(({ x, z, scale }, i) => {
      rows[3 * i] = x;
      rows[3 * i + 1] = z;
      rows[3 * i + 2] = scale;
      const spot = spotOf(x, z);
      this.stones.add(spot);
      if (!before.has(spot)) this.newStones.push(new Vector3(x, z, scale));
    });
    geometry.setAttribute('stone', new InstancedBufferAttribute(rows, 3));
    geometry.instanceCount = stones.length;
    this.contacts.visible = stones.length > 0;
  }

  /**
   * Finds out where people or stones have changed the skin since the last call. The answer tells it
   * for a square around a place, whose third number is half the width. Null if nothing has changed.
   */
  takeChanges(): ((place: Vector3) => boolean) | null {
    const { changedWalks: walks, newStones: stones } = this;
    const printed = new Set(this.newlyPrinted);
    this.changedWalks = [];
    this.newStones = [];
    this.newlyPrinted.clear();
    if (walks?.length === 0 && stones.length === 0 && printed.size === 0) return null;
    return (place) =>
      !walks ||
      (printed.size > 0 && printed.has(`${place.x} ${place.y}`)) ||
      walks.some((walk) => comesTo(walk, place)) ||
      stones.some(
        ({ x, y: z, z: radius }) =>
          Math.max(Math.abs(x - place.x), Math.abs(z - place.y)) < place.z + 2 * radius,
      );
  }

  /**
   * How far from the eye the widest map can show anything, in meters, for an eye so high above the
   * ground. It looks ahead, so it does not reach as far behind.
   */
  static reach(height: number): number {
    return HALVES.at(-1)! * widerFrom(height) * 1.55 + height * 2.6;
  }

  /**
   * Draws the maps that the eye has left behind, or all of them after a change. The eye looks at
   * `target`, and `ground` is the height of the ground below it. The maps are so many texels wide. With none,
   * because nothing in the picture reads them, there are none. Unread for a while, also by an eye high up, they
   * give their room back to the graphics card.
   */
  prepare(
    renderer: WebGLRenderer,
    eye: Vector3,
    target: Vector3,
    ground: number,
    size = this.size,
  ): void {
    const height = Math.max(eye.y - ground, 1);
    this.left = size > 0 ? smoothstep(...SEEN_FROM, height) : 0;
    if (this.left === 0) {
      // The shaders take a map without a width as none at all.
      if (size === 0) for (const tile of this.tiles) tile.z = 0;
      this.unread += 1;
      if (this.unread < KEPT_FOR) return;
      if (this.unread === KEPT_FOR) this.target.dispose();
      this.stale = true;
      return;
    }
    this.unread = 0;
    if (size !== this.target.width) {
      this.target.setSize(size, size, this.target.depth);
      this.stale = true;
    }
    const ahead = { x: target.x - eye.x, z: target.z - eye.z };
    const level = Math.hypot(ahead.x, ahead.z) || 1;
    const wider = widerFrom(height);
    const looked = lookedAt(eye, target, height);
    const due: { layer: number; texel: number }[] = [];
    HALVES.forEach((usual, layer) => {
      const half = usual * wider;
      const tile = this.tiles[layer]!;
      const texel = (2 * half) / size;
      // From high above, a pixel holds so many texels that the next map says the same.
      if (layer + 1 < HALVES.length && height > SHARP_FROM * texel) {
        tile.z = 0;
        return;
      }
      // The lower edge of a picture shows ground about three times as far away as the eye is high,
      // unless it looks down.
      const far = Math.min(
        Math.max(half * 0.55, Math.min(height * 3.2, looked)),
        half * 0.55 + height * 2.6,
      );
      const x = eye.x + (ahead.x / level) * far;
      const z = eye.z + (ahead.z / level) * far;
      const isLeft = tile.z !== half || Math.hypot(tile.x - x, tile.y - z) >= half * FOLLOWS;
      if (isLeft) tile.set(Math.round(x / texel) * texel, Math.round(z / texel) * texel, half);
      const hasPrints = layer < PRINTED && texel < PRINT_TEXEL && this.findPrints(layer, tile);
      if (this.stale || isLeft || hasPrints) due.push({ layer, texel });
    });
    due.forEach(({ layer, texel }, i) => this.draw(renderer, layer, texel, i === due.length - 1));
    this.stale = false;
  }

  private draw(renderer: WebGLRenderer, layer: number, texel: number, isLast: boolean): void {
    const tile = this.tiles[layer]!;
    (this.own.uTile!.value as Vector3).copy(tile);
    this.own.uTexel!.value = texel;
    this.own.uUnprinted!.value = layer < PRINTED && texel < PRINT_TEXEL ? 0 : 1;
    const hasPrints =
      layer < PRINTED && texel < PRINT_TEXEL && this.layPrints(this.printed[layer]!.squares);
    const steps = [this.scene];
    if (layer < PRINTED && this.contacts.visible) steps.push(this.contactScene);
    if (hasPrints) steps.push(this.printScene);
    const { texture } = this.target;
    texture.generateMipmaps = false;
    renderer.setRenderTarget(this.target, layer);
    for (const step of steps) renderer.render(step, FLAT);
    renderer.setRenderTarget(this.target, HALVES.length + layer);
    // Coarser copies are made of all maps at once, after the last step.
    texture.generateMipmaps = isLast;
    renderer.render(this.shadesScene, FLAT);
  }

  /**
   * Draws the skin of any square into a layer of another image: around `place`, whose third number
   * is half the width. What its color needs goes into the second half of the layers. With `isLast`,
   * coarser copies of all layers follow. Prints that nobody has looked for yet are missing, unless the
   * caller `isPatient`. Once they are found, `takeChanges` tells it.
   */
  sketch(
    renderer: WebGLRenderer,
    target: WebGLArrayRenderTarget,
    layer: number,
    place: Vector3,
    texel: number,
    isLast: boolean,
    isPatient: boolean,
  ): void {
    (this.own.uTile!.value as Vector3).copy(place);
    this.own.uTexel!.value = texel;
    this.own.uUnprinted!.value = texel <= SKETCHED_PRINTS ? 0 : 1;
    const steps = [this.scene];
    if (texel <= SKETCHED_STONES && this.contacts.visible) steps.push(this.contactScene);
    if (texel <= SKETCHED_PRINTS) {
      if (isPatient || !this.work) atOnce(this.tracks.find(place));
      else if (!this.tracks.isWhole(place)) this.searchBelow(this.work, place);
      if (this.layPrints(this.tracks.over(place))) steps.push(this.printScene);
    }
    target.texture.generateMipmaps = false;
    renderer.setRenderTarget(target, layer);
    for (const step of steps) renderer.render(step, FLAT);
    renderer.setRenderTarget(target, target.depth / 2 + layer);
    target.texture.generateMipmaps = isLast;
    renderer.render(this.shadesScene, FLAT);
  }

  /**
   * Has the prints of a map looked for that are not there yet. Returns whether there are others than
   * in the last picture.
   */
  private findPrints(layer: number, tile: Vector3): boolean {
    const { tracks, work } = this;
    const printed = this.printed[layer]!;
    const isKnown = printed.revision === tracks.revision && printed.tile.equals(tile);
    if (isKnown) return false;
    if (!work) atOnce(tracks.find(tile));
    else if (!printed.search) this.search(work, printed, tile);
    // Half of them would be another picture for a moment. Those of before stay until all are there.
    if (!printed.isFound && !tracks.isWhole(tile)) return false;
    printed.isFound = false;
    return this.take(printed, tile);
  }

  /** Looks for the prints of a map, and then for those that it will need next. */
  private search(work: Work, printed: Printed, tile: Vector3): void {
    const { tracks } = this;
    const wide = { x: tile.x, y: tile.y, z: AHEAD * tile.z };
    if (tracks.isWhole(wide)) return;
    const show = (): void => {
      // While years pass, others may have come meanwhile. They wait for the next search.
      printed.isFound = true;
      this.onChange();
    };
    function* both(): Generator<void, void> {
      yield* tracks.find({ x: tile.x, y: tile.y, z: tile.z });
      show();
      yield* tracks.find(wide);
    }
    printed.search = work.add({ name: 'footprints', rank: 'soon', does: both() });
    void printed.search.done.then(() => {
      printed.search = null;
      // The eye may have gone elsewhere meanwhile.
      this.onChange();
    });
  }

  /** Looks for the prints of a square that was drawn without them. */
  private searchBelow(work: Work, place: Vector3): void {
    const { tracks, unprinted, newlyPrinted } = this;
    unprinted.set(`${place.x} ${place.y}`, place.clone());
    if (this.searchesBelow) return;
    this.searchesBelow = true;
    const does = function* (this: Floor): Generator<void, void> {
      for (const [name, one] of unprinted) {
        yield* tracks.find({ x: one.x, y: one.y, z: one.z });
        unprinted.delete(name);
        newlyPrinted.add(name);
        this.onChange();
      }
    }.call(this);
    void work.add({ name: 'footprints below', rank: 'soon', does }).done.then(() => {
      this.searchesBelow = false;
    });
  }

  /** Whether other squares were found in a map since the last time that somebody asked. */
  private take(printed: Printed, tile: Vector3): boolean {
    printed.revision = this.tracks.revision;
    printed.tile.copy(tile);
    const before = printed.squares;
    printed.squares = this.tracks.over(tile);
    return (
      before.length !== printed.squares.length ||
      printed.squares.some((square, i) => square !== before[i])
    );
  }

  /** Puts the prints of some squares into the scene that is drawn over the ground. */
  private layPrints(squaresThere: readonly Square[]): boolean {
    for (const square of this.tracks.takeDropped()) this.dropped.add(square);
    for (const square of this.dropped) {
      // A map keeps the old ones until all of the new ones are there.
      if (this.printed.some((map) => map.squares.includes(square))) continue;
      this.meshes.get(square)?.geometry.dispose();
      this.meshes.delete(square);
      this.dropped.delete(square);
    }
    this.printScene.clear();
    for (const square of squaresThere) {
      let mesh = this.meshes.get(square);
      if (!mesh) this.meshes.set(square, (mesh = this.meshOf(square)));
      this.printScene.add(mesh);
    }
    return squaresThere.length > 0;
  }

  private meshOf({ spots, presses }: Square): Mesh {
    const geometry = squares();
    geometry.setAttribute('spot', new InstancedBufferAttribute(spots, 4));
    geometry.setAttribute('press', new InstancedBufferAttribute(presses, 4));
    geometry.instanceCount = spots.length / 4;
    const mesh = new Mesh(geometry, this.printMaterial);
    mesh.name = 'prints';
    mesh.frustumCulled = false;
    return mesh;
  }
}
