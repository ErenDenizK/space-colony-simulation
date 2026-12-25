import { CatmullRomCurve3, Vector3 } from 'three';
import { slattedDeck } from '../../kit/hard-parts';
import { PALETTE, shade } from '../../kit/palette';
import {
  button,
  chamferedOutline,
  loftLoops,
  type PartBin,
  rod,
  rope,
  softBox,
} from '../../kit/shapes';
import { sweepFrames } from '../../kit/soft-parts';
import {
  AXLE_HEIGHT,
  BED,
  CAB,
  CAB_FRONT,
  DOOR,
  FRONT_AXLE,
  REAR_AXLE,
  roundCorners,
  TRACK_HALF,
  WHEEL,
} from './form';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const RAIL = { z: 0.56, y: 0.8, height: 0.14 } as const;

/** A bar of one section along a path; `side` is the direction of its width. */
function bar(path: Vector3[], side: Vector3, width: number, height: (t: number) => number) {
  // Swept in two halves would show a seam, so the taper is applied to the frames themselves.
  const frames = path.map((origin, i) => {
    const before = path[Math.max(0, i - 1)]!;
    const after = path[Math.min(path.length - 1, i + 1)]!;
    const along = after.clone().sub(before).normalize();
    return {
      origin,
      side,
      up: along
        .clone()
        .cross(side)
        .normalize()
        .multiplyScalar(height(i / (path.length - 1))),
    };
  });
  return sweepFrames(
    frames,
    chamferedOutline(width, 1, 0.012).map(([a, b]) => [a, b]),
  );
}

export function addChassis(parts: PartBin): void {
  const [back, front] = [BED.back + 0.02, CAB_FRONT - 0.08];
  for (const side of [-1, 1]) {
    parts.add(
      'hard',
      softBox(
        [front - back, RAIL.height, 0.09],
        [(front + back) / 2, RAIL.y, side * RAIL.z],
        0.016,
        [0, 0, 0],
        1,
      ),
      PALETTE.shellDark,
    );
    // Rubber blocks carry the crate and the bed, so that the frame may twist below them.
    for (const x of [-2.1, -0.8, 0.4, 1.35, 2.15])
      parts.add(
        'hard',
        softBox([0.16, 0.07, 0.13], [x, 0.9, side * RAIL.z], 0.012),
        PALETTE.rubber,
      );
  }
  for (const x of [REAR_AXLE + 0.82, FRONT_AXLE - 0.82, REAR_AXLE + 0.12, FRONT_AXLE - 0.12])
    parts.add('hard', rod(v(x, 0.78, -0.72), v(x, 0.78, 0.72), 0.045, 12), PALETTE.fitting);
  // The batteries hang low between the axles.
  parts.add(
    'hard',
    softBox([1.28, 0.32, 0.92], [0.22, 0.62, 0], 0.06, [0, 0, 0], 2),
    PALETTE.shell,
  );
  for (const x of [-0.2, 0.64])
    parts.add(
      'hard',
      softBox([0.06, 0.35, 0.96], [x, 0.62, 0], 0.02, [0, 0, 0], 1),
      PALETTE.shellDark,
    );
}

export interface Corner {
  x: number;
  /** +1 for the door side. */
  side: 1 | -1;
  /** Turn of the wheel around its upright, in radians. */
  steer: number;
}

