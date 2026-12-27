import { pointAt } from './crescent';
import { type PartBin, turned } from './geometry';
import { moundHeight } from './mound';
import type { Palette } from './palette';

/**
 * A breathing lantern: a stack of plates over a dark throat. It works for wind from any side, and
 * blown sand has to turn upward before it can get in.
 */
function addLantern(
  bin: PartBin,
  palette: Palette,
  angle: number,
  depth: number,
  radius: number,
  plates: number,
): void {
  const foot = pointAt(angle, depth, moundHeight(angle, depth) - 0.12);
  const { x, y, z } = foot;
  const base = 0.34;
  bin.add(
    'stone',
    turned(
      [
        [radius * 1.35, 0],
        [radius * 1.2, base, 0.03],
        [radius * 0.7, base + 0.02],
      ],
      24,
      1,
    ).translate(x, y, z),
    palette.stone,
  );
  const gap = 0.085;
  bin.add(
    'dark',
    turned(
      [
        [radius * 0.66, base],
        [radius * 0.66, base + gap * plates + 0.05],
      ],
      24,
    ).translate(x, y, z),
    palette.dark,
  );
  for (let index = 0; index < plates; index += 1) {
    const level = y + base + 0.05 + index * gap;
    const plate = turned(
      [
        [radius * 0.6, 0.018],
        [radius, -0.012, 0.004],
        [radius, 0.0, 0.004],
        [radius * 0.6, 0.032],
      ],
      22,
      1,
    ).translate(x, level, z);
    bin.add('enamel', plate, palette.enamel);
  }
  const cap = turned(
    [
      [radius * 0.6, -0.02],
      [radius * 1.04, -0.02, 0.006],
      [radius * 1.04, 0.03, 0.02],
      [radius * 0.5, 0.075, 0.12],
      [0, 0.08],
    ],
    22,
    1,
  ).translate(x, y + base + 0.05 + plates * gap, z);
  bin.add('enamel', cap, palette.enamel);
}

export function addRoofscape(bin: PartBin, palette: Palette): void {
  addLantern(bin, palette, -0.34, 1.5, 0.27, 4);
  addLantern(bin, palette, -0.24, 1.75, 0.18, 2);
}
