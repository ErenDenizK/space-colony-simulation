import { Vector3 } from 'three';
import { bent } from '../../../../buildings/power-kit/lagging';
import { thinTube } from '../../../../buildings/power-kit/plain';
import type { Footing } from '../../contract';
import { plainFoot } from '../../kit/hall/plain';
import { radiator } from '../../kit/hard-parts';
import { blend, PALETTE, shade } from '../../kit/palette';
import { type PartBin, rod, rope } from '../../kit/shapes';
import { circleLoop, contactShade } from '../../kit/soft-parts';
import { dune, pressed, stepAt, steppedBox, troddenWay, turnedAlong } from '../../kit/yard';
import { cap, slab } from '../house/plain';
import { BALLS, CELLS, DOOR } from './form';

const at3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const [X, Y, Z] = [at3(1, 0, 0), at3(0, 1, 0), at3(0, 0, 1)];

/** Middle of the hatch in the left end, and how large it is. */
const HATCH = { x: CELLS.x - CELLS.length / 2, y: 1.58, z: 2.26, radius: 0.81 } as const;

/**
 * The plates in which water is split wear out, and the whole stack is drawn out along the crate. So its
 * left end is one round hatch, as large as the wall allows, on clamps and with a wheel in its middle.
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
  const wheel = Array.from({ length: 16 }, (_, i) => on((i / 16) * Math.PI * 2, 0.27, 0.38));
  parts.add('hard', rope(wheel, 0.024, 5, true), PALETTE.accent);
  for (let i = 0; i < 3; i += 1)
    parts.add(
      'hard',
      rod(on((i / 3) * Math.PI * 2, 0.27, 0.38), on(0, 0, 0.36), 0.015, 5),
      PALETTE.fitting,
    );
  parts.add('fittings', rod(on(0, 0, 0.24), on(0, 0, 0.42), 0.045, 9), PALETTE.steel);
}

/** Bottles are filled here: a pump that squeezes, and a tall vessel that takes its strokes. */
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
  addPump(parts, footing, wall, foot);
}

function addPump(parts: PartBin, footing: Footing, wall: number, foot: Vector3): void {
  const at = at3(wall + 0.55, 0, 3.12);
  const bed = steppedBox(
    at.clone().setY(footing === 'deck' ? 0 : -0.04),
    [0.8, 1.15, 0.08],
    [
      [0, 0],
      [0, 0.26],
      [-0.03, 0.29],
    ],
  );
  parts.add('hard', bed.geometry, PALETTE.fitting);
  const low = at.clone().add(at3(0, 0.55, -0.05));
  parts.add(
    'hard',
    turnedAlong(
      low,
      Z,
      [
        [0.16, -0.48],
        [0.25, -0.42],
        [0.25, 0.02],
        [0.2, 0.06],
        [0.2, 0.44],
        [0.12, 0.5],
      ],
      16,
    ),
    (_point, _normal, index) => (stepAt(index, 16) < 3 ? PALETTE.shell : PALETTE.shellDark),
  );
  // It runs hot, so its upright cylinder is all fins.
  for (let i = 0; i < 4; i += 1)
    parts.add(
      'hard',
      turnedAlong(
        low.clone().add(at3(0, 0.3 + i * 0.12, -0.2)),
        Y,
        [
          [0.2 - 0.008 * i, -0.017],
          [0.2 - 0.008 * i, 0.017],
        ],
        14,
      ),
      PALETTE.steel,
    );
  parts.add(
    'hard',
    rod(low.clone().add(at3(0, 0.2, -0.2)), low.clone().add(at3(0, 0.82, -0.2)), 0.12, 12),
    PALETTE.fitting,
  );
  const steel = (path: Vector3[]): void => {
    parts.add('fittings', thinTube(bent(path, 8), 0.035, 6), PALETTE.steel);
  };
  steel([
    low.clone().add(at3(0, 0.8, -0.2)),
    low.clone().add(at3(0, 1.0, -0.28)),
    low.clone().add(at3(0.02, 1.06, -0.55)),
    foot.clone().add(at3(0, 1.5, 0.44)),
  ]);
  // From the vessel along the wall, and in one long bow over to the bottles.
  const post = at3(wall + 0.12, 1.55, 3.78);
  steel([
    foot.clone().add(at3(0, 1.85, 0.44)),
    foot.clone().add(at3(-0.2, 1.9, 0.75)),
    at3(wall + 0.12, 1.92, 3.1),
    post.clone().add(at3(0, 0.3, 0)),
    post,
  ]);
  parts.add('hard', slab([0.16, 0.34, 0.3], post, { hidden: ['left'] }), PALETTE.shellDark);
  parts.add(
    'hard',
    rod(post.clone().add(at3(0.06, 0, 0)), post.clone().add(at3(0.18, 0, 0)), 0.07, 8),
    PALETTE.accent,
  );
  parts.add(
    'hard',
    thinTube(
      bent(
        [
          post.clone().add(at3(0.02, -0.16, 0.02)),
          post.clone().add(at3(0.1, -0.8, 0.05)),
          at3(wall + 0.75, 0.5, 3.95),
          at3(wall + 1.3, 1.1, 3.8),
          at3(4.36, 1.62, 3.85),
        ],
        12,
      ),
      0.03,
      6,
    ),
    PALETTE.rubber,
  );
}

/** Behind, where it is always shaded, the crate gives off what the current warmed. */
function addRear(parts: PartBin): void {
  const wall = CELLS.z - CELLS.width / 2;
  radiator(parts, {
    at: { position: [CELLS.x + 0.35, 1.72, wall], facing: [0, 0, -1] },
    width: 2.3,
    height: 1.25,
    depth: 0.17,
    pitch: 0.32,
  });
  const left = X.clone().negate();
  for (const [x, width] of [
    [CELLS.x - 1.85, 1.3],
    [CELLS.x + 2.2, 0.9],
  ] as const)
    parts.add(
      'hard',
      pressed(at3(x, 1.72, wall + 0.002), left, Y, [width, 1.2], 0.035),
      shade(PALETTE.shell, 1.07),
    );
}

export function addSides(parts: PartBin, footing: Footing): void {
  addHatch(parts);
  addFilling(parts, footing);
  addRear(parts);
  // Wind comes past the balls, and lets its sand fall between them and in the corner of the crate.
  dune(parts, footing, {
    at: at3(CELLS.x + 2.6, 0, CELLS.z - CELLS.width / 2 - 0.5),
    reach: [1.5, 2.6, 0.95],
    height: 0.34,
    seed: 3,
  });
  dune(parts, footing, {
    at: at3(BALLS.xs[2] - 0.5, 0, BALLS.z - 0.5),
    reach: [2.7, 2.2, 1.7],
    height: 0.3,
    turnRadians: 0.3,
    seed: 6,
  });
  troddenWay(
    parts,
    footing,
    [
      at3(DOOR.x + 0.3, 0, DOOR.front + 1.1),
      at3(2.6, 0, 5.0),
      at3(3.5, 0, 4.4),
      at3(4.05, 0, 3.3),
      at3(4.1, 0, 2.1),
      at3(3.9, 0, 0.9),
      at3(2.6, 0, 0.35),
      at3(0.6, 0, 0.2),
    ],
    0.62,
  );
}
