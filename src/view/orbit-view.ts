/**
 * How the eye in orbit looks at a planet, in numbers alone. The film begins with them (`descent.ts`),
 * the canvas is laid out by them (`view.ts`), and the still picture that stands there before anything
 * else has loaded is put in the same place by them (`app/arrival`). So nothing here may need three.js.
 */

/** Shares of the canvas that something else covers. */
export interface Margins {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The lens of an eye. The shift moves the picture to the left and down, in widths and heights of it. */
export interface Lens {
  /** From the bottom to the top, in degrees. */
  fieldOfView: number;
  shift: [across: number, down: number];
}

/** In orbit, the settlement stands a little to the left and high in the picture. */
export const IN_ORBIT = { aside: 0.11, lowered: 0.12 };

/** Field of view, in degrees. Tall screens see more. */
export function fieldOfViewFor(aspect: number): number {
  return aspect < 1 ? 36 + (52 - 36) * Math.min(1, (1 - aspect) / 0.5) : 36;
}

/** How far aside things may stand in a picture of these proportions. */
export function roomAside(aspect: number): number {
  return Math.min(1, Math.max(0.4, aspect / 1.6));
}

/**
 * The lens in orbit, as `descentPose` begins with it. Where a giant rises over the settlement, `rising` is
 * the field of view that both of them need, and null elsewhere.
 */
export function orbitLens(aspect: number, rising: number | null): Lens {
  const usual = fieldOfViewFor(aspect);
  if (rising !== null) return { fieldOfView: Math.max(rising, usual * 0.8), shift: [0, 0] };
  return {
    fieldOfView: usual,
    shift: [IN_ORBIT.aside * roomAside(aspect), IN_ORBIT.lowered],
  };
}

/** Proportions of the part of the canvas that nothing covers. */
export function freeAspect(aspect: number, { left, right, top, bottom }: Margins): number {
  return (aspect * (1 - left - right)) / (1 - top - bottom);
}

/** The lens for the whole canvas. Its free part keeps the full field of view, and the rest continues it. */
export function onCanvas({ fieldOfView, shift }: Lens, margins: Margins): Lens {
  const { left, right, top, bottom } = margins;
  const height = 1 - top - bottom;
  const half = Math.tan((fieldOfView * Math.PI) / 360) / height;
  return {
    fieldOfView: (Math.atan(half) * 360) / Math.PI,
    shift: [
      shift[0] * (1 - left - right) - (left - right) / 2,
      shift[1] * height + (bottom - top) / -2,
    ],
  };
}

/** Part of a view, as tangents from the middle of the lens: how far it reaches to each side. */
export interface Reach {
  left: number;
  right: number;
  up: number;
  down: number;
}

/** The lens whose picture shows exactly this part of the view. */
export function lensOver({ left, right, up, down }: Reach): Lens {
  return {
    fieldOfView: (Math.atan((up + down) / 2) * 360) / Math.PI,
    shift: [0.5 - left / (left + right), up / (up + down) - 0.5],
  };
}

/** Where a picture of part of the view belongs on a canvas that this lens draws, in its pixels. */
export function placeOf(
  { left, right, up, down }: Reach,
  { fieldOfView, shift }: Lens,
  width: number,
  height: number,
): { x: number; y: number; width: number; height: number } {
  const perTangent = height / 2 / Math.tan((fieldOfView * Math.PI) / 360);
  return {
    x: (0.5 - shift[0]) * width - left * perTangent,
    y: (0.5 + shift[1]) * height - up * perTangent,
    width: (left + right) * perTangent,
    height: (up + down) * perTangent,
  };
}
