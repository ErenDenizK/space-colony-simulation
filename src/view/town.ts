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
  DataTexture,
  DataUtils,
  FloatType,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Matrix4,
  Mesh,
  OrthographicCamera,
  type Camera,
  Sphere,
  type Frustum,
  PerspectiveCamera,
  Points,
  Quaternion,
  RGBAFormat,
  RedFormat,
  Scene,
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
import { Copies, type Casters, type Copy, type ModelMaterials } from './copies.ts';
import { Floor } from './floor.ts';
import type { Flotilla } from './flotilla.ts';
import { GroundMap, NOTHING } from './ground-map.ts';
import { beamOf, KeptDepths, partsOf } from './kept-depths.ts';
import type { Rgb } from './look.ts';
import { isTakenApart, TONE_ROOM } from './marks.ts';
import { wreckIn, wreckSteps } from './neglect.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import { CRATES } from './objects/homes.ts';
import { MAX_LAMPS, type ObjectModel, type Opening } from './objects/model.ts';
import type { Movement } from './objects/motions.ts';
import type { WornPath } from './paths.ts';
import { isTrodden, stretchesOf, waysOf, type Way } from './ways.ts';
import type { NearStone, NearStones } from './near-stones.ts';
import { Overdue, type Late } from './overdue.ts';
import type { Placement } from './settlement.ts';
import { PAD_BANK, SETTLES_FROM, type Bank, type Obstacle, type Settling } from './settling.ts';
import { SEA_LAMPS } from './shaders/sea.ts';
import type { Lay } from './shore.ts';
import { stonesAtShore, type ShoreStone } from './shore-stones.ts';
import type { EyePose } from './stage.ts';
import type { Ring } from './warmth.ts';
import type { WorldData } from './world.ts';

/** Half the width of each shadow map, in meters. */
const SHADOW_HALVES = [15, 120, 700, 6500];
/** How far the lamp of the target room is followed, in meters. */
const LAMP_REACH = 80;
/** So many of the star's maps are fine enough for walkers, rotors, and doors. */
const KEPT_MAPS = 2;
/** Texels along each side of what that lamp sees. */
const LAMP_MAP = 1024;
/** How wide one of them is five meters from the lamp. Meshes that are off by 14 mm are enough. */
const LAMP_TEXEL = 0.0205;
/** The ground may sink so far before its shadows are drawn anew, in meters. */
const SUNK = 0.2;
/** Pictures without another change after which they are drawn anew in any case. */
const CALM = 20;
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
    kind !== 'boulder' &&
    kind !== 'raft' &&
    kind !== 'raft-link' &&
    kind !== 'watch-spar' &&
    kind !== 'spar-walk' &&
    kind !== 'name-plate' &&
    kind !== 'ship-hull' &&
    kind !== 'skiff' &&
    kind !== 'deck-lamp',
};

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

/** What has moved since the maps of shadows were last drawn. */
type Changes = ReturnType<Copies['sortOut']>;

/** One square of a map of shadows. */
interface Square {
  camera: Camera;
  /** What has to be drawn anew of whatever stands still there, or null for all of it. */
  parts: readonly (Vector4 | null)[];
  /** Picks what throws shadows into a beam. Returns whether there is any. */
  choose: (beam: Frustum, which: Casters) => boolean;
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
  /** Texels along each half of the map of what has settled on the ground. */
  settledSize: number;
  /** What throws shadows. The ground is a part of it that can be left out. */
  shadows: Scene;
  ground: Group;
}

function vector(color: Rgb, factor = 1): Vector3 {
  return new Vector3(color[0] * factor, color[1] * factor, color[2] * factor);
}

/** Where a thing stands and how it is turned, for the graphics card. */
function placed(
  { x, y, z, heading, roll = 0, scale }: Placement,
  turn: Quaternion,
  grown = 1,
): Matrix4 {
  return new Matrix4().compose(
    new Vector3(x, y, z),
    turn.setFromEuler(new Euler(0, heading, roll, 'YXZ')),
    new Vector3(scale, scale * grown, scale),
  );
}

