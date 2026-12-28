/**
 * Small lights on the globe where the program proposes a place. From close by they are gone: whoever
 * stands there needs no sign.
 */

import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  GLSL3,
  type IUniform,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Points,
  RawShaderMaterial,
} from 'three';
import type { SiteFrame, Vector } from './terrain.ts';

/** Drawn over the finished air, so the round of the planet has to hide those on its far side here. */
const VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 uEye;
uniform vec3 uCenter;
uniform float uRadius;
uniform float uPixelRatio;
in vec3 position;
out float vShown;
void main() {
  vec3 up = normalize(position - uCenter);
  vec3 toEye = uEye - position;
  float away = length(uEye - uCenter) / uRadius - 1.0;
  vShown = smoothstep(0.02, 0.1, dot(up, normalize(toEye))) * smoothstep(0.12, 0.4, away);
  gl_PointSize = 24.0 * uPixelRatio;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  if (vShown <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

/** A bright middle, and around it a breath of shade, so that it can be found on snow by day. */
const FRAGMENT = /* glsl */ `
precision highp float;
uniform float uStrength;
in float vShown;
layout(location = 0) out vec4 outColor;
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  float middle = smoothstep(0.36, 0.14, r);
  float glow = 0.16 * exp(-r * r * 5.0) * smoothstep(1.0, 0.7, r);
  float shade = 0.42 * exp(-r * r * 4.0) * smoothstep(1.0, 0.7, r);
  vec3 light = vec3(1.0, 0.84, 0.55) * uStrength * (middle + glow);
  outColor = vec4(light, max(shade, middle)) * vShown;
}
`;

export class PlaceMarks {
  readonly points: Points<BufferGeometry, RawShaderMaterial>;

  constructor(shared: Record<string, IUniform>) {
    const material = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { ...shared, uStrength: { value: 1 } },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    this.points = new Points(new BufferGeometry(), material);
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  /** Puts a light on each place, given as directions from the middle of the planet. */
  show(places: readonly Vector[], { east, up, south, distance }: SiteFrame): void {
    const along = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const positions = places.flatMap((place) => [
      along(place, east) * distance,
      along(place, up) * distance - distance,
      along(place, south) * distance,
    ]);
    this.points.geometry.dispose();
    this.points.geometry = new BufferGeometry();
    this.points.geometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array(positions), 3),
    );
    this.points.visible = places.length > 0;
  }

  /** Whatever the eye is used to, a mark is as bright as a lamp to it. */
  adapt(exposure: number): void {
    this.points.material.uniforms.uStrength!.value = 1.6 / exposure;
  }
}
