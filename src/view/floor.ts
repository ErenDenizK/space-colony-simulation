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
import { clamp } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';
import type { Touching } from './contact.ts';
import { LineImages } from './contact-line.ts';
import { lookedAt } from './ground-map.ts';
import {
  changedWalks,
  comesTo,
  printsOf,
  walksOf,
  type InUse,
  type KnownTracks,
  type Walk,
} from './prints.ts';
import type { Placement } from './settlement.ts';
import {
  CONTACT_FRAGMENT,
  CONTACT_VERTEX,
  FLOOR_FRAGMENT,
  FLOOR_VERTEX,
  LINE_FRAGMENT,
  LINE_VERTEX,
  PRINT_FRAGMENT,
  PRINT_VERTEX,
  SHADES_FRAGMENT,
} from './shaders/floor.ts';
import type { Way } from './ways.ts';

/** Half the width of each map, in meters. */
const HALVES = [12, 62, 325] as const;
/** Prints are too small for the widest map. */
const PRINTED = 2;
/** Coarser texels than this do not show prints, in meters. */
export const SKETCHED_PRINTS = 0.05;
/** Width of the squares that prints are looked for in, in meters, and how many of them are kept. */
const PRINT_SQUARE = 20.48;
const MOST_SQUARES = 160;
/** A print is lost in texels wider than this, in meters. */
const PRINT_TEXEL = 0.12;
/** From more than so many texels of a map above the ground, nobody sees them any more. */
const SHARP_FROM = 3800;
/** Above this height nobody sees the skin of the ground. */
const SEEN_FROM = 420;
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

