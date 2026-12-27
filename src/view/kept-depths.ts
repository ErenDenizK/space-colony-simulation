/**
 * Maps of shadows that keep what stands still.
 *
 * Nearly everything in a town stands still. Drawing all of it anew for the shadow of one walker
 * costs as much as the picture itself. So it is drawn once, into an image of its own. Whenever
 * something moves, a copy of that comes into the map, and only what moves is drawn over it. The
 * nearest depth wins in any order, so the map is the same as if everything had been drawn at once.
 */

import {
  Box2,
  Frustum,
  Matrix4,
  Vector2,
  Vector4,
  type Camera,
  type Scene,
  type Sphere,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';

/** Texels around a part that is drawn anew, so that no rounding leaves an old edge. */
const MARGIN = 3;
/** Up to so many parts are drawn one by one. */
const FEW = 2;

export interface DepthTools {
  renderer: WebGLRenderer;
  /** Everything that throws shadows. */
  shadows: Scene;
  depthTarget: (width: number, height: number) => WebGLRenderTarget;
}

/** Squares of one image, two in each row. The first two can keep what stands still. */
export class KeptDepths {
  /** What the shaders read. */
  readonly target: WebGLRenderTarget;
  /** For each square that keeps something, whether the map shows more than that. */
  readonly hasMore = [false, false];
  private kept: WebGLRenderTarget | null = null;
  private readonly tools: DepthTools;
  private readonly size: number;

  /** `size` is the width of a square in texels. */
  constructor(tools: DepthTools, size: number, rows: number, name: string) {
    this.tools = tools;
    this.size = size;
    this.target = tools.depthTarget(size * 2, size * rows);
    this.target.texture.name = name;
    // Shaders read every map, so each one has to exist before the first frame.
    tools.renderer.setRenderTarget(this.target);
    tools.renderer.clear(true, true, false);
  }

  private frame(target: WebGLRenderTarget, square: number, part: Vector4 | null): void {
    const { size } = this;
    const [x, y] = [(square & 1) * size, (square >> 1) * size];
    target.viewport.set(x, y, size, size);
    target.scissor.copy(target.viewport);
    if (part) target.scissor.set(x + part.x, y + part.y, part.z, part.w);
    target.scissorTest = true;
    this.tools.renderer.setRenderTarget(target);
  }

  /**
   * Draws the scene of shadows into a square. In the map itself, or into what is `kept` of it.
   * `part` limits it to some texels of the square: x, y, width, and height. Without `clear`, it
   * comes on top of what is there.
   */
  draw(
    square: number,
    camera: Camera,
    {
      kept = false,
      clear = true,
      part = null,
    }: { kept?: boolean; clear?: boolean; part?: Vector4 | null } = {},
  ): void {
    const { renderer, shadows, depthTarget } = this.tools;
    if (kept && !this.kept) {
      this.kept = depthTarget(this.size * 2, this.size);
      this.kept.texture.name = this.target.texture.name;
    }
    this.frame(kept ? this.kept! : this.target, square, part);
    if (clear) renderer.clear(true, true, false);
    renderer.render(shadows, camera);
  }

  /**
   * Brings what is kept of some squares into the map. All of them come in one copy, because a card
   * that draws in tiles reads and writes the whole image each time it turns to it.
   */
  restore(squares: readonly number[]): void {
    if (squares.length === 0) return;
    const { size, target, kept } = this;
    const [first, end] = [Math.min(...squares), Math.max(...squares) + 1];
    // A copy obeys the borders of the last drawing.
    target.viewport.set(first * size, 0, (end - first) * size, size);
    target.scissor.copy(target.viewport);
    target.scissorTest = true;
    this.tools.renderer.setRenderTarget(target);
    const from = new Vector2(first * size, 0);
    this.tools.renderer.copyTextureToTexture(
      kept!.depthTexture!,
      target.depthTexture!,
      new Box2(from, new Vector2(end * size, size)),
      from,
    );
  }
}

/** The part of space that a camera sees, or that lands on some texels of its map. */
export function beamOf(camera: Camera, part: Vector4 | null = null, size = 1): Frustum {
  const matrix = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  if (part) {
    const scale = [size / part.z, size / part.w] as const;
    const middle = [part.x + part.z / 2, part.y + part.w / 2] as const;
    const crop = new Matrix4().makeScale(scale[0], scale[1], 1);
    crop.elements[12] = -((middle[0] / size) * 2 - 1) * scale[0];
    crop.elements[13] = -((middle[1] / size) * 2 - 1) * scale[1];
    matrix.premultiply(crop);
  }
  return new Frustum().setFromProjectionMatrix(matrix);
}

/**
 * The parts of a square map that some balls can touch, in texels: x, y, width, and height. Each part
 * costs a drawing, so more than a few balls share one. `half` is half the width that the map covers,
 * seen from an even distance, in meters.
 */
export function partsOf(
  balls: readonly Sphere[],
  camera: Camera,
  half: number,
  size: number,
): Vector4[] {
  const texel = (meters: number): number => (meters / half / 2 + 0.5) * size;
  const parts: Vector4[] = [];
  for (const { center, radius } of balls) {
    const { x, y } = center.clone().applyMatrix4(camera.matrixWorldInverse);
    const [left, bottom] = [x, y].map((at) =>
      Math.max(0, Math.floor(texel(at - radius)) - MARGIN),
    ) as [number, number];
    const [right, top] = [x, y].map((at) =>
      Math.min(size, Math.ceil(texel(at + radius)) + MARGIN),
    ) as [number, number];
    if (left < right && bottom < top)
      parts.push(new Vector4(left, bottom, right - left, top - bottom));
  }
  if (parts.length <= FEW) return parts;
  const left = Math.min(...parts.map((part) => part.x));
  const bottom = Math.min(...parts.map((part) => part.y));
  const right = Math.max(...parts.map((part) => part.x + part.z));
  const top = Math.max(...parts.map((part) => part.y + part.w));
  return [new Vector4(left, bottom, right - left, top - bottom)];
}
