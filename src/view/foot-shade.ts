/**
 * Lays soft shade on the ground below everybody who is outside: a wide one below the body, and a
 * narrow dark one below each sole, which goes as the sole rises. Without it, feet seem to float.
 */

import {
  AddEquation,
  BufferAttribute,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RawShaderMaterial,
  ZeroFactor,
  type IUniform,
} from 'three';
import { clamp } from '../core/math.ts';
import { FOOT_SHADE_FRAGMENT, FOOT_SHADE_VERTEX } from './shaders/foot-shade.ts';

/** One sole of somebody near the eye. All in meters. */
export interface Sole {
  x: number;
  /** Height of the ground below it. */
  ground: number;
  z: number;
  /** Direction from the heel to the toe, as an angle around y. */
  heading: number;
  /** How high it is above the ground. */
  lift: number;
  size: number;
  /** Where the whole body stands. */
  body: { x: number; z: number };
}

/** Somebody who stands or walks there. */
export interface Standing {
  x: number;
  y: number;
  z: number;
  heading: number;
  scale: number;
  /** Rise of the ground per meter along x and z. */
  slope: readonly [number, number];
}

/** All who take light from the ground in one picture. */
export interface Feet {
  readonly people: readonly Standing[];
  readonly soles: readonly Sole[];
}

/** Most spots of shade: one for the body and two for the soles of each of 64 people. */
const MOST = 64 * 3;
/** Share of the light that is gone in the middle of a spot, and half its size in meters. */
const BODY = { dark: 0.46, wide: 0.55, long: 0.5 };
const SOLE = { dark: 0.78, wide: 0.17, long: 0.28 };
/** A sole this high above the ground throws no shade of its own any more, in meters. */
const LEAVES = 0.16;

export function footShadeMaterial(shared: Record<string, IUniform>): RawShaderMaterial {
  return new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: FOOT_SHADE_VERTEX,
    fragmentShader: FOOT_SHADE_FRAGMENT,
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    // Both sides, because a spot has none that is turned to the eye by itself.
    side: DoubleSide,
    // Takes light from what is there, and leaves alone what the picture knows about the sky.
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: ZeroFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
  });
}

export class FootShade {
  readonly mesh: Mesh<InstancedBufferGeometry, RawShaderMaterial>;
  private readonly rows: Record<'spot' | 'span' | 'lies', InstancedBufferAttribute>;

  constructor(material: RawShaderMaterial) {
    const geometry = new InstancedBufferGeometry();
    const corners = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]);
    geometry.setAttribute('corner', new BufferAttribute(corners, 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const row = (name: string): InstancedBufferAttribute => {
      const values = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
      values.setUsage(DynamicDrawUsage);
      geometry.setAttribute(name, values);
      return values;
    };
    this.rows = { spot: row('spot'), span: row('span'), lies: row('lies') };
    geometry.instanceCount = 0;
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Lays the shade of one picture. */
  lay(people: readonly Standing[], soles: readonly Sole[]): void {
    const { spot, span, lies } = this.rows;
    let count = 0;
    const put = (
      at: readonly [number, number, number],
      dark: number,
      [heading, wide, long]: readonly [number, number, number],
      slope: readonly [number, number],
      body: { x: number; z: number },
    ): void => {
      if (count >= MOST) return;
      spot.setXYZW(count, ...at, dark);
      span.setXYZW(count, Math.sin(heading), Math.cos(heading), wide, long);
      lies.setXYZW(count, ...slope, body.x, body.z);
      count += 1;
    };
    for (const one of people) {
      const { x, y, z, heading, scale, slope } = one;
      put([x, y, z], BODY.dark, [heading, BODY.wide * scale, BODY.long * scale], slope, one);
    }
    for (const { x, ground, z, heading, lift, size, body } of soles) {
      const near = clamp(1 - lift / LEAVES, 0, 1);
      if (near <= 0) continue;
      const slope =
        people.find((one) => one.x === body.x && one.z === body.z)?.slope ?? ([0, 0] as const);
      // What is higher throws a wider and weaker shade.
      const wide = (1.6 - 0.6 * near) * size;
      put(
        [x, ground, z],
        SOLE.dark * near,
        [heading, SOLE.wide * wide, SOLE.long * wide],
        slope,
        body,
      );
    }
    this.mesh.geometry.instanceCount = count;
    this.mesh.visible = count > 0;
    for (const values of Object.values(this.rows)) values.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
  }
}
