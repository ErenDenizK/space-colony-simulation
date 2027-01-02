import { Vector3 } from 'three';
import type { Footing } from '../../contract';
import { crateShell, grabRail, lampStrip, pressureGauge, radiator } from '../../kit/hard-parts';
import { PALETTE, wornEdges } from '../../kit/palette';
import { loftLoops, type PartBin, rod, rope, roundedRectangle, softBox } from '../../kit/shapes';
import {
  ballastBag,
  boxLoop,
  contactShade,
  groundAnchor,
  stay,
  strap,
  type StrapRing,
} from '../../kit/soft-parts';
import { gland } from '../antenna/gland';
import { smooth } from '../antenna/mast';
import { v } from '../../../../buildings/power-kit/plain';
import { cableBox } from '../../kit/yard';
import { ANCHOR_METERS, ANCHOR_TOP, CRATE, GUYS_AT, LOW_GUYS_AT, widthAt } from './form';
import { poleAt } from './mast';

/** End of the pole that raised the mast, where the main guys and the winch line meet. */
export const POLE_END = v(CRATE.x - CRATE.width / 2 - 0.55, 0.78, 0);

const eyeAt = (y: number, out: Vector3): Vector3 =>
  v(0, y, 0).addScaledVector(out, widthAt(y) / 2 + 0.13);

/** Guys on two levels, to three anchors and to the pole. */
export function addGuys(parts: PartBin, footing: Footing): void {
  // Blocks as deep as these take a ring like the one in a deck. Its plate lies on top of them.
  const top = footing === 'deck' ? 0 : ANCHOR_TOP + 0.04;
  for (const out of [v(-1, 0, 0), v(0, 0, 1), v(0, 0, -1)]) {
    const at = out.clone().multiplyScalar(ANCHOR_METERS);
    const across = out.clone().cross(v(0, 1, 0));
    for (const [y, shift] of [
      [GUYS_AT, 0.16],
      [LOW_GUYS_AT, -0.16],
    ] as const) {
      const eye = eyeAt(y, out);
      parts.add('hard', softBox([0.09, 0.2, 0.09], eye.toArray(), 0.02), PALETTE.fitting);
      const place = at
        .clone()
        .addScaledVector(out, shift * 2.4)
        .setY(top);
      const ring = groundAnchor(parts, 'deck', {
        at: place,
        pull: eye.clone().sub(place).normalize(),
        across,
        groundAt: () => top,
        detail: 0.3,
      });
      stay(parts, eye, ring, { radiusMeters: 0.019, screwMeters: 1.3 + shift, detail: 0.45 });
    }
  }
  for (const [y, shift] of [
    [GUYS_AT, 0.07],
    [LOW_GUYS_AT, -0.07],
  ] as const) {
    const eye = eyeAt(y, v(1, 0, 0));
    parts.add('hard', softBox([0.09, 0.2, 0.09], eye.toArray(), 0.02), PALETTE.fitting);
    const ring: StrapRing = {
      center: POLE_END.clone().add(v(-0.18 + shift * 2, 0.22, shift)),
      across: v(0, 0, 1),
      wireRadius: 0.014,
    };
    stay(parts, eye, ring, { radiusMeters: 0.019, screwMeters: 0, detail: 0.6 });
  }
}

