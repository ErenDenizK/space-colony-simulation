import { gridSurface, lerp } from '../../kit/shapes';
import { gateAt, type House } from './form';
import { ticks } from './shapes';
import { at } from './things';
import { PALETTE } from '../../kit/palette';

/** Soil that the wind brings, and that people leave where it helps. */
export function addBank({ parts, form }: House): void {
  const { roof, wishes, gate } = form;
  if (!wishes.isBorn) return;
  const reach = roof.reach + 0.35;
  const xs = ticks(-reach, reach, 0.35);
  const rows = [0, 0.12, 0.3, 0.5, 0.75, 1].map((v) =>
    xs.map((x) => {
      const inner = Math.max(-roof.reach, Math.min(roof.reach, x));
      const end = Math.max(
        0,
        1 - ((Math.abs(x) - reach + 1.3) / 1.3) ** 2 * (Math.abs(x) > reach - 1.3 ? 1 : 0),
      );
      // Nobody lets it lie in the way behind the house.
      const way = Math.min(1, 1.6 * gateAt(gate, x));
      const high = (0.34 + 0.07 * Math.sin(x * 1.3) + 0.04 * Math.sin(x * 3.1)) * end * (1 - way);
      const touch = lerp(roof.depthAt(inner, Math.max(0.02, high * 0.9), 0.02) + 0.06, -4.6, way);
      const z = lerp(touch, -5.42, v);
      return at(x, high * (1 - v) ** 1.4 * (1 - 0.15 * v) - 0.03 * v - 0.08 * way, z);
    }),
  );
  parts.add('ground', gridSurface(rows), PALETTE.linen);
}
