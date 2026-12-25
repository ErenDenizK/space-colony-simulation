/**
 * The settlement in the picture: its objects, its lights, and the shadows that both throw.
 *
 * Everything that differs between two settlements on the same ground lives here, so that two
 * futures of one colony can be drawn side by side. The shaders read it from the uniforms that
 * all materials share, and `hold` puts it there before anything of this town is drawn.
 */

import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DataTexture,
  DataUtils,
  FloatType,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  OrthographicCamera,
  type Camera,
  PerspectiveCamera,
  Points,
  Quaternion,
  RGBAFormat,
  RedFormat,
  Scene,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type IUniform,
  type RawShaderMaterial,
  type WebGLRenderer,
  Euler,
} from 'three';
import { clamp } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import { Copies, type Copy, type ModelMaterials } from './copies.ts';
import { buildDrifts } from './drifts.ts';
import { Floor } from './floor.ts';
import type { Rgb } from './look.ts';
import { isTakenApart, TONE_ROOM } from './marks.ts';
import { wreckIn } from './neglect.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import { CRATES } from './objects/homes.ts';
import { MAX_LAMPS, type ObjectModel, type Opening } from './objects/model.ts';
import type { Movement } from './objects/motions.ts';
import type { WornPath } from './paths.ts';
import type { Placement } from './settlement.ts';
import { SEA_LAMPS } from './shaders/sea.ts';
import type { Ring } from './warmth.ts';
import type { WorldData } from './world.ts';

/** Half the width of each shadow map, in meters. */
const SHADOW_HALVES = [15, 120, 700, 6500];
/** How far the lamp of the target room is followed, in meters. */
const LAMP_REACH = 80;
/** Texels along each side of what that lamp sees. */
const LAMP_MAP = 1024;
/** Color and strength of a beacon that still burns over a dead town. */
const BEACON_LIGHT: readonly [number, number, number] = [9, 1.5, 0.9];
/** How much of that light reaches the ground below the mast. */
const BEACON_POOL = 0.0035;
/** Number of soft lamps that light the air. The shaders count on it. */
const GLOWS = 6;
/** Things that hang in the air, stand indoors, or are too slim take no sky light from the ground. */
const CASTS_SHADE = {
  has: (kind: ObjectKind): boolean =>
    kind !== 'lifting-envelope' &&
    kind !== 'platform' &&
    kind !== 'mast' &&
    kind !== 'person' &&
    kind !== 'bench' &&
    kind !== 'sitter' &&
    kind !== 'pennant' &&
    kind !== 'landing-pad' &&
    kind !== 'spoil-heap' &&
    kind !== 'stone' &&
    kind !== 'boulder',
};

/** The map of warm ground falls from 1 to 0 between these shares of a ring, and is a half at 1. */
const RING_FADES = [0.55, 1.45] as const;

/** Marks a lamp that an object does not have. */
export const NO_ROOM = 99;
/** Looks straight at a square, for maps that are not seen from anywhere. */
const FLAT = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** Width of a point of light that stands for a window, in pixels. See `SPARK_VERTEX`. */
const SPARK_WIDTH = 2.6;

/** A lamp, or several close to each other, that lies on the water. */
interface SeaLamp {
  center: Vector3;
  color: Vector3;
  /** Area of all of its windows, weighted by their brightness, and of one of them. */
  area: number;
  single: number;
  /** Direction that the windows face, as an angle around y, or 99 for all of them. */
  heading: number;
}

export interface TargetWindow {
  placement: number;
  slot: number;
}

/** What a town needs from the stage that it stands on. */
export interface StageTools {
  renderer: WebGLRenderer;
  /** The uniforms that every material reads. */
  shared: Record<string, IUniform>;
  materials: {
    pools: RawShaderMaterial;
    sparks: RawShaderMaterial;
    terrain: RawShaderMaterial;
    /** The same for a world with a sea. */
    shore: RawShaderMaterial;
    terrainDepth: RawShaderMaterial;
  };
  materialsFor: (model: ObjectModel) => ModelMaterials;
  depthTarget: (width: number, height: number) => WebGLRenderTarget;
  shadowSize: number;
  /** Width of the maps of the ground's skin, in texels. */
  floorSize: number;
  /** What throws shadows. The ground is a part of it that can be left out. */
  shadows: Scene;
  ground: Group;
}

function vector(color: Rgb, factor = 1): Vector3 {
  return new Vector3(color[0] * factor, color[1] * factor, color[2] * factor);
}

