/**
 * Other ways of seeing the same scene. An eye that is shut costs nothing: its programs, its images,
 * and its answers about the run are made when somebody first opens it.
 */

import {
  GLSL3,
  HalfFloatType,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  NearestFilter,
  RawShaderMaterial,
  WebGLRenderTarget,
  type BufferGeometry,
  type IUniform,
  type Material,
  type Mesh,
  type PerspectiveCamera,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { ModelMaterials } from '../copies.ts';
import { mixesOf } from '../first-draws.ts';
import type { ObjectModel } from '../objects/model.ts';
import { SCREEN_VERTEX } from '../shaders/passes.ts';
import type { ShownColony } from '../shown.ts';
import type { Town } from '../town.ts';
import type { Job, Work } from '../work.ts';
import { GroundSight } from './ground-sight.ts';
import { HeatSight } from './heat-sight.ts';
import type { Moment, Sight } from './sight.ts';
import { StoresSight } from './stores-sight.ts';

/** The eyes that there are. */
export type EyeName = 'heat' | 'stores' | 'ground';
/**
 * What a visitor can open: an eye, or one with another look of its picture after a colon. The heat eye
 * shows grays from cold to warm, `heat:iron` the same in the colors of real cameras, and `heat:loss`
 * lays over the grays how many watts leave each surface.
 */
export type EyeKind = EyeName | 'heat:iron' | 'heat:loss';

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
  /** What it draws of the scene, while it is open. */
  drawn: WebGLRenderTarget | null;
  /** The programs of objects that it has drawn with, each with its way of mixing colors. */
  met: Set<string>;
  /** Whether it has drawn its last pass before. */
  hasLaid: boolean;
  /** Whether it has left out things in the last picture, because their programs are new to it. */
  isMeeting: boolean;
}

/**
 * Stands in where an eye has never drawn with a program. The first real draw with each stops an M1 Pro for 45 to
 * 75 ms, although one out of sight has been done with the very same settings before. An eye that met all five in
 * one picture stood still for a third of a second. So it meets one in each picture. Every model has materials of
 * its own, and a town has many models, but they share these few programs.
 */
const UNSEEN = new MeshBasicMaterial({ visible: false });

/** All materials that an eye draws with. */
interface Worn {
  kind: EyeName;
  inside: readonly RawShaderMaterial[];
  /** What it adds to the scene, and how the corners of that lie in memory. */
  extra: { materials: readonly RawShaderMaterial[]; corners: BufferGeometry | null };
  over: RawShaderMaterial;
}

