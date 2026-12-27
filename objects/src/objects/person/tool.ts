import { PALETTE, shade } from '../../kit/palette';
import { loftLoops, rod, rope, softBox } from '../../kit/shapes';
import type { Vector3 } from 'three';
import { smooth } from './pack';
import { at } from './parts';
import { DRIVER_REST } from './poses';
import { type Frames, SIZE } from './rig';
import { type Field, slopeAt } from './sculpt';
import type { SkinBin } from './skin-bin';

/** A driver for bolts, in the space of the right hand: the barrel points where the fingers point. */
export function addDriver(bin: SkinBin): void {
  const [x, , z] = DRIVER_REST;
  const ring = (y: number, radius: number) =>
    Array.from({ length: 40 }, (_, i) => {
      const angle = (i / 40) * Math.PI * 2;
      return at(x + Math.cos(angle) * radius, y, z + Math.sin(angle) * radius);
    });
  bin.addTo(
    'handR',
    'hard',
    loftLoops(
      [
        ring(-0.018, 0.019),
        ring(-0.022, 0.0245),
        ring(-0.03, 0.026),
        ring(-0.229, 0.026),
        ring(-0.236, 0.0235),
        ring(-0.254, 0.0205),
        ring(-0.257, 0.018),
      ],
      { capStart: true, capEnd: true },
    ),
    PALETTE.shell,
  );
  bin.addTo(
    'handR',
    'hard',
    softBox([0.13, 0.035, 0.031], [0.004, -0.077, z], 0.013, [0, 0, 0], 3),
    PALETTE.accent,
  );
  bin.addTo(
    'handR',
    'hard',
    softBox([0.034, 0.066, 0.046], [-0.076, -0.08, z], 0.009, [0, 0, 0], 2),
    shade(PALETTE.shellDark, 0.9),
  );
  bin.addTo('handR', 'fittings', rod(at(x, -0.255, z), at(x, -0.279, z), 0.012, 18), PALETTE.steel);
  bin.addTo('handR', 'fittings', rod(at(x, -0.277, z), at(x, -0.324, z), 0.005, 6), PALETTE.steel);
}

/** Above the clouds nobody works untied: a short line with a snap hook hangs ready at the waist. */
export function addTether(bin: SkinBin, cloth: Field, rest: Frames): void {
  const top = SIZE.waistUp - 0.022;
  const line = smooth(
    [
      at(0.128, top, 0.105),
      at(0.15, top - 0.09, 0.125),
      at(0.185, top - 0.19, 0.1),
      at(0.205, top - 0.235, 0.035),
      at(0.2, top - 0.18, -0.03),
      at(0.188, top - 0.075, -0.04),
    ],
    5,
  );
  // It hangs against the hip, so every point is brought to the surface of the cloth.
  const hung = line.map((point) => {
    const p = point.applyMatrix4(rest.pelvis);
    const slope = slopeAt(cloth, p).normalize();
    return p.addScaledVector(slope, Math.max(0, 0.007 - cloth(p.x, p.y, p.z)));
  });
  bin.add('cloth', rope(hung, 0.0055, 7), PALETTE.rope, 'pelvis');
  const hook = (center: Vector3, height: number) =>
    rope(
      Array.from({ length: 18 }, (_, i) => {
        const angle = (i / 18) * Math.PI * 2;
        return at(0, Math.cos(angle) * height, Math.sin(angle) * 0.014).add(center);
      }),
      0.0032,
      6,
      true,
    );
  bin.addTo('pelvis', 'fittings', hook(at(0.187, top - 0.03, -0.04), 0.032), PALETTE.steel);
  bin.addTo('pelvis', 'fittings', hook(at(0.13, top + 0.002, 0.104), 0.014), PALETTE.steel);
}