export class Floor {
  /**
   * Three maps of height and three for the color, all in one image, because graphics cards read few
   * images at once.
   */
  readonly target: WebGLArrayRenderTarget;
  /** Middle and half the width of each map, for the shaders. */
  readonly tiles = HALVES.map(() => new Vector3());
  private readonly size: number;
  private readonly scene = new Scene();
  private readonly shadesScene = new Scene();
  private readonly printScene = new Scene();
  private readonly contactScene = new Scene();
  private readonly material: RawShaderMaterial;
  private readonly printMaterial: RawShaderMaterial;
  private readonly contacts: Mesh<InstancedBufferGeometry>;
  /** The dark lines at the feet of small things. See contact-line.ts. */
  private readonly lineScene = new Scene();
  private readonly lines: Mesh<InstancedBufferGeometry>;
  private readonly lineImages = new LineImages();
  private readonly lineTexture: IUniform<LineImages['texture']> = {
    value: this.lineImages.texture,
  };
  /** All programs that draw the maps. */
  readonly programs: readonly RawShaderMaterial[];
  private readonly own: Record<string, IUniform> = {
    uTile: { value: new Vector3() },
    uTexel: { value: 1 },
  };
  private walked: { walks: readonly Walk[]; footing: Footing } | null = null;
  private stale = true;
  /** The prints in each tile, and the tracks from which only those of new walks have to be redone. */
  private readonly prints = new Map<
    number,
    { tile: Vector3; mesh: Mesh | null; tracks: KnownTracks; isStale: boolean }
  >();
  /** The prints in the squares that pages of the land are part of. */
  private readonly squares = new Map<string, { tile: Vector3; mesh: Mesh | null }>();
  /** What has changed since pages last asked. Null stands for everything. */
  private changedWalks: Walk[] | null = [];
  private stones = new Set<string>();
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
    // Only the last channel changes, and there the darkest value counts.
    const darkens = {
      ...{ glslVersion: GLSL3, depthTest: false, depthWrite: false, transparent: true },
      ...{ blending: CustomBlending, blendSrc: ZeroFactor, blendDst: OneFactor },
      ...{ blendEquation: AddEquation, blendEquationAlpha: MinEquation },
    } as const;
    const contactMaterial = new RawShaderMaterial({
      ...darkens,
      vertexShader: CONTACT_VERTEX,
      fragmentShader: CONTACT_FRAGMENT,
      uniforms,
    });
    const lineMaterial = new RawShaderMaterial({
      ...darkens,
      vertexShader: LINE_VERTEX,
      fragmentShader: LINE_FRAGMENT,
      uniforms: { ...uniforms, uLines: this.lineTexture },
    });
    this.contacts = new Mesh(squares(), contactMaterial);
    this.lines = new Mesh(squares(), lineMaterial);
    for (const [mesh, scene] of [
      [this.contacts, this.contactScene],
      [this.lines, this.lineScene],
    ] as const) {
      mesh.frustumCulled = false;
      mesh.visible = false;
      scene.add(mesh);
    }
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
    this.programs = [this.material, this.printMaterial, contactMaterial, lineMaterial, shades];
    for (const [scene, material] of [
      [this.scene, this.material],
      [this.shadesScene, shades],
    ] as const) {
      const screen = new Mesh(triangle, material);
      screen.frustumCulled = false;
      scene.add(screen);
    }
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
    const walks = walksOf(homes, ways, footing);
    const before = this.walked;
    this.walked = { walks, footing };
    const changed = before?.footing === footing ? changedWalks(before.walks, walks) : null;
    this.changedWalks = changed && this.changedWalks ? [...this.changedWalks, ...changed] : null;
    // While years pass, most days bring nobody new near the eye.
    for (const known of this.prints.values()) {
      if (changed && !changed.some((walk) => comesTo(walk, known.tile))) continue;
      this.stale = true;
      known.isStale = true;
      if (!changed) known.tracks.clear();
    }
    for (const [name, { tile, mesh }] of this.squares) {
      if (changed && !changed.some((walk) => comesTo(walk, tile))) continue;
      mesh?.geometry.dispose();
      this.squares.delete(name);
    }
  }

  /** Takes the stones near the eye that are bodies. The next map darkens the ground at their feet. */
  setStones(stones: readonly Pick<Placement, 'x' | 'z' | 'scale'>[]): void {
    const { geometry } = this.contacts;
    // Or the graphics card would keep the old ones.
    geometry.dispose();
    geometry.setAttribute(
      'stone',
      new InstancedBufferAttribute(
        Float32Array.from(stones.flatMap(({ x, z, scale }) => [x, z, scale])),
        3,
      ),
    );
    geometry.instanceCount = stones.length;
    this.contacts.visible = stones.length > 0;
    // Where a stone has gone, nobody is near enough to see its shade.
    const before = this.stones;
    this.stones = new Set(stones.map(({ x, z }) => `${x} ${z}`));
    for (const { x, z, scale } of stones)
      if (!before.has(`${x} ${z}`)) this.newStones.push(new Vector3(x, z, scale));
  }

  /** Takes what touches the ground in the town. Each small thing gets a dark line at its foot. */
  setTouching(touching: readonly Touching[]): void {
    const lined = touching.flatMap(({ contact: { line }, ...thing }) =>
      line ? [{ ...thing, line }] : [],
    );
    const images = this.lineImages.numbers(lined.map(({ line }) => line));
    this.lineTexture.value = this.lineImages.texture;
    const { geometry } = this.lines;
    // Or the graphics card would keep the old ones.
    geometry.dispose();
    const fill = (name: string, rows: readonly number[][], size: number): void => {
      const values = new Float32Array(rows.flat());
      geometry.setAttribute(name, new InstancedBufferAttribute(values, size));
    };
    const spots = lined.map(({ x, z, heading }) => [x, z, Math.sin(heading), Math.cos(heading)]);
    fill('spot', spots, 4);
    const areas = lined.map(({ line, scale }) =>
      [...line.middle, ...line.half].map((side) => side * scale),
    );
    fill('area', areas, 4);
    const lies = lined.map(({ slope, scale }, i) => [...slope, images[i]!, scale]);
    fill('lies', lies, 4);
    geometry.instanceCount = lined.length;
    this.lines.visible = lined.length > 0;
  }

  /**
   * Finds out where people or stones have changed the skin since the last call. The answer tells it
   * for a square around a place, whose third number is half the width. Null if nothing has changed.
   */
  takeChanges(): ((place: Vector3) => boolean) | null {
    const { changedWalks: walks, newStones: stones } = this;
    this.changedWalks = [];
    this.newStones = [];
    if (walks?.length === 0 && stones.length === 0) return null;
    return (place) =>
      !walks ||
      walks.some((walk) => comesTo(walk, place)) ||
      stones.some(
        ({ x, y: z, z: radius }) =>
          Math.max(Math.abs(x - place.x), Math.abs(z - place.y)) < place.z + 2 * radius,
      );
  }

  /**
   * Draws the maps that the eye has left behind, or all of them after a change. The eye looks at
   * `target`, and `ground` is the height of the ground below it.
   */
  prepare(renderer: WebGLRenderer, eye: Vector3, target: Vector3, ground: number): void {
    const height = Math.max(eye.y - ground, 1);
    if (height > SEEN_FROM) return;
    const ahead = { x: target.x - eye.x, z: target.z - eye.z };
    const level = Math.hypot(ahead.x, ahead.z) || 1;
    // From high above, a pixel is wider, and the maps grow with it.
    const wider = 2 ** Math.max(Math.round(Math.log2(height / 16)), 0);
    const looked = lookedAt(eye, target, height);
    const due: { layer: number; texel: number }[] = [];
    HALVES.forEach((usual, layer) => {
      const half = usual * wider;
      const tile = this.tiles[layer]!;
      const texel = (2 * half) / this.size;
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
      if (!this.stale && tile.z === half && Math.hypot(tile.x - x, tile.y - z) < half * 0.22)
        return;
      tile.set(Math.round(x / texel) * texel, Math.round(z / texel) * texel, half);
      due.push({ layer, texel });
    });
    due.forEach(({ layer, texel }, i) => this.draw(renderer, layer, texel, i === due.length - 1));
    this.stale = false;
  }

  private draw(renderer: WebGLRenderer, layer: number, texel: number, isLast: boolean): void {
    const tile = this.tiles[layer]!;
    (this.own.uTile!.value as Vector3).copy(tile);
    this.own.uTexel!.value = texel;
    this.printScene.clear();
    const prints = layer < PRINTED && texel < PRINT_TEXEL;
    const mesh = prints ? this.printsNear(layer, tile) : null;
    if (mesh) this.printScene.add(mesh);
    const steps = [this.scene];
    if (layer < PRINTED && this.contacts.visible) steps.push(this.contactScene);
    if (mesh) steps.push(this.printScene);
    // After the prints, because no boot gets that close.
    if (this.lines.visible) steps.push(this.lineScene);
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
   * coarser copies of all layers follow.
   */
  sketch(
    renderer: WebGLRenderer,
    target: WebGLArrayRenderTarget,
    layer: number,
    place: Vector3,
    texel: number,
    isLast: boolean,
  ): void {
    (this.own.uTile!.value as Vector3).copy(place);
    this.own.uTexel!.value = texel;
    const steps = [this.scene];
    if (texel <= SKETCHED_PRINTS) {
      if (this.contacts.visible) steps.push(this.contactScene);
      const mesh = this.printsIn(place);
      this.printScene.clear();
      if (mesh) steps.push(this.printScene.add(mesh));
    }
    if (this.lines.visible) steps.push(this.lineScene);
    target.texture.generateMipmaps = false;
    renderer.setRenderTarget(target, layer);
    for (const step of steps) renderer.render(step, FLAT);
    renderer.setRenderTarget(target, target.depth / 2 + layer);
    target.texture.generateMipmaps = isLast;
    renderer.render(this.shadesScene, FLAT);
  }

  /** Prints for a small square. Neighbors share them, because looking for them takes long. */
  private printsIn({ x, y: z, z: half }: Vector3): Mesh | null {
    if (!this.walked) return null;
    const [i, k] = [Math.floor(x / PRINT_SQUARE), Math.floor(z / PRINT_SQUARE)];
    const known = this.squares.get(`${i} ${k}`);
    // The place may reach over the border of its square.
    const wide = PRINT_SQUARE / 2 + half;
    if (known && known.tile.z >= wide) return known.mesh;
    known?.mesh?.geometry.dispose();
    if (this.squares.size > MOST_SQUARES) this.dropSquares();
    const tile = new Vector3((i + 0.5) * PRINT_SQUARE, (k + 0.5) * PRINT_SQUARE, wide);
    const mesh = this.meshOf(tile, this.walked, new Map());
    this.squares.set(`${i} ${k}`, { tile, mesh });
    return mesh;
  }

  private dropSquares(): void {
    for (const { mesh } of this.squares.values()) mesh?.geometry.dispose();
    this.squares.clear();
  }

  private printsNear(layer: number, tile: Vector3): Mesh | null {
    const known = this.prints.get(layer);
    const isSamePlace = known?.tile.equals(tile) ?? false;
    if (known && isSamePlace && !known.isStale) return known.mesh;
    known?.mesh?.geometry.dispose();
    const tracks: KnownTracks = known && isSamePlace ? known.tracks : new Map();
    const mesh = this.walked && this.meshOf(tile, this.walked, tracks);
    this.prints.set(layer, { tile: tile.clone(), mesh, tracks, isStale: false });
    return mesh;
  }

  private meshOf(
    tile: Vector3,
    { walks, footing }: NonNullable<Floor['walked']>,
    tracks: KnownTracks,
  ): Mesh | null {
    const { spots: near, presses: how } = printsOf(walks, footing, tile, tracks);
    if (near.length === 0) return null;
    const geometry = squares();
    geometry.setAttribute('spot', new InstancedBufferAttribute(new Float32Array(near), 4));
    geometry.setAttribute('press', new InstancedBufferAttribute(new Float32Array(how), 4));
    geometry.instanceCount = near.length / 4;
    const mesh = new Mesh(geometry, this.printMaterial);
    mesh.frustumCulled = false;
    return mesh;
  }
}
