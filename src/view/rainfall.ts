/**
 * Draws rain: the map of what stands in its way, drops before the eye, splashes, and what runs off
 * the roofs. See `rain.ts` for the numbers and `shaders/rain.ts` for the shaders. A trial.
 */

import {
  BufferAttribute,
  CustomBlending,
  DepthTexture,
  GLSL3,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  NearestFilter,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  RawShaderMaterial,
  RedFormat,
  Scene,
  UnsignedByteType,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type IUniform,
  type PerspectiveCamera,
  type WebGLRenderer,
} from 'three';
import { covered, dropsAbove, fallSpeed, hitsAbove, type Shower } from './rain.ts';
import {
  DRIP_VERTEX,
  DROP_VERTEX,
  SPLASH_FRAGMENT,
  SPLASH_VERTEX,
  STREAK_FRAGMENT,
} from './shaders/rain.ts';
import type { Town } from './town.ts';

/** Texels along each side of the map, and half its width in meters. */
const MAP = 2048;
const HALF = 34;
/** The map lies around a place so far before the eye, in meters. */
const AHEAD = 20;
/** Seconds of one exposure: half of a picture at 25 pictures a second, as film cameras do. */
const EXPOSURE = 1 / 50;
/**
 * Boxes of drops: from where to where, in meters, and the thinnest drops in them against the largest
 * that hold together. Thinner ones, and all that are farther away, are only seen as a veil.
 */
const BOXES = [
  { from: 0.35, to: 3, least: 0.2 },
  { from: 3, to: 9, least: 0.3 },
] as const;
/** Splashes reach so far, in meters. Seconds for which one lasts. */
const FIELD = 13;
const SPLASH_SECONDS = 0.07;
const SPLASH_LEAST = 0.2;
/** Places on the map from which water looks for the edge of a roof, and streaks that each has in the air. */
const SITES = 9000;
const FALLING = 8;
/** Roof that sheds its water into one valley between tiles, in square meters: 4 m long, 0.2 m wide. */
const VALLEY = 0.8;
/** A drop that lets go of an edge, against the largest that holds together while it falls. */
const DRIP = 0.75;
/** Rings are drawn for drops of at least this share of the largest. A cell holds so many beats. */
const RING_LEAST = 0.3;
const RING_BEATS = 4 / (0.3 * 0.3 * 0.55);

function quads(): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  const corners = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = 0;
  return geometry;
}

type Falling = Mesh<InstancedBufferGeometry, RawShaderMaterial>;

export class Rainfall {
  readonly scene = new Scene();
  /** What falls and lies now, or null for a dry day. */
  shower: Shower | null = null;
  private readonly shared: Record<string, IUniform>;
  private readonly boxes: readonly Falling[];
  private readonly splashes: Falling;
  private readonly drips: Falling;
  private map: WebGLRenderTarget | null = null;
  private readonly own: Record<string, IUniform>;

  constructor(shared: Record<string, IUniform>) {
    this.shared = shared;
    this.own = {
      uPicture: { value: new Vector2() },
      uDrops: { value: new Vector4() },
      uFall: { value: new Vector4() },
      uDropLight: { value: new Vector3() },
      uShelterBack: { value: new Matrix4() },
      uFieldScale: { value: 0 },
      uDrip: { value: new Vector4() },
    };
    const falling = (
      vertexShader: string,
      fragmentShader: string,
      more: Record<string, IUniform> = {},
    ): Falling => {
      const mesh = new Mesh(
        quads(),
        new RawShaderMaterial({
          glslVersion: GLSL3,
          vertexShader,
          fragmentShader,
          uniforms: { ...shared, ...this.own, ...more },
          transparent: true,
          depthTest: false,
          depthWrite: false,
          blending: CustomBlending,
          blendSrc: OneFactor,
          blendDst: OneMinusSrcAlphaFactor,
        }),
      );
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      return mesh;
    };
    this.boxes = BOXES.map((_, i) =>
      falling(DROP_VERTEX, STREAK_FRAGMENT, {
        uBox: { value: new Vector4() },
        uLeast: { value: 0 },
        uLayer: { value: i },
      }),
    );
    this.splashes = falling(SPLASH_VERTEX, SPLASH_FRAGMENT, {
      uField: { value: new Vector4() },
    });
    this.drips = falling(DRIP_VERTEX, STREAK_FRAGMENT, {
      uField: { value: new Vector4(0.5, 0.5, 0.46, 0) },
    });
  }

  get programs(): RawShaderMaterial[] {
    return this.scene.children.map((one) => (one as Falling).material);
  }

