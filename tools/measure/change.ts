/** Times how long a visitor waits when one planet takes the place of another. */

import type { WebGLRenderer } from 'three';

/** All in milliseconds. */
export interface Change {
  /** Making the planet, before the card has anything to do. */
  world: number;
  /** The first picture of it, with all programs that it needs. */
  first: number;
  /** The slowest of the pictures that follow, and the middle one. */
  slowest: number;
  usual: number;
  /** Programs that the card holds afterward. */
  programs: number;
}

/** The page of `lab.html`. */
interface Lab {
  renderer: WebGLRenderer;
  load(request: unknown): unknown;
  prepare(shot: unknown): Promise<unknown>;
  shoot(shot: unknown): unknown;
  goOn?(seconds: number): void;
}

/** Runs in the page, so it can use nothing from this file. */
export async function timeChange([request, shot]: readonly [unknown, unknown]): Promise<Change> {
  const { lab } = window as never as { lab: Lab };
  /** Pictures after the first one. */
  const FOLLOWING = 24;
  const before = performance.now();
  lab.load(request);
  const world = performance.now() - before;
  const { renderer } = lab;
  const gl = renderer.getContext();
  const pixel = new Uint8Array(4);
  const timed = (draw: () => void): number => {
    const before = performance.now();
    draw();
    // Only reading a picture back makes sure that it is finished.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return performance.now() - before;
  };
  const first = timed(() => lab.shoot(shot));
  // Meshes that come late are not what this is about.
  await lab.prepare(shot);
  const following = Array.from({ length: FOLLOWING }, () =>
    timed(() => (lab.goOn ? lab.goOn(1 / 60) : lab.shoot(shot))),
  ).sort((a, b) => a - b);
  return {
    world,
    first,
    slowest: following.at(-1)!,
    usual: following[FOLLOWING / 2]!,
    programs: renderer.info.programs?.length ?? 0,
  };
}
