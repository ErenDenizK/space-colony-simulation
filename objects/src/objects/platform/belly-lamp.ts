import { Vector3 } from 'three';
import { smoothTurned } from '../../kit/hard-space';
import { PALETTE, shade } from '../../kit/palette';
import { type PartBin, place, rod, softBox } from '../../kit/shapes';
import { BELLY_Y, type Plan } from './form';

const DROP = 0.62;

/** Under the strap that lies nearest to the middle of the half that no mast lamp reaches. */
function hangsAt(plan: Plan): Vector3 {
  const wanted = plan.half * 0.45;
  const x = plan.strapXs.reduce((a, b) => (Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a));
  return new Vector3(x, BELLY_Y, 0);
}

export const bellyLamp = (plan: Plan): Vector3 => hangsAt(plan).setY(BELLY_Y - DROP - 0.12);

/** The lamp over the table, at the size of a deck. Its deep shade hides the glare from outside. */
export function addBellyLamp(parts: PartBin, plan: Plan): void {
  const at = hangsAt(plan);
  parts.add(
    'hard',
    softBox([0.36, 0.07, 0.3], [at.x, at.y - 0.05, 0], 0.03, [0, 0, 0], 2),
    PALETTE.fitting,
  );
  const head = at.clone().setY(at.y - DROP + 0.2);
  parts.add('fittings', rod(at, head, 0.022, 10), PALETTE.steel);
  const turn: [number, number, number] = [-Math.PI / 2, 0, 0];
  const base = at.clone().setY(at.y - DROP);
  parts.add(
    'hard',
    place(
      smoothTurned(
        [
          [0.05, 0.24],
          [0.09, 0.21],
          [0.11, 0.14],
          [0.27, 0.07],
          [0.4, -0.06],
          [0.43, -0.14],
          [0.42, -0.15],
          [0.4, -0.13],
          [0.36, -0.03],
          [0.24, 0.04],
        ],
        30,
      ),
      base,
      turn,
    ),
    (p) => shade(PALETTE.shell, Math.hypot(p.x - at.x, p.z) < 0.42 && p.y < base.y ? 1.3 : 1),
  );
  parts.add(
    'glow',
    place(
      smoothTurned(
        [
          [0.26, 0.03],
          [0.2, -0.015],
          [0.1, -0.035],
          [0.001, -0.04],
        ],
        18,
      ),
      base,
      turn,
    ),
    PALETTE.linen,
  );
}
