import { Vector3 } from 'three';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import { type PartBin, rod, softBox } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { Nook } from '../../kit/hall/nook';
import { plainAnchor, plainStay } from '../../kit/hall/plain';
import { bent, laggedPipe } from '../../../../buildings/power-kit/lagging';
import { plainPlate, thinTube, v } from '../../../../buildings/power-kit/plain';
import { cableBox } from '../../kit/yard';
import { BALLS, CELLS, VENT } from './form';
import { block, pile } from './sunk';

/** Water and power come in on the left, and oxygen goes out behind to the balls. */
export function addPipes(parts: PartBin, footing: Footing): void {
  const end = CELLS.x - CELLS.length / 2;
  laggedPipe(
    parts,
    bent(
      [
        v(end + 0.05, 0.84, 3.2),
        v(end - 0.5, 0.79, 3.22),
        v(end - 1.1, 0.35, 3.3),
        v(end - 1.75, -0.1, 3.7),
      ],
      14,
    ),
    { radius: 0.15, pitch: 0.45 },
  );
  // Below the hatch and around to the back, where nobody draws anything over them.
  const box = v(end - 0.72, 0, 0.62);
  for (const [i, z] of [1.52, 1.72].entries())
    parts.add(
      'hard',
      thinTube(
        bent(
          [
            v(end + 0.04, 0.46, z),
            v(end - 0.2, 0.43, z),
            v(end - 0.42, 0.14, z - 0.12),
            v(end - 0.64 + i * 0.02, 0.07, z - 0.42),
            v(box.x + 0.09 - i * 0.18, 0.09, box.z + 0.1),
          ],
          10,
        ),
        0.055,
        7,
      ),
      i ? PALETTE.rubber : shade(PALETTE.rubber, 1.5),
    );
  cableBox(parts, footing, box, [0.62, 0.42]);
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
  pile(parts, footing, [x, z], 0.16);
  parts.add('hard', rod(foot, v(x, height * 0.55, z), 0.085, 12), PALETTE.shellDark);
  parts.add('hard', rod(v(x, height * 0.55, z), v(x, height, z), 0.055, 10), PALETTE.shellDark);
  parts.add('hard', rod(v(x, height * 0.53, z), v(x, height * 0.57, z), 0.12, 12), PALETTE.fitting);
  parts.add('hard', rod(v(x, height - 0.02, z), v(x, height + 0.28, z), 0.12, 12), PALETTE.fitting);
  parts.add('hard', rod(v(x, height + 0.34, z), v(x, height + 0.4, z), 0.2, 14), PALETTE.shell);
  parts.add('fittings', rod(v(x, height + 0.2, z), v(x, height + 0.38, z), 0.03, 6), PALETTE.steel);
  // The crate holds its foot, so two stays are enough, and both run backward.
  const wall = CELLS.z - CELLS.width / 2;
  for (const y of [0.95, 2.2])
    parts.add(
      'hard',
      softBox([0.26, 0.1, wall - z + 0.12], [x, y, (wall + z) / 2 - 0.04], 0.02),
      PALETTE.fitting,
    );
  for (const at of [v(x - 1.65, 0, -0.12), v(x + 1.5, 0, 0.2)])
    plainStay(parts, v(x, height * 0.86, z), plainAnchor(parts, footing, at), 0.018);
  parts.add(
    'fittings',
    thinTube(
      bent(
        [v(x + 0.75, 2.42, wall + 0.03), v(x + 0.72, 2.45, z), v(x + 0.35, 2.58, z), v(x, 2.86, z)],
        9,
      ),
      0.05,
      8,
    ),
    PALETTE.steel,
  );
}

/** Middle of the cage with the bottles, how high its slab stands, and how it is turned. */
export const CAGE = { x: 4.6, y: 0.14, z: 4.25, turn: -0.06 } as const;

/** The bar above the bottles from which they are filled, in the space of the cage. */
export const HEADER = { y: 1.9, z: -0.02 } as const;
export const placeInCage = (x: number, y: number, z: number): Vector3 =>
  v(x, y, z)
    .applyAxisAngle(v(0, 1, 0), CAGE.turn)
    .add(v(CAGE.x, CAGE.y, CAGE.z));

/** Full bottles stand ready at the right, for suits, rovers, and the clinic. */
export function addBottles(parts: PartBin, footing: Footing, count: number): void {
  const rack = new Nook(parts, 'hard', [CAGE.x, CAGE.y, CAGE.z], CAGE.turn);
  rack.box([1.75, 0.08, 1.15], [0, 0.1, 0], PALETTE.fitting, 0.02);
  block(parts, footing, [CAGE.x, CAGE.z], [1.98, 1.38], CAGE.y + 0.07, { turn: CAGE.turn });
  // A steel bar on two posts, one soft filler for each bottle in front, and one wheel for all.
  for (const x of [-0.86, 0.86]) {
    rack.bar([x, 0.1, HEADER.z], [x, HEADER.y, HEADER.z], 0.04, PALETTE.shellDark, 7);
  }
  rack.bar([-0.95, HEADER.y, HEADER.z], [0.95, HEADER.y, HEADER.z], 0.055, PALETTE.shell, 8);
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
    if (i < 4)
      rack.cord(
        [
          [x, HEADER.y, HEADER.z],
          [x, HEADER.y - 0.06, HEADER.z + 0.16],
          [x + 0.03, HEADER.y - 0.2, z + 0.02],
          [x, 1.54, z],
        ],
        0.022,
        PALETTE.rubber,
      );
  }
  contactShade(parts, boxLoop(v(CAGE.x, 0, CAGE.z), 1.96, 1.36, 0.05, CAGE.turn), {
    reachMeters: 0.35,
    strength: 0.7,
    detail: 0.25,
    steps: 3,
  });
}
