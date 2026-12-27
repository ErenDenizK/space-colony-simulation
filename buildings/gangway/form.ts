import { type BufferGeometry, Vector3 } from 'three';
import { gridSurface } from '../../objects/src/kit/shapes';
import { v } from '../power-kit/plain';

/**
 * It runs along z. The decks end at 6 m from its middle, and their railings stand at 6.17 m and are
 * 1.1 m high, so the floor passes above them and nobody has to open a railing over the clouds.
 */
export const HALF = 9.4;
export const EDGE = 6;
export const FLOOR = 1.32;
/** The frames at both ends stand on the decks. */
export const FRAME = {
  from: 5.75,
  to: 7.35,
  width: 2.05,
  height: 2.62,
  wall: 0.17,
  radius: 0.5,
} as const;
/** The span between them hangs free, so that each deck can move. */
export const SPAN = { half: 5.35, width: 1.84, height: 2.3, hoops: 8 } as const;
/** Heights above the floor: cloth up to the first, then an open strip, then cloth again. */
export const PARAPET = 1.12;
export const EAVES = 1.68;
export const RAILS = [0.62, 0.96] as const;
export const STEPS = 6;

/** The span sags a little, and the way over it is a gentle one. */
export const floorAt = (z: number): number => FLOOR - 0.1 * Math.max(0, 1 - (z / SPAN.half) ** 2);

/** The section of the span: straight sides and a round roof. `s` runs from side to side. */
export function sectionAt(z: number, side: number, up: number, out = 0): Vector3 {
  return v(side * (SPAN.width / 2 + out), floorAt(z) + up, z);
}

/** Points over the roof, from the eaves at the left to those at the right. */
export function roofAt(z: number, s: number, out = 0): Vector3 {
  const angle = Math.PI * s;
  const half = SPAN.width / 2 + out;
  const rise = SPAN.height - EAVES + out;
  // Flatter than a circle at the sides, so that heads have room.
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return v(
    -Math.sign(cos) * Math.abs(cos) ** 0.75 * half,
    floorAt(z) + EAVES + Math.abs(sin) ** 0.8 * rise,
    z,
  );
}

/** A sheet around the way. Its first `outer` points in each row look away from the middle. */
export function sheetAround(
  rows: Vector3[][],
  options: { closed?: boolean; outer?: number } = {},
): BufferGeometry {
  const { closed = false, outer = rows[0]!.length } = options;
  const geometry = gridSurface(rows, { closed });
  const normal = geometry.getAttribute('normal');
  let away = 0;
  rows.forEach((row, r) =>
    row.slice(0, outer).forEach((p, c) => {
      const n = new Vector3().fromBufferAttribute(normal, r * row.length + c);
      away += n.x * p.x + n.y * (p.y - floorAt(p.z) - SPAN.height / 2);
    }),
  );
  return away < 0 ? gridSurface(rows, { closed, flip: true }) : geometry;
}