/** Trailing arm, spring, upright, and mudguard of one wheel. */
export function addSuspension(parts: PartBin, corner: Corner, wear: number): void {
  const { x, side, steer } = corner;
  // The front arms lead and the rear arms trail, so their pivots share the middle of the frame.
  const inward = x > 0 ? -1 : 1;
  const pivot = v(x + inward * 0.82, 0.76, side * 0.76);
  const carrier = v(x, AXLE_HEIGHT, side * (TRACK_HALF - 0.375));
  const out = v(0, 0, 1);
  const arm = roundCorners([
    { at: pivot, radius: 0 },
    { at: v(x + inward * 0.42, 0.64, side * 0.8), radius: 0.24 },
    { at: v(x + inward * 0.1, AXLE_HEIGHT - 0.02, carrier.z), radius: 0.12 },
    { at: carrier.clone().setY(AXLE_HEIGHT - 0.02), radius: 0 },
  ]);
  parts.add(
    'hard',
    bar(arm, out, 0.075, (t) => 0.12 + 0.05 * Math.sin(Math.PI * Math.min(1, t * 1.15))),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    rod(pivot.clone().setZ(side * 0.62), pivot.clone().setZ(side * 0.83), 0.085, 24),
    PALETTE.fitting,
  );
  parts.add(
    'fittings',
    button(pivot.clone().setZ(side * 0.828), v(0, 0, side), 0.042, 0.02, 6),
    PALETTE.steel,
  );
  // The upright: a forged ring that holds the motor, on a pin around which the wheel is steered.
  const ring = (r: number, z: number): Vector3[] =>
    Array.from({ length: 28 }, (_, i) => {
      const angle = (i / 28) * Math.PI * 2;
      return v(x + Math.cos(angle) * r, AXLE_HEIGHT + Math.sin(angle) * r, carrier.z + side * z);
    });
  parts.add(
    'hard',
    loftLoops(
      [
        ring(0.07, -0.058),
        ring(0.092, -0.056),
        ring(0.1, -0.046),
        ring(0.1, 0.046),
        ring(0.092, 0.056),
        ring(0.06, 0.056),
      ],
      { capStart: true },
    ),
    PALETTE.shellDark,
  );
  parts.add(
    'hard',
    rod(v(x, AXLE_HEIGHT - 0.15, carrier.z), v(x, AXLE_HEIGHT + 0.17, carrier.z), 0.042, 20),
    PALETTE.shellDark,
  );
  for (const [y, up] of [
    [AXLE_HEIGHT + 0.168, 1],
    [AXLE_HEIGHT - 0.148, -1],
  ] as const)
    parts.add('fittings', button(v(x, y, carrier.z), v(0, up, 0), 0.03, 0.02, 6), PALETTE.steel);
  addSpring(parts, corner, inward);
  // Current for the motor, with enough slack to steer and to bounce.
  parts.add(
    'hard',
    rope(
      new CatmullRomCurve3([
        v(x + inward * 0.09, AXLE_HEIGHT + 0.08, side * (TRACK_HALF - 0.21)),
        v(x + inward * 0.13, AXLE_HEIGHT + 0.15, side * (TRACK_HALF - 0.29)),
        v(x + inward * 0.2, AXLE_HEIGHT + 0.12, side * 0.93),
        v(x + inward * 0.27, AXLE_HEIGHT + 0.16, side * 0.76),
        v(x + inward * 0.3, 0.8, side * 0.6),
      ]).getSpacedPoints(20),
      0.012,
      7,
    ),
    PALETTE.rubber,
  );
  addGuard(parts, v(x, AXLE_HEIGHT, side * TRACK_HALF), side, steer, inward, wear);
}

