import type { Vector3 } from 'three';
import { PALETTE, wornEdges } from '../../objects/src/kit/palette';
import { type PartBin, rod, rope, turned } from '../../objects/src/kit/shapes';
import { v } from '../power-kit/plain';
import { PIN } from './spar';

/**
 * A lamp that hangs low, below the edge of the seat, under a wide hood. It shows where to put the
 * feet, and does not blind anybody who came to look at the town. Returns the middle of its light.
 */
export function addLantern(parts: PartBin): Vector3 {
  const top = PIN.y - 0.075;
  const at: [number, number, number] = [PIN.x, 0, 0];
  const bail = Array.from({ length: 11 }, (_, i) => {
    const angle = (i / 10) * Math.PI;
    return v(PIN.x + Math.cos(angle) * 0.04, top - 0.01 + Math.sin(angle) * 0.072, 0);
  });
  parts.add('fittings', rope(bail, 0.0035, 6), PALETTE.steel);
  parts.add(
    'hard',
    turned(
      [
        [0.012, top + 0.012],
        [0.03, top + 0.008],
        [0.062, top - 0.022],
        [0.064, top - 0.03],
        [0.058, top - 0.034],
        [0.034, top - 0.03],
      ],
      at,
      18,
    ),
    wornEdges(PALETTE.shellDark),
  );
  parts.add(
    'glow',
    turned(
      [
        [0.026, top - 0.03],
        [0.03, top - 0.036],
        [0.03, top - 0.082],
        [0.026, top - 0.088],
      ],
      at,
      14,
    ),
    PALETTE.linen,
  );
  parts.add(
    'hard',
    turned(
      [
        [0.03, top - 0.086],
        [0.042, top - 0.09],
        [0.042, top - 0.112],
        [0.036, top - 0.118],
      ],
      at,
      18,
    ),
    PALETTE.fitting,
  );
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2 + 0.5;
    const [x, z] = [PIN.x + Math.cos(angle) * 0.038, Math.sin(angle) * 0.038];
    parts.add('fittings', rod(v(x, top - 0.03, z), v(x, top - 0.092, z), 0.0025, 5), PALETTE.steel);
  }
  return v(PIN.x, top - 0.06, 0);
}
