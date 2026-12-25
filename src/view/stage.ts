/**
 * Draws a planet, its air, and its settlement.
 *
 * The origin is the settlement, so numbers stay small where the eye comes
 * close. One frame is: solid things into a high-range image, a march through
 * the air at half size, both joined, a soft glow, and the final tones.
 */

import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  Data3DTexture,
  DataTexture,
  DataUtils,
  DepthTexture,
  DoubleSide,
  FloatType,
  GLSL3,
  Group,
  HalfFloatType,
  LessEqualCompare,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  MaxEquation,
  Mesh,
  NearestFilter,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  PerspectiveCamera,
  Points,
  RawShaderMaterial,
  RedFormat,
  RGFormat,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  Sphere,
  UnsignedByteType,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
  ZeroFactor,
  type IUniform,
  type ShaderMaterialParameters,
  type Texture,
} from 'three';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { Unseen } from '../core/planet/unseen.ts';
import { UNSEEN_FRAGMENT } from './shaders/unseen.ts';
import { showUnseen } from './unseen.ts';
import { RandomStream } from '../core/random.ts';
import { lightAtSite, type AirTable, type AirTables } from './air.ts';
import type { CloudMap } from './clouds.ts';
import type { ModelMaterials } from './copies.ts';
import { climateAt, type Look, type Medium, type Rgb } from './look.ts';
import { onArrival } from './objects/library.ts';
import { MAX_LAMPS, type ObjectModel } from './objects/model.ts';
import { Town, NO_ROOM } from './town.ts';
import { stepDepth } from './traces.ts';
import {
  OBJECT_DEPTH_VERTEX,
  OBJECT_FRAGMENT,
  OBJECT_VERTEX,
  POOL_FRAGMENT,
  POOL_VERTEX,
  SPARK_FRAGMENT,
  SPARK_VERTEX,
  STAR_FRAGMENT,
  STAR_VERTEX,
} from './shaders/object.ts';
import { TRACE_FRAGMENT, TRACE_VERTEX } from './shaders/ground.ts';
import {
  AIR_FRAGMENT,
  COMPOSE_FRAGMENT,
  DEVELOP_FRAGMENT,
  DOWN_FRAGMENT,
  FINISH_FRAGMENT,
  LENS_FRAGMENT,
  SCREEN_VERTEX,
  UP_FRAGMENT,
} from './shaders/passes.ts';
import {
  DEPTH_FRAGMENT,
  TERRAIN_DEPTH_VERTEX,
  TERRAIN_FRAGMENT,
  TERRAIN_VERTEX,
} from './shaders/terrain.ts';
import { airIn, hazeIn, type StormAir } from './weather.ts';
import { buildNoiseBlock, type WorldData } from './world.ts';

/** How much work a frame may take. */
export interface Quality {
  name: 'low' | 'medium' | 'high';
  /** Largest number of device pixels per CSS pixel. */
  pixelRatio: number;
  samples: number;
  /** Size of the air image relative to the screen. */
  airScale: number;
  airSteps: number;
  cloudSteps: number;
  shadowSize: number;
  /** Segments of the terrain mesh around the settlement. */
  terrainSegments: number;
}

export const QUALITIES: Record<Quality['name'], Quality> = {
  low: {
    name: 'low',
    pixelRatio: 1.25,
    samples: 0,
    airScale: 0.34,
    airSteps: 14,
    cloudSteps: 6,
    shadowSize: 1024,
    terrainSegments: 360,
  },
  medium: {
    name: 'medium',
    pixelRatio: 1.5,
    samples: 4,
    airScale: 0.5,
    airSteps: 22,
    cloudSteps: 9,
    shadowSize: 2048,
    terrainSegments: 560,
  },
  high: {
    name: 'high',
    pixelRatio: 2,
    samples: 4,
    airScale: 0.5,
    airSteps: 32,
    cloudSteps: 14,
    shadowSize: 2048,
    terrainSegments: 768,
  },
};

/** Where the eye is, and how close it has come. */
export interface EyePose {
  position: Vector3;
  target: Vector3;
  up: Vector3;
  /** Vertical field of view in degrees. */
  fieldOfView: number;
  /** Moves the picture on the screen, as a share of its size. */
  shift: readonly [number, number];
  /** Distance to the nearest thing that must stay visible, in meters. */
  clearance: number;
  /** Distance at which the picture is sharpest, in meters. */
  focus: number;
  /** 0 on the ground, 1 in orbit. It decides how the eye adapts to the light. */
  height: number;
}

/** Two towns in one picture: the second one begins at this share of its width. */
export interface Split {
  other: Town;
  at: number;
}

const WARM: Rgb = [1, 0.62, 0.27];
/** Share of the lost light, on a scale of powers, by which a storm looks darker than a clear day. */
const STORM_DIMMING = 0.42;
/** Brightest that a lamp may look, where 1 is white. More would burn out the room behind the glass. */
const LAMP_SHOWN = 3.4;
/** Focal length of a lens with this field of view on 35 mm film, in meters. */
const FOCAL_LENGTH = 0.037;
/** Light of a sky without a star in it. It only draws edges, so it must never fill the dark. */
const NIGHT_SKY: Rgb = [0.4, 0.55, 0.92];
/** Color of ground that rays make shine, for an eye that sees them. */
const RAYS: Rgb = [0.5, 0.95, 0.85];
function lampUniforms({ lamps, outside }: ObjectModel): {
  uOutside: IUniform<number>;
  uLamps: IUniform<Vector4[]>;
  uLampShape: IUniform<Vector4[]>;
} {
  const list = Array.from({ length: MAX_LAMPS }, (_, i) => lamps[i]);
  return {
    uOutside: { value: outside ?? -1 },
    uLamps: {
      value: list.map((lamp) =>
        lamp ? new Vector4(...lamp.at, lamp.room) : new Vector4(0, 0, 0, NO_ROOM),
      ),
    },
    uLampShape: {
      value: list.map((lamp) => new Vector4(...(lamp?.tint ?? [1, 1, 1]), lamp?.reach ?? 0)),
    },
  };
}