/** Spring and damper, from the arm up to a bracket that reaches out from the frame. */
function addSpring(parts: PartBin, { x, side }: Corner, inward: number): void {
  // In front it leans forward, under the raised edge of the cab, where one can see it work.
  const isFront = x > 0;
  const low = v(x + inward * 0.1, AXLE_HEIGHT + 0.045, side * 0.84);
  const high = v(x - inward * (isFront ? 0.07 : 0.03), isFront ? 0.93 : 0.875, side * 0.82);
  const along = high.clone().sub(low);
  const point = (t: number): Vector3 => low.clone().addScaledVector(along, t);
  parts.add('fittings', rod(low, point(0.6), 0.032, 14), PALETTE.fitting);
  parts.add('fittings', rod(point(0.5), high, 0.016, 10), PALETTE.steel);
  for (const t of [0.13, 0.9])
    parts.add('hard', rod(point(t - 0.025), point(t + 0.025), 0.078, 24), PALETTE.shellDark);
  const axis = along.clone().normalize();
  const a = axis
    .clone()
    .cross(v(0, 0, 1))
    .normalize();
  const b = axis.clone().cross(a);
  const turns = 4;
  const count = turns * 13;
  parts.add(
    'fittings',
    rope(
      Array.from({ length: count + 1 }, (_, i) => {
        const angle = (i / count) * turns * Math.PI * 2;
        return point(0.165 + (i / count) * 0.7)
          .addScaledVector(a, Math.cos(angle) * 0.06)
          .addScaledVector(b, Math.sin(angle) * 0.06);
      }),
      0.0125,
      5,
    ),
    PALETTE.accent.clone().lerp(PALETTE.steel, 0.75),
  );
  // The pins at both ends, and the bracket on the frame.
  for (const end of [low, high])
    parts.add(
      'fittings',
      rod(end.clone().setZ(end.z - 0.055), end.clone().setZ(end.z + 0.055), 0.021, 12),
      PALETTE.steel,
    );
  for (const z of [-0.05, 0.05])
    parts.add(
      'hard',
      softBox([0.075, 0.1, 0.018], [high.x, high.y - 0.02, high.z + z], 0.0085),
      PALETTE.shellDark,
    );
  const from = side * (RAIL.z + 0.03);
  const to = high.z - side * 0.05;
  parts.add(
    'hard',
    softBox(
      [0.075, 0.06, Math.abs(to - from)],
      [Math.min(high.x, CAB_FRONT - 0.12), high.y - 0.045, (from + to) / 2],
      0.014,
    ),
    PALETTE.shellDark,
  );
}

/** A rolled sheet over the wheel. It is held by the upright, so it follows spring and steering. */
function addGuard(
  parts: PartBin,
  center: Vector3,
  side: 1 | -1,
  steer: number,
  inward: number,
  wear: number,
): void {
  const radius = WHEEL.radius + 0.075;
  const width = WHEEL.width + 0.07;
  const across = v(0, 0, 1).applyAxisAngle(v(0, 1, 0), steer);
  const ahead = v(1, 0, 0).applyAxisAngle(v(0, 1, 0), steer);
  // Longer toward the middle, where the cab and the people are.
  const [from, to] = [-1.02, 1.04];
  const onArc = (angle: number, r = radius): Vector3 =>
    center
      .clone()
      .addScaledVector(ahead, Math.sin(angle) * inward * r)
      .add(v(0, Math.cos(angle) * r, 0));
  const steps = 26;
  const frames = Array.from({ length: steps + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / steps;
    const origin = onArc(angle);
    return { origin, side: across, up: origin.clone().sub(center).normalize() };
  });
  const w = width / 2;
  const t = 0.012;
  parts.add(
    'hard',
    sweepFrames(frames, [
      [-w + 0.01, t],
      [w - 0.01, t],
      [w - 0.01, -0.002],
      [-w + 0.01, -0.002],
    ]),
    (p) => shade(PALETTE.shell, p.distanceTo(center) > radius ? 1 : 0.85),
  );
  // Both edges are rolled over a wire, which makes a thin sheet stiff. Stones rub them bright.
  const rolled = shade(PALETTE.shell, 1.12 + wear * 0.4);
  const bead = 0.0135;
  for (const edge of [-1, 1])
    parts.add(
      'hard',
      rope(
        frames.map(({ origin, up }) =>
          origin
            .clone()
            .addScaledVector(up, t - bead)
            .addScaledVector(across, edge * (w - 0.004)),
        ),
        bead,
        7,
      ),
      rolled,
    );
  for (const { origin, up } of [frames[0]!, frames.at(-1)!]) {
    const middle = origin.clone().addScaledVector(up, t - bead);
    const reach = across.clone().multiplyScalar(w + 0.008);
    parts.add(
      'hard',
      rod(middle.clone().sub(reach), middle.clone().add(reach), bead + 0.001, 12),
      rolled,
    );
  }
  // Two stays rise from the upright. Each ends in a bracket that follows the sheet.
  for (const angle of [-0.62, 0.62]) {
    const up = onArc(angle).sub(center).normalize();
    const along = up.clone().cross(across).normalize();
    const z = -side * (w - 0.07);
    const top = onArc(angle, radius - 0.02).addScaledVector(across, z);
    const foot = center
      .clone()
      .addScaledVector(across, -side * 0.345)
      .addScaledVector(ahead, Math.sign(angle) * inward * 0.05)
      .add(v(0, 0.12, 0));
    parts.add(
      'hard',
      rope(
        roundCorners([
          { at: foot, radius: 0 },
          {
            at: onArc(angle, radius * 0.72).addScaledVector(across, -side * 0.27),
            radius: 0.12,
          },
          { at: top, radius: 0 },
        ]),
        0.0155,
        7,
      ),
      PALETTE.shellDark,
    );
    const bracket = sweepFrames(
      [-0.055, 0, 0.055].map((d) => ({
        origin: onArc(angle + d / radius, radius - 0.016).addScaledVector(across, z),
        side: across,
        up,
      })),
      chamferedOutline(0.075, 0.026, 0.006),
    );
    parts.add('hard', bracket, PALETTE.shellDark);
    for (const d of [-0.034, 0.034])
      parts.add(
        'fittings',
        button(
          onArc(angle, radius + t - 0.001)
            .addScaledVector(across, z)
            .addScaledVector(along, d),
          up,
          0.013,
          0.009,
          6,
        ),
        PALETTE.steel,
      );
  }
}

