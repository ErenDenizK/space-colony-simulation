/**
 * The weather of a planet in every size: one large map that the graphics card draws once for each
 * world, out of the small one that `buildCloudMap` works out. The small one knows belts, storms, the
 * side of the star, and the gap over the town. It ends at waves of about 700 m, and clouds without
 * anything smaller look like cotton.
 */

import {
  DataTexture,
  DataUtils,
  FloatType,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  RawShaderMaterial,
  RedFormat,
  RGBAFormat,
  RGFormat,
  RepeatWrapping,
  Vector3,
  WebGLRenderTarget,
  type IUniform,
  type Texture,
} from 'three';
import { clamp, lerp } from '../core/math.ts';
import type { CloudMap } from './clouds.ts';
import { SCREEN_VERTEX } from './shaders/passes.ts';
import { EVEN_REACH, MAPPED, SIZES, WEATHER_MAP_FRAGMENT } from './shaders/weather-map.ts';
import type { Vector } from './terrain.ts';

/** The map is drawn in so many strips, so that a slow card never works on one task for long. */
export const STRIPS = 32;

/** A normal value with the same rank. See `normalOf` in `shaders/weather-map.ts`. */
export function normalOf(rank: number): number {
  const x = clamp(2 * rank - 1, -0.9995, 0.9995);
  const l = Math.log(1 - x * x);
  const t = 2 / (Math.PI * MAPPED.winitzki) + 0.5 * l;
  return Math.sign(x) * Math.sqrt(2 * (Math.sqrt(t * t - l / MAPPED.winitzki) - t));
}
/** The rank of a normal value. */
export function rankOf(normal: number): number {
  const x = 0.5 * normal * normal;
  const a = MAPPED.winitzki * x;
  return (
    0.5 + 0.5 * Math.sign(normal) * Math.sqrt(1 - Math.exp((-x * (4 / Math.PI + a)) / (1 + a)))
  );
}

/** How far the small sizes move a place, as the spread of a normal value. `broken` is from 0 to 1. */
export function shareAt(large: number, edge: number, broken: number): number {
  const { border } = MAPPED;
  const beside = (large - edge) / border.width;
  return (
    Math.hypot(...SIZES.map(({ strength }) => strength)) *
    lerp(MAPPED.broken.from, MAPPED.broken.to, broken) *
    lerp(border.beyond, 1, Math.exp(-0.5 * beside * beside))
  );
}

/** Steps of `evenness`. */
const EVEN_STEPS = 256;
/**
 * What the sum of large and small weather lacks to be a rank, for sums from `-EVEN_REACH` to
 * `EVEN_REACH`. The large weather is spread evenly and the small one is not the same everywhere, so
 * the share of sums below each value is added up here.
 */
export function evenness(edge: number): Float32Array {
  const places = 400;
  const kinds = 8;
  const lacks = new Float32Array(EVEN_STEPS);
  const sums = Array.from({ length: places }, (_, i) => normalOf((i + 0.5) / places));
  const shares = sums.map((large) =>
    Array.from({ length: kinds }, (_, k) => shareAt(large, edge, (k + 0.5) / kinds)),
  );
  for (let i = 0; i < EVEN_STEPS; i += 1) {
    const normal = ((i + 0.5) / EVEN_STEPS - 0.5) * 2 * EVEN_REACH;
    let below = 0;
    sums.forEach((large, place) => {
      for (const share of shares[place]!) below += rankOf((normal - large) / share);
    });
    lacks[i] = below / (places * kinds) - rankOf(normal);
  }
  return lacks;
}

export class WeatherMap {
  readonly material: RawShaderMaterial;
  private target: WebGLRenderTarget | null = null;
  private source: DataTexture | null = null;
  private even: DataTexture | null = null;
  /** For a clear sky, which nobody asks for its weather. */
  private readonly clear = new DataTexture(new Uint8Array(1), 1, 1, RedFormat);
  /** How many strips are drawn. */
  private drawn = 0;
  private readonly width: number;

  constructor(noise: IUniform, width: number) {
    this.width = width;
    this.clear.needsUpdate = true;
    this.material = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: SCREEN_VERTEX,
      fragmentShader: WEATHER_MAP_FRAGMENT,
      uniforms: {
        uSource: { value: null },
        uNoise: noise,
        uRadius: { value: 1 },
        uTownOnMap: { value: new Vector3() },
        uEven: { value: null },
        uEdge: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
    });
  }

  /** What the shaders read as `uCloudMap`. */
  get texture(): Texture {
    return this.target?.texture ?? this.clear;
  }

  get isDrawn(): boolean {
    return !this.target || this.drawn >= STRIPS;
  }

  /**
   * Begins with another planet. `up` is the way from its center to the town, along its own axes, and
   * `cover` the share of its sky that clouds take on a usual day.
   */
  setWorld(clouds: CloudMap | null, radius: number, up: Vector, cover: number): void {
    this.source?.dispose();
    this.even?.dispose();
    this.target?.dispose();
    this.source = null;
    this.even = null;
    this.target = null;
    this.drawn = 0;
    if (!clouds) return;
    const edge = normalOf(1 - cover);
    this.source = sourceTexture(clouds);
    this.even = evenTexture(edge);
    this.target = new WebGLRenderTarget(this.width, this.width / 2, {
      type: HalfFloatType,
      format: RGFormat,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      wrapS: RepeatWrapping,
      depthBuffer: false,
    });
    this.target.texture.name = 'weather map';
    this.target.scissorTest = true;
    const longitude = Math.atan2(up[2], up[0]) + clouds.turn;
    const flat = Math.hypot(up[0], up[2]);
    const { uniforms } = this.material;
    uniforms.uSource!.value = this.source;
    uniforms.uEven!.value = this.even;
    uniforms.uEdge!.value = edge;
    uniforms.uRadius!.value = radius;
    (uniforms.uTownOnMap!.value as Vector3).set(
      flat * Math.cos(longitude),
      up[1],
      flat * Math.sin(longitude),
    );
  }

  /** The graphics card has lost it. */
  forget(): void {
    this.drawn = 0;
  }

  /** Draws the next strips, or all that are left. */
  draw(
    draw: (material: RawShaderMaterial, target: WebGLRenderTarget) => void,
    strips = STRIPS,
  ): void {
    const { target } = this;
    if (!target) return;
    const rows = target.height / STRIPS;
    for (let i = 0; i < strips && this.drawn < STRIPS; i += 1) {
      target.scissor.set(0, this.drawn * rows, target.width, rows);
      this.drawn += 1;
      // three.js makes the coarser copies after every picture, and only the last one needs them.
      target.texture.generateMipmaps = this.drawn === STRIPS;
      draw(this.material, target);
    }
  }
}

function sourceTexture({ data, origins, width, height }: CloudMap): DataTexture {
  const texels = new Float32Array(width * height * 4);
  data.forEach((rank, i) => {
    texels[i * 4] = rank;
    texels.set(origins.subarray(i * 3, i * 3 + 3), i * 4 + 1);
  });
  // The shader reads whole texels, which every card can do with floats.
  const texture = new DataTexture(texels, width, height, RGBAFormat, FloatType);
  texture.needsUpdate = true;
  return texture;
}

function evenTexture(edge: number): DataTexture {
  const lacks = Uint16Array.from(evenness(edge), (value) => DataUtils.toHalfFloat(value));
  const texture = new DataTexture(lacks, lacks.length, 1, RedFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.unpackAlignment = 2;
  texture.needsUpdate = true;
  return texture;
}
