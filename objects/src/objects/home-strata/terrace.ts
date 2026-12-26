import { blend, PALETTE, shade } from '../../kit/palette';
import { clamp01, lerp, type PartBin, smoothstep, softBox } from '../../kit/shapes';
import { pressed } from '../../kit/yard';
import type { Bank } from './bank';
import type { LandedForm } from './form';
import { from } from './furniture';

/** One step cut into an end of the heap, with a wall of hull sheets behind it. */
export interface Terrace {
  /** The end of the house it belongs to: -1 is the end from which people climb. */
  side: -1 | 1;
  /** Face of the wall, and the middle and half the length of the level place before it. */
  x: number;
  z: number;
  half: number;
  /** Share of the height of the heap, there where the wall stands, that was cut away. */
  share: number;
}

/** The wall stands as far out as a home may reach. What lies before it is only soil. */
const WALL_X = 6.72;

export const TERRACES: readonly Terrace[] = [
  { side: -1, x: -WALL_X, z: -1.5, half: 2, share: 0.6 },
  { side: 1, x: WALL_X, z: -1.7, half: 0.75, share: 0.32 },
];

/** Height of the level place. At both ends it rises, until it is the slope again. */
function levelAt(bank: Bank, { x, z: middle, half, share }: Terrace, z: number): number {
  const top = bank(x, middle);
  const cut = Math.min(2, top * share);
  return (
    top - cut + 0.62 * Math.max(0, Math.hypot(Math.max(0, Math.abs(z - middle) - half), 0.3) - 0.3)
  );
}

/** Boots have cut a way into the edge of the level place that people come to. */
function trodden({ side, z: middle }: Terrace, out: number, z: number): number {
  if (side > 0) return 0;
  const aside = Math.abs(z - middle - 0.9 + 0.3 * (out - 2));
  return 0.24 * smoothstep(0.6, 1.8, out) * (1 - smoothstep(0.3, 0.85, aside));
}

/** The heap with both of its ends cut to steps. Nothing changes behind the walls. */
export function terraced(bank: Bank): Bank {
  return (x, z) => {
    const high = bank(x, z);
    const terrace = TERRACES.find(({ side, x: wall }) => side * (x - wall) > 0);
    if (!terrace) return high;
    const out = Math.abs(x - terrace.x);
    return (
      Math.min(high, levelAt(bank, terrace, z) - 0.03 * out) -
      trodden(terrace, out, z) * clamp01(high / 0.5)
    );
  };
}

/**
 * Dry soil creeps down to its angle of rest and takes the shelter from the sky with it. One high
 * step at each end stops it, and at one of them people climb: a trodden way to the level place, and a
 * stair of crates up to the crest.
 */
export function addTerraces(parts: PartBin, form: LandedForm, heap: Bank): void {
  for (const terrace of TERRACES) addWall(parts, heap, terrace);
  const [climb] = TERRACES;
  addStair(parts, form, heap, climb!);
}

/** Solid crates against the wall, each one step higher. Where much weighs, the steps are lower. */
function addStair(parts: PartBin, form: LandedForm, heap: Bank, terrace: Terrace): void {
  const { side, x, z, half } = terrace;
  const low = levelAt(heap, terrace, z);
  const top = heap(x, z);
  const rise = { light: 0.46, usual: 0.36, heavy: 0.27 }[form.about.weight];
  const count = Math.max(2, Math.round((top - low) / rise) - 1);
  const run = Math.min(0.42, (half * 1.6) / count);
  for (let i = 0; i < count; i += 1) {
    const high = ((i + 1) / (count + 1)) * (top - low);
    const at = z + half * 0.55 - run * (i + 0.5);
    parts.add(
      'hard',
      softBox([0.44, high + 0.4, run - 0.015], [x + side * 0.27, low + high / 2 - 0.2, at], 0.022),
      shade(PALETTE.shell, 0.94 + 0.1 * (i % 2)),
    );
    parts.add(
      'hard',
      softBox([0.47, 0.05, run + 0.02], [x + side * 0.27, low + high, at], 0.016),
      PALETTE.shellInside,
    );
  }
}

/** Upright sheets between posts. Each is level at its top, and lower than the last toward the ends. */
function addWall(parts: PartBin, heap: Bank, terrace: Terrace): void {
  const { side, x, z } = terrace;
  const count = side < 0 ? 6 : 3;
  const wide = side < 0 ? 0.96 : 1.02;
  const cream = blend(PALETTE.canvas, PALETTE.shell, 0.3);
  const paints =
    side < 0
      ? [PALETTE.shell, cream, cream, PALETTE.shell, cream, PALETTE.shell]
      : [PALETTE.shell, cream, PALETTE.shell];
  const topAt = (i: number): number => {
    const at = z + (i - (count - 1) / 2) * wide;
    return Math.max(heap(x, at - wide * 0.4), heap(x, at + wide * 0.4)) + 0.09;
  };
  const right = from(0, 0, side < 0 ? 1 : -1);
  for (let i = 0; i < count; i += 1) {
    const at = z + (i - (count - 1) / 2) * wide;
    const top = topAt(i);
    const foot = levelAt(heap, terrace, at) - 0.4;
    const color = paints[i]!;
    // Where the soil has run out, there is nothing left to hold.
    if (top - foot < 0.75) continue;
    parts.add(
      'hard',
      softBox([0.08, top - foot, wide - 0.03], [x + side * 0.02, (top + foot) / 2, at], 0.022),
      color,
    );
    const seen = top - foot - 0.4;
    if (seen > 0.35)
      parts.add(
        'hard',
        pressed(
          from(x + side * 0.058, top - seen / 2 - 0.03, at),
          right,
          from(0, 1, 0),
          [wide - 0.24, seen * lerp(0.5, 0.66, i % 2)],
          0.024,
        ),
        shade(color, 0.86),
      );
    // A lid of the same sheet lies on it, so that a line of shade runs below its edge.
    parts.add(
      'hard',
      softBox([0.24, 0.06, wide], [x + side * 0.05, top, at], 0.018),
      PALETTE.shellInside,
    );
    if (i === 0) continue;
    const post = Math.max(top, topAt(i - 1)) + 0.12;
    const low = foot - 0.1;
    parts.add(
      'hard',
      softBox([0.12, post - low, 0.11], [x + side * 0.12, (post + low) / 2, at - wide / 2], 0.02),
      PALETTE.shellDark,
    );
  }
}
