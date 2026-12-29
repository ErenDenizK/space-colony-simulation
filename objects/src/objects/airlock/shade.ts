import { Color, Vector3 } from 'three';
import { gridSurface, type PartBin, roundedRectangle, type RingShape } from '../../kit/shapes';

type Space = (x: number, y: number, z: number) => Vector3;

/** Contact films multiply what lies below them; see `createContactMaterial` in the kit. */
export const film = (strength: number): Color =>
  new Color(1 - strength * 0.9, 1 - strength * 0.95, 1 - strength);

/**
 * Soft shade on a wall around something that stands on it. The low sun and the sky leave the
 * narrow angle between the two dark, and that tells that they touch.
 */
export function wallShade(
  parts: PartBin,
  shape: RingShape,
  at: Vector3,
  options: { reachMeters: number; strength: number; space?: Space; isInward?: boolean },
): void {
  const { reachMeters, strength, space, isInward = false } = options;
  const steps = [0, 0.2, 0.45, 0.72, 1];
  const rows = steps.map((u) => {
    const offset = (isInward ? -1 : 1) * u * reachMeters;
    return roundedRectangle(
      shape.width + offset * 2,
      shape.height + offset * 2,
      shape.radius + offset,
      shape.cornerSteps ?? 6,
    ).map((p) => {
      const point = new Vector3(at.x + p.x, at.y + p.y, at.z);
      return space ? space(point.x, point.y, point.z) : point;
    });
  });
  const count = rows[0]!.length;
  parts.add('contact', gridSurface(rows, { closed: true, flip: !isInward }), (_p, _n, index) =>
    film(strength * (1 - steps[Math.floor(index / count)]!) ** 1.8),
  );
}
