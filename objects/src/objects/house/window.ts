import { clampedWindow } from '../../kit/hard-parts';
import { blend, PALETTE } from '../../kit/palette';
import type { Opening } from './form';
import type { House } from './traits';

/** How far the room-side edge of the reveal lies behind the clamp ring. */
export const REVEAL_DEPTH = 0.56;

const inHouse = (opening: Opening) =>
  ({
    at: { position: opening.center, facing: [0, 0, opening.side] },
    groups: { lining: 'room' },
    width: opening.width,
    height: opening.height,
    radius: opening.radius,
    depth: REVEAL_DEPTH,
    // Pale plywood. Bare warm wood on this large, close face would tint the whole picture.
    liningPaint: blend(PALETTE.wood, PALETTE.linen, 0.5),
  }) as const;

export function addWindows({ parts, form }: House): void {
  if (form.window)
    clampedWindow(parts, {
      ...inHouse(form.window),
      innerReach: 0.235,
      stand: 0.002,
      mullions: [0.66],
      sill: true,
      detail: 0.35,
      isPlain: true,
      boltPitch: 0.3,
    });
  if (form.smallWindow)
    clampedWindow(parts, {
      ...inHouse(form.smallWindow),
      innerReach: 0.15,
      stand: 0.002,
      boltPitch: 0.34,
      detail: 0.28,
      isPlain: true,
    });
  // The small round opening bends the canvas more, so its flange has to reach farther and stand
  // higher. Inside, a narrow ring stays clear of the worktop and the shelves.
  clampedWindow(parts, {
    ...inHouse(form.porthole),
    innerReach: 0.15,
    reach: 0.213,
    stand: 0.048,
    boltPitch: 0.3,
    detail: 0.45,
    isPlain: true,
  });
}
