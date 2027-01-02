import type { Vector3 } from 'three';
import { PALETTE } from '../../kit/palette';
import { lerp, rod, rope, softBox } from '../../kit/shapes';
import { CRATE } from '../house/crate';
import { iceBlock, facing, SUNK_METERS, TINT, v3, vary } from './make';
import { DOORWAY, type Site } from './site';
import { type Masonry, wall } from './walls';

/** Before the hood of the crate, so that what hangs there clears it. */
export const CURTAIN_Z = 3.74;

const MIDDLE = (CRATE.left + CRATE.right) / 2;
/** The front edge of the deck, and where the last tread of its steps ends. */
const [DECK_EDGE, STEP_END] = [3.46, 3.79];
/** The first ones stand out of level ground a little. The last one shows only where it falls away. */
const STAIR = { tops: [0.075, 0.03, -0.14], width: 1.96 } as const;

/** Brick walls below the front and the open side of the deck. */
function addDeckWalls(site: Site): void {
  const [left, right] = [CRATE.left + 0.1, CRATE.right - 0.1];
  const line = DECK_EDGE - 0.19;
  const side = right - 0.14;
  for (const [from, to] of [
    [v3(right, 0, line), v3(left, 0, line)],
    [v3(side, 0, CRATE.front - 0.1), v3(side, 0, line - 0.15)],
  ] as const)
    wall(site, 'bricks', { from, to, thick: 0.28, height: () => 0.265 });
}

/**
 * The deck before the door came on two screw feet. Where people stayed, they walled it up from below
 * and laid steps on down the slope, as far as the land falls away.
 */
export function addPorchFoot(site: Site, kind: Masonry): void {
  const { parts, random } = site;
  // Over ice the cold has to pass below the house, so there the deck stays open.
  if (kind !== 'ice') addDeckWalls(site);
  const tread = (DOORWAY.far + 0.06 - STEP_END) / STAIR.tops.length;
  for (const [i, top] of STAIR.tops.entries()) {
    // Each lies a little under the one above it.
    const [from, to] = [STEP_END + i * tread - (i === 0 ? 0.3 : 0.1), STEP_END + (i + 1) * tread];
    const size = [STAIR.width - 0.24 * (i % 2), SUNK_METERS + top, to - from] as const;
    const at = v3(MIDDLE, (top - SUNK_METERS) / 2, (from + to) / 2);
    if (kind === 'ice') parts.add('ice', iceBlock(size, at, facing(v3(1, 0, 0)), random), TINT.ice);
    else
      parts.add(
        'earth',
        softBox([...size], at.toArray(), 0.025, [0, 0.02 * Math.sin(i * 4 + 1), 0]),
        vary(TINT.earthPale, random, 0.08),
      );
  }
}

/**
 * A beam over the way in, from a post on the low wall to the top of the tall one. The curtain that
 * closes the porch in a storm hangs from it, rolled up.
 */
export function addWay(
  { parts }: Site,
  kind: Masonry,
  { from, to }: { from: Vector3; to: Vector3 },
): void {
  const [half, z] = [0.12, from.z];
  const y = to.y + half;
  const [left, right] = [from.x - 0.2, to.x + 0.19];
  parts.add(
    'hard',
    softBox([right - left, half * 2, 0.18], [(left + right) / 2, y, z], 0.02),
    PALETTE.shell,
  );
  for (const side of [-1, 1])
    parts.add(
      'hard',
      softBox([right - left, 0.03, 0.24], [(left + right) / 2, y + side * half, z], 0),
      PALETTE.shellInside,
    );
  const low = to.y - 0.015;
  parts.add(
    'hard',
    softBox([0.17, low - from.y, 0.17], [from.x, (low + from.y) / 2, z], 0),
    PALETTE.shell,
  );
  parts.add('hard', softBox([0.32, 0.07, 0.3], [from.x, from.y + 0.02, z], 0), PALETTE.fitting);
  parts.add(
    'hard',
    rod(v3(from.x + 0.06, low - 0.5, z), v3(from.x + 0.44, low - 0.01, z), 0.04, 6),
    PALETTE.shellInside,
  );
  // It was rolled up by hand, so it is thicker at one end and hangs a little between its ties.
  const [start, end] = [from.x + 0.5, to.x - 0.3];
  const steps = 12;
  const path = Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps;
    return v3(lerp(start, end, u), low - 0.085 - 0.022 * Math.abs(Math.sin(u * Math.PI * 3)), z);
  });
  parts.add(
    'cloth',
    rope(path, (u) => 0.07 + 0.018 * u, 8),
    kind === 'ice' ? PALETTE.canvasSoil : PALETTE.linen,
  );
  for (const u of [0.02, 1 / 3, 2 / 3, 0.98]) {
    const x = lerp(start, end, u);
    parts.add('cloth', softBox([0.045, 0.2, 0.2], [x, low - 0.085, z], 0.05), PALETTE.webbing);
  }
}