/** The crate that brought mast and blades. It keeps the power now, and its weight holds the pole. */
export function addCrate(parts: PartBin, footing: Footing): { status: Vector3; hood: Vector3 } {
  const { x, z, width, height, depth, lift } = CRATE;
  const y = lift + height / 2;
  crateShell(parts, {
    at: { position: [x, y, z] },
    width,
    height,
    depth,
    radius: 0.28,
    front: 'open',
    back: 'closed',
    recess: 0.62,
    bulkhead: { at: 0.5 },
    hoops: [-2.1, 1.7],
  });
  const front = z + depth / 2;
  // The lid hangs open above the switches.
  const tilt = 0.24;
  const lid = (out: number, up: number): Vector3[] =>
    roundedRectangle(width - 0.02 + out * 2, height + out * 2, 0.26 + out, 5).map((p) => {
      const reach = p.y + height / 2;
      return v(
        x + p.x,
        lift + height + 0.03 + reach * Math.sin(tilt) + up * Math.cos(tilt),
        front - 0.02 + reach * Math.cos(tilt) - up * Math.sin(tilt),
      );
    });
  parts.add(
    'hard',
    loftLoops(
      [
        lid(-0.16, 0.035),
        lid(-0.12, 0),
        lid(0, 0),
        lid(0.012, 0.05),
        lid(-0.02, 0.09),
        lid(-0.16, 0.095),
      ],
      {
        capStart: true,
        capEnd: true,
      },
    ),
    (_p, n) => (n.y < -0.4 ? PALETTE.shellInside : n.y < 0.55 ? PALETTE.shellDark : PALETTE.shell),
  );
  for (const side of [-1, 1])
    parts.add(
      'fittings',
      rod(
        v(x + side * (width / 2 - 0.1), lift + height - 0.42, front - 0.05),
        v(x + side * (width / 2 - 0.1), lift + height + 0.22, front + 0.86),
        0.018,
        9,
      ),
      PALETTE.steel,
    );
  // Switches and dials on the plate behind it.
  const plate = front - 0.5;
  for (const [dx, dy, w, h] of [
    [-0.42, 0.1, 0.56, 0.86],
    [0.36, 0.26, 0.72, 0.52],
  ] as const)
    parts.add(
      'bay',
      softBox([w, h, 0.09], [x + dx, y + dy, plate + 0.04], 0.02),
      wornEdges(PALETTE.shell),
    );
  pressureGauge(parts, {
    at: { position: [x + 0.2, y + 0.3, plate + 0.085] },
    radius: 0.11,
    reading: 0.7,
    groups: { hard: 'bay' },
  });
  pressureGauge(parts, {
    at: { position: [x + 0.52, y + 0.3, plate + 0.085] },
    radius: 0.11,
    reading: 0.55,
    groups: { hard: 'bay' },
  });
  // Spare battens and a coil of line: nobody else stores them.
  for (const [i, dx] of [0.62, 0.54, 0.47].entries())
    parts.add(
      'bay',
      rod(
        v(x + dx, lift + 0.16, plate + 0.3 - i * 0.05),
        v(x + dx - 0.04, y - 0.02, plate + 0.1),
        0.022,
        8,
      ),
      PALETTE.shellDark,
    );
  const coil = Array.from({ length: 61 }, (_, i) => {
    const angle = (i / 14) * Math.PI * 2;
    return v(
      x + 0.08 + Math.cos(angle) * 0.17,
      lift + 0.18 + i * 0.0022,
      plate + 0.26 + Math.sin(angle) * 0.15,
    );
  });
  parts.add('bay', rope(coil, 0.017, 6), PALETTE.rope);
  // The brake: pulled down, it stops the rotor.
  parts.add(
    'fittings',
    rod(v(x - 0.42, y + 0.1, plate + 0.08), v(x - 0.42, y + 0.1, plate + 0.17), 0.05, 14),
    PALETTE.steel,
  );
  parts.add(
    'fittings',
    rod(v(x - 0.42, y + 0.1, plate + 0.14), v(x - 0.36, y + 0.4, plate + 0.2), 0.016, 9),
    PALETTE.steel,
  );
  parts.add(
    'hard',
    rod(v(x - 0.445, y + 0.39, plate + 0.2), v(x - 0.275, y + 0.43, plate + 0.2), 0.024, 12),
    PALETTE.accent,
  );
  grabRail(parts, {
    at: {
      position: [x - width / 2 - 0.01, y + 0.12, front - 0.75],
      facing: [-1, 0, 0],
      turn: Math.PI / 2,
    },
    length: 0.6,
  });
  radiator(parts, {
    at: { position: [x - width / 2, y + 0.05, z + 0.75], facing: [-1, 0, 0] },
    width: 1.2,
    height: 0.85,
    depth: 0.15,
    pitch: 0.16,
  });
  lampStrip(parts, {
    at: { position: [x, lift + height - 0.16, front - 0.3], facing: [0, -1, 0.2] },
    length: 0.8,
    width: 0.05,
  });
  // It rests on blocks of the same wood that packed the mast.
  for (const dz of [-2.75, 0, 2.6])
    parts.add(
      'hard',
      softBox([width - 0.2, lift + 0.16, 0.3], [x, lift / 2 - 0.06, z + dz], 0.015),
      PALETTE.woodDark,
    );
  contactShade(parts, boxLoop(v(x, 0, z), width - 0.12, depth - 0.1, 0.24), {
    reachMeters: 0.5,
    strength: 0.65,
    detail: 0.4,
  });
  // Bags along the side away from the mast, because the pole pulls the other way.
  for (const [i, dz] of [-2.35, -0.75, 0.85, 2.35].entries())
    ballastBag(parts, footing, {
      from: v(x + width / 2 + 0.2, 0, z + dz - 0.74),
      to: v(x + width / 2 + 0.24 + 0.05 * Math.sin(i * 3), 0, z + dz + 0.72),
      outward: v(1, 0, 0),
      depthMeters: 0.58,
      heightMeters: 0.5,
      detail: 0.34,
      seed: i * 1.9 + 4,
      collar: false,
      groundAt: () => CRATE.lift,
      tone: 0.96 + 0.05 * (i % 2),
    });
  addWinch(parts);
  addCables(parts, footing);
  return {
    status: v(x + width / 2 - 0.3, lift + height - 0.3, front + 0.02),
    hood: v(x, lift + height + 0.02, front + 0.5),
  };
}

