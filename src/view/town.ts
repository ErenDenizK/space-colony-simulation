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
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  OrthographicCamera,
  type Camera,
  type Frustum,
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
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import { Copies, type Casters, type Copy, type ModelMaterials } from './copies.ts';
import { Floor } from './floor.ts';
import type { Flotilla } from './flotilla.ts';
import { GroundMap, nearPatch, NOTHING } from './ground-map.ts';
import { beamOf, KeptDepths, partsOf } from './kept-depths.ts';
import type { Rgb } from './look.ts';
import { FLOOR_LEFT, isTakenApart, TONE_ROOM, withBuilt } from './marks.ts';
import { standing } from './unfolding.ts';
import { wreckIn } from './neglect.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import { CRATES } from './objects/homes.ts';
import { FINISH, MAX_LAMPS, type ObjectModel, type Opening } from './objects/model.ts';
import type { Movement } from './objects/motions.ts';
import type { WornPath } from './paths.ts';
import { troddenBy, stretchesOf, waysOf, type Way } from './ways.ts';
import type { NearStone, NearStones } from './near-stones.ts';
import type { InUse } from './prints.ts';
import type { Placement } from './settlement.ts';
import { SHADOW_HALVES, ShadowAreas, starCamera } from './shadow-areas.ts';
import type { Bank, Obstacle, Settling, Treading } from './settling.ts';
import { SEA_LAMPS } from './shaders/sea.ts';
import type { Lay } from './shore.ts';
import { stonesAtShore, type ShoreStone } from './shore-stones.ts';
import type { EyePose, HandPose } from './stage.ts';
import type { Ring } from './warmth.ts';
import type { WorldData } from './world.ts';

/** How far the lamp that throws shadows is followed, in meters. */
const LAMP_REACH = 80;
/** In pictures up to this height, in meters, that lamp is the one that a free eye looks at. */
const SHARP_LAMP_BELOW = 45;
/** The eye slides over this share of the picture before another lamp may take over. */
const LAMP_STEP = 0.04;
/** So many of the star's maps are fine enough for walkers, rotors, and doors. */
const KEPT_MAPS = 2;
/** With the star so far below the horizon, as a sine, not even a hill near the town has its light. */
const DARK_BELOW = -0.08;
/** Texels along each side of what that lamp sees. */
const LAMP_MAP = 1024;
/** Ground on which nobody has ever walked. */
const UNTRODDEN: Treading = { depth: 0, rim: 0, bowl: 0, sink: 0, walks: 0, pressing: 0 };
/** Color and strength of a beacon that still burns over a dead town. */
const BEACON_LIGHT: readonly [number, number, number] = [9, 1.5, 0.9];
/** How much of that light reaches the ground below the mast. */
const BEACON_POOL = 0.0035;
/** How bright the lamp on a deck is, and how far its light reaches there, in meters. */
const DECK_LAMP_POOL = 4.6;
const DECK_LAMP_REACH = 16;
/** Number of soft lamps that light the air. The shaders count on it. */
const GLOWS = 6;
/** Things that hang in the air, stand indoors, or are too slim take no sky light from the ground. */
const CASTS_SHADE = {
  has: (kind: ObjectKind): boolean =>
    kind !== 'lifting-envelope' &&
    kind !== 'platform' &&
    kind !== 'mast' &&
    kind !== 'person' &&
    // The house below it casts the shade of both.
    kind !== 'grown' &&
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
    kind !== 'raft-edge' &&
    kind !== 'breakwater' &&
    kind !== 'deck-lamp' &&
    kind !== 'wreck-buoy' &&
    kind !== 'flotsam',
};

/** Marks a lamp that an object does not have. */
export const NO_ROOM = 99;
/** Looks straight at a square, for maps that are not seen from anywhere. */
const FLAT = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** A free eye sees the lamps on the water from one of so many sides, in steps of this angle. */
const SEA_LAMP_TURN = Math.PI / 6;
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

/** A window whose lamp throws shadows, out of the house and into its room. */
interface LampWindow {
  row: number;
  /** Number of the lamp in its house. */
  slot: number;
  window: Opening;
  center: Vector3;
}

