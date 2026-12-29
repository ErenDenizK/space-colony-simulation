import { Quaternion, Vector3 } from 'three';
import { hexagon, stud } from '../../kit/hard-space';
import { PALETTE } from '../../kit/palette';
import { gridSurface, type PartBin } from '../../kit/shapes';

/** Where a cable enters a housing: a washer, a nut, and a rubber sleeve that limits its bend. */
export function gland(parts: PartBin, at: Vector3, out: Vector3, cableRadius: number): void {
  const spot = (reach: number): Vector3 => at.clone().addScaledVector(out, reach);
  parts.add('fittings', stud(spot(-0.002), out, cableRadius * 2.5, 0.007, 22), PALETTE.steel);
  parts.add('fittings', hexagon(spot(0.004), out, cableRadius * 2.1, 0.017), PALETTE.steel);
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), out);
  const sleeve = [
    [1.65, 0.02],
    [1.6, 0.03],
    [1.25, 0.07],
    [1.18, 0.075],
    [0.95, 0.076],
  ].map(([size, reach]) =>
    Array.from({ length: 16 }, (_, i) => {
      const angle = (i / 16) * Math.PI * 2;
      const radius = cableRadius * size!;
      return new Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, reach)
        .applyQuaternion(turn)
        .add(at);
    }),
  );
  parts.add('hard', gridSurface(sleeve, { closed: true }), PALETTE.rubber);
}
