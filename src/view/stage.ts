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
  CanvasTexture,
  CustomBlending,
  Data3DTexture,
  DataTexture,
  DataUtils,
  DepthTexture,
  DoubleSide,
  FloatType,
  FrontSide,
  GLSL3,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  LessEqualCompare,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  NearestFilter,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  PerspectiveCamera,
  Points,
  Quaternion,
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
  type Texture,
} from 'three';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import { lightAtSite, type AirTable } from './air.ts';
import type { CloudMap } from './clouds.ts';
import type { ClimateLook, Look, Rgb } from './look.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import { MAX_WINDOW_SLOTS, type ObjectModel } from './objects/model.ts';
import type { WornPath } from './paths.ts';
import type { Placement } from './settlement.ts';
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
import {
  AIR_FRAGMENT,
  COMPOSE_FRAGMENT,
  DEVELOP_FRAGMENT,
  DOWN_FRAGMENT,
  FINISH_FRAGMENT,
  SCREEN_VERTEX,
  UP_FRAGMENT,
} from './shaders/passes.ts';
import {
  DEPTH_FRAGMENT,
  TERRAIN_DEPTH_VERTEX,
  TERRAIN_FRAGMENT,
  TERRAIN_VERTEX,
} from './shaders/terrain.ts';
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
  /** 0 on the ground, 1 in orbit. It decides how the eye adapts to the light. */
  height: number;
}

export interface TargetWindow {
  placement: number;
  slot: number;
}

const SHADOW_HALVES = [15, 120, 700, 6500];
/** How far the lamp of the target room is followed, in meters. */
const LAMP_REACH = 80;
/** Color and strength of a beacon that still burns over a dead town. */
const BEACON_LIGHT: readonly [number, number, number] = [9, 1.5, 0.9];
/** How much of that light reaches the ground below the mast. */
const BEACON_POOL = 0.0035;
const GLOWS = 6;
const WARM: Rgb = [1, 0.62, 0.27];
const NIGHT_BLUE: Rgb = [0.2, 0.42, 1];
/** Things that hang in the air, stand indoors, or are too slim take no sky light from the ground. */
const CASTS_SHADE = {
  has: (kind: ObjectKind): boolean =>
    kind !== 'lifting-envelope' &&
    kind !== 'platform' &&
    kind !== 'mast' &&
    kind !== 'person' &&
    kind !== 'belongings' &&
    kind !== 'facade' &&
    kind !== 'landing-pad' &&
    kind !== 'boulder',
};