export class Town {
  /** What the eye sees, what throws shadows, and thin lines that come after the air. */
  readonly solids = new Group();
  readonly depths = new Group();
  readonly lines = new Group();
  private readonly tools: StageTools;
  private readonly copies: Copies;
  /** People and vehicles outside. They change places in every frame. */
  private readonly traffic: Copies;
  private placements: readonly Placement[] = [];
  private grown: number[] = [];
  private worn: number[] = [];
  /** What the past has left on each building, packed. */
  private marks: number[] = [];
  /** How buildings move, by their row. */
  private acts: ReadonlyMap<number, Movement> = new Map();
  /** The number of each row among the copies. */
  private copyOf = new Map<number, number>();
  /** Distance of the farthest building from the middle, in meters. */
  private town = 0;
  /** Half the width of the settlement, in meters. */
  reach = 0;
  private lights = new Float32Array(0);
  private target: TargetWindow | null = null;
  private litTexture: DataTexture | null = null;
  private lampPlaces: DataTexture | null = null;
  private paths: readonly WornPath[] = [];
  private rings: readonly Ring[] = [];
  private wornCanvas: HTMLCanvasElement | null = null;
  private wornTexture: CanvasTexture | null = null;
  private sparks: Points | null = null;
  private readonly poolScene = new Scene();
  private poolMesh: Mesh | null = null;
  private readonly poolTarget: WebGLRenderTarget;
  /** The four maps of the star's shadows, two by two. */
  private readonly shadowTarget: WebGLRenderTarget;
  /** What the lamp of the target room sees: out of the window, and back into the room. */
  private readonly lampTarget: WebGLRenderTarget;
  private readonly floor: Floor;
  private walksStale = true;
  /** Sand and snow against the walls: once for the eye, and once for shadows. */
  private drifts: Mesh[] = [];
  private driftsStale = true;
  private readonly shadowCenter = new Vector3();
  private readonly star = new Vector3(0, 1, 0);
  private copiesStale = true;
  private shadowsStale = true;
  /** Something small has moved close to the settlement. */
  private nearShadowsStale = false;
  private poolsStale = true;
  private lampStale = true;
  private seaLamps: SeaLamp[] = [];
  private seaLampsStale = true;
  private readonly own;

  constructor(tools: StageTools) {
    this.tools = tools;
    this.copies = new Copies(tools.materialsFor);
    this.traffic = new Copies(tools.materialsFor);
    this.solids.add(this.copies.solids, this.traffic.solids);
    this.depths.add(this.copies.depths, this.traffic.depths);
    this.lines.add(this.copies.lines, this.traffic.lines);
    this.poolTarget = new WebGLRenderTarget(1024, 1024, {
      type: HalfFloatType,
      depthBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    });
    // Shaders can read only sixteen textures, so maps that belong together share one.
    this.shadowTarget = tools.depthTarget(tools.shadowSize * 2, tools.shadowSize * 2);
    this.lampTarget = tools.depthTarget(LAMP_MAP * 2, LAMP_MAP);
    this.floor = new Floor(tools.shared, tools.floorSize);
    // Shaders read every map, so each one has to exist before the first frame.
    for (const target of [this.shadowTarget, this.lampTarget]) {
      tools.renderer.setRenderTarget(target);
      tools.renderer.clear(true, true, false);
    }
    this.own = {
      uShadow: this.shadowTarget.depthTexture,
      uShadowMatrix: SHADOW_HALVES.map(() => new Matrix4()),
      uShadowTexel: new Vector4(),
      uPools: this.poolTarget.texture,
      uPoolArea: new Vector4(),
      uLampPosition: new Vector4(),
      uLampMatrix: new Matrix4(),
      uLampShadow: this.lampTarget.depthTexture,
      uLampBackMatrix: new Matrix4(),
      uFloor: this.floor.target.texture,
      uFloorTiles: this.floor.tiles,
      uWorn: null as CanvasTexture | null,
      uWornArea: new Vector2(1, 0),
      uLit: null as DataTexture | null,
      uPlaces: null as DataTexture | null,
      uFirstGuest: 0,
      uGlow: Array.from({ length: GLOWS }, () => new Vector4()),
      uGlowLight: Array.from({ length: GLOWS }, () => new Vector3()),
      uSeaLamp: new Float32Array(SEA_LAMPS * 4),
      uSeaLampLight: new Float32Array(SEA_LAMPS * 4),
      uSeaLamps: 0,
    };
    this.setLights(this.lights, null);
  }

  /** Makes this town the one that everything drawn from now on belongs to. */
  hold(): void {
    for (const [name, value] of Object.entries(this.own)) this.tools.shared[name]!.value = value;
    // Each kind of group shares its parent only with the same groups of the other town.
    for (const group of [this.solids, this.depths, this.lines])
      for (const one of group.parent?.children ?? []) one.visible = one === group;
  }

  /** Takes everything away. */
  clear(): void {
    this.setTraffic([]);
    this.setSettlement(
      [],
      [],
      () => 0,
      () => 0,
    );
    this.setLights(new Float32Array(0), null);
  }

