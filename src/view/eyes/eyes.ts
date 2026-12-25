/**
 * Other ways of seeing the same scene. An eye that is shut costs nothing: its programs, its image,
 * and its answers about the run are made when somebody first opens it.
 */

import {
  DataTexture,
  DataUtils,
  FloatType,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  RawShaderMaterial,
  RedFormat,
  RGBAFormat,
  WebGLRenderTarget,
  type IUniform,
  type Material,
  type Mesh,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { SCREEN_VERTEX } from '../shaders/passes.ts';
import type { Placement } from '../settlement.ts';
import type { Town } from '../town.ts';
import type { ModelMaterials } from '../copies.ts';
import { CATALOG, objectModel } from '../objects/catalog.ts';
import type { ObjectModel } from '../objects/model.ts';
import type { PlanetFacts } from '../../core/planet/physics.ts';
import type { ShownColony } from '../shown.ts';
import { SignRecord } from '../signs.ts';
import { groundWarmth, HeatRecord, type TownWarmth } from './heat.ts';
import { EYE_FRAGMENT, WARM_OBJECT_FRAGMENT, WARM_TERRAIN_FRAGMENT } from './shaders.ts';

/** The eyes that a visitor can open. */
export type EyeKind = 'heat';

/** Seconds that an eye takes to open or to shut. */
export const OPENING_SECONDS = 1.6;

/** Kinds that are people in suits. */
const SUITED = ['walker', 'sitter'] as const;

/** What the graphics card reads about the warmth of one town. */
interface TownTables {
  uWarmth: DataTexture;
  uWarmRows: number;
  uHosts: DataTexture;
  uWarmGround: DataTexture;
  uWarmHalf: number;
  suit: number;
}

/** Draws a pass over the whole of an image. */
export type Lay = (material: RawShaderMaterial, target: WebGLRenderTarget) => void;

/** What the stage lends to an eye while it draws. */
export interface Drawing {
  scene: Scene;
  camera: PerspectiveCamera;
  /** The finished picture, before its edges are smoothed. */
  image: Texture;
  /** Runs a step for each town in the picture, in its own part of an image. */
  each: (target: WebGLRenderTarget, step: (town: Town) => void) => void;
}

/** Square meters of glass that a thing has. */
function glassOf({ kind, variant, scale }: Placement): number {
  const { windows } = objectModel(kind, variant);
  return windows.reduce((sum, { width, height }) => sum + width * height, 0) * scale * scale;
}

function table(data: Float32Array, channels: 1 | 4): DataTexture {
  const texture = new DataTexture(
    data,
    1,
    Math.max(1, data.length / channels),
    channels === 1 ? RedFormat : RGBAFormat,
    FloatType,
  );
  texture.needsUpdate = true;
  return texture;
}

export class Eyes {
  private readonly renderer: WebGLRenderer;
  private readonly shared: Record<string, IUniform>;
  private readonly materials: ReadonlyMap<ObjectModel, ModelMaterials>;
  private kind: EyeKind | null = null;
  private share = 0;
  private readonly records = new WeakMap<ShownColony, HeatRecord>();
  /** What the tables of each town were last made for. */
  private readonly told = new Map<Town, { placements: readonly Placement[]; key: string }>();
  private readonly towns = new Map<Town, TownTables>();
  /** What draws the warmth of a thing, by what draws its light. */
  private readonly warm = new Map<Material, RawShaderMaterial | null>();
  private readonly own: Record<string, IUniform> = {
    uWarmth: { value: null },
    uWarmRows: { value: 0 },
    uHosts: { value: null },
    uWarmGround: { value: null },
    uWarmHalf: { value: 1 },
  };
  private readonly suit = { value: 0 };
  private readonly noSuit = { value: -1 };
  private target: WebGLRenderTarget | null = null;
  private laid: WebGLRenderTarget | null = null;
  private over: RawShaderMaterial | null = null;

  /** `materials` holds what draws the light of each object that has been drawn so far. */
  constructor(
    renderer: WebGLRenderer,
    shared: Record<string, IUniform>,
    materials: ReadonlyMap<ObjectModel, ModelMaterials>,
  ) {
    this.renderer = renderer;
    this.shared = shared;
    this.materials = materials;
  }

  /** Opens an eye, or shuts all with null. With `now`, it is open at once. */
  set(kind: EyeKind | null, now = false): void {
    this.kind = kind;
    if (now) this.share = kind ? 1 : 0;
  }

  /** Whether an eye has to be drawn. */
  get isOpen(): boolean {
    return this.share > 0;
  }

  /** Whether somebody asks for an eye, also when it has not begun to open. */
  get isWanted(): boolean {
    return this.kind !== null || this.share > 0;
  }

  /** Lets an eye open or shut further. Returns whether anything changed. */
  advance(seconds: number): boolean {
    const goal = this.kind ? 1 : 0;
    if (this.share === goal) return false;
    const step = seconds / OPENING_SECONDS;
    this.share =
      goal > this.share ? Math.min(1, this.share + step) : Math.max(0, this.share - step);
    return true;
  }

  /** Brings what the eye knows of each colony to a moment. Does nothing while all eyes are shut. */
  follow(colonies: readonly ShownColony[], facts: PlanetFacts, day: number, clock: number): void {
    if (!this.isWanted) return;
    for (const colony of colonies) {
      const { town, state, plan } = colony;
      const placements = town.rows;
      const key = `${day.toFixed(1)} ${clock.toFixed(3)}`;
      const told = this.told.get(town);
      if (told?.key === key && told.placements === placements) continue;
      this.told.set(town, { placements, key });
      let record = this.records.get(colony);
      if (!record) {
        const signs = new SignRecord(state, plan.placements);
        record = new HeatRecord(state, facts, plan.placements, signs, glassOf);
        this.records.set(colony, record);
      }
      this.setWarmth(town, record.at(day, clock), placements);
    }
  }

  /** Tells how warm everything in a town is. `placements` are the rows that it is drawn with. */
  private setWarmth(town: Town, warmth: TownWarmth, placements: readonly Placement[]): void {
    const old = this.towns.get(town);
    for (const texture of old ? [old.uWarmth, old.uHosts, old.uWarmGround] : []) texture.dispose();
    const rows = new Float32Array(Math.max(1, warmth.rows.length) * 4);
    warmth.rows.forEach(({ wall, pane, room, body }, i) =>
      rows.set([wall, pane, room, body], i * 4),
    );
    const hosts = placements.flatMap(({ host }) => (host === undefined ? [] : [host]));
    const ground = groundWarmth(warmth);
    const uWarmGround = new DataTexture(
      Uint16Array.from(ground.values, (value) => DataUtils.toHalfFloat(value)),
      ground.size,
      ground.size,
      RedFormat,
      HalfFloatType,
    );
    uWarmGround.minFilter = LinearFilter;
    uWarmGround.magFilter = LinearFilter;
    uWarmGround.needsUpdate = true;
    this.towns.set(town, {
      uWarmth: table(rows, 4),
      uWarmRows: warmth.rows.length,
      uHosts: table(Float32Array.from(hosts.length > 0 ? hosts : [0]), 1),
      uWarmGround,
      uWarmHalf: ground.half,
      suit: warmth.walker,
    });
  }

  /** Lays the open eye over the picture. Returns the image that it has made. */
  draw({ scene, camera, image, each }: Drawing, lay: Lay): Texture {
    const { width, height } = image.image as { width: number; height: number };
    const { target, laid } = this.targets(width, height);
    const { renderer } = this;
    const before: [Mesh, Material | Material[]][] = [];
    const hidden: Object3D[] = [];
    scene.traverse((one) => {
      const mesh = one as Mesh;
      if (!mesh.material || !mesh.visible) return;
      const materials = [mesh.material].flat();
      const others = materials.map((material) => this.warmOf(material));
      if (others.every((other) => other === null)) {
        hidden.push(mesh);
        return;
      }
      before.push([mesh, mesh.material]);
      const swapped = materials.map((material, i) => others[i] ?? material);
      mesh.material = Array.isArray(mesh.material) ? swapped : swapped[0]!;
    });
    for (const one of hidden) one.visible = false;
    each(target, (town) => {
      const tables = this.towns.get(town);
      if (!tables) return;
      const { suit, ...uniforms } = tables;
      this.suit.value = suit;
      for (const [name, value] of Object.entries(uniforms)) this.own[name]!.value = value;
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);
    });
    for (const [mesh, material] of before) mesh.material = material;
    for (const one of hidden) one.visible = true;
    lay(this.material(image), laid);
    return laid.texture;
  }

  private material(image: Texture): RawShaderMaterial {
    this.over ??= new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: SCREEN_VERTEX,
      fragmentShader: EYE_FRAGMENT,
      uniforms: {
        ...this.shared,
        uImage: { value: null },
        uWarm: { value: null },
        uShare: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
    });
    const { uImage, uWarm, uShare } = this.over.uniforms;
    uImage!.value = image;
    uWarm!.value = this.target!.texture;
    uShare!.value = this.share;
    return this.over;
  }

  private targets(
    width: number,
    height: number,
  ): { target: WebGLRenderTarget; laid: WebGLRenderTarget } {
    if (this.target?.width !== width || this.target.height !== height) {
      this.target?.dispose();
      this.laid?.dispose();
      this.target = new WebGLRenderTarget(width, height, {
        type: HalfFloatType,
        samples: 4,
        generateMipmaps: true,
        minFilter: LinearMipmapLinearFilter,
        magFilter: NearestFilter,
      });
      this.target.texture.name = 'eye';
      this.laid = new WebGLRenderTarget(width, height, {
        type: HalfFloatType,
        depthBuffer: false,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
      });
      this.laid.texture.name = 'eye laid over';
    }
    return { target: this.target!, laid: this.laid! };
  }

  /** The program for the warmth of a thing, or null for what has none, such as stars and spray. */
  private warmOf(material: Material): RawShaderMaterial | null {
    const known = this.warm.get(material);
    if (known !== undefined) return known;
    const made = this.makeWarm(material as RawShaderMaterial);
    this.warm.set(material, made);
    return made;
  }

  /** Whether something draws people outside. */
  private isSuit(material: RawShaderMaterial): boolean {
    return SUITED.some((kind) =>
      Array.from({ length: CATALOG[kind].variants }, (_, i) => objectModel(kind, i)).some((model) =>
        Object.values(this.materials.get(model) ?? {}).includes(material),
      ),
    );
  }

  private makeWarm(light: RawShaderMaterial): RawShaderMaterial | null {
    const { vertexShader } = light;
    if (light.visible === false || !vertexShader) return null;
    const isGround = vertexShader.includes('in vec4 cover;');
    if (!isGround && !vertexShader.includes('in vec4 trait;')) return null;
    const warm = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader,
      fragmentShader: isGround ? WARM_TERRAIN_FRAGMENT : WARM_OBJECT_FRAGMENT,
      uniforms: {
        ...light.uniforms,
        ...this.own,
        uSuit: this.isSuit(light) ? this.suit : this.noSuit,
      },
      defines: { ...light.defines },
      side: light.side,
      transparent: light.transparent,
      depthWrite: light.depthWrite,
      blending: light.blending,
      blendSrc: light.blendSrc,
      blendDst: light.blendDst,
    });
    Object.assign(warm.defaultAttributeValues, light.defaultAttributeValues);
    warm.index0AttributeName = light.index0AttributeName;
    return warm;
  }
}
