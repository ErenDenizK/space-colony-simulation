/**
 * Other ways of seeing the same scene. An eye that is shut costs nothing: its programs, its images,
 * and its answers about the run are made when somebody first opens it.
 */

import {
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  RawShaderMaterial,
  WebGLRenderTarget,
  type IUniform,
  type Material,
  type Mesh,
  type PerspectiveCamera,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { ModelMaterials } from '../copies.ts';
import type { ObjectModel } from '../objects/model.ts';
import { SCREEN_VERTEX } from '../shaders/passes.ts';
import type { ShownColony } from '../shown.ts';
import type { Town } from '../town.ts';
import { HeatSight } from './heat-sight.ts';
import type { Moment, Sight } from './sight.ts';
import { StoresSight } from './stores-sight.ts';

/** The eyes that a visitor can open. */
export type EyeKind = 'heat' | 'stores';

/** Seconds that an eye takes to open or to shut. */
export const OPENING_SECONDS = 1.6;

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

/** An eye with everything that draws it. */
interface Drawer {
  sight: Sight;
  /** What it uses in place of each ordinary material. */
  materials: Map<Material, RawShaderMaterial | null>;
  over: RawShaderMaterial;
  /** The towns that it knows something about. */
  towns: Set<Town>;
}

export class Eyes {
  private readonly renderer: WebGLRenderer;
  private readonly shared: Record<string, IUniform>;
  private readonly samples: number;
  private readonly made: Record<EyeKind, () => Sight>;
  private readonly drawers = new Map<EyeKind, Drawer>();
  private kind: EyeKind | null = null;
  /** Eyes that are at least a little open. A new one opens over the one before. */
  private readonly open: { kind: EyeKind; share: number }[] = [];
  /** What an eye draws of the scene, and the two images that take turns as its picture. */
  private images: {
    drawn: WebGLRenderTarget;
    laid: [WebGLRenderTarget, WebGLRenderTarget];
  } | null = null;

  constructor(
    renderer: WebGLRenderer,
    shared: Record<string, IUniform>,
    materials: ReadonlyMap<ObjectModel, ModelMaterials>,
    samples: number,
  ) {
    this.samples = samples;
    this.renderer = renderer;
    this.shared = shared;
    this.made = {
      heat: () => new HeatSight(materials),
      stores: () => new StoresSight(materials, shared),
    };
  }

  /** Opens an eye, or shuts all with null. With `now`, it is open or shut at once. */
  set(kind: EyeKind | null, now = false): void {
    this.kind = kind;
    if (now) this.open.splice(0, Infinity, ...(kind ? [{ kind, share: 1 }] : []));
    this.tidy();
  }

  /** Whether an eye has to be drawn. */
  get isOpen(): boolean {
    return this.open.length > 0;
  }

  /** Lets eyes open or shut further. Returns whether anything changed. */
  advance(seconds: number): boolean {
    const { open, kind } = this;
    const step = seconds / OPENING_SECONDS;
    const top = open.at(-1);
    if (top?.kind === kind) {
      if (!top || top.share >= 1) return false;
      top.share = Math.min(1, top.share + step);
      if (top.share >= 1) {
        open.splice(0, open.length - 1);
        this.tidy();
      }
      return true;
    }
    // Whoever changes their mind goes back the way that they came.
    const isBelow = kind === null || open.some((one) => one.kind === kind);
    if (!isBelow) {
      open.push({ kind, share: Math.min(1, step) });
      return true;
    }
    if (!top) return false;
    top.share -= step;
    if (top.share <= 0) open.pop();
    this.tidy();
    return true;
  }

  /** Gives back what only an open eye needs. Its programs stay, because making them takes longest. */
  private tidy(): void {
    for (const [kind, { sight, towns }] of this.drawers) {
      if (this.open.some((one) => one.kind === kind)) continue;
      for (const town of towns) sight.forget(town);
      towns.clear();
    }
    if (this.isOpen || !this.images) return;
    for (const one of [this.images.drawn, ...this.images.laid]) one.dispose();
    this.images = null;
  }

  /** Brings what the open eyes know of each colony to a moment. */
  follow(colonies: readonly ShownColony[], moment: Moment): void {
    for (const { kind } of this.open) {
      const { sight, towns } = this.drawer(kind);
      for (const town of towns)
        if (!colonies.some((colony) => colony.town === town)) {
          sight.forget(town);
          towns.delete(town);
        }
      for (const colony of colonies) {
        sight.tell(colony, moment);
        towns.add(colony.town);
      }
    }
  }

  /** Lays the open eyes over the picture, and returns what they have made of it. */
  draw(drawing: Drawing, lay: Lay): Texture {
    const { width, height } = drawing.image.image as { width: number; height: number };
    const { drawn, laid } = this.imagesOf(width, height);
    let before = drawing.image;
    this.open.forEach(({ kind, share }, i) => {
      const drawer = this.drawer(kind);
      this.drawScene(drawer, drawing, drawn);
      const { uImage, uBefore, uDrawn, uShare } = drawer.over.uniforms;
      uImage!.value = drawing.image;
      uBefore!.value = before;
      uDrawn!.value = drawn.texture;
      uShare!.value = share;
      const target = laid[i % 2]!;
      // An eye may know something about each town that only its last pass needs.
      drawing.each(target, (town) => {
        if (drawer.sight.hold(town)) lay(drawer.over, target);
      });
      before = target.texture;
    });
    return before;
  }

  private drawer(kind: EyeKind): Drawer {
    let drawer = this.drawers.get(kind);
    if (!drawer) {
      const sight = this.made[kind]();
      const over = new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: SCREEN_VERTEX,
        fragmentShader: sight.over,
        uniforms: {
          ...this.shared,
          ...sight.uniforms,
          uImage: { value: null },
          uBefore: { value: null },
          uDrawn: { value: null },
          uShare: { value: 0 },
        },
        depthTest: false,
        depthWrite: false,
      });
      drawer = { sight, materials: new Map(), over, towns: new Set() };
      this.drawers.set(kind, drawer);
    }
    return drawer;
  }

  /** Draws the scene in the materials of an eye. What it does not show stays away for that long. */
  private drawScene(
    { sight, materials }: Drawer,
    { scene, camera, each }: Drawing,
    target: WebGLRenderTarget,
  ): void {
    const { renderer } = this;
    const before: [Mesh, Material | Material[]][] = [];
    const hidden: Mesh[] = [];
    const inside = (material: Material): RawShaderMaterial | null => {
      let other = materials.get(material);
      if (other === undefined) {
        other = sight.materialFor(material as RawShaderMaterial);
        materials.set(material, other);
      }
      return other;
    };
    scene.traverse((one) => {
      const mesh = one as Mesh;
      if (!mesh.material || !mesh.visible) return;
      const list = [mesh.material].flat();
      const others = list.map(inside);
      if (others.every((other) => other === null)) {
        hidden.push(mesh);
        return;
      }
      before.push([mesh, mesh.material]);
      const swapped = list.map((material, i) => others[i] ?? material);
      mesh.material = Array.isArray(mesh.material) ? swapped : swapped[0]!;
    });
    for (const mesh of hidden) mesh.visible = false;
    if (sight.extra) scene.add(sight.extra);
    each(target, (town) => {
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, false);
      if (sight.hold(town)) renderer.render(scene, camera);
    });
    if (sight.extra) scene.remove(sight.extra);
    for (const [mesh, material] of before) mesh.material = material;
    for (const mesh of hidden) mesh.visible = true;
  }

  private imagesOf(width: number, height: number): NonNullable<Eyes['images']> {
    if (this.images?.drawn.width === width && this.images.drawn.height === height)
      return this.images;
    if (this.images) for (const one of [this.images.drawn, ...this.images.laid]) one.dispose();
    const drawn = new WebGLRenderTarget(width, height, {
      type: HalfFloatType,
      samples: this.samples,
      // The coarser copies become the glow around what is bright.
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: NearestFilter,
    });
    drawn.texture.name = 'eye';
    const picture = (): WebGLRenderTarget => {
      const one = new WebGLRenderTarget(width, height, {
        type: HalfFloatType,
        depthBuffer: false,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
      });
      one.texture.name = 'eye laid over';
      return one;
    };
    this.images = { drawn, laid: [picture(), picture()] };
    return this.images;
  }
}
