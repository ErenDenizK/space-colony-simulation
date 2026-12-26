import type { BufferGeometry, Vector3 } from 'three';
import { PALETTE, shade } from '../../kit/palette';
import { gridSurface, orientOutward, type PartBin, place, rope } from '../../kit/shapes';
import { from } from './furniture';

/** A sack filled by hand: full in the middle, flat where it lies, gathered at both ends. */
export function addBag(
  parts: PartBin,
  center: Vector3,
  size: [number, number, number],
  tilt: number,
  seed: number,
  turn = 0,
): void {
  const [length, height, depth] = size;
  const rings = 14;
  const around = 16;
  const rows = Array.from({ length: rings + 1 }, (_, i) => {
    const u = i / rings;
    const e = 2 * u - 1;
    const x = Math.sign(e) * (1 - (1 - Math.abs(e)) ** 1.7);
    const plan = Math.max(0.02, 1 - Math.abs(x) ** 3.4) ** 0.45;
    return Array.from({ length: around }, (_c, k) => {
      const t = (k / around) * Math.PI * 2;
      const [cos, sin] = [Math.cos(t), Math.sin(t)];
      const z = (depth / 2) * plan * Math.sign(cos) * Math.abs(cos) ** 0.8;
      const y =
        (height / 2) * plan ** 0.8 * Math.sign(sin) * Math.abs(sin) ** (sin < 0 ? 0.4 : 0.85);
      const lump = 0.012 * Math.sin(x * 5 + seed * 3 + t * 2) * plan;
      return from((x * length) / 2, y + lump, z + lump * cos);
    });
  });
  const cloth = shade(PALETTE.ballast, 0.9 + 0.16 * Math.abs(Math.sin(seed * 5.3)));
  const at = (geometry: BufferGeometry): BufferGeometry => place(geometry, center, [0, turn, tilt]);
  parts.add('clay', at(orientOutward(gridSurface(rows, { closed: true }))), (_p, n) =>
    shade(cloth, n.y < -0.3 ? 0.7 : 1),
  );
  // The seam along its front.
  const seam = rows.map((row) => row[0]!.clone().add(from(0, 0.004, 0.003)));
  parts.add('clay', at(rope(seam, 0.006, 4)), shade(PALETTE.webbing, 1.1));
}
