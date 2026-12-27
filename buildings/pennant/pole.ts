import type { Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import { button, type PartBin, rod, softBox, turned } from '../../objects/src/kit/shapes';
import { circleLoop, contactShade } from '../../objects/src/kit/soft-parts';
import { plainPlate, thinTube, v } from '../power-kit/plain';
import { CLOTH } from './streamer';

export const POLE = { height: 3.4, collar: 2.14, guyReach: 0.95 } as const;

/** The pole came in three lengths that slide into each other: [from, to, radius]. */
const LENGTHS = [
  [0.02, 1.36, 0.027],
  [1.3, 2.5, 0.0215],
  [2.44, POLE.height, 0.016],
] as const;

/** Two rings carry a batten that swings around the pole, and the cloth is sewn to the batten. */
const HEAD = POLE.height - 0.1;
export const HOIST = v(0, HEAD - CLOTH.hoist / 2, -0.062);

function addHead(parts: PartBin): void {
  parts.add(
    'hard',
    turned(
      [
        [0.016, -0.004],
        [0.024, 0],
        [0.024, 0.02],
        [0.014, 0.03],
      ],
      [0, POLE.height - 0.01, 0],
      10,
    ),
    PALETTE.fitting,
  );
  const reach = CLOTH.hoist / 2 + 0.02;
  parts.add(
    'fittings',
    rod(HOIST.clone().setY(HOIST.y - reach), HOIST.clone().setY(HOIST.y + reach), 0.007, 8),
    PALETTE.fitting,
  );
  for (const dy of [-reach + 0.012, reach - 0.012]) {
    const y = HOIST.y + dy;
    parts.add(
      'fittings',
      turned(
        [
          [0.018, -0.011],
          [0.026, -0.008],
          [0.026, 0.008],
          [0.018, 0.011],
        ],
        [0, y, 0],
        12,
      ),
      PALETTE.steel,
    );
    parts.add('fittings', softBox([0.012, 0.012, 0.05], [0, y, -0.042], 0), PALETTE.steel);
  }
}

/** A cord to let the cloth down by, made fast where a hand reaches it. */
function addHalyard(parts: PartBin): void {
  const x = 0.036;
  parts.add(
    'fittings',
    thinTube([v(x - 0.01, HEAD - 0.27, 0), v(x + 0.012, 2.3, 0.004), v(x, 1.2, 0)], 0.0035, 5),
    PALETTE.rope,
  );
  parts.add('hard', softBox([0.02, 0.13, 0.018], [x, 1.16, 0], 0.002), PALETTE.accent);
  for (let i = 0; i < 4; i += 1)
    parts.add(
      'fittings',
      softBox([0.032, 0.007, 0.03], [x, 1.13 + i * 0.012, 0], 0, [0, 0, i % 2 ? 0.5 : -0.5]),
      PALETTE.rope,
    );
}

function addGuys(parts: PartBin, footing: Footing): void {
  parts.add(
    'hard',
    turned(
      [
        [0.022, -0.02],
        [0.038, -0.014],
        [0.038, 0.014],
        [0.022, 0.02],
      ],
      [0, POLE.collar, 0],
      12,
    ),
    PALETTE.shellDark,
  );
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2 + Math.PI / 3;
    const out = v(Math.sin(angle), 0, Math.cos(angle));
    const foot = out.clone().multiplyScalar(POLE.guyReach);
    const low = foot.clone().setY(footing === 'ice' ? 0.12 : 0.085);
    const top = out.clone().multiplyScalar(0.04).setY(POLE.collar);
    parts.add('fittings', thinTube([top, low], 0.0048, 5), PALETTE.rope);
    // The piece of wood with two holes that every tent has. Pulling it tightens the cord.
    const grip = top.clone().lerp(low, 0.72);
    parts.add('hard', rod(grip, top.clone().lerp(low, 0.755), 0.012, 6), PALETTE.accent);
    addFoot(parts, footing, foot, 0.075);
    parts.add('fittings', rod(foot.clone().setY(0), low, 0.009, 6), PALETTE.steel);
  }
}

function addFoot(parts: PartBin, footing: Footing, at: Vector3, radius: number): void {
  contactShade(parts, circleLoop(at, radius, 20), { reachMeters: 0.05, detail: 0.3, steps: 3 });
  if (footing !== 'deck') {
    plainPlate(parts, footing, at, radius, 12);
    return;
  }
  parts.add(
    'hard',
    turned(
      [
        [radius, 0],
        [radius, 0.01],
        [radius - 0.006, 0.014],
      ],
      [at.x, 0, at.z],
      14,
    ),
    PALETTE.fitting,
  );
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2;
    const bolt = v(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(radius * 0.72);
    parts.add(
      'fittings',
      button(at.clone().add(bolt).setY(0.013), v(0, 1, 0), 0.01, 0.008, 6),
      PALETTE.steel,
    );
  }
}

/** Pole, guys, and feet. Nothing here knows of the wind, so nothing here moves with it. */
export function addPole(parts: PartBin, footing: Footing): void {
  for (const [i, [from, to, radius]] of LENGTHS.entries()) {
    parts.add('hard', thinTube([v(0, from, 0), v(0, to, 0)], radius, 10), PALETTE.shell);
    if (i === 0) continue;
    const seam = LENGTHS[i - 1]![1];
    parts.add(
      'hard',
      rod(v(0, seam - 0.05, 0), v(0, seam + 0.012, 0), LENGTHS[i - 1]![2] + 0.006, 12),
      shade(PALETTE.shellDark, 0.95),
    );
  }
  addFoot(parts, footing, v(0, 0, 0), 0.13);
  parts.add('hard', rod(v(0, 0.01, 0), v(0, 0.16, 0), 0.037, 12), PALETTE.shellDark);
  addHead(parts);
  addHalyard(parts);
  addGuys(parts, footing);
}