interface Standing {
  placements: readonly Placement[];
  grown: readonly number[];
  worn: readonly number[];
}

/** Whether a row throws the same shadow in two settlements. How it moves does not count here. */
function castsTheSame(a: Standing, b: Standing, row: number): boolean {
  const sizes = [a, b].map(({ grown }) => Math.max(grown[row] ?? 0, 0));
  if (sizes[0] !== sizes[1]) return false;
  if (sizes[0] === 0) return true;
  if (wreckSteps(a.worn[row]!) !== wreckSteps(b.worn[row]!)) return false;
  const [p, q] = [a.placements[row]!, b.placements[row]!];
  if (p === q) return true;
  const { kind, variant, x, y, z, heading, roll, scale } = p;
  return (
    kind === q.kind &&
    variant === q.variant &&
    x === q.x &&
    y === q.y &&
    z === q.z &&
    heading === q.heading &&
    roll === q.roll &&
    scale === q.scale
  );
}

/** Everything that a thing can reach. With `pad`, also the ground that people have leveled for it. */
function ballAround({ kind, variant, x, y, z, scale }: Placement, pad: boolean): Sphere {
  const { width, height, depth, joints } = objectModel(kind, variant);
  const body = (Math.hypot(width, height, depth) / 2 + (joints?.strays ?? 0)) * scale + 1;
  const bank = ((width + height + depth) / 2) * scale + PAD_BANK;
  return new Sphere(new Vector3(x, y + (height * scale) / 2, z), pad ? bank : body);
}

