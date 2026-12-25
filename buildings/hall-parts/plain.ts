import { CylinderGeometry, Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import { type PartBin, place, rod, softBox } from '../../objects/src/kit/shapes';

/**
 * Plain versions of parts from the kit. A large building has many feet, struts, and anchors that
 * nobody bends down to, so these keep the outline and leave out the threads and gussets.
 */

/** A screw foot. On ice it rides on a pad, on a deck on rubber, and in soil the plate sinks in. */
export function plainFoot(
  parts: PartBin,
  footing: Footing,
  at: Vector3,
  height: number,
  plate = 0.28,
): void {
  const lift = { soil: 0, ice: 0.06, deck: 0.012 }[footing];
  const y = at.y;
  if (lift > 0)
    parts.add(
      'hard',
      softBox([plate + 0.05, lift, plate + 0.05], [at.x, y + lift / 2, at.z], 0.004),
      footing === 'ice' ? PALETTE.ballast : PALETTE.rubber,
    );
  parts.add(
    'hard',
    softBox([plate, 0.03, plate], [at.x, y + lift + 0.006, at.z], 0.004),
    shade(PALETTE.fitting, 1.3),
  );
  const top = new Vector3(at.x, y + height, at.z);
  parts.add('fittings', rod(at, top, 0.024, 8), PALETTE.steel);
  parts.add('hard', rod(at, at.clone().setY(y + lift + 0.1), 0.045, 8), PALETTE.fitting);
  parts.add('hard', rod(top.clone().setY(y + height - 0.06), top, 0.05, 6), PALETTE.fitting);
}

/** A gas strut that holds a raised lid. */
export function plainStrut(parts: PartBin, from: Vector3, to: Vector3, radius = 0.02): void {
  const middle = from.clone().lerp(to, 0.55);
  parts.add('hard', rod(from, middle, radius, 9), PALETTE.shellDark);
  parts.add('fittings', rod(middle, to, radius * 0.55, 7), PALETTE.steel);
  for (const end of [from, to])
    parts.add('hard', softBox([0.05, 0.05, 0.05], end.toArray(), 0.004), PALETTE.fitting);
}

/**
 * Where a rope meets the ground: a pile with a plate in soil, a screw in ice, a lashing plate on a
 * deck. Returns the point to tie to.
 */
export function plainAnchor(parts: PartBin, footing: Footing, at: Vector3): Vector3 {
  const radius = { soil: 0.17, ice: 0.05, deck: 0.1 }[footing];
  const height = { soil: 0.035, ice: 0.1, deck: 0.015 }[footing];
  parts.add(
    'hard',
    place(new CylinderGeometry(radius * 0.9, radius, height + 0.03, 14), [
      at.x,
      height / 2 - 0.015,
      at.z,
    ]),
    shade(PALETTE.fitting, 1.2),
  );
  const eye = new Vector3(at.x, height + 0.06, at.z);
  parts.add('fittings', rod(at, eye, 0.018, 7), PALETTE.steel);
  parts.add('fittings', softBox([0.05, 0.05, 0.05], eye.toArray(), 0.004), PALETTE.steel);
  return eye;
}

/** A rope pulled tight, with the screw that tightens it at the height of a hand. */
export function plainStay(parts: PartBin, from: Vector3, to: Vector3, radius = 0.02): void {
  parts.add('canvas', rod(from, to, radius, 6), PALETTE.webbing);
  const along = from.clone().sub(to).normalize();
  const at = (meters: number): Vector3 => to.clone().addScaledVector(along, meters);
  parts.add('fittings', rod(at(1.05), at(1.38), radius + 0.014, 8), PALETTE.fitting);
  parts.add('fittings', rod(to, at(0.16), radius + 0.007, 8), PALETTE.steel);
}
