/** What one way of seeing brings along. `eyes.ts` opens, draws, and shuts it. */

import {
  DataTexture,
  FloatType,
  GLSL3,
  RawShaderMaterial,
  RedFormat,
  RGBAFormat,
  type IUniform,
  type Material,
  type Object3D,
} from 'three';
import type { ShownColony, Place } from '../shown.ts';
import type { Town } from '../town.ts';

/** A moment, and the world that it is about. */
export interface Moment {
  place: Place;
  day: number;
  /** Hour from 0 to 1. */
  clock: number;
}

export interface Sight {
  /**
   * Brings what it knows of a colony to a moment. It is called before every picture, so it has to
   * see by itself whether anything has changed.
   */
  tell(colony: ShownColony, moment: Moment): void;
  /** Lets go of all that belongs to a town, because nobody lives there or nobody looks. */
  forget(town: Town): void;
  /** Puts the numbers of a town into its uniforms. Returns false if it knows nothing of that town. */
  hold(town: Town): boolean;
  /** What draws a thing for this eye, or null for what it does not show, such as stars and spray. */
  materialFor(light: RawShaderMaterial): RawShaderMaterial | null;
  /** Things that only this eye shows. They stand among the others while it is open. */
  extra?: Object3D;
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
  if (vertexShader.includes('in vec4 cover;')) return 'ground';
  return vertexShader.includes('in vec4 trait;') ? 'thing' : null;
}

/** The same shapes at the same places as another material draws, with other colors. */
export function likeness(
  light: RawShaderMaterial,
  fragmentShader: string,
  uniforms: Record<string, IUniform>,
): RawShaderMaterial {
  const { vertexShader, side, transparent, depthWrite, blending, blendSrc, blendDst } = light;
  const material = new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader,
    fragmentShader,
    uniforms: { ...light.uniforms, ...uniforms },
    defines: { ...light.defines },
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
