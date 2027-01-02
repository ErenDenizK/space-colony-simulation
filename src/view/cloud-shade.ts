/**
 * Keeps a map of the shade that clouds throw. Everything that the star lights would otherwise work out
 * the clouds above itself, for each pixel and in each picture, and they hardly change.
 */

import {
  HalfFloatType,
  LinearFilter,
  RGBAFormat,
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
const JUMP = { cover: 0.004, meters: 25, left: 0.2, band: 0.04, share: 0.25 };

/** What the map was drawn for. */
interface Weather {
  clouds: Texture | null;
  layer: Vector4;
  /** How far the clouds have gone around the planet, in radians, and how many meters one is. */
  turn: number;
  radius: number;
  fair: number;
  /** Share of the small clouds that is left for an eye as high as this one. */
  fairLeft: number;
  veil: number;
  /** How far the gaps in the clouds have opened. */
  gaps: number;
  /** Share of the second moment on the map of the weather. */
  share: number;
  /** How much of a band of rain there is, and how far that has moved, in meters. */
  band: number;
  moved: number;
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
  /** The weather of the last picture. */
  private last: Weather | null = null;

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
    const fair = shared.uFair!.value as Vector4;
    const veil = shared.uVeil!.value as Vector4;
    const weather = shared.uShadeLeft!.value as Vector4;
    const { x: turned, z: band } = shared.uShower!.value as Vector4;
    const now: Weather = {
      clouds: shared.uCloudMap!.value as Texture | null,
      layer: layer.clone(),
      turn: weather.z,
      radius: shared.uRadius!.value as number,
      fair: fair.x,
      fairLeft: fair.y,
      veil: veil.x,
      gaps: (shared.uGaps!.value as Vector3).x,
      share: weather.w % 2,
      band,
      moved: band > 0 ? (turned / Math.abs(veil.z)) * (shared.uRadius!.value as number) : 0,
    };
    const { target, strips, last } = this;
    const moved = last ? carriedOn(last, now) : 0;
    this.last = now;
    let left = clamp(Math.ceil((moved / ROUND) * STRIPS), 1, STRIPS);
    const width = target.height / STRIPS;
    target.scissorTest = true;
    if (strips.some((strip) => !strip || hasJumped(strip, now))) {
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

/** Meters that the clouds have moved between two pictures. */
const carriedOn = (before: Weather, now: Weather): number =>
  Math.max(
    Math.abs(Math.sin((now.turn - before.turn) / 2)) * 2 * now.radius,
    now.band > 0 && before.band > 0 ? Math.abs(now.moved - before.moved) : 0,
  );

function hasJumped(before: Weather, now: Weather): boolean {
  return (
    before.clouds !== now.clouds ||
    before.veil !== now.veil ||
    Math.abs(before.gaps - now.gaps) > JUMP.cover ||
    Math.abs(before.layer.x - now.layer.x) > JUMP.cover ||
    Math.abs(before.fair - now.fair) > JUMP.cover ||
    Math.abs(before.fairLeft - now.fairLeft) > JUMP.left ||
    Math.abs(before.share - now.share) > JUMP.share ||
    Math.abs(before.band - now.band) > JUMP.band ||
    carriedOn(before, now) > JUMP.meters
  );
}

function isSame(before: Weather, now: Weather): boolean {
  return (
    before.layer.x === now.layer.x &&
    before.fair === now.fair &&
    before.fairLeft === now.fairLeft &&
    before.gaps === now.gaps &&
    before.share === now.share &&
    before.band === now.band &&
    carriedOn(before, now) === 0
  );
}