  /** Looks down on the town along the way of the rain, and lets all shaders know what is wet. */
  look(
    renderer: WebGLRenderer,
    town: Town,
    {
      eye,
      target,
      seconds,
      wind,
    }: { eye: Vector3; target: Vector3; seconds: number; wind: Vector2 },
  ): void {
    const { shared, shower } = this;
    const rain = shared.uRain!.value as Vector4;
    const toward = shared.uRainUp!.value as Vector4;
    if (!shower) {
      rain.set(0, 0, seconds, 0);
      toward.set(0, 1, 0, 0);
      return;
    }
    const { largestDiameter, meanDiameter } = shower;
    // Most of the water comes in drops of about 3.67 mean diameters (Marshall and Palmer).
    const fall = fallSpeed(3.67 * meanDiameter, shower);
    const way = new Vector3(wind.x * shower.wind, -fall, wind.y * shower.wind).normalize();
    rain.set(
      shower.water,
      shower.rate > 0
        ? Math.min(1, hitsAbove(RING_LEAST * largestDiameter, shower) / RING_BEATS)
        : 0,
      seconds,
      shower.rate > 0 ? Math.min(1, shower.rate / 20) : 0,
    );
    toward.set(-way.x, -way.y, -way.z, shower.water + (shower.rate > 0 ? 1000 : 0));

    if (!this.map) {
      const depthTexture = new DepthTexture(MAP, MAP, UnsignedIntType);
      depthTexture.minFilter = NearestFilter;
      depthTexture.magFilter = NearestFilter;
      this.map = new WebGLRenderTarget(MAP, MAP, {
        depthTexture,
        format: RedFormat,
        type: UnsignedByteType,
        minFilter: NearestFilter,
        magFilter: NearestFilter,
      });
      this.map.texture.name = 'shelter';
    }
    const ahead = target.clone().sub(eye).setY(0).normalize();
    const middle = eye.clone().addScaledVector(ahead, AHEAD).setY(0);
    const camera = new OrthographicCamera(-HALF, HALF, HALF, -HALF, 0, 160);
    camera.position.copy(middle).addScaledVector(way, -80);
    camera.up.set(0, 0, 1);
    camera.lookAt(middle);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    renderer.setRenderTarget(this.map);
    renderer.clear(true, true, false);
    town.drawShelter(camera);
    const matrix = shared.uShelterMatrix!.value as Matrix4;
    matrix
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(camera.projectionMatrix)
      .multiply(camera.matrixWorldInverse);
    (this.own.uShelterBack!.value as Matrix4).copy(matrix).invert();
    // A little toward the sky, so that nothing shelters itself.
    matrix.elements[14]! -= 0.12 / 160;
    shared.uShelter!.value = this.map.depthTexture;
  }

  /** Draws all that falls over a picture that is already in focus. */
  draw(
    renderer: WebGLRenderer,
    camera: PerspectiveCamera,
    { width, height }: { width: number; height: number },
    { light, gravity, wind }: { light: Vector3; gravity: number; wind: Vector2 },
  ): void {
    const { shower, own } = this;
    if (!shower) return;
    const { largestDiameter: largest, meanDiameter } = shower;
    (own.uPicture!.value as Vector2).set(width, height);
    (own.uFall!.value as Vector4).set(
      wind.x * shower.wind,
      wind.y * shower.wind,
      EXPOSURE,
      gravity,
    );
    (own.uDropLight!.value as Vector3).copy(light);
    const isFalling = shower.rate > 0;
    const tall = 2 * Math.tan((camera.fov * Math.PI) / 360);
    for (const [i, { from, to, least }] of BOXES.entries()) {
      const { geometry, material } = this.boxes[i]!;
      const thinnest = least * largest;
      // Drops lean, and a leaning drop may begin beside the picture.
      const box = [to * tall * camera.aspect + 0.6, to * tall + 0.6, to - from] as const;
      (material.uniforms.uBox!.value as Vector4).set(...box, from);
      material.uniforms.uLeast!.value = thinnest;
      geometry.instanceCount = isFalling
        ? Math.round(dropsAbove(thinnest, shower) * box[0] * box[1] * box[2])
        : 0;
    }
    const leastSplash = SPLASH_LEAST * largest;
    (own.uDrops!.value as Vector4).set(leastSplash, meanDiameter, largest, shower.largestSpeed);
    // The map faces the rain, which comes at a slant, so the same drops cross less of it.
    const { y: upright } = this.shared.uRainUp!.value as Vector4;
    this.splashes.geometry.instanceCount = isFalling
      ? Math.round((hitsAbove(leastSplash, shower) * SPLASH_SECONDS * (2 * FIELD) ** 2) / upright)
      : 0;
    const ahead = camera.getWorldDirection(new Vector3()).setY(0).normalize();
    const field = camera.position
      .clone()
      .addScaledVector(ahead, FIELD + 1.5)
      .setY(0)
      .applyMatrix4(this.shared.uShelterMatrix!.value as Matrix4);
    (this.splashes.material.uniforms.uField!.value as Vector4).set(
      field.x,
      field.y,
      (0.5 * FIELD) / HALF,
      SPLASH_SECONDS,
    );
    own.uFieldScale!.value = 0.5 / HALF;
    // Roofs shed what falls on them at once, and the rest drips for as long as they are wet.
    const drop = DRIP * largest;
    const volume = (Math.PI / 6) * drop ** 3;
    const between = isFalling
      ? volume / ((shower.rate / 3.6e6) * VALLEY)
      : 0.4 / covered(shower.water, 2);
    (own.uDrip!.value as Vector4).set(SITES, FALLING, between, drop);
    this.drips.geometry.instanceCount = shower.water > 0.05 ? SITES * FALLING : 0;
    renderer.render(this.scene, camera);
  }
}
