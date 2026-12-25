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
} from 'three';
import { clamp, smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import { Copies, type Copy, type ModelMaterials } from './copies.ts';
import type { Look, Rgb } from './look.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import { MAX_LAMPS, type ObjectModel, type Opening } from './objects/model.ts';
import type { WornPath } from './paths.ts';
import { planTraces, type HouseFoot } from './traces.ts';
import type { Placement } from './settlement.ts';
import { HOME_LAMPS } from './windows.ts';
import type { WorldData } from './world.ts';

/** Half the width of each shadow map, in meters. */
const SHADOW_HALVES = [15, 120, 700, 6500];
/** How far the lamp of the target room is followed, in meters. */
const LAMP_REACH = 80;
/** Color and strength of a beacon that still burns over a dead town. */
const BEACON_LIGHT: readonly [number, number, number] = [9, 1.5, 0.9];
/** How much of that light reaches the ground below the mast. */
const BEACON_POOL = 0.0035;
/** Radius of the gap in the clouds through which the star shines on the target window, in meters. */
const GAP_METERS = 24;
/** Number of soft lamps that light the air. The shaders count on it. */
const GLOWS = 6;
/** Things that hang in the air, stand indoors, or are too slim take no sky light from the ground. */
const CASTS_SHADE = {
  has: (kind: ObjectKind): boolean =>
    kind !== 'lifting-envelope' &&
    kind !== 'platform' &&
    kind !== 'mast' &&
    kind !== 'person' &&
    kind !== 'landing-pad' &&
    kind !== 'spoil-heap' &&
    kind !== 'boulder',
};

/** Light that a drawn curtain lets out, and what other rooms of the target house and its porch get. */
const CURTAIN = 0.42;
const BESIDE = 0.6;
const PORCH = 0.1;

/** Width of a map for the lamp behind the target window, in texels. */
const LAMP_MAP = 1024;
/** Half the width of the ground around the target house whose marks are drawn, how far its middle
 * lies in front of the house, and texels across it. */
const TRACE_HALF = 13;
const TRACE_AHEAD = 4;
const TRACE_MAP = 2048;
/** How far ropes and the porch of a house reach out at each end, in meters. */
const ROPES_METERS = 1.4;
/** Marks a lamp that an object does not have. */
export const NO_ROOM = 99;
/** Looks straight at a square, for maps that are not seen from anywhere. */
const FLAT = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

export interface TargetWindow {
  placement: number;
  slot: number;
}

/** What a town needs from the stage that it stands on. */
export interface StageTools {
  renderer: WebGLRenderer;
  /** The uniforms that every material reads. */
  shared: Record<string, IUniform>;
  materials: { pools: RawShaderMaterial; sparks: RawShaderMaterial; traces: RawShaderMaterial };
  materialsFor: (model: ObjectModel) => ModelMaterials;
  depthTarget: (width: number, height: number) => WebGLRenderTarget;
  shadowSize: number;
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
  /** Distance of the farthest building from the middle, in meters. */
  private town = 0;
  /** Height of the lowest ground under the settlement, in meters. */
  private bottom = 0;
  /** Half the width of the settlement, in meters. */
  reach = 0;
  private lights = new Float32Array(0);
  private target: TargetWindow | null = null;
  private litTexture: DataTexture | null = null;
  private lampPlaces: DataTexture | null = null;
  private wornCanvas: HTMLCanvasElement | null = null;
  private wornTexture: CanvasTexture | null = null;
  private sparks: Points | null = null;
  private readonly poolScene = new Scene();
  private poolMesh: Mesh | null = null;
  private readonly poolTarget: WebGLRenderTarget;
  private readonly traceTarget: WebGLRenderTarget;
  private paths: readonly WornPath[] = [];
  private tracesStale = true;
  /**
   * The maps for the star, two by two, and the two for the lamp, side by side. Real graphics cards
   * often read no more than 16 images in one step, so maps share one wherever they can.
   */
  private readonly shadowTarget: WebGLRenderTarget;
  private readonly lampTarget: WebGLRenderTarget;
  private readonly shadowCenter = new Vector3();
  private readonly star = new Vector3(0, 1, 0);
  private copiesStale = true;
  private shadowsStale = true;
  /** Something small has moved close to the settlement. */
  private nearShadowsStale = false;
  private poolsStale = true;
  private lampStale = true;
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
    this.traceTarget = new WebGLRenderTarget(TRACE_MAP, TRACE_MAP, {
      type: HalfFloatType,
      depthBuffer: false,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: true,
    });
    this.shadowTarget = tools.depthTarget(tools.shadowSize * 2, tools.shadowSize * 2);
    this.lampTarget = tools.depthTarget(LAMP_MAP * 2, LAMP_MAP);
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
      uTrace: this.traceTarget.texture,
      uTraceArea: new Vector4(),
      uHouse: new Vector4(),
      uHouseSize: new Vector2(),
      uPane: new Vector4(),
      uLampPosition: new Vector4(),
      uLampMatrix: new Matrix4(),
      uLampShadow: this.lampTarget.depthTexture,
      uLampBackMatrix: new Matrix4(),
      uLampFloor: new Vector4(),
      uGaze: new Vector4(),
      uWorn: null as CanvasTexture | null,
      uWornArea: new Vector2(1, 0),
      uLit: null as DataTexture | null,
      uPlaces: null as DataTexture | null,
      uFirstGuest: 0,
      uGlow: Array.from({ length: GLOWS }, () => new Vector4()),
      uGlowLight: Array.from({ length: GLOWS }, () => new Vector3()),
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
    this.tracesStale = true;
  }

  /** Points the star. The shadow maps are redrawn only when it has moved. */
  setStar(direction: Vector3): void {
    this.star.copy(direction);
    this.shadowsStale = true;
  }

  /** Whether clouds are thick and broken enough to leave patches of light on the ground, 0 to 1. */
  broken({ cloud, cloudWorld }: Look): number {
    if (cloudWorld) return 0;
    return smoothstep(0.2, 0.5, cloud.coverage) * smoothstep(0.6, 2.4, cloud.opticalDepth);
  }

  /**
   * Brings the maps of this town up to date for an eye between the ground, 0, and orbit, 1. From
   * up there nobody sees a single patch of light. Call `hold` first.
   */
  prepare(world: WorldData, height = 0): void {
    this.own.uGaze.w = this.broken(world.look) * (1 - height);
    if (this.copiesStale) this.arrangeCopies();
    if (this.shadowsStale && world.look.star) this.renderShadows(world);
    else if (this.nearShadowsStale && world.look.star) this.renderShadows(world, 2);
    this.nearShadowsStale = false;
    if (this.poolsStale) this.buildPools();
    if (this.tracesStale) this.pressTraces(world);
    if (this.lampStale) this.renderLamp();
  }

  /** Chooses how exactly everything is drawn for this eye. `perRadian` is in device pixels. */
  choose(camera: PerspectiveCamera, perRadian: number): void {
    this.copies.choose(camera, perRadian);
    this.traffic.choose(camera, perRadian);
  }

  /** Places the objects. Rows of `growth` and `wear` match `placements`. */
  setSettlement(
    placements: readonly Placement[],
    paths: readonly WornPath[],
    growth: (row: number) => number,
    wear: (row: number) => number,
  ): void {
    this.placements = placements;
    this.grown = placements.map((_, row) => growth(row));
    this.worn = placements.map((_, row) => wear(row));
    this.reach = 0;
    this.town = 0;
    placements.forEach((p, row) => {
      if (this.grown[row]! <= 0) return;
      const away = Math.hypot(p.x, p.z);
      this.reach = Math.max(this.reach, away);
      if (p.kind !== 'boulder' && p.kind !== 'spoil-heap') this.town = Math.max(this.town, away);
    });
    this.paths = paths;
    this.drawPaths(paths);
    this.tracesStale = true;
    this.copiesStale = true;
    this.shadowsStale = true;
    this.poolsStale = true;
    this.lampStale = true;
  }

  /** Hands every copy to the graphics card. */
  private arrangeCopies(): void {
    this.copiesStale = false;
    this.bottom = 0;
    const upright = new Vector3(0, 1, 0);
    const turn = new Quaternion();
    const copies = this.placements.flatMap((p, row): Copy[] => {
      // The heap grows every day, so it comes with what moves.
      if (this.grown[row]! <= 0 || p.kind === 'spoil-heap') return [];
      // Loose rocks lie far out, up on slopes and down in hollows.
      if (p.kind !== 'boulder') this.bottom = Math.min(this.bottom, p.y);
      const grown = clamp(this.grown[row]!, 0.02, 1);
      const random = new RandomStream('tone', p.structure ?? row);
      return [
        {
          model: objectModel(p.kind, p.variant),
          matrix: new Matrix4().compose(
            new Vector3(p.x, p.y, p.z),
            turn.setFromAxisAngle(upright, p.heading),
            new Vector3(p.scale, p.scale * grown, p.scale),
          ),
          state: [row, this.worn[row]!, random.uniform(), random.between(0.9, 1.06)],
          scale: p.scale,
        },
      ];
    });
    this.copies.set(copies, this.shadowCenter);
  }

  /** See `Copies.chooseCasters`. */
  private chooseCasters(limit: number, stretch: number, least: number, texel: number): void {
    this.copies.chooseCasters(limit, stretch, least, texel, this.bottom);
    this.traffic.chooseCasters(limit, stretch, least, texel, this.bottom);
  }

  /** Places what moves outside. Cheap enough for every frame, except for the shadows. */
  setTraffic(placements: readonly Placement[], shadows = true): void {
    const upright = new Vector3(0, 1, 0);
    const ahead = new Vector3(0, 0, 1);
    const turn = new Quaternion();
    const roll = new Quaternion();
    const copies = placements.map((p): Copy => ({
      model: objectModel(p.kind, p.variant),
      matrix: new Matrix4().compose(
        new Vector3(p.x, p.y, p.z),
        turn
          .setFromAxisAngle(upright, p.heading)
          .multiply(roll.setFromAxisAngle(ahead, p.roll ?? 0)),
        new Vector3().setScalar(p.scale),
      ),
      state: [0, 0, 0.5, 1],
      scale: p.scale,
    }));
    this.traffic.set(copies, this.shadowCenter);
    if (shadows && this.star.y > 0) this.nearShadowsStale = true;
  }

  /** Draws the paths into a small map that lies on the ground around the settlement. */
  private drawPaths(paths: readonly WornPath[]): void {
    const shown = paths.filter((path) => (this.grown[path.placement] ?? 0) > 0.2);
    const area = this.own.uWornArea;
    if (shown.length === 0) {
      area.set(1, 0);
      return;
    }
    const size = 1024;
    let half = 120;
    for (const { points } of shown)
      for (const value of points) half = Math.max(half, Math.abs(value) + 20);
    half = Math.min(half, 420);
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
        [width * 3.4, 0.09],
        [width * 1.7, 0.2],
        [width * 0.9, 0.36],
      ] as const) {
        context.strokeStyle = `rgba(255,255,255,${level})`;
        context.lineWidth = wide;
        context.beginPath();
        context.moveTo(points[0]!, points[1]!);
        for (let i = 2; i + 3 < points.length; i += 4)
          context.quadraticCurveTo(points[i]!, points[i + 1]!, points[i + 2]!, points[i + 3]!);
        context.stroke();
      }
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
    this.drawCurtains();
    const rows = Math.max(this.placements.length, 1);
    this.litTexture?.dispose();
    const data = new Uint16Array(rows * MAX_LAMPS);
    for (let i = 0; i < lights.length; i += 1) data[i] = DataUtils.toHalfFloat(this.lights[i]!);
    this.litTexture = new DataTexture(data, MAX_LAMPS, rows, RedFormat, HalfFloatType);
    this.litTexture.needsUpdate = true;
    this.own.uLit = this.litTexture;
    this.placeLamps();
    this.buildSparks();
    this.buildGlows();
    this.poolsStale = true;
    this.lampStale = true;
    const center = target ? this.windowPosition(target) : new Vector3();
    this.own.uGaze.set(center.x, center.z, GAP_METERS, this.own.uGaze.w);
    if (center.distanceTo(this.shadowCenter) > 0.01) {
      this.shadowCenter.copy(center);
      this.tracesStale = true;
      this.copiesStale = true;
      this.shadowsStale = true;
    }
  }

  /**
   * One window stands open and the others have their curtains drawn, as people do at night. A
   * picture needs one light that counts, and a town at rest looks like this.
   */
  private drawCurtains(): void {
    if (!this.target) return;
    const { placement, slot } = this.target;
    const own = this.placements[placement]!;
    const { room } = objectModel(own.kind, own.variant).lamps[slot]!;
    this.placements.forEach((p, row) => {
      if (row === placement || p.host === placement) {
        const { lamps } = objectModel(own.kind, own.variant);
        for (let i = 0; i < MAX_LAMPS; i += 1)
          if (lamps[i]?.room !== room)
            this.lights[row * MAX_LAMPS + i]! *= i < HOME_LAMPS ? BESIDE : PORCH;
        return;
      }
      for (let i = 0; i < MAX_LAMPS; i += 1) this.lights[row * MAX_LAMPS + i]! *= CURTAIN;
    });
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
      const banked = p.kind === 'house' ? 0.62 : 0.94;
      spots.push(p.x, p.z, p.heading, Math.hypot(model.width, model.depth) * 0.5 + 6);
      lights.push(model.width * banked, model.depth * 0.94, 0, -1);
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

  private footOf(row: number): HouseFoot {
    const p = this.placements[row]!;
    const model = objectModel(p.kind, p.variant);
    const window = model.windows.reduce<Opening | null>(
      (best, w) => (best && best.width * best.height >= w.width * w.height ? best : w),
      null,
    );
    return {
      x: p.x,
      z: p.z,
      heading: p.heading,
      // Ropes and the porch stand out from the walls, and the ground lies free below them.
      width: Math.max(model.width - 2 * ROPES_METERS, 2) * p.scale,
      depth: 2 * Math.abs(window?.center[2] ?? model.depth / 2) * p.scale,
      window: (window?.center[0] ?? 0) * p.scale,
      door: (p.variant % 2 === 0 ? 1.95 : -1.95) * p.scale,
    };
  }

  /** Presses the marks of feet, wheels, and wind into the ground around the target house. */
  private pressTraces({ look }: WorldData): void {
    this.tracesStale = false;
    const area = this.own.uTraceArea;
    area.w = 0;
    this.own.uHouse.w = 0;
    if (!this.target || look.cloudWorld) return;
    const row = this.target.placement;
    const house = this.footOf(row);
    const middle = {
      x: house.x + Math.sin(house.heading) * TRACE_AHEAD,
      z: house.z + Math.cos(house.heading) * TRACE_AHEAD,
    };
    area.set(middle.x, middle.z, TRACE_HALF, 1);
    const pane = this.windowOf(this.target);
    const { scale } = this.placements[row]!;
    this.own.uPane.set(
      pane.center[0] * scale,
      this.windowPosition(this.target).y,
      (pane.width * scale) / 2,
      (pane.height * scale) / 2,
    );
    this.own.uHouse.set(house.x, house.z, house.heading, 1);
    this.own.uHouseSize.set(house.width, house.depth);
    const near = this.placements.flatMap((p, i) =>
      i !== row &&
      p.kind === 'house' &&
      this.grown[i]! >= 1 &&
      Math.max(Math.abs(p.x - middle.x), Math.abs(p.z - middle.z)) < TRACE_HALF + 12
        ? [this.footOf(i)]
        : [],
    );
    const ways = this.paths.filter((path) => (this.grown[path.placement] ?? 0) > 0.2);
    const key = `${look.key}/${this.placements[row]!.structure}`;
    const plan = planTraces(house, near, ways, look.footing, { ...middle, half: TRACE_HALF }, key);
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute(
      'corner',
      new BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2),
    );
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('spot', new InstancedBufferAttribute(plan.spots, 4));
    geometry.setAttribute('form', new InstancedBufferAttribute(plan.forms, 4));
    geometry.setAttribute('size', new InstancedBufferAttribute(plan.sizes, 2));
    geometry.instanceCount = plan.spots.length / 4;
    const mesh = new Mesh(geometry, this.tools.materials.traces);
    mesh.frustumCulled = false;
    const scene = new Scene();
    scene.add(mesh);
    this.tools.renderer.setRenderTarget(this.traceTarget);
    this.tools.renderer.setClearColor(0x000000, 0);
    this.tools.renderer.clear(true, false, false);
    this.tools.renderer.render(scene, FLAT);
    geometry.dispose();
  }

  /** Sends what is drawn next into one square of an image. */
  private drawInto(target: WebGLRenderTarget, x: number, y: number, size: number): void {
    target.viewport.set(x, y, size, size);
    target.scissor.set(x, y, size, size);
    target.scissorTest = true;
    this.tools.renderer.setRenderTarget(target);
  }

  private renderShadows(world: WorldData, maps: number = SHADOW_HALVES.length): void {
    const matrices = this.own.uShadowMatrix;
    const texels = this.own.uShadowTexel;
    const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    const relief = world.look.relief * 2.4;
    const { y } = this.star;
    const stretch = Math.sqrt(1 - y * y) / Math.max(y, 0.01);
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
      const middle = i === 0 ? 0 : Math.hypot(this.shadowCenter.x, this.shadowCenter.z);
      // The widest map is for hills, unless the town grows out of the one before it.
      const coarse = i === 3 && this.town < SHADOW_HALVES[2]! * 0.75 ? 6 : 2.5;
      const texel = texels.getComponent(i);
      this.chooseCasters(half * Math.SQRT2 + middle, stretch, texel * coarse, texel);
      const size = this.tools.shadowSize;
      this.drawInto(this.shadowTarget, (i & 1) * size, (i >> 1) * size, size);
      this.tools.renderer.clear(true, true, false);
      this.tools.renderer.render(this.tools.shadows, camera);
    });
    if (maps === SHADOW_HALVES.length) this.shadowsStale = false;
  }

  /** Draws what the lamp in the target room sees, so that its light falls out in the right shape. */
  private renderLamp(): void {
    this.lampStale = false;
    const lampPosition = this.own.uLampPosition;
    lampPosition.set(0, 0, 0, 0);
    this.own.uLampFloor.set(0, 0, 0, 0);
    if (!this.target) return;
    const p = this.placements[this.target.placement]!;
    const model = objectModel(p.kind, p.variant);
    const window = this.windowOf(this.target);
    const level = this.roomLevel(this.target.placement, model, window.room);
    const lamp = this.toWorld(p, model.lamps[this.target.slot]!.at);
    const heading = p.heading + window.heading;
    lampPosition.set(lamp.x, lamp.y, lamp.z, level * 90);
    const floor = this.windowPosition(this.target);
    const out = 3.4;
    this.own.uLampFloor.set(
      floor.x + Math.sin(heading) * out,
      floor.y - window.center[1] * p.scale,
      floor.z + Math.cos(heading) * out,
      level * 11,
    );
    this.tools.ground.visible = false;
    this.chooseCasters(LAMP_REACH, 0, 0, 0.02);
    const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    const look = (way: 1 | -1, matrix: Matrix4, map: 0 | 1, angle: number, far: number): void => {
      const camera = new PerspectiveCamera(angle, 1, 0.3, far);
      camera.position.copy(lamp);
      camera.lookAt(
        lamp.clone().add(new Vector3(Math.sin(heading) * way, -0.42, Math.cos(heading) * way)),
      );
      camera.updateMatrixWorld();
      matrix.copy(bias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      this.drawInto(this.lampTarget, map * LAMP_MAP, 0, LAMP_MAP);
      this.tools.renderer.clear(true, true, false);
      this.tools.renderer.render(this.tools.shadows, camera);
    };
    look(1, this.own.uLampMatrix, 0, 128, LAMP_REACH);
    look(-1, this.own.uLampBackMatrix, 1, 146, 8);
    this.tools.ground.visible = true;
  }
}
