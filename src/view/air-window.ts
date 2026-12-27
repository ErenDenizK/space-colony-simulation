/**
 * Where in the picture the image of the air lies.
 *
 * Air is drawn with fewer pixels than the rest, for it is soft. The edge of a small planet is not:
 * its clouds and its blue rim are hardly wider than a pixel there. But around a small planet there is
 * only empty space. So once the planet and its air fit into it, the image of the air no longer covers
 * the whole picture. It keeps its size, lies around the planet, and has a pixel for each of the picture.
 */

import { clamp, smoothstep } from '../core/math.ts';

export interface AirWindow {
  /** Size of the image as a share of the picture. */
  scale: readonly [x: number, y: number];
  /** Its lower left corner, as a share of the picture. */
  offset: readonly [x: number, y: number];
  /** How much of the finer detail is shown, from 0 to 1. It comes in slowly, so that nothing pops. */
  finer: number;
}

export const WHOLE_PICTURE: AirWindow = { scale: [1, 1], offset: [0, 0], finer: 0 };

/** Pixels that stay free around the air, so that what is read beside the image is empty. */
const MARGIN = 3;
/** A ball at the side of the picture looks a little longer than one in the middle. */
const DRAWN_OUT = 1.1;

interface Size {
  width: number;
  height: number;
}

/**
 * Finds the window for a planet whose middle is seen at a place in the picture, from 0 to 1 and from
 * the lower left. `radius` is that of the planet with its air, in pixels of the picture.
 */
export function airWindow(
  middle: readonly [x: number, y: number],
  radius: number,
  picture: Size,
  image: Size,
): AirWindow {
  const room = Math.min(image.width, image.height);
  const needs = 2 * (radius * DRAWN_OUT + MARGIN);
  if (!(needs <= room) || image.width >= picture.width) return WHOLE_PICTURE;
  // Whole pixels, or each of them would be read from between two others.
  const corner = (at: number, whole: number, part: number): number =>
    clamp(Math.round(at * whole - part / 2), 0, whole - part) / whole;
  return {
    scale: [image.width / picture.width, image.height / picture.height],
    offset: [
      corner(middle[0], picture.width, image.width),
      corner(middle[1], picture.height, image.height),
    ],
    finer: 1 - smoothstep(0.5, 1, needs / room),
  };
}
