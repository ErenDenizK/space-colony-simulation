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
  type Frustum,
  type Sphere,
  Box3,
  PerspectiveCamera,
  Points,
  Quaternion,
  RGBAFormat,
  RedFormat,
  Scene,
  Vector3,
  Vector4,
  type Texture,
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
import { GroundMap, nearPatch, NOTHING, touches, type Area } from './ground-map.ts';
import { beamOf, KeptDepths, partsOf } from './kept-depths.ts';
import type { Rgb } from './look.ts';
import { dazzledBy, landShare, type Pane } from './night.ts';
import { isTakenApart, TONE_ROOM, toneBuilt, withBuilt } from './marks.ts';
import { standing } from './unfolding.ts';
import { wreckIn } from './neglect.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import { isCabins } from './objects/home-ship.ts';
import { CRATES } from './objects/homes.ts';
import { meshesOnTheWay, type Arrival } from './objects/library.ts';
import { MAX_LAMPS, type ObjectModel, type Opening } from './objects/model.ts';
import type { Movement } from './objects/motions.ts';
import type { WornPath } from './paths.ts';
import { ownerOrSpot } from './names.ts';
import { Streets } from './streets.ts';
import { PLAIN_SHADE } from './suits.ts';
import { FootShade, type Feet } from './foot-shade.ts';
import type { Way } from './ways.ts';
import type { NearStone, NearStones } from './near-stones.ts';
import type { InUse } from './prints.ts';
import { raisedRow } from './raised.ts';
import type { Placement } from './settlement.ts';
import { SHADOW_HALVES, ShadowAreas, starCamera } from './shadow-areas.ts';
import type { Bank, Obstacle, Settling, Treading } from './settling.ts';
import { SEA_LAMPS } from './shaders/sea.ts';
import type { Lay } from './shore.ts';
import { stonesAtShore, type ShoreStone } from './shore-stones.ts';
import { standingIn, StandingMap } from './sea-standing.ts';
import type { EyePose } from './stage.ts';
import { Turns } from './turns.ts';
import type { Ring } from './warmth.ts';
import { WATER_ANSWERS } from './wet-switch.ts';
import type { Work } from './work.ts';
import type { WorldData } from './world.ts';

/** What the traffic brings along although it hardly ever moves. See `Town.moor`. */
const MOORED: ReadonlySet<ObjectKind> = new Set<ObjectKind>(['ship-hull', 'boulder']);

/** How far the lamp that throws shadows is followed, in meters. */
const LAMP_REACH = 80;
/** In pictures up to this height, in meters, that lamp is the one that a free eye looks at. */
const SHARP_LAMP_BELOW = 45;
/** The eye slides over this share of the picture before another lamp may take over. */
const LAMP_STEP = 0.04;
/** So many of the star's maps are fine enough for walkers, rotors, and doors. */
const KEPT_MAPS = 2;
/** Number of the maps of the lamp among all maps of shadows. They come after those of the star. */
const LAMP = SHADOW_HALVES.length;
/** How often each map gets its turn while all are out of date. */
const TURNS = [3, 3, 2, 2, 3] as const;
/**
 * If the star has moved farther than this since a map was drawn, all are drawn at once, because a
 * shadow would break where two maps meet. In radians.
 */
const FAR_STAR = 0.25;
/** Meshes that arrive one after the other change the shadows together, in milliseconds. */
const GATHERED = 250;
/** Where more things than this have changed, all maps are drawn anew. */
const MANY = 300;
/** Ground that changes lies no farther above or below the middle of the picture, in meters. */
const UNEVEN = 15;
/** The skin of the ground also reads what lies so far beside it, in meters. */
const BESIDE_SKIN = 2;
/** With the star so far below the horizon, as a sine, not even a hill near the town has its light. */
const DARK_BELOW = -0.08;
/** Texels along each side of what that lamp sees. */
const LAMP_MAP = 1024;
/** Size of a point of that map where its light falls, in meters. */
const LAMP_TEXEL = 0.02;
/** Ground on which nobody has ever walked. */
const UNTRODDEN: Treading = { depth: 0, rim: 0, bowl: 0, sink: 0, walks: 0, pressing: 0 };
/** Color and strength of a beacon that still burns over a dead town. */
const BEACON_LIGHT: readonly [number, number, number] = [9, 1.5, 0.9];
/** How much of that light reaches the ground below the mast. */
const BEACON_POOL = 0.0035;
/** How bright the lamp on a deck is, and how far its light reaches there, in meters. */
const DECK_LAMP_POOL = 4.6;
const DECK_LAMP_REACH = 16;
/** The opening of a lit door, in meters (estimate, the same for all ways to build). */
const DOOR = { width: 0.95, height: 2 } as const;
/**
 * What the walls and the ground around a building with light in it send on, how far that goes in meters, and
 * how far it counts for the size of the map. An eye close to the ground sees the share `near` of it. From as
 * high as `high` it opens for the land, so it sees all, and a town stands in its own light. Beside a lit window
 * it has closed for that, and the dark begins a few steps away. Pale ground sends more back and needs less.
 */
