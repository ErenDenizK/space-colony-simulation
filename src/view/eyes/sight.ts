/** What one way of seeing brings along. `eyes.ts` opens, draws, and shuts it. */

import {
  DataTexture,
  FloatType,
  GLSL3,
  RawShaderMaterial,
  RedFormat,
  RGBAFormat,
  type BufferGeometry,
  type IUniform,
  type Material,
  type Object3D,
  type PerspectiveCamera,
} from 'three';
import { OPEN_SEA_VERTEX } from '../shaders/open-sea.ts';
import { TERRAIN_VERTEX } from '../shaders/terrain.ts';
import type { Place } from '../reading.ts';
import type { ShownColony } from '../shown.ts';
import type { Town } from '../town.ts';

/** A moment, and the world that it is about. */
export interface Moment {
  place: Place;
  day: number;
  /** Hour from 0 to 1. */
  clock: number;
}

export interface Sight {
  /** Looks at the world itself, before `tell`, and also where nobody lives. */
  look?(moment: Moment): void;
  /**
   * What takes long before it can tell about a colony, in pieces, or null once that is done. Where
   * nobody does it ahead, `tell` does it in one go.
   */
  prepare?(colony: ShownColony, moment: Moment): Generator<void, unknown> | null;
  /**
   * Brings what it knows of a colony to a moment. It is called before every picture, so it has to
   * see by itself whether anything has changed.
   */
  tell(colony: ShownColony, moment: Moment): void;
  /** Whether it works something out that its next picture will show. */
  readonly isUnfinished?: boolean;
  /** Lets go of all that belongs to a town, because nobody lives there or nobody looks. */
  forget(town: Town): void;
  /** Puts the numbers of a town into its uniforms. Returns false if it knows nothing of that town. */
  hold(town: Town): boolean;
  /**
   * Pixels along the longer side of what it draws, if it sees less sharply than the screen shows.
   * Without samples, it draws twice as many.
   */
  pixels?: number;
  /** Hears from where the picture is taken, once all towns are told and before anything is drawn. */
  aim?(camera: PerspectiveCamera, pixelsWide: number, pixelsHigh: number): void;
  /** Takes one of the looks that this eye offers. See `EyeKind`. */
  wear?(look: string | undefined): void;
  /** What draws a thing for this eye, or null for what it does not show, such as stars and spray. */
  materialFor(light: RawShaderMaterial): RawShaderMaterial | null;
  /** Things that only this eye shows. They stand among the others while it is open. */
  extra?: Object3D;
  /** What those are drawn with. The eye opens once their programs are there. */
  drawsExtra?: readonly RawShaderMaterial[];
  /** One triangle with corners that lie in memory as those do. See `first-draws.ts`. */
  extraCorners?: BufferGeometry;
  /**
   * The last pass, which makes the picture. It reads `uImage`, the ordinary picture, `uBefore`,
   * what was seen before this eye opened, `uDrawn`, what `materialFor` has drawn, and `uShare`, how
   * far the eye has opened from 0 to 1.
   */
  over: string;
  /** Uniforms of that pass, besides those four and those that all shaders share. */
  uniforms: Record<string, IUniform>;
}

/** Whether something draws the ground, a thing that people built, or neither. */
export function subjectOf({
  vertexShader,
  visible,
}: Material & { vertexShader?: string }): 'ground' | 'thing' | null {
  if (!visible || !vertexShader) return null;
  if (vertexShader === OPEN_SEA_VERTEX || vertexShader.includes('in vec4 cover;')) return 'ground';
  return vertexShader.includes('in vec4 trait;') ? 'thing' : null;
}

/** The same shapes at the same places as another material draws, with other colors. */
export function likeness(
  light: RawShaderMaterial,
  fragmentShader: string,
  uniforms: Record<string, IUniform>,
  vertexShader?: string,
): RawShaderMaterial {
  // Open water has a program of its own, but an eye looks at it as at any other coast.
  const isOpenSea = light.vertexShader === OPEN_SEA_VERTEX;
  const { side, transparent, depthWrite, blending, blendSrc, blendDst } = light;
  const defines = isOpenSea ? { SEA: 1 } : { ...light.defines };
  // No eye draws ice as the light does, so the shore without any would only be the same program twice.
  delete (defines as Record<string, unknown>).MILD;
  const material = new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: vertexShader ?? (isOpenSea ? TERRAIN_VERTEX : light.vertexShader),
    fragmentShader,
    uniforms: { ...light.uniforms, ...uniforms },
    defines,
    side,
    transparent,
    depthWrite,
    blending,
    blendSrc,
    blendDst,
  });
  Object.assign(material.defaultAttributeValues, light.defaultAttributeValues);
  material.index0AttributeName = light.index0AttributeName;
  return material;
}

/** Numbers for the graphics card, one row below the other. */
export function table(data: Float32Array, channels: 1 | 4): DataTexture {
  const texture = new DataTexture(
    data,
    1,
    Math.max(1, data.length / channels),
    channels === 1 ? RedFormat : RGBAFormat,
    FloatType,
  );
  texture.needsUpdate = true;
  return texture;
}
