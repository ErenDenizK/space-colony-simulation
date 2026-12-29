import { CylinderGeometry, TorusGeometry } from 'three';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import { place, softBox } from '../../objects/src/kit/shapes';
import type { Nook } from '../hall-parts/nook';

/** The wheel of a rover, with its axle along x. Many lie about here, so it has few parts. */
export function addWheel(nook: Nook, lugs = 20): void {
  const [radius, tube] = [0.56, 0.17];
  nook.add(
    place(new TorusGeometry(radius - tube, tube, 8, 26), [0, 0, 0], [0, Math.PI / 2, 0]),
    PALETTE.rubber,
  );
  for (let i = 0; i < lugs; i += 1) {
    const a = (i / lugs) * Math.PI * 2;
    const lug = softBox([0.3, 0.045, 0.085], [0, 0, 0], 0.004, [a, 0, 0]);
    nook.add(
      place(lug, [0, Math.cos(a) * (radius - 0.004), Math.sin(a) * (radius - 0.004)]),
      shade(PALETTE.shellDark, 0.9),
    );
  }
  const disc = (r: number, width: number, paint: typeof PALETTE.steel): void => {
    nook.add(place(new CylinderGeometry(r, r, width, 22), [0, 0, 0], [0, 0, Math.PI / 2]), paint);
  };
  disc(0.27, 0.16, PALETTE.shell);
  disc(0.2, 0.2, PALETTE.shellInside);
  disc(0.075, 0.27, PALETTE.steel);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    nook.box(
      [0.225, 0.035, 0.035],
      [0, Math.cos(a) * 0.145, Math.sin(a) * 0.145],
      PALETTE.steel,
      0.004,
    );
  }
}

export const WHEEL_RADIUS = 0.575;
