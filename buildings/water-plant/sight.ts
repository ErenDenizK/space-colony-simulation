import { type Color, Vector3 } from 'three';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import { type PartBin, softBox } from '../../objects/src/kit/shapes';
import { windowBay } from '../hall-parts/bay';
import { Nook } from '../hall-parts/nook';
import { seat } from '../hall-parts/seat';
import { SIGHT, type Wrap } from './form';

/** A window from the foot of the tank to its shoulder, with a lamp behind the water. */
export function addSight(parts: PartBin, wrap: Wrap, level: number): void {
  const { x, y, width, height, front, back, radius } = SIGHT;
  windowBay(parts, {
    center: [x, y],
    size: [width, height],
    front,
    back,
    radius,
    room: 'sight',
  });
  seat(parts, {
    center: [x, y],
    size: [width, height],
    radius,
    spotAt: (a, b) => wrap.frontAt(a, b),
    inside: new Vector3(wrap.size.x, y, wrap.size.z),
  });
  const low = y - height / 2 + 0.13;
  const tall = height - 0.26;
  const top = low + tall * level;
  const wide = width - 0.27;
  parts.add(
    'water',
    softBox([wide, top - low, 0.05], [x, (top + low) / 2, back + 0.3], 0),
    PALETTE.linen,
  );
  parts.add(
    'air',
    softBox([wide, low + tall - top, 0.05], [x, (top + low + tall) / 2, back + 0.2], 0),
    PALETTE.linen,
  );
  // A float rides on the water, and bars tell the days that it lasts.
  const inside = new Nook(parts, 'sight', [x, 0, back + 0.44]);
  inside.lathe(
    [
      [0.06, -0.12],
      [0.19, -0.06],
      [0.2, 0.05],
      [0.07, 0.13],
    ],
    [0.02, top + 0.02, 0],
    PALETTE.accent,
    18,
  );
  const marks = 9;
  const bar = (at: number, long: number, paint: Color): void => {
    inside.box([long, 0.03, 0.03], [-wide / 2 + long / 2, at, 0.08], paint);
  };
  for (let i = 1; i < marks; i += 1)
    bar(low + (tall * i) / marks, i % 3 === 0 ? 0.3 : 0.16, shade(PALETTE.fitting, 0.8));
}
