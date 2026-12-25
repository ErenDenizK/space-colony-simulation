import { Color, Vector3 } from 'three';
import { blend, PALETTE } from '../../objects/src/kit/palette';
import {
  loftLoops,
  type PartBin,
  rod,
  rope,
  roundedRectangle,
  smoothstep,
  softBox,
} from '../../objects/src/kit/shapes';
import { v } from '../power-kit/plain';
import { ridgeAt, SPINE, TOWER } from './form';

/** Colors that bare metal takes on where it has been hot. */
const STRAW = new Color(0xa5793f);
const BRONZE = new Color(0x6a4432);
const PALE = blend(PALETTE.shellInside, PALETTE.linen, 0.25);

/** Heat has only one way out in thin air: it shines from these plates into the sky. */
export function addFins(parts: PartBin, count: number): void {
  const at = (u: number): Vector3 => SPINE.from.clone().lerp(SPINE.to, u);
  parts.add('hard', rod(at(-0.05), at(1), 0.12, 14), PALETTE.shellDark);
  // Legs stand on the straps of the hall below.
  for (const u of [0.18, 0.5, 0.82, 0.985]) {
    const { x, y, z } = at(u);
    for (const side of [-1, 1])
      parts.add(
        'hard',
        rod(v(x, y, z), v(x, ridgeAt(x) + 0.02, z + side * 0.62 + 0.15), 0.055, 9),
        PALETTE.fitting,
      );
    parts.add('hard', softBox([0.3, 0.34, 0.34], [x, y, z], 0.03), PALETTE.fitting);
    parts.add(
      'hard',
      softBox([0.26, 0.07, 1.5], [x, ridgeAt(x) + 0.05, z + 0.15], 0.02),
      PALETTE.fitting,
    );
  }
  // Two pipes bring the heat over from the furnace.
  for (const dz of [-0.34, 0.34])
    parts.add(
      'fittings',
      rope(
        [
          v(TOWER.x + TOWER.width / 2 - 0.1, 6.6, SPINE.from.z + dz * 1.4),
          v(TOWER.x + TOWER.width / 2 + 0.25, 6.58, SPINE.from.z + dz * 1.4),
          at(0.06).add(v(0, 0.14, dz * 0.62)),
          at(0.5).add(v(0, 0.14, dz * 0.62)),
          at(0.985).add(v(0, 0.14, dz * 0.62)),
        ],
        0.06,
        8,
      ),
      PALETTE.steel,
    );
  for (let i = 0; i < count; i += 1) {
    const u = 0.09 + (0.88 * i) / (count - 1);
    const height = 2.75 - 1.15 * (i / (count - 1)) ** 0.8;
    addFin(parts, at(u).add(v(0, 0.24, 0)), 1.72, height, 0.92);
  }
}

/** One plate: tubes between two sheets, pressed into shape and stiff by itself. */
function addFin(parts: PartBin, foot: Vector3, wide: number, tall: number, turn: number): void {
  const across = v(Math.cos(turn), 0, -Math.sin(turn));
  const out = v(Math.sin(turn), 0, Math.cos(turn));
  const place = (a: number, b: number, c: number): Vector3 =>
    foot
      .clone()
      .addScaledVector(across, a)
      .addScaledVector(out, c)
      .add(v(0, b, 0));
  const outline = roundedRectangle(wide, tall, 0.26, 6);
  const ring = (inset: number, c: number): Vector3[] =>
    outline.map((p) =>
      place(p.x * (1 - (2 * inset) / wide), tall / 2 + 0.1 + p.y * (1 - (2 * inset) / tall), c),
    );
  const paint = (p: Vector3): Color => {
    const up = (p.y - foot.y) / tall;
    const hot = blend(BRONZE, STRAW, smoothstep(0.02, 0.2, up));
    return blend(hot, PALE, smoothstep(0.1, 0.52, up));
  };
  parts.add(
    'hard',
    loftLoops([ring(0.02, -0.035), ring(0, -0.015), ring(0, 0.015), ring(0.02, 0.035)], {
      capStart: true,
      capEnd: true,
    }),
    paint,
  );
  const tubes = 7;
  for (let i = 0; i < tubes; i += 1) {
    const a = ((i + 0.5) / tubes - 0.5) * (wide - 0.24);
    const levels = [0.12, 0.3, 0.5, 0.75, 1].map((s) => 0.1 + s * (tall - 0.16));
    for (const c of [-0.036, 0.036])
      parts.add(
        'hard',
        rope(
          levels.map((b) => place(a, b, c)),
          0.034,
          5,
        ),
        paint,
      );
  }
  // A dark header at its foot, bolted to the spine.
  parts.add(
    'hard',
    rod(place(-wide / 2 + 0.06, 0.1, 0), place(wide / 2 - 0.06, 0.1, 0), 0.085, 10),
    PALETTE.fitting,
  );
  parts.add(
    'hard',
    softBox([0.24, 0.3, 0.3], [foot.x, foot.y - 0.06, foot.z], 0.02),
    PALETTE.shellDark,
  );
}
