import { Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import { type PartBin, rod, softBox } from '../../objects/src/kit/shapes';
import { boxLoop, contactShade } from '../../objects/src/kit/soft-parts';
import { Nook } from '../hall-parts/nook';
import { plainAnchor, plainStay } from '../hall-parts/plain';
import { bent, laggedPipe } from '../power-kit/lagging';
import { plainPlate, thinTube, v } from '../power-kit/plain';
import { BALLS, CELLS, VENT } from './form';

/** Water and power come in on the left, and oxygen goes out behind to the balls. */
export function addPipes(parts: PartBin, footing: Footing): void {
  const end = CELLS.x - CELLS.length / 2;
  laggedPipe(
    parts,
    bent(
      [
        v(end + 0.05, 0.95, 3.1),
        v(end - 0.5, 0.9, 3.12),
        v(end - 1.1, 0.35, 3.3),
        v(end - 1.75, -0.1, 3.7),
      ],
      14,
    ),
    { radius: 0.15, pitch: 0.45 },
  );
  for (const [i, z] of [2.3, 2.52].entries())
    parts.add(
      'hard',
      thinTube(
        bent(
          [
            v(end + 0.04, 0.6, z),
            v(end - 0.25, 0.55, z),
            v(end - 0.6, 0.12, z + 0.05),
            v(end - 1.2, 0.05, z - 0.1 + i * 0.1),
            v(end - 1.75, footing === 'deck' ? 0.05 : -0.08, z - 0.3 + i * 0.14),
          ],
          12,
        ),
        0.055,
        7,
      ),
      i ? PALETTE.rubber : shade(PALETTE.rubber, 1.5),
    );
  // One line behind the crate, with a valve and a branch for each ball.
  const back = CELLS.z - CELLS.width / 2 - 0.22;
  const steel = (path: readonly Vector3[], radius: number): void => {
    parts.add('fittings', thinTube(path, radius, 8), PALETTE.steel);
  };
  steel([v(BALLS.xs[0] - 0.3, 0.62, back), v(BALLS.xs[2] + 0.3, 0.62, back)], 0.07);
  for (const x of BALLS.xs) {
    steel(
      bent(
        [
          v(x, 0.62, back),
          v(x, 0.62, back - 0.35),
          v(x, 0.62, back - 1.1),
          v(x, 0.66, BALLS.z + 0.35),
          v(x, 1.1, BALLS.z),
        ],
        8,
      ),
      0.06,
    );
    parts.add('hard', softBox([0.2, 0.2, 0.2], [x, 0.62, back - 0.18], 0.03), PALETTE.shellDark);
    parts.add(
      'hard',
      rod(v(x - 0.16, 0.86, back - 0.18), v(x + 0.16, 0.86, back - 0.18), 0.025, 7),
      PALETTE.accent,
    );
    parts.add(
      'fittings',
      rod(v(x, 0.7, back - 0.18), v(x, 0.86, back - 0.18), 0.02, 6),
      PALETTE.steel,
    );
  }
  addVent(parts, footing);
}

/** A thin mast for the other gas, which nobody here can breathe. */
function addVent(parts: PartBin, footing: Footing): void {
  const { x, z, height } = VENT;
  const foot = v(x, 0, z);
  plainPlate(parts, footing, foot, 0.3, 14);
  parts.add('hard', rod(foot, v(x, height * 0.55, z), 0.085, 12), PALETTE.shellDark);
  parts.add('hard', rod(v(x, height * 0.55, z), v(x, height, z), 0.055, 10), PALETTE.shellDark);
  parts.add('hard', rod(v(x, height * 0.53, z), v(x, height * 0.57, z), 0.12, 12), PALETTE.fitting);
  parts.add('hard', rod(v(x, height - 0.02, z), v(x, height + 0.28, z), 0.12, 12), PALETTE.fitting);
  parts.add('hard', rod(v(x, height + 0.34, z), v(x, height + 0.4, z), 0.2, 14), PALETTE.shell);
  parts.add('fittings', rod(v(x, height + 0.2, z), v(x, height + 0.38, z), 0.03, 6), PALETTE.steel);
  for (const angle of [-0.75, -2.35]) {
    const eye = plainAnchor(
      parts,
      footing,
      v(x + Math.sin(angle) * 1.25, 0, z + Math.cos(angle) * 2.3),
    );
    plainStay(parts, v(x, height * 0.86, z), eye, 0.018);
  }
  const end = CELLS.x - CELLS.length / 2;
  parts.add(
    'fittings',
    thinTube(
      bent(
        [
          v(end + 0.04, 2.3, 2.05),
          v(end - 0.3, 2.3, 2.0),
          v(x + 0.35, 2.42, z + 0.1),
          v(x, 2.7, z),
        ],
        10,
      ),
      0.05,
      8,
    ),
    PALETTE.steel,
  );
}

/** Full bottles stand ready at the right, for suits, rovers, and the clinic. */
export function addBottles(parts: PartBin, count: number): void {
  const rack = new Nook(parts, 'hard', [5.0, 0, 3.6], -0.06);
  rack.box([1.75, 0.08, 1.15], [0, 0.1, 0], PALETTE.fitting, 0.02);
  for (const x of [-0.7, 0.7]) rack.box([0.12, 0.08, 1.2], [x, 0.03, 0], PALETTE.woodDark);
  for (const x of [-0.86, 0.86])
    for (const z of [-0.53, 0.53]) rack.bar([x, 0.1, z], [x, 1.35, z], 0.035, PALETTE.shellDark, 7);
  for (const y of [0.55, 1.3]) {
    for (const z of [-0.53, 0.53])
      rack.bar([-0.86, y, z], [0.86, y, z], 0.028, PALETTE.shellDark, 7);
    for (const x of [-0.86, 0.86])
      rack.bar([x, y, -0.53], [x, y, 0.53], 0.028, PALETTE.shellDark, 7);
  }
  for (let i = 0; i < count; i += 1) {
    const [x, z] = [-0.63 + (i % 4) * 0.42, 0.3 - Math.floor(i / 4) * 0.5];
    const paint = i % 5 === 3 ? PALETTE.ballast : blend(PALETTE.linen, PALETTE.canvas, 0.4);
    rack.lathe(
      [
        [0.13, 0.14],
        [0.17, 0.2],
        [0.17, 1.22],
        [0.145, 1.36],
        [0.06, 1.45],
        [0.045, 1.55],
      ],
      [x, 0, z],
      paint,
      14,
    );
    rack.lathe(
      [
        [0.172, 1.08],
        [0.18, 1.09],
        [0.18, 1.15],
        [0.172, 1.16],
      ],
      [x, 0, z],
      PALETTE.shell,
      14,
    );
    rack.bar([x - 0.07, 1.57, z], [x + 0.07, 1.57, z], 0.024, PALETTE.accent, 6);
  }
  contactShade(parts, boxLoop(v(5.0, 0, 3.6), 1.7, 1.1, 0.05, -0.06), {
    reachMeters: 0.35,
    strength: 0.7,
    detail: 0.25,
    steps: 3,
  });
}
