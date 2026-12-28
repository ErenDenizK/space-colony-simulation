/**
 * Keeps a map of the shade that clouds throw. Everything that the star lights would otherwise work out
 * the clouds above itself, for each pixel and in each picture, and they hardly change.
 */

import {
  HalfFloatType,
  LinearFilter,
  RGBAFormat,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type IUniform,
  type Texture,
} from 'three';
import { clamp } from '../core/math.ts';

/** Texels along each side. Around the town, one is about 25 m wide. */
const SIDE = 1024;
/** While the weather changes slowly, each picture draws one of so many strips. */
const STRIPS = 8;
/**
 * All strips are new again before the clouds have drifted so far, in meters. A page that draws few
 * pictures in a second draws more strips in each, or the edge of a shade would jump over a street.
 */
const ROUND = 8;
/** From this change of the cover on, or if the clouds have drifted so far, all of it is drawn at once. */
const JUMP = { cover: 0.004, meters: 25, left: 0.2 };

/** What the map was drawn for. */
interface Weather {
  clouds: Texture | null;
  layer: Vector4;
  drift: Vector3;
  fair: number;
  /** Share of the small clouds that is left for an eye as high as this one. */
  fairLeft: number;
  veil: number;
}

export class CloudShade {
  readonly target = new WebGLRenderTarget(SIDE, SIDE, {
    type: HalfFloatType,
    format: RGBAFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
  });
  /** What each strip shows. */
  private readonly strips: (Weather | null)[] = Array.from({ length: STRIPS }, () => null);
  private next = 0;
  /** Where the clouds were in the last picture. */
  private last: Vector3 | null = null;

  constructor() {
    this.target.texture.name = 'cloud shade';
  }

  /** The graphics card has lost it, or the planet is another one. */
  forget(): void {
    this.strips.fill(null);
  }

  /** Draws what no longer fits the weather in the uniforms. */
  update(shared: Record<string, IUniform>, draw: (target: WebGLRenderTarget) => void): void {
    const layer = shared.uCloud!.value as Vector4;
    // Without clouds, nobody reads it.
    if (layer.x <= 0) return;
    const fair = shared.uFair!.value as Vector2;
    const now: Weather = {
      clouds: shared.uCloudMap!.value as Texture | null,
      layer: layer.clone(),
      drift: (shared.uDrift!.value as Vector3).clone(),
      fair: fair.x,
      fairLeft: fair.y,
      veil: (shared.uVeil!.value as Vector2).x,
    };
    const { target, strips, last } = this;
    const moved = now.fair > 0 && last ? now.drift.distanceTo(last) : 0;
    this.last = now.drift;
    let left = clamp(Math.ceil((moved / ROUND) * STRIPS), 1, STRIPS);
    const width = target.height / STRIPS;
    target.scissorTest = true;
    if (location.search.includes('skip=fixed') && strips.every(Boolean)) return;
    if (strips.some((strip) => !strip || hasJumped(strip, now))) {
      (window as unknown as { shaded: number }).shaded = ((window as unknown as { shaded?: number }).shaded ?? 0) + 1;
      target.scissor.set(0, 0, target.width, target.height);
      draw(target);
      strips.fill(now);
      return;
    }
    const first = this.next;
    for (let i = 0; i < STRIPS; i += 1) {
      const at = (first + i) % STRIPS;
      if (isSame(strips[at]!, now)) continue;
      target.scissor.set(0, at * width, target.width, width);
      draw(target);
      strips[at] = now;
      this.next = at + 1;
      left -= 1;
      if (left === 0) return;
    }
  }
}

function hasJumped(before: Weather, now: Weather): boolean {
  return (
    before.clouds !== now.clouds ||
    before.veil !== now.veil ||
    Math.abs(before.layer.x - now.layer.x) > JUMP.cover ||
    Math.abs(before.fair - now.fair) > JUMP.cover ||
    Math.abs(before.fairLeft - now.fairLeft) > JUMP.left ||
    (now.fair > 0 && before.drift.distanceTo(now.drift) > JUMP.meters)
  );
}

function isSame(before: Weather, now: Weather): boolean {
  return (
    before.layer.x === now.layer.x &&
    before.fair === now.fair &&
    before.fairLeft === now.fairLeft &&
    (now.fair <= 0 || before.drift.equals(now.drift))
  );
}