/** What has moved since the maps of shadows were last drawn. */
type Changes = ReturnType<Copies['sortOut']>;

/** A square of a map of shadows that has what stands still, and has yet to get what moves. */
interface Waiting {
  square: number;
  camera: Camera;
  /** Whether what stands still there is not in the map yet. */
  isStale: boolean;
  /** Picks what throws shadows into a beam. Returns whether there is any. */
  choose: (beam: Frustum, which: Casters) => boolean;
}

/** What a town needs from the stage that it stands on. */
/** Texels along each side of the map of lit ground. In most towns, one is half a meter wide. */
const GROUND_LIT_SIDE = 1024;
/** Most of half its width, in meters. Beyond, the ground counts as lit. */
const MOST_GROUND_LIT = 450;
/** So much of what stands in a town belongs to its core. */
const CORE_SHARE = 0.95;
/** Cosine of the angle beside the way to the window up to which a lookout has things in view. */
const IN_VIEW = 0.78;

/**
 * The room that holds a place in the space of an object, or null in the open air. Something of that room
 * lies below, such as its floor, and a roof lies above. Looks at every triangle of the most exact mesh
 * that is there, so ask only where the answer may be yes.
 */
function roomAround(
  { levels }: ObjectModel,
  [x, y, z]: readonly [number, number, number],
): number | null {
  const mesh = levels.find((level) => level.mesh)?.mesh;
  if (!mesh) return null;
  const { position, paint, trait } = mesh.geometry.attributes as Record<string, BufferAttribute>;
  const index = mesh.geometry.index!;
  let highest = -Infinity;
  let room: number | null = null;
  let isCovered = false;
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const [ax, az] = [position!.getX(a) - x, position!.getZ(a) - z];
    const [bx, bz] = [position!.getX(b) - x, position!.getZ(b) - z];
    const [cx, cz] = [position!.getX(c) - x, position!.getZ(c) - z];
    const [u, v, w] = [bx * cz - bz * cx, cx * az - cz * ax, ax * bz - az * bx];
    if ((u < 0 || v < 0 || w < 0) && (u > 0 || v > 0 || w > 0)) continue;
    const sum = u + v + w;
    if (sum === 0) continue;
    const high = (u * position!.getY(a) + v * position!.getY(b) + w * position!.getY(c)) / sum;
    const finish = Math.round(paint!.getW(a) * 255);
    if (high > y) isCovered ||= finish !== FINISH.film;
    else if (finish === FINISH.room && high > highest) {
      highest = high;
      room = Math.round(trait!.getY(a) * 255);
    }
  }
  return isCovered ? room : null;
}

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
    groundLit: RawShaderMaterial;
  };
  /** Fills a whole image. */
  draw: (material: RawShaderMaterial, target: WebGLRenderTarget) => void;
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

/** Tells people in suits apart. Everybody keeps the same one, whether they walk or sit. */
const lucks = new Map<number, number>();
function luckOf({ person }: Placement): number {
  if (person === undefined || person < 0) return 0.5;
  let luck = lucks.get(person);
  if (luck === undefined) {
    luck = new RandomStream('suit', person).uniform();
    lucks.set(person, luck);
  }
  return luck;
}

/** Where a thing stands and how it is turned, for the graphics card. */
function placed(
  { x, y, z, heading, roll = 0, scale }: Placement,
  turn: Quaternion,
  grown = 1,
  lean = 0,
): Matrix4 {
  return new Matrix4().compose(
    new Vector3(x, y, z),
    turn.setFromEuler(new Euler(0, heading, roll + lean, 'YXZ')),
    new Vector3(scale, scale * grown, scale),
  );
}

/** Share of its length that a folded hall of cloth takes, and when its hoops stand. */
export const FOLDED = { long: 0.07, standing: 0.66 };

