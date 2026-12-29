import { Color, type Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import { clamp01, gridSurface, lerp, type PartBin, smoothstep } from '../../objects/src/kit/shapes';
import { thinTube, v } from '../power-kit/plain';

const SOOT = new Color(0x1b1a19);
const BAKED = new Color(0x4c4540);
const TURN = Math.PI * 2;

/** Angles start at the gap toward the town and run to its right. */
export const polar = (radius: number, angle: number, y = 0): Vector3 =>
  v(Math.sin(angle) * radius, y, Math.cos(angle) * radius);

interface Ring {
  from: number;
  to: number;
  count: number;
  /** Shares of a turn by which its joints are moved, so that no two joints meet. */
  shift: number;
}

const TILES: readonly Ring[] = [
  { from: 0.95, to: 2.75, count: 7, shift: 0.02 },
  { from: 2.8, to: 5.0, count: 13, shift: 0.05 },
];
export const MATS: readonly Ring[] = [
  { from: 5.12, to: 7.62, count: 14, shift: 0.01 },
  { from: 7.74, to: 10.2, count: 20, shift: 0.036 },
  { from: 10.32, to: 12.9, count: 26, shift: 0.004 },
];
/** The radius inside which nothing is left of the first color. */
const FLAME = 5.1;

/** Flames are blown outward in tongues, and each landing left its own. */
function sootAt(p: Vector3, amount: number): number {
  const radius = Math.hypot(p.x, p.z);
  const angle = Math.atan2(p.x, p.z);
  const tongues =
    0.5 +
    0.28 * Math.sin(angle * 5 + 0.7) * Math.sin(angle * 3 + 2.1) +
    0.2 * Math.sin(angle * 13 + 1.3) * Math.sin(angle * 7) +
    0.1 * Math.sin(angle * 29);
  const reach = FLAME + 14 * amount * tongues ** 1.6;
  return 1 - smoothstep(FLAME - 0.8, reach + 1.2, radius);
}

/** One piece between two radii and two angles, with a rounded edge and a soft or a flat top. */
function piece(
  parts: PartBin,
  group: string,
  [from, to]: readonly [number, number],
  [start, end]: readonly [number, number],
  options: {
    height: number;
    /** How far the cloth swells between its seams. */
    swell: number;
    steps: readonly [number, number];
    paint: (p: Vector3, quilt: number) => Color;
  },
): void {
  const { height, swell, steps, paint } = options;
  const [across, along] = steps;
  const quilts: number[] = [];
  const rows: Vector3[][] = [];
  // The first and the last row and column go down to the ground.
  for (let i = -1; i <= across + 1; i += 1) {
    const u = clamp01(i / across);
    const row: Vector3[] = [];
    for (let k = -1; k <= along + 1; k += 1) {
      const w = clamp01(k / along);
      const isEdge = i < 0 || i > across || k < 0 || k > along;
      const quilt = Math.abs(Math.sin(u * Math.PI * 2) * Math.sin(w * Math.PI * 2)) ** 0.6;
      const radius = lerp(from, to, u);
      quilts.push(isEdge ? -1 : quilt);
      row.push(polar(radius, lerp(start, end, w), isEdge ? -0.02 : height + swell * quilt));
    }
    rows.push(row);
  }
  parts.add(group, gridSurface(rows, { flip: true }), (p, _n, index) => {
    const quilt = quilts[index]!;
    return shade(paint(p, Math.max(0, quilt)), quilt < 0 ? 0.55 : 0.8 + 0.2 * quilt);
  });
}

/** Everything a ship can stand on: baked tiles in the middle, and three rings of mats around. */
export function addMats(parts: PartBin, scorch: number, random: () => number): void {
  // A ground cloth, so that no flame reaches the soil between the mats.
  parts.add(
    'canvas',
    gridSurface(
      [13.35, 13.1, 9, 5, 0.05].map((radius, i) =>
        Array.from({ length: 72 }, (_, k) =>
          polar(radius, (k / 72) * TURN, i === 0 ? -0.45 : 0.03),
        ),
      ),
      { closed: true },
    ),
    shade(PALETTE.webbing, 0.6),
  );
  const flat = (p: Vector3, tone: number): Color =>
    blend(shade(BAKED, tone), SOOT, 0.5 + 0.44 * sootAt(p, scorch));
  piece(parts, 'hard', [0.02, 0.9], [0, TURN], {
    height: 0.09,
    swell: 0,
    steps: [1, 18],
    paint: (p) => flat(p, 0.8),
  });
  for (const { from, to, count, shift } of TILES)
    for (let i = 0; i < count; i += 1) {
      const tone = 0.75 + 0.5 * random();
      const gap = 0.035 / ((from + to) / 2);
      piece(
        parts,
        'hard',
        [from, to],
        [(i / count + shift) * TURN + gap, ((i + 1) / count + shift) * TURN - gap],
        {
          height: 0.09 + 0.012 * random(),
          swell: 0,
          steps: [2, 3],
          paint: (p) => flat(p, tone),
        },
      );
    }
  for (const [ring, { from, to, count, shift }] of MATS.entries())
    for (let i = 0; i < count; i += 1) {
      const [start, end] = [(i / count + shift) * TURN, ((i + 1) / count + shift) * TURN];
      // A mat that burned through is replaced, and the new one stays pale for a while.
      const isNew = random() < 0.13;
      const cloth = blend(
        random() < 0.22 ? PALETTE.ballast : PALETTE.canvas,
        PALETTE.canvasSoil,
        isNew ? 0 : 0.05 + 0.16 * random(),
      );
      const old = isNew ? 0.25 : 0.85 + 0.15 * random();
      const gap = 0.05 / ((from + to) / 2);
      const crooked = 0.012 * (random() - 0.5);
      piece(
        parts,
        'canvas',
        [from + 0.03 * random(), to - 0.03 * random()],
        [start + gap + crooked, end - gap + crooked],
        {
          height: 0.1,
          swell: 0.085,
          steps: [8, 8],
          paint: (p) => blend(cloth, SOOT, old * 0.94 * sootAt(p, scorch)),
        },
      );
      // Cords across the joint: to the next mat, and to the next ring.
      for (const u of [0.18, 0.5, 0.82]) {
        const radius = lerp(from, to, u);
        lace(parts, polar(radius, end - gap * 2.6), polar(radius + 0.12, end + gap * 2.6));
      }
      if (ring + 1 < MATS.length)
        for (const w of [0.3, 0.7]) {
          const angle = lerp(start, end, w);
          lace(parts, polar(to - 0.2, angle), polar(to + 0.32, angle + 0.008));
        }
    }
}

function lace(parts: PartBin, from: Vector3, to: Vector3): void {
  const color = shade(PALETTE.rope, from.length() < 8 ? 0.3 : 0.8);
  const middle = from.clone().lerp(to, 0.5).setY(0.135);
  parts.add('canvas', thinTube([from.setY(0.12), middle, to.setY(0.12)], 0.016, 4), color);
}
