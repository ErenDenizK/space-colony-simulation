/**
 * Draws the map of what has settled around the things of a town. See `shaders/settled.ts`.
 *
 * Both halves of the map come from the same list and the same formula. The half around the eye is
 * drawn again only when the eye has moved on by some meters.
 */

import {
  AddEquation,
  BufferAttribute,
  CustomBlending,
  GLSL3,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  MaxEquation,
  Mesh,
  OneFactor,
  OrthographicCamera,
  RawShaderMaterial,
  RGBAFormat,
  Scene,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type IUniform,
  type WebGLRenderer,
} from 'three';
import type { Settling } from './settling.ts';
import { SETTLING_FRAGMENT, SETTLING_VERTEX } from './shaders/settled.ts';
import type { Stretch } from './ways.ts';

/** Half the width of the fine map around the eye, and how far the eye goes before it follows. */
export const NEAR_HALF = 40;
export const NEAR_STEP = 4;
/** From this height above the ground on, the map of the whole town is fine enough. */
const NEAR_BELOW = 60;
/** Widest half of the map of the town, in meters. */
const TOWN_HALF = 520;

const FLAT = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

export class GroundMap {
  /** What the shaders read. The town that is shown puts them into the shared ones. */
  readonly uniforms: {
    uSettled: WebGLRenderTarget['texture'];
    uSettledTown: Vector4;
    uSettledNear: Vector4;
    uTread: Vector4;
  };
  private readonly renderer: WebGLRenderer;
  private readonly target: WebGLRenderTarget;
  private readonly scene = new Scene();
  private readonly laid: Mesh;
  private readonly doors: Mesh;
  private readonly ways: Mesh;
  private readonly tile = new Vector4();
  private readonly rain: IUniform<number> = { value: 0 };
  private townStale = true;
  private nearStale = true;
  private isEmpty = true;

  constructor(renderer: WebGLRenderer, shared: Record<string, IUniform>, size: number) {
    this.renderer = renderer;
    this.target = new WebGLRenderTarget(size * 2, size, {
      type: HalfFloatType,
      format: RGBAFormat,
      depthBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    });
    this.uniforms = {
      uSettled: this.target.texture,
      uSettledTown: new Vector4(0, 0, 1, 0),
      uSettledNear: new Vector4(0, 0, 1, 0),
      uTread: new Vector4(),
    };
    const uniforms = {
      uNoise: shared.uNoise!,
      uWind: shared.uWind!,
      uTile: { value: this.tile },
      uRain: this.rain,
    };
    const layer = (order: number, defines: Record<string, number>, joins: boolean): Mesh => {
      const shape = new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: SETTLING_VERTEX,
        fragmentShader: SETTLING_FRAGMENT,
        uniforms,
        defines: { ...defines, TILE: size },
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: CustomBlending,
        // Drifts add up. Where two ways meet, the ground is not pressed twice.
        blendEquation: joins ? MaxEquation : AddEquation,
        blendSrc: OneFactor,
        blendDst: OneFactor,
      });
      const mesh = new Mesh(rectangles([]), shape);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.scene.add(mesh);
      return mesh;
    };
    this.laid = layer(0, {}, false);
    this.doors = layer(1, { SWEPT: 1 }, true);
    this.ways = layer(2, { WAYS: 1 }, true);
  }

  /** Takes what stands in the town. `tread` holds what `treadOf` says of its ground. */
  set({ obstacles, doorsteps }: Settling, rain: number, tread: Vector4): void {
    this.isEmpty = obstacles.length + doorsteps.length === 0;
    this.rain.value = rain;
    this.uniforms.uTread.copy(tread);
    this.laid.geometry.dispose();
    this.laid.geometry = rectangles(
      obstacles.map((o) => [
        ...[o.x, o.z, Math.sin(o.heading), Math.cos(o.heading)],
        ...[o.halfWidth, o.halfDepth, o.height, o.chance],
        ...[o.grown, o.buried, o.isStone ? 1 : 0, o.banked],
      ]),
    );
    this.doors.geometry.dispose();
    this.doors.geometry = rectangles(
      doorsteps.map((d) => [
        ...[d.x, d.z, Math.sin(d.heading), Math.cos(d.heading)],
        ...[d.radius, d.radius, 1, Math.abs(d.x * 0.37 + d.z * 0.61) % 1],
        ...[d.used, 0, 0, 0],
      ]),
    );
    let half = 60;
    for (const { x, z, isStone } of obstacles)
      if (!isStone) half = Math.max(half, Math.abs(x) + 30, Math.abs(z) + 30);
    this.uniforms.uSettledTown.set(0, 0, Math.min(half, TOWN_HALF), this.isEmpty ? 0 : 1);
    this.forget();
  }

  /** Takes the ways on which people go. */
  setWays(stretches: readonly Stretch[]): void {
    this.ways.geometry.dispose();
    this.ways.geometry = rectangles(
      stretches.map(({ from, to, half, pressed }) => [
        ...[from[0], from[1], to[0], to[1]],
        ...[half, pressed, 0, 0.37],
        ...[0, 0, 0, 0],
      ]),
    );
    this.forget();
  }

  /** The next frame draws the map anew. */
  forget(): void {
    this.townStale = this.nearStale = true;
  }

  /**
   * Brings the map up to date for an eye that looks at a place, both in the town's own frame.
   * `ground` is the height of the ground below the eye.
   */
  prepare(eye: Vector3, target: Vector3, ground: number): void {
    const { uSettledNear: near } = this.uniforms;
    const isLow = !this.isEmpty && eye.y - ground < NEAR_BELOW;
    if (!isLow) near.w = 0;
    else {
      const [x, z] = nearMiddle(eye, target);
      if (near.w === 0 || near.x !== x || near.y !== z || near.z !== NEAR_HALF)
        this.nearStale = true;
      near.set(x, z, NEAR_HALF, 1);
    }
    if (this.townStale && !this.isEmpty) this.drawTile(this.uniforms.uSettledTown, 0);
    if (this.nearStale && isLow) this.drawTile(near, 1);
    this.townStale = false;
    if (isLow) this.nearStale = false;
  }

  private drawTile({ x, y, z }: Vector4, right: 0 | 1): void {
    const { renderer, target, tile } = this;
    tile.set(x, y, z, right);
    target.scissorTest = true;
    target.scissor.set((right * target.width) / 2, 0, target.width / 2, target.height);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    renderer.render(this.scene, FLAT);
  }
}

/** Middle of the fine map and the fine mesh: a little ahead of the eye, on an even grid. */
export function nearMiddle(eye: Vector3, target: Vector3): [x: number, z: number] {
  const ahead = new Vector3().subVectors(target, eye).setY(0);
  const far = Math.min(ahead.length(), NEAR_HALF * 0.5);
  if (far > 0) ahead.setLength(far);
  const on = (value: number): number => Math.round(value / NEAR_STEP) * NEAR_STEP;
  return [on(eye.x + ahead.x), on(eye.z + ahead.z)];
}

/** One rectangle for each row of twelve numbers. */
function rectangles(rows: readonly (readonly number[])[]): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  const corners = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]);
  geometry.setAttribute('corner', new BufferAttribute(corners, 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const count = Math.max(rows.length, 1);
  for (const [i, name] of ['spot', 'size', 'life'].entries()) {
    const values = new Float32Array(count * 4);
    rows.forEach((row, k) => values.set(row.slice(i * 4, i * 4 + 4), k * 4));
    geometry.setAttribute(name, new InstancedBufferAttribute(values, 4));
  }
  geometry.instanceCount = rows.length;
  return geometry;
}