export class Eyes {
  private readonly renderer: WebGLRenderer;
  private readonly shared: Record<string, IUniform>;
  private readonly samples: number;
  private readonly made: Record<EyeName, () => Sight>;
  private readonly drawers = new Map<EyeName, Drawer>();
  private kind: EyeName | null = null;
  /** Whether something can be drawn with a material without waiting for the card. */
  isReady: (material: Material) => boolean = () => true;
  /** The number of the program that a material is drawn with, or null if nobody knows it. */
  programOf: (material: Material) => number | null = () => null;
  /** Called when somebody opens an eye before all that it draws with is ready. */
  onWish: (kind: EyeName) => void = () => {};
  /** What the ordinary picture is drawn with in this world, as far as it is known ahead. */
  private seen: readonly RawShaderMaterial[] = [];
  private look: string | undefined;
  /** Where long work is done between pictures, for whoever draws them one after the other. */
  work: Work | null = null;
  /** Whether somebody has asked for something since the last picture. */
  private isTouched = false;
  /** The eye that has all that it needs to tell about the colonies, and the work for the next. */
  private prepared: EyeName | null = null;
  private preparing: { kind: EyeName; job: Job<unknown> } | null = null;
  /** Eyes that are at least a little open. A new one opens over the one before. */
  private readonly open: { kind: EyeName; share: number }[] = [];
  /** Two images that take turns as the picture. */
  private laid: [WebGLRenderTarget, WebGLRenderTarget] | null = null;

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
      heat: () => new HeatSight(materials, shared, () => this.work),
      stores: () => new StoresSight(materials, shared),
      ground: () => new GroundSight(),
    };
  }

  /** Opens an eye, or shuts all with null. With `now`, it is open or shut at once. */
  set(wanted: EyeKind | null, now = false): void {
    const [name, look] = wanted?.split(':') ?? [];
    const kind = (name as EyeName | undefined) ?? null;
    this.kind = kind;
    this.isTouched = !now;
    if (kind) this.look = look;
    if (kind && !now && !this.canOpen(kind)) this.onWish(kind);
    if (now) this.open.splice(0, Infinity, ...(kind ? [{ kind, share: 1 }] : []));
    this.tidy();
  }

  /** Whether an eye has to be drawn. */
  get isOpen(): boolean {
    return this.open.length > 0;
  }

  /** The eye that somebody has opened, whether it is ready or not. */
  get wished(): EyeName | null {
    return this.kind;
  }

  /** Whether it is not ready yet. */
  get isWaiting(): boolean {
    return this.kind !== null && !this.open.some(({ kind }) => kind === this.kind);
  }

  /** Whether the picture shows all of what somebody has asked for, be it an eye or none. */
  get isSettled(): boolean {
    const [one, ...others] = this.open;
    if (!this.kind) return !one;
    if (one?.kind !== this.kind || others.length > 0) return false;
    return one.share >= 1 && !this.drawer(one.kind).isMeeting;
  }

  /** Whether the card still builds the programs of the eye that somebody has opened. */
  get isPreparing(): boolean {
    return this.isWaiting && !this.canOpen(this.kind!);
  }

  /** Whether an open eye reads the map of prints and pebbles around it. */
  get readsFloor(): boolean {
    return this.open.some(({ kind }) => kind !== 'stores');
  }

  /** Lets eyes open or shut further. Returns whether anything changed. */
  advance(seconds: number): boolean {
    const { open, kind, work } = this;
    // The page first shows what was touched. The first picture through another eye takes longer.
    if (work && this.isTouched) {
      this.isTouched = false;
      return false;
    }
    const step = seconds / OPENING_SECONDS;
    const top = open.at(-1);
    if (top?.kind === kind) {
      if (!top) return false;
      // Hardly to be seen yet, it waits for the things that it leaves out.
      if (this.drawer(top.kind).isMeeting) return true;
      if (top.share >= 1) return this.isChanging(top.kind);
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
      // Opened now, it would stop the picture until the card has made its programs.
      if (!this.canOpen(kind) || (work && this.prepared !== kind)) return false;
      open.push({ kind, share: Math.min(1, step) });
      return true;
    }
    if (!top) return false;
    top.share -= step;
    if (top.share <= 0) open.pop();
    this.tidy();
    return true;
  }

  /** Whether an open eye still learns something that changes its picture. */
  private isChanging(kind: EyeName): boolean {
    return this.drawer(kind).sight.isUnfinished ?? false;
  }

  /** Gives back what only an open eye needs. Its programs stay, because making them takes longest. */
  private tidy(): void {
    for (const [kind, drawer] of this.drawers) {
      if (this.open.some((one) => one.kind === kind)) continue;
      for (const town of drawer.towns) drawer.sight.forget(town);
      drawer.towns.clear();
      drawer.drawn?.dispose();
      drawer.drawn = null;
    }
    if (this.isOpen || !this.laid) return;
    for (const one of this.laid) one.dispose();
    this.laid = null;
  }

  /** Brings what the open eyes know of each colony to a moment. */
  follow(colonies: readonly ShownColony[], moment: Moment): void {
    for (const { kind } of this.open) {
      const { sight, towns } = this.drawer(kind);
      if (kind === this.kind) sight.wear?.(this.look);
      sight.look?.(moment);
      for (const town of towns)
        if (!colonies.some((colony) => colony.town === town)) {
          sight.forget(town);
          towns.delete(town);
        }
      for (const colony of colonies) {
        // What was true a moment ago stays until somebody has worked out the new state.
        if (this.work && towns.has(colony.town) && sight.prepare?.(colony, moment)) continue;
        sight.tell(colony, moment);
        towns.add(colony.town);
      }
    }
    if (this.work) this.prepare(this.work, colonies, moment);
  }

  /** Has what the wanted eye needs to know about these colonies worked out between pictures. */
  private prepare(work: Work, colonies: readonly ShownColony[], moment: Moment): void {
    const { kind, preparing } = this;
    if (preparing && preparing.kind !== kind) {
      this.preparing = null;
      preparing.job.stop();
    }
    if (!kind || this.preparing) return;
    const { sight } = this.drawer(kind);
    const open = colonies.flatMap((colony) => sight.prepare?.(colony, moment) ?? []);
    if (open.length === 0) {
      this.prepared = kind;
      return;
    }
    this.prepared = null;
    const does = (function* () {
      for (const one of open) yield* one;
    })();
    const job = work.add({ name: `what the eye for ${kind} needs`, rank: 'now', does });
    const mine = (this.preparing = { kind, job });
    void job.done.then(() => {
      if (this.preparing !== mine) return;
      this.preparing = null;
      this.prepared = kind;
    });
  }

  /** Lays the open eyes over the picture, and returns what they have made of it. */
  draw(drawing: Drawing, lay: Lay): Texture {
    const { width, height } = drawing.image.image as { width: number; height: number };
    const laid = this.imagesOf(width, height);
    let before = drawing.image;
    this.open.forEach(({ kind, share }, i) => {
      const drawer = this.drawer(kind);
      const drawn = this.drawnBy(drawer, width, height);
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

  /** Takes what the ordinary picture of a world is drawn with, so that eyes can be made ready for it. */
  expect(materials: readonly Material[]): void {
    this.seen = materials.filter((one) => 'vertexShader' in one) as RawShaderMaterial[];
  }

  /** What every eye draws the scene with, what it adds to the scene, and then its last pass. */
  *foreseen(): Generator<Worn> {
    for (const kind of Object.keys(this.made) as EyeName[]) yield this.wornBy(kind);
  }

  private wornBy(kind: EyeName): Worn {
    const drawer = this.drawer(kind);
    const inside = this.seen.flatMap((one) => this.wornFor(drawer, one) ?? []);
    const { drawsExtra: materials = [], extraCorners: corners = null } = drawer.sight;
    return { kind, inside, extra: { materials, corners }, over: drawer.over };
  }

  private materialsOf(kind: EyeName): RawShaderMaterial[] {
    const { inside, extra, over } = this.wornBy(kind);
    return [...inside, ...extra.materials, over];
  }

  private canOpen(kind: EyeName): boolean {
    return this.materialsOf(kind).every((one) => this.isReady(one));
  }

  /** What an eye uses in place of an ordinary material, or null for what it does not show. */
  private wornFor({ sight, materials }: Drawer, material: Material): RawShaderMaterial | null {
    let other = materials.get(material);
    const { defines } = material as RawShaderMaterial;
    // Another planet may have built other things into the program that this one goes with.
    if (other && other.userData.fits !== defines) {
      other.dispose();
      other = undefined;
    }
    if (other === undefined) {
      other = sight.materialFor(material as RawShaderMaterial);
      if (other) other.userData.fits = defines;
      materials.set(material, other);
    }
    return other;
  }

  private drawer(kind: EyeName): Drawer {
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
      drawer = {
        ...{ sight, materials: new Map(), over, towns: new Set(), drawn: null },
        ...{ met: new Set(), hasLaid: false, isMeeting: false },
      };
      this.drawers.set(kind, drawer);
    }
    return drawer;
  }

  /** Draws the scene in the materials of an eye. What it does not show stays away for that long. */
  private drawScene(
    drawer: Drawer,
    { scene, camera, each }: Drawing,
    target: WebGLRenderTarget,
  ): void {
    const { renderer } = this;
    const before: [Mesh, Material | Material[]][] = [];
    const hidden: Mesh[] = [];
    const { sight, met } = drawer;
    // The first picture has the ground and the last pass to meet.
    let hasMet = !drawer.hasLaid;
    drawer.hasLaid = true;
    drawer.isMeeting = false;
    /** Leaves out what would be the second new thing in this picture. */
    const meet = (worn: RawShaderMaterial): Material => {
      const program = `${this.programOf(worn) ?? worn.uuid} ${mixesOf(worn)}`;
      if (!this.work || met.has(program)) return worn;
      if (hasMet) {
        drawer.isMeeting = true;
        return UNSEEN;
      }
      hasMet = true;
      met.add(program);
      return worn;
    };
    // A thing that is new to this eye stays away until its program is there, as in the ordinary picture.
    const inside = (material: Material): RawShaderMaterial | null => {
      const worn = this.wornFor(drawer, material);
      return worn && this.isReady(worn) ? worn : null;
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
      const isMany = mesh instanceof InstancedMesh;
      const swapped = list.map((material, i) => {
        const other = others[i];
        return other ? (isMany ? meet(other) : other) : material;
      });
      mesh.material = Array.isArray(mesh.material) ? swapped : swapped[0]!;
    });
    for (const mesh of hidden) mesh.visible = false;
    const finer = sight.pixels !== undefined && this.samples === 0 ? 2 : 1;
    sight.aim?.(camera, target.width / finer, target.height / finer);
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

  /** The image that an eye draws the scene into, as sharp as it sees. */
  private drawnBy(drawer: Drawer, width: number, height: number): WebGLRenderTarget {
    const { pixels = Infinity } = drawer.sight;
    const { samples } = this;
    const share = Math.min(1, pixels / Math.max(width, height));
    const [wide, high] = [width, height].map((size) => Math.max(2, Math.round(size * share)));
    // Whoever may take only one sample in a pixel takes more pixels.
    const finer = pixels < Infinity && samples === 0 ? 2 : 1;
    const [across, up] = [wide! * finer, high! * finer];
    if (drawer.drawn?.width !== across || drawer.drawn.height !== up) {
      drawer.drawn?.dispose();
      drawer.drawn = this.imageForScene(across, up);
      drawer.drawn.texture.name = 'eye';
    }
    return drawer.drawn;
  }

  /** An image that an eye draws the scene into. */
  imageForScene(width: number, height: number): WebGLRenderTarget {
    return new WebGLRenderTarget(width, height, {
      type: HalfFloatType,
      samples: this.samples,
      // The coarser copies are what its last pass sees of the surroundings of a point.
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: NearestFilter,
    });
  }

  private imagesOf(width: number, height: number): [WebGLRenderTarget, WebGLRenderTarget] {
    if (this.laid?.[0].width === width && this.laid[0].height === height) return this.laid;
    if (this.laid) for (const one of this.laid) one.dispose();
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
    this.laid = [picture(), picture()];
    return this.laid;
  }
}