/** How far hollows around things have become deeper, at most, in meters. */
function hasSunk(before: Settling, now: Settling): number {
  const known = new Map(before.obstacles.map((o) => [`${o.x} ${o.z}`, o.grown]));
  // The deepest ones are a tenth as deep as the thing is high. See the shader.
  return now.obstacles.reduce(
    (most, { x, z, height, grown }) =>
      Math.max(most, 0.1 * height * Math.abs(grown - (known.get(`${x} ${z}`) ?? 0))),
    0,
  );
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
  /** Stones around the eye. Others take their place every few steps. */
  private readonly strewn: Copies;
  /** The rafts that carry it, at sea. */
  flotilla: Flotilla | null = null;
  private stones: readonly NearStone[] = [];
  private stonesStale = false;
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
  private ways: readonly Way[] = [];
  /** Whether anybody goes there by now, for each of them. */
  private trodden: readonly boolean[] = [];
  /** The ground around all that stands here, for whoever draws finer things on it. */
  readonly settled: GroundMap;
  private sparks: Points | null = null;
  private readonly poolScene = new Scene();
  private poolMesh: Mesh | null = null;
  private readonly poolTarget: WebGLRenderTarget;
  /** The four maps of the star's shadows, two by two. */
  private readonly shadowMap: KeptDepths;
  /** What the lamp of the target room sees: out of the window, and back into the room. */
  private readonly lampMap: KeptDepths;
  private readonly floor: Floor;
  private walksStale = true;
  private readonly shadowCenter = new Vector3();
  private readonly star = new Vector3(0, 1, 0);
  private copiesStale = true;
  private shadowsStale = true;
  /** Something small has moved close to the settlement. */
  private hasStepped = false;
  /** Where something has risen, fallen down, or gone. The lamp's map comes after those of the star. */
  private readonly overdue = new Overdue(SHADOW_HALVES.length + 1);
  /**
   * How far the ground has sunk since the maps of shadows were drawn, in meters, and how many
   * pictures ago it last did.
   */
  private sunk = 0;
  private calm = 0;
  private isLate = false;
  /** Whether years pass. Then a shadow may come a few pictures after whatever throws it. */
  isRushing = false;
  private settling: Settling = NOTHING;
  private poolsStale = true;
  private lampStale = true;
  /** The windows are at other places than those that the lights were last set for. */
  private windowsStale = true;
  private seaLamps: SeaLamp[] = [];
  private seaLampsStale = true;
  private stonesInSurf: ShoreStone[] = [];
  /** The placements that `stonesInSurf` was made from. */
  private shoreStonesOf: readonly Placement[] | null = null;
  private readonly own;

  constructor(tools: StageTools) {
    this.tools = tools;
    this.copies = new Copies(tools.materialsFor);
    this.traffic = new Copies(tools.materialsFor);
    this.strewn = new Copies(tools.materialsFor);
    for (const copies of [this.copies, this.traffic, this.strewn]) {
      this.solids.add(copies.solids);
      this.depths.add(copies.depths);
      this.lines.add(copies.lines);
    }
    this.settled = new GroundMap(tools.renderer, tools.shared, tools.settledSize);
    this.poolTarget = new WebGLRenderTarget(1024, 1024, {
      type: HalfFloatType,
      depthBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    });
    // Shaders can read only sixteen textures, so maps that belong together share one.
    this.shadowMap = new KeptDepths(tools, tools.shadowSize, 2, 'shadow');
    this.lampMap = new KeptDepths(tools, LAMP_MAP, 1, 'lamp');
    this.poolTarget.texture.name = 'pools';
    this.floor = new Floor(tools.shared, tools.floorSize);
    this.own = {
      uShadow: this.shadowMap.target.depthTexture,
      uShadowMatrix: SHADOW_HALVES.map(() => new Matrix4()),
      uShadowTexel: new Vector4(),
      uPools: this.poolTarget.texture,
      uPoolArea: new Vector4(),
      uLampPosition: new Vector4(),
      uLampMatrix: new Matrix4(),
      uLampShadow: this.lampMap.target.depthTexture,
      uLampBackMatrix: new Matrix4(),
      uFloor: this.floor.target.texture,
      uFloorTiles: this.floor.tiles,
      uLit: null as DataTexture | null,
      uPlaces: null as DataTexture | null,
      uFirstGuest: 0,
      ...this.settled.uniforms,
      uBodies: new Vector3(),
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

  /** Puts it on these rafts, or on land. */
  setFlotilla(flotilla: Flotilla | null): void {
    this.flotilla?.dispose();
    this.flotilla = flotilla;
  }

  /** Takes everything away. */
  clear(): void {
    this.setFlotilla(null);
    this.setTraffic([]);
    this.setStones({ x: 0, z: 0, within: 0, stones: [] }, []);
    this.setSettlement(
      [],
      [],
      () => 0,
      () => 0,
    );
    this.setLights(new Float32Array(0), null);
    this.settled.setWarmth([]);
    this.setSettling(NOTHING, 0, new Vector4(), {
      height: 0,
      reach: 1,
      snow: 0,
    });
  }

  /**
   * Shapes the ground around what stands here. `rain` is how much drips from the roofs, from 0 to
   * 1, `tread` holds what feet do to this ground, as `uTread` in the shaders, and `bank` what lies
   * along every wall.
   */
  setSettling(settling: Settling, rain: number, tread: Vector4, bank: Bank): void {
    this.settled.set(settling, rain, tread, bank);
    this.sink(hasSunk(this.settling, settling));
    this.settling = settling;
  }

  /**
   * Remembers that the ground has sunk below what the maps of shadows know. Where it rises, or
   * sinks by a little, its shadows stay the same, because these maps hold it far below its hollows.
   */
  private sink(meters: number): void {
    if (meters <= 0) return;
    this.sunk += meters;
    this.calm = 0;
  }

  /** The next frame draws everything anew that was drawn once, also what the graphics card lost. */
  forget(): void {
    this.copiesStale = true;
    this.shadowsStale = true;
    this.poolsStale = true;
    this.lampStale = true;
    this.settled.forget();
    this.floor.forget();
  }

  /** Points the star. The shadow maps are redrawn only when it has moved. */
  setStar(direction: Vector3): void {
    this.star.copy(direction);
    this.shadowsStale = true;
  }

  /**
   * Brings the maps of this town up to date for an eye above ground of some height. Call `hold`
   * first.
   */
  prepare(world: WorldData, eye: Pick<EyePose, 'position' | 'target'>, ground: number): void {
    // The skin runs over the shape below it.
    if (this.settled.isStale) this.floor.forget();
    // The ground throws shadows too, so it takes its shape first.
    this.settled.prepare(eye.position, eye.target, ground);
    const isFirm = !world.look.cloudWorld && !world.look.landless;
    if (this.walksStale && isFirm) {
      this.walksStale = false;
      const homes = this.placements.filter((_, row) => (this.grown[row] ?? 0) > 0.6);
      const ways = this.ways.filter((_, i) => this.trodden[i]);
      this.floor.setWalks(ways, homes, world.surface.footing);
    }
    if (isFirm) this.floor.prepare(this.tools.renderer, eye.position, eye.target, ground);
    // Their row in the table of lights comes after the last one of the settlement.
    if (this.copiesStale || this.stonesStale) this.arrangeStones();
    if (this.copiesStale) this.arrangeCopies();
    this.keepShadows(world);
    this.isLate = this.overdue.isAny || this.sunk > 0;
    if (this.poolsStale) this.buildPools();
    if (this.seaLampsStale && world.sea) this.gatherSeaLamps(world.front);
  }

  /** Whether the last picture lacks shadows that the next one will show. Says so once. */
  wantsAnother(): boolean {
    const { isLate } = this;
    this.isLate = false;
    return isLate;
  }

  /** Chooses how exactly everything is drawn for this eye. `perRadian` is in device pixels. */
  choose(camera: PerspectiveCamera, perRadian: number): void {
    this.copies.choose(camera, perRadian);
    this.traffic.choose(camera, perRadian);
    this.strewn.choose(camera, perRadian);
  }

  /** Stones that waves reach. */
  shoreStones(lay: Lay): readonly ShoreStone[] {
    if (this.shoreStonesOf !== this.placements) {
      this.shoreStonesOf = this.placements;
      this.stonesInSurf = stonesAtShore(this.placements, lay);
    }
    return this.stonesInSurf;
  }

  /** Places the objects. Rows of `growth`, `wear`, and `marks` match `placements`. */
  setSettlement(
    placements: readonly Placement[],
    paths: readonly WornPath[],
    growth: (row: number) => number,
    wear: (row: number) => number,
    marks: (row: number) => number = () => 0,
  ): void {
    const { placements: oldPlacements, grown: oldGrown, worn: oldWorn } = this;
    const before = { placements: oldPlacements, grown: oldGrown, worn: oldWorn };
    this.placements = placements;
    this.grown = placements.map((_, row) => growth(row));
    this.worn = placements.map((_, row) => wear(row));
    this.marks = placements.map((_, row) => marks(row));
    const now = { placements, grown: this.grown, worn: this.worn };
    // The star's maps take a while to draw, so what stands as it stood keeps its shadow.
    const changed: Sphere[] = [];
    for (let row = 0; row < Math.max(placements.length, before.placements.length); row += 1) {
      if (castsTheSame(before, now, row)) continue;
      const [had, has] = [before, now].map(({ grown }) => (grown[row] ?? 0) >= SETTLES_FROM);
      for (const { placements: all, grown } of [before, now])
        if ((grown[row] ?? 0) > 0) changed.push(ballAround(all[row]!, had !== has));
    }
    this.overdue.add(changed);
    this.reach = 0;
    this.town = 0;
    placements.forEach((p, row) => {
      if (this.grown[row]! <= 0) return;
      const away = Math.hypot(p.x, p.z);
      this.reach = Math.max(this.reach, away);
      if (p.kind !== 'boulder' && p.kind !== 'spoil-heap' && p.kind !== 'stone')
        this.town = Math.max(this.town, away);
    });
    this.layWays(paths);
    this.walksStale = true;
    this.copiesStale = true;
    this.poolsStale = true;
    this.windowsStale = true;
  }

  /** Presses the ways into the ground on which people go by now. Most days bring no other. */
  private layWays(paths: readonly WornPath[]): void {
    const isNew = paths !== this.paths;
    if (isNew) this.ways = paths.length > 0 ? waysOf(this.placements, paths) : [];
    this.paths = paths;
    const growth = (row: number): number => this.grown[row]!;
    const used = this.ways.map((way) => isTrodden(way, growth));
    if (!isNew && used.every((one, i) => one === this.trodden[i])) return;
    this.trodden = used;
    this.settled.setWays(stretchesOf(this.ways, growth));
    this.sink(this.settled.uniforms.uTread.x);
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
        matrix: placed(p, turn, grown),
        state: [
          row,
          this.worn[row]!,
          random.uniform(),
          p.dyes ?? random.between(0.9, 1.06) + TONE_ROOM * this.marks[row]!,
        ],
        scale: p.scale,
        motion: this.acts.get(row) ?? p.motion,
        key: row,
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
    if (shadows && before.size + acts.size > 0) this.hasStepped = true;
  }

  /** See `Copies.chooseCasters`. What is outside always counts as moving. */
  private chooseCasters(beam: Frustum, least: number, texel: number, which: Casters): boolean {
    const isAny = this.copies.chooseCasters(beam, least, texel, which);
    const others = [this.traffic, this.strewn];
    for (const { depths } of others) depths.visible = which === 'all' || which === 'moving';
    return others
      .map((other) => other.depths.visible && other.chooseCasters(beam, least, texel))
      .reduce((any, one) => any || one, isAny);
  }

  /** Places what moves outside. Cheap enough for every frame, except for the shadows. */
  setTraffic(placements: readonly Placement[], shadows = true): void {
    const turn = new Quaternion();
    const copies = placements.map((p): Copy => ({
      model: objectModel(p.kind, p.variant),
      matrix: placed(p, turn),
      state: [this.placements.length + (p.dark ? 1 : 0), p.neglect ?? 0, 0.5, p.dug ? 2 : 1],
      scale: p.scale,
      motion: p.motion,
    }));
    this.traffic.set(copies);
    if (shadows) this.hasStepped = true;
  }

  /**
   * Lays stones around the eye. Within some meters of it, the ground leaves its own blocks to them.
   * `obstacles` are those of them that gather sand.
   */
  setStones(
    { x, z, within, stones }: NonNullable<ReturnType<NearStones['around']>>,
    obstacles: readonly Obstacle[],
  ): void {
    this.own.uBodies.set(x, z, within);
    this.stones = stones;
    this.stonesStale = true;
    this.settled.setStones(obstacles);
  }

  private arrangeStones(): void {
    this.stonesStale = false;
    const turn = new Quaternion();
    this.strewn.set(
      this.stones.map((p) => ({
        model: objectModel(p.kind, p.variant),
        matrix: placed(p, turn),
        state: [this.placements.length, 0, p.chance, 1],
        scale: p.scale,
        motion: undefined,
      })),
    );
    this.hasStepped = true;
  }

  /** Clears the frost around whatever is warm. */
  setWarmth(rings: readonly Ring[]): void {
    this.settled.setWarmth(rings);
  }

  /** Sets the brightness of every window, and which one the eye travels to. */
  setLights(lights: Float32Array, target: TargetWindow | null): void {
    // The page asks for this many times a second while years pass, and most lamps burn on.
    if (
      !this.windowsStale &&
      this.target?.placement === target?.placement &&
      this.target?.slot === target?.slot &&
      this.lights.length === lights.length &&
      this.lights.every((light, i) => light === lights[i])
    )
      return;
    this.windowsStale = false;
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
    this.sparks.name = 'sparks';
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

  /** Brings the maps of shadows up to date, as far as something in them has changed. */
  private keepShadows(world: WorldData): void {
    const hasStar = world.look.star !== null;
    const isLit = this.lightLamp();
    const starStale = hasStar && this.shadowsStale;
    const lampStale = isLit && this.lampStale;
    this.calm += 1;
    const maps = SHADOW_HALVES.length;
    const mayWait = this.isRushing && this.sunk <= SUNK && this.calm <= CALM;
    if (this.sunk > 0 && !mayWait) {
      this.sunk = 0;
      this.overdue.addWhole(maps);
    }
    if (starStale) this.overdue.settle(maps);
    if (lampStale || !isLit) this.overdue.settle(maps + 1, maps);
    const late = new Map<number, Late>();
    for (let one = this.overdue.next(); one; one = this.isRushing ? null : this.overdue.next())
      late.set(one.map, one);
    if (!starStale && !lampStale && !this.hasStepped && late.size === 0) return;
    this.hasStepped = false;
    // One look at what moves serves both, so it counts as anew only if both are.
    const changes = this.copies.sortOut(
      (starStale || !hasStar || this.star.y <= 0) && (lampStale || !isLit),
    );
    if (starStale) this.renderShadows(world, null);
    else if (hasStar && this.star.y > 0) this.renderShadows(world, changes, late);
    // Shadows that nobody sees now have to be right once the star is up.
    else if (late.size > (late.has(maps) ? 1 : 0)) this.shadowsStale = true;
    if (isLit) this.renderLamp(lampStale ? null : changes, late.get(maps)?.balls ?? []);
    // Nobody follows what moves around a dark lamp. A star that rises has moved, which counts anyway.
    this.lampStale = !isLit;
  }

  /** Leaves out all ground beside a beam, or, without one, none of it. */
  private cullGround(beam: Frustum | null): void {
    for (const patch of this.tools.ground.children as Mesh[])
      patch.visible = !beam || beam.intersectsSphere(patch.geometry.boundingSphere!);
  }

  /**
   * Draws squares of a map: what stands still in some parts of each, unless that is kept, and then
   * what moves. Where nothing moves and nothing did, the map stays as it is.
   */
  private renew(
    map: KeptDepths,
    squares: readonly Square[],
    size: number,
    hasRested: boolean,
  ): void {
    const { ground } = this.tools;
    const hadGround = ground.visible;
    const stale: number[] = [];
    squares.forEach(({ camera, parts, choose }, square) => {
      for (const part of parts) {
        const beam = beamOf(camera, part, size);
        choose(beam, 'still');
        this.cullGround(part && beam);
        map.draw(square, camera, { kept: true, part });
      }
      this.cullGround(null);
      ground.visible = false;
      const rested = hasRested && choose(beamOf(camera), 'rested');
      if (rested) map.draw(square, camera, { kept: true, clear: false });
      ground.visible = hadGround;
      if (rested || parts.length > 0 || map.hasMore[square]) stale.push(square);
    });
    map.restore(stale);
    ground.visible = false;
    squares.forEach(({ camera, choose }, square) => {
      map.hasMore[square] = choose(beamOf(camera), 'moving');
      if (map.hasMore[square]) map.draw(square, camera, { clear: false });
    });
    ground.visible = hadGround;
  }

  /**
   * Draws the maps of the star: all of them, or, with `changes`, only what has moved in those that
   * show single walkers, and what is out of date in those that are `late`.
   */
  private renderShadows(
    world: WorldData,
    changes: Changes | null,
    late?: ReadonlyMap<number, Late>,
  ): void {
    const matrices = this.own.uShadowMatrix;
    const texels = this.own.uShadowTexel;
    const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    const relief = world.look.relief * 2.4;
    const size = this.tools.shadowSize;
    const kept: Square[] = [];
    SHADOW_HALVES.forEach((half, i) => {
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
      texels.setComponent(i, (2 * half) / size);
      // The widest map is for hills, unless the town grows out of the one before it.
      const coarse = i === 3 && this.town < SHADOW_HALVES[2]! * 0.75 ? 6 : 2.5;
      const texel = texels.getComponent(i);
      const choose = (beam: Frustum, which: Casters): boolean =>
        this.chooseCasters(beam, texel * coarse, texel, which);
      // Craters shade themselves. Here they would do it again, with the corners of their triangles.
      // The widest map does not even know them, but houses in it still have to stand on the ground.
      this.tools.shared.uFilled!.value = i === 3 && coarse === 6 ? 1 : 0.5;
      const isKept = i < KEPT_MAPS;
      // The wide maps show only what has been built or has fallen down.
      const own = late?.get(i);
      const balls = [...(isKept && changes ? changes.left : []), ...(own?.balls ?? [])];
      const isAnew = !changes || own?.whole === true;
      const parts = isAnew ? [null] : partsOf(balls, camera, half, size);
      if (isKept) {
        kept.push({ camera, parts, choose });
        if (i === KEPT_MAPS - 1)
          this.renew(this.shadowMap, kept, size, changes?.hasRested ?? false);
        return;
      }
      for (const part of parts) {
        const beam = beamOf(camera, part, size);
        choose(beam, 'all');
        this.cullGround(part && beam);
        this.shadowMap.draw(i, camera, { part });
      }
      this.cullGround(null);
    });
    this.tools.shared.uFilled!.value = 0;
    if (changes) return;
    this.shadowsStale = false;
    this.sunk = 0;
  }

  /** Puts the lamp of the target room where it hangs. Returns whether it burns. */
  private lightLamp(): boolean {
    const lampPosition = this.own.uLampPosition;
    lampPosition.set(0, 0, 0, 0);
    if (!this.target) return false;
    const p = this.placements[this.target.placement]!;
    const model = objectModel(p.kind, p.variant);
    const level = this.roomLevel(this.target.placement, model, this.windowOf(this.target).room);
    const { x, y, z } = this.toWorld(p, model.lamps[this.target.slot]!.at);
    lampPosition.set(x, y, z, level * 34);
    return level > 0;
  }

  /**
   * Draws what the lamp in the target room sees, so that its light falls out in the right shape.
   * With `changes`, what stands still comes from before, unless something in `changed` does not.
   */
  private renderLamp(changes: Changes | null, changed: readonly Sphere[]): void {
    const { x, y, z } = this.own.uLampPosition;
    const lamp = new Vector3(x, y, z);
    const heading =
      this.placements[this.target!.placement]!.heading + this.windowOf(this.target!).heading;
    this.tools.ground.visible = false;
    const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    const look = (way: 1 | -1, matrix: Matrix4, angle: number, far: number): Square => {
      const camera = new PerspectiveCamera(angle, 1, 0.3, far);
      camera.position.copy(lamp);
      camera.lookAt(
        lamp.clone().add(new Vector3(Math.sin(heading) * way, -0.42, Math.cos(heading) * way)),
      );
      camera.updateMatrixWorld();
      matrix.copy(bias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      const beam = beamOf(camera);
      const isKept =
        changes && ![...changes.left, ...changed].some((ball) => beam.intersectsSphere(ball));
      return {
        camera,
        parts: isKept ? [] : [null],
        choose: (part, which) => this.chooseCasters(part, 0, LAMP_TEXEL, which),
      };
    };
    const squares = [
      look(1, this.own.uLampMatrix, 128, LAMP_REACH),
      look(-1, this.own.uLampBackMatrix, 146, 8),
    ];
    this.renew(this.lampMap, squares, LAMP_MAP, changes?.hasRested ?? false);
    this.tools.ground.visible = true;
  }
}
