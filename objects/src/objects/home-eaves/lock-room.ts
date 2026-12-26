import type { Color } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, profileRing, rod, softBox, turned } from '../../kit/shapes';
import type { House } from './form';
import { at } from './things';

/** The small room between two doors, in which the air is changed. */
export interface LockRoom {
  x: number;
  half: number;
  low: number;
  high: number;
  front: number;
  back: number;
  skin: Color;
  /** Color of the inner door. */
  hatch: Color;
}

/**
 * What one sees when the outer door opens: a small lit room, clothes for outside on their hooks, and
 * a second door with the light of the house in its pane.
 */
export function addLockRoom({ parts, form }: House, room: LockRoom): void {
  const { x, half, low, high, front, back, skin, hatch } = room;
  const [l, r] = [x - half, x + half];
  const wall = (corners: [number, number, number][], color: Color): void => {
    const [a, b, c, d] = corners.map(([px, py, pz]) => at(px, py, pz));
    parts.add(
      'lock',
      gridSurface([
        [a!, b!],
        [d!, c!],
      ]),
      color,
    );
  };
  wall(
    [
      [l, low, back],
      [r, low, back],
      [r, high, back],
      [l, high, back],
    ],
    skin,
  );
  wall(
    [
      [l, low, front],
      [l, low, back],
      [l, high, back],
      [l, high, front],
    ],
    shade(skin, 0.94),
  );
  wall(
    [
      [r, low, back],
      [r, low, front],
      [r, high, front],
      [r, high, back],
    ],
    shade(skin, 0.94),
  );
  wall(
    [
      [l, high, back],
      [r, high, back],
      [r, high, front],
      [l, high, front],
    ],
    skin,
  );
  wall(
    [
      [l, low, front],
      [r, low, front],
      [r, low, back],
      [l, low, back],
    ],
    shade(PALETTE.wood, 0.7),
  );
  // The inner door, with a pane as bright as the room behind it.
  const size = { width: half * 0.98, height: (high - low) * 0.84, radius: 0.16, cornerSteps: 5 };
  const middle = low + 0.03 + size.height / 2;
  const lay = (px: number, py: number, pz: number) =>
    at(x - half * 0.2 + px, middle + py, back + pz);
  parts.add(
    'lock',
    profileRing(
      size,
      [
        [0.07, 0],
        [0.07, 0.05],
        [0, 0.05],
        [0, 0.02],
      ],
      lay,
      { orient: false },
    ),
    shade(hatch, 0.6),
  );
  parts.add(
    'lock',
    profileRing(
      size,
      [
        [0, 0.025],
        [-0.01, 0.03],
      ],
      lay,
      { capEnd: true, orient: false },
    ),
    hatch,
  );
  const pane = { width: 0.3, height: 0.42, radius: 0.15, cornerSteps: 5 };
  const up = (px: number, py: number, pz: number) => lay(px, py + size.height * 0.2, pz);
  parts.add(
    'lantern',
    profileRing(
      pane,
      [
        [0, 0.034],
        [-0.01, 0.036],
      ],
      up,
      { capEnd: true, orient: false },
    ),
    PALETTE.linen,
  );
  parts.add(
    'lock',
    profileRing(
      pane,
      [
        [0.035, 0.03],
        [0.035, 0.05],
        [0, 0.05],
        [0, 0.03],
      ],
      up,
      { orient: false },
    ),
    shade(hatch, 0.6),
  );
  // A coat with a hood on a rail, a scarf, and masks: outside nobody can breathe.
  const rail = low + Math.min(1.72, (high - low) * 0.84);
  const deep = front + (back - front) * 0.6;
  parts.add(
    'lock',
    rod(at(r - 0.12, rail, back + 0.1), at(r - 0.12, rail, front - 0.12), 0.014, 7),
    PALETTE.steel,
  );
  const { isBorn } = form.wishes;
  for (const [i, [dz, long, color]] of (
    [
      [-0.32, 0.98, isBorn ? PALETTE.wool : PALETTE.canvas],
      [0.02, 0.86, isBorn ? PALETTE.leafDark : blend(PALETTE.accent, PALETTE.clay, 0.3)],
      [0.3, 0.6, isBorn ? PALETTE.accent : PALETTE.ink],
    ] as const
  ).entries())
    parts.add(
      'lock',
      softBox(
        [0.2, long, 0.27],
        [r - 0.13, rail - 0.03 - long / 2, deep + dz],
        0.09,
        [0, 0, 0.02 * i],
        2,
      ),
      color,
    );
  // The door of those born here opens inward, against the wall on this side.
  if (isBorn) return;
  for (const [i, dz] of [-0.25, 0.1].entries()) {
    parts.add(
      'lock',
      turned(
        [
          [0.05, -0.05],
          [0.09, -0.01],
          [0.085, 0.06],
          [0.03, 0.1],
        ],
        [l + 0.12, rail - 0.05 * i, deep + dz],
        12,
      ),
      i ? PALETTE.steel : shade(PALETTE.canvas, 0.8),
    );
    parts.add(
      'lock',
      softBox([0.13, 0.16, 0.28], [l + 0.12, low + 0.08, deep + dz], 0.04),
      PALETTE.woodDark,
    );
  }
}
