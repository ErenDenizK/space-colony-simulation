import { CatmullRomCurve3, type Color, type Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import {
  gridSurface,
  type PartBin,
  rod,
  rope,
  softBox,
  turned,
} from '../../objects/src/kit/shapes';
import { circleLoop, contactShade } from '../../objects/src/kit/soft-parts';
import { sandbag } from '../hall-parts/ground';
import { Skin, tape } from '../hall-parts/skin';
import { type Solid, TrimmingBin } from '../hall-parts/trim';
import { plainLip, v } from '../power-kit/plain';
import type { Wrap } from './form';

export interface TankOptions {
  color: Color;
  /** Windows and crates that stand in the wrap. */
  against?: readonly Solid[];
  /** Angles, as shares of a turn from behind, where bags lie at the foot. */
  bags: readonly number[];
}

/** A tank in a quilted coat, gathered at its neck and tied with a rope like a sack. */
export function addTank(
  parts: PartBin,
  footing: Footing,
  wrap: Wrap,
  options: TankOptions,
  random: () => number,
): void {
  const { x, z, radius, straps: count } = wrap.size;
  const { color, against = [], bags } = options;
  const straps = Array.from({ length: count + 1 }, (_, i) => i / count);
  const outside = against.length > 0 ? new TrimmingBin(parts, against) : parts;
  const seams = [0, 0.27, 0.54, 0.8, 1];
  const skin = new Skin({
    taut: wrap.taut,
    straps,
    seams,
    swellMeters: 0.24,
    detail: 0.8,
    color,
    against,
  });
  skin.addTo(outside);
  for (const [i, t] of straps.slice(0, -1).entries()) {
    tape(outside, skin.strapPath(t, 0.004, 0.985, 26), { width: 0.085 });
    const { point, normal } = wrap.taut(t, 0.13);
    const turn = Math.atan2(normal.x, normal.z);
    const at = point.addScaledVector(normal, 0.028 + 0.005 * Math.sin(i * 2));
    outside.add(
      'fittings',
      softBox([0.12, 0.12, 0.03], at.toArray(), 0.004, [0, turn, 0]),
      PALETTE.steel,
    );
    at.addScaledVector(normal, 0.024);
    outside.add(
      'hard',
      softBox([0.085, 0.08, 0.035], at.toArray(), 0.004, [0, turn, 0]),
      PALETTE.accent,
    );
  }
  // Belts take the push of the water, so they lie closer together further down.
  for (const s of [0.27, 0.54, 0.8])
    tape(
      outside,
      Array.from({ length: count * 6 + 1 }, (_, i) => skin.at(i / (count * 6), s, 0.006)),
      { width: 0.075, color: shade(PALETTE.webbing, 0.94) },
    );
  addNeck(parts, wrap, color);

  const loop = circleLoop(v(x, 0, z), radius * 1.0, 40);
  plainLip(parts, footing, loop, { height: 0.12, reach: 0.65, seed: x });
  contactShade(parts, loop, { reachMeters: 0.6, strength: 0.75, detail: 0.4, steps: 3 });
  for (const share of bags) {
    const angle = share * Math.PI * 2;
    const out = v(-Math.sin(angle), 0, -Math.cos(angle));
    sandbag(parts, footing, {
      at: v(x, 0, z).addScaledVector(out, radius + 0.36),
      out,
      length: 1.02 + 0.12 * random(),
      height: 0.42,
      depth: 0.64,
      seed: random() * 9,
    });
  }
}

/** Above the rope the cloth stands open like the mouth of a sack, and the filling neck looks out. */
function addNeck(parts: PartBin, wrap: Wrap, color: Color): void {
  const { x, z, radius } = wrap.size;
  const y = wrap.throat;
  const r = radius * 0.11 + 0.14;
  const big = 0.75 + radius * 0.13;
  const sides = 44;
  const rows = [0, 0.3, 0.65, 1].map((u, k) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      const fold = Math.sin(angle * 11 + 0.6 * Math.sin(angle * 2));
      const wide = r * (1 + (0.02 + 0.2 * u) * fold) + 0.4 * big * u ** 1.5;
      return v(
        x + Math.cos(angle) * wide,
        y - 0.02 + 0.42 * big * u * (1 - 0.22 * u) + 0.03 * k * Math.sin(angle * 3 + 1),
        z + Math.sin(angle) * wide,
      );
    }),
  );
  parts.add('canvas', gridSurface(rows, { closed: true, flip: true }), (_p, _n, index) => {
    const i = index % sides;
    const angle = (i / sides) * Math.PI * 2;
    return shade(color, 0.86 + 0.12 * Math.sin(angle * 11 + 0.6 * Math.sin(angle * 2)));
  });
  // Three turns of rope, and its two ends.
  const turns: Vector3[] = Array.from({ length: 55 }, (_, i) => {
    const angle = (i / 18) * Math.PI * 2;
    return v(
      x + Math.cos(angle) * (r + 0.035),
      y - 0.1 + (i / 54) * 0.15,
      z + Math.sin(angle) * (r + 0.035),
    );
  });
  parts.add('canvas', rope(turns, 0.034, 5), shade(PALETTE.rope, 0.86));
  for (const side of [-1, 1])
    parts.add(
      'canvas',
      rope(
        [
          v(x + side * 0.05, y - 0.03, z + r + 0.05),
          v(x + side * 0.16, y - 0.12, z + r + 0.2),
          v(x + side * 0.2, y - 0.42, z + r + 0.42),
        ],
        0.028,
        5,
      ),
      shade(PALETTE.rope, 0.86),
    );
  parts.add(
    'hard',
    turned(
      [
        [r * 0.72, -0.1],
        [r * 0.72, 0.42 * big],
        [r * 0.98, 0.44 * big],
        [r * 0.98, 0.44 * big + 0.09],
        [r * 0.8, 0.44 * big + 0.12],
        [r * 0.3, 0.44 * big + 0.17],
      ],
      [x, y, z],
      22,
    ),
    PALETTE.shellDark,
  );
  parts.add(
    'fittings',
    rod(v(x, y + 0.44 * big, z), v(x, y + 0.44 * big + 0.3, z), 0.05, 9),
    PALETTE.steel,
  );
}

