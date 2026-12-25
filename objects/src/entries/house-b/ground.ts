import { Vector3 } from 'three';
import { gridSurface, type PartBin } from './geometry';
import { PALETTE } from './palette';

/** Soil that wind and shovels left against the house. It uses the terrain's own material. */
function bank(
  parts: PartBin,
  line: Vector3[],
  outward: (index: number) => Vector3,
  height: (share: number) => number,
  width: (share: number) => number,
): void {
  const rows = Array.from({ length: 7 }, (_, r) => {
    const u = r / 6;
    return line.map((point, i) => {
      const share = i / (line.length - 1);
      const end = Math.min(1, Math.min(share, 1 - share) * 6);
      const rise = height(share) * end * (1 - u) ** 2.4;
      return point
        .clone()
        .addScaledVector(outward(i), u * width(share) * (0.35 + 0.65 * end))
        .setY(rise - 0.004);
    });
  });
  parts.add('ground', gridSurface(rows, { flip: true }), PALETTE.linen);
}

const line = (from: [number, number], to: [number, number], count: number): Vector3[] =>
  Array.from({ length: count + 1 }, (_, i) =>
    new Vector3(from[0], 0, from[1]).lerp(new Vector3(to[0], 0, to[1]), i / count),
  );

export function addGround(parts: PartBin): void {
  const wave = (share: number, seed: number): number =>
    1 + 0.28 * Math.sin(share * 9 + seed) + 0.1 * Math.sin(share * 23 + seed * 2);
  bank(
    parts,
    line([-4.95, 2.4], [3.25, 2.4], 46),
    () => new Vector3(0, 0, 1),
    (u) => 0.13 * wave(u, 1),
    (u) => 0.55 * wave(u, 2),
  );
  bank(
    parts,
    line([3.3, -2.4], [-5.0, -2.4], 40),
    () => new Vector3(0, 0, -1),
    (u) => 0.26 * wave(u, 3),
    (u) => 0.95 * wave(u, 4),
  );
  bank(
    parts,
    line([5.68, 1.9], [5.68, -2.0], 20),
    () => new Vector3(1, 0, 0),
    (u) => 0.2 * wave(u, 5),
    (u) => 0.75 * wave(u, 6),
  );
  bank(
    parts,
    line([5.8, -1.88], [3.0, -1.88], 16),
    () => new Vector3(0, 0, -1),
    (u) => 0.22 * wave(u, 7),
    (u) => 0.8 * wave(u, 8),
  );
}
