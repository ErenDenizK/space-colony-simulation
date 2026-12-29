import { Vector3 } from 'three';
import type { Space } from '../../objects/src/kit/hard-parts';
import { type PartBin, roundedRectangle, softBox } from '../../objects/src/kit/shapes';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import { alongLine } from './outline';
import { Skin, tape, type Taut } from './skin';

export interface PadOptions {
  /** From the space of the crate (its middle, z along it) to the object. */
  space: Space;
  width: number;
  height: number;
  radius: number;
  /** Where the pad ends along the crate, from its middle. */
  from: number;
  to: number;
  /** How far it hangs down at both sides. */
  drop?: number;
  straps: number;
}

/** Quilted cloth strapped over the roof of a crate, as on the cabin of the ship. */
export function roofPad(parts: PartBin, options: PadOptions): void {
  const { space, width, height, radius, from, to, drop = 0.75, straps } = options;
  const outline = roundedRectangle(width + 0.04, height + 0.04, radius, 10);
  // The upper half, from the right side over the roof to the left.
  const low = height / 2 - drop;
  const top = outline.filter(({ y }) => y >= height / 2 - radius - 0.001);
  const first = top[0]!.clone().setY(low);
  const last = top[top.length - 1]!.clone().setY(low);
  const line = alongLine([first, ...top, last]);
  const taut: Taut = (t, s) => {
    const e = 0.004;
    const at = (a: number, b: number): Vector3 => {
      const { x, y } = line(b);
      return space(x, y, from + (to - from) * a);
    };
    const point = at(t, s);
    const along = at(Math.min(1, t + e), s).sub(at(Math.max(0, t - e), s));
    const over = at(t, Math.min(1, s + e)).sub(at(t, Math.max(0, s - e)));
    const normal = along.cross(over).normalize();
    if (normal.dot(point.clone().sub(space(0, 0, from + (to - from) * t))) < 0) normal.negate();
    return { point, normal };
  };
  const places = Array.from({ length: straps + 1 }, (_, i) => i / straps);
  const skin = new Skin({ taut, straps: places, seams: [0, 1], swellMeters: 0.13, detail: 0.8 });
  skin.addTo(parts);
  for (const t of places) {
    const inside = Math.min(0.985, Math.max(0.015, t));
    tape(parts, skin.strapPath(inside, 0, 1, 22), { width: 0.07 });
    for (const s of [0.03, 0.97]) {
      const { point, normal } = taut(inside, s);
      const at = point.addScaledVector(normal, 0.022);
      const turn = Math.atan2(normal.x, normal.z);
      parts.add(
        'hard',
        softBox([0.1, 0.12, 0.03], at.toArray(), 0.004, [0, turn, 0]),
        PALETTE.accent,
      );
    }
  }
  for (const s of [0.004, 0.996])
    tape(
      parts,
      Array.from({ length: straps * 5 + 1 }, (_, i) => skin.at(i / (straps * 5), s, 0.004)),
      { width: 0.05, color: shade(PALETTE.webbing, 0.94) },
    );
}