/** The winch on the wall toward the mast still holds the end of the pole. */
function addWinch(parts: PartBin): void {
  const wall = CRATE.x - CRATE.width / 2;
  const y = POLE_END.y;
  parts.add(
    'hard',
    softBox([0.1, 0.62, 0.95], [wall - 0.03, y, 0], 0.03, [0, 0, 0], 2),
    PALETTE.fitting,
  );
  for (const side of [-1, 1])
    parts.add(
      'hard',
      softBox([0.42, 0.36, 0.05], [wall - 0.24, y, side * 0.34], 0.03),
      PALETTE.fitting,
    );
  const axis = v(wall - 0.3, y, 0);
  parts.add('hard', rod(axis.clone().setZ(-0.32), axis.clone().setZ(0.32), 0.1, 20), PALETTE.steel);
  for (let i = 0; i < 9; i += 1)
    parts.add(
      'canvas',
      rod(axis.clone().setZ(-0.27 + i * 0.06), axis.clone().setZ(-0.213 + i * 0.06), 0.13, 16),
      i % 2 ? PALETTE.webbing : PALETTE.rope,
    );
  parts.add(
    'fittings',
    rod(axis.clone().setZ(-0.4), axis.clone().setZ(0.52), 0.03, 12),
    PALETTE.steel,
  );
  parts.add(
    'fittings',
    rod(axis.clone().setZ(0.5), axis.clone().add(v(-0.2, 0.22, 0.5)), 0.02, 9),
    PALETTE.steel,
  );
  parts.add(
    'hard',
    rod(axis.clone().add(v(-0.2, 0.22, 0.48)), axis.clone().add(v(-0.2, 0.22, 0.68)), 0.028, 12),
    PALETTE.accent,
  );
  strap(
    parts,
    [axis.clone().add(v(-0.1, 0.1, 0)), POLE_END.clone().add(v(-0.05, 0.12, 0))].map((point) => ({
      point,
      normal: v(0, 1, 0),
    })),
    { widthMeters: 0.12, stitched: false },
  );
}

/** From the middle of the pole to the cable beside it. */
const CABLE_ASIDE = 0.2;

/** From the foot of the mast along the pole into the crate, and from there to the settlement. */
function addCables(parts: PartBin, footing: Footing): void {
  const wall = CRATE.x - CRATE.width / 2;
  const entry = v(wall, 0.62, -1.35);
  gland(parts, entry, v(-1, 0, 0), 0.042);
  // It hangs from the pole in swags, out of the sand and out of the way of feet.
  const pole = poleAt(POLE_END);
  const held = [0.13, 0.34, 0.55, 0.74, 0.9].map((share) =>
    pole(share).add(v(0, -0.06, -CABLE_ASIDE)),
  );
  const swags = held.flatMap((at, i) => {
    const next = held[i + 1];
    return next
      ? [
          at,
          at
            .clone()
            .lerp(next, 0.5)
            .add(v(0, -0.2, -0.02)),
        ]
      : [at];
  });
  for (const at of held)
    parts.add('hard', softBox([0.09, 0.15, 0.13], [at.x, at.y, at.z + 0.02], 0.012), PALETTE.steel);
  parts.add(
    'hard',
    rope(
      smooth(
        [
          v(0.5, 1.4, -0.09),
          v(0.72, 1.12, -0.17),
          ...swags,
          v(wall - 0.9, 0.68, -0.72),
          v(wall - 0.42, 0.6, -1.25),
          entry.clone().add(v(-0.1, 0, 0)),
          entry,
        ],
        4,
      ),
      0.042,
      8,
    ),
    PALETTE.rubber,
  );
  // Both ends go below the ground through one box.
  const rear = CRATE.z - CRATE.depth / 2;
  const box = v(CRATE.x - 0.85, 0, rear - 1.55);
  cableBox(parts, footing, box, [0.62, 0.46], 0.35);
  if (footing !== 'deck')
    parts.add(
      'hard',
      softBox([0.74, 1.26, 0.58], [box.x, -0.57, box.z], 0.02, [0, 0.35, 0]),
      PALETTE.shellDark,
    );
  for (const [i, dx] of [-0.45, -0.25].entries()) {
    const start = v(CRATE.x + dx, 0.5, rear + 0.02);
    gland(parts, start, v(0, 0, -1), 0.045);
    parts.add(
      'hard',
      rope(
        smooth(
          [
            start,
            start.clone().add(v(0, 0, -0.14)),
            start.clone().add(v(0, -0.2, -0.36)),
            v(start.x - 0.05, 0.05, start.z - 0.62),
            v(start.x - 0.14 - i * 0.04, 0.05, start.z - 0.95),
            v(box.x + 0.04 + i * 0.16, 0.08, box.z + 0.1),
          ],
          4,
        ),
        0.045,
        8,
      ),
      PALETTE.rubber,
    );
  }
}
