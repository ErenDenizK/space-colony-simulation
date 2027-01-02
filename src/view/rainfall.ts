/**
 * Draws rain: the map of what stands in its way, drops before the eye, splashes, and what runs off
 * the roofs. See `rain.ts` for the numbers and `shaders/rain.ts` for the shaders.
 */

import {
  BufferAttribute,
  type BufferGeometry,
  CustomBlending,
  DepthTexture,
  GLSL3,
  HalfFloatType,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  NearestFilter,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  RawShaderMaterial,
  RedFormat,
  RGBAFormat,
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
import { tinyLike, type Use } from './first-draws.ts';
import { clamp } from '../core/math.ts';
import { dropsAbove, fallSpeed, hitsAbove, thinnestOf, type Shower } from './rain.ts';
import {
  DRIP_VERTEX,
  DROP_VERTEX,
  EAVES,
  EAVES_FRAGMENT,
  SPLASH_FRAGMENT,
  SPLASH_VERTEX,
  STREAK_FRAGMENT,
} from './shaders/rain.ts';
import { SCREEN_VERTEX } from './shaders/passes.ts';
import { RIDE_CELLS } from './riding.ts';
import type { Town } from './town.ts';
import { WATER_ANSWERS } from './wet-switch.ts';

/** Texels along each side of the map, and half its width in meters. */
const MAP = 2048;
const HALF = 34;
/**
 * The map lies around a place so far before the eye, in meters. It moves on in steps of this many, so
 * that most pictures find it as it is.
 */
const AHEAD = 20;
const STRIDE = 4;
/** What stands in a street may change without a word. So nobody keeps a map for more seconds than this. */
const KEPT_SECONDS = 8;
/** After so many seconds the drops begin again. Later, a card could not tell one moment from the next. */
const STARTS_OVER = 3600;
/** Seconds of one exposure: half of a picture at 25 pictures a second, as film cameras do. */
const EXPOSURE = 1 / 50;
/**
 * Boxes of drops: from where to where, in meters, and the thinnest drops in them against the largest
 * that hold together. Thinner ones, and all that are farther away, are only seen as a veil.
 */
const BOXES = [
  { from: 0.35, to: 3, least: 0.2 },
  { from: 3, to: 5.5, least: 0.3 },
  { from: 5.5, to: 9, least: 0.42 },
] as const;
/** Splashes reach so far, in meters. Seconds for which one lasts. */
const FIELD = 13;
const SPLASH_SECONDS = 0.1;
const SPLASH_LEAST = 0.3;
/**
 * The most drops in one box, and the most splashes, for a picture of 900,000 pixels. Smaller pictures get
 * fewer. Where it rains harder, the thinnest ones are left to the veil.
 */
const MOST = { drops: 70_000, splashes: 20_000, pixels: 900_000 };
/** For a map in which no raft rides on the waves. */
const AT_REST = new Float32Array(RIDE_CELLS * 4);
/** Streaks that the water of each site on a roof has in the air. */
const FALLING = 8;
/** Roof that sheds its water into one valley between tiles, in square meters: 4 m long, 0.2 m wide. */
const VALLEY = 0.8;
/** A drop that lets go of an edge, against the largest that holds together while it falls. */
const DRIP = 0.75;
/** Rings are drawn for drops of at least this share of the largest. A cell holds so many beats. */
const RING_LEAST = 0.3;
const RING_BEATS = 4 / (0.3 * 0.3 * 0.55);

/** Below so many millimeters an hour, nobody waits for the next drop from a roof. */
const LEAST_EAVES = 0.05;

function quads(): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  const corners = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = 0;
  return geometry;
}

type Falling = Mesh<InstancedBufferGeometry, RawShaderMaterial>;

/** Millimeters that run off a roof in an hour when its threads have joined to two thirds of the most (by eye). */
const SHEDS_WELL = 8;

/** What rain meets in one town: two futures of a colony have different roofs, and each its own weather. */
interface Sheltered {
  shower: Shower;
  /** What stands in the way of the rain, and where water runs off it. Null until the eye is near. */
  images: { map: WebGLRenderTarget; eaves: WebGLRenderTarget } | null;
  /** For what the images were drawn. */
  drawn: { middle: Vector3; way: Vector3; shape: number; seconds: number } | null;
  toMap: Matrix4;
  fromMap: Matrix4;
  /** Way that the rain takes. */
  way: Vector3;
}