const AROUND = {
  ...{ light: 0.034, most: 0.36, reach: 45, counts: 30 },
  ...{ near: 0.3, low: 8, high: 300, soil: 0.2 },
  /** Share of its color that this light keeps for eyes that have opened for the night. */
  color: 0.7,
};
/** Nothing of a town stands or flies higher above its middle than this, in meters. */
const HIGHEST = 600;
/** Number of soft lamps that light the air. The shaders count on it. */
const GLOWS = 6;
/** Things that hang in the air, stand indoors, or are too slim take no sky light from the ground. */
const CASTS_SHADE = {
  has: (kind: ObjectKind): boolean =>
    kind !== 'lifting-envelope' &&
    kind !== 'platform' &&
    kind !== 'mast' &&
    // Its cloth does, as far as it hangs.
    kind !== 'scaffold' &&
    kind !== 'person' &&
    // The house below it casts the shade of both.
    kind !== 'grown' &&
    kind !== 'bench' &&
    kind !== 'sitter' &&
    kind !== 'pennant' &&
    kind !== 'landing-pad' &&
    kind !== 'spoil-heap' &&
    kind !== 'stone' &&
    // Four rods and a cord take no sky from the ground between them.
    kind !== 'stakes' &&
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
/** A window with light behind it. Lengths are in meters. */
interface LitWindow {
  row: number;
  window: Opening;
  level: number;
  center: Vector3;
  /** Direction that it faces in the world. */
  heading: number;
  /** As much of it as light comes out of. */
  area: number;
  /** Above the ground. */
  height: number;
  /** Share of it that light comes out of. */
  share: number;
  color: Rgb;
}
/** From far away, a cabin with so much open window is half as bright as the window of a house. */
const CABIN_AREA = 0.6;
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

/** What a map of shadows gets: all of it, or only what has changed. */
type Renewal = 'all' | Changes;

/**
 * What a map gets that still waits for its turn: what moves, and what has just come to rest. A house whose door
 * has closed no longer counts as moving, and without it the light of its lamp would fall through its walls
 * until the turn comes.
 */
export const whileWaiting = ({ hasRested }: Changes): Changes => ({ left: [], hasRested });

/** How a map of the star was drawn when it was last drawn as a whole. */
interface Drawn {
  camera: OrthographicCamera;
  beam: Frustum;
  star: Vector3;
  half: number;
  texel: number;
  /** Smaller things throw no shadow there, in meters. */
  least: number;
}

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
export interface StageTools {
  renderer: WebGLRenderer;
  /** The uniforms that every material reads. */
  shared: Record<string, IUniform>;
  materials: {
    pools: RawShaderMaterial;
    sparks: RawShaderMaterial;
    footShade: RawShaderMaterial;
    terrain: RawShaderMaterial;
    /** The same for a world with a sea. */
    shore: RawShaderMaterial;
    terrainDepth: RawShaderMaterial;
  };
  materialsFor: (model: ObjectModel) => ModelMaterials;
  /** Whether something can be drawn with a material without waiting for the card. */
  canDraw: (material: RawShaderMaterial) => boolean;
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
  lean = 0,
): Matrix4 {
  return new Matrix4().compose(
    new Vector3(x, y, z),
    turn.setFromEuler(new Euler(0, heading, roll + lean, 'YXZ')),
    new Vector3(scale, scale * grown, scale),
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
  /** Shade on the ground below those who are outside, in a new look of `figures.ts`. */
  private readonly footShade: FootShade;
  /** Stones around the eye. Others take their place every few steps. */
  private readonly strewn: Copies;
  /** The rafts that carry it, at sea. */
  flotilla: Flotilla | null = null;
  private stones: readonly NearStone[] = [];
  private stonesStale = false;
  private placements: readonly Placement[] = [];
  private grown: number[] = [];
  private worn: number[] = [];
  private tones: readonly number[] = [];
  /** What the past has left on each building, packed. */
  private marks: number[] = [];
  private aprons: number[] = [];
  /** How buildings move, by their row. */
  private acts: ReadonlyMap<number, Movement> = new Map();
  /** The number of each row among the copies. */
  private copyOf = new Map<number, number>();
  /** Distance of the farthest building from the middle, in meters. */
  private town = 0;
  /** Half the width of the settlement, in meters. */
  reach = 0;
  /** The whole town is smaller than a point or behind the world, so that at most its lights show. */
  private isAway = false;
  private lights = new Float32Array(0);
  private target: TargetWindow | null = null;
  /** The window that is seen from closest up. For the film, that is the target. */
  private lamp: LampWindow | null = null;
  /** Where a free eye looked, and from where, when that window was chosen. Null before that. */
  private lampSeen: { focus: Vector3; position: Vector3 } | null = null;
  private litTexture: DataTexture | null = null;
  private lampPlaces: DataTexture | null = null;
  private readonly streets = new Streets();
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
  /** Another number whenever something has grown or gone. The rain looks at the roofs again then. */
  shape = 0;
  private walksStale = true;
  private readonly areas = new ShadowAreas();
  private readonly star = new Vector3(0, 1, 0);
  private copiesStale = true;
  private readonly turns = new Turns(TURNS);
  private readonly drawn: (Drawn | null)[] = SHADOW_HALVES.map(() => null);
  /** What the two maps of the lamp see, or none as long as they show no lamp that burns. */
  private lampBeams: Frustum[] = [];
  /** Meshes and motions whose shadows the maps have yet to show, and when the first one came. */
  private readonly arrived = new Set<NonNullable<Arrival>>();
  private arrivedAt = 0;
  /** Whether another picture is needed, although nothing in the town has changed since the last. */
  isBehind = false;
  /** Whether the maps of shadows show what the lamp of the night sees, and not what the star does. */
  shadesNight = false;
  /** Whether the maps of shadows have been drawn at least once. */
  private hasShadows = false;
  /** Something small has moved close to the settlement. */
  private hasStepped = false;
  private poolsStale = true;
  private panes: Pane[] | null = null;
  /** What `dazzleAt` found for the eye of this picture. */
  private dazzled = 0;
  /** Whether the map of the pools shows them as they are, and how much light around homes it has. */
  private poolsDrawn = false;
  private around = 0;
  /** The windows are at other places than those that the lights were last set for. */
  private windowsStale = true;
  private seaLamps: SeaLamp[] = [];
  private seaLampsStale = true;
  /** Side of the town from which they are seen, as an angle around y. */
  private seaLampsFrom = 0;
  private stonesInSurf: ShoreStone[] = [];
  /** The placements that `stonesInSurf` was made from. */
  private shoreStonesOf: readonly Placement[] | null = null;
  private readonly standingMap = new StandingMap();
  private moored: readonly Placement[] = [];
  /** How much of each placement stood when that map was last looked at. */
  private standingOf: readonly number[] | null = null;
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
    this.footShade = new FootShade(tools.materials.footShade);
    this.solids.add(this.footShade.mesh);
    this.settled = new GroundMap(tools.renderer, tools.shared, tools.settledSize);
    this.settled.canDraw = tools.canDraw;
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
      uFloorLeft: 0,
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

  /**
   * Leaves out all but the lights where nobody could make out the rest: far above the world, or
   * behind it. `perRadian` is in pixels of the page.
   */
  recede({ look: { radius }, frame }: WorldData, eye: Vector3, perRadian: number): void {
    const away = eye.length();
    const high = Math.max(0, frame.distance - radius) + HIGHEST;
    const isSpeck = 2 * this.town * perRadian < away;
    // How far below the horizon of the middle an eye still sees the roofs at the edge.
    const dip = this.town / radius + Math.sqrt((2 * high) / radius);
    this.isAway = away > radius && (isSpeck || -eye.y / away > dip);
    for (const { solids, lines } of [this.copies, this.traffic, this.strewn])
      solids.visible = lines.visible = !this.isAway;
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
    this.tread(null);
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
    const before = this.settled.version;
    this.settled.set(settling, rain, tread, bank, treading);
    this.walksStale = true;
    const areas = this.settled.changedSince(before);
    this.drawn.forEach((map, i) => {
      if (!map) return;
      const { y } = this.areas.all[i]!.center;
      const isIn = ([minX, minZ, maxX, maxZ]: Area): boolean =>
        minX === -Infinity ||
        map.beam.intersectsBox(
          new Box3(new Vector3(minX, y - UNEVEN, minZ), new Vector3(maxX, y + UNEVEN, maxZ)),
        );
      if (areas.some(isIn)) this.turns.ask(i);
    });
  }

  /** The next frame draws everything anew that was drawn once, also what the graphics card lost. */
  forget(): void {
    this.copiesStale = true;
    this.hasShadows = false;
    this.lampBeams = [];
    this.turns.ask(...TURNS.keys());
    this.poolsStale = true;
    this.settled.forget();
    this.floor.forget();
  }

  /** Where work that takes long goes on between pictures, or null if it has to be done at once. */
  set work(work: Work | null) {
    this.floor.work = work;
    this.copies.work = work;
  }

  /** Runs whenever such work has changed something that the picture shows. */
  set onChange(changed: () => void) {
    this.floor.onChange = changed;
    this.copies.onBuilt = (level) => {
      this.arrive(level);
      changed();
    };
  }

  /**
   * A mesh or a motion has arrived. The eye sees it in the next picture, and only the maps of shadows
   * in which it stands have to follow.
   */
  arrive(what: NonNullable<Arrival>): void {
    if (this.arrived.size === 0) this.arrivedAt = performance.now();
    this.arrived.add(what);
  }

  /** What draws the map of heaped and trodden ground. See `GroundMap.layers`. */
  get settledLayers(): readonly Mesh[] {
    return this.settled.layers;
  }

  /** All programs that draw the maps of its ground. */
  get programs(): RawShaderMaterial[] {
    return [...this.settled.programs, ...this.floor.programs];
  }

  /**
   * Points the star, or what throws the shadows of the night. The shadow maps are redrawn only when it
   * has moved.
   */
  setStar(direction: Vector3): void {
    if (direction.equals(this.star)) return;
    this.star.copy(direction);
    this.turns.ask(...SHADOW_HALVES.keys());
  }

  /**
   * Brings the maps of this town up to date for an eye above ground of some height. Call `hold`
   * first. All of them show what is there `atOnce`, or one after the other in the next pictures. The
   * maps of the skin are `floorSize` texels wide, or not there if nothing in this picture reads them.
   */
  prepare(
    world: WorldData,
    eye: Pick<EyePose, 'position' | 'target' | 'fieldOfView' | 'hand'>,
    ground: number,
    atOnce = true,
    floorSize = this.tools.floorSize,
  ): void {
    // The ground throws shadows too, so it takes its shape first.
    const renewed = this.settled.prepare(nearPatch(eye, ground), atOnce);
    const { canDraw, materials } = this.tools;
    const [canSkin, canPool] = [this.floor.programs.every(canDraw), canDraw(materials.pools)];
    // The skin runs over the shape below it.
    const isSkin = ({ x, y, z }: Vector3): boolean =>
      z > 0 && renewed.some((area) => touches(area, x, y, z + BESIDE_SKIN));
    if (this.floor.tiles.some(isSkin)) this.floor.forget();
    const isFirm = !world.look.cloudWorld && !world.look.landless;
    if (this.walksStale && isFirm) {
      this.walksStale = false;
      this.floor.setWalks(...this.walked(), world.surface.footing);
    }
    if (isFirm) {
      const size = canSkin ? floorSize : 0;
      this.floor.prepare(this.tools.renderer, eye.position, eye.target, ground, size);
    }
    this.own.uFloorLeft = this.floor.left;
    // Their row in the table of lights comes after the last one of the settlement.
    if (this.copiesStale || this.stonesStale) this.arrangeStones();
    if (this.copiesStale) this.arrangeCopies();
    this.noticeArrivals(atOnce);
    const isBusy = this.chooseLamp(eye);
    // Whatever has moved by then, the maps learn once somebody comes back. Until then, none is late.
    if (this.isAway) this.isBehind = false;
    else this.keepShadows(world, eye, isBusy, atOnce);
    this.isBehind ||= this.settled.isBehind || this.arrived.size > 0;
    this.isBehind ||= !canPool || (floorSize > 0 && !canSkin);
    const above = Math.max(eye.position.y - ground, 1);
    const around =
      lerp(
        AROUND.near,
        1,
        smoothstep(Math.log(AROUND.low), Math.log(AROUND.high), Math.log(above)),
      ) *
      (1 - this.dazzled) *
      Math.min(1, AROUND.soil / landShare(world.look.ground, world.soil[0]));
    if (this.poolsStale) this.buildPools();
    if (Math.abs(around - this.around) > 0.02 || (around === 0 && this.around > 0)) {
      this.around = around;
      this.poolsDrawn = false;
    }
    if (!this.poolsDrawn && canPool) this.drawPools();
    if (world.sea) this.gatherSeaLamps(world.front, eye);
  }

  /** The ways and homes that people have used, and how much somebody still does. */
  private walked(): [ways: InUse<Way>[], homes: InUse<Placement>[]] {
    const { fresh } = this.settled;
    const usedAt = (row: number): number => fresh[row] ?? 1;
    return [
      this.streets.inUse(usedAt),
      this.placements.flatMap((what, row) =>
        (this.grown[row] ?? 0) > 0.6 ? [{ what, used: usedAt(row) }] : [],
      ),
    ];
  }

  /**
   * Chooses how exactly everything is drawn for this eye. `perRadian` is in device pixels. Finer
   * meshes come before a moving eye needs them if it `asksAhead`.
   */
  choose(camera: PerspectiveCamera, perRadian: number, asksAhead = false): void {
    if (this.isAway) return;
    this.copies.choose(camera, perRadian);
    if (asksAhead) this.copies.askAhead();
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

  /** Notes what comes with the traffic but lies in one place: the old ship, and stones on the heap. */
  private moor(moving: readonly Placement[]): void {
    const moored = moving.filter(({ kind }) => MOORED.has(kind));
    const isSame =
      moored.length === this.moored.length &&
      moored.every(({ x, z, scale, variant }, i) => {
        const was = this.moored[i]!;
        const away = Math.hypot(x - was.x, z - was.z) + Math.abs(scale - was.scale);
        return away < 0.5 && variant === was.variant;
      });
    if (isSame) return;
    this.moored = moored;
    this.standingOf = null;
  }

  /** The map of what stands in the water around the town, or null if nothing does. */
  standing(world: WorldData): Texture | null {
    if (this.standingOf !== this.grown) {
      this.standingOf = this.grown;
      const all = [...this.placements, ...this.moored];
      this.standingMap.set(standingIn(all, this.grown, world));
    }
    return this.standingMap.texture;
  }

  /**
   * Places the objects. Rows of `growth`, `wear`, `marks`, and `apron` match `placements`. The last
   * one is that of `Shown` in `sites.ts`. The ways on the ground change with the next `tread`.
   */
  setSettlement(
    placements: readonly Placement[],
    paths: readonly WornPath[],
    growth: (row: number) => number,
    wear: (row: number) => number,
    marks: (row: number) => number = () => 0,
    apron: (row: number) => number = () => 1,
  ): void {
    // Long before somebody builds a thing, its plainest mesh is there, so it is never missing.
    if (placements.length !== this.placements.length)
      for (const model of new Set(placements.map((p) => objectModel(p.kind, p.variant))))
        model.levels.at(-1)?.request();
    this.placements = placements;
    this.grown = placements.map((_, row) => growth(row));
    this.worn = placements.map((_, row) => wear(row));
    this.marks = placements.map((_, row) => marks(row));
    this.aprons = placements.map((_, row) => apron(row));
    this.shape = this.grown.reduce((sum, stands, row) => sum + stands * (row + 1), 0);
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
    // Feet wear a new way while people heap soil against the walls, and not all at once.
    this.streets.lay(
      placements,
      paths,
      (row) => this.grown[row]! * Math.min(1, 2 * (this.aprons[row] ?? 1)),
    );
    this.walksStale = true;
    this.copiesStale = true;
    this.poolsStale = true;
    this.windowsStale = true;
    this.panes = null;
  }

  /**
   * Presses the ways into the ground on which people go by now, as far as they have worn it after
   * some seconds, or at once without seconds. Returns whether that has changed anything.
   */
  tread(seconds: number | null): boolean {
    const stretches = this.streets.at(seconds);
    if (!stretches) return false;
    this.settled.setWays(stretches);
    this.walksStale = true;
    return true;
  }

  /** Changes how things look, but not their shape: their colors, and the plants in the beds. */
  setWear(wear: readonly number[]): void {
    if (wear.every((value, row) => value === this.worn[row])) return;
    this.worn = [...wear];
    this.copiesStale = true;
  }

  /** How much light the walls of each thing throw back, against the design. By row, like the wear. */
  setTones(tones: readonly number[]): void {
    if (tones.every((value, row) => value === this.tones[row])) return;
    this.tones = tones;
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
      const owner = p.on === undefined ? p : this.placements[p.on]!;
      // Those of a scaffold and its cloth follow from its shape, which stays as long as it stands.
      const isAround = p.kind === 'scaffold' || p.kind === 'site-cloth';
      const random = isAround
        ? new RandomStream('tone', 'site', p.variant)
        : new RandomStream('tone', ownerOrSpot(owner));
      this.copyOf.set(row, copies.length);
      copies.push({
        model: objectModel(p.kind, p.variant),
        matrix: placed(p, turn, tall, lean),
        state: [
          raisedRow(row, p.up),
          this.worn[row]!,
          random.uniform(),
          p.dyes ??
            random.between(0.9, 1.06) * (this.tones[row] ?? 1) +
              TONE_ROOM * withBuilt(this.marks[row]!, built, this.aprons[row]!),
        ],
        scale: p.scale,
        motion: this.acts.get(row) ?? p.motion,
      });
    });
    this.shade(this.copies.set(copies));
    this.hasStepped = true;
  }

  /** Asks for the maps of shadows in which any of these balls lies. */
  private shade(balls: readonly Sphere[]): void {
    const isIn = (beam: Frustum, least: number): boolean =>
      balls.length > MANY ||
      balls.some((ball) => 2 * ball.radius >= least && beam.intersectsSphere(ball));
    this.drawn.forEach((map, i) => {
      if (map && isIn(map.beam, map.texel)) this.turns.ask(i);
    });
    if (this.lampBeams.some((beam) => isIn(beam, 0))) this.turns.ask(LAMP);
  }

  /** Finds out which maps of shadows show something else with the meshes that have arrived. */
  private noticeArrivals(atOnce: boolean): void {
    const { arrived, copies } = this;
    const isDue = atOnce || meshesOnTheWay() === 0 || performance.now() - this.arrivedAt > GATHERED;
    if (arrived.size === 0 || !isDue) return;
    this.drawn.forEach((map, i) => {
      if (!map || this.turns.has(i)) return;
      // What is outside counts as moving, so the finer maps draw it all the time.
      const all = i < KEPT_MAPS ? [copies] : [copies, this.traffic, this.strewn];
      if (all.some((one) => one.castsAnew(arrived, map.beam, map.least, map.texel)))
        this.turns.ask(i);
    });
    if (this.lampBeams.some((beam) => copies.castsAnew(arrived, beam, 0, LAMP_TEXEL)))
      this.turns.ask(LAMP);
    this.hasStepped = true;
    arrived.clear();
  }

  /**
   * Changes a few rows of `setSettlement`: how much of each stands, and which version it is. Nothing
   * is laid out anew for that, so people may do it in any picture.
   */
  restate(rows: ReadonlyMap<number, { variant: number; grown: number }>): void {
    let hasChanged = false;
    const placements = this.placements.map((p, row) => {
      const now = rows.get(row);
      if (!now || (now.variant === p.variant && now.grown === this.grown[row])) return p;
      hasChanged = true;
      // Cloth takes light from the ground around it, as far as it hangs.
      if (now.grown !== this.grown[row]) this.poolsStale = true;
      this.grown[row] = now.grown;
      return now.variant === p.variant ? p : { ...p, variant: now.variant };
    });
    if (!hasChanged) return;
    this.placements = placements;
    // The new copies tell which maps of shadows show it.
    this.copiesStale = true;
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

  /** What stands at one place, and then what is in its rooms. */
  modelsAt(row: number): ObjectModel[] {
    const guests = this.placements.filter(({ host }) => host === row);
    const all = [this.placements[row]!, ...guests].map((p) => objectModel(p.kind, p.variant));
    return [...new Set(all)];
  }

  /**
   * Draws what stands in the way of the rain, as seen along its way, into the target that is set.
   * People and rovers are left out. They pass, so the ground below them is as wet as the rest.
   */
  drawShelter(camera: Camera): void {
    this.chooseCasters(beamOf(camera), 0, 0.02, 'all');
    this.traffic.depths.visible = false;
    this.tools.renderer.render(this.tools.shadows, camera);
  }

  /**
   * Places what moves outside. Cheap enough for every frame, except for the shadows. `feet` is where
   * people take light from the ground.
   */
  setTraffic(placements: readonly Placement[], shadows = true, feet: Feet | null = null): void {
    this.footShade.lay(feet?.people ?? [], feet?.soles ?? []);
    const turn = new Quaternion();
    const copies = placements.map((p): Copy => ({
      model: objectModel(p.kind, p.variant),
      matrix: placed(p, turn),
      state: [
        raisedRow(this.placements.length + (p.dark ? 1 : 0), p.up),
        p.neglect ?? 0,
        p.shade ?? PLAIN_SHADE,
        toneBuilt(p.dug ? 2 : 1, p.built ?? 1),
      ],
      scale: p.scale,
      motion: p.motion,
    }));
    this.traffic.set(copies);
    if (WATER_ANSWERS) this.moor(placements);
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
        matrix: placed(p, turn, p.flat),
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

  /** How far lamps burn because a day is dark, from 0 to 1. Doors then throw light on the ground. */
  gloom = 0;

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
    this.panes = null;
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
    this.lampSeen = null;
    this.areas.setWindow(target ? this.windowPosition(target) : new Vector3());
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
    // Halfway back to the film, high over the roofs, it becomes the one at the end of the way. In
    // front of the window, the light on the ground would change its shape.
    if (hand && (hand.share ?? 1) === 1) {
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
    this.lampBeams = [];
    return true;
  }

  /** The lit window nearest to a place, rather one that the eye sees from outside than its back. */
  private lampNear(focus: Vector3, eye: Vector3): LampWindow | null {
    let nearest: LampWindow | null = null;
    let least = Infinity;
    for (const { row, window, center, heading } of this.litWindows()) {
      const { kind, variant } = this.placements[row]!;
      // The whole of a greenhouse or of a site glows, and not one lamp in it.
      if (kind === 'greenhouse' || kind === 'site-cloth') continue;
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

  /** How bright a room is, with all lamps that burn in it. 1 is one ordinary lamp. */
  private roomLevel(row: number, model: ObjectModel, room: number): number {
    let level = 0;
    model.lamps.forEach((lamp, i) => {
      if (lamp.room === room) level += this.lights[row * MAX_LAMPS + i] ?? 0;
    });
    // Eyes take two lamps in a window for a little more light than one.
    return level > 1 ? 1 + 0.35 * Math.log(level) : level;
  }

  /** How bright the lock behind the door of a home is. Its lamp hangs in a room that has no window. */
  private porchLevel(row: number): number {
    const { kind, variant } = this.placements[row]!;
    const { lamps, windows } = objectModel(kind, variant);
    return lamps.reduce(
      (most, { room }, i) =>
        windows.some((window) => window.room === room)
          ? most
          : Math.max(most, this.lights[row * MAX_LAMPS + i] ?? 0),
      0,
    );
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

  private *litWindows(): Generator<LitWindow> {
    for (let row = 0; row < this.placements.length; row += 1) {
      const p = this.placements[row]!;
      const model = objectModel(p.kind, p.variant);
      for (let slot = 0; slot < model.windows.length; slot += 1) {
        const w = model.windows[slot]!;
        const level = this.roomLevel(row, model, w.room);
        if (level <= 0) continue;
        // A curtain keeps some of the light in.
        const share = isCabins(model) ? model.through[slot]! : 1;
        yield {
          row,
          window: w,
          level,
          center: this.toWorld(p, w.center),
          heading: p.heading + w.heading,
          area: w.width * w.height * p.scale * p.scale * share,
          height: w.center[1] * p.scale + (p.up ?? 0),
          share,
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

  /**
   * The lights that one sees from far away, with how bright each of them is. A cabin of the ship is
   * one of them, at its clearest window: a point for every window would make a block of flats of it.
   */
  private *litPoints(): Generator<LitWindow & { strength: number }> {
    const cabins = new Map<string, LitWindow & { sum: number }>();
    for (const w of this.litWindows()) {
      const { kind, variant } = this.placements[w.row]!;
      if (!isCabins(objectModel(kind, variant))) {
        yield { ...w, strength: w.area < 1 ? 0.75 : 1 };
        continue;
      }
      const cabin = `${w.row}/${w.window.room}`;
      const before = cabins.get(cabin);
      const sum = (before?.sum ?? 0) + w.area;
      cabins.set(cabin, { ...(before && before.area >= w.area ? before : w), sum });
    }
    for (const { sum, ...w } of cabins.values()) yield { ...w, strength: sum / (sum + CABIN_AREA) };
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
    for (const w of this.litPoints()) {
      const n = new Vector3(Math.sin(w.heading), 0, Math.cos(w.heading));
      const at = w.center.clone().addScaledVector(n, 0.4);
      positions.push(at.x, at.y + 0.1, at.z);
      facings.push(n.x, n.y, n.z, Math.min(w.area / w.share, 6));
      const strength = Math.min(1.3, 0.55 + 0.45 * w.level) * w.strength;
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
    const around = new Map<number, Rgb>();
    let reach = 60;
    for (const w of this.litWindows()) {
      if (w.height > 12 || w.height < 0) continue;
      const shares = w.level * Math.min(w.area, 5);
      if (this.placements[w.row]!.kind !== 'deck-lamp')
        around.set(
          w.row,
          w.color.map((c, i) => c * shares + (around.get(w.row)?.[i] ?? 0)) as unknown as Rgb,
        );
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
    if (this.gloom > 0)
      for (const [row, p] of this.placements.entries()) {
        const { door } = objectModel(p.kind, p.variant);
        const level = p.kind === 'house' && door ? this.porchLevel(row) * this.gloom : 0;
        if (!door || level <= 0) continue;
        // The wall around it stands about half as far out as the floor before its threshold.
        const out = door.floorMeters / 2;
        const [right, floor, ahead] = door.at;
        const { x, z } = this.toWorld(p, [
          right + Math.sin(door.heading) * out,
          floor,
          ahead + Math.cos(door.heading) * out,
        ]);
        const middle = (floor + DOOR.height / 2) * p.scale;
        const far = 13 + middle * 4.5;
        const strength = level * DOOR.width * DOOR.height * p.scale * p.scale * 1.5;
        spots.push(x, z, p.heading + door.heading, far);
        lights.push(strength, strength, strength, middle + 0.4);
        reach = Math.max(reach, Math.abs(x) + far, Math.abs(z) + far);
      }
    for (const [row, sum] of around) {
      const { x, z, kind } = this.placements[row]!;
      const strongest = Math.max(...sum, 1e-6);
      const strength = AROUND.light * (kind === 'greenhouse' ? 2 : 1);
      const held = Math.min(strength, AROUND.most / strongest);
      spots.push(x, z, 0, AROUND.reach);
      const gray = (sum[0] + sum[1] + sum[2]) / 3;
      lights.push(...sum.map((c) => lerp(gray, c, AROUND.color) * held), -2.5);
      reach = Math.max(reach, Math.abs(x) + AROUND.counts, Math.abs(z) + AROUND.counts);
    }
    // The last light of a dead town catches the roofs around the mast.
    for (const at of lights.length > 0 ? [] : this.beacons()) {
      const far = 95;
      spots.push(at.x, at.z, 0, far);
      lights.push(...BEACON_LIGHT.map((c) => c * BEACON_POOL), -2);
      reach = Math.max(reach, Math.abs(at.x) + far, Math.abs(at.z) + far);
    }
    for (const [row, p] of this.placements.entries()) {
      // It comes evenly with what goes up, or the ground would darken from one picture to the next.
      // Behind a cloth, a building stands at once, so its shade takes over from that of the cloth.
      const grown = Math.min(1, this.grown[row]!) * Math.min(1, 2 * (this.aprons[row] ?? 1));
      if (grown <= 0) continue;
      // What stands on another piece takes no sky from the ground that the lowest one leaves.
      if (!CASTS_SHADE.has(p.kind) || (p.up ?? 0) > 0) continue;
      const model = objectModel(p.kind, p.variant);
      const banked = p.kind === 'house' && p.variant < CRATES ? 0.62 : 0.94;
      spots.push(p.x, p.z, p.heading, Math.hypot(model.width, model.depth) * 0.5 + 6);
      // A bare floor takes hardly any sky from the ground around it.
      const open = isTakenApart(this.marks[row] ?? 0) ? 0.75 * wreckIn(this.worn[row]!) : 0;
      lights.push(model.width * banked, model.depth * 0.94, 1 - (1 - open) * grown, -1);
      reach = Math.max(reach, Math.abs(p.x) + 40, Math.abs(p.z) + 40);
    }
    reach = Math.min(reach, 900);
    this.own.uPoolArea.set(0, 0, reach, this.own.uPoolArea.w);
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
    this.poolsStale = false;
    this.poolsDrawn = false;
  }

  /** How far lit windows close by have dazzled an eye, from 0 to 1. */
  dazzleAt(eye: Vector3): number {
    this.panes ??= Array.from(this.litWindows(), ({ center, heading, level, area }) => ({
      at: center,
      toward: new Vector3(Math.sin(heading), 0, Math.cos(heading)),
      strength: level * Math.min(area, 5),
    }));
    this.dazzled = dazzledBy(this.panes, eye);
    return this.dazzled;
  }

  private drawPools(): void {
    this.tools.materials.pools.uniforms.uAround!.value = this.around;
    this.tools.renderer.setRenderTarget(this.poolTarget);
    this.tools.renderer.setClearColor(0x000000, 0);
    this.tools.renderer.clear(true, false, false);
    this.tools.renderer.render(this.poolScene, FLAT);
    this.poolsDrawn = true;
  }

  /** How far the light of lamps on the ground comes from their side, from 0 to 1. See `lampSide` in `air.ts`. */
  set lampsLean(share: number) {
    this.own.uPoolArea.w = share;
  }

  /** Whether the finest map of the star reaches toward the eye. Without it, it lies as it did before. */
  set hasNearShadows(has: boolean) {
    if (this.areas.reaches === has) return;
    this.areas.reaches = has;
    this.turns.ask(0);
  }

  /**
   * Brings the maps of shadows up to date, as far as something in them has changed: all of them
   * `atOnce`, or one in each picture. Those that wait still get what moves. When a picture of a free
   * eye `isBusy` with a new lamp, the maps of the star stay where they are.
   */
  private keepShadows(
    world: WorldData,
    { position, hand }: Pick<EyePose, 'position' | 'hand'>,
    isBusy: boolean,
    atOnce: boolean,
  ): void {
    const { shared } = this.tools;
    const { turns, drawn } = this;
    const all = [...SHADOW_HALVES.keys()];
    const isNight = (shared.uNightBeam!.value as Vector4).w > 0;
    const hasStar = isNight || world.look.star !== null;
    const isLit = this.lightLamp();
    // At dusk the maps wait for what lights the night, or for the star to come back, and nobody sees
    // where they lie.
    const isDark = !isNight && (shared.uStarDirection!.value as Vector3).y < DARK_BELOW;
    const starStale = hasStar && all.some((i) => turns.has(i)) && !(isDark && this.hasShadows);
    // Nobody follows what moves around a dark lamp, so its maps begin anew when it burns.
    if (!isLit) this.lampBeams = [];
    const isNewLamp = isLit && this.lampBeams.length === 0;
    if (isNewLamp) turns.ask(LAMP);
    const isDay = isNight || (hasStar && this.star.y > 0);
    /** Whether the maps would not fit together if they were drawn one after the other. */
    const isTogether =
      atOnce ||
      !this.hasShadows ||
      this.shadesNight !== isNight ||
      drawn.some((map) => !map || map.star.angleTo(this.star) > FAR_STAR);
    const lampStale = isLit && turns.has(LAMP);
    const waiting = [...(starStale ? all : []), ...(lampStale ? [LAMP] : [])];
    const next = isNewLamp ? LAMP : turns.next(waiting);
    const isLampNow = lampStale && (isTogether || next === LAMP);
    const isStarNow = starStale && (isTogether || next !== LAMP);
    let anew: number[] = isStarNow ? (isTogether ? all : [next!]) : [];
    if (isStarNow) this.areas.settle(hand, position, anew);
    // While the eye slides, each picture pays for one new map at most.
    else if (isDay && !isDark && !starStale && !isLampNow && !(hand && isBusy))
      anew = [this.areas.follow(hand, position)].filter((map) => map !== null);
    turns.done(...anew, ...(isLampNow ? [LAMP] : []));
    this.isBehind = waiting.some((map) => turns.has(map));
    // One look at what moves serves all maps, so it counts as anew only if all are.
    const isAllAnew =
      (anew.length === all.length || !hasStar || this.star.y <= 0) && (isLampNow || !isLit);
    const changes = this.hasStepped || isAllAnew ? this.copies.sortOut(isAllAnew) : null;
    this.hasStepped = false;
    const renewalOf = (map: number, isNow: boolean): Renewal | null =>
      isNow ? 'all' : changes && (turns.has(map) ? whileWaiting(changes) : changes);
    const waits: Waiting[] = [];
    for (const i of all) {
      // Only these are fine enough for what moves.
      const renewal =
        anew.includes(i) || (i < KEPT_MAPS && isDay) ? renewalOf(i, anew.includes(i)) : null;
      const one = renewal && this.renderShadow(world, i, renewal);
      if (one) waits.push(one);
    }
    this.finish(this.shadowMap, waits);
    if (anew.length === all.length) {
      this.hasShadows = true;
      this.shadesNight = isNight;
    }
    const renewal = isLit ? renewalOf(LAMP, isLampNow) : null;
    if (renewal) this.renderLamp(renewal);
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

  /**
   * Draws one map of the star. Returns one that shows single walkers, because it has yet to get what
   * moves.
   */
  private renderShadow(world: WorldData, i: number, renewal: Renewal): Waiting | null {
    const size = this.tools.shadowSize;
    // The widest map is for hills, unless the town grows out of the one before it.
    const coarse = i === 3 && this.town < SHADOW_HALVES[2] * 0.75 ? 6 : 2.5;
    if (renewal === 'all') {
      const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
      const relief = world.look.relief * 2.4;
      const area = this.areas.all[i]!;
      const { half } = area;
      const texel = (2 * half) / size;
      const camera = starCamera(area, this.star, relief, texel);
      const least = texel * coarse;
      this.drawn[i] = { camera, beam: beamOf(camera), star: this.star.clone(), half, texel, least };
      this.own.uShadowMatrix[i]!.copy(bias)
        .multiply(camera.projectionMatrix)
        .multiply(camera.matrixWorldInverse);
      this.own.uShadowTexel.setComponent(i, texel);
    }
    // A map that keeps its shadows also keeps the place from which it was drawn.
    const { camera, half, texel, least } = this.drawn[i]!;
    const choose = (beam: Frustum, which: Casters): boolean =>
      this.chooseCasters(beam, least, texel, which);
    // Craters shade themselves. Here they would do it again, with the corners of their triangles.
    // The widest map does not even know them, but houses in it still have to stand on the ground.
    this.tools.shared.uFilled!.value = i === 3 && coarse === 6 ? 1 : 0.5;
    let waiting: Waiting | null = null;
    if (i < KEPT_MAPS) {
      const changes = typeof renewal === 'string' ? null : renewal;
      const parts =
        renewal === 'all' ? [null] : changes ? partsOf(changes.left, camera, half, size) : [];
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
   * With changes, what stands still comes from before as far as it can.
   */
  private renderLamp(renewal: Renewal): void {
    const { x, y, z } = this.own.uLampPosition;
    const lamp = new Vector3(x, y, z);
    const { row, window } = this.lamp!;
    const heading = this.placements[row]!.heading + window.heading;
    const beams: Frustum[] = [];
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
      beams.push(beam);
      const changes = typeof renewal === 'string' ? null : renewal;
      const isKept = changes?.left.every((ball) => !beam.intersectsSphere(ball));
      return this.keep(
        this.lampMap,
        {
          square: way === 1 ? 0 : 1,
          camera,
          choose: (part, which) => this.chooseCasters(part, 0, LAMP_TEXEL, which),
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
    this.lampBeams = beams;
    this.tools.ground.visible = true;
  }
}