/** Somebody has to look into the tank now and then. The ladder leans on the belts. */
export function addLadder(parts: PartBin, wrap: Wrap, t: number): void {
  const last = 0.81;
  const spots = Array.from({ length: 15 }, (_, i) => {
    const { point, normal } = wrap.taut(t, (i / 14) * last);
    const aside = v(normal.z, 0, -normal.x).normalize();
    // At its upper end it bends down onto the cloth, where hooks hold it.
    const off = i === 14 ? 0.08 : i === 13 ? 0.27 : 0.36;
    return { at: point.addScaledVector(normal, off), aside };
  });
  const rail = (side: number): Vector3[] =>
    spots.map(({ at, aside }) => at.clone().addScaledVector(aside, side * 0.23));
  for (const side of [-1, 1]) {
    parts.add('hard', rope(rail(side), 0.032, 7), PALETTE.shellDark);
    for (const s of [0.27, 0.54, 0.8]) {
      const { point, normal } = wrap.taut(t, s);
      const aside = v(normal.z, 0, -normal.x)
        .normalize()
        .multiplyScalar(side * 0.23);
      point.add(aside);
      parts.add(
        'hard',
        rod(point, point.clone().addScaledVector(normal, 0.36), 0.022, 6),
        PALETTE.fitting,
      );
    }
  }
  const [left, right] = [-1, 1].map((side) => new CatmullRomCurve3(rail(side)));
  const rungs = Math.round(wrap.wayMeters / 0.31);
  for (let i = 1; i < rungs; i += 1)
    parts.add(
      'fittings',
      rod(left!.getPointAt(i / rungs), right!.getPointAt(i / rungs), 0.02, 6),
      PALETTE.steel,
    );
}