function tableTexture(table: AirTable): DataTexture {
  const half = new Uint16Array(table.data.length);
  const texture = new DataTexture(half, table.width, table.height, RGBAFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  fillTable(texture, table);
  return texture;
}

function fillTable(texture: DataTexture, table: AirTable): void {
  const half = texture.image.data as Uint16Array;
  for (let i = 0; i < table.data.length; i += 1) half[i] = DataUtils.toHalfFloat(table.data[i]!);
  texture.needsUpdate = true;
}

/** The air over one of the towns, as thick as its weather makes it. */
interface ShownAir {
  /** Optical depth of the storm. 0 in calm weather. */
  depth: number;
  tables: AirTables;
  haze: Medium;
  transmittance: DataTexture;
  scatter: DataTexture;
  sky: DataTexture;
}

function vector(color: Rgb, factor = 1): Vector3 {
  return new Vector3(color[0] * factor, color[1] * factor, color[2] * factor);
}

function luminance(color: Rgb): number {
  return color[0] * 0.2126 + color[1] * 0.7152 + color[2] * 0.0722;
}

function layTexture(lay: WorldData['lay']): DataTexture {
  const { values, size } = lay ?? { values: new Float32Array(2), size: 1 };
  const half = Uint16Array.from(values, (value) => DataUtils.toHalfFloat(value));
  const texture = new DataTexture(half, size, size, RGFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

function cloudTexture(clouds: CloudMap | null): DataTexture {
  const { data, width, height } = clouds ?? { data: new Uint8Array(1), width: 1, height: 1 };
  const texture = new DataTexture(data, width, height, RedFormat, UnsignedByteType);
  texture.wrapS = RepeatWrapping;
  // Coarser copies tell the shader what lies around a place.
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** Rows of each half of the strip below. Coarser copies stay apart for as many halvings. */
const STRIP_ROWS = 32;

/**
 * The bands of rock as one repeating strip, and above them the climate from one end of the
 * planet's axis to the other. They share an image, because a graphics card reads only 16.
 */
function strataTexture(look: Look): DataTexture {
  const size = 512;
  const random = new RandomStream(look.key, 'strata');
  const bands: { color: Rgb; end: number }[] = [];
  let total = 0;
  const colors = look.ground.strata;
  for (let i = 0; i < 19; i += 1) {
    total += random.logBetween(0.35, 2.4);
    bands.push({ color: colors[(i * 3 + random.integer(0, 2)) % colors.length]!, end: total });
  }
  const data = new Uint8Array(size * 4);
  for (let i = 0; i < size; i += 1) {
    const at = ((i + 0.5) / size) * total;
    const index = bands.findIndex((band) => at <= band.end);
    const band = bands[Math.max(index, 0)]!;
    for (let c = 0; c < 3; c += 1)
      data[i * 4 + c] = Math.round(255 * Math.sqrt(clamp(band.color[c]!, 0, 1)));
    data[i * 4 + 3] = 255;
  }
  // Stored as linear light, because the shader mixes colors.
  for (let i = 0; i < size * 4; i += 1)
    if (i % 4 !== 3) data[i] = Math.round((data[i]! / 255) ** 2 * 255);
  const climate = new Uint8Array(size * 4);
  for (let i = 0; i < size; i += 1) {
    const along = (i / (size - 1)) * 2 - 1;
    climate[i * 4] = Math.round(climateAt(look.climate.snow, along) * 255);
    climate[i * 4 + 1] = Math.round(climateAt(look.climate.ice, along) * 255);
  }
  const strip = new Uint8Array(size * STRIP_ROWS * 2 * 4);
  for (let row = 0; row < STRIP_ROWS * 2; row += 1)
    strip.set(row < STRIP_ROWS ? data : climate, row * size * 4);
  const texture = new DataTexture(strip, size, STRIP_ROWS * 2, RGBAFormat, UnsignedByteType);
  texture.wrapS = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export class Stage {
  readonly renderer: WebGLRenderer;
  readonly camera = new PerspectiveCamera(36, 1, 0.1, 1000);
  private quality: Quality;
  private readonly scene = new Scene();
  private readonly shadowScene = new Scene();
  private readonly shared: Record<string, IUniform>;
  private readonly materials: ReturnType<Stage['createMaterials']>;
  private readonly terrain = new Group();
  private readonly terrainDepth = new Group();
  private readonly barScene = new Scene();
  private readonly solids = new Group();
  private readonly depths = new Group();
  private readonly lines = new Group();
  private readonly modelMaterials = new Map<ObjectModel, ModelMaterials>();
  private readonly towns = new Set<Town>();
  /** The settlement, and the only one unless two futures are compared. */
  readonly town: Town;
  private readonly stars: Points;
  private world: WorldData | null = null;
  private storms: StormAir = [];
  private readonly airs = new Map<Town, ShownAir>();

  private readonly screen: Mesh;
  private readonly screenScene = new Scene();
  private readonly screenCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private airMaterial: RawShaderMaterial;
  private readonly composeMaterial: RawShaderMaterial;
  private readonly downMaterial: RawShaderMaterial;
  private readonly upMaterial: RawShaderMaterial;
  private readonly lensMaterial: RawShaderMaterial;
  private readonly unseenMaterial: RawShaderMaterial;
  private readonly developMaterial: RawShaderMaterial;
  private readonly finishMaterial: RawShaderMaterial;

  private sceneTarget: WebGLRenderTarget | null = null;
  private airTarget: WebGLRenderTarget | null = null;
  private composed: WebGLRenderTarget | null = null;
  private lensed: WebGLRenderTarget | null = null;
  private developed: WebGLRenderTarget | null = null;
  private downs: WebGLRenderTarget[] = [];
  private ups: WebGLRenderTarget[] = [];
  private readonly starDirection = new Vector3(0, 1, 0);
  private exposureNow = 1;
  /** 0 by night, 1 in full daylight. */
  private daylight = 0;
  /** What no eye can see around this planet, to be drawn into the scene. Null for the usual eye. */
  unseen: Unseen | null = null;
  /** Called when the picture would look different although nothing was asked of it. */
  onChange: () => void = () => {};

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.quality = quality;
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.info.autoReset = false;
    // The graphics card may drop everything. three.js uploads it again, but not what was drawn once.
    canvas.addEventListener('webglcontextrestored', () => {
      for (const town of this.towns) town.forget();
    });

    const noise = new Data3DTexture(buildNoiseBlock(64), 64, 64, 64);
    noise.format = RGBAFormat;
    noise.type = UnsignedByteType;
    noise.wrapS = noise.wrapT = noise.wrapR = RepeatWrapping;
    noise.minFilter = LinearMipmapLinearFilter;
    noise.magFilter = LinearFilter;
    noise.generateMipmaps = true;
    noise.unpackAlignment = 1;
    noise.needsUpdate = true;

    const value = <T>(initial: T): IUniform<T> => ({ value: initial });
    this.shared = {
      uCenter: value(new Vector3(0, -1, 0)),
      uRadius: value(1),
      uAirTop: value(1),
      uGasHeight: value(1),
      uHazeHeight: value(1),
      uGas: value(new Vector3()),
      uHaze: value(new Vector3()),
      uHazeAlbedo: value(new Vector3()),
      uHazeForward: value(new Vector3()),
      uStarDirection: value(this.starDirection),
      uStarLight: value(new Vector3()),
      uNight: value(new Vector3()),
      uTransmittance: value<Texture | null>(null),
      uScatter: value<Texture | null>(null),
      uSky: value<Texture | null>(null),
      uNoise: value(noise),
      uDrift: value(new Vector3()),
      uCloud: value(new Vector4()),
      uCloudColor: value(new Vector3()),
      uCloudWorld: value(0),
      uShadow: value<Texture | null>(null),
      uShadowMatrix: value<Matrix4[]>([]),
      uShadowTexel: value(new Vector4()),
      uShadowOn: value(0),
      uShadowStep: value(1 / quality.shadowSize),
      uPools: value<Texture | null>(null),
      uPoolArea: value(new Vector4()),
      uWindowLight: value(new Vector3()),
      uLampPosition: value(new Vector4()),
      uLampMatrix: value(new Matrix4()),
      uLampShadow: value<Texture | null>(null),
      uLampBackMatrix: value(new Matrix4()),
      uLampFloor: value(new Vector4()),
      uGaze: value(new Vector4()),
      uPlain: value(new Vector3()),
      uPatch: value(new Vector3()),
      uLava: value(0),
      uEmber: value(0),
      uFrostColor: value(new Vector3()),
      uFrost: value(0),
      uStrata: value<Texture | null>(null),
      uStrataHeight: value(1),
      uTurn: value([new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]),
      uSeaColor: value(new Vector3()),
      uSea: value(0),
      uIceColor: value(new Vector3()),
      uTrace: value<Texture | null>(null),
      uTraceArea: value(new Vector4()),
      uHouse: value(new Vector4()),
      uHouseSize: value(new Vector2()),
      uPane: value(new Vector4()),
      uStoneRound: value(0),
      uBounce: value(1),
      uFeel: value(new Vector4()),
      uFeet: value(new Vector4()),
      uGrit: value(new Vector4()),
      uGrain: value(new Vector3()),
      uSeam: value(new Vector4()),
      uSoil: value(new Vector3()),
      uLay: value<Texture | null>(null),
      uLayHalf: value(0),
      uBelts: value(new Vector2()),
      uDeckShade: value(new Vector4()),
      uWorn: value<Texture | null>(null),
      uWornArea: value(new Vector2(1, 0)),
      uCloudMap: value<Texture | null>(null),
      uCloudTurn: value(0),
      uLit: value<Texture | null>(null),
      uPlaces: value<Texture | null>(null),
      uFirstGuest: value(0),
      uOutside: value(-1),
      uGlow: value<Vector4[]>([]),
      uGlowLight: value<Vector3[]>([]),
      uGlowBoost: value(1),
      uEye: value(new Vector3()),
      uRay: value(new Matrix4()),
      uClip: value(new Vector2(0.1, 1000)),
      uForward: value(new Vector3()),
      uDepth: value<Texture | null>(null),
      uAirLight: value<Texture | null>(null),
      uAirKept: value<Texture | null>(null),
      uAirSize: value(new Vector2()),
      uPixelsPerRadian: value(1000),
      uLens: value(new Vector3()),
      uPixelRatio: value(1),
      uExposure: value(1),
    };
    this.materials = this.createMaterials();

    this.stars = this.createStars();
    this.scene.add(this.stars, this.terrain, this.solids);
    this.shadowScene.add(this.terrainDepth, this.depths);
    this.barScene.add(this.lines);
    this.town = this.addTown();
    onArrival(() => {
      for (const town of this.towns) town.forget();
      this.onChange();
    });
    this.scene.matrixWorldAutoUpdate = false;

    const triangle = new BufferGeometry();
    triangle.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
    );
    this.screen = new Mesh(triangle);
    this.screen.frustumCulled = false;
    this.screenScene.add(this.screen);
    this.airMaterial = this.createAirMaterial();
    this.composeMaterial = this.pass(COMPOSE_FRAGMENT, {
      uScene: value<Texture | null>(null),
      uStarDisc: value(new Vector3()),
      uStarRadius: value(0),
    });
    this.downMaterial = this.pass(DOWN_FRAGMENT, {
      uImage: value<Texture | null>(null),
      uTexel: value(new Vector2()),
      uLimit: value(1e6),
    });
    this.upMaterial = this.pass(UP_FRAGMENT, {
      uImage: value<Texture | null>(null),
      uBelow: value<Texture | null>(null),
      uTexel: value(new Vector2()),
      uSpread: value(0.6),
    });
    this.unseenMaterial = this.pass(UNSEEN_FRAGMENT, {
      uImage: value<Texture | null>(null),
      uField: value(new Vector4()),
      uAurora: value(new Vector3()),
      uStopped: value<number[]>([]),
      uShell: value(0),
      uFalling: value(0),
    });
    this.lensMaterial = this.pass(LENS_FRAGMENT, { uImage: value<Texture | null>(null) });
    this.developMaterial = this.pass(DEVELOP_FRAGMENT, {
      uImage: value<Texture | null>(null),
      uGlowImage: value<Texture | null>(null),
      uGlowShare: value(0.1),
      uContrast: value(1),
      uPivot: value(0.2),
      uVivid: value(0.4),
    });
    this.finishMaterial = this.pass(FINISH_FRAGMENT, {
      uImage: value<Texture | null>(null),
      uTexel: value(new Vector2()),
      uSmooth: value(1),
    });
  }

  /** Adds an empty settlement on the same ground. It is seen only where a `Split` shows it. */
  addTown(): Town {
    const town = new Town({
      renderer: this.renderer,
      shared: this.shared,
      materials: this.materials,
      materialsFor: (model) => this.materialsOf(model),
      depthTarget: (width, height) => this.depthTarget(width, height),
      shadowSize: this.quality.shadowSize,
      shadows: this.shadowScene,
      ground: this.terrainDepth,
    });
    this.solids.add(town.solids);
    this.depths.add(town.depths);
    this.lines.add(town.lines);
    town.setStar(this.starDirection);
    this.towns.add(town);
    return town;
  }

  private materialsOf(model: ObjectModel): ModelMaterials {
    const known = this.modelMaterials.get(model);
    if (known) return known;
    const made = this.objectMaterials(model);
    this.modelMaterials.set(model, made);
    return made;
  }

  private depthTarget(width: number, height: number): WebGLRenderTarget {
    const depthTexture = new DepthTexture(width, height, UnsignedIntType);
    depthTexture.compareFunction = LessEqualCompare;
    depthTexture.minFilter = LinearFilter;
    depthTexture.magFilter = LinearFilter;
    return new WebGLRenderTarget(width, height, {
      depthTexture,
      format: RedFormat,
      type: UnsignedByteType,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    });
  }

  private pass(fragmentShader: string, own: Record<string, IUniform>): RawShaderMaterial {
    return new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: SCREEN_VERTEX,
      fragmentShader,
      uniforms: { ...this.shared, ...own },
      depthTest: false,
      depthWrite: false,
    });
  }

  private createAirMaterial(): RawShaderMaterial {
    return this.pass(
      AIR_FRAGMENT.replaceAll('__STEPS__', String(this.quality.airSteps)).replaceAll(
        '__CLOUD_STEPS__',
        String(this.quality.cloudSteps),
      ),
      {},
    );
  }

  private createStars(): Points {
    const count = 2600;
    const random = new RandomStream('stars');
    const positions = new Float32Array(count * 3);
    const tints = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) {
      const band = random.chance(0.45);
      let y = random.between(-1, 1);
      // Many stars crowd along one great circle, the disc of the galaxy.
      if (band) y = clamp(random.normal(0, 0.11), -1, 1);
      const angle = random.between(0, Math.PI * 2);
      const flat = Math.sqrt(1 - y * y);
      const p = new Vector3(Math.cos(angle) * flat, y, Math.sin(angle) * flat);
      p.applyAxisAngle(new Vector3(0.6, 0.1, 0.79).normalize(), 1.05);
      positions.set([p.x, p.y, p.z], i * 3);
      const bright = Math.min(1, 0.05 * Math.pow(1 - random.uniform(), -0.75));
      const warm = random.between(-0.18, 0.2);
      tints.set(
        [bright * (1 + warm), bright, bright * (1 - warm), 2.1 + 1.5 * Math.sqrt(bright)],
        i * 4,
      );
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('tint', new BufferAttribute(tints, 4));
    const material = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: STAR_VERTEX,
      fragmentShader: STAR_FRAGMENT,
      uniforms: {
        uRotation: { value: new Matrix4() },
        uPixelRatio: this.shared.uPixelRatio!,
        uStars: { value: 1 },
      },
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    const stars = new Points(geometry, material);
    stars.frustumCulled = false;
    stars.renderOrder = 10;
    return stars;
  }

  /** Shows another planet. */
  setWorld(world: WorldData): void {
    this.world = world;
    const { look, frame, mesh } = world;
    const set = (name: string, v: unknown): void => {
      this.shared[name]!.value = v;
    };
    set('uCenter', new Vector3(0, -frame.distance, 0));
    set('uRadius', look.radius);
    set('uAirTop', look.airTop);
    set('uGasHeight', look.gas.scaleHeight);
    set('uGas', vector(look.gas.extinction));
    for (const name of ['uStrata', 'uLay']) (this.shared[name]!.value as Texture | null)?.dispose();
    this.storms = [];
    for (const shown of this.airs.values())
      for (const table of [shown.transmittance, shown.scatter, shown.sky]) table.dispose();
    this.airs.clear();
    const { cloud } = look;
    set(
      'uCloud',
      new Vector4(
        cloud.coverage,
        cloud.opticalDepth / Math.max((cloud.top - cloud.base) * 0.62, 1),
        cloud.base,
        cloud.top,
      ),
    );
    set('uCloudColor', vector(cloud.color));
    set('uCloudWorld', look.cloudWorld ? 1 : 0);
    (this.shared.uCloudMap!.value as Texture | null)?.dispose();
    set('uCloudMap', cloudTexture(world.clouds));
    set('uCloudTurn', world.clouds?.turn ?? 0);
    set('uPlain', vector(look.ground.plain));
    set('uPatch', vector(look.ground.patch));
    set('uLava', look.ground.lava);
    set('uFrostColor', vector(look.ground.frostColor));
    set('uFrost', look.ground.frost);
    set('uStrata', strataTexture(look));
    set('uStrataHeight', 240);
    set('uSeaColor', vector(look.sea.color));
    set('uIceColor', vector(look.sea.iceColor));
    set('uSea', look.sea.kind === 'none' ? 0 : 1);
    const { footing } = look;
    // Dust without air throws light back to where it came from, so little of it reaches a wall.
    set('uBounce', look.surfaceBar < 1e-3 ? lerp(0.8, 0.16, footing.clings) : 0.8);
    set('uFeel', new Vector4(footing.loose, footing.frozen, footing.wet, footing.snow));
    set(
      'uFeet',
      new Vector4(footing.crusted, stepDepth(footing), footing.holdsEdges, footing.clings),
    );
    set(
      'uGrit',
      new Vector4(
        // Where wind cannot carry the coarse grains away, stones stay among them. Impacts throw
        // them out on worlds without air, and soil hides most of them everywhere else.
        Math.max(
          0.7 * smoothstep(0.2, 0.45, footing.grainMillimeters),
          look.surfaceBar < 1e-3 ? 0.2 : 0.1,
        ) *
          (1 - footing.snow),
        footing.windReach,
        footing.rippleMeters,
        0.12 * smoothstep(0.08, 0.15, footing.grainMillimeters),
      ),
    );
    set('uStoneRound', smoothstep(0.1, 0.4, footing.wet));
    set('uBelts', new Vector2(look.belts.count, look.belts.contrast));
    set('uGrain', new Vector3(look.grain.streaks, look.grain.pits, look.grain.nets));
    set('uSeam', new Vector4(...look.ground.seamColor, look.landforms.plates));
    set('uSoil', new Vector3(...world.soil));
    set('uLay', layTexture(world.lay));
    set('uLayHalf', world.lay?.half ?? 0);
    // Loaded now. In the middle of the first shadow pass, three.js would draw with the wrong map.
    this.renderer.initTexture(this.shared.uLay!.value as Texture);
    set('uTurn', [
      new Vector3(...frame.east),
      new Vector3(...frame.up),
      new Vector3(...frame.south),
    ]);
    set('uShadowOn', look.star ? 1 : 0);

    for (const patch of this.terrain.children) (patch as Mesh).geometry.dispose();
    this.terrain.clear();
    this.terrainDepth.clear();
    const corners = {
      position: new BufferAttribute(mesh.positions, 3),
      normal: new BufferAttribute(mesh.normals, 3, true),
      ground: new BufferAttribute(mesh.ground, 4, true),
      sea: new BufferAttribute(mesh.sea, 1),
    };
    const index = new BufferAttribute(mesh.indices, 1);
    for (const { start, count, center, radius } of mesh.patches) {
      const geometry = new BufferGeometry();
      for (const [name, attribute] of Object.entries(corners))
        geometry.setAttribute(name, attribute);
      geometry.setIndex(index);
      geometry.setDrawRange(start, count);
      // three.js leaves a patch out of any view, a shadow's too, that misses this ball.
      geometry.boundingSphere = new Sphere(new Vector3(...center), radius);
      for (const [group, material] of [
        [this.terrain, this.materials.terrain],
        [this.terrainDepth, this.materials.terrainDepth],
      ] as const) {
        const patch = new Mesh(geometry, material);
        patch.matrixAutoUpdate = false;
        group.add(patch);
      }
    }
    for (const town of this.towns) town.forget();
  }

  /** The lamps of an object are its own, so each object needs its own materials. */
  private objectMaterials(model: ObjectModel): ModelMaterials {
    const uniforms = model.hosted ? this.shared : { ...this.shared, ...lampUniforms(model) };
    const material = (
      defines: Record<string, string | number>,
      more: ShaderMaterialParameters = {},
    ): RawShaderMaterial =>
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: OBJECT_VERTEX,
        fragmentShader: OBJECT_FRAGMENT,
        uniforms,
        defines: model.hosted ? { ...defines, HOSTED: 1 } : defines,
        side: DoubleSide,
        ...more,
      });
    const over = {
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    } as const;
    return {
      solid: material({}),
      bars: material({ BAR: 'NEAR' }),
      lines: material({ BAR: 'FAR' }, { ...over, depthWrite: true }),
      films: material({ FILM: 1 }, over),
      depth: this.materials.objectDepth,
      hidden: this.materials.hidden,
    };
  }

  /** Made once. three.js never forgets a material that is dropped without being disposed. */
  private createMaterials() {
    const glslVersion = GLSL3;
    return {
      terrain: new RawShaderMaterial({
        glslVersion,
        vertexShader: TERRAIN_VERTEX,
        fragmentShader: TERRAIN_FRAGMENT,
        uniforms: this.shared,
      }),
      terrainDepth: new RawShaderMaterial({
        glslVersion,
        vertexShader: TERRAIN_DEPTH_VERTEX,
        fragmentShader: DEPTH_FRAGMENT,
        side: DoubleSide,
      }),
      objectDepth: new RawShaderMaterial({
        glslVersion,
        vertexShader: OBJECT_DEPTH_VERTEX,
        // What lies on the ground follows it in the shadow maps too.
        uniforms: { uLay: this.shared.uLay!, uLayHalf: this.shared.uLayHalf! },
        fragmentShader: DEPTH_FRAGMENT,
        side: DoubleSide,
      }),
      sparks: new RawShaderMaterial({
        glslVersion,
        vertexShader: SPARK_VERTEX,
        fragmentShader: SPARK_FRAGMENT,
        uniforms: this.shared,
        transparent: true,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        blendSrcAlpha: ZeroFactor,
        blendDstAlpha: OneFactor,
      }),
      pools: new RawShaderMaterial({
        glslVersion,
        vertexShader: POOL_VERTEX,
        fragmentShader: POOL_FRAGMENT,
        uniforms: { uPoolArea: this.shared.uPoolArea! },
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        blendSrcAlpha: OneFactor,
        blendDstAlpha: OneFactor,
        side: DoubleSide,
      }),
      traces: new RawShaderMaterial({
        glslVersion,
        vertexShader: TRACE_VERTEX,
        fragmentShader: TRACE_FRAGMENT,
        uniforms: {
          uTraceArea: this.shared.uTraceArea!,
          uFeel: this.shared.uFeel!,
          uFeet: this.shared.uFeet!,
        },
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: CustomBlending,
        blendEquation: MaxEquation,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        side: DoubleSide,
      }),
      hidden: new RawShaderMaterial({ visible: false }),
    };
  }

  /** Points the star. The shadow maps are redrawn only when it has moved. */
  setStar(direction: Vector3): void {
    if (direction.distanceTo(this.starDirection) < 1e-5) return;
    const now = direction.clone().normalize();
    if (now.equals(this.starDirection)) return;
    this.starDirection.copy(now);
    for (const town of this.towns) town.setStar(now);
  }

  /** Sets the air that storms bring. Until it is there, every day looks calm. */
  setStormAir(storms: StormAir): void {
    this.storms = storms;
  }

  /** The air over a town. Each has its own, because two futures have different weather. */
  private airOver(town: Town): ShownAir {
    const known = this.airs.get(town);
    if (known) return known;
    const { look, air } = this.world!;
    const shown: ShownAir = {
      depth: 0,
      tables: air,
      haze: look.haze,
      transmittance: tableTexture(air.transmittance),
      scatter: tableTexture(air.scatter),
      sky: tableTexture(air.sky),
    };
    this.airs.set(town, shown);
    return shown;
  }

  /** Lets a storm of some optical depth hang over a town. 0 is calm weather. */
  setStorm(town: Town, depth: number): void {
    if (!this.world) return;
    const shown = this.airOver(town);
    const wanted = this.storms.length > 0 ? depth : 0;
    if (Math.abs(shown.depth - wanted) < 0.004 && (wanted > 0 || shown.depth === 0)) return;
    const { look, air } = this.world;
    shown.depth = wanted;
    shown.tables = airIn(air, this.storms, wanted);
    shown.haze = hazeIn(look, wanted);
    for (const name of ['transmittance', 'scatter', 'sky'] as const)
      fillTable(shown[name], shown.tables[name]);
  }

  /** Moves the haze and the clouds. */
  setDrift(meters: Vector3): void {
    (this.shared.uDrift!.value as Vector3).copy(meters);
  }

  resize(width: number, height: number, pixelRatio: number): void {
    const ratio = Math.min(pixelRatio, this.quality.pixelRatio);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    const w = Math.max(1, Math.floor(width * ratio));
    const h = Math.max(1, Math.floor(height * ratio));
    for (const target of [
      this.sceneTarget,
      this.airTarget,
      this.composed,
      this.lensed,
      this.developed,
      ...this.downs,
      ...this.ups,
    ])
      target?.dispose();
    const depthTexture = new DepthTexture(w, h, FloatType);
    this.sceneTarget = new WebGLRenderTarget(w, h, {
      type: HalfFloatType,
      samples: this.quality.samples,
      depthTexture,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    });
    const aw = Math.max(1, Math.round(w * this.quality.airScale));
    const ah = Math.max(1, Math.round(h * this.quality.airScale));
    this.airTarget = new WebGLRenderTarget(aw, ah, {
      count: 2,
      type: HalfFloatType,
      depthBuffer: false,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    });
    const plain = {
      type: HalfFloatType,
      depthBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    } as const;
    this.composed = new WebGLRenderTarget(w, h, { ...plain, depthBuffer: true });
    this.lensed = new WebGLRenderTarget(w, h, { ...plain, depthBuffer: true });
    this.developed = new WebGLRenderTarget(w, h, plain);
    this.downs = [];
    this.ups = [];
    let dw = w;
    let dh = h;
    for (let i = 0; i < 7 && Math.min(dw, dh) > 8; i += 1) {
      dw = Math.max(1, Math.round(dw / 2));
      dh = Math.max(1, Math.round(dh / 2));
      this.downs.push(new WebGLRenderTarget(dw, dh, plain));
      this.ups.push(new WebGLRenderTarget(dw, dh, plain));
    }
    this.shared.uPixelRatio!.value = ratio;
  }

  /**
   * Opens the lens as wide as the light asks for: wide by night, narrow by day. Near things need a
   * smaller opening, or too little of them would be sharp. Returns whether anything is blurred.
   */
  private focusLens(eye: EyePose, perRadian: number): boolean {
    const lens = this.shared.uLens!.value as Vector3;
    if (this.quality.name === 'low' || eye.clearance > 400) {
      lens.set(0, 0, 0);
      return false;
    }
    const near = 1 - smoothstep(4, 30, eye.focus);
    const stop = Math.max(2 * Math.pow(4, this.daylight), 4 * near);
    const perDiopter = (FOCAL_LENGTH / stop / 2) * perRadian;
    // Nothing in the picture is much nearer than this.
    const nearest = Math.max(1.2, eye.clearance * 0.4);
    const largest = perDiopter * Math.max(1 / nearest - 1 / eye.focus, 1 / eye.focus);
    lens.set(
      perDiopter,
      1 / eye.focus,
      Math.min(largest, 14 * (this.shared.uPixelRatio!.value as number)),
    );
    return lens.z > 0.7;
  }

  private draw(material: RawShaderMaterial, target: WebGLRenderTarget | null): void {
    this.screen.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.screenScene, this.screenCamera);
  }

  /**
   * Chooses how bright the picture is, as an eye would. It depends on the light
   * at the settlement and on the place of the eye, never on what is in view,
   * so nothing can make it flicker.
   */
  private adapt(
    height: number,
    altitude: number,
    facing: number,
    airs: readonly AirTables[],
  ): void {
    const { look } = this.world!;
    const star = look.star;
    const sine = this.starDirection.y;
    let arriving = 0;
    let calm = 0;
    if (star) {
      // Broken clouds let the star through where the eye goes.
      const covered = 1 - look.cloud.coverage * 0.55 * (1 - this.town.broken(look));
      // Walls and slopes face a low star, so the eye never adapts to level ground alone.
      const leaning = Math.max(sine, 0.14 * smoothstep(-0.03, 0.03, sine)) * covered;
      // With two futures in one picture, the eye settles between their skies.
      const under = (air: AirTables): number => {
        const { direct, sky } = lightAtSite(look, air, look.floatHeight, sine);
        return (
          star.irradiance *
          luminance([
            (direct[0] * leaning + sky[0]) * star.color[0],
            (direct[1] * leaning + sky[1]) * star.color[1],
            (direct[2] * leaning + sky[2]) * star.color[2],
          ])
        );
      };
      for (const air of airs) arriving += under(air) / airs.length;
      calm = under(this.world!.air);
    }
    // Under a far, faint star the eye settles for less, so a day there still looks like a day.
    const faint = star ? Math.pow(clamp(star.irradiance / 0.2, 0.002, 1), 0.8) : 1;
    const night = 0.0022 * faint;
    const total = arriving + night;
    // Dark scenes stay darker than bright ones, though far less than they really are.
    this.daylight = clamp(Math.log10(total / night) / 2.4, 0, 1);
    // Under broken clouds only a gap is lit, so the eye may settle for its light.
    const broken = this.town.broken(look);
    // Under a lid of smog nothing is bright, and the picture must not pretend that it is.
    const lid = smoothstep(1, 4, luminance(look.haze.extinction) * look.haze.scaleHeight);
    // Without air, shadows are black, and the eye settles between them and the glare.
    const airless = look.surfaceBar < 1e-3;
    // An evening stays darker than its noon.
    const evening = lerp(0.7, 1, smoothstep(0.05, 0.4, sine));
    const day = lerp(airless ? 0.2 : 0.26, 0.48, broken) * lerp(1, 0.36, lid) * evening;
    const key = lerp(0.064, day, this.daylight);
    // Clouds should look white, so the eye does not adapt to them as it does to pale ground.
    const pale = look.cloudWorld ? 0.32 : 0.5;
    const ground = 0.16 + pale * luminance(look.ground.plain) + 0.1 * look.ground.frost;
    // Above a closed deck, the clouds are the ground: far brighter than the land under them.
    const deck = smoothstep(0.35, 0.8, look.cloud.coverage) * (look.cloudWorld ? 0 : 1);
    const above = deck * smoothstep(look.cloud.base, look.cloud.top * 1.25, altitude);
    const white = lerp(ground, 0.46, above) * lerp(1, 1 / (1 - look.cloud.coverage * 0.36), above);
    // A storm darkens the day, and the eye follows only part of the way.
    const dimmed = Math.pow(Math.min(1, total / (calm + night)), STORM_DIMMING);
    const near = (key * dimmed * Math.PI) / (white * total);
    // From orbit the lit side is in view, so the eye settles for it.
    const orbit = star
      ? 4.1 /
        Math.pow(star.irradiance * (0.35 + lerp(ground, 0.78, deck)), 0.85) /
        // A deck under a high star is the brightest thing there is.
        (1 + 0.8 * (look.cloudWorld ? 1 : deck) * smoothstep(0.35, 0.85, sine)) /
        // Smog takes most of the light in, so a globe under it stays darker than one of ground.
        lerp(1, 0.75, lid)
      : near;
    // Behind the planet only a crescent is lit. Without air to carry its light, the eye opens up.
    const behind = star && airless ? smoothstep(0.4, 0.8, -facing) : 0;
    const exposure = Math.exp(
      lerp(Math.log(near), Math.log(orbit * lerp(airless ? 0.62 : 1, 9, behind)), height),
    );
    // Under a low star without air, most of what is near lies in black shade. The eye opens for it
    // and lets the sunlit ground burn. That changes nothing between the lamp and the star.
    const shaded = airless ? lerp(1.5, 1, smoothstep(0.1, 0.42, sine)) : 1;
    const opened = exposure * lerp(1, shaded, this.daylight * (1 - height));
    this.exposureNow = opened;
    const develop = this.developMaterial.uniforms;
    develop.uContrast!.value = lerp(1.35 + 0.3 * lid * this.daylight, lerp(1.5, 1.85, lid), height);
    // Air between the eye and the ground pales colors, and in orbit there is none.
    develop.uVivid!.value = lerp(0.4, lerp(0.95, 0.12, lid), height);
    // What the eye has adapted to stays; what is brighter or darker moves away from it.
    develop.uPivot!.value = lerp(key * 0.8, 0.24, height);
    this.shared.uExposure!.value = opened;
    // Molten rock is about as bright as sunlit ground. At night it would blind, so it is held back.
    this.shared.uEmber!.value = Math.min(0.05, 1.5 / exposure);
    // Lamps and the night sky are drawn relative to the adapted eye.
    const dark = 260 / exposure;
    // Little of the light of the stars comes through smog or clouds.
    const through = (1 - 0.88 * lid) * (1 - 0.5 * look.cloud.coverage);
    (this.shared.uNight!.value as Vector3).copy(
      vector(
        NIGHT_SKY,
        // Behind a globe without air, the light of the stars is all that shows its face.
        0.0002 * Math.pow(dark, 0.75) * lerp(through, lerp(0.15, 1.6, behind), height),
      ),
    );
    // By day a lamp fades against the light outside. By night the eye settles for the lamp.
    // Under a lid of smog, noon is about as dim as a room, so a lamp shows by day too. Against bare
    // sunlight it cannot, not even from a black shadow.
    // A red star shines mostly in the infrared. To an eye, its day is as dim as a dull afternoon,
    // and rooms stay bright beside it.
    const red = star ? Math.pow(star.visible, -0.36 * smoothstep(0, 0.4, this.daylight)) : 1;
    const burning = (1 + 1.8 * lid * this.daylight) * red;
    const lamp = lerp(
      burning * 0.0105 * Math.pow(dark, 0.42),
      0.016 * Math.pow(dark, 0.82),
      height,
    );
    const most = lerp(LAMP_SHOWN, 60, height) / exposure;
    (this.shared.uWindowLight!.value as Vector3).copy(vector(WARM, (lamp * most) / (lamp + most)));
    this.shared.uGlowBoost!.value = lerp(3, 150, height);
    if (star) {
      const { adapted } = this.world!;
      const seen: Rgb = [
        star.color[0] * lerp(adapted.below[0], adapted.above[0], height),
        star.color[1] * lerp(adapted.below[1], adapted.above[1], height),
        star.color[2] * lerp(adapted.below[2], adapted.above[2], height),
      ];
      (this.shared.uStarLight!.value as Vector3).copy(vector(seen, star.irradiance));
      const disc = this.composeMaterial.uniforms;
      (disc.uStarDisc!.value as Vector3).copy(vector(star.color, star.irradiance * 90 * star.visible ** 1.8));
      disc.uStarRadius!.value = star.angularRadius;
    } else {
      (this.shared.uStarLight!.value as Vector3).set(0, 0, 0);
      this.composeMaterial.uniforms.uStarRadius!.value = 0;
    }
    (this.stars.material as RawShaderMaterial).uniforms.uStars!.value =
      (7 / exposure) *
      // Bright air drowns them.
      (airless ? 1 : 1 - smoothstep(0.12, 0.5, this.daylight)) *
      (star ? clamp(1.1 - Math.log10(1 + (arriving * 40) / Math.sqrt(faint)), 0, 1) : 1.15);
    if (this.unseen) this.closeEye(this.unseen, look, opened);
  }

  /** Dims ordinary light to a memory of the place, and lets rays light the ground instead. */
  private closeEye(unseen: Unseen, look: Look, exposure: number): void {
    const shown = showUnseen(unseen, look);
    const u = this.unseenMaterial.uniforms;
    (u.uField!.value as Vector4).set(...unseen.axis, shown.edge);
    (u.uAurora!.value as Vector3).set(shown.auroraLatitude, shown.auroraLight, shown.wind);
    u.uStopped!.value = shown.stopped;
    u.uShell!.value = shown.shell;
    u.uFalling!.value = shown.falling;
    const light = this.shared.uStarLight!.value as Vector3;
    // The wind of the star runs into bare ground where neither a field nor air is in its way.
    const struck = shown.falling * shown.wind * (shown.edge > 0 ? 0 : 1);
    light.copy(vector(RAYS, luminance([light.x, light.y, light.z]) * lerp(0.03, 0.55, struck)));
    (this.shared.uNight!.value as Vector3).copy(
      vector(RAYS, ((shown.edge > 0 ? 0.012 : 0.003) + 0.42 * shown.falling) / exposure),
    );
    (this.shared.uWindowLight!.value as Vector3).multiplyScalar(0.13);
    this.shared.uGlowBoost!.value *= 0.03;
    (this.composeMaterial.uniforms.uStarDisc!.value as Vector3).multiplyScalar(0.02);
    (this.stars.material as RawShaderMaterial).uniforms.uStars!.value *= 0.3;
  }

  /** Puts the air over a town into the shaders. */
  private breathe(town: Town): void {
    const { transmittance, scatter, sky, haze } = this.airOver(town);
    this.shared.uTransmittance!.value = transmittance;
    this.shared.uScatter!.value = scatter;
    this.shared.uSky!.value = sky;
    this.shared.uHazeHeight!.value = haze.scaleHeight;
    (this.shared.uHaze!.value as Vector3).copy(vector(haze.extinction));
    (this.shared.uHazeAlbedo!.value as Vector3).copy(vector(haze.albedo));
    (this.shared.uHazeForward!.value as Vector3).copy(vector(haze.forward));
  }

  /** By day, the shade on the clouds shows from orbit where a floating settlement is. */
  private shadeDeck({ reach }: Town, eye: EyePose): void {
    const { shared } = this;
    const { look } = this.world!;
    const sine = this.starDirection.y;
    const shade = shared.uDeckShade!.value as Vector4;
    if (!look.cloudWorld || !look.star || reach <= 0 || sine <= 0.05) {
      shade.w = 0;
      return;
    }
    const fall = look.floatHeight / Math.max(sine, 0.2);
    const foot = eye.position.length() / (shared.uPixelsPerRadian!.value as number);
    const radius = Math.max(reach * 0.9, foot * 3.2 * (shared.uPixelRatio!.value as number));
    shade.set(
      this.starDirection.x * -fall,
      this.starDirection.y * -fall,
      this.starDirection.z * -fall,
      radius * smoothstep(0.05, 0.2, sine),
    );
  }

  /**
   * Draws a frame. With a split, the settlement stands on the left of the border and the other
   * one on the right, on the same ground and under the same sky.
   */
  render(eye: EyePose, split: Split | null = null): void {
    if (!this.world || !this.sceneTarget) return;
    const { renderer, camera, shared } = this;
    renderer.info.reset();
    const parts = split
      ? [
          { town: this.town, from: 0, to: split.at },
          { town: split.other, from: split.at, to: 1 },
        ].filter(({ from, to }) => to > from)
      : [{ town: this.town, from: 0, to: 1 }];
    for (const { town } of parts) {
      town.hold();
      town.prepare(this.world, eye.height);
    }
    this.adapt(
      eye.height,
      eye.position.y,
      eye.position
        .clone()
        .sub(shared.uCenter!.value as Vector3)
        .normalize()
        .dot(this.starDirection),
      parts.map(({ town }) => this.airOver(town).tables),
    );

    camera.position.copy(eye.position);
    camera.up.copy(eye.up);
    camera.lookAt(eye.target);
    camera.fov = eye.fieldOfView;
    camera.near = clamp(eye.clearance * 0.06, 0.06, 4000);
    camera.far = eye.position.length() + this.world.look.radius * 4;
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8]! += eye.shift[0] * 2;
    camera.projectionMatrix.elements[9]! += eye.shift[1] * 2;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();

    (shared.uEye!.value as Vector3).copy(camera.position);
    const rotation = new Matrix4().extractRotation(camera.matrixWorld);
    (shared.uRay!.value as Matrix4).copy(rotation).multiply(camera.projectionMatrixInverse);
    (shared.uClip!.value as Vector2).set(camera.near, camera.far);
    camera.getWorldDirection(shared.uForward!.value as Vector3);
    const { width, height } = this.sceneTarget;
    const perRadian = height / 2 / Math.tan((camera.fov * Math.PI) / 360);
    shared.uPixelsPerRadian!.value = perRadian;
    const rotationView = new Matrix4().copy(rotation).invert();
    ((this.stars.material as RawShaderMaterial).uniforms.uRotation!.value as Matrix4)
      .copy(camera.projectionMatrix)
      .multiply(rotationView);

    // Two towns share every image, each in its own part. The later steps look a little over the
    // border, so all parts of one image are finished before the next one begins.
    const each = (target: WebGLRenderTarget, step: () => void): void => {
      for (const { town, from, to } of parts) {
        const left = Math.round(from * target.width);
        target.scissorTest = parts.length > 1;
        target.scissor.set(left, 0, Math.round(to * target.width) - left, target.height);
        town.hold();
        this.breathe(town);
        this.shadeDeck(town, eye);
        step();
      }
    };

    each(this.sceneTarget, () => {
      for (const { town } of parts) if (town.solids.visible) town.choose(camera, perRadian);
      renderer.setRenderTarget(this.sceneTarget);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, false);
      renderer.render(this.scene, camera);
    });

    shared.uDepth!.value = this.sceneTarget.depthTexture;
    each(this.airTarget!, () => this.draw(this.airMaterial, this.airTarget));

    const compose = this.composeMaterial.uniforms;
    compose.uScene!.value = this.sceneTarget.texture;
    shared.uAirLight!.value = this.airTarget!.textures[0]!;
    shared.uAirKept!.value = this.airTarget!.textures[1]!;
    (shared.uAirSize!.value as Vector2).set(this.airTarget!.width, this.airTarget!.height);
    each(this.composed!, () => this.draw(this.composeMaterial, this.composed));
    let image = this.composed!;
    if (this.unseen) {
      this.unseenMaterial.uniforms.uImage!.value = image.texture;
      image = this.lensed!;
      each(image, () => this.draw(this.unseenMaterial, image));
    }
    if (this.focusLens(eye, perRadian)) {
      this.lensMaterial.uniforms.uImage!.value = image.texture;
      image = image === this.lensed ? this.composed! : this.lensed!;
      image.scissorTest = false;
      this.draw(this.lensMaterial, image);
    }
    each(image, () => {
      renderer.setRenderTarget(image);
      renderer.clear(false, true, false);
      renderer.render(this.barScene, camera);
    });

    // Very bright spots are capped, so that a single pixel cannot flood the picture.
    this.downMaterial.uniforms.uLimit!.value = 24 / this.exposureNow;
    let source = image;
    for (const down of this.downs) {
      const u = this.downMaterial.uniforms;
      u.uImage!.value = source.texture;
      (u.uTexel!.value as Vector2).set(1 / source.width, 1 / source.height);
      this.draw(this.downMaterial, down);
      source = down;
    }
    let below = this.downs[this.downs.length - 1]!;
    for (let i = this.downs.length - 2; i >= 0; i -= 1) {
      const u = this.upMaterial.uniforms;
      u.uImage!.value = this.downs[i]!.texture;
      u.uBelow!.value = below.texture;
      (u.uTexel!.value as Vector2).set(1 / below.width, 1 / below.height);
      this.draw(this.upMaterial, this.ups[i]!);
      below = this.ups[i]!;
    }
    // Haze throws the light of a lamp a little aside, so in thick air every lamp has a halo. In
    // empty space only the lens does that.
    const { gas, haze } = this.world.look;
    const fog =
      1 -
      Math.exp(
        -luminance(
          [0, 1, 2].map((i) => gas.extinction[i]! + haze.extinction[i]!) as unknown as Rgb,
        ) * Math.min(eye.focus, 2000),
      );
    this.developMaterial.uniforms.uGlowShare!.value = lerp(
      this.world.look.surfaceBar < 1e-3 ? 0.06 : 0.09 + 0.55 * fog,
      0.1,
      eye.height,
    );
    this.developMaterial.uniforms.uImage!.value = image.texture;
    this.developMaterial.uniforms.uGlowImage!.value = below.texture;
    this.draw(this.developMaterial, this.developed);
    this.finishMaterial.uniforms.uImage!.value = this.developed!.texture;
    (this.finishMaterial.uniforms.uTexel!.value as Vector2).set(1 / width, 1 / height);
    this.draw(this.finishMaterial, null);
  }
}
