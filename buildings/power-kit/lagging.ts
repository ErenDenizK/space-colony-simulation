import { CatmullRomCurve3, type Color, Vector3 } from 'three';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import { gridSurface, type PartBin } from '../../objects/src/kit/shapes';

/** Points of a path with smooth bends. */
export function bent(points: readonly Vector3[], count: number): Vector3[] {
  return new CatmullRomCurve3([...points], false, 'centripetal').getSpacedPoints(count);
}

/** A pipe in a quilted coat with a strap every half meter, with few triangles. */
export function laggedPipe(
  parts: PartBin,
  path: readonly Vector3[],
  options: { radius: number; pitch?: number; color?: Color; sides?: number },
): void {
  const { radius, pitch = 0.6, color = PALETTE.canvas, sides = 12 } = options;
  const curve = new CatmullRomCurve3([...path], false, 'centripetal');
  curve.arcLengthDivisions = 200;
  const length = curve.getLength();
  const bays = Math.max(1, Math.round(length / pitch));
  const swells = [0, 0.75, 1, 0.75] as const;
  const inBay = [0.07, 0.22, 0.5, 0.78, 0.93] as const;
  const rings: { share: number; r: number; tone: number }[] = [];
  const half = 0.035 / length;
  for (let i = 0; i < bays; i += 1) {
    const at = i / bays;
    rings.push({ share: at - half, r: radius + 0.012, tone: -1 });
    rings.push({ share: at + half, r: radius + 0.012, tone: -1 });
    inBay.forEach((f, k) =>
      rings.push({
        share: at + f / bays,
        r: radius + 0.05 * (swells[k] ?? 0) * Math.min(1, radius / 0.18),
        tone: 0.84 + 0.16 * (swells[k] ?? 0),
      }),
    );
  }
  rings.push(
    { share: 1 - half, r: radius + 0.012, tone: -1 },
    { share: 1, r: radius + 0.012, tone: -1 },
  );
  let normal = new Vector3(0, 1, 0);
  if (Math.abs(curve.getTangentAt(0).y) > 0.9) normal = new Vector3(1, 0, 0);
  const rows = rings.map(({ share, r }) => {
    const u = Math.min(1, Math.max(0, share));
    const point = curve.getPointAt(u);
    const along = curve.getTangentAt(u);
    normal = normal.clone().addScaledVector(along, -normal.dot(along)).normalize();
    const other = along.clone().cross(normal);
    return Array.from({ length: sides }, (_, k) => {
      const angle = (k / sides) * Math.PI * 2;
      return point
        .clone()
        .addScaledVector(normal, Math.cos(angle) * r)
        .addScaledVector(other, Math.sin(angle) * r);
    });
  });
  parts.add('canvas', gridSurface(rows, { closed: true }), (_p, _n, index) => {
    const { tone } = rings[Math.floor(index / sides)]!;
    return tone < 0 ? PALETTE.webbing : shade(color, tone);
  });
}
