import { ExtrudeGeometry, Shape, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { hexagon, stud } from '../../kit/hard-space';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  chamferedOutline,
  gridSurface,
  lerp,
  loftLoops,
  type PartBin,
  rod,
  rope,
  softBox,
} from '../../kit/shapes';
import { ballastBag, boxLoop, contactShade, sweepFrames } from '../../kit/soft-parts';
import { thinTube, v } from '../../../../buildings/power-kit/plain';
import { GUYS_AT, LENGTHS, LOW_GUYS_AT, MAST_TOP, PIN, widthAt } from './form';

const X = v(1, 0, 0);
const Z = v(0, 0, 1);

/** An upright length with cut corners. */
const upright = (from: number, to: number, width: number, chamfer = 0.09) =>
  sweepFrames(
    [from, to].map((y) => ({ origin: v(0, y, 0), side: X, up: Z })),
    chamferedOutline(width, width, chamfer),
  );

export function addMast(parts: PartBin): void {
  for (const { from, to, width } of LENGTHS)
    parts.add('hard', upright(from, to + 0.05, width), PALETTE.shellDark);
  for (const { to, width } of LENGTHS.slice(0, 3)) addSleeve(parts, to, 0.42, width + 0.13);
  addSleeve(parts, GUYS_AT, 0.2, widthAt(GUYS_AT) + 0.12);
  addSleeve(parts, LOW_GUYS_AT, 0.17, widthAt(LOW_GUYS_AT) + 0.12);
  addPegs(parts);
}

/** The bolted sleeve of the family, which grips both lengths. */
export function addSleeve(parts: PartBin, y: number, half: number, width: number): void {
  parts.add('hard', upright(y - half, y + half, width), PALETTE.fitting);
  for (const shift of [-0.62, 0.62])
    for (const out of [X, X.clone().negate(), Z, Z.clone().negate()])
      for (const aside of y > 3 ? [0] : [-0.24, 0.24]) {
        const at = v(0, y + half * shift, 0)
          .addScaledVector(out, width / 2 - 0.002)
          .addScaledVector(out.clone().cross(v(0, 1, 0)), aside * width);
        parts.add('fittings', hexagon(at, out, 0.034, 0.03), PALETTE.steel);
      }
}

/** Pegs to climb, left and right in turn. Hands have worn the lowest ones. */
function addPegs(parts: PartBin): void {
  let side = 1;
  for (let y = 2.3; y < MAST_TOP - 0.7; y += 0.36) {
    side = -side;
    const isClear =
      LENGTHS.every(({ to }) => Math.abs(to - y) > 0.5) &&
      Math.abs(GUYS_AT - y) > 0.3 &&
      Math.abs(LOW_GUYS_AT - y) > 0.26;
    if (!isClear) continue;
    const width = widthAt(y);
    const from = v(side * width * 0.24, y, -width / 2 + 0.01);
    const to = from.clone().add(v(side * 0.03, 0.012, -0.24));
    parts.add('hard', rod(from, to, 0.017, 7), y < 4 ? PALETTE.accent : PALETTE.fitting);
  }
}

/** A cheek of the heel, round around the pin, seen along the pin. */
function cheek(thickness: number): ExtrudeGeometry {
  const [head, foot, up] = [0.34, 0.78, PIN.y - 0.08];
  const shape = new Shape();
  shape.moveTo(-foot, 0);
  shape.lineTo(foot, 0);
  for (let i = 0; i <= 18; i += 1) {
    const angle = lerp(0.42, Math.PI - 0.42, i / 18);
    shape.lineTo(Math.cos(angle) * head, up + Math.sin(angle) * head);
  }
  shape.closePath();
  const bevel = 0.015;
  return new ExtrudeGeometry(shape, {
    depth: thickness - bevel * 2,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
  }).translate(0, 0.08, bevel - thickness / 2) as ExtrudeGeometry;
}

/** Top of the bed below the heel. */
const BED_TOP = 0.03;

