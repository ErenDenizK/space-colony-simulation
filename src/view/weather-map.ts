/**
 * The weather of a planet in every size: one large map that the graphics card draws once for each
 * world, out of the small one that `buildCloudMap` works out. The small one knows belts, storms, the
 * side of the star, and the gap over the town. It ends at waves of about 700 m, and clouds without
 * anything smaller look like cotton.
 */

import {
  DataTexture,
  DataUtils,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  RawShaderMaterial,
  RedFormat,
  RepeatWrapping,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type IUniform,
  type Texture,
} from 'three';
import { clamp, lerp } from '../core/math.ts';
import type { CloudMap } from './clouds.ts';
import { SCREEN_VERTEX } from './shaders/passes.ts';
import { MAPPED, SIZES, WEATHER_MAP_FRAGMENT } from './shaders/weather-map.ts';
import type { Vector } from './terrain.ts';

/** The map is drawn in so many strips, so that a slow card never works on one task for long. */
export const STRIPS = 32;
/** Texels along each side of the block of noise. See `buildNoiseBlock`. */
export const NOISE_TEXELS = 64;
/**
 * How far the values of the noise spread, once it is read at a level of detail and its ranks have
 * become normal values. Measured, for levels 0, 0.5, 1, 1.5, and 2. Mixing neighbors takes away from
 * the full spread of 1.
 */
export const SPREAD = [0.905, 0.769, 0.673, 0.495, 0.376] as const;

/** Level at which the noise is about as fine as the map, for each of `SIZES`. */
export function noiseLevels(texelMeters: number): number[] {
  return SIZES.map(({ meters }) =>
    clamp(Math.log2((texelMeters * NOISE_TEXELS) / (meters * MAPPED.period)), 0, 2),
  );
}

export function spreadAt(level: number): number {
  const at = Math.min(Math.floor(level * 2), SPREAD.length - 2);
  return lerp(SPREAD[at]!, SPREAD[at + 1]!, level * 2 - at);
}

export class WeatherMap {
  readonly material: RawShaderMaterial;
  private target: WebGLRenderTarget | null = null;
  private source: DataTexture | null = null;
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
        uBelted: { value: 0 },
        uLevels: { value: new Vector4() },
        uShares: { value: new Vector4() },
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

  /** Begins with another planet. `up` is the way from its center to the town, along its own axes. */
  setWorld(clouds: CloudMap | null, radius: number, up: Vector): void {
    this.source?.dispose();
    this.target?.dispose();
    this.source = null;
    this.target = null;
    this.drawn = 0;
    if (!clouds) return;
    this.source = sourceTexture(clouds);
    this.target = new WebGLRenderTarget(this.width, this.width / 2, {
      type: HalfFloatType,
      format: RedFormat,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      wrapS: RepeatWrapping,
      depthBuffer: false,
    });
    this.target.texture.name = 'weather map';
    this.target.scissorTest = true;
    const longitude = Math.atan2(up[2], up[0]) + clouds.turn;
    const flat = Math.hypot(up[0], up[2]);
    const levels = noiseLevels((2 * Math.PI * radius) / this.width);
    const { uniforms } = this.material;
    uniforms.uSource!.value = this.source;
    uniforms.uRadius!.value = radius;
    (uniforms.uTownOnMap!.value as Vector3).set(
      flat * Math.cos(longitude),
      up[1],
      flat * Math.sin(longitude),
    );
    uniforms.uBelted!.value = clouds.belted;
    (uniforms.uLevels!.value as Vector4).fromArray(levels);
    (uniforms.uShares!.value as Vector4).fromArray(levels.map((level) => 1 / spreadAt(level)));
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

function sourceTexture({ data, width, height }: CloudMap): DataTexture {
  // Eight bits would leave steps in the thickest clouds that look like contour lines.
  const halves = Uint16Array.from(data, (value) => DataUtils.toHalfFloat(value));
  const texture = new DataTexture(halves, width, height, RedFormat, HalfFloatType);
  texture.wrapS = RepeatWrapping;
  // Coarser copies tell which way the large weather lies.
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.unpackAlignment = 2;
  texture.needsUpdate = true;
  return texture;
}
