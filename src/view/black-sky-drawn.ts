/** Draws the sky of a world without air. See `black-sky.ts` for what it shows, and why. */

import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  GLSL3,
  Matrix4,
  Mesh,
  OneFactor,
  OneMinusDstAlphaFactor,
  Points,
  RawShaderMaterial,
  Vector3,
  ZeroFactor,
  type IUniform,
  type Object3D,
} from 'three';
import { clamp } from '../core/math.ts';
import { blackBodyColor } from '../core/planet/physics.ts';
import { RandomStream } from '../core/random.ts';
import type { Rgb } from './look.ts';
import { BLACK_SKY_FRAGMENT, BLACK_STAR_FRAGMENT } from './shaders/black-sky.ts';
import { STAR_VERTEX } from './shaders/object.ts';
import { GALAXY_VERTEX } from './shaders/passes.ts';

const COUNT = 20_000;
/** Share of the stars that belongs to the disc of the galaxy, and half its thickness as a sine. */
const IN_BAND = 0.5;
const BAND_HALF = 0.13;
/** Brightness of the faintest star, and how steeply their number falls as they get brighter. */
const FAINTEST = 0.014;
const FALLS = 0.78;

/** What the sky needs to know for one picture. Light is before the exposure. */
export interface BlackSkyShown {
  band: number;
  /** Radius of the disc as a tangent, its light on a surface that faces it, and how far its crown shows. And the pole of the orbits. */
  star: { radius: number; light: Rgb; crown: number; pole: Vector3 | null } | null;
}

/** Stars of all brightnesses and colors, and among them the band that the faintest of them make up. */
function starField(): BufferGeometry {
  const random = new RandomStream('stars in depth');
  const positions = new Float32Array(COUNT * 3);
  const tints = new Float32Array(COUNT * 4);
  // The same great circle as in \`createStars\` of \`stage.ts\`.
  const axis = new Vector3(0.6, 0.1, 0.79).normalize();
  for (let i = 0; i < COUNT; i += 1) {
    const y = random.chance(IN_BAND)
      ? clamp(random.normal(0, BAND_HALF), -1, 1)
      : random.between(-1, 1);
    const angle = random.between(0, Math.PI * 2);
    const flat = Math.sqrt(1 - y * y);
    const p = new Vector3(Math.cos(angle) * flat, y, Math.sin(angle) * flat).applyAxisAngle(
      axis,
      1.05,
    );
    positions.set([p.x, p.y, p.z], i * 3);
    const bright = Math.min(0.75, FAINTEST * Math.pow(1 - random.uniform(), -FALLS));
    // Most that one sees are white or blue, and some of the brightest are old and orange.
    const kelvin = random.chance(0.22) ? random.between(3300, 4800) : random.between(6200, 15_000);
    const color = blackBodyColor(kelvin);
    const most = Math.max(...color);
    const [r, g, b] = color.map((c) => bright * (0.35 + (0.65 * c) / most));
    tints.set([r!, g!, b!, 2.6 + 4.4 * Math.sqrt(bright)], i * 4);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('tint', new BufferAttribute(tints, 4));
  return geometry;
}

export class BlackSkyDrawn {
  private readonly sky: Mesh<BufferGeometry, RawShaderMaterial>;
  private readonly stars: Points<BufferGeometry, RawShaderMaterial>;

  /** @param shared What all programs of the stage know. */
  constructor(shared: Record<string, IUniform>) {
    const plain = { glslVersion: GLSL3, blending: CustomBlending, blendDst: OneFactor };
    const material = new RawShaderMaterial({
      ...plain,
      vertexShader: GALAXY_VERTEX,
      fragmentShader: BLACK_SKY_FRAGMENT,
      uniforms: {
        ...shared,
        uBand: { value: 0 },
        uCrown: { value: [0, 0, 0, 0] },
        uCrownColor: { value: [1, 1, 1] },
        uStarAxis: { value: new Vector3() },
      },
      blendSrc: OneMinusDstAlphaFactor,
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: OneFactor,
      transparent: true,
      depthWrite: false,
    });
    // A triangle that covers the screen.
    const screen = new BufferGeometry();
    screen.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
    );
    this.sky = new Mesh(screen, material);
    this.sky.renderOrder = 9;
    const points = new RawShaderMaterial({
      ...plain,
      vertexShader: STAR_VERTEX,
      fragmentShader: BLACK_STAR_FRAGMENT,
      uniforms: { ...shared, uRotation: { value: new Matrix4() }, uStars: { value: 1 } },
      blendSrc: OneFactor,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    this.stars = new Points(starField(), points);
    this.stars.renderOrder = 10;
    for (const one of this.meshes) one.frustumCulled = false;
  }

  get meshes(): Object3D[] {
    return [this.sky, this.stars];
  }

  appear(shows: boolean): void {
    for (const one of this.meshes) one.visible = shows;
  }

  show({ band, star }: BlackSkyShown): void {
    const { uBand, uCrown, uCrownColor, uStarAxis } = this.sky.material.uniforms;
    uBand!.value = band;
    const pole = uStarAxis!.value as Vector3;
    if (star?.pole) pole.copy(star.pole);
    else pole.set(0, 0, 0);
    if (!star) {
      uCrown!.value = [0, 0, 0, 0];
      return;
    }
    // A disc sends its light through the angle that it takes, so the smaller it is, the brighter it has to be.
    const disc = 1 / (Math.PI * star.radius * star.radius);
    const close = CROWN_SHARE * disc * star.crown;
    uCrown!.value = [star.radius, close, VEIL * Math.min(star.crown, 1), CROWN_SEEN];
    // Free electrons send the light of a star on as it is, and an eye hardly sees color in so faint a light.
    const gray = (star.light[0] + star.light[1] + star.light[2]) / 3;
    uCrownColor!.value = star.light.map((c) => 0.4 * c + 0.6 * gray);
  }

  /** Turns the stars with the sky, and sets how bright they are. */
  turn(rotation: Matrix4, bright: number): void {
    const { uRotation, uStars } = this.stars.material.uniforms;
    (uRotation!.value as Matrix4).copy(rotation);
    uStars!.value = bright;
  }
}

/** Light of a crown close to the disc, against that of the disc. Baumbach's law at its edge, from memory. */
const CROWN_SHARE = 4.04e-6;
/** Power by which its light is seen. Chosen: at 1, nothing is left of it three radii out. */
const CROWN_SEEN = 0.46;
/** What an eye spreads around a light that is too bright for it, against a surface that faces that light. */
const VEIL = 0.012;