/** The heel: a pin between two cheeks, on a plate that bags hold down. */
export function addHeel(parts: PartBin, footing: Footing): void {
  const isLaid = footing !== 'deck';
  parts.add('hard', softBox([2.5, 0.14, 2.3], [0, 0.03, 0], 0.03, [0, 0, 0], 2), PALETTE.shellDark);
  // It lies on a bed that goes down as deep as the walls around it.
  if (isLaid)
    parts.add(
      'hard',
      softBox([2.9, 1.28, 4.1], [0, BED_TOP - 0.64, 0], 0.03),
      blend(shade(PALETTE.shellDark, 0.8), PALETTE.canvasSoil, 0.34),
    );
  if (!isLaid) contactShade(parts, boxLoop(v(0, 0, 0), 2.5, 2.3, 0.05));
  for (const side of [-1, 1]) {
    parts.add('hard', cheek(0.09).translate(0, 0, side * 0.52), PALETTE.fitting);
    const face = PIN.clone().setZ(side * 0.565);
    parts.add('fittings', stud(face, v(0, 0, side), 0.19, 0.03, 28), PALETTE.steel);
    // Ribs brace the cheeks against a side wind.
    for (const x of [-0.46, 0.46])
      parts.add(
        'hard',
        softBox([0.05, 0.42, 0.34], [x, 0.28, side * 0.72], 0.012, [side * 0.42, 0, 0]),
        PALETTE.fitting,
      );
  }
  for (const [x, z] of [
    [-1.02, -0.92],
    [1.02, -0.92],
    [-1.02, 0.92],
    [1.02, 0.92],
  ] as const) {
    parts.add('fittings', stud(v(x, 0.099, z), v(0, 1, 0), 0.12, 0.02, 20), PALETTE.steel);
    parts.add('fittings', hexagon(v(x, 0.118, z), v(0, 1, 0), 0.075, 0.07), PALETTE.steel);
  }
  parts.add(
    'fittings',
    rod(PIN.clone().setZ(-0.64), PIN.clone().setZ(0.68), 0.085, 24),
    PALETTE.steel,
  );
  parts.add('fittings', hexagon(PIN.clone().setZ(-0.63), v(0, 0, -1), 0.13, 0.07), PALETTE.steel);
  // The cotter that nobody may forget.
  const cotter = Array.from({ length: 17 }, (_, i) => {
    const angle = (i / 16) * Math.PI * 2;
    return v(Math.sin(angle) * 0.07, PIN.y - 0.12 + Math.cos(angle) * 0.12, 0.655);
  });
  parts.add('fittings', rope(cotter, 0.011, 6), PALETTE.accent);
  // The shoe rounds off the end, so that the mast can swing down.
  parts.add('hard', rod(PIN.clone().setZ(-0.44), PIN.clone().setZ(0.44), 0.4, 36), PALETTE.fitting);
  addSleeve(parts, 1.62, 0.32, 0.9);
  if (!isLaid) return;
  const bags = [
    [v(-0.95, 0, 1.5), v(0.85, 0, 1.62), v(0, 0, 1)],
    [v(0.9, 0, -1.56), v(-0.9, 0, -1.5), v(0, 0, -1)],
  ] as const;
  bags.forEach(([from, to, outward], i) =>
    ballastBag(parts, footing, {
      from,
      to,
      outward,
      depthMeters: 0.62,
      heightMeters: 0.42,
      detail: 0.36,
      seed: i * 2.7 + 1,
      tone: 1 - i * 0.06,
      collar: false,
      groundAt: () => BED_TOP,
    }),
  );
}

/** The middle of the pole, from the mast to its end. It hangs a little under its own weight. */
export const poleAt = (end: Vector3): ((share: number) => Vector3) => {
  const from = v(0.42, 1.28, 0);
  return (share) =>
    from
      .clone()
      .lerp(end, share)
      .add(v(0, -0.12 * Math.sin(Math.PI * share), 0));
};

/**
 * The pole that raised it. While the mast lay on the ground, this pole stood upright and gave the
 * winch a lever. When the mast came up, the pole went down, and it still ties the main guys.
 */
export function addGinPole(parts: PartBin, end: Vector3): void {
  const at = poleAt(end);
  const side = Z;
  const along = end.clone().sub(at(0)).normalize();
  const up = side.clone().cross(along).normalize();
  parts.add(
    'hard',
    sweepFrames(
      Array.from({ length: 9 }, (_, i) => ({ origin: at(i / 8), side, up })),
      chamferedOutline(0.26, 0.3, 0.05),
    ),
    PALETTE.shellDark,
  );
  for (const share of [0.045, 0.52, 0.965])
    parts.add(
      'hard',
      sweepFrames(
        [-0.02, 0.02].map((d) => ({ origin: at(share + d), side, up })),
        chamferedOutline(0.34, 0.38, 0.05),
      ),
      PALETTE.fitting,
    );
}

