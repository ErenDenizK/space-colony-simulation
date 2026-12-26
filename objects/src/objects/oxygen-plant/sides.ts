import { Vector3 } from 'three';
import { bent } from '../../../../buildings/power-kit/lagging';
import { thinTube } from '../../../../buildings/power-kit/plain';
import type { Footing } from '../../contract';
import { plainFoot } from '../../kit/hall/plain';
import { blend, PALETTE, shade } from '../../kit/palette';
import { lerp, type PartBin, rod } from '../../kit/shapes';
import { circleLoop, contactShade } from '../../kit/soft-parts';
import { dune, pressed, stepAt, turnedAlong } from '../../kit/yard';
import { cap, slab } from '../house/plain';
import { BALLS, CELLS, DOOR } from './form';
import { CAGE } from './pipes';

const at3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const [X, Y] = [at3(1, 0, 0), at3(0, 1, 0)];

/** Middle of the hatch in the left end, and how large it is. */
const HATCH = { x: CELLS.x - CELLS.length / 2, y: 1.58, z: 2.26, radius: 0.81 } as const;

/**
 * The plates in which water is split wear out, and the whole stack is drawn out along the crate. So its
 * left end is one round hatch, as large as the wall allows, held by clamps.
 */
function addHatch(parts: PartBin): void {
  const { x, y, z, radius: r } = HATCH;
  const middle = at3(x, y, z);
  const out = X.clone().negate();
  const sides = 26;
  parts.add(
    'hard',
    turnedAlong(
      middle,
      out,
      [
        [r + 0.1, -0.06],
        [r + 0.1, 0.05],
        [r + 0.07, 0.08],
        [r - 0.02, 0.08],
        [r - 0.03, 0.05],
        [r - 0.03, 0.12],
        [r - 0.08, 0.17],
        [r * 0.72, 0.22],
        [r * 0.38, 0.26],
        [r * 0.2, 0.265],
      ],
      sides,
    ),
    (_point, _normal, index) => {
      const step = stepAt(index, sides);
      return step < 5 ? PALETTE.shellDark : blend(PALETTE.canvas, PALETTE.shell, 0.12);
    },
  );
  const on = (angle: number, reach: number, far: number): Vector3 =>
    middle.clone().add(at3(-far, Math.sin(angle) * reach, Math.cos(angle) * reach));
  // Clamps hold it all around, and leave a gap where it hangs on its hinge.
  for (let i = 0; i < 9; i += 1) {
    const angle = Math.PI + ((i + 1.5) / 11) * Math.PI * 2;
    const [root, tip] = [on(angle, r + 0.07, 0.11), on(angle, r - 0.14, 0.2)];
    parts.add('hard', rod(root, tip, 0.036, 5), PALETTE.fitting);
    parts.add('fittings', cap(on(angle, r + 0.02, 0.15), out, 0.045, 0.06), PALETTE.steel);
  }
  for (const dy of [-0.3, 0.3]) {
    parts.add(
      'hard',
      slab([0.07, 0.13, 0.62], at3(x - 0.24, y + dy, z - 0.66), { hidden: ['front'] }),
      PALETTE.fitting,
    );
    parts.add(
      'hard',
      rod(at3(x - 0.17, y + dy - 0.1, 1.36), at3(x - 0.17, y + dy + 0.1, 1.36), 0.055, 10),
      PALETTE.fitting,
    );
  }
  // The clamps close it. Two hands need only a bar to pull, at the side that swings.
  const grip = (dy: number, far: number): Vector3 => middle.clone().add(at3(-far, dy, 0.44));
  parts.add('hard', rod(grip(-0.3, 0.36), grip(0.3, 0.36), 0.03, 8), PALETTE.accent);
  for (const dy of [-0.24, 0.24])
    parts.add('hard', rod(grip(dy, 0.15), grip(dy, 0.36), 0.022, 6), PALETTE.fitting);
  parts.add('fittings', rod(on(0, 0, 0.24), on(0, 0, 0.3), 0.09, 12), PALETTE.steel);
}