  /** The next frame draws everything anew that was drawn once, also what the graphics card lost. */
  forget(): void {
    this.copiesStale = true;
    this.shadowsStale = true;
    this.poolsStale = true;
    this.lampStale = true;
    this.floor.forget();
    this.driftsStale = true;
  }

  private heapDrifts(world: WorldData): void {
    this.driftsStale = false;
    for (const mesh of this.drifts) {
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
    this.drifts = [];
    const standing = this.placements.filter((_, row) => (this.grown[row] ?? 0) > 0.6);
    const geometry = buildDrifts(world, standing);
    if (!geometry) return;
    const { terrain, shore, terrainDepth } = this.tools.materials;
    this.drifts = [world.sea ? shore : terrain, terrainDepth].map(
      (material) => new Mesh(geometry, material),
    );
    this.solids.add(this.drifts[0]!);
    this.depths.add(this.drifts[1]!);
    for (const mesh of this.drifts) mesh.matrixAutoUpdate = false;
    this.shadowsStale = true;
  }

  /** Points the star. The shadow maps are redrawn only when it has moved. */
  setStar(direction: Vector3): void {
    this.star.copy(direction);
    this.shadowsStale = true;
  }

  /** Brings the maps of this town up to date. Call `hold` first. */
  prepare(world: WorldData, eye: Vector3, ahead: Vector3): void {
    if (this.walksStale && !world.look.cloudWorld) {
      this.walksStale = false;
      const there = this.paths.filter((path) => (this.grown[path.placement] ?? 0) > 0.2);
      const standing = this.placements.filter((_, row) => (this.grown[row] ?? 0) > 0.6);
      this.floor.setWalks(standing, there, world.surface.footing);
    }
    if (this.driftsStale) this.heapDrifts(world);
    if (!world.look.cloudWorld) this.floor.prepare(this.tools.renderer, eye, ahead);
    if (this.copiesStale) this.arrangeCopies();
    if (this.shadowsStale && world.look.star) this.renderShadows(world);
    else if (this.nearShadowsStale && world.look.star) this.renderShadows(world, 2);
    this.nearShadowsStale = false;
    if (this.poolsStale) this.buildPools();
    if (this.lampStale) this.renderLamp();
    if (this.seaLampsStale && world.sea) this.gatherSeaLamps(world.front);
  }

  /** Chooses how exactly everything is drawn for this eye. `perRadian` is in device pixels. */
  choose(camera: PerspectiveCamera, perRadian: number): void {
    this.copies.choose(camera, perRadian);
    this.traffic.choose(camera, perRadian);
  }

  /** Places the objects. Rows of `growth`, `wear`, and `marks` match `placements`. */
  setSettlement(
    placements: readonly Placement[],
    paths: readonly WornPath[],
    growth: (row: number) => number,
    wear: (row: number) => number,
    marks: (row: number) => number = () => 0,
  ): void {
    this.placements = placements;
    this.grown = placements.map((_, row) => growth(row));
    this.worn = placements.map((_, row) => wear(row));
    this.marks = placements.map((_, row) => marks(row));
    this.reach = 0;
    this.town = 0;
    placements.forEach((p, row) => {
      if (this.grown[row]! <= 0) return;
      const away = Math.hypot(p.x, p.z);
      this.reach = Math.max(this.reach, away);
      if (p.kind !== 'boulder' && p.kind !== 'spoil-heap' && p.kind !== 'stone')
        this.town = Math.max(this.town, away);
    });
    this.paths = paths;
    this.drawGround();
    this.walksStale = true;
    this.driftsStale = true;
    this.copiesStale = true;
    this.shadowsStale = true;
    this.poolsStale = true;
    this.lampStale = true;
  }

  /** Changes how things look, but not their shape: their colors, and the plants in the beds. */
  setWear(wear: readonly number[]): void {
    if (wear.every((value, row) => value === this.worn[row])) return;
    this.worn = [...wear];
    this.copiesStale = true;
  }

  /** Hands every copy to the graphics card. */
  private arrangeCopies(): void {
    this.copiesStale = false;
    this.copyOf.clear();
    const turn = new Quaternion();
    const copies: Copy[] = [];
    this.placements.forEach((p, row) => {
      // The heap grows every day, so it comes with what moves.
      if (this.grown[row]! <= 0 || p.kind === 'spoil-heap') return;
      const grown = clamp(this.grown[row]!, 0.02, 1);
      const random = new RandomStream('tone', p.structure ?? row);
      this.copyOf.set(row, copies.length);
      copies.push({
        model: objectModel(p.kind, p.variant),
        matrix: new Matrix4().compose(
          new Vector3(p.x, p.y, p.z),
          turn.setFromEuler(new Euler(0, p.heading, p.roll ?? 0, 'YXZ')),
          new Vector3(p.scale, p.scale * grown, p.scale),
        ),
        state: [
          row,
          this.worn[row]!,
          random.uniform(),
          p.dyes ?? random.between(0.9, 1.06) + TONE_ROOM * this.marks[row]!,
        ],
        scale: p.scale,
        motion: this.acts.get(row) ?? p.motion,
      });
    });
    this.copies.set(copies);
  }

  /**
   * Lets what stands in the settlement move: doors, rotors, people in their rooms. Rows are those
   * of `setSettlement`. What is left out stands still again. Cheap enough for every frame.
   */
  act(acts: ReadonlyMap<number, Movement>, shadows = true): void {
    const before = this.acts;
    this.acts = acts;
    if (this.copiesStale) return;
    for (const row of new Set([...before.keys(), ...acts.keys()])) {
      const number = this.copyOf.get(row);
      if (number !== undefined)
        this.copies.move(number, acts.get(row) ?? this.placements[row]!.motion);
    }
    if (shadows && before.size + acts.size > 0 && this.star.y > 0) this.nearShadowsStale = true;
  }

  /** See `Copies.chooseCasters`. */
  private chooseCasters(camera: Camera, least: number, texel: number): void {
    this.copies.chooseCasters(camera, least, texel);
    this.traffic.chooseCasters(camera, least, texel);
  }

  /** Places what moves outside. Cheap enough for every frame, except for the shadows. */
  setTraffic(placements: readonly Placement[], shadows = true): void {
    const upright = new Vector3(0, 1, 0);
    const turn = new Quaternion();
    const copies = placements.map((p): Copy => ({
      model: objectModel(p.kind, p.variant),
      matrix: new Matrix4().compose(
        new Vector3(p.x, p.y, p.z),
        turn.setFromAxisAngle(upright, p.heading),
        new Vector3().setScalar(p.scale),
      ),
      state: [this.placements.length + (p.dark ? 1 : 0), p.neglect ?? 0, 0.5, p.dug ? 2 : 1],
      scale: p.scale,
      motion: p.motion,
    }));
    this.traffic.set(copies);
    if (shadows && this.star.y > 0) this.nearShadowsStale = true;
  }

  /** Clears the frost around whatever is warm. */
  setWarmth(rings: readonly Ring[]): void {
    const same = ({ x, z, radius }: Ring, i: number): boolean => {
      const old = this.rings[i];
      return old?.x === x && old.z === z && old.radius === radius;
    };
    if (rings.length === this.rings.length && rings.every(same)) return;
    this.rings = rings;
    this.drawGround();
  }

  /**
   * Draws a small map that lies on the ground around the settlement: paths in red, and in green how
   * warm the ground is.
   */
  private drawGround(): void {
    const { rings } = this;
    const shown = this.paths.filter((path) => (this.grown[path.placement] ?? 0) > 0.2);
    const area = this.own.uWornArea;
    if (shown.length + rings.length === 0) {
      area.set(1, 0);
      return;
    }
    const size = 1024;
    let half = 120;
    for (const { points } of shown)
      for (const value of points) half = Math.max(half, Math.abs(value) + 20);
    half = Math.min(half, 420);
    // Reactors and wells stand farther out than any path leads.
    for (const { x, z, radius } of rings)
      half = Math.max(half, Math.max(Math.abs(x), Math.abs(z)) + radius * RING_FADES[1]);
    half = Math.min(half, 640);
    const canvas = (this.wornCanvas ??= Object.assign(document.createElement('canvas'), {
      width: size,
      height: size,
    }));
    const context = canvas.getContext('2d')!;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalCompositeOperation = 'source-over';
    context.fillStyle = '#000';
    context.fillRect(0, 0, size, size);
    context.setTransform(size / 2 / half, 0, 0, size / 2 / half, size / 2, size / 2);
    context.globalCompositeOperation = 'lighter';
    context.lineCap = 'round';
    context.lineJoin = 'round';
    for (const { points, width } of shown) {
      // Wide and faint, then narrow and clear. Shared stretches add up.
      for (const [wide, level] of [
        [width * 3.4, 0.07],
        [width * 1.7, 0.16],
        [width * 0.8, 0.22],
      ] as const) {
        context.strokeStyle = `rgba(255,0,0,${level})`;
        context.lineWidth = wide;
        context.beginPath();
        context.moveTo(points[0]!, points[1]!);
        for (let i = 2; i + 3 < points.length; i += 4)
          context.quadraticCurveTo(points[i]!, points[i + 1]!, points[i + 2]!, points[i + 3]!);
        context.stroke();
      }
    }
    // Where two rings meet, both warm the ground, so they join into one clearing.
    for (const { x, z, radius } of rings) {
      const far = radius * RING_FADES[1];
      const glow = context.createRadialGradient(x, z, radius * RING_FADES[0], x, z, far);
      glow.addColorStop(0, 'rgb(0,255,0)');
      glow.addColorStop(1, 'rgb(0,0,0)');
      context.fillStyle = glow;
      context.fillRect(x - far, z - far, 2 * far, 2 * far);
    }
    if (!this.wornTexture) {
      this.wornTexture = new CanvasTexture(canvas);
      this.wornTexture.flipY = false;
      this.wornTexture.generateMipmaps = true;
      this.wornTexture.minFilter = LinearMipmapLinearFilter;
      this.wornTexture.anisotropy = 8;
      this.own.uWorn = this.wornTexture;
    }
    this.wornTexture.needsUpdate = true;
    area.set(half, 1);
  }

  /** Sets the brightness of every window, and which one the eye travels to. */
  setLights(lights: Float32Array, target: TargetWindow | null): void {
    this.lights = Float32Array.from(lights);
    this.target = target;
    // What moves outside has no rows of its own. Behind all others, one row is lit and one dark.
    const rows = this.placements.length + 2;
    this.litTexture?.dispose();
    const data = new Uint16Array(rows * MAX_LAMPS);
    for (let i = 0; i < lights.length; i += 1) data[i] = DataUtils.toHalfFloat(lights[i]!);
    data.fill(DataUtils.toHalfFloat(1), (rows - 2) * MAX_LAMPS, (rows - 1) * MAX_LAMPS);
    this.litTexture = new DataTexture(data, MAX_LAMPS, rows, RedFormat, HalfFloatType);
    this.litTexture.needsUpdate = true;
    this.own.uLit = this.litTexture;
    this.placeLamps();
    this.buildSparks();
    this.buildGlows();
    this.seaLampsStale = true;
    this.poolsStale = true;
    this.lampStale = true;
    const center = target ? this.windowPosition(target) : new Vector3();
    if (center.distanceTo(this.shadowCenter) > 0.01) {
      this.shadowCenter.copy(center);
      this.shadowsStale = true;
    }
  }

  /** Tells people indoors where the lamps of their house are. */
  private placeLamps(): void {
    const first = this.placements.findIndex(({ host }) => host !== undefined);
    const hosted = first < 0 ? [] : this.placements.slice(first);
    const data = new Float32Array(Math.max(hosted.length, 1) * MAX_LAMPS * 4).fill(NO_ROOM);
    hosted.forEach(({ host }, row) => {
      const house = this.placements[host!]!;
      objectModel(house.kind, house.variant).lamps.forEach(({ at, room }, i) => {
        const { x, y, z } = this.toWorld(house, at);
        data.set([x, y, z, room], (row * MAX_LAMPS + i) * 4);
      });
    });
    this.lampPlaces?.dispose();
    this.lampPlaces = new DataTexture(
      data,
      MAX_LAMPS,
      data.length / MAX_LAMPS / 4,
      RGBAFormat,
      FloatType,
    );
    this.lampPlaces.needsUpdate = true;
    this.own.uPlaces = this.lampPlaces;
    this.own.uFirstGuest = Math.max(first, 0);
  }

  /** Middle of a window in the world. */
  windowPosition(target: TargetWindow): Vector3 {
    const p = this.placements[target.placement]!;
    return this.toWorld(p, this.windowOf(target).center);
  }

  /** The window that the light of a lamp falls out of. */
  private windowOf({ placement, slot }: TargetWindow): Opening {
    const p = this.placements[placement]!;
    const { lamps, windows } = objectModel(p.kind, p.variant);
    return windows.find(({ room }) => room === lamps[slot]!.room)!;
  }

  /** How bright a room is, with all lamps that burn in it. 1 is one ordinary lamp. */
  private roomLevel(row: number, model: ObjectModel, room: number): number {
    let level = 0;
    model.lamps.forEach((lamp, i) => {
      if (lamp.room === room) level += this.lights[row * MAX_LAMPS + i] ?? 0;
    });
    // Eyes take two lamps in a window for a little more light than one.
    return level > 1 ? 1 + 0.35 * Math.log(level) : level;
  }

  private toWorld(p: Placement, local: readonly [number, number, number]): Vector3 {
    const s = Math.sin(p.heading);
    const c = Math.cos(p.heading);
    return new Vector3(
      p.x + p.scale * (c * local[0] + s * local[2]),
      p.y + p.scale * local[1],
      p.z + p.scale * (-s * local[0] + c * local[2]),
    );
  }

  private *litWindows(): Generator<{
    row: number;
    window: Opening;
    level: number;
    center: Vector3;
    heading: number;
    area: number;
    height: number;
    color: Rgb;
  }> {
    for (let row = 0; row < this.placements.length; row += 1) {
      const p = this.placements[row]!;
      const model = objectModel(p.kind, p.variant);
      for (let slot = 0; slot < model.windows.length; slot += 1) {
        const w = model.windows[slot]!;
        const level = this.roomLevel(row, model, w.room);
        if (level <= 0) continue;
        yield {
          row,
          window: w,
          level,
          center: this.toWorld(p, w.center),
          heading: p.heading + w.heading,
          area: w.width * w.height * p.scale * p.scale,
          height: w.center[1] * p.scale,
          color: p.kind === 'greenhouse' ? [0.95, 1, 0.8] : [1, 1, 1],
        };
      }
    }
  }

  /** Beacons of masts that nobody feeds any more. */
  private beacons(): Vector3[] {
    return this.placements.flatMap((p, row) =>
      p.kind === 'mast' && (this.lights[row * MAX_LAMPS] ?? 0) <= 0
        ? [this.toWorld(p, [0, objectModel(p.kind, p.variant).height, 0])]
        : [],
    );
  }

  private buildSparks(): void {
    this.sparks?.geometry.dispose();
    this.sparks?.removeFromParent();
    const positions: number[] = [];
    const facings: number[] = [];
    const tints: number[] = [];
    // The beacon on the mast has its own small source, so it outlives the people.
    for (const at of this.beacons()) {
      positions.push(at.x, at.y + 0.1, at.z);
      facings.push(0, 0, 0, 6);
      tints.push(0.8, 0.17, 0.11);
    }
    for (const w of this.litWindows()) {
      const n = new Vector3(Math.sin(w.heading), 0, Math.cos(w.heading));
      const at = w.center.clone().addScaledVector(n, 0.4);
      positions.push(at.x, at.y + 0.1, at.z);
      facings.push(n.x, n.y, n.z, Math.min(w.area, 6));
      const strength = Math.min(1.3, 0.55 + 0.45 * w.level) * (w.area < 1 ? 0.75 : 1);
      tints.push(w.color[0] * strength, w.color[1] * strength, w.color[2] * strength);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('facing', new BufferAttribute(new Float32Array(facings), 4));
    geometry.setAttribute('tint', new BufferAttribute(new Float32Array(tints), 3));
    this.sparks = new Points(geometry, this.tools.materials.sparks);
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 20;
    this.solids.add(this.sparks);
  }

  /** Gathers lit windows into a few soft lamps that light the air. */
  private buildGlows(): void {
    const windows = [...this.litWindows()];
    const glow = this.own.uGlow;
    const glowLight = this.own.uGlowLight;
    glowLight.forEach((light) => light.set(0, 0, 0));
    if (windows.length === 0) {
      const beacon = this.beacons()[0];
      if (!beacon) return;
      glow[0]!.set(beacon.x, beacon.y, beacon.z, 14);
      glowLight[0]!.set(...BEACON_LIGHT).multiplyScalar(0.35);
      return;
    }
    // A few rounds of k-means, started from windows that lie far apart.
    const centers: Vector3[] = [windows[0]!.center.clone()];
    while (centers.length < Math.min(GLOWS, windows.length)) {
      let far = windows[0]!;
      let farthest = -1;
      for (const w of windows) {
        const d = Math.min(...centers.map((c) => c.distanceToSquared(w.center)));
        if (d > farthest) {
          farthest = d;
          far = w;
        }
      }
      centers.push(far.center.clone());
    }
    const owner = new Array<number>(windows.length).fill(0);
    for (let round = 0; round < 8; round += 1) {
      windows.forEach((w, i) => {
        let best = Infinity;
        centers.forEach((c, k) => {
          const d = c.distanceToSquared(w.center);
          if (d < best) {
            best = d;
            owner[i] = k;
          }
        });
      });
      centers.forEach((c, k) => {
        const mine = windows.filter((_, i) => owner[i] === k);
        if (mine.length === 0) return;
        c.set(0, 0, 0);
        for (const w of mine) c.addScaledVector(w.center, 1 / mine.length);
      });
    }
    centers.forEach((c, k) => {
      const mine = windows.filter((_, i) => owner[i] === k);
      if (mine.length === 0) return;
      let spread = 0;
      const sum = glowLight[k]!;
      for (const w of mine) {
        spread += w.center.distanceToSquared(c) / mine.length;
        const strength = Math.min(w.area, 6) * w.level;
        sum.add(vector(w.color, strength));
      }
      // The blue of the night would turn a pale halo gray, so it is a little warmer than its lamps.
      sum.multiply(new Vector3(1.1, 0.8, 0.45));
      glow[k]!.set(c.x, c.y + 6, c.z, 26 + Math.sqrt(spread) * 0.9);
    });
  }

  /**
   * Picks the lamps that lie on the water. Windows close to each other share a path, the more so
   * the farther they stand from the water, until no more are left than the shader can hold.
   */
  private gatherSeaLamps(front: number): void {
    this.seaLampsStale = false;
    const windows = [...this.litWindows()].map((w): SeaLamp => {
      const area = Math.min(w.area, 6);
      const color = vector(w.color);
      return { center: w.center, color, area: area * w.level, single: area, heading: w.heading };
    });
    for (const at of windows.length > 0 ? [] : this.beacons()) {
      const color = new Vector3(...BEACON_LIGHT).multiplyScalar(0.12);
      windows.push({ center: at, color, area: 0.2, single: 0.2, heading: NO_ROOM });
    }
    const ahead = ({ center }: SeaLamp): number =>
      center.x * Math.sin(front) + center.z * Math.cos(front);
    const first = Math.max(...windows.map(ahead));
    windows.sort((a, b) => ahead(b) - ahead(a));
    let groups = windows;
    for (let near = 3; groups.length > SEA_LAMPS; near *= 1.35) {
      groups = [];
      for (const one of windows) {
        const reach = near * (1 + (first - ahead(one)) / 60);
        const group = groups.find(
          (g) => Math.cos(g.heading - one.heading) > 0.4 && g.center.distanceTo(one.center) < reach,
        );
        if (!group) {
          groups.push({ ...one, center: one.center.clone(), color: one.color.clone() });
          continue;
        }
        const share = one.area / (group.area + one.area);
        group.center.lerp(one.center, share);
        group.color.lerp(one.color, share);
        group.area += one.area;
        // Beyond this, no way of merging would help: the rest faces all sides.
        if (near > 2000) group.heading = NO_ROOM;
      }
      if (near > 4000) groups.length = Math.min(groups.length, SEA_LAMPS);
    }
    this.seaLamps = groups;
  }

  /**
   * Lays the lamps on the water for an eye. Far windows are drawn as points larger than they are,
   * so their paths have to be as bright as those points. `perRadian` is in device pixels. By day,
   * when it is not `dark`, there are no paths.
   */
  mirrorLamps(dark: boolean, eye: Vector3, perRadian: number, pixelRatio: number): void {
    const { uSeaLamp, uSeaLampLight } = this.own;
    this.own.uSeaLamps = dark ? this.seaLamps.length : 0;
    if (!dark) return;
    this.seaLamps.forEach(({ center, color, area, single, heading }, i) => {
      const pixels = (single * perRadian * perRadian) / center.distanceToSquared(eye);
      const spark = SPARK_WIDTH * SPARK_WIDTH * pixelRatio * pixelRatio;
      const drawn = 0.72 * spark * Math.pow(Math.min(pixels / spark, 1), 0.17);
      const boost = clamp(drawn / Math.max(pixels, 1e-6), 1, 400);
      uSeaLamp.set([center.x, center.y, center.z, area * boost], i * 4);
      uSeaLampLight.set([color.x, color.y, color.z, heading], i * 4);
    });
  }

  private buildPools(): void {
    const spots: number[] = [];
    const lights: number[] = [];
    let reach = 60;
    for (const w of this.litWindows()) {
      if (w.height > 12 || w.height < 0) continue;
      // The real lamp behind the target window lights the ground there.
      if (this.target && w.row === this.target.placement && w.window === this.windowOf(this.target))
        continue;
      // A whole greenhouse glows, not only its windows.
      const wide = this.placements[w.row]!.kind === 'greenhouse' ? 4 : 1;
      const far = 13 + w.height * 4.5 + wide * 2;
      spots.push(w.center.x, w.center.z, w.heading, far);
      const strength = w.level * Math.min(w.area, 5) * 1.5 * wide;
      lights.push(
        w.color[0] * strength,
        w.color[1] * strength,
        w.color[2] * strength,
        w.height + 0.4,
      );
      reach = Math.max(reach, Math.abs(w.center.x) + far, Math.abs(w.center.z) + far);
    }
    // The last light of a dead town catches the roofs around the mast.
    for (const at of lights.length > 0 ? [] : this.beacons()) {
      const far = 95;
      spots.push(at.x, at.z, 0, far);
      lights.push(...BEACON_LIGHT.map((c) => c * BEACON_POOL), -2);
      reach = Math.max(reach, Math.abs(at.x) + far, Math.abs(at.z) + far);
    }
    for (const [row, p] of this.placements.entries()) {
      if ((this.grown[row] ?? 0) <= 0.3) continue;
      if (!CASTS_SHADE.has(p.kind)) continue;
      const model = objectModel(p.kind, p.variant);
      const banked = p.kind === 'house' && p.variant < CRATES ? 0.62 : 0.94;
      spots.push(p.x, p.z, p.heading, Math.hypot(model.width, model.depth) * 0.5 + 6);
      // A bare floor takes hardly any sky from the ground around it.
      const open = isTakenApart(this.marks[row] ?? 0) ? 0.75 * wreckIn(this.worn[row]!) : 0;
      lights.push(model.width * banked, model.depth * 0.94, open, -1);
      reach = Math.max(reach, Math.abs(p.x) + 40, Math.abs(p.z) + 40);
    }
    reach = Math.min(reach, 900);
    this.own.uPoolArea.set(0, 0, reach, 0);
    this.poolMesh?.geometry.dispose();
    this.poolMesh?.removeFromParent();
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute(
      'corner',
      new BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2),
    );
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('spot', new InstancedBufferAttribute(new Float32Array(spots), 4));
    geometry.setAttribute('light', new InstancedBufferAttribute(new Float32Array(lights), 4));
    geometry.instanceCount = spots.length / 4;
    this.poolMesh = new Mesh(geometry, this.tools.materials.pools);
    this.poolMesh.frustumCulled = false;
    this.poolScene.add(this.poolMesh);
    this.tools.renderer.setRenderTarget(this.poolTarget);
    this.tools.renderer.setClearColor(0x000000, 0);
    this.tools.renderer.clear(true, false, false);
    this.tools.renderer.render(this.poolScene, FLAT);
    this.poolsStale = false;
  }

  /** Draws what casts shadows into one square of a texture, and leaves the others as they are. */
  private drawDepths(
    target: WebGLRenderTarget,
    column: number,
    row: number,
    size: number,
    camera: Camera,
  ): void {
    for (const area of [target.viewport, target.scissor])
      area.set(column * size, row * size, size, size);
    target.scissorTest = true;
    this.tools.renderer.setRenderTarget(target);
    this.tools.renderer.clear(true, true, false);
    this.tools.renderer.render(this.tools.shadows, camera);
  }

  private renderShadows(world: WorldData, maps: number = SHADOW_HALVES.length): void {
    const matrices = this.own.uShadowMatrix;
    const texels = this.own.uShadowTexel;
    const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    const relief = world.look.relief * 2.4;
    SHADOW_HALVES.slice(0, maps).forEach((half, i) => {
      const camera = new OrthographicCamera(-half, half, half, -half, 0, 1);
      const center = i === 0 ? this.shadowCenter : new Vector3();
      const back = Math.min(half * 3 + relief, half * 3 + 2600);
      camera.position.copy(center).addScaledVector(this.star, back);
      camera.up.set(0, Math.abs(this.star.y) > 0.95 ? 0 : 1, Math.abs(this.star.y) > 0.95 ? 1 : 0);
      camera.lookAt(center);
      camera.near = 0;
      camera.far = back * 2;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      matrices[i]!.copy(bias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      texels.setComponent(i, (2 * half) / this.tools.shadowSize);
      // The widest map is for hills, unless the town grows out of the one before it.
      const coarse = i === 3 && this.town < SHADOW_HALVES[2]! * 0.75 ? 6 : 2.5;
      const texel = texels.getComponent(i);
      this.chooseCasters(camera, texel * coarse, texel);
      this.drawDepths(this.shadowTarget, i & 1, i >> 1, this.tools.shadowSize, camera);
    });
    if (maps === SHADOW_HALVES.length) this.shadowsStale = false;
  }

  /** Draws what the lamp in the target room sees, so that its light falls out in the right shape. */
  private renderLamp(): void {
    this.lampStale = false;
    const lampPosition = this.own.uLampPosition;
    lampPosition.set(0, 0, 0, 0);
    if (!this.target) return;
    const p = this.placements[this.target.placement]!;
    const model = objectModel(p.kind, p.variant);
    const window = this.windowOf(this.target);
    const level = this.roomLevel(this.target.placement, model, window.room);
    const lamp = this.toWorld(p, model.lamps[this.target.slot]!.at);
    const heading = p.heading + window.heading;
    lampPosition.set(lamp.x, lamp.y, lamp.z, level * 34);
    this.tools.ground.visible = false;
    const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    const look = (way: 1 | -1, matrix: Matrix4, angle: number, far: number): void => {
      const camera = new PerspectiveCamera(angle, 1, 0.3, far);
      camera.position.copy(lamp);
      camera.lookAt(
        lamp.clone().add(new Vector3(Math.sin(heading) * way, -0.42, Math.cos(heading) * way)),
      );
      camera.updateMatrixWorld();
      matrix.copy(bias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      this.chooseCasters(camera, 0, 0.02);
      this.drawDepths(this.lampTarget, way === 1 ? 0 : 1, 0, LAMP_MAP, camera);
    };
    look(1, this.own.uLampMatrix, 128, LAMP_REACH);
    look(-1, this.own.uLampBackMatrix, 146, 8);
    this.tools.ground.visible = true;
  }
}