/** Where the lamp at the foot shines from: on an arm over the steps, higher than a head. */
const FOOT_LAMP = v(-1.02, 3.05, 0);

/** Who climbs at night has to see the steps and the lowest peg. Returns the place of the light. */
export function addFootLamp(parts: PartBin): Vector3 {
  const { x, y } = FOOT_LAMP;
  const wall = -widthAt(y) / 2;
  parts.add('hard', softBox([0.05, 0.34, 0.16], [wall - 0.02, y, 0], 0.012), PALETTE.fitting);
  for (const [from, to, thick] of [
    [v(wall, y + 0.12, 0), v(x, y + 0.2, 0), 0.026],
    [v(wall, y - 0.12, 0), v(x + 0.24, y + 0.17, 0), 0.016],
  ] as const)
    parts.add('hard', rod(from, to, thick, 8), PALETTE.fitting);
  const ring = (radius: number, up: number): Vector3[] =>
    Array.from({ length: 14 }, (_, i) => {
      const angle = (i / 14) * Math.PI * 2;
      return v(x + Math.cos(angle) * radius, y + up, Math.sin(angle) * radius);
    });
  parts.add(
    'hard',
    loftLoops(
      [ring(0.05, 0.27), ring(0.08, 0.2), ring(0.21, 0.03), ring(0.21, 0), ring(0.17, 0.01)],
      { capStart: true },
    ),
    PALETTE.shell,
  );
  parts.add('glow', rod(v(x, y - 0.035, 0), v(x, y + 0.04, 0), 0.155, 14), PALETTE.linen);
  return v(x, y - 0.06, 0);
}

/** Power comes down the back of the mast in one thick cable, held at even steps. */
export function addRiser(parts: PartBin): void {
  const spot = (y: number): Vector3 => v(widthAt(y) / 2 + 0.05, y, -0.09);
  const path = Array.from({ length: 34 }, (_, i) => {
    const y = lerp(MAST_TOP - 0.1, 1.35, i / 33);
    const isSleeve =
      LENGTHS.some(({ to }) => Math.abs(to - y) < 0.7) ||
      [GUYS_AT, LOW_GUYS_AT].some((at) => Math.abs(at - y) < 0.45) ||
      y < 2.4;
    return spot(y).add(v(isSleeve ? 0.09 : 0, 0, 0));
  });
  parts.add('hard', rope(path, 0.042, 8), PALETTE.rubber);
  for (let y = 3; y < MAST_TOP; y += 1.55) {
    if (LENGTHS.some(({ to }) => Math.abs(to - y) < 0.7)) continue;
    parts.add(
      'hard',
      softBox([0.1, 0.07, 0.15], [spot(y).x - 0.01, y, -0.09], 0.012),
      PALETTE.steel,
    );
  }
}

/**
 * A seat of webbing on a line: the lift of whoever oils the bearing. Until then it hangs from a peg
 * high up on the mast, where the wind cannot swing it against anybody.
 */
export function addSeat(parts: PartBin, block: Vector3): void {
  const knot = v(0.12, 5.05, -widthAt(5) / 2 - 0.3);
  parts.add(
    'canvas',
    thinTube([knot.clone().add(v(0, -0.02, 0)), v(0.12, 5.2, -widthAt(5) / 2 + 0.02)], 0.014, 5),
    PALETTE.webbing,
  );
  parts.add('canvas', thinTube([block, knot], 0.012, 5), PALETTE.rope);
  parts.add('fittings', rod(knot.clone().add(v(0, -0.05, 0)), knot, 0.03, 10), PALETTE.steel);
  // The sling hangs open, as it does without anybody in it.
  const steps = 16;
  const rows = [-0.17, -0.09, 0, 0.09, 0.17].map((z) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const s = (i / steps) * 2 - 1;
      const down = 0.68 * (1 - Math.abs(s) ** 2.4) + 0.02 * Math.cos(z * 14);
      const aside = 0.25 * Math.sign(s) * Math.sin(Math.PI * Math.abs(s)) ** 0.7;
      return knot.clone().add(v(aside, -0.05 - down, z * (1 - 0.86 * Math.abs(s) ** 3)));
    }),
  );
  parts.add('canvas', gridSurface(rows), shade(PALETTE.canvas, 0.94));
}
