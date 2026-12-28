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
import { atOnce } from './work.ts';

/** The map is drawn in so many strips, so that a slow card never works on one task for long. */
export const STRIPS = 32;

/** One picture of the weather, while it is drawn and afterward. */
interface Sheet {
  source: DataTexture;
  target: WebGLRenderTarget;
  /** How many strips are drawn. */
  drawn: number;
}

export class WeatherMap {
  readonly material: RawShaderMaterial;
  private calm: Sheet | null = null;
  /** The same weather with a storm beside it, for as long as there is one. */
  private stormy: Sheet | null = null;
  private even: DataTexture | null = null;
  /** For a clear sky, which nobody asks for its weather. */
  private readonly clear = new DataTexture(new Uint8Array(1), 1, 1, RedFormat);
  private readonly town = new Vector3();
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
        uCalm: { value: this.clear },
        uStorms: { value: 0 },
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
    const sheet = this.showsStorm ? this.stormy : this.calm;
    return sheet?.target.texture ?? this.clear;
  }

  get isDrawn(): boolean {
    return !this.calm || this.calm.drawn >= STRIPS;
  }

  /** Whether the map holds a storm beside the calm weather, and all of it is drawn. */
  get showsStorm(): boolean {
    return this.stormy !== null && this.stormy.drawn >= STRIPS;
  }

  /** Whether strips are left that `draw` would draw. */
  get isDrawing(): boolean {
    return [this.calm, this.stormy].some((sheet) => sheet !== null && sheet.drawn < STRIPS);
  }

  /**
   * Begins with another planet. `up` is the way from its center to the town, along its own axes, and
   * `cover` the share of its sky that clouds take on a usual day.
   */
  setWorld(clouds: CloudMap | null, radius: number, up: Vector, cover: number): void {
    this.even?.dispose();
    this.even = null;
    this.setStorm(null);
    this.calm = discard(this.calm);
    if (!clouds) return;
    const edge = normalOf(1 - cover);
    this.even = evenTexture(clouds.even);
    this.calm = this.sheetOf(atOnce(sourceOf(clouds)), RGFormat);
    const longitude = Math.atan2(up[2], up[0]) + clouds.turn;
    const flat = Math.hypot(up[0], up[2]);
    this.town.set(flat * Math.cos(longitude), up[1], flat * Math.sin(longitude));
    const { uniforms } = this.material;
    uniforms.uEven!.value = this.even;
    uniforms.uEdge!.value = edge;
    uniforms.uDeck!.value = deckOf(edge);
    uniforms.uRadius!.value = radius;
  }

  /** Begins to draw the weather of the same planet with a storm in it, or forgets the storm. */
  setStorm(source: DataTexture | null): void {
    this.stormy = discard(this.stormy);
    if (source) this.stormy = this.sheetOf(source, RGBAFormat);
  }

  /** The graphics card has lost it. */
  forget(): void {
    for (const sheet of [this.calm, this.stormy]) if (sheet) sheet.drawn = 0;
  }

  /** Draws the next strips, or all that are left. */
  draw(
    draw: (material: RawShaderMaterial, target: WebGLRenderTarget) => void,
    strips = STRIPS,
  ): void {
    const { calm, stormy } = this;
    if (calm && !this.isDrawn) this.drawSheet(calm, draw, strips);
    // It takes the calm weather over from the other one, so that has to be whole.
    else if (stormy && !this.showsStorm) this.drawSheet(stormy, draw, strips);
  }

  private drawSheet(sheet: Sheet, draw: Parameters<WeatherMap['draw']>[0], strips: number): void {
    const { target } = sheet;
    const { uniforms } = this.material;
    const isStormy = sheet === this.stormy;
    uniforms.uSource!.value = sheet.source;
    uniforms.uCalm!.value = isStormy ? this.calm!.target.texture : this.clear;
    uniforms.uStorms!.value = isStormy ? 1 : 0;
    // A storm leaves no gap over the town. From the middle of the planet, every place is far away.
    if (isStormy) (uniforms.uTownOnMap!.value as Vector3).set(0, 0, 0);
    else (uniforms.uTownOnMap!.value as Vector3).copy(this.town);
    const rows = target.height / STRIPS;
    for (let i = 0; i < strips && sheet.drawn < STRIPS; i += 1) {
      target.scissor.set(0, sheet.drawn * rows, target.width, rows);
      sheet.drawn += 1;
      // three.js makes the coarser copies after every picture, and only the last one needs them.
      target.texture.generateMipmaps = sheet.drawn === STRIPS;
      draw(this.material, target);
    }
    uniforms.uCalm!.value = this.clear;
  }

  private sheetOf(source: DataTexture, format: typeof RGFormat | typeof RGBAFormat): Sheet {
    const target = new WebGLRenderTarget(this.width, this.width / 2, {
      type: HalfFloatType,
      format,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      wrapS: RepeatWrapping,
      depthBuffer: false,
    });
    target.texture.name = 'weather map';
    target.scissorTest = true;
    return { source, target, drawn: 0 };
  }
}

function discard(sheet: Sheet | null): null {
  sheet?.source.dispose();
  sheet?.target.dispose();
  return null;
}

/** So many texels are written before others get their turn. */
const PIECE = 60_000;

/** Puts the weather of a planet into a texture, as `WEATHER_MAP_FRAGMENT` reads it. Yields between pieces. */
export function* sourceOf({
  data,
  origins,
  width,
  height,
}: CloudMap): Generator<void, DataTexture> {
  const texels = new Float32Array(width * height * 4);
  // A view of the origins for each texel would take ten times as long.
  for (let i = 0; i < data.length; i += 1) {
    if (i % PIECE === 0) yield;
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
