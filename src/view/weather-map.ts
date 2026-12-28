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
import type { CloudMap } from './clouds.ts';
import { SCREEN_VERTEX } from './shaders/passes.ts';
import { WEATHER_MAP_FRAGMENT } from './shaders/weather-map.ts';
import type { Vector } from './terrain.ts';
import { deckOf, normalOf } from './weather-ranks.ts';

/** The map is drawn in so many strips, so that a slow card never works on one task for long. */
export const STRIPS = 32;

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
        uDeck: { value: 0 },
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
    this.even = evenTexture(clouds.even);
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
    uniforms.uDeck!.value = deckOf(edge);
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
  // The page waits for this, and a view of the origins for each texel would take ten times as long.
  for (let i = 0; i < data.length; i += 1) {
    texels[i * 4] = data[i]!;
    texels[i * 4 + 1] = origins[i * 3]!;
    texels[i * 4 + 2] = origins[i * 3 + 1]!;
    texels[i * 4 + 3] = origins[i * 3 + 2]!;
  }
  // The shader reads whole texels, which every card can do with floats.
  const texture = new DataTexture(texels, width, height, RGBAFormat, FloatType);
  texture.needsUpdate = true;
  return texture;
}

function evenTexture(lacks: Float32Array): DataTexture {
  const halves = Uint16Array.from(lacks, (value) => DataUtils.toHalfFloat(value));
  const texture = new DataTexture(halves, halves.length, 1, RedFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.unpackAlignment = 2;
  texture.needsUpdate = true;
  return texture;
}