export class Rainfall {
  readonly scene = new Scene();
  private readonly towns = new Map<Town, Sheltered>();
  /** The town whose rain the shaders know. */
  private held: Sheltered | null = null;
  private readonly shared: Record<string, IUniform>;
  private readonly boxes: readonly Falling[];
  private readonly splashes: Falling;
  private readonly drips: Falling;
  private readonly eaves: RawShaderMaterial;
  private readonly own: Record<string, IUniform>;
  /** How many maps have been drawn so far. */
  mapsDrawn = 0;

  constructor(shared: Record<string, IUniform>) {
    this.shared = shared;
    this.own = {
      uPicture: { value: new Vector2() },
      uDrops: { value: new Vector4() },
      uFall: { value: new Vector4() },
      uFalling: { value: 0 },
      uDropLight: { value: new Vector3() },
      uShelterBack: { value: new Matrix4() },
      uShelterMiddle: { value: new Vector3() },
      uDrip: { value: new Vector4() },
      uEaves: { value: null },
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
        uBox: { value: new Vector3() },
        uReach: { value: new Vector4() },
        uLeast: { value: 0 },
        uLayer: { value: i },
      }),
    );
    this.splashes = falling(SPLASH_VERTEX, SPLASH_FRAGMENT, {
      uField: { value: new Vector4() },
    });
    this.drips = falling(DRIP_VERTEX, STREAK_FRAGMENT);
    this.eaves = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: SCREEN_VERTEX,
      fragmentShader: EAVES_FRAGMENT,
      uniforms: {
        ...shared,
        ...this.own,
        uField: { value: new Vector4(0.5, 0.5, 0.46, 0) },
        uFieldScale: { value: 0.5 / HALF },
      },
      depthTest: false,
      depthWrite: false,
    });
  }

  /** What falls and lies in a town now, or null on a dry day. */
  showerOver(town: Town): Shower | null {
    return this.towns.get(town)?.shower ?? null;
  }

  /** Lets it rain on a town, or shows what rain has left there. With null, the town is dry. */
  setShower(town: Town, shower: Shower | null): void {
    const known = this.towns.get(town);
    if (shower && known) known.shower = shower;
    else if (shower)
      this.towns.set(town, {
        shower,
        images: null,
        drawn: null,
        toMap: new Matrix4(),
        fromMap: new Matrix4(),
        way: new Vector3(0, -1, 0),
      });
    else if (known) {
      this.release(known);
      this.towns.delete(town);
    }
  }

  /** Forgets the weather of the last world. */
  clear(): void {
    for (const one of this.towns.values()) this.release(one);
    this.towns.clear();
  }

  private release(one: Sheltered): void {
    one.images?.map.depthTexture?.dispose();
    one.images?.map.dispose();
    one.images?.eaves.dispose();
    one.images = null;
    one.drawn = null;
    if (this.held === one) this.held = null;
  }

  /**
   * How each of its programs is used: what falls draws into the `picture`, and the edges of the roofs into an
   * image like `eaves`, with the corners of a whole `screen`.
   */
  uses(picture: WebGLRenderTarget, eaves: WebGLRenderTarget, screen: BufferGeometry): Use[] {
    const falling = [...this.boxes, this.splashes, this.drips].map(({ geometry, material }) => ({
      ...{ material, corners: tinyLike(geometry), into: picture },
    }));
    return [...falling, { material: this.eaves, corners: screen, into: eaves }].map((use) => ({
      ...use,
      way: 'one',
      isLater: true,
    }));
  }

  /** All that a shower needs and a dry day does not, so that the page can have it made before. */
  get programs(): RawShaderMaterial[] {
    return [...this.scene.children.map((one) => (one as Falling).material), this.eaves];
  }

  /**
   * Looks down on a town along the way of the rain, if what it saw last does not serve any more.
   * `screen` draws a picture with one material.
   */
  look(
    renderer: WebGLRenderer,
    town: Town,
    {
      eye,
      target,
      seconds,
      wind,
    }: { eye: Vector3; target: Vector3; seconds: number; wind: Vector2 },
    screen: (material: RawShaderMaterial, into: WebGLRenderTarget) => void,
  ): void {
    const one = this.towns.get(town);
    if (!one) return;
    const { shower } = one;
    // Most of the water comes in drops of about 3.67 mean diameters (Marshall and Palmer).
    const fall = fallSpeed(3.67 * shower.meanDiameter, shower);
    const way = new Vector3(wind.x * shower.wind, -fall, wind.y * shower.wind).normalize();
    const ahead = target.clone().sub(eye).setY(0).normalize();
    const middle = eye.clone().addScaledVector(ahead, AHEAD).setY(0);
    middle.divideScalar(STRIDE).round().multiplyScalar(STRIDE);
    const { drawn } = one;
    const serves =
      drawn !== null &&
      drawn.middle.equals(middle) &&
      drawn.way.distanceTo(way) < 1e-3 &&
      drawn.shape === town.shape &&
      Math.abs(seconds - drawn.seconds) < KEPT_SECONDS;
    if (serves) return;
    one.images ??= imagesOf();
    one.drawn = { middle, way, shape: town.shape, seconds };
    one.way.copy(way);
    this.mapsDrawn += 1;
    const camera = new OrthographicCamera(-HALF, HALF, HALF, -HALF, 0, 160);
    camera.position.copy(middle).addScaledVector(way, -80);
    camera.up.set(0, 0, 1);
    camera.lookAt(middle);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    renderer.setRenderTarget(one.images.map);
    renderer.clear(true, true, false);
    // Rafts ride on the waves, and the map is kept for longer than a wave lasts. So it shows them at rest,
    // and whoever asks it takes the ride of a place back first.
    const riding = this.shared.uRide!.value as Float32Array;
    this.shared.uRide!.value = AT_REST;
    town.drawShelter(camera);
    this.shared.uRide!.value = riding;
    one.toMap
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(camera.projectionMatrix)
      .multiply(camera.matrixWorldInverse);
    // From the map, places are told as seen from its middle. Far from the town, they would be coarse.
    one.fromMap
      .copy(one.toMap)
      .invert()
      .premultiply(new Matrix4().makeTranslation(-middle.x, -middle.y, -middle.z));
    // A little toward the sky, so that nothing shelters itself.
    one.toMap.elements[14]! -= 0.12 / 160;
    this.hold(town);
    screen(this.eaves, one.images.eaves);
  }

  /** Lets all shaders know what is wet in a town. `stirred` is how strongly wind moves its puddles, from 0 to 1. */
  hold(town: Town, seconds = 0, stirred = 0.5): void {
    const { shared, own } = this;
    const one = this.towns.get(town) ?? null;
    this.held = one;
    const rain = shared.uRain!.value as Vector4;
    const toward = shared.uRainUp!.value as Vector4;
    const time = seconds % STARTS_OVER;
    const windy = Math.round(clamp(stirred, 0, 1) * 100);
    own.uFalling!.value = time;
    if (!one) {
      rain.set(0, windy, time, 0);
      toward.set(0, 1, 0, 0);
      return;
    }
    const { shower, way, images } = one;
    const { largestDiameter, water, rate, closes, haste } = shower;
    // Where waves run slower, a ring takes longer, so there are more of them at once.
    const rings =
      rate > 0 ? hitsAbove(RING_LEAST * largestDiameter, shower) / (RING_BEATS * haste) : 0;
    rain.set(
      water,
      windy + clamp(rings, 0, 0.99),
      time * haste,
      Math.round(100 * closes) + Math.min(0.99, rate / 20),
    );
    toward.set(-way.x, -way.y, -way.z, Math.min(water, 999) + 1000 * Math.round(63 * closes));
    if (WATER_ANSWERS) {
      // Only the direction of the first three counts, so their length has room for what runs off the roofs.
      // It goes by millimeters alone: against the peak of a shower, it would jump when the next one shows.
      const length = 2 - Math.exp(-shower.eaves / SHEDS_WELL);
      toward.set(length * toward.x, length * toward.y, length * toward.z, toward.w);
    }
    if (!images) return;
    shared.uShelter!.value = images.map.depthTexture;
    (shared.uShelterMatrix!.value as Matrix4).copy(one.toMap);
    (own.uShelterBack!.value as Matrix4).copy(one.fromMap);
    (own.uShelterMiddle!.value as Vector3).copy(one.drawn!.middle);
    own.uEaves!.value = images.eaves.texture;
  }

  /** Draws all that falls over a picture that is already in focus, in the town that is held. */
  draw(
    renderer: WebGLRenderer,
    camera: PerspectiveCamera,
    { width, height }: { width: number; height: number },
    { light, gravity, wind }: { light: Vector3; gravity: number; wind: Vector2 },
  ): void {
    const { held, own } = this;
    if (!held?.images) return;
    const { shower } = held;
    if (shower.rate <= 0 && shower.eaves < LEAST_EAVES) return;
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
    const toward = camera.getWorldDirection(new Vector3());
    const crowded = Math.min(1, Math.sqrt((width * height) / MOST.pixels));
    for (const [i, { from, to, least }] of BOXES.entries()) {
      const { geometry, material } = this.boxes[i]!;
      const half = (to - from) / 2;
      // The box holds what the picture shows of it, however the eye turns. Its size may not change with
      // every small change of the lens, or all drops would change their places.
      const side = stepped(2 * Math.hypot(0.5 * to * tall * camera.aspect, half) + 0.6);
      const upright = stepped(2 * Math.hypot(0.5 * to * tall, half) + 0.6);
      (material.uniforms.uBox!.value as Vector3).set(side, upright, side);
      const room = side * side * upright;
      const thinnest = thinnestOf(
        shower,
        least * largest,
        (one) => dropsAbove(one, shower) * room,
        MOST.drops * crowded,
      );
      const middle = camera.position.clone().addScaledVector(toward, from + half);
      (material.uniforms.uReach!.value as Vector4).set(middle.x, middle.y, middle.z, half);
      material.uniforms.uLeast!.value = thinnest;
      geometry.instanceCount = isFalling ? Math.round(dropsAbove(thinnest, shower) * room) : 0;
    }
    // The map faces the rain, which comes at a slant, so the same drops cross less of it.
    const landing = (SPLASH_SECONDS * (2 * FIELD) ** 2) / -held.way.y;
    const leastSplash = thinnestOf(
      shower,
      SPLASH_LEAST * largest,
      (one) => hitsAbove(one, shower) * landing,
      MOST.splashes * crowded,
    );
    (own.uDrops!.value as Vector4).set(leastSplash, meanDiameter, largest, shower.largestSpeed);
    this.splashes.geometry.instanceCount = isFalling
      ? Math.round(hitsAbove(leastSplash, shower) * landing)
      : 0;
    const field = camera.position
      .clone()
      // It thins out toward its border, and the largest splashes are those before one's feet.
      .addScaledVector(toward.setY(0).normalize(), 0.62 * FIELD)
      .setY(0)
      .applyMatrix4(held.toMap);
    (this.splashes.material.uniforms.uField!.value as Vector4).set(
      field.x,
      field.y,
      (0.5 * FIELD) / HALF,
      SPLASH_SECONDS,
    );
    const drop = DRIP * largest;
    const volume = (Math.PI / 6) * drop ** 3;
    const share = clamp(shower.eaves / shower.peak, 0, 1);
    (own.uDrip!.value as Vector4).set(
      FALLING,
      volume / ((shower.peak / 3.6e6) * VALLEY),
      drop,
      share,
    );
    this.drips.geometry.instanceCount =
      shower.eaves > LEAST_EAVES ? EAVES.wide * EAVES.high * FALLING : 0;
    renderer.render(this.scene, camera);
  }
}

/** A length that grows in steps of 15 percent. */
const stepped = (meters: number): number =>
  Math.pow(1.15, Math.ceil(Math.log(meters) / Math.log(1.15)));

function imagesOf(): NonNullable<Sheltered['images']> {
  const depthTexture = new DepthTexture(MAP, MAP, UnsignedIntType);
  depthTexture.minFilter = NearestFilter;
  depthTexture.magFilter = NearestFilter;
  const map = new WebGLRenderTarget(MAP, MAP, {
    depthTexture,
    format: RedFormat,
    type: UnsignedByteType,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
  });
  map.texture.name = 'shelter';
  const eaves = new WebGLRenderTarget(EAVES.wide, EAVES.high, {
    depthBuffer: false,
    format: RGBAFormat,
    type: HalfFloatType,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
  });
  eaves.texture.name = 'eaves';
  return { map, eaves };
}
