/**
 * Shows why a day, a winter, and an eclipse are as they are: orbits, the light between them, the
 * shadows in it, and the way of the town around its axis. One mesh over the whole picture, with the
 * shader in `shaders/causes.ts`. It reads what `company.ts` has laid out, and decides nothing.
 */

import {
  CustomBlending,
  GLSL3,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RawShaderMaterial,
  Vector3,
  Vector4,
  ZeroFactor,
  type BufferGeometry,
  type IUniform,
} from 'three';
import type { Rgb } from './look.ts';
import { CAUSES_FRAGMENT, MOST } from './shaders/causes.ts';
import { GALAXY_VERTEX } from './shaders/passes.ts';

/** A ball, or a direction with a number of its own. */
export type Placed = readonly [at: Vector3, more: number];

/** Everything of it at one moment. Lengths are radii of the settled world, from its center. */
export interface CausesShown {
  /** How much of it is there, from 0 to 1. */
  share: number;
  light: Placed | null;
  tint: Rgb;
  lit: Vector3;
  plane: Vector3;
  pole: Vector3;
  /** Hours of our time from noon to noon, or 0 where no day passes. */
  dayHours: number;
  town: Vector3;
  /** Whether the town lies on this world and is not only one of the smaller pictures. */
  hasDay: boolean;
  belt: { inner: number; outer: number } | null;
  /** The orbit on which as much light arrives as on Earth. */
  likeEarth: number;
  /** The own orbit comes first. `at` is an angle, and `way` is 1 for those that go along with it. */
  orbits: readonly { radius: number; at: number; strength: number; way: number }[];
  balls: readonly Placed[];
  /** What the world looks like from far away. */
  ground: Rgb;
  twins: readonly { at: Vector3; radius: number; town: Vector3; share: number }[];
  giant: { at: Vector3; radius: number; way: number } | null;
}

const four = (at: Vector3, more: number, into: Vector4): Vector4 =>
  into.set(at.x, at.y, at.z, more);
const many = (count: number): Vector4[] => Array.from({ length: count }, () => new Vector4());

export class Causes {
  readonly mesh: Mesh<BufferGeometry, RawShaderMaterial>;
  private seconds = 0;

  /** `shared` are the uniforms that all programs of the scene read. */
  constructor(shared: Record<string, IUniform>, screen: BufferGeometry) {
    const material = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: GALAXY_VERTEX,
      fragmentShader: CAUSES_FRAGMENT,
      uniforms: {
        uNoise: shared.uNoise!,
        uEye: shared.uEye!,
        uFree: shared.uFree!,
        uFreeUp: shared.uFreeUp!,
        uRay: shared.uRay!,
        uPixelRatio: shared.uPixelRatio!,
        uClip: shared.uClip!,
        uMiddle: { value: new Vector4() },
        uLight: { value: new Vector4() },
        uTint: { value: new Vector3() },
        uLit: { value: new Vector3() },
        uPlane: { value: new Vector4() },
        uPole: { value: new Vector4() },
        uTown: { value: new Vector4() },
        uBelt: { value: new Vector4() },
        uOrbits: { value: many(MOST.orbits) },
        uBalls: { value: many(MOST.balls) },
        uTwins: { value: many(MOST.twins) },
        uTwinTowns: { value: many(MOST.twins) },
        uMoonWay: { value: new Vector4() },
        uGround: { value: new Vector3() },
        uGiant: { value: new Vector4() },
        uShown: { value: new Vector3() },
      },
      transparent: true,
      depthWrite: false,
      // The shader knows itself what hides what: its lines pass before and behind the same ball.
      depthTest: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: OneFactor,
    });
    this.mesh = new Mesh(screen, material);
    this.mesh.name = 'causes';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    // After the bodies and the world itself.
    this.mesh.renderOrder = 18;
  }

  advance(seconds: number): void {
    this.seconds += seconds;
  }

  /** `middle` and `radius` are those of the world in meters. `white` is light that shows as white. */
  show(shown: CausesShown | null, middle: Vector3, radius: number, white: number): void {
    this.mesh.visible = shown !== null && shown.share > 0.001;
    if (!shown || !this.mesh.visible) return;
    const { uniforms } = this.mesh.material;
    const at = (name: string): Vector4 => uniforms[name]!.value as Vector4;
    const nowhere = new Vector3();
    four(middle, radius, at('uMiddle'));
    four(shown.light?.[0] ?? nowhere, shown.light?.[1] ?? 0, at('uLight'));
    (uniforms.uTint!.value as Vector3).set(...shown.tint);
    (uniforms.uGround!.value as Vector3).set(...shown.ground);
    (uniforms.uLit!.value as Vector3).copy(shown.lit);
    four(shown.plane, shown.orbits[0]?.radius ?? 1, at('uPlane'));
    four(shown.pole, shown.dayHours, at('uPole'));
    four(shown.town, shown.hasDay ? 1 : 0, at('uTown'));
    const { belt, giant } = shown;
    at('uBelt').set(belt?.inner ?? 0, belt?.outer ?? 0, belt ? 1 : 0, shown.likeEarth);
    const fill = (name: string, all: readonly (readonly [Vector3, number])[]): void =>
      (uniforms[name]!.value as Vector4[]).forEach((one, i) => {
        const wanted = all[i];
        if (wanted) four(...wanted, one);
        else one.set(0, 0, 0, 0);
      });
    (uniforms.uOrbits!.value as Vector4[]).forEach((one, i) => {
      const orbit = shown.orbits[i];
      if (orbit) one.set(orbit.radius, orbit.at, orbit.strength, orbit.way);
      else one.set(0, 0, 0, 0);
    });
    fill('uBalls', shown.balls);
    fill(
      'uTwins',
      shown.twins.map(({ at, radius }) => [at, radius]),
    );
    fill(
      'uTwinTowns',
      shown.twins.map(({ town, share }) => [town, share]),
    );
    four(giant?.at ?? nowhere, giant?.way ?? 0, at('uMoonWay'));
    four(giant?.at ?? nowhere, giant?.radius ?? 0, at('uGiant'));
    (uniforms.uShown!.value as Vector3).set(shown.share, white, this.seconds);
  }
}