/**
 * Two treads between two cheeks that turn on pins under the sill. Folded, they lie flat below the
 * frame, where the latch catches the lower tread. Ochre, because it is what a person looks for.
 */
export function addStep(parts: PartBin): void {
  // The cheeks continue the upright edges of the pressed field in the door leaf.
  const x = DOOR.x;
  const width = DOOR.width - 0.268;
  const pin = v(0, 0.845, CAB.depth / 2 - 0.075);
  const end = v(0, 0.32, CAB.depth / 2 + 0.2);
  const lean = (y: number): number => pin.z + ((end.z - pin.z) * (pin.y - y)) / (pin.y - end.y);
  const treads = [0.62, 0.36].map((y) => ({ y, z: lean(y) + 0.015 }));
  for (const { y, z } of treads)
    slattedDeck(parts, {
      at: { position: [x, y, z] },
      width: width - 0.03,
      depth: 0.24,
      pitch: 0.082,
      thickness: 0.04,
      innerRadius: 0.02,
      outerRadius: 0.05,
      sideRim: 0.03,
      endRim: 0.028,
      framePaint: PALETTE.accent,
    } as Parameters<typeof slattedDeck>[1]);
  const slope = end.clone().sub(pin).normalize();
  for (const side of [-1, 1]) {
    const cx = x + side * (width / 2);
    parts.add(
      'hard',
      bar(
        [-0.03, 0.2, 0.4, pin.distanceTo(end)].map((d) =>
          pin.clone().addScaledVector(slope, d).setX(cx),
        ),
        v(1, 0, 0),
        0.026,
        () => 0.062,
      ),
      PALETTE.accent,
    );
    // The eye of the cheek turns between two plates that hang from the sill.
    parts.add(
      'hard',
      rod(v(cx - 0.018, pin.y, pin.z), v(cx + 0.018, pin.y, pin.z), 0.043, 28),
      PALETTE.accent,
    );
    for (const z of [-0.032, 0.032])
      parts.add(
        'hard',
        softBox([0.016, 0.13, 0.1], [cx + z, pin.y + 0.022, pin.z], 0.0078),
        PALETTE.shellDark,
      );
    parts.add(
      'fittings',
      rod(v(cx - 0.052, pin.y, pin.z), v(cx + 0.052, pin.y, pin.z), 0.014, 12),
      PALETTE.steel,
    );
    parts.add(
      'fittings',
      button(v(cx + side * 0.04, pin.y, pin.z), v(side, 0, 0), 0.026, 0.012, 6),
      PALETTE.steel,
    );
    for (const { y } of treads)
      parts.add(
        'fittings',
        button(v(cx + side * 0.012, y - 0.02, lean(y - 0.02)), v(side, 0, 0), 0.014, 0.009, 6),
        PALETTE.steel,
      );
    // A folding stay takes the pull and breaks upward at its middle when the steps swing up.
    const low = v(cx - side * 0.024, 0.52, lean(0.52));
    const high = v(cx - side * 0.024, 0.75, RAIL.z + 0.07);
    const knee = low
      .clone()
      .lerp(high, 0.5)
      .add(v(-side * 0.012, 0.01, 0));
    parts.add('fittings', rod(low, knee, 0.0095, 8), PALETTE.steel);
    parts.add(
      'fittings',
      rod(knee.clone().add(v(-side * 0.004, 0, 0)), high, 0.0095, 8),
      PALETTE.steel,
    );
    for (const at of [low, knee, high])
      parts.add(
        'fittings',
        rod(at.clone().add(v(-0.018, 0, 0)), at.clone().add(v(0.018, 0, 0)), 0.017, 14),
        PALETTE.fitting,
      );
  }
  // The latch hangs beside the hinge: a sprung hook with an ochre pull, for the raised steps.
  const lx = x - width / 2 - 0.13;
  parts.add(
    'hard',
    softBox([0.07, 0.1, 0.06], [lx, pin.y + 0.03, pin.z + 0.01], 0.014),
    PALETTE.shellDark,
  );
  parts.add(
    'fittings',
    rope(
      roundCorners([
        { at: v(lx, pin.y, pin.z + 0.01), radius: 0 },
        { at: v(lx, pin.y - 0.1, pin.z + 0.01), radius: 0.025 },
        { at: v(lx, pin.y - 0.1, pin.z + 0.06), radius: 0.02 },
        { at: v(lx, pin.y - 0.06, pin.z + 0.06), radius: 0 },
      ]),
      0.009,
      8,
    ),
    PALETTE.steel,
  );
  parts.add(
    'grip',
    rod(
      v(lx - 0.04, pin.y + 0.03, pin.z + 0.05),
      v(lx + 0.04, pin.y + 0.03, pin.z + 0.05),
      0.013,
      12,
    ),
    PALETTE.accent,
  );
}