function tableTexture(table: AirTable): DataTexture {
  const half = new Uint16Array(table.data.length);
  for (let i = 0; i < table.data.length; i += 1) half[i] = DataUtils.toHalfFloat(table.data[i]!);
  const texture = new DataTexture(half, table.width, table.height, RGBAFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function vector(color: Rgb, factor = 1): Vector3 {
  return new Vector3(color[0] * factor, color[1] * factor, color[2] * factor);
}

function luminance(color: Rgb): number {
  return color[0] * 0.2126 + color[1] * 0.7152 + color[2] * 0.0722;
}

function climateTexture(climate: ClimateLook): DataTexture {
  const width = climate.snow.length;
  const data = new Uint8Array(width * 2);
  for (let i = 0; i < width; i += 1) {
    data[i * 2] = Math.round(climate.snow[i]! * 255);
    data[i * 2 + 1] = Math.round(climate.ice[i]! * 255);
  }
  const texture = new DataTexture(data, width, 1, RGFormat, UnsignedByteType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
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

/** Builds the bands of rock as one repeating strip. */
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
  const texture = new DataTexture(data, size, 1, RGBAFormat, UnsignedByteType);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** All copies of one model. It is filled again in place whenever the settlement changes. */
interface ObjectBatch {
  mesh: InstancedMesh;
  depth: InstancedMesh;
  /** Its thin bars, which are drawn over the finished air. */
  bars: InstancedMesh | null;
  state: InstancedBufferAttribute;
  capacity: number;
  /** Distance of each copy's outer edge from the target window, in meters, nearest first. */
  away: number[];
  /** The largest side of any copy, and the highest point, in meters. */
  size: number;
  top: number;
  /** Materials that belong to this batch alone. */
  own: RawShaderMaterial[];
}

/** How many of the ascending numbers are at most `limit`. */
function countUpTo(sorted: readonly number[], limit: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle]! <= limit) low = middle + 1;
    else high = middle;
  }
  return low;
}

function setCount(batch: ObjectBatch, count: number): void {
  for (const mesh of [batch.mesh, batch.depth, batch.bars]) if (mesh) mesh.count = count;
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
  private readonly batches = new Map<ObjectModel, ObjectBatch>();
  private readonly traffic = new Map<ObjectModel, ObjectBatch>();
  private readonly objects = new Group();
  private readonly objectDepths = new Group();
  private readonly barScene = new Scene();
  private sparks: Points | null = null;
  private readonly stars: Points;
  private world: WorldData | null = null;
  private placements: readonly Placement[] = [];
  private grown: number[] = [];
  private worn: number[] = [];
  /** Distance of the farthest building from the middle, in meters. */
  private town = 0;
  /** Height of the lowest ground under the settlement, in meters. */
  private bottom = 0;
  private copiesStale = false;
  private lights = new Float32Array(0);
  private target: TargetWindow | null = null;
  private litTexture: DataTexture | null = null;
  private wornCanvas: HTMLCanvasElement | null = null;
  private wornTexture: CanvasTexture | null = null;

  private readonly screen: Mesh;
  private readonly screenScene = new Scene();
  private readonly screenCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private airMaterial: RawShaderMaterial;
  private readonly composeMaterial: RawShaderMaterial;
  private readonly downMaterial: RawShaderMaterial;
  private readonly upMaterial: RawShaderMaterial;
  private readonly developMaterial: RawShaderMaterial;
  private readonly finishMaterial: RawShaderMaterial;
  private readonly poolScene = new Scene();
  private poolMesh: Mesh | null = null;

  private sceneTarget: WebGLRenderTarget | null = null;
  private airTarget: WebGLRenderTarget | null = null;
  private composed: WebGLRenderTarget | null = null;
  private developed: WebGLRenderTarget | null = null;
  private downs: WebGLRenderTarget[] = [];
  private ups: WebGLRenderTarget[] = [];
  private readonly shadowTargets: WebGLRenderTarget[] = [];
  private readonly lampTarget: WebGLRenderTarget;
  private readonly lampBackTarget: WebGLRenderTarget;
  private readonly poolTarget: WebGLRenderTarget;
  private shadowsStale = true;
  /** Something small has moved close to the settlement. */
  private nearShadowsStale = false;
  private poolsStale = true;
  private lampStale = true;
  private readonly starDirection = new Vector3(0, 1, 0);
  private readonly shadowCenter = new Vector3();
  private exposureNow = 1;
  /** Half the width of the settlement, in meters. */
  private reach = 0;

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
      this.shadowsStale = true;
      this.poolsStale = true;
      this.lampStale = true;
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
    this.poolTarget = new WebGLRenderTarget(1024, 1024, {
      type: HalfFloatType,
      depthBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    });
    for (let i = 0; i < 4; i += 1) this.shadowTargets.push(this.depthTarget(quality.shadowSize));
    this.lampTarget = this.depthTarget(1024);
    this.lampBackTarget = this.depthTarget(1024);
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
      uShadow0: value(this.shadowTargets[0]!.depthTexture),
      uShadow1: value(this.shadowTargets[1]!.depthTexture),
      uShadow2: value(this.shadowTargets[2]!.depthTexture),
      uShadow3: value(this.shadowTargets[3]!.depthTexture),
      uShadowMatrix: value([new Matrix4(), new Matrix4(), new Matrix4(), new Matrix4()]),
      uShadowTexel: value(new Vector4()),
      uShadowOn: value(0),
      uShadowStep: value(1 / quality.shadowSize),
      uPools: value(this.poolTarget.texture),
      uPoolArea: value(new Vector4(0, 0, 0, 0)),
      uWindowLight: value(new Vector3()),
      uLampPosition: value(new Vector4()),
      uLampMatrix: value(new Matrix4()),
      uLampShadow: value(this.lampTarget.depthTexture),
      uLampBackMatrix: value(new Matrix4()),
      uLampBackShadow: value(this.lampBackTarget.depthTexture),
      uPlain: value(new Vector3()),
      uPatch: value(new Vector3()),
      uFrostColor: value(new Vector3()),
      uFrost: value(0),
      uStrata: value<Texture | null>(null),
      uStrataHeight: value(1),
      uTurn: value([new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]),
      uSeaColor: value(new Vector3()),
      uSea: value(0),
      uIceColor: value(new Vector3()),
      uClimate: value<Texture | null>(null),
      uRipples: value(0),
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
      uGlow: value(Array.from({ length: GLOWS }, () => new Vector4())),
      uGlowLight: value(Array.from({ length: GLOWS }, () => new Vector3())),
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
      uPixelRatio: value(1),
      uExposure: value(1),
    };
    this.materials = this.createMaterials();

    // Shaders read every map, so each one has to exist before the first frame.
    for (const target of [...this.shadowTargets, this.lampTarget, this.lampBackTarget]) {
      this.renderer.setRenderTarget(target);
      this.renderer.clear(true, true, false);
    }

    this.stars = this.createStars();
    this.scene.add(this.stars, this.terrain, this.objects);
    this.shadowScene.add(this.terrainDepth, this.objectDepths);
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
    this.developMaterial = this.pass(DEVELOP_FRAGMENT, {
      uImage: value<Texture | null>(null),
      uGlowImage: value<Texture | null>(null),
      uGlowShare: value(0.1),
      uContrast: value(1),
      uPivot: value(0.2),
    });
    this.finishMaterial = this.pass(FINISH_FRAGMENT, {
      uImage: value<Texture | null>(null),
      uTexel: value(new Vector2()),
      uSmooth: value(1),
    });
  }

  private depthTarget(size: number): WebGLRenderTarget {
    const depthTexture = new DepthTexture(size, size, UnsignedIntType);
    depthTexture.compareFunction = LessEqualCompare;
    depthTexture.minFilter = LinearFilter;
    depthTexture.magFilter = LinearFilter;
    return new WebGLRenderTarget(size, size, {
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
    const { look, air, frame, mesh } = world;
    const set = (name: string, v: unknown): void => {
      this.shared[name]!.value = v;
    };
    set('uCenter', new Vector3(0, -frame.distance, 0));
    set('uRadius', look.radius);
    set('uAirTop', look.airTop);
    set('uGasHeight', look.gas.scaleHeight);
    set('uHazeHeight', look.haze.scaleHeight);
    set('uGas', vector(look.gas.extinction));
    set('uHaze', vector(look.haze.extinction));
    set('uHazeAlbedo', vector(look.haze.albedo));
    set('uHazeForward', vector(look.haze.forward));
    for (const name of ['uTransmittance', 'uScatter', 'uSky', 'uStrata', 'uLay'])
      (this.shared[name]!.value as Texture | null)?.dispose();
    set('uTransmittance', tableTexture(air.transmittance));
    set('uScatter', tableTexture(air.scatter));
    set('uSky', tableTexture(air.sky));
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
    set('uFrostColor', vector(look.ground.frostColor));
    set('uFrost', look.ground.frost);
    set('uStrata', strataTexture(look));
    set('uStrataHeight', 240);
    set('uSeaColor', vector(look.sea.color));
    set('uIceColor', vector(look.sea.iceColor));
    set('uSea', look.sea.kind === 'none' ? 0 : 1);
    set(
      'uRipples',
      look.cloudWorld
        ? 0
        : smoothstep(0.0005, 0.02, look.dunes + look.ground.frost * 0.3) *
            smoothstep(0.0005, 0.003, look.surfaceBar),
    );
    set('uBelts', new Vector2(look.belts.count, look.belts.contrast));
    set('uGrain', new Vector3(look.grain.streaks, look.grain.pits, look.grain.nets));
    set('uSeam', new Vector4(...look.ground.seamColor, look.landforms.plates));
    set('uSoil', new Vector3(...world.soil));
    set('uLay', layTexture(world.lay));
    set('uLayHalf', world.lay?.half ?? 0);
    // Loaded now. In the middle of the first shadow pass, three.js would draw with the wrong map.
    this.renderer.initTexture(this.shared.uLay!.value as Texture);
    (this.shared.uClimate!.value as Texture | null)?.dispose();
    set('uClimate', climateTexture(look.climate));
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
    this.shadowsStale = true;
  }

  /** Places the settlement's objects. Rows of `growth` and `wear` match `placements`. */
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
      if (p.kind !== 'boulder') this.town = Math.max(this.town, away);
    });
    this.drawPaths(paths);
    this.copiesStale = true;
    this.shadowsStale = true;
    this.poolsStale = true;
    this.lampStale = true;
  }

  /** Hands every copy to the graphics card, those closest to the target window first. */
  private arrangeCopies(): void {
    this.copiesStale = false;
    const { placements, shadowCenter } = this;
    const groups = new Map<ObjectModel, { row: number; away: number }[]>();
    this.bottom = 0;
    placements.forEach((p, row) => {
      if (this.grown[row]! <= 0) return;
      const model = objectModel(p.kind, p.variant);
      const away =
        Math.hypot(p.x - shadowCenter.x, p.z - shadowCenter.z) -
        Math.hypot(model.width, model.depth) * 0.5 * p.scale;
      // Loose rocks lie far out, up on slopes and down in hollows.
      if (p.kind !== 'boulder') this.bottom = Math.min(this.bottom, p.y);
      const copies = groups.get(model);
      if (copies) copies.push({ row, away });
      else groups.set(model, [{ row, away }]);
    });
    for (const [model, batch] of this.batches) {
      if (groups.has(model)) continue;
      batch.away = [];
      setCount(batch, 0);
    }
    const upright = new Vector3(0, 1, 0);
    const turn = new Quaternion();
    const matrix = new Matrix4();
    for (const [model, copies] of groups) {
      const batch = this.batchFor(model, copies.length);
      copies.sort((a, b) => a.away - b.away || a.row - b.row);
      batch.away = copies.map((copy) => copy.away);
      batch.size = 0;
      batch.top = -Infinity;
      copies.forEach(({ row }, i) => {
        const p = placements[row]!;
        const grown = clamp(this.grown[row]!, 0.02, 1);
        matrix.compose(
          new Vector3(p.x, p.y, p.z),
          turn.setFromAxisAngle(upright, p.heading),
          new Vector3(p.scale, p.scale * grown, p.scale),
        );
        batch.mesh.setMatrixAt(i, matrix);
        const random = new RandomStream('tone', p.structure ?? row);
        const tone = random.uniform();
        batch.state.setXYZW(i, row, this.worn[row]!, tone, random.between(0.9, 1.06));
        const side = Math.max(model.width, model.depth, model.height);
        batch.size = Math.max(batch.size, side * p.scale);
        batch.top = Math.max(batch.top, p.y + model.height * p.scale);
      });
      setCount(batch, copies.length);
      batch.mesh.instanceMatrix.needsUpdate = true;
      batch.state.needsUpdate = true;
    }
  }

  /**
   * Leaves out of a shadow map what cannot matter in it: copies whose shadow ends before it comes
   * within `limit` of the target window, and things smaller than `least`. Both are in meters, and
   * `stretch` is the length of a shadow for each meter of height.
   */
  private chooseCasters(limit: number, stretch: number, least: number): void {
    for (const batch of this.batches.values()) {
      const shadow = (batch.top - this.bottom + 3) * stretch;
      batch.depth.count = batch.size < least ? 0 : countUpTo(batch.away, limit + shadow);
    }
  }

  /** Places what moves outside. Cheap enough for every frame, except for the shadows. */
  setTraffic(placements: readonly Placement[], shadows = true): void {
    const counts = new Map<ObjectBatch, number>();
    const upright = new Vector3(0, 1, 0);
    const turn = new Quaternion();
    const matrix = new Matrix4();
    const place = new Vector3();
    const size = new Vector3();
    for (const p of placements) {
      const batch = this.batchFor(objectModel(p.kind, p.variant), placements.length, this.traffic);
      const i = counts.get(batch) ?? 0;
      counts.set(batch, i + 1);
      turn.setFromAxisAngle(upright, p.heading);
      matrix.compose(place.set(p.x, p.y, p.z), turn, size.setScalar(p.scale));
      batch.mesh.setMatrixAt(i, matrix);
      batch.state.setXYZW(i, 0, 0, 0.5, 1);
    }
    for (const batch of this.traffic.values()) {
      const count = counts.get(batch) ?? 0;
      setCount(batch, count);
      if (count === 0) continue;
      batch.mesh.instanceMatrix.needsUpdate = true;
      batch.state.needsUpdate = true;
    }
    if (shadows && this.starDirection.y > 0) this.nearShadowsStale = true;
  }

  private batchFor(model: ObjectModel, count: number, batches = this.batches): ObjectBatch {
    const old = batches.get(model);
    if (old && old.capacity >= count) return old;
    if (old) {
      for (const mesh of [old.mesh, old.depth, old.bars]) {
        mesh?.removeFromParent();
        mesh?.dispose();
      }
      for (const material of old.own) material.dispose();
    }
    const capacity = Math.max(8, 2 ** Math.ceil(Math.log2(count)));
    // Copies share the corner data of the model. Only what differs per copy is their own.
    const geometry = new BufferGeometry();
    for (const [name, attribute] of Object.entries(model.geometry.attributes))
      geometry.setAttribute(name, attribute);
    geometry.setIndex(model.geometry.index);
    const state = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    geometry.setAttribute('state', state);
    for (const { start, count: corners, materialIndex } of model.geometry.groups)
      geometry.addGroup(start, corners, materialIndex);
    const own = [this.objectMaterial(model), this.objectMaterial(model, 'NEAR')];
    const mesh = new InstancedMesh(geometry, own.slice(), capacity);
    const depth = new InstancedMesh(geometry, this.materials.objectDepth, capacity);
    let bars: InstancedMesh | null = null;
    if (geometry.groups.length > 1) {
      const far = this.objectMaterial(model, 'FAR');
      own.push(far);
      bars = new InstancedMesh(geometry, [this.materials.hidden, far], capacity);
      bars.instanceMatrix = mesh.instanceMatrix;
      this.barScene.add(bars);
    }
    depth.instanceMatrix = mesh.instanceMatrix;
    for (const m of bars ? [mesh, depth, bars] : [mesh, depth]) {
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
    }
    this.objects.add(mesh);
    this.objectDepths.add(depth);
    const batch = { mesh, depth, bars, state, capacity, away: [], size: 0, top: 0, own };
    batches.set(model, batch);
    return batch;
  }

  /** Draws the paths into a small map that lies on the ground around the settlement. */
  private drawPaths(paths: readonly WornPath[]): void {
    const shown = paths.filter((path) => (this.grown[path.placement] ?? 0) > 0.2);
    const area = this.shared.uWornArea!.value as Vector2;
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
        [width * 3.4, 0.07],
        [width * 1.7, 0.16],
        [width * 0.8, 0.22],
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
      this.shared.uWorn!.value = this.wornTexture;
    }
    this.wornTexture.needsUpdate = true;
    area.set(half, 1);
  }

  private objectMaterial(model: ObjectModel, bar?: 'NEAR' | 'FAR'): RawShaderMaterial {
    const lamps = Array.from({ length: MAX_WINDOW_SLOTS }, (_, i) => {
      const lamp = model.lamp ?? model.windows[i]?.lamp;
      return lamp ? new Vector3(...lamp) : new Vector3();
    });
    return new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: OBJECT_VERTEX,
      fragmentShader: OBJECT_FRAGMENT,
      uniforms: { ...this.shared, uLamps: { value: lamps } },
      side: FrontSide,
      ...(bar ? { defines: { BAR: bar } } : {}),
      ...(bar === 'FAR'
        ? {
            transparent: true,
            blending: CustomBlending,
            blendSrc: OneFactor,
            blendDst: OneMinusSrcAlphaFactor,
          }
        : {}),
    });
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
      hidden: new RawShaderMaterial({ visible: false }),
    };
  }

  /** Sets the brightness of every window, and which one the eye travels to. */
  setLights(lights: Float32Array, target: TargetWindow | null): void {
    this.lights = Float32Array.from(lights);
    this.target = target;
    const rows = Math.max(this.placements.length, 1);
    this.litTexture?.dispose();
    const data = new Uint16Array(rows * MAX_WINDOW_SLOTS);
    for (let i = 0; i < lights.length; i += 1) data[i] = DataUtils.toHalfFloat(lights[i]!);
    this.litTexture = new DataTexture(data, MAX_WINDOW_SLOTS, rows, RedFormat, HalfFloatType);
    this.litTexture.needsUpdate = true;
    this.shared.uLit!.value = this.litTexture;
    this.buildSparks();
    this.buildGlows();
    this.poolsStale = true;
    this.lampStale = true;
    const center = target ? this.windowPosition(target) : new Vector3();
    if (center.distanceTo(this.shadowCenter) > 0.01) {
      this.shadowCenter.copy(center);
      this.copiesStale = true;
      this.shadowsStale = true;
    }
  }

  /** Middle of a window in the world. */
  windowPosition(target: TargetWindow): Vector3 {
    const p = this.placements[target.placement]!;
    const slot = objectModel(p.kind, p.variant).windows[target.slot]!;
    return this.toWorld(p, slot.center);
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
    slot: number;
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
        const level = this.lights[row * MAX_WINDOW_SLOTS + slot] ?? 0;
        if (level <= 0) continue;
        const w = model.windows[slot]!;
        yield {
          row,
          slot,
          level,
          center: this.toWorld(p, w.center),
          heading: p.heading + w.heading,
          area: w.width * w.height * p.scale * p.scale,
          height: w.center[1] * p.scale,
          color:
            p.kind === 'greenhouse'
              ? [0.95, 1, 0.8]
              : p.kind === 'mast'
                ? [1, 0.4, 0.3]
                : [1, 1, 1],
        };
      }
    }
  }

  /** Beacons of masts that nobody feeds any more. */
  private beacons(): Vector3[] {
    return this.placements.flatMap((p, row) =>
      p.kind === 'mast' && (this.lights[row * MAX_WINDOW_SLOTS] ?? 0) <= 0
        ? [this.toWorld(p, objectModel(p.kind, p.variant).windows[0]!.center)]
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
    this.sparks = new Points(geometry, this.materials.sparks);
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 20;
    this.scene.add(this.sparks);
  }

  /** Gathers lit windows into a few soft lamps that light the air. */
  private buildGlows(): void {
    const windows = [...this.litWindows()];
    const glow = this.shared.uGlow!.value as Vector4[];
    const glowLight = this.shared.uGlowLight!.value as Vector3[];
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
      if (this.target && w.row === this.target.placement && w.slot === this.target.slot) continue;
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
    (this.shared.uPoolArea!.value as Vector4).set(0, 0, reach, 0);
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
    this.poolMesh = new Mesh(geometry, this.materials.pools);
    this.poolMesh.frustumCulled = false;
    this.poolScene.add(this.poolMesh);
    this.renderer.setRenderTarget(this.poolTarget);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear(true, false, false);
    this.renderer.render(this.poolScene, this.screenCamera);
    this.poolsStale = false;
  }

  /** Points the star. The shadow maps are redrawn only when it has moved. */
  setStar(direction: Vector3): void {
    if (direction.distanceTo(this.starDirection) < 1e-5) return;
    const now = direction.clone().normalize();
    if (now.equals(this.starDirection)) return;
    this.starDirection.copy(now);
    this.shadowsStale = true;
  }

  /** Moves the haze and the clouds. */
  setDrift(meters: Vector3): void {
    (this.shared.uDrift!.value as Vector3).copy(meters);
  }

  private renderShadows(maps: number = SHADOW_HALVES.length): void {
    const matrices = this.shared.uShadowMatrix!.value as Matrix4[];
    const texels = this.shared.uShadowTexel!.value as Vector4;
    const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    const relief = (this.world?.look.relief ?? 300) * 2.4;
    const { y } = this.starDirection;
    const stretch = Math.sqrt(1 - y * y) / Math.max(y, 0.01);
    SHADOW_HALVES.slice(0, maps).forEach((half, i) => {
      const camera = new OrthographicCamera(-half, half, half, -half, 0, 1);
      const center = i === 0 ? this.shadowCenter : new Vector3();
      const back = Math.min(half * 3 + relief, half * 3 + 2600);
      camera.position.copy(center).addScaledVector(this.starDirection, back);
      camera.up.set(
        0,
        Math.abs(this.starDirection.y) > 0.95 ? 0 : 1,
        Math.abs(this.starDirection.y) > 0.95 ? 1 : 0,
      );
      camera.lookAt(center);
      camera.near = 0;
      camera.far = back * 2;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      matrices[i]!.copy(bias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      texels.setComponent(i, (2 * half) / this.quality.shadowSize);
      const middle = i === 0 ? 0 : Math.hypot(this.shadowCenter.x, this.shadowCenter.z);
      // The widest map is for hills, unless the town grows out of the one before it.
      const coarse = i === 3 && this.town < SHADOW_HALVES[2]! * 0.75 ? 6 : 2.5;
      this.chooseCasters(half * Math.SQRT2 + middle, stretch, texels.getComponent(i) * coarse);
      this.renderer.setRenderTarget(this.shadowTargets[i]!);
      this.renderer.clear(true, true, false);
      this.renderer.render(this.shadowScene, camera);
    });
    this.chooseCasters(Infinity, 0, 0);
    if (maps === SHADOW_HALVES.length) this.shadowsStale = false;
  }

  /** Draws what the lamp in the target room sees, so that its light falls out in the right shape. */
  private renderLamp(): void {
    this.lampStale = false;
    const lampPosition = this.shared.uLampPosition!.value as Vector4;
    lampPosition.set(0, 0, 0, 0);
    if (!this.target) return;
    const p = this.placements[this.target.placement]!;
    const slot = objectModel(p.kind, p.variant).windows[this.target.slot]!;
    const level = this.lights[this.target.placement * MAX_WINDOW_SLOTS + this.target.slot] ?? 0;
    const lamp = this.toWorld(p, slot.lamp);
    const heading = p.heading + slot.heading;
    lampPosition.set(lamp.x, lamp.y, lamp.z, level * 34);
    this.terrainDepth.visible = false;
    this.chooseCasters(LAMP_REACH, 0, 0);
    const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    const look = (
      way: 1 | -1,
      matrix: Matrix4,
      target: WebGLRenderTarget,
      angle: number,
      far: number,
    ): void => {
      const camera = new PerspectiveCamera(angle, 1, 0.3, far);
      camera.position.copy(lamp);
      camera.lookAt(
        lamp.clone().add(new Vector3(Math.sin(heading) * way, -0.42, Math.cos(heading) * way)),
      );
      camera.updateMatrixWorld();
      matrix.copy(bias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      this.renderer.setRenderTarget(target);
      this.renderer.clear(true, true, false);
      this.renderer.render(this.shadowScene, camera);
    };
    look(1, this.shared.uLampMatrix!.value as Matrix4, this.lampTarget, 128, LAMP_REACH);
    look(-1, this.shared.uLampBackMatrix!.value as Matrix4, this.lampBackTarget, 146, 8);
    this.terrainDepth.visible = true;
    this.chooseCasters(Infinity, 0, 0);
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

  private draw(material: RawShaderMaterial, target: WebGLRenderTarget | null): void {
    this.screen.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.screenScene, this.screenCamera);
  }

  /**
   * Chooses how bright the picture is, as an eye would. It depends on the light
   * at the settlement and on the height of the eye, never on what is in view,
   * so nothing can make it flicker.
   */
  private adapt(height: number, altitude: number): void {
    const { look, air } = this.world!;
    const star = look.star;
    const sine = this.starDirection.y;
    let arriving = 0;
    if (star) {
      const { direct, sky } = lightAtSite(look, air, look.floatHeight, sine);
      const covered = 1 - look.cloud.coverage * 0.55;
      // Walls and slopes face a low star, so the eye never adapts to level ground alone.
      const facing = Math.max(sine, 0.14 * smoothstep(-0.03, 0.03, sine)) * covered;
      arriving =
        star.irradiance *
        luminance([
          (direct[0] * facing + sky[0]) * star.color[0],
          (direct[1] * facing + sky[1]) * star.color[1],
          (direct[2] * facing + sky[2]) * star.color[2],
        ]);
    }
    const night = 0.0022;
    const total = arriving + night;
    // Dark scenes stay darker than bright ones, though far less than they really are.
    const key = lerp(0.064, 0.3, clamp((Math.log10(total) + 2.66) / 2.4, 0, 1));
    // Clouds should look white, so the eye does not adapt to them as it does to pale ground.
    const pale = look.cloudWorld ? 0.32 : 0.5;
    const ground = 0.16 + pale * luminance(look.ground.plain) + 0.1 * look.ground.frost;
    // Above a closed deck, the clouds are the ground: far brighter than the land under them.
    const deck = smoothstep(0.35, 0.8, look.cloud.coverage) * (look.cloudWorld ? 0 : 1);
    const above = deck * smoothstep(look.cloud.base, look.cloud.top * 1.25, altitude);
    const white = lerp(ground, 0.46, above) * lerp(1, 1 / (1 - look.cloud.coverage * 0.36), above);
    const near = (key * Math.PI) / (white * total);
    // From orbit the lit side is in view, so the eye settles for it.
    const orbit = star
      ? 4.1 /
        Math.pow(star.irradiance * (0.35 + lerp(ground, 0.78, deck)), 0.85) /
        // A deck under a high star is the brightest thing there is.
        (1 + 0.8 * (look.cloudWorld ? 1 : deck) * smoothstep(0.35, 0.85, sine))
      : near;
    const exposure = Math.exp(lerp(Math.log(near), Math.log(orbit), height));
    this.exposureNow = exposure;
    const develop = this.developMaterial.uniforms;
    develop.uContrast!.value = lerp(1.12, star ? 1.32 : 1.12, height);
    // What the eye has adapted to stays; what is brighter or darker moves away from it.
    develop.uPivot!.value = lerp(key * 0.62, 0.22, height);
    this.shared.uExposure!.value = exposure;
    // Lamps and the night sky are drawn relative to the adapted eye.
    const dark = 260 / exposure;
    (this.shared.uNight!.value as Vector3).copy(
      vector(NIGHT_BLUE, (star ? 0.001 : 0.0008) * Math.pow(dark, 0.75) * lerp(1, 0.75, height)),
    );
    (this.shared.uWindowLight!.value as Vector3).copy(
      vector(WARM, 0.0105 * Math.pow(dark, 0.82) * lerp(1, 1.5, height)),
    );
    this.shared.uGlowBoost!.value = lerp(3, 150, height);
    if (star) {
      (this.shared.uStarLight!.value as Vector3).copy(vector(star.color, star.irradiance));
      const disc = this.composeMaterial.uniforms;
      (disc.uStarDisc!.value as Vector3).copy(vector(star.color, star.irradiance * 90));
      disc.uStarRadius!.value = star.angularRadius;
    } else {
      (this.shared.uStarLight!.value as Vector3).set(0, 0, 0);
      this.composeMaterial.uniforms.uStarRadius!.value = 0;
    }
    (this.stars.material as RawShaderMaterial).uniforms.uStars!.value =
      (7 / exposure) * (star ? clamp(1.1 - Math.log10(1 + arriving * 40), 0, 1) : 1.15);
  }

  render(eye: EyePose): void {
    if (!this.world || !this.sceneTarget) return;
    const { renderer, camera, shared } = this;
    renderer.info.reset();
    if (this.copiesStale) this.arrangeCopies();
    if (this.shadowsStale && this.world.look.star) this.renderShadows();
    else if (this.nearShadowsStale && this.world.look.star) this.renderShadows(2);
    this.nearShadowsStale = false;
    if (this.poolsStale) this.buildPools();
    if (this.lampStale) this.renderLamp();
    this.adapt(eye.height, eye.position.y);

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
    shared.uPixelsPerRadian!.value = height / 2 / Math.tan((camera.fov * Math.PI) / 360);
    // By day, the shade on the clouds shows from orbit where a floating settlement is.
    const { look } = this.world;
    const sine = this.starDirection.y;
    const shade = shared.uDeckShade!.value as Vector4;
    if (look.cloudWorld && look.star && this.reach > 0 && sine > 0.05) {
      const fall = look.floatHeight / Math.max(sine, 0.2);
      const foot = eye.position.length() / (shared.uPixelsPerRadian!.value as number);
      const radius = Math.max(this.reach * 0.9, foot * 3.2 * (shared.uPixelRatio!.value as number));
      shade.set(
        this.starDirection.x * -fall,
        this.starDirection.y * -fall,
        this.starDirection.z * -fall,
        radius * smoothstep(0.05, 0.2, sine),
      );
    } else shade.w = 0;
    const rotationView = new Matrix4().copy(rotation).invert();
    ((this.stars.material as RawShaderMaterial).uniforms.uRotation!.value as Matrix4)
      .copy(camera.projectionMatrix)
      .multiply(rotationView);

    renderer.setRenderTarget(this.sceneTarget);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    renderer.render(this.scene, camera);

    shared.uDepth!.value = this.sceneTarget.depthTexture;
    this.draw(this.airMaterial, this.airTarget);

    const compose = this.composeMaterial.uniforms;
    compose.uScene!.value = this.sceneTarget.texture;
    shared.uAirLight!.value = this.airTarget!.textures[0]!;
    shared.uAirKept!.value = this.airTarget!.textures[1]!;
    (shared.uAirSize!.value as Vector2).set(this.airTarget!.width, this.airTarget!.height);
    this.draw(this.composeMaterial, this.composed);
    renderer.clear(false, true, false);
    renderer.render(this.barScene, camera);

    // Very bright spots are capped, so that a single pixel cannot flood the picture.
    this.downMaterial.uniforms.uLimit!.value = 24 / this.exposureNow;
    let source = this.composed!;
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
    this.developMaterial.uniforms.uImage!.value = this.composed!.texture;
    this.developMaterial.uniforms.uGlowImage!.value = below.texture;
    this.draw(this.developMaterial, this.developed);
    this.finishMaterial.uniforms.uImage!.value = this.developed!.texture;
    (this.finishMaterial.uniforms.uTexel!.value as Vector2).set(1 / width, 1 / height);
    this.draw(this.finishMaterial, null);
  }
}
