/**
 * The worn land on the graphics card: how steep it is, and which of it lies in the shade of far hills.
 *
 * Its shape never changes, but the star moves. So both stand in one image, which is drawn anew when
 * the star has turned by a little. See `worn-land.ts` and `shaders/worn-land.ts`.
 */

import {
  DataArrayTexture,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  Vector3,
  Vector4,
  WebGLArrayRenderTarget,
  type IUniform,
  type Texture,
} from 'three';
import { smoothstep } from '../core/math.ts';
import type { WornLand } from './worn-land.ts';

/** The star turns by this angle before a map is drawn anew, in radians. At 5 degrees, shade moves by a cell. */
const TURNS = 0.004;
/** From this angle on, all maps are drawn at once, or two of them would show two hours. */
const JUMPS = 0.03;
/**
 * Heights of the eye between which the worn land makes way for the planet as it looks from space, in
 * meters. Beyond the maps the globe has nothing like it, and their border would show.
 */
const SEEN = { to: 24_000, never: 34_000 };

/** How much of the worn land an eye at a height above the ground sees, from 0 to 1. */
export const wornShare = (height: number): number => 1 - smoothstep(SEEN.to, SEEN.never, height);

/** Whether the maps have to be drawn: none, the one that is oldest, or all. */
export function staleOf(
  drawn: readonly (Vector3 | null)[],
  star: Vector3,
): 'none' | 'all' | number {
  let worst = -1;
  let most = TURNS;
  for (const [i, before] of drawn.entries()) {
    const turned = before ? before.distanceTo(star) : Infinity;
    if (turned > JUMPS) return 'all';
    if (turned <= most) continue;
    most = turned;
    worst = i;
  }
  return worst < 0 ? 'none' : worst;
}

export class WornMap {
  /** For the program that draws the maps. */
  readonly own: Record<'uWornLand' | 'uWornReach' | 'uWornLayer', IUniform> = {
    uWornLand: { value: null as Texture | null },
    uWornReach: { value: new Vector4() },
    uWornLayer: { value: 0 },
  };
  private target: WebGLArrayRenderTarget | null = null;
  /** Where the star stood when each map was drawn. */
  private drawn: (Vector3 | null)[] = [];

  /** Takes the land of another world, or none. */
  setLand(worn: WornLand | null): void {
    (this.own.uWornLand.value as Texture | null)?.dispose();
    this.own.uWornLand.value = null;
    const reach = this.own.uWornReach.value as Vector4;
    reach.set(0, 0, 0, 0);
    const count = worn?.halves.length ?? 0;
    this.drawn = Array.from({ length: count }, () => null);
    const { target } = this;
    if (target && (!worn || target.width !== worn.cells || target.depth !== count)) {
      target.dispose();
      this.target = null;
    }
    if (!worn) return;
    const { cells, halves, values } = worn;
    reach.set(halves[0]!, halves[1] ?? 0, halves[2] ?? 0, count);
    const land = new DataArrayTexture(values, cells, cells, count);
    land.format = RGBAFormat;
    land.type = HalfFloatType;
    land.minFilter = LinearMipmapLinearFilter;
    land.magFilter = LinearFilter;
    land.generateMipmaps = true;
    land.unpackAlignment = 1;
    land.needsUpdate = true;
    this.own.uWornLand.value = land;
    this.target ??= new WebGLArrayRenderTarget(cells, cells, count, {
      type: HalfFloatType,
      format: RGBAFormat,
      depthBuffer: false,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: true,
      anisotropy: 8,
    });
    this.target.texture.name = 'worn land';
  }

  /** The graphics card has lost what was drawn. */
  forget(): void {
    this.drawn.fill(null);
  }

  /** Draws what the star has left behind, and tells the shaders how much an eye at this height sees of it. */
  update(
    shared: Record<string, IUniform>,
    height: number,
    draw: (target: WebGLArrayRenderTarget, layer: number) => void,
  ): void {
    const { target, drawn } = this;
    const half = shared.uWornHalf!.value as Vector4;
    const { x, y, z } = this.own.uWornReach.value as Vector4;
    const share = wornShare(height);
    half.set(x, y, z, share);
    if (!target) return;
    shared.uWorn!.value = target.texture;
    if (share <= 0) return;
    const star = shared.uStarDirection!.value as Vector3;
    const stale = staleOf(drawn, star);
    if (stale === 'none') return;
    for (const i of stale === 'all' ? drawn.keys() : [stale]) {
      this.own.uWornLayer.value = i;
      draw(target, i);
      drawn[i] = star.clone();
    }
  }
}