/** Half a ton comes out of that hatch, on two timbers that lead away from it. */
function addSlide(parts: PartBin, footing: Footing): void {
  const low = footing === 'deck' ? 0.05 : 0;
  for (const x of [-6.15, -6.85, -7.5])
    parts.add(
      'hard',
      slab([0.2, 0.14, 1.42 - 0.08 * Math.sin(x * 9)], [x, low, 2.22], { hidden: ['bottom'] }),
      PALETTE.woodDark,
    );
  for (const [i, z] of [1.74, 2.7].entries())
    parts.add(
      'hard',
      slab([1.72, 0.12, 0.14], [-6.82 - 0.06 * i, low + 0.13, z], {
        rotation: [0, 0.015 - 0.03 * i, 0],
        hidden: ['bottom'],
      }),
      shade(PALETTE.wood, 0.92),
    );
}

/** Bottles are filled from here: a tall vessel in which the pressure rests, and one hose. */
function addFilling(parts: PartBin, footing: Footing): void {
  const wall = DOOR.x + DOOR.width / 2;
  const foot = at3(wall + 0.66, 0, 1.92);
  const sides = 18;
  const cream = blend(PALETTE.linen, PALETTE.canvas, 0.5);
  parts.add(
    'hard',
    turnedAlong(
      foot,
      Y,
      [
        [0.3, 0.34],
        [0.44, 0.46],
        [0.46, 0.56],
        [0.46, 2.72],
        [0.46, 2.92],
        [0.44, 3.04],
        [0.34, 3.18],
        [0.14, 3.26],
        [0.09, 3.27],
        [0.09, 3.4],
      ],
      sides,
    ),
    (_point, _normal, index) => {
      const step = stepAt(index, sides);
      // The same green band as on the bottles that it fills.
      return step === 3 ? PALETTE.shell : step > 6 ? PALETTE.fitting : cream;
    },
  );
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2 + 0.5;
    const top = foot.clone().add(at3(Math.sin(angle) * 0.4, 0.62, Math.cos(angle) * 0.4));
    plainFoot(parts, footing, top.clone().setY(0), 0.4, 0.26);
    parts.add('hard', rod(top.clone().setY(0.3), top, 0.05, 7), PALETTE.shellDark);
  }
  for (const y of [1.1, 2.3]) {
    parts.add(
      'hard',
      slab([0.24, 0.12, 0.3], [wall + 0.1, y, foot.z], { hidden: ['left'] }),
      PALETTE.fitting,
    );
    parts.add(
      'canvas',
      turnedAlong(
        foot.clone().setY(y),
        Y,
        [
          [0.475, -0.045],
          [0.475, 0.045],
        ],
        sides,
      ),
      PALETTE.webbing,
    );
  }
  contactShade(parts, circleLoop(foot.clone(), 0.42, 12), {
    reachMeters: 0.4,
    strength: 0.6,
    detail: 0.5,
    steps: 2,
  });
  addHose(parts, foot);
}

/** One long bow over the ground to the corner of the cage, where its valve hangs ready. */
function addHose(parts: PartBin, foot: Vector3): void {
  const from = foot.clone().add(at3(0.12, 1.5, 0.44));
  const to = at3(CAGE.x - 0.86, 1.3, CAGE.z - 0.56);
  parts.add('hard', rod(from, from.clone().add(at3(0, 0, 0.14)), 0.055, 8), PALETTE.fitting);
  parts.add(
    'hard',
    thinTube(
      bent(
        [
          from.clone().add(at3(0, 0, 0.1)),
          from.clone().add(at3(0.02, -0.25, 0.3)),
          at3(from.x + 0.1, 0.28, lerp(from.z, to.z, 0.42)),
          at3(to.x - 0.2, 0.3, lerp(from.z, to.z, 0.8)),
          to.clone().add(at3(-0.04, -0.25, -0.06)),
          to,
        ],
        18,
      ),
      0.036,
      7,
    ),
    PALETTE.rubber,
  );
  parts.add(
    'hard',
    rod(to.clone().add(at3(0, -0.06, 0)), to.clone().add(at3(0, 0.14, 0)), 0.05, 8),
    PALETTE.accent,
  );
}

