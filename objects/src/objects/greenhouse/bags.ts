import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, smoothstep } from '../../kit/shapes';
import type { GroundAt } from '../../kit/soft-parts';

/** Where the rings of a bag stand: close where its ends are sewn and where the strap presses. */
const STATIONS = [0, 0.12, 0.44, 0.56, 0.88, 1] as const;
const AROUND = 5;

/**
 * A bag of local soil under one strap. There is one in each bay of each greenhouse, so it is drawn
 * with a tenth of the corners of the bags in the kit, which are made to be stood beside.
 */
export function addBag(
  parts: PartBin,
  bag: {
    from: Vector3;
    to: Vector3;
    depth: number;
    height: number;
    /** Where the strap lies, from 0 to 1. */
    press: number;
    tone: number;
    groundAt: GroundAt;
  },
): void {
  const { from, to, depth, height, press, tone, groundAt } = bag;
  const rows = STATIONS.map((station) => {
    const u = station < 0.5 ? lerp(0, press, station * 2) : lerp(press, 1, station * 2 - 1);
    const plan = Math.max(0.05, (1 - Math.abs(u * 2 - 1) ** 3.4) ** 0.45);
    const dent = Math.exp(-(((station - 0.5) / 0.06) ** 2));
    return Array.from({ length: AROUND }, (_, i) => {
      // From the foot in front over the top to the foot behind. The rest lies in the soil.
      const angle = lerp(-0.35, Math.PI * 1.02, i / (AROUND - 1));
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const point = from.clone().lerp(to, u);
      point.z += (depth / 2) * plan * Math.sign(cos) * Math.abs(cos) ** 0.8 * (1 - 0.2 * dent);
      point.y += Math.max(-0.02, Math.sign(sin) * Math.abs(sin) ** 0.85) * height * plan ** 0.8;
      point.y -= dent * 0.11 * Math.max(0, sin);
      return point;
    });
  });
  const cloth = shade(PALETTE.ballast, tone);
  parts.add('canvas', gridSurface(rows), (point) => {
    const above = smoothstep(0, 0.2, point.y - Math.max(0, groundAt(point.x, point.z)));
    return shade(blend(PALETTE.canvasSoil, cloth, above), lerp(0.55, 1, above));
  });
}
