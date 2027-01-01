/**
 * Draws the bodies in the sky: the star, a giant, planets, and a ship.
 *
 * All of them share one program and one draw. A body is a square that faces the eye, and the
 * shader cuts a lit ball out of it. The air is drawn over it later, like over anything far away.
 */

import {
  CustomBlending,
  DynamicDrawUsage,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RawShaderMaterial,
  SrcAlphaFactor,
  Vector3,
  ZeroFactor,
  type IUniform,
} from 'three';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { Rgb } from './look.ts';
import { BODY_FRAGMENT, BODY_VERTEX } from './shaders/bodies.ts';
import { phaseLight } from './system.ts';

export type BodyKind = 'planet' | 'giant' | 'star';

/** A body as it is shown at one moment. Lengths are meters of the picture, from the world's center. */
export interface ShownBody {
  readonly kind: BodyKind;
  readonly position: Vector3;
  readonly radius: number;
  /** Share of light that its bright and its dark parts send back. For a star, its color. */
  readonly bright: Rgb;
  readonly dark: Rgb;
  /** Light that falls on it, where 1 is sunlight at Earth. For a star, the light of its disc. */
  readonly light: number;
  readonly pole: Vector3;
  /** How far a giant has turned under its clouds, in radians. */
  readonly turn: number;
  /** Share of its rings that is there, from 0 to 1. */
  readonly rings: number;
}

/** What drawing the bodies depends on, besides themselves. */
export interface BodySight {
  /** The eye, from the center of the settled world. */
  eye: Vector3;
  /** Pixels for each radian, and device pixels for each pixel of the page. */
  perRadian: number;
  pixelRatio: number;
  exposure: number;
  /** Brightness of the stars in the sky, before the exposure. */
  stars: number;
  /** 0 in the sky of the settlement, 1 where the whole system is in view. */
  outside: number;
  rotation: Matrix4;
  /** The star that lights everything, from the center of the settled world. Null without one. */
  star: Vector3 | null;
  /** How many times as bright the disc of a star is drawn. It stays far brighter than the glow around it. */
  blazes: number;
}

/** Most bodies in one sky: a star, a giant, home, a ship, this world, and seven neighbors. */
const MOST = 12;
const KINDS: Record<BodyKind, number> = { planet: 0, giant: 1, star: 2 };
/** Smallest radius that is drawn, in pixels of the page: in the sky, and in the whole system. */
const LEAST = { planet: [1.1, 2.1], giant: [1.1, 3.4], star: [1.2, 4.2] } as const;
/** Light of Sirius, where 1 is sunlight at Earth. It sets how bright other points of light look. */
const SIRIUS = 7.9e-11 * 1.1;

/** What an eye that is used to the dark still sees of a bright thing, before the tone curve. */
function held(shown: number): number {
  const open = 0.42;
  return shown < open ? shown : open + 0.3 * (1 - Math.exp(-(shown - open) / 0.5));
}

/** Never smaller than a point. There is no size at which a disc turns into one. */
export function drawnRadius(pixels: number, least: number): number {
  return Math.pow(pixels ** 4 + least ** 4, 0.25);
}

export class Bodies {
  readonly mesh: Mesh<InstancedBufferGeometry, RawShaderMaterial>;
  private readonly values: Record<string, InstancedBufferAttribute>;

  constructor(noise: IUniform) {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('corner', new Float32BufferAttribute([-1, -1, 1, -1, -1, 1, 1, 1], 2));
    geometry.setIndex([0, 1, 2, 2, 1, 3]);
    this.values = Object.fromEntries(
      ['place', 'sun', 'tint', 'dark', 'axis', 'more'].map((name) => {
        const attribute = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
        attribute.setUsage(DynamicDrawUsage);
        geometry.setAttribute(name, attribute);
        return [name, attribute];
      }),
    );
    geometry.instanceCount = 0;
    const material = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: BODY_VERTEX,
      fragmentShader: BODY_FRAGMENT,
      uniforms: { uRotation: { value: new Matrix4() }, uNoise: noise },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      // A body hides the stars behind it. The picture still counts as open sky there.
      blending: CustomBlending,
      blendSrc: SrcAlphaFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: OneFactor,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
  }

  /** Lays out all bodies for one picture. The farthest is drawn first. `share` fades them all. */
  show(bodies: readonly ShownBody[], sight: BodySight, share = 1): void {
    const { eye, perRadian, pixelRatio, exposure, outside, star } = sight;
    (this.mesh.material.uniforms.uRotation!.value as Matrix4).copy(sight.rotation);
    const seen = bodies
      .map((body) => {
        const way = body.position.clone().sub(eye);
        return { body, way, distance: way.length() };
      })
      .filter(({ distance }) => distance > 0)
      .sort((a, b) => b.distance - a.distance)
      .slice(-MOST);
    seen.forEach(({ body, way, distance }, i) => {
      const { kind, light, rings } = body;
      const direction = way.clone().divideScalar(distance);
      const pixels = Math.tan(Math.asin(clamp(body.radius / distance, 0, 0.99))) * perRadian;
      const [least, wide] = LEAST[kind];
      const drawn = drawnRadius(pixels, lerp(least, wide, outside) * pixelRatio);
      const toStar =
        kind === 'star' || !star
          ? direction.clone().negate()
          : star.clone().sub(body.position).normalize();
      const point = kind === 'star' ? 0 : 1 - smoothstep(1.2, 3, pixels / pixelRatio);
      const lit = phaseLight(Math.acos(clamp(-toStar.dot(direction), -1, 1)));

      // Light from a square meter that faces the star, as the adapted eye sees it.
      const white = (light / Math.PI) * exposure;
      const top = Math.max(...body.bright);
      const eased = kind === 'star' ? 1 : held(white * top) / Math.max(white * top, 1e-9);
      // A point in the sky is as bright as the stars around it would make it, by its real light.
      const flux = light * top * lit * (2 / 3) * (body.radius / distance) ** 2;
      const spread = Math.min(1, (pixels / drawn) ** 2);
      const among = 1.5 * sight.stars * exposure * Math.min(3, Math.sqrt(flux / SIRIUS));
      const surface = Math.max(held(white * top) * lit * spread, among) / Math.max(top, 1e-6);
      // Where the whole system is in view, planets are signs for themselves, and easy to see.
      const level = lerp(surface, Math.max(held(white * top), 0.55) / top, outside);
      const unit = kind === 'star' ? light * sight.blazes : (white * eased) / exposure;
      const set = (name: string, x: number, y: number, z: number, w: number): void => {
        this.values[name]!.setXYZW(i, x, y, z, w);
      };
      set('place', direction.x, direction.y, direction.z, drawn / perRadian);
      set('sun', toStar.x, toStar.y, toStar.z, KINDS[kind]);
      set('tint', body.bright[0] * unit, body.bright[1] * unit, body.bright[2] * unit, point);
      set('dark', body.dark[0] * unit, body.dark[1] * unit, body.dark[2] * unit, share);
      set('axis', body.pole.x, body.pole.y, body.pole.z, body.turn);
      const air = kind === 'giant' ? 0.5 / exposure : 0;
      set(
        'more',
        rings,
        rings > 0 ? 2.35 : 1.06 + (1.5 * pixelRatio) / drawn,
        air,
        level / Math.max(unit * exposure, 1e-9),
      );
    });
    this.mesh.geometry.instanceCount = seen.length;
    for (const attribute of Object.values(this.values)) attribute.needsUpdate = true;
  }
}