/** Middle of the cooler, how wide it is, and between which heights it unfolds. */
const COOLER = {
  x: -2.42,
  z: 0.62,
  width: 1.8,
  from: 2.5,
  to: 6.1,
  leaves: 6,
  deep: 0.21,
} as const;

/**
 * A third of the current that splits water becomes heat. A cooler that came folded like a paper fan
 * was drawn up on two poles and gives it to the sky, in the gap between two balls. Air is too thin
 * here to carry much away, so it is large, and it stands higher than all that would shade it.
 */
function addCooler(parts: PartBin, footing: Footing): void {
  const { x, z, width, from, to, leaves, deep } = COOLER;
  const wall = CELLS.z - CELLS.width / 2;
  const fold = (k: number): Vector3 =>
    at3(x, lerp(from, to, k / leaves), z + (k % 2 ? deep : -deep));
  const left = X.clone().negate();
  for (let k = 0; k < leaves; k += 1) {
    const [low, high] = [fold(k), fold(k + 1)];
    const up = high.clone().sub(low);
    const long = up.length();
    up.normalize();
    const middle = low.clone().lerp(high, 0.5);
    const tilt = Math.atan2(up.z, up.y);
    parts.add(
      'hard',
      slab([width, long, 0.036], middle, { rotation: [tilt, 0, 0] }),
      PALETTE.shellDark,
    );
    for (const right of [X, left]) {
      const out = right.clone().cross(up).normalize();
      parts.add(
        'hard',
        pressed(
          middle.clone().addScaledVector(out, 0.018),
          right,
          up,
          [width - 0.12, long - 0.1],
          0.03,
        ),
        shade(PALETTE.shellInside, 0.96),
      );
    }
  }
  for (let k = 0; k <= leaves; k += 1) {
    const at = fold(k);
    const half = width / 2 + (k % 2 ? 0.03 : 0.1);
    parts.add(
      'hard',
      rod(at.clone().setX(x - half), at.clone().setX(x + half), 0.034, 7),
      PALETTE.fitting,
    );
  }
  for (const side of [-1, 1]) {
    const px = x + side * (width / 2 + 0.1);
    const foot = at3(px, 0, z - deep);
    plainFoot(parts, footing, foot, 0.4, 0.26);
    parts.add('hard', rod(foot, foot.clone().setY(to + 0.14), 0.048, 9), PALETTE.shellDark);
    parts.add(
      'hard',
      rod(at3(px, 2.35, z - deep), at3(px, 2.35, wall + 0.02), 0.03, 6),
      PALETTE.shellDark,
    );
    // Warm water goes up on one side and comes back cooler on the other.
    parts.add(
      'hard',
      thinTube(
        bent(
          [
            at3(x + side * 0.42, 1.9, wall + 0.02),
            at3(x + side * 0.42, 1.9, wall - 0.22),
            at3(x + side * 0.42, 2.15, z - deep + 0.05),
            fold(0).setX(x + side * 0.42),
          ],
          7,
        ),
        0.055,
        8,
      ),
      side > 0 ? PALETTE.canvas : PALETTE.ballast,
    );
  }
}

export function addSides(parts: PartBin, footing: Footing): void {
  addHatch(parts);
  addSlide(parts, footing);
  addFilling(parts, footing);
  addCooler(parts, footing);
  // Wind that squeezes past the last two balls lets go of its sand behind them.
  dune(parts, footing, {
    at: at3(2.5, 0, BALLS.z - 0.75),
    reach: [2.6, 2.4, 1.9],
    height: 0.85,
    turnRadians: 0.2,
    seed: 6,
  });
}