/** The hook at the tail, on a drawbar between the rails. */
export function addTowHook(parts: PartBin): void {
  const x = BED.back - 0.02;
  parts.add(
    'hard',
    softBox([0.3, 0.1, 0.12], [x - 0.02, 0.74, 0], 0.02, [0, 0, 0], 1),
    PALETTE.shellDark,
  );
  parts.add(
    'hard',
    softBox([0.1, 0.16, 1.24], [BED.back + 0.03, 0.8, 0], 0.02, [0, 0, 0], 1),
    PALETTE.shellDark,
  );
  parts.add(
    'hard',
    softBox([0.05, 0.19, 0.2], [x - 0.16, 0.74, 0], 0.018, [0, 0, 0], 1),
    PALETTE.fitting,
  );
  for (const y of [-0.06, 0.06])
    for (const z of [-0.065, 0.065])
      parts.add(
        'fittings',
        button(v(x - 0.184, 0.74 + y, z), v(-1, 0, 0), 0.015, 0.012, 6),
        PALETTE.steel,
      );
  const hook = roundCorners([
    { at: v(x - 0.18, 0.76, 0), radius: 0 },
    { at: v(x - 0.38, 0.77, 0), radius: 0.08 },
    { at: v(x - 0.4, 0.63, 0), radius: 0.085 },
    { at: v(x - 0.25, 0.62, 0), radius: 0.05 },
    { at: v(x - 0.24, 0.69, 0), radius: 0 },
  ]);
  parts.add(
    'fittings',
    rope(hook, (t) => 0.029 - 0.013 * t ** 3, 14),
    PALETTE.steel,
  );
  // The latch that keeps the ring in the hook: a hand opens it.
  parts.add('grip', rod(v(x - 0.245, 0.685, 0), v(x - 0.235, 0.76, 0), 0.012, 12), PALETTE.accent);
}