/** A hall of cloth comes as a bundle of hoops. They stand up, and people draw them out. */
function drawnOut(p: Placement, turn: Quaternion, cover: number): Matrix4 {
  const { long: least, standing: stands } = FOLDED;
  const long = least + (1 - least) * smoothstep(stands, 1, cover);
  const { width } = objectModel(p.kind, p.variant);
  const matrix = placed(p, turn, Math.min(1, cover / stands));
  return matrix
    .multiply(new Matrix4().makeTranslation(((long - 1) * width) / 2, 0, 0))
    .multiply(new Matrix4().makeScale(long, 1, 1));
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
  /** The window that is seen from closest up. For the film, that is the target. */
  private lamp: LampWindow | null = null;
  /** Where a free eye looked, and from where, when that window was chosen. Null before that. */
  private lampSeen: { focus: Vector3; position: Vector3 } | null = null;
  private litTexture: DataTexture | null = null;
  private lampPlaces: DataTexture | null = null;
  private paths: readonly WornPath[] = [];
  private ways: readonly Way[] = [];
  /** Whether anybody goes there by now, for each of them. */
  private trodden: readonly number[] = [];
  /** The ground around all that stands here, for whoever draws finer things on it. */
  readonly settled: GroundMap;
  private sparks: Points | null = null;
  private readonly poolScene = new Scene();
  private poolMesh: Mesh | null = null;
  private readonly poolTarget: WebGLRenderTarget;
  /** The four maps of the star's shadows, two by two. */
  private readonly shadowMap: KeptDepths;
  /** What the lamp that throws shadows sees: out of the window, and back into the room. */
  private readonly lampMap: KeptDepths;
  readonly floor: Floor;
  private walksStale = true;
  private readonly areas = new ShadowAreas();
  private readonly star = new Vector3(0, 1, 0);
  private copiesStale = true;
  private shadowsStale = true;
  /** Whether the maps of shadows have been drawn at least once. */
  private hasShadows = false;
  /** Something small has moved close to the settlement. */
  private hasStepped = false;
  private poolsStale = true;
  private lampStale = true;
  /** The windows are at other places than those that the lights were last set for. */
  private windowsStale = true;
  private seaLamps: SeaLamp[] = [];
  private seaLampsStale = true;
  /** Side of the town from which they are seen, as an angle around y. */
  private seaLampsFrom = 0;
  private stonesInSurf: ShoreStone[] = [];
  /** The placements that `stonesInSurf` was made from. */
  private shoreStonesOf: readonly Placement[] | null = null;
  private readonly groundLit: WebGLRenderTarget;
  private lookout: Vector3 | null = null;
  /** How far the core of the town reaches from its middle, in meters. */
  private core = 0;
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
    this.groundLit = new WebGLRenderTarget(GROUND_LIT_SIDE, GROUND_LIT_SIDE, {
      format: RedFormat,
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
    });
    this.groundLit.texture.name = 'ground lit';
    this.floor = new Floor(tools.shared, tools.floorSize);
    this.own = {
      uShadow: this.shadowMap.target.depthTexture,
      uShadowMatrix: SHADOW_HALVES.map(() => new Matrix4()),
      uShadowTexel: new Vector4(),
      uShadowShare: new Vector4(1, 1, 1, 1),
      uGroundLit: this.groundLit.texture,
      uGroundLitArea: new Vector2(),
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

  /** What stands here, by row, with the people in their rooms at the end. */
  get rows(): readonly Placement[] {
    return this.placements;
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
    this.setSettling(
      NOTHING,
      0,
      new Vector4(),
      {
        height: 0,
        reach: 1,
        snow: 0,
      },
      UNTRODDEN,
    );
  }

  /**
   * Shapes the ground around what stands here. `rain` is how much drips from the roofs, from 0 to
   * 1, `tread` holds what feet do to this ground, as `uTread` in the shaders, `bank` what lies along
   * every wall, and `treading` all that weight does.
   */
  setSettling(
    settling: Settling,
    rain: number,
    tread: Vector4,
    bank: Bank,
    treading: Treading,
  ): void {
    this.settled.set(settling, rain, tread, bank, treading);
    this.floor.setTouching(settling.touching);
    this.walksStale = true;
    this.shadowsStale = true;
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

  /** All programs that draw the maps of its ground. */
  get programs(): RawShaderMaterial[] {
    return [...this.settled.programs, ...this.floor.programs];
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
  prepare(
    world: WorldData,
    eye: Pick<EyePose, 'position' | 'target' | 'fieldOfView' | 'hand'>,
    ground: number,
  ): void {
    // The skin runs over the shape below it.
    if (this.settled.isStale) this.floor.forget();
    // The ground throws shadows too, so it takes its shape first.
    this.settled.prepare(nearPatch(eye, ground));
    const isFirm = !world.look.cloudWorld && !world.look.landless;
    if (this.walksStale && isFirm) {
      this.walksStale = false;
      this.floor.setWalks(...this.walked(), world.surface.footing);
    }
    if (isFirm) this.floor.prepare(this.tools.renderer, eye.position, eye.target, ground);
    // Their row in the table of lights comes after the last one of the settlement.
    if (this.copiesStale || this.stonesStale) this.arrangeStones();
    if (this.copiesStale) this.arrangeCopies();
    this.keepShadows(world, eye.hand, this.chooseLamp(eye), eye.position);
    if (this.poolsStale) this.buildPools();
    if (world.sea) this.gatherSeaLamps(world.front, eye);
  }

  /** The ways and homes that people have used, and how much somebody still does. */
  private walked(): [ways: InUse<Way>[], homes: InUse<Placement>[]] {
    const { fresh } = this.settled;
    const usedAt = (row: number): number => fresh[row] ?? 1;
    return [
      this.ways.flatMap((what, i) =>
        this.trodden[i] ? [{ what, used: Math.min(...what.ends.map(usedAt)) }] : [],
      ),
      this.placements.flatMap((what, row) =>
        (this.grown[row] ?? 0) > 0.6 ? [{ what, used: usedAt(row) }] : [],
      ),
    ];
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
    this.areas.setTown(this.town);
    // Single mines and pads lie far out, and no map is fine enough for them and the town.
    const away = placements
      .filter(
        ({ kind }, row) => this.grown[row]! > 0 && kind !== 'boulder' && kind !== 'spoil-heap',
      )
      .map(({ x, z }) => Math.hypot(x, z))
      .sort((a, b) => a - b);
    this.core = away[Math.floor(away.length * CORE_SHARE)] ?? 0;
    this.areas.setCore(this.core);
    this.layWays(paths);
    this.walksStale = true;
    this.copiesStale = true;
    this.shadowsStale = true;
    this.poolsStale = true;
    this.lampStale = true;
    this.windowsStale = true;
  }

  /** Presses the ways into the ground on which people go by now. Most days bring no other. */
  private layWays(paths: readonly WornPath[]): void {
    const isNew = paths !== this.paths;
    if (isNew) this.ways = paths.length > 0 ? waysOf(this.placements, paths) : [];
    this.paths = paths;
    const growth = (row: number): number => this.grown[row]!;
    const used = this.ways.map((way) => troddenBy(way, growth));
    if (!isNew && used.every((one, i) => one === this.trodden[i])) return;
    this.trodden = used;
    this.settled.setWays(stretchesOf(this.ways, growth));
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
      const share = clamp(this.grown[row]!, 0.02, 1);
      const { tall, built, lean } = standing(p.kind, share);
      // What is built onto a house leans, cracks, and fades like that house.
      const lot = p.structure ?? (p.on === undefined ? null : this.placements[p.on]!.structure);
      const random = new RandomStream('tone', lot ?? row);
      this.copyOf.set(row, copies.length);
      copies.push({
        model: objectModel(p.kind, p.variant),
        matrix: p.kind === 'site-tent' ? drawnOut(p, turn, share) : placed(p, turn, tall, lean),
        state: [
          row,
          this.worn[row]!,
          random.uniform(),
          p.dyes ?? random.between(0.9, 1.06) + TONE_ROOM * withBuilt(this.marks[row]!, built),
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
      state: [this.placements.length + (p.dark ? 1 : 0), p.neglect ?? 0, luckOf(p), p.dug ? 2 : 1],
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
    this.floor.setStones([...stones, ...this.placements.filter(({ kind }) => kind === 'boulder')]);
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
    this.lampSeen = null;
    this.areas.setWindow(target ? this.windowPosition(target) : new Vector3());
    this.placeLookout();
  }

  /** Where the film rests on its way down to the window, if it does. */
  setLookout(eye: Vector3 | null): void {
    if (eye === this.lookout || (eye && this.lookout?.equals(eye))) return;
    this.lookout = eye?.clone() ?? null;
    this.placeLookout();
  }

  /** Tells the maps of shadows how close to the lookout something stands that one sees from there. */
  private placeLookout(): void {
    const eye = this.lookout;
    let nearest = Infinity;
    if (eye && this.target) {
      const to = this.windowPosition(this.target).sub(eye).setY(0).normalize();
      this.placements.forEach(({ kind, x, z }, row) => {
        if (this.grown[row]! <= 0 || kind === 'boulder' || kind === 'spoil-heap') return;
        const [dx, dz] = [x - eye.x, z - eye.z];
        const away = Math.hypot(dx, dz);
        if (dx * to.x + dz * to.z > away * IN_VIEW) nearest = Math.min(nearest, away);
      });
    }
    this.areas.setLookout(eye, nearest);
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

  /**
   * Finds the window whose lamp throws shadows: the target of the film, or the lit one that a free
   * eye looks at. Only one can, because that takes two maps. Returns whether it is another one now.
   */
  private chooseLamp({ position, hand }: Pick<EyePose, 'position' | 'hand'>): boolean {
    const { lamp: before, target, lampSeen: seen } = this;
    if (hand) {
      if (seen) {
        // In a larger picture, one window more or less with a sharp light does not show.
        if (hand.size > SHARP_LAMP_BELOW) return false;
        const slid = seen.focus.distanceTo(hand.focus) + seen.position.distanceTo(position) / 4;
        if (slid < LAMP_STEP * hand.size) return false;
      }
      this.lampSeen = { focus: hand.focus.clone(), position: position.clone() };
      this.lamp = this.lampNear(hand.focus, position);
    } else {
      this.lampSeen = null;
      this.lamp = target && {
        row: target.placement,
        slot: target.slot,
        window: this.windowOf(target),
        center: this.windowPosition(target),
      };
    }
    const { lamp } = this;
    if (lamp?.row === before?.row && lamp?.slot === before?.slot && lamp?.window === before?.window)
      return false;
    this.poolsStale = true;
    this.lampStale = true;
    return true;
  }

  /** The lit window nearest to a place, rather one that the eye sees from outside than its back. */
  private lampNear(focus: Vector3, eye: Vector3): LampWindow | null {
    let nearest: LampWindow | null = null;
    let least = Infinity;
    for (const { row, window, center, heading } of this.litWindows()) {
      const { kind, variant } = this.placements[row]!;
      // The whole of a greenhouse glows, and not one lamp in it.
      if (kind === 'greenhouse' || kind === 'site-tent') continue;
      const [dx, dz] = [eye.x - center.x, eye.z - center.z];
      const isFacing = Math.sin(heading) * dx + Math.cos(heading) * dz > 0;
      const isKept = this.lamp !== null && center.distanceTo(this.lamp.center) < 0.3;
      const way = center.distanceTo(focus) * (isFacing ? 1 : 2.5) * (isKept ? 0.6 : 1);
      if (way >= least) continue;
      least = way;
      const slot = objectModel(kind, variant).lamps.findIndex(
        ({ room }, i) => room === window.room && (this.lights[row * MAX_LAMPS + i] ?? 0) > 0,
      );
      nearest = { row, slot, window, center };
    }
    return nearest;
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

  /**
   * How much of an open sky and a lit land an eye has around it, from 0 to 1. In a room it is what the
   * windows of that room leave: the angle that their glass takes up there, as a share of half of all
   * directions. Upright glass lets in about a quarter of what falls on level ground, half of it from
   * the sky and half from the land. At the glass itself the share is 1, as it is outside, so nothing
   * jumps on the way through.
   */
  openFor(eye: Vector3): number {
    for (const [row, p] of this.placements.entries()) {
      const [dx, dy, dz] = [eye.x - p.x, (eye.y - p.y) / p.scale, eye.z - p.z];
      if (dy < 0 || dy > 20 || dx * dx + dz * dz > 900 * p.scale * p.scale) continue;
      const model = objectModel(p.kind, p.variant);
      const { width, depth, height, windows } = model;
      const [s, c] = [Math.sin(p.heading) / p.scale, Math.cos(p.heading) / p.scale];
      const [x, z] = [c * dx - s * dz, s * dx + c * dz];
      if (windows.length === 0 || dy > height) continue;
      if (Math.abs(x) > width / 2 || Math.abs(z) > depth / 2) continue;
      // Whoever takes a house apart begins with the roof.
      const wreck = isTakenApart(this.marks[row] ?? 0) ? wreckIn(this.worn[row]!) : 0;
      if (wreck > 0 && FLOOR_LEFT * 2 ** (5 * (1 - wreck)) < height) continue;
      // The box around a building holds open air as well, beside whatever is round or has a corner.
      const room = roomAround(model, [x, dy, z]);
      if (room === null) continue;
      let seen = 0;
      for (const w of windows) {
        if (w.room !== room) continue;
        const [sin, cos] = [Math.sin(w.heading), Math.cos(w.heading)];
        const [right, up, ahead] = [w.center[0] - x, w.center[1] - dy, w.center[2] - z];
        const away = Math.max(right * sin + ahead * cos, 0);
        const aside = right * cos - ahead * sin;
        const corner = (a: number, b: number): number =>
          Math.atan2(a * b, away * Math.hypot(a, b, away));
        const [l, r] = [aside - w.width / 2, aside + w.width / 2];
        const [t, b] = [up + w.height / 2, up - w.height / 2];
        seen += corner(r, t) - corner(l, t) - corner(r, b) + corner(l, b);
      }
      const share = clamp(seen / (2 * Math.PI), 0, 1);
      return share * lerp(0.25, 1, share);
    }
    return 1;
  }

  /**
   * Notes where the star reaches the ground of the town. Walls ask it how much light comes to them from
   * there. It is drawn with the shadows, so hardly ever while the hour stands still.
   */
  private lightGround(): void {
    const half = clamp(this.core * 1.15 + 10, 60, MOST_GROUND_LIT);
    this.own.uGroundLitArea.set(half, (2 * half) / GROUND_LIT_SIDE);
    this.tools.draw(this.tools.materials.groundLit, this.groundLit);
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
   * The side from which one looks at the water before the lamps. The film never leaves the shore. A
   * free eye may stand anywhere, and has to turn some way before the lamps are gathered again.
   */
  private sideOf(front: number, { position, hand }: Pick<EyePose, 'position' | 'hand'>): number {
    if (!hand) return front;
    const [dx, dz] = [position.x - hand.focus.x, position.z - hand.focus.z];
    // Straight from above, every side is as good.
    if (Math.hypot(dx, dz) < 0.1 * hand.above) return this.seaLampsFrom;
    const now = Math.atan2(dx, dz);
    if (Math.cos(now - this.seaLampsFrom) > Math.cos(SEA_LAMP_TURN * 0.7)) return this.seaLampsFrom;
    return Math.round(now / SEA_LAMP_TURN) * SEA_LAMP_TURN;
  }

  /**
   * Picks the lamps that lie on the water. Windows close to each other share a path, the more so
   * the farther they stand from the eye, until no more are left than the shader can hold.
   */
  private gatherSeaLamps(front: number, eye: Pick<EyePose, 'position' | 'hand'>): void {
    const from = this.sideOf(front, eye);
    if (!this.seaLampsStale && from === this.seaLampsFrom) return;
    this.seaLampsStale = false;
    this.seaLampsFrom = from;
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
      center.x * Math.sin(from) + center.z * Math.cos(from);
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
      // The real lamp behind the window that is looked at lights the ground there.
      if (w.row === this.lamp?.row && w.window === this.lamp.window) continue;
      // A whole greenhouse glows, not only its windows.
      const { kind, variant } = this.placements[w.row]!;
      const wide = kind === 'greenhouse' ? 4 : 1;
      if (kind === 'deck-lamp') {
        // Its hood throws the light down, all around the pole.
        // It shines once, however many openings its version has.
        if (w.window !== objectModel(kind, variant).windows[0]) continue;
        spots.push(w.center.x, w.center.z, 0, DECK_LAMP_REACH);
        const strength = w.level * DECK_LAMP_POOL;
        lights.push(...w.color.map((c) => c * strength), -3 - w.height);
        continue;
      }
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

  /**
   * Brings the maps of shadows up to date, as far as something in them has changed. When a picture of a
   * free eye `isBusy` with a new lamp, the maps of the star stay where they are.
   */
  private keepShadows(
    world: WorldData,
    hand: HandPose | undefined,
    isBusy: boolean,
    eye: Vector3,
  ): void {
    const hasStar = world.look.star !== null;
    const isLit = this.lightLamp();
    // By night the maps wait for the star to come back, and nobody sees where they lie.
    const isDark = (this.tools.shared.uStarDirection!.value as Vector3).y < DARK_BELOW;
    const starStale = hasStar && this.shadowsStale && !(isDark && this.hasShadows);
    const lampStale = isLit && this.lampStale;
    const isDay = hasStar && this.star.y > 0;
    // The eye that the maps are for has moved, even if none of them has to.
    for (const i of [0, 1]) this.own.uShadowShare.setComponent(i, this.areas.shareOf(i, hand, eye));
    const mayMove = isDay && !isDark && !starStale && !(hand && isBusy);
    // While the eye slides, each picture pays for one new map at most.
    const moved = mayMove ? this.areas.follow(hand, eye) : null;
    if (!starStale && !lampStale && !this.hasStepped) {
      if (moved !== null) this.renderShadows(world, [moved], () => null);
      if (moved === 1) this.lightGround();
      return;
    }
    this.hasStepped = false;
    // One look at what moves serves both, so it counts as anew only if both are.
    const changes = this.copies.sortOut(
      (starStale || !hasStar || this.star.y <= 0) && (lampStale || !isLit),
    );
    if (starStale) {
      this.areas.settle(hand, eye);
      this.renderShadows(world, [...SHADOW_HALVES.keys()], () => null);
      this.shadowsStale = false;
      this.hasShadows = true;
      if (isDay) this.lightGround();
    } else if (isDay) {
      const maps = [...SHADOW_HALVES.keys()].filter((i) => i < KEPT_MAPS || i === moved);
      this.renderShadows(world, maps, (i) => (i === moved ? null : changes));
    }
    if (isLit) this.renderLamp(lampStale ? null : changes);
    // Nobody follows what moves around a dark lamp. A star that rises has moved, which counts anyway.
    this.lampStale = !isLit;
  }

  /**
   * Keeps what stands still in some parts of a square. What moves comes later, for all squares of a
   * map at once.
   */
  private keep(
    map: KeptDepths,
    { square, camera, choose }: Omit<Waiting, 'isStale'>,
    size: number,
    parts: readonly (Vector4 | null)[],
    hasRested: boolean,
  ): Waiting {
    const { ground } = this.tools;
    for (const part of parts) {
      const beam = beamOf(camera, part, size);
      choose(beam, 'still');
      for (const patch of ground.children as Mesh[])
        patch.visible = !part || beam.intersectsSphere(patch.geometry.boundingSphere!);
      map.draw(square, camera, { kept: true, part });
    }
    for (const patch of ground.children) patch.visible = true;
    const hadGround = ground.visible;
    ground.visible = false;
    const isMore = hasRested && choose(beamOf(camera), 'rested');
    if (isMore) map.draw(square, camera, { kept: true, clear: false });
    ground.visible = hadGround;
    return { square, camera, choose, isStale: parts.length > 0 || isMore };
  }

  /** Draws what moves. A square in which nothing does and nothing did stays as it is. */
  private finish(map: KeptDepths, waiting: readonly Waiting[]): void {
    const { ground } = this.tools;
    const hadGround = ground.visible;
    ground.visible = false;
    map.restore(
      waiting
        .filter(({ square, isStale }) => isStale || map.hasMore[square])
        .map(({ square }) => square),
    );
    for (const { square, camera, choose } of waiting) {
      map.hasMore[square] = choose(beamOf(camera), 'moving');
      if (map.hasMore[square]) map.draw(square, camera, { clear: false });
    }
    ground.visible = hadGround;
  }

  /** Draws some maps of the star. See `renderShadow` for what `changesIn` says of each. */
  private renderShadows(
    world: WorldData,
    maps: readonly number[],
    changesIn: (map: number) => Changes | null,
  ): void {
    const waiting = maps.map((i) => this.renderShadow(world, i, changesIn(i)));
    this.finish(
      this.shadowMap,
      waiting.filter((one) => one !== null),
    );
  }

  /**
   * Draws one map of the star: all of it, or, with `changes`, only what has changed in one that shows
   * single walkers. Returns that one, because it has yet to get what moves.
   */
  private renderShadow(world: WorldData, i: number, changes: Changes | null): Waiting | null {
    const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    const relief = world.look.relief * 2.4;
    const size = this.tools.shadowSize;
    const area = this.areas.all[i]!;
    const { half } = area;
    const texel = (2 * half) / size;
    const camera = starCamera(area, this.star, relief, texel);
    this.own.uShadowMatrix[i]!.copy(bias)
      .multiply(camera.projectionMatrix)
      .multiply(camera.matrixWorldInverse);
    this.own.uShadowTexel.setComponent(i, texel);
    // The widest map is for hills, unless the town grows out of the one before it.
    const coarse = i === 3 && this.town < SHADOW_HALVES[2] * 0.75 ? 6 : 2.5;
    const choose = (beam: Frustum, which: Casters): boolean =>
      this.chooseCasters(beam, texel * coarse, texel, which);
    // Craters shade themselves. Here they would do it again, with the corners of their triangles.
    // The widest map does not even know them, but houses in it still have to stand on the ground.
    this.tools.shared.uFilled!.value = i === 3 && coarse === 6 ? 1 : 0.5;
    let waiting: Waiting | null = null;
    if (i < KEPT_MAPS) {
      const parts = changes ? partsOf(changes.left, camera, half, size) : [null];
      const hasRested = changes?.hasRested ?? false;
      waiting = this.keep(this.shadowMap, { square: i, camera, choose }, size, parts, hasRested);
    } else {
      choose(beamOf(camera), 'all');
      this.shadowMap.draw(i, camera);
    }
    this.tools.shared.uFilled!.value = 0;
    return waiting;
  }

  /** Puts the lamp that throws shadows where it hangs. Returns whether it burns. */
  private lightLamp(): boolean {
    const lampPosition = this.own.uLampPosition;
    lampPosition.set(0, 0, 0, 0);
    if (!this.lamp) return false;
    const { row, slot, window } = this.lamp;
    const p = this.placements[row]!;
    const model = objectModel(p.kind, p.variant);
    const level = this.roomLevel(row, model, window.room);
    const { x, y, z } = this.toWorld(p, model.lamps[slot]!.at);
    lampPosition.set(x, y, z, level * 34);
    return level > 0;
  }

  /**
   * Draws what that lamp sees, so that its light falls out in the right shape.
   * With `changes`, what stands still comes from before as far as it can.
   */
  private renderLamp(changes: Changes | null): void {
    const { x, y, z } = this.own.uLampPosition;
    const lamp = new Vector3(x, y, z);
    const { row, window } = this.lamp!;
    const heading = this.placements[row]!.heading + window.heading;
    this.tools.ground.visible = false;
    const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    const look = (way: 1 | -1, matrix: Matrix4, angle: number, far: number): Waiting => {
      const camera = new PerspectiveCamera(angle, 1, 0.3, far);
      camera.position.copy(lamp);
      camera.lookAt(
        lamp.clone().add(new Vector3(Math.sin(heading) * way, -0.42, Math.cos(heading) * way)),
      );
      camera.updateMatrixWorld();
      matrix.copy(bias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      const beam = beamOf(camera);
      const isKept = changes && !changes.left.some((ball) => beam.intersectsSphere(ball));
      return this.keep(
        this.lampMap,
        {
          square: way === 1 ? 0 : 1,
          camera,
          choose: (part, which) => this.chooseCasters(part, 0, 0.02, which),
        },
        LAMP_MAP,
        isKept ? [] : [null],
        changes?.hasRested ?? false,
      );
    };
    this.finish(this.lampMap, [
      look(1, this.own.uLampMatrix, 128, LAMP_REACH),
      look(-1, this.own.uLampBackMatrix, 146, 8),
    ]);
    this.tools.ground.visible = true;
  }
}
